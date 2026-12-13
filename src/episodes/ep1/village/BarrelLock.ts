import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { HandMaterials, type CloseUpDetail } from "./handMaterials";
import { WHEEL_STEP } from "./lockWheel";

/**
 * The compound gate's lock: an old brass barrel with three number wheels, a steel shackle through
 * an iron chain, and a lotus cut into its back (the user's approved design, Dec 13, 2026; the
 * engraving is baked by tools/bake-barrel-lock.mjs). One builder makes both the lock hanging on
 * the gate and the one Sora turns in her hands, so they are the same lock. Modelled at about 4.5
 * units wide, facing -z, and scaled where it hangs.
 */

const TAU = Math.PI * 2;
const WHEEL_WIDTH = 0.94;
const WHEEL_GAP = 0.05;
export const WHEEL_RADIUS = 0.74;
/** Half the width of the three wheels together. */
const HALF = (WHEEL_WIDTH * 3 + WHEEL_GAP * 2) / 2;
/** Where the shackle's legs stand, left and right of the middle. */
const LEG = HALF + 0.33;
/** The top of the shackle, where it hangs on the chain. */
export const LOCK_TOP = 2.02;
const GUARD_RADIUS = 0.83;
export const wheelX = (wheel: number): number => (wheel - 1) * (WHEEL_WIDTH + WHEEL_GAP);

export interface LockMaterials {
  /** One per wheel close up, where the chosen one is lit; one shared by all three in the world. */
  wheels: PBRMaterial[];
  guard: PBRMaterial;
  brass: PBRMaterial;
  steel: PBRMaterial;
  chain: PBRMaterial;
  enamel: PBRMaterial;
  all: PBRMaterial[];
  textures: (Texture | RawCubeTexture)[];
}

export interface BarrelLock {
  /** Hangs from the chain: turn it to turn the lock. Its origin is the top of the shackle. */
  hang: TransformNode;
  /** The barrel, hinged on the right leg, which swings away when the lock opens. */
  barrel: TransformNode;
  shackle: Mesh;
  wheels: Mesh[];
  chain: Mesh;
  meshes: Mesh[];
}

export function createLockMaterials(
  scene: Scene,
  detail: CloseUpDetail,
  reflection: RawCubeTexture,
): LockMaterials {
  const made = new HandMaterials(scene, "barrel_lock", detail, reflection);
  const wheels = made.baked("barrel_lock_wheel", detail === "close" ? 3 : 1);
  const [guard] = made.baked("barrel_lock_guard");
  guard.backFaceCulling = false;
  guard.twoSidedLighting = true;
  const brass = made.surface("brass", "prop_antique_brass", {
    tint: "#e8cf9a",
    metallic: 1,
    roughness: 0.36,
    tile: [1, 2],
    bump: 0.8,
  });
  const steel = made.surface("steel", "prop_dark_iron", {
    tint: "#b9b2aa",
    metallic: 0.9,
    roughness: 0.42,
    tile: [1, 3],
    bump: 1,
  });
  const chain = made.surface("chain", "prop_dark_iron", {
    tint: "#8f8780",
    metallic: 0.85,
    roughness: 0.55,
    tile: [1, 4],
    bump: 1.3,
  });
  const enamel = made.plain("enamel", "#7d1208", 0, 0.7);
  enamel.metallicF0Factor = 0.15;
  return { wheels, guard, brass, steel, chain, enamel, all: made.all, textures: made.textures };
}

type Profile = readonly (readonly [x: number, radius: number])[];

/** Turns a profile about the x axis, as on a lathe. Angle 0 faces the player, and rises. */
function turned(
  scene: Scene,
  name: string,
  profile: Profile,
  segments: number,
  options: { from?: number; to?: number; ribs?: (x: number, angle: number) => number } = {},
): Mesh {
  const { from = 0, to = TAU, ribs } = options;
  const n = profile.length;
  const along = [0];
  for (let i = 1; i < n; i++)
    along.push(
      along[i - 1] +
        Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]),
    );
  const width = profile[n - 1][0] - profile[0][0];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const normals: number[] = [];
  for (let j = 0; j <= segments; j++) {
    const angle = from + ((to - from) * j) / segments;
    for (let i = 0; i < n; i++) {
      const [x, r] = profile[i];
      const radius = r + (ribs?.(x, angle) ?? 0);
      positions.push(x, radius * Math.sin(angle), -radius * Math.cos(angle));
      // The engraving lies flat across a wheel; elsewhere the brass follows the turned shape.
      uvs.push(ribs ? (x - profile[0][0]) / width : along[i] / along[n - 1], j / segments);
      if (j < segments && i < n - 1) {
        const p = j * n + i;
        indices.push(p, p + 1, p + n, p + 1, p + n + 1, p + n);
      }
    }
  }
  VertexData.ComputeNormals(positions, indices, normals);
  if (Math.abs(to - from - TAU) < 1e-6)
    for (let i = 0; i < n * 3; i++) {
      const end = segments * n * 3 + i;
      normals[i] = normals[end] = (normals[i] + normals[end]) / 2;
    }
  const data = new VertexData();
  Object.assign(data, { positions, indices, normals, uvs });
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh);
  return mesh;
}

