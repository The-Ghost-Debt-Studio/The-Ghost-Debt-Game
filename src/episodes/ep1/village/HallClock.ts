import { Constants } from "@babylonjs/core/Engines/constants";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { clockAngles } from "./clockTrain";
import { HandMaterials, type CloseUpDetail } from "./handMaterials";

/**
 * The hall's pendulum clock: an eight-sided rosewood case with a porcelain dial, blued hands, a
 * moon and sun that turn behind a window once a day, and a brass pendulum behind gilt glass. One
 * builder makes both the clock on the wall and the one Sora sets. Its dial is one unit in radius,
 * centred on the origin; it faces -z, with its back on the wall at z = 0.
 */

const TAU = Math.PI * 2;
/** Where the hands are worked: their own plane, for the pointer to meet. */
export const HANDS_Z = -0.5;
const DIAL_Z = -0.4;
/** The dial's window for the moon and sun; the middle of their disc is the middle of its sill. */
const SKY = { y: -0.56, radius: 0.3 };
/** The pendulum's box, below the dial. */
const BOX = { top: -1.3, bottom: -3.05, half: 1.02, front: -0.42, stile: 0.17 };
const PIVOT_Y = -1.1;
export const CLOCK_TOP = 1.72;
export const CLOCK_BOTTOM = -3.5;

export interface HallClockMaterials {
  wood: PBRMaterial;
  inside: PBRMaterial;
  brass: PBRMaterial;
  dial: PBRMaterial;
  sky: PBRMaterial;
  glass: PBRMaterial;
  gong: PBRMaterial;
  /** Hour, then minute: each can be lit when it is in hand. */
  hands: [PBRMaterial, PBRMaterial];
  all: PBRMaterial[];
  textures: (Texture | RawCubeTexture)[];
}

export interface HallClock {
  hourHand: Mesh;
  minuteHand: Mesh;
  sky: Mesh;
  /** Swings from its top. */
  pendulum: TransformNode;
  glass: Mesh;
  meshes: Mesh[];
}

export function createClockMaterials(
  scene: Scene,
  detail: CloseUpDetail,
  reflection: RawCubeTexture,
): HallClockMaterials {
  const made = new HandMaterials(scene, "hall_clock", detail, reflection);
  const wood = made.surface("wood", "al_rosewood", {
    tint: "#ffd9b8",
    metallic: 0,
    roughness: 0.42,
    bump: 0.7,
  });
  const brass = made.surface("brass", "prop_antique_brass", {
    tint: "#f0d69c",
    metallic: 1,
    roughness: 0.3,
    bump: 0.5,
  });
  const [dial] = made.baked("hall_clock_dial");
  // Old porcelain, not paper: it must not burn out right beside the lamp.
  dial.albedoColor = Color3.FromHexString("#b5a88f").toLinearSpace();
  dial.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
  dial.albedoTexture!.hasAlpha = true;
  dial.alphaCutOff = 0.5;
  const sky = made.plain("sky", "#ffffff", 0, 0.5);
  sky.albedoTexture = made.load("hall_clock_sky_bc");
  const glass = made.plain("glass", "#ffffff", 0, 0.14);
  glass.albedoTexture = made.load("hall_clock_glass_bc");
  glass.albedoTexture.hasAlpha = true;
  glass.useAlphaFromAlbedoTexture = true;
  glass.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  glass.alphaMode = Constants.ALPHA_COMBINE;
  const inside = made.plain("inside", "#2a1a10", 0, 0.9);
  const gong = made.plain("gong", "#5a6072", 0.9, 0.38);
  const blued = (name: string) => made.plain(name, "#18243f", 0.85, 0.3);
  return {
    wood,
    inside,
    brass,
    dial,
    sky,
    glass,
    gong,
    hands: [blued("hour"), blued("minute")],
    all: made.all,
    textures: made.textures,
  };
}

type Points = readonly (readonly [number, number])[];

/** Collects faces, each with its own corners, so every edge stays crisp. */
class Faces {
  private readonly positions: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];

  /** A quad, or a triangle, its corners given clockwise as seen from outside. */
  add(corners: readonly Vector3[], uvs: Points): void {
    const first = this.positions.length / 3;
    for (const p of corners) this.positions.push(p.x, p.y, p.z);
    for (const uv of uvs) this.uvs.push(...uv);
    for (let i = 2; i < corners.length; i++) this.indices.push(first, first + i, first + i - 1);
  }

  build(name: string, scene: Scene): Mesh {
    const normals: number[] = [];
    VertexData.ComputeNormals(this.positions, this.indices, normals);
    const data = new VertexData();
    Object.assign(data, {
      positions: this.positions,
      indices: this.indices,
      normals,
      uvs: this.uvs,
    });
    const mesh = new Mesh(name, scene);
    data.applyToMesh(mesh);
    return mesh;
  }
}

