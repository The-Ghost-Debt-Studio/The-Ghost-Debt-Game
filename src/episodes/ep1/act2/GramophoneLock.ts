import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { HandMaterials, type CloseUpDetail } from "../village/handMaterials";
import { WHEEL_STEP } from "../village/lockWheel";

/**
 * Uncle Sok's 1928 His Master's Voice gramophone governor cipher lock: four knurled antique brass
 * number wheels (`I · II · III · IV`) set behind a riveted, engraved brass escutcheon plate with
 * crimson reading indices and a tactile right-hand release lever (`LOCK` -> `PLAY`).
 *
 * One builder makes both the cipher unit mounted on the front of the gramophone in the study
 * (`detail: "world"`) and the full lamplit close-up (`detail: "close"`), so they are the same lock.
 * Modelled facing `-z` with the four wheels centred around `(0, 0, 0)`.
 */

const TAU = Math.PI * 2;
export const GRAM_WHEEL_WIDTH = 0.84;
export const GRAM_WHEEL_GAP = 0.14;
export const GRAM_WHEEL_PITCH = GRAM_WHEEL_WIDTH + GRAM_WHEEL_GAP;
export const GRAM_WHEEL_RADIUS = 0.68;
export const GRAM_PLATE_W = 5.2;
export const GRAM_PLATE_H = 2.7;
export const GRAM_PLATE_CX = 0.14;
export const GRAM_PLATE_Z = -0.34;
export const GRAM_LEVER_X = 2.32;
export const GRAM_LEVER_LOCK_Y = 0.42;
export const GRAM_LEVER_PLAY_Y = -0.42;

/** Horizontal centre of wheel `i` (0..3 -> I..IV) in lock units. */
export const gramWheelX = (wheel: number): number => (wheel - 1.5) * GRAM_WHEEL_PITCH;

export interface GramophoneLockMaterials {
  /** One per wheel close up so the selected wheel catches extra lamplight; one shared in world. */
  wheels: PBRMaterial[];
  plate: PBRMaterial;
  brass: PBRMaterial;
  steel: PBRMaterial;
  wood: PBRMaterial;
  enamel: PBRMaterial;
  felt: PBRMaterial;
  record: PBRMaterial;
  all: PBRMaterial[];
  textures: (Texture | RawCubeTexture)[];
}

export interface GramophoneLock {
  /** Whole assembly (cabinet + cipher lock); tilt gently to catch lamplight. */
  root: TransformNode;
  /** Four knurled brass wheels (`0..3` -> `I..IV`). */
  wheels: Mesh[];
  /** Release lever node pivoted on the right cheek (`rotation.x` swings `LOCK` -> `PLAY`). */
  lever: TransformNode;
  /** Lever pick targets (knob + shaft). */
  leverMeshes: Mesh[];
  /** Spinning 78 RPM shellac turntable platter (close-up only). */
  platter: TransformNode | null;
  /** Articulated brass tonearm hovering above the record (close-up only). */
  tonearm: TransformNode | null;
  meshes: Mesh[];
}

export function createGramophoneLockMaterials(
  scene: Scene,
  detail: CloseUpDetail,
  reflection: RawCubeTexture,
): GramophoneLockMaterials {
  const made = new HandMaterials(scene, "gram_lock", detail, reflection);
  const wheels = made.baked("barrel_lock_wheel", detail === "close" ? 4 : 1);
  const [plate] = made.baked("gramophone_cipher_plate");
  const brass = made.surface("brass", "prop_antique_brass", {
    tint: "#ebd39f",
    metallic: 1,
    roughness: 0.34,
    tile: [1, 2],
    bump: 0.75,
  });
  const steel = made.surface("steel", "prop_dark_iron", {
    tint: "#7a746e",
    metallic: 0.88,
    roughness: 0.46,
    tile: [1, 2],
    bump: 0.9,
  });
  const wood = made.surface("wood", "al_rosewood", {
    tint: "#e6b894",
    metallic: 0,
    roughness: 0.36,
    tile: [1.2, 1.2],
    bump: 0.65,
  });
  wood.clearCoat.isEnabled = true;
  wood.clearCoat.intensity = 0.35;
  wood.clearCoat.roughness = 0.25;
  const enamel = made.plain("enamel", "#7d1208", 0, 0.65);
  enamel.metallicF0Factor = 0.15;

  const felt = made.plain("felt", "#1e452b", 0, 0.96);
  felt.albedoTexture = made.load("aged_cotton_linen_bc", 3, 3);
  felt.bumpTexture = made.load("aged_cotton_linen_n", 3, 3, 0.9);

  const record = made.plain("record", "#dcd6cc", 0.08, 0.24);
  record.albedoTexture = made.load("gramophone_record_bc");
  record.bumpTexture = made.load("gramophone_record_n", 1, 1, 0.95);
  record.clearCoat.isEnabled = true;
  record.clearCoat.intensity = 0.5;
  record.clearCoat.roughness = 0.2;

  return {
    wheels,
    plate,
    brass,
    steel,
    wood,
    enamel,
    felt,
    record,
    all: made.all,
    textures: made.textures,
  };
}