const W = WHEEL_WIDTH / 2;
const R = WHEEL_RADIUS;
/** A wheel's edge, from its left face to its right: knurled rims over a sunk band of numbers. */
const WHEEL_LEFT: Profile = [
  [-W, 0.3],
  [-W, R - 0.06],
  [-W + 0.015, R - 0.02],
  [-W + 0.045, R],
  [-W + 0.1, R],
  [-W + 0.15, R],
  [-W + 0.175, R - 0.015],
  [-W + 0.2, R - 0.035],
  [-W + 0.22, R - 0.035],
];
const mirrored = (profile: Profile): Profile => profile.map(([x, r]) => [-x, r] as const).reverse();
const WHEEL_PROFILE: Profile = [...WHEEL_LEFT, [0, R - 0.035], ...mirrored(WHEEL_LEFT)];
const knurl = (x: number, angle: number) => {
  const edge = W - Math.abs(x);
  return edge > 0.03 && edge < 0.17 ? 0.013 * Math.cos(angle * 70) : 0;
};
/** The end caps: a double bead round the rim, then a domed face. */
const CAP_PROFILE: Profile = [
  [0, 0.25],
  [0, 0.8],
  [0.02, 0.84],
  [0.05, 0.855],
  [0.1, 0.855],
  [0.13, 0.83],
  [0.16, 0.815],
  [0.46, 0.815],
  [0.49, 0.83],
  [0.52, 0.855],
  [0.57, 0.855],
  [0.6, 0.84],
  [0.62, 0.8],
  [0.64, 0.74],
  [0.65, 0.66],
  [0.64, 0.6],
  [0.63, 0.56],
  [0.67, 0.5],
  [0.71, 0.4],
  [0.74, 0.26],
  [0.75, 0.12],
  [0.75, 0.001],
];