/**
 * Mitred moulding about an eight-sided (or any-sided) frame: the profile is given from the middle
 * outwards as [distance to a side, z]. The grain runs along each side, as the joiner laid it.
 */
function moulding(scene: Scene, profile: Points, sides = 8): Mesh {
  const faces = new Faces();
  const half = Math.PI / sides;
  let run = 0;
  for (let i = 1; i < profile.length; i++) {
    const [a0, z0] = profile[i - 1];
    const [a1, z1] = profile[i];
    const length = Math.hypot(a1 - a0, z1 - z0);
    for (let s = 0; s < sides; s++) {
      const turn = (s * TAU) / sides;
      const at = (a: number, z: number, end: number) => {
        const r = a / Math.cos(half);
        const angle = turn + end * half;
        return new Vector3(r * Math.sin(angle), r * Math.cos(angle), z);
      };
      const u = (a: number, end: number) => 0.31 * s + end * a * Math.tan(half) * 0.4;
      const v = (n: number) => 0.17 * s + n * 0.4;
      faces.add(
        [at(a0, z0, -1), at(a1, z1, -1), at(a1, z1, 1), at(a0, z0, 1)],
        [
          [u(a0, -1), v(run)],
          [u(a1, -1), v(run + length)],
          [u(a1, 1), v(run + length)],
          [u(a0, 1), v(run)],
        ],
      );
    }
    run += length;
  }
  return faces.build("moulding", scene);
}

/** A flat outline, seen whole from its middle, `depth` thick. */
function cutOut(
  scene: Scene,
  outline: Points,
  front: number,
  depth: number,
  middle: readonly [number, number] = [0, 0],
  grain = 0.4,
): Mesh {
  const faces = new Faces();
  // Always clockwise from the front, whichever way it was drawn.
  const area = outline.reduce((sum, [x, y], i) => {
    const [x1, y1] = outline[(i + 1) % outline.length];
    return sum + x * y1 - x1 * y;
  }, 0);
  if (area > 0) outline = [...outline].reverse();
  const uv = ([x, y]: readonly [number, number]): [number, number] => [x * grain, y * grain];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const at = ([x, y]: readonly [number, number], z: number) => new Vector3(x, y, z);
    faces.add([at(middle, front), at(a, front), at(b, front)], [uv(middle), uv(a), uv(b)]);
    const edge = Math.hypot(b[0] - a[0], b[1] - a[1]) * grain;
    faces.add(
      [at(a, front), at(a, front + depth), at(b, front + depth), at(b, front)],
      [
        [0, 0],
        [0, depth * grain],
        [edge, depth * grain],
        [edge, 0],
      ],
    );
  });
  return faces.build("cut_out", scene);
}

/** A round thing turned on a lathe about the z axis: the profile is [radius, z], middle first. */
function turned(scene: Scene, profile: Points, segments: number): Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const normals: number[] = [];
  const n = profile.length;
  for (let j = 0; j <= segments; j++) {
    const angle = (j * TAU) / segments;
    profile.forEach(([r, z], i) => {
      positions.push(r * Math.sin(angle), r * Math.cos(angle), z);
      uvs.push(r * Math.sin(angle) * 0.6, r * Math.cos(angle) * 0.6 + z);
      if (j === segments || i === n - 1) return;
      const p = j * n + i;
      indices.push(p, p + n, p + 1, p + 1, p + n, p + n + 1);
    });
  }
  VertexData.ComputeNormals(positions, indices, normals);
  for (let i = 0; i < n * 3; i++) {
    const end = segments * n * 3 + i;
    normals[i] = normals[end] = (normals[i] + normals[end]) / 2;
  }
  const data = new VertexData();
  Object.assign(data, { positions, indices, normals, uvs });
  const mesh = new Mesh("turned", scene);
  data.applyToMesh(mesh);
  return mesh;
}

/** Points along a curve from (x, y) pairs, smoothly, for an outline drawn by its few anchors. */
function arc(cx: number, cy: number, r: number, from: number, to: number, steps: number): Points {
  return Array.from({ length: steps + 1 }, (_, k) => {
    const angle = from + ((to - from) * k) / steps;
    return [cx + r * Math.sin(angle), cy + r * Math.cos(angle)] as const;
  });
}
const mirror = (points: Points): Points => points.map(([x, y]) => [-x, y] as const).reverse();