type Profile = readonly (readonly [x: number, radius: number])[];

/** Lathe profile about X; angle 0 faces `-z` (toward the player) and rises upward. */
function turned(
  scene: Scene,
  name: string,
  profile: Profile,
  segments: number,
  ribs?: (x: number, angle: number) => number,
): Mesh {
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
    const angle = (TAU * j) / segments;
    for (let i = 0; i < n; i++) {
      const [x, r] = profile[i];
      const radius = r + (ribs?.(x, angle) ?? 0);
      positions.push(x, radius * Math.sin(angle), -radius * Math.cos(angle));
      uvs.push(ribs ? (x - profile[0][0]) / width : along[i] / along[n - 1], j / segments);
      if (j < segments && i < n - 1) {
        const p = j * n + i;
        indices.push(p, p + 1, p + n, p + 1, p + n + 1, p + n);
      }
    }
  }
  VertexData.ComputeNormals(positions, indices, normals);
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

const W = GRAM_WHEEL_WIDTH / 2;
const R = GRAM_WHEEL_RADIUS;
const WHEEL_LEFT: Profile = [
  [-W, 0.28],
  [-W, R - 0.055],
  [-W + 0.015, R - 0.02],
  [-W + 0.042, R],
  [-W + 0.092, R],
  [-W + 0.135, R],
  [-W + 0.16, R - 0.015],
  [-W + 0.182, R - 0.032],
  [-W + 0.2, R - 0.032],
];
const mirrored = (profile: Profile): Profile => profile.map(([x, r]) => [-x, r] as const).reverse();
const WHEEL_PROFILE: Profile = [...WHEEL_LEFT, [0, R - 0.032], ...mirrored(WHEEL_LEFT)];
const knurl = (x: number, angle: number) => {
  const edge = W - Math.abs(x);
  return edge > 0.025 && edge < 0.155 ? 0.012 * Math.cos(angle * 64) : 0;
};