/** Builds the lock under `parent`, with `linksEachSide` of chain running out from its shackle. */
export function buildBarrelLock(
  scene: Scene,
  parent: TransformNode | null,
  materials: LockMaterials,
  { detail, linksEachSide }: { detail: CloseUpDetail; linksEachSide: number },
): BarrelLock {
  const close = detail === "close";
  const round = (near: number, far: number) => (close ? near : far);
  const node = (name: string, of: TransformNode | null) => {
    const made = new TransformNode(`barrel_lock_${name}`, scene);
    made.parent = of;
    return made;
  };
  /** Joins parts already standing where they belong into one mesh. */
  const join = (name: string, parts: Mesh[], of: TransformNode | null): Mesh => {
    for (const part of parts) part.computeWorldMatrix(true);
    const mesh = Mesh.MergeMeshes(parts, true, true, undefined, false, false);
    if (!mesh) throw new Error(`The lock's ${name} could not be built.`);
    mesh.name = `barrel_lock_${name}`;
    mesh.parent = of;
    return mesh;
  };
  const tube = (path: Vector3[], radius: number, tessellation: number, closed = false) =>
    CreateTube(
      "barrel_lock_tube",
      { path, radius, tessellation, cap: closed ? Mesh.NO_CAP : Mesh.CAP_ALL },
      scene,
    );

  const hang = node("hang", parent);
  hang.position.y = LOCK_TOP;
  const barrel = node("barrel", hang);
  barrel.position.set(LEG, -LOCK_TOP, 0);
  const body = node("body", barrel);
  body.position.x = -LEG;

  const brass: Mesh[] = [];
  const steel: Mesh[] = [];
  const enamel: Mesh[] = [];
  for (const side of [-1, 1]) {
    const cap = turned(scene, "cap", side > 0 ? CAP_PROFILE : mirrored(CAP_PROFILE), round(96, 36));
    cap.position.x = side * (HALF + 0.03);
    const collar = CreateCylinder(
      "collar",
      { height: 0.16, diameterTop: 0.44, diameterBottom: 0.52, tessellation: round(40, 18) },
      scene,
    );
    collar.position.set(side * LEG, 0.86, 0);
    brass.push(cap, collar);
    const seat = CreateCylinder(
      "seat",
      { height: 0.05, diameter: 0.36, tessellation: round(32, 16) },
      scene,
    );
    seat.position.set(side * LEG, 0.94, 0);
    steel.push(seat);
    // The red mark beside the line the numbers are read on.
    const mark = CreateCylinder(
      "mark",
      { height: 0.06, diameterTop: 0.19, diameterBottom: 0.22, tessellation: 3 },
      scene,
    );
    mark.rotationQuaternion = Quaternion.RotationAxis(
      Vector3.Forward(),
      side > 0 ? Math.PI : 0,
    ).multiply(Quaternion.RotationAxis(Vector3.Right(), -Math.PI / 2));
    mark.position.set(side * (HALF + 0.17), 0, -0.84);
    enamel.push(mark);
  }
  const axle = CreateCylinder(
    "axle",
    { height: HALF * 2 + 0.2, diameter: 0.64, tessellation: round(32, 14) },
    scene,
  );
  axle.rotation.z = Math.PI / 2;
  steel.push(axle);

  // The curved guard behind the wheels, its two lips and their rivets.
  const lower = (72 * Math.PI) / 180;
  const upper = TAU - lower;
  const reach = HALF + 0.04;
  const guard = turned(
    scene,
    "barrel_lock_guard",
    [reach, reach / 2, 0, -reach / 2, -reach].map((x) => [x, GUARD_RADIUS] as const),
    round(80, 32),
    { from: upper, to: lower },
  );
  guard.parent = body;
  guard.material = materials.guard;
  const onGuard = (x: number, angle: number) =>
    new Vector3(x, GUARD_RADIUS * Math.sin(angle), -GUARD_RADIUS * Math.cos(angle));
  for (const angle of [lower, upper])
    brass.push(
      tube(
        [-reach, 0, reach].map((x) => onGuard(x, angle)),
        0.035,
        round(24, 8),
      ),
    );
  for (const angle of [lower + 0.2, upper - 0.2])
    for (const x of [-1, -0.34, 0.34, 1]) {
      const rivet = CreateSphere("rivet", { diameter: 0.09, segments: round(10, 4) }, scene);
      rivet.position = onGuard(x * (reach - 0.12), angle);
      brass.push(rivet);
    }

  const bodies = [
    { name: "brass", parts: brass, material: materials.brass },
    { name: "steel", parts: steel, material: materials.steel },
    { name: "marks", parts: enamel, material: materials.enamel },
  ].map(({ name, parts, material }) => {
    const mesh = join(name, parts, body);
    mesh.material = material;
    return mesh;
  });

  const wheels = [0, 1, 2].map((i) => {
    const wheel = turned(scene, `barrel_lock_wheel_${i}`, WHEEL_PROFILE, round(560, 280), {
      ribs: knurl,
    });
    wheel.parent = body;
    wheel.position.x = wheelX(i);
    wheel.material = materials.wheels[i] ?? materials.wheels[0];
    return wheel;
  });

  const bow = [new Vector3(-LEG, 0.35, 0), new Vector3(-LEG, 0.9, 0)];
  for (let k = 0; k <= 40; k++) {
    const angle = Math.PI - (Math.PI * k) / 40;
    const across = Math.cos(angle);
    bow.push(
      new Vector3(
        Math.sign(across) * LEG * Math.abs(across) ** 0.72,
        1.05 + 0.95 * Math.max(0, Math.sin(angle)) ** 0.8,
        0,
      ),
    );
  }
  bow.push(new Vector3(LEG, 0.9, 0), new Vector3(LEG, 0.35, 0));
  const shackle = tube(bow, 0.15, round(24, 12));
  shackle.name = "barrel_lock_shackle";
  shackle.material = materials.steel;
  shackle.parent = hang;
  shackle.position.y = -LOCK_TOP;

  // The chain: one link standing through the shackle, the rest running out and up on each side.
  const links: Mesh[] = [];
  const link = (at: Vector3, slope: number, flat: boolean) => {
    const points: Vector3[] = [];
    for (let k = 0; k <= round(48, 20); k++) {
      const angle = (TAU * k) / round(48, 20);
      const across = Math.cos(angle);
      points.push(
        new Vector3(
          across * 0.2 + Math.sign(across) * 0.19 * Math.min(1, Math.abs(across) * 5),
          Math.sin(angle) * 0.2,
          0,
        ),
      );
    }
    const mesh = tube(points, 0.085, round(24, 9), true);
    mesh.position = at;
    mesh.rotationQuaternion = Quaternion.RotationAxis(Vector3.Forward(), slope).multiply(
      Quaternion.RotationAxis(Vector3.Right(), flat ? 1.25 : 0.2),
    );
    links.push(mesh);
  };
  link(new Vector3(0, LOCK_TOP + 0.2, 0), Math.PI / 2, true);
  for (const side of [-1, 1]) {
    let at = new Vector3(side * 0.3, LOCK_TOP + 0.4, 0.05);
    for (let k = 0; k < linksEachSide; k++) {
      const slope = 0.12 + k * 0.035;
      link(at, side * slope, k % 2 === 1);
      at = at.add(new Vector3(side * Math.cos(slope) * 0.58, Math.sin(slope) * 0.58, 0.03));
    }
  }
  const chain = join("chain", links, parent);
  chain.material = materials.chain;

  return {
    hang,
    barrel,
    shackle,
    wheels,
    chain,
    meshes: [...bodies, guard, ...wheels, shackle, chain],
  };
}

/** Sets the wheels straight to a code, as they were last left. */
export function showCode(lock: BarrelLock, digits: readonly number[]): void {
  lock.wheels.forEach((wheel, i) => (wheel.rotation.x = (digits[i] ?? 0) * WHEEL_STEP));
}