/** Builds the clock under `parent`. */
export function buildHallClock(
  scene: Scene,
  parent: TransformNode | null,
  materials: HallClockMaterials,
  detail: CloseUpDetail,
): HallClock {
  const round = (near: number, far: number) => (detail === "close" ? near : far);
  const meshes: Mesh[] = [];
  const finish = (
    name: string,
    parts: Mesh[],
    material: PBRMaterial,
    of: TransformNode | null = parent,
  ): Mesh => {
    for (const part of parts) part.computeWorldMatrix(true);
    const mesh = Mesh.MergeMeshes(parts, true, true, undefined, false, false);
    if (!mesh) throw new Error(`The clock's ${name} could not be built.`);
    mesh.name = `hall_clock_${name}`;
    mesh.parent = of;
    mesh.material = material;
    meshes.push(mesh);
    return mesh;
  };
  /** A board whose grain runs its long way. */
  const board = (w: number, h: number, d: number, x: number, y: number, z: number): Mesh => {
    const upright = h > w;
    const mesh = cutOut(
      scene,
      upright
        ? [
            [-h / 2, -w / 2],
            [-h / 2, w / 2],
            [h / 2, w / 2],
            [h / 2, -w / 2],
          ]
        : [
            [-w / 2, -h / 2],
            [-w / 2, h / 2],
            [w / 2, h / 2],
            [w / 2, -h / 2],
          ],
      -d / 2,
      d,
    );
    if (upright) mesh.rotation.z = Math.PI / 2;
    mesh.position.set(x, y, z);
    return mesh;
  };
  const disc = (name: string, radius: number, material: PBRMaterial): Mesh => {
    const faces = new Faces();
    const rim = arc(0, 0, 1, 0, TAU, round(96, 40));
    for (let i = 1; i < rim.length; i++)
      faces.add(
        ([[0, 0], rim[i - 1], rim[i]] as const).map(
          ([x, y]) => new Vector3(x * radius, y * radius, 0),
        ),
        ([[0, 0], rim[i - 1], rim[i]] as const).map(
          ([x, y]) => [(x + 1) / 2, (y + 1) / 2] as const,
        ),
      );
    return finish(name, [faces.build(name, scene)], material);
  };

  // ---- The case: mitred rosewood about the dial, then the pendulum's box and its brackets.
  const wood = [
    moulding(scene, [
      [0, -0.34],
      [1.2, -0.34],
      [1.2, -0.41],
      [1.215, -0.44],
      [1.24, -0.455],
      [1.275, -0.455],
      [1.3, -0.44],
      [1.32, -0.415],
      [1.44, -0.4],
      [1.47, -0.375],
      [1.485, -0.335],
      [1.485, -0.3],
      [1.52, -0.28],
      [1.55, -0.24],
      [1.56, -0.19],
      [1.56, 0],
    ]),
  ];
  const { top, bottom, half, front, stile } = BOX;
  const middle = (top + bottom) / 2;
  const height = top - bottom;
  for (const side of [-1, 1]) {
    wood.push(board(0.1, height, -front, side * (half - 0.05), middle, front / 2));
    wood.push(board(stile, height, 0.07, side * (half - stile / 2), middle, front - 0.03));
    // A scrolled bracket under each shoulder.
    const bracket: Points = [
      [half - 0.02, -0.9],
      [half + 0.36, -0.86],
      [half + 0.385, -1.06],
      [half + 0.36, -1.16],
      [half + 0.3, -1.2],
      ...Array.from({ length: round(12, 5) + 1 }, (_, k) => {
        const share = k / round(12, 5);
        return [half + 0.05 + 0.23 * (1 - share) ** 2.2, -1.24 - 0.62 * share] as const;
      }),
      [half + 0.06, -1.92],
      [half + 0.035, -1.97],
      [half - 0.02, -1.99],
    ];
    wood.push(
      cutOut(scene, side > 0 ? bracket : mirror(bracket), front + 0.1, 0.24, [
        side * (half + 0.03),
        -1.2,
      ]),
    );
  }
  wood.push(board(half * 2, 0.16, 0.07, 0, bottom + 0.08, front - 0.03));
  wood.push(board(half * 2 + 0.14, 0.09, 0.56, 0, bottom - 0.02, -0.28));
  wood.push(board(half * 2 + 0.04, 0.06, 0.49, 0, bottom - 0.09, -0.245));
  // The foot: an apron cut in a double curve, with a turned drop.
  const apron: Points = [
    [0, bottom - 0.12],
    [half - 0.06, bottom - 0.12],
    ...arc(half - 0.2, bottom - 0.14, 0.14, 1.6, 2.9, round(6, 3)),
    ...arc(0.62, bottom + 0.04, 0.33, 2.55, 3.5, round(8, 4)),
    ...arc(0, bottom - 0.06, 0.4, 2.2, Math.PI, round(10, 5)),
  ];
  wood.push(
    cutOut(scene, [...apron, ...mirror(apron).slice(1, -1)], -0.38, 0.36, [0, bottom - 0.2]),
  );
  finish("case", wood, materials.wood);
  finish("inside", [board(half * 2 - 0.1, height, 0.04, 0, middle, -0.05)], materials.inside);

  // ---- Brass: the dial's bezel with its hinge and catch, an inlaid line, the door's fillet.
  const brass = [
    turned(
      scene,
      [
        [0.97, -0.4],
        [0.985, -0.425],
        [1.0, -0.435],
        [1.02, -0.425],
        [1.035, -0.44],
        [1.06, -0.49],
        [1.09, -0.505],
        [1.12, -0.49],
        [1.145, -0.44],
        [1.155, -0.39],
        [1.175, -0.375],
        [1.18, -0.34],
      ],
      round(160, 48),
    ),
    moulding(scene, [
      [1.358, -0.405],
      [1.362, -0.42],
      [1.386, -0.418],
      [1.39, -0.4],
    ]),
  ];
  const pin = (x: number, y: number, z: number, r: number, h: number): Mesh => {
    const mesh = CreateCylinder(
      "pin",
      { diameter: r * 2, height: h, tessellation: round(24, 10) },
      scene,
    );
    mesh.position.set(x, y, z);
    return mesh;
  };
  for (const y of [-0.14, 0, 0.14]) brass.push(pin(-1.2, y, -0.43, 0.032, 0.13));
  brass.push(pin(1.2, 0, -0.42, 0.045, 0.16));
  const open = half - stile;
  const doorTop = top - 0.16;
  const doorBottom = bottom + 0.16;
  const strip = (w: number, h: number, x: number, y: number) => {
    const mesh = CreateBox("strip", { width: w, height: h, depth: 0.04 }, scene);
    mesh.position.set(x, y, front - 0.045);
    return mesh;
  };
  brass.push(
    strip(0.028, doorTop - doorBottom, -open, (doorTop + doorBottom) / 2),
    strip(0.028, doorTop - doorBottom, open, (doorTop + doorBottom) / 2),
    strip(open * 2, 0.028, 0, doorBottom),
  );
  const knob = turned(
    scene,
    [
      [0, -0.12],
      [0.035, -0.11],
      [0.05, -0.085],
      [0.035, -0.06],
      [0.022, -0.04],
      [0.05, -0.01],
      [0.055, 0],
    ],
    round(32, 12),
  );
  knob.position.set(half - stile / 2, -2.15, front - 0.065);
  // The drop under the foot, turned on its own axis.
  const drop = turned(
    scene,
    [
      [0, -0.2],
      [0.03, -0.19],
      [0.045, -0.16],
      [0.03, -0.13],
      [0.07, -0.09],
      [0.09, -0.05],
      [0.07, 0],
    ],
    round(32, 12),
  );
  drop.rotation.x = -Math.PI / 2;
  drop.position.set(0, bottom - 0.44, -0.2);
  // The ring it hangs by.
  const ring = turned(scene, arc(0.12, 0, 0.022, TAU, 0, round(14, 6)), round(40, 16));
  ring.position.set(0, 1.64, -0.08);
  brass.push(knob, drop, ring);
  finish("brass", brass, materials.brass);

  // ---- The dial, and behind its window the moon and sun.
  const dial = disc("dial", 1, materials.dial);
  dial.position.z = DIAL_Z;
  const sky = disc("sky", SKY.radius, materials.sky);
  sky.position.set(0, SKY.y, DIAL_Z + 0.03);

  // ---- The hands: pierced, blued, each with a tail past the middle.
  const hand = (
    name: string,
    reach: number,
    eye: number,
    width: number,
    z: number,
    material: PBRMaterial,
  ): Mesh => {
    const ringAt = reach * 0.66;
    const right: Points = [
      [0, -0.2],
      [width * 1.5, -0.17],
      [width * 1.1, -0.12],
      [width * 0.8, 0],
      [width * 0.6, ringAt - eye * 0.8],
    ];
    const stem: Points = [...right, ...mirror(right.slice(1))];
    const tip: Points = [
      [width * 0.5, ringAt + eye * 0.85],
      [width * 1.9, ringAt + eye * 1.45],
      [width * 1.15, ringAt + eye * 2.1],
      [0, reach],
    ];
    const parts = [
      cutOut(scene, stem, -0.012, 0.024, [0, 0]),
      cutOut(scene, [...tip, ...mirror(tip.slice(0, -1))], -0.012, 0.024, [0, ringAt + eye * 1.5]),
      turned(
        scene,
        [
          [eye * 0.62, 0.012],
          [eye * 0.62, -0.012],
          [eye, -0.012],
          [eye, 0.012],
        ],
        round(40, 16),
      ),
      turned(
        scene,
        [
          [0, -0.014],
          [0.09, -0.014],
          [0.09, 0.012],
        ],
        round(40, 16),
      ),
    ];
    parts[2].position.y = ringAt;
    const mesh = finish(name, parts, material);
    mesh.position.z = z;
    return mesh;
  };
  const hourHand = hand("hour_hand", 0.6, 0.085, 0.034, HANDS_Z + 0.03, materials.hands[0]);
  const minuteHand = hand("minute_hand", 0.91, 0.06, 0.026, HANDS_Z - 0.02, materials.hands[1]);
  finish(
    "nut",
    [
      turned(
        scene,
        [
          [0, HANDS_Z - 0.075],
          [0.03, HANDS_Z - 0.07],
          [0.045, HANDS_Z - 0.045],
          [0.055, HANDS_Z - 0.03],
          [0.055, DIAL_Z],
        ],
        round(40, 14),
      ),
    ],
    materials.brass,
  );

  // ---- The coiled gong, and the pendulum in front of it.
  const coil = Array.from({ length: round(180, 70) }, (_, k) => {
    const share = k / (round(180, 70) - 1);
    const angle = share * TAU * 4.5;
    const r = 0.12 + share * 0.36;
    return new Vector3(r * Math.sin(angle), -2.1 + r * Math.cos(angle), -0.1);
  });
  finish(
    "gong",
    [CreateTube("coil", { path: coil, radius: 0.014, tessellation: round(10, 5) }, scene)],
    materials.gong,
  );
  const pendulum = new TransformNode("hall_clock_pendulum", scene);
  pendulum.parent = parent;
  pendulum.position.set(0, PIVOT_Y, -0.24);
  const BOB = -1.2;
  const rods = [-0.07, 0, 0.07].map((x) => {
    const rod = pin(x, BOB / 2, 0, x ? 0.014 : 0.018, -BOB);
    return rod;
  });
  const bob = turned(
    scene,
    [
      [0, -0.085],
      [0.08, -0.083],
      [0.1, -0.072],
      [0.12, -0.078],
      [0.2, -0.066],
      [0.215, -0.054],
      [0.23, -0.06],
      [0.27, -0.048],
      [0.3, -0.045],
      [0.325, -0.02],
      [0.33, 0],
      [0.3, 0.03],
    ],
    round(96, 32),
  );
  bob.position.y = BOB;
  const bars = [-0.45, -0.8].map((y) => {
    const bar = CreateBox("bar", { width: 0.2, height: 0.035, depth: 0.05 }, scene);
    bar.position.y = y;
    return bar;
  });
  finish(
    "pendulum_brass",
    [...rods, ...bars, bob, pin(0, BOB - 0.37, 0, 0.03, 0.1)],
    materials.brass,
    pendulum,
  );

  const pane = new Faces();
  const w = open;
  pane.add(
    [
      new Vector3(-w, doorBottom, 0),
      new Vector3(-w, doorTop, 0),
      new Vector3(w, doorTop, 0),
      new Vector3(w, doorBottom, 0),
    ],
    [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
    ],
  );
  const glass = finish("glass", [pane.build("pane", scene)], materials.glass);
  glass.position.z = front - 0.02;

  return { hourHand, minuteHand, sky, pendulum, glass, meshes };
}

/** Sets the hands and the moon to a time. */
export function poseClock(
  clock: Pick<HallClock, "hourHand" | "minuteHand" | "sky">,
  { hourAngle, minuteAngle, skyAngle }: ReturnType<typeof clockAngles>,
): void {
  clock.hourHand.rotation.z = -hourAngle;
  clock.minuteHand.rotation.z = -minuteAngle;
  clock.sky.rotation.z = -skyAngle;
}