/** Builds the 4-wheel antique brass cipher lock, plus the rosewood cabinet & turntable close up. */
export function buildGramophoneLock(
  scene: Scene,
  parent: TransformNode | null,
  materials: GramophoneLockMaterials,
  detail: CloseUpDetail,
): GramophoneLock {
  const close = detail === "close";
  const round = (near: number, far: number) => (close ? near : far);
  const root = new TransformNode("gram_lock_root", scene);
  root.parent = parent;

  const meshes: Mesh[] = [];
  const brassParts: Mesh[] = [];
  const steelParts: Mesh[] = [];
  const woodParts: Mesh[] = [];
  const enamelParts: Mesh[] = [];

  const join = (name: string, parts: Mesh[], material: PBRMaterial, of: TransformNode): Mesh => {
    for (const part of parts) part.computeWorldMatrix(true);
    const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false);
    if (!merged) throw new Error(`Gramophone lock part ${name} could not be built.`);
    merged.name = `gram_lock_${name}`;
    merged.material = material;
    merged.parent = of;
    meshes.push(merged);
    return merged;
  };

  // 1. Engraved antique brass escutcheon front plate & solid brass beveled backing
  const plate = CreatePlane(
    "gram_lock_plate",
    { width: GRAM_PLATE_W, height: GRAM_PLATE_H },
    scene,
  );
  plate.parent = root;
  plate.position.set(GRAM_PLATE_CX, 0, GRAM_PLATE_Z - 0.004);
  plate.material = materials.plate;
  meshes.push(plate);

  const plateBack = CreateBox(
    "plate_back",
    { width: GRAM_PLATE_W + 0.14, height: GRAM_PLATE_H + 0.14, depth: 0.14 },
    scene,
  );
  plateBack.position.set(GRAM_PLATE_CX, 0, GRAM_PLATE_Z + 0.072);
  brassParts.push(plateBack);

  // Raised machined brass bezel bars framing the 4-wheel bay
  const bayHalfW = 2.02;
  const bayHalfH = 0.77;
  for (const sy of [-1, 1]) {
    const bar = CreateBox(
      "bay_bar_h",
      { width: bayHalfW * 2 + 0.08, height: 0.075, depth: 0.1 },
      scene,
    );
    bar.position.set(0, sy * bayHalfH, GRAM_PLATE_Z - 0.02);
    brassParts.push(bar);
  }
  for (const sx of [-1, 1]) {
    const bar = CreateBox(
      "bay_bar_v",
      { width: 0.075, height: bayHalfH * 2 + 0.08, depth: 0.1 },
      scene,
    );
    bar.position.set(sx * bayHalfW, 0, GRAM_PLATE_Z - 0.02);
    brassParts.push(bar);
  }

  // Four domed brass slotted screws matching the corner rosettes on gramophone_cipher_plate
  const screwDx = GRAM_PLATE_W / 2 - 0.27;
  const screwDy = GRAM_PLATE_H / 2 - 0.27;
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const head = CreateSphere("screw", { diameter: 0.14, segments: round(12, 6) }, scene);
      head.scaling.z = 0.42;
      head.position.set(GRAM_PLATE_CX + sx * screwDx, sy * screwDy, GRAM_PLATE_Z - 0.02);
      brassParts.push(head);
    }

  // Internal oiled steel axle & three machined brass divider washers between the 4 wheels
  const axle = CreateCylinder(
    "axle",
    { height: 4.15, diameter: 0.54, tessellation: round(28, 12) },
    scene,
  );
  axle.rotation.z = Math.PI / 2;
  steelParts.push(axle);

  for (const divX of [-GRAM_WHEEL_PITCH, 0, GRAM_WHEEL_PITCH]) {
    const washer = CreateCylinder(
      "divider",
      { height: 0.055, diameter: GRAM_WHEEL_RADIUS * 1.84, tessellation: round(40, 16) },
      scene,
    );
    washer.rotation.z = Math.PI / 2;
    washer.position.set(divX, 0, 0);
    brassParts.push(washer);
  }

  // Crimson enamel index pointers pointing straight at the reading line (y = 0)
  for (const side of [-1, 1]) {
    const mark = CreateCylinder(
      "enamel_mark",
      { height: 0.07, diameterTop: 0.17, diameterBottom: 0.2, tessellation: 3 },
      scene,
    );
    mark.rotationQuaternion = Quaternion.RotationAxis(
      Vector3.Forward(),
      side > 0 ? Math.PI : 0,
    ).multiply(Quaternion.RotationAxis(Vector3.Right(), -Math.PI / 2));
    mark.position.set(side * 2.02, 0, GRAM_PLATE_Z - 0.11);
    enamelParts.push(mark);
  }

  // 2. Four knurled antique brass number wheels (I · II · III · IV)
  const wheels = [0, 1, 2, 3].map((i) => {
    const wheel = turned(scene, `gram_lock_wheel_${i}`, WHEEL_PROFILE, round(440, 180), knurl);
    wheel.parent = root;
    wheel.position.x = gramWheelX(i);
    wheel.material = materials.wheels[i] ?? materials.wheels[0];
    meshes.push(wheel);
    return wheel;
  });

  // 3. Tactile right-hand antique brass release lever (`LOCK` top -> `PLAY` bottom)
  const lever = new TransformNode("gram_lock_lever", scene);
  lever.parent = root;
  lever.position.set(GRAM_LEVER_X, 0, -0.05);

  // Brass slot guide bezel around the lever channel
  const slotFrame = CreateBox("lever_frame", { width: 0.26, height: 1.24, depth: 0.08 }, scene);
  slotFrame.position.set(GRAM_LEVER_X, 0, GRAM_PLATE_Z + 0.01);
  brassParts.push(slotFrame);

  const leverMeshes: Mesh[] = [];
  const leverStem = CreateTube(
    "gram_lock_lever_stem",
    {
      path: [new Vector3(0, 0, 0), new Vector3(0, 0, -0.58), new Vector3(0, 0, -0.78)],
      radius: 0.058,
      tessellation: round(18, 10),
      cap: Mesh.CAP_ALL,
    },
    scene,
  );
  leverStem.parent = lever;
  leverStem.material = materials.brass;
  leverMeshes.push(leverStem);
  meshes.push(leverStem);

  const leverCollar = CreateCylinder(
    "gram_lock_lever_collar",
    { height: 0.09, diameterTop: 0.18, diameterBottom: 0.14, tessellation: round(24, 12) },
    scene,
  );
  leverCollar.rotation.x = Math.PI / 2;
  leverCollar.position.set(0, 0, -0.66);
  leverCollar.parent = lever;
  leverCollar.material = materials.brass;
  leverMeshes.push(leverCollar);
  meshes.push(leverCollar);

  const leverKnob = CreateSphere(
    "gram_lock_lever_knob",
    { diameter: 0.34, segments: round(22, 10) },
    scene,
  );
  leverKnob.position.set(0, 0, -0.86);
  leverKnob.parent = lever;
  leverKnob.material = materials.wood;
  leverMeshes.push(leverKnob);
  meshes.push(leverKnob);

  const knobCap = CreateSphere(
    "gram_lock_lever_cap",
    { diameter: 0.15, segments: round(14, 8) },
    scene,
  );
  knobCap.scaling.z = 0.4;
  knobCap.position.set(0, 0, -1.01);
  knobCap.parent = lever;
  knobCap.material = materials.brass;
  leverMeshes.push(knobCap);
  meshes.push(knobCap);

  // 4. Full 1928 rosewood cabinet, brass pilasters, spinning 78 RPM platter & tonearm (close-up only)
  let platter: TransformNode | null = null;
  let tonearm: TransformNode | null = null;

  if (close) {
    // Deep French-polished rosewood gramophone cabinet behind the brass cipher plate
    const cab = CreateBox("cabinet", { width: 6.4, height: 3.32, depth: 3.6 }, scene);
    cab.position.set(GRAM_PLATE_CX, 0.0, 1.56);
    woodParts.push(cab);

    // Stepped top and bottom ogee plinth moldings
    for (const [y, w, h, d] of [
      [1.72, 6.86, 0.18, 3.96],
      [1.86, 7.12, 0.14, 4.18],
      [-1.72, 6.86, 0.18, 3.96],
      [-1.88, 7.18, 0.18, 4.24],
    ]) {
      const m = CreateBox("moulding", { width: w, height: h, depth: d }, scene);
      m.position.set(GRAM_PLATE_CX, y, 1.56);
      woodParts.push(m);
    }

    // Turned antique brass corner pilasters flanking the rosewood front
    for (const sx of [-1, 1]) {
      const px = GRAM_PLATE_CX + sx * 3.04;
      const pilaster = CreateCylinder(
        "pilaster",
        { height: 3.16, diameter: 0.28, tessellation: 24 },
        scene,
      );
      pilaster.position.set(px, 0, -0.2);
      brassParts.push(pilaster);
      for (const cy of [-1.52, 1.52]) {
        const ring = CreateCylinder(
          "pilaster_cap",
          { height: 0.16, diameter: 0.38, tessellation: 24 },
          scene,
        );
        ring.position.set(px, cy, -0.2);
        brassParts.push(ring);
      }
    }

    // Back-left brass horn elbow peeking above the cabinet so the silhouette reads instantly as HMV
    const elbow = CreateTube(
      "horn_elbow",
      {
        path: [
          new Vector3(-2.15, 1.92, 2.2),
          new Vector3(-2.22, 2.58, 2.35),
          new Vector3(-2.1, 3.15, 2.15),
        ],
        radius: 0.34,
        tessellation: 24,
        cap: Mesh.CAP_ALL,
      },
      scene,
    );
    brassParts.push(elbow);

    // Spinning 78 RPM shellac turntable platter resting above the rosewood deck
    platter = new TransformNode("gram_lock_platter", scene);
    platter.parent = root;
    platter.position.set(GRAM_PLATE_CX - 0.15, 2.02, 1.12);

    const rim = CreateCylinder(
      "gram_lock_platter_rim",
      { height: 0.18, diameter: 4.56, tessellation: 64 },
      scene,
    );
    rim.parent = platter;
    rim.material = materials.brass;
    meshes.push(rim);

    const baize = CreateCylinder(
      "gram_lock_platter_baize",
      { height: 0.04, diameter: 4.42, tessellation: 64 },
      scene,
    );
    baize.position.y = 0.1;
    baize.parent = platter;
    baize.material = materials.felt;
    meshes.push(baize);

    const disc = CreateDisc(
      "gram_lock_record_disc",
      { radius: 2.06, tessellation: 64, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    disc.rotation.x = Math.PI / 2;
    disc.position.y = 0.132;
    disc.parent = platter;
    disc.material = materials.record;
    meshes.push(disc);

    const spindle = CreateCylinder(
      "gram_lock_spindle",
      { height: 0.36, diameter: 0.11, tessellation: 18 },
      scene,
    );
    spindle.position.y = 0.24;
    spindle.parent = platter;
    spindle.material = materials.brass;
    meshes.push(spindle);

    // Articulated brass tonearm & Exhibition soundbox hovering above the right rim of the record
    tonearm = new TransformNode("gram_lock_tonearm", scene);
    tonearm.parent = root;
    tonearm.position.set(2.45, 2.04, 0.32);

    const armBase = CreateCylinder(
      "tonearm_base",
      { height: 0.22, diameter: 0.64, tessellation: 24 },
      scene,
    );
    armBase.position.set(2.45, 2.0, 0.32);
    brassParts.push(armBase);

    const armTube = CreateTube(
      "gram_lock_tonearm_tube",
      {
        path: [
          new Vector3(0, 0.04, 0),
          new Vector3(-0.08, 0.56, 0.12),
          new Vector3(-0.52, 0.64, 0.52),
          new Vector3(-1.12, 0.5, 0.86),
        ],
        radius: 0.11,
        tessellation: 18,
        cap: Mesh.CAP_ALL,
      },
      scene,
    );
    armTube.parent = tonearm;
    armTube.material = materials.brass;
    meshes.push(armTube);

    const soundbox = CreateCylinder(
      "gram_lock_soundbox",
      { height: 0.2, diameter: 0.66, tessellation: 32 },
      scene,
    );
    soundbox.rotation.x = Math.PI / 2;
    soundbox.rotation.y = 0.45;
    soundbox.position.set(-1.18, 0.44, 0.9);
    soundbox.parent = tonearm;
    soundbox.material = materials.steel;
    meshes.push(soundbox);

    const needle = CreateCylinder(
      "gram_lock_needle",
      { height: 0.34, diameterTop: 0.04, diameterBottom: 0.015, tessellation: 10 },
      scene,
    );
    needle.position.set(-1.18, 0.15, 0.9);
    needle.parent = tonearm;
    needle.material = materials.steel;
    meshes.push(needle);
  }

  join("brass", brassParts, materials.brass, root);
  join("steel", steelParts, materials.steel, root);
  join("marks", enamelParts, materials.enamel, root);
  if (woodParts.length > 0) join("wood", woodParts, materials.wood, root);

  return { root, wheels, lever, leverMeshes, platter, tonearm, meshes };
}

/** Sets the 4 wheels straight to a code, as they were last left. */
export function showGramophoneCode(lock: GramophoneLock, digits: readonly number[]): void {
  lock.wheels.forEach((wheel, i) => (wheel.rotation.x = (digits[i] ?? 0) * WHEEL_STEP));
}
