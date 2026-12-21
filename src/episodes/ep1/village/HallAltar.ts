import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";
import { TurnedWork, type LatheLay, type Turn } from "@/shared/TurnedWork";
import { deadLotuses, shedWax, sootedWall, spentIncense, sunken } from "./AltarYears";
import { boxUvs, type Surface } from "./FuneralTextures";
import { LevelParts } from "./LevelParts";

/**
 * What the altar's pieces are made of, by the level's material names. `metres` 0 keeps the
 * piece's own picture coordinates; `boards` lays the grain along each board.
 */
export const ALTAR_SURFACES: Readonly<Record<string, Surface & { boards?: boolean }>> = {
  M_hall_altar_wood: {
    map: "oa_teak",
    worn: true,
    boards: true,
    metres: 0.62,
    tint: "#fff4e6",
    roughness: 1,
    relief: 0.5,
  },
  M_hall_altar_end: {
    map: "oa_rose",
    worn: true,
    boards: true,
    metres: 0.5,
    tint: "#ffffff",
    roughness: 1,
    relief: 0.4,
  },
  M_hall_altar_brass: {
    map: "oa_brass",
    worn: true,
    metres: 0.12,
    tint: "#c2a878",
    roughness: 1,
    metallic: 0.88,
    relief: 0.6,
  },
  M_rv_brass_old: {
    map: "al_brass",
    worn: true,
    metres: 0.1,
    tint: "#b89c72",
    roughness: 1.1,
    metallic: 0.85,
    relief: 0.5,
  },
  M_hr_gilt: {
    map: "al_brass",
    worn: true,
    metres: 0.14,
    tint: "#d8c39a",
    roughness: 1,
    metallic: 0.88,
    relief: 0.6,
  },
  M_offering_rice: {
    map: "al_rice",
    worn: true,
    metres: 0.055,
    tint: "#f4ecdc",
    roughness: 1,
    relief: 0.5,
  },
  M_phra_phum_offering_clay: {
    map: "al_clay",
    worn: true,
    metres: 0.09,
    tint: "#ffffff",
    roughness: 1,
    relief: 0.45,
  },
  M_hall_altar_ash: { map: "al_ash", metres: 0, tint: "#d2cabe", roughness: 1, relief: 0.5 },
  M_hall_altar_clay: {
    map: "al_clay",
    worn: true,
    metres: 0.1,
    tint: "#c9b4a4",
    roughness: 0.95,
    relief: 0.45,
  },
  M_hall_altar_fibre: { map: "prop_cotton_skein", metres: 0.03, tint: "#cdbf9c", roughness: 0.95 },
  M_shrine_folded_banana_leaf: {
    map: "al_leaf",
    worn: true,
    metres: 0,
    tint: "#d8d8d0",
    roughness: 1,
    thin: true,
    relief: 0.6,
  },
  M_rv_black_lacquer: {
    map: "al_lacquer",
    worn: true,
    metres: 0.16,
    tint: "#ffffff",
    roughness: 1,
    relief: 0.25,
  },
  M_rv_black_satin: {
    map: "al_satin",
    worn: true,
    metres: 0.05,
    tint: "#8a8790",
    roughness: 1,
    sheen: "#2c2b32",
  },
  M_rv_photo_sok_blue: {
    map: "oa_photo",
    metres: 0,
    tint: "#b4aea2",
    roughness: 0.95,
    relief: 0.12,
  },
  M_hr_red_lacquer: { map: "khmer_lacquer", metres: 0.3, tint: "#e0b8a8", roughness: 0.32 },
};

/** Where the altar stands (world; tools/areas/hall_altar.py): its step, and its upper shelf. */
const STEP = 3.6;
const SHELF = 3.95;
/** How much the whole cabinet lights up when it can be used (`Interaction.add`). */
export const ALTAR_GLOW = 0.12;
/** The vases' middles: the lotus stalks must come out of their mouths. */
export const ALTAR_VASES = { x: 0.5, z: -17.28, mouth: SHELF + 0.2 } as const;
const CANDLES = { x: 0.25, z: -17.25 } as const;
const POT = new Vector3(0, SHELF, -17.25);

/* ---------------------------------------------------------------------------- the profiles */

/** A run of a profile that wears the chased band instead of plain metal. */
export interface Turned {
  profile: readonly Turn[];
  chased?: { from: number; to: number; repeats: number };
  segments?: number;
  /** How much of the piece one repeat of the brass covers (m). */
  metres?: number;
}

const VASE: Turned = {
  segments: 56,
  chased: { from: 11, to: 17, repeats: 2 },
  profile: [
    [0, 0.0005],
    [0.033, 0.0005],
    [0.0385, 0.003],
    [0.0395, 0.0075],
    [0.0365, 0.012],
    [0.027, 0.018],
    [0.0225, 0.0255],
    [0.0232, 0.032],
    [0.0268, 0.035],
    [0.0268, 0.0385],
    [0.0242, 0.0415],
    [0.031, 0.052, 0],
    [0.0365, 0.062, 0.22],
    [0.0405, 0.073, 0.42],
    [0.0428, 0.084, 0.6],
    [0.0432, 0.094, 0.76],
    [0.042, 0.103, 0.9],
    [0.04, 0.11, 1],
    [0.0355, 0.122],
    [0.0285, 0.1365],
    [0.0215, 0.151],
    [0.0172, 0.1625],
    [0.0192, 0.1655],
    [0.0192, 0.169],
    [0.0158, 0.172],
    [0.0146, 0.181],
    [0.016, 0.19],
    [0.0205, 0.1975],
    [0.0225, 0.2012],
    [0.0218, 0.2042],
    [0.0192, 0.204],
    [0.0145, 0.195],
    [0.0125, 0.182],
    [0.0125, 0.166],
  ],
};

const CANDLESTICK: Turned = {
  segments: 48,
  profile: [
    [0, 0.0005],
    [0.0465, 0.0005],
    [0.0505, 0.0035],
    [0.0505, 0.0078],
    [0.0475, 0.011],
    [0.0455, 0.0108],
    [0.0365, 0.0165],
    [0.0235, 0.0245],
    [0.016, 0.0335],
    [0.0152, 0.0375],
    [0.0208, 0.04],
    [0.0222, 0.0432],
    [0.0208, 0.0465],
    [0.0148, 0.049],
    [0.0118, 0.0575],
    [0.0122, 0.07],
    [0.0148, 0.085],
    [0.0152, 0.089],
    [0.0192, 0.0915],
    [0.0192, 0.096],
    [0.0148, 0.0985],
    [0.0132, 0.104],
    [0.0178, 0.1165],
    [0.0268, 0.1265],
    [0.0345, 0.1325],
    [0.0362, 0.137],
    [0.0346, 0.1408],
    [0.0305, 0.1398],
    [0.0215, 0.1352],
    [0.0175, 0.137],
    [0.0172, 0.1468],
    [0.0155, 0.1478],
    [0.0132, 0.146],
  ],
};

const BURNER: Turned = {
  segments: 64,
  chased: { from: 4, to: 8, repeats: 3 },
  profile: [
    [0, 0.0055],
    [0.044, 0.0055],
    [0.0565, 0.011],
    [0.0645, 0.0205],
    [0.0678, 0.03, 0],
    [0.07, 0.042, 0.26],
    [0.0712, 0.056, 0.56],
    [0.0712, 0.067, 0.8],
    [0.0705, 0.077, 1],
    [0.0685, 0.0818],
    [0.0705, 0.0858],
    [0.0768, 0.0915],
    [0.0792, 0.0965],
    [0.0782, 0.1018],
    [0.0735, 0.1042],
    [0.0675, 0.1025],
    [0.0632, 0.0945],
    [0.0618, 0.084],
    [0.0612, 0.072],
  ],
};

/** A footed offering tray (ជើងពាន) for a radius of 1 and its own 0.07 m of height. */
const tray = (r: number): Turned => ({
  segments: 64,
  chased: { from: 17, to: 20, repeats: 5 },
  profile: [
    [0, 0.0005],
    [0.455 * r, 0.0005],
    [0.48 * r, 0.003],
    [0.478 * r, 0.0072],
    [0.43 * r, 0.0102],
    [0.4 * r, 0.0108],
    [0.29 * r, 0.0165],
    [0.2 * r, 0.0245],
    [0.175 * r, 0.0295],
    [0.218 * r, 0.0322],
    [0.225 * r, 0.0352],
    [0.21 * r, 0.0382],
    [0.168 * r, 0.0405],
    [0.175 * r, 0.047],
    [0.26 * r, 0.0545],
    [0.5 * r, 0.0602],
    [0.86 * r, 0.0632],
    [0.925 * r, 0.0655, 0],
    [0.97 * r, 0.0738, 0.36],
    [1.005 * r, 0.0822, 0.7],
    [1.03 * r, 0.09, 1],
    [1.06 * r, 0.0918],
    [1.066 * r, 0.0942],
    [1.045 * r, 0.096],
    [1.012 * r, 0.0945],
    [0.965 * r, 0.0805],
    [0.915 * r, 0.0685],
    [0.86 * r, 0.0655],
    [0, 0.0645],
  ],
});

/** A brass spittoon (កន្ថោរ), 0.16 m high: where the betel chewed before him went. */
const SPITTOON: Turned = {
  metres: 0.31,
  segments: 64,
  chased: { from: 8, to: 13, repeats: 4 },
  profile: [
    [0, 0.0005],
    [0.066, 0.0005],
    [0.0705, 0.0035],
    [0.0705, 0.0085],
    [0.066, 0.0125],
    [0.06, 0.0155],
    [0.0585, 0.021],
    [0.066, 0.029],
    [0.0775, 0.0405, 0],
    [0.085, 0.052, 0.26],
    [0.089, 0.064, 0.5],
    [0.0895, 0.074, 0.7],
    [0.087, 0.083, 0.88],
    [0.0835, 0.0895, 1],
    [0.074, 0.1005],
    [0.06, 0.1105],
    [0.0505, 0.1165],
    [0.053, 0.1195],
    [0.053, 0.1225],
    [0.0495, 0.1255],
    [0.0515, 0.1335],
    [0.061, 0.1425],
    [0.0785, 0.1515],
    [0.0965, 0.1568],
    [0.1, 0.159],
    [0.0985, 0.1615],
    [0.094, 0.1608],
    [0.076, 0.1552],
    [0.058, 0.1455],
    [0.048, 0.1335],
    [0.046, 0.12],
    [0.058, 0.1035],
    [0.08, 0.08],
    [0.083, 0.062],
    [0.07, 0.036],
    [0, 0.03],
  ],
};

const DISH: Turned = {
  segments: 40,
  profile: [
    [0, 0.0005],
    [0.027, 0.0005],
    [0.029, 0.003],
    [0.0375, 0.0062],
    [0.0425, 0.0118],
    [0.0432, 0.0142],
    [0.0412, 0.015],
    [0.0375, 0.0112],
    [0.029, 0.0088],
    [0.0165, 0.0082],
    [0.0152, 0.0105],
    [0.0135, 0.0105],
    [0.0125, 0.0082],
    [0, 0.0082],
  ],
};

/** A rice bowl for a rim of 1 and a height of 1: its picture runs up the outside and in. */
export const bowl = (r: number, h: number): Turn[] =>
  (
    [
      [0, 0.06, 0],
      [0.41, 0.06, 0.004],
      [0.425, 0, 0.012],
      [0.485, 0, 0.026],
      [0.495, 0.11, 0.05],
      [0.48, 0.135, 0.066],
      [0.6, 0.2, 0.12],
      [0.74, 0.34, 0.2],
      [0.855, 0.52, 0.29],
      [0.935, 0.72, 0.38],
      [0.98, 0.89, 0.455],
      [1.0, 0.975, 0.488],
      [0.992, 1.0, 0.5],
      [0.965, 0.995, 0.512],
      [0.935, 0.89, 0.555],
      [0.885, 0.7, 0.64],
      [0.8, 0.5, 0.74],
      [0.66, 0.32, 0.85],
      [0.48, 0.21, 0.94],
      [0, 0.18, 1],
    ] as const
  ).map(([a, b, v]) => [a * r, b * h, v]);

/** A water cup for a rim of 1 and a height of 1. */
export const CUP: readonly Turn[] = [
  [0, 0.02],
  [0.6, 0.02],
  [0.66, 0],
  [0.7, 0.03],
  [0.72, 0.12],
  [0.8, 0.32],
  [0.88, 0.55],
  [0.95, 0.78],
  [1.0, 0.95],
  [0.99, 0.99],
  [0.955, 1],
  [0.92, 0.975],
  [0.88, 0.78],
  [0.81, 0.55],
  [0.7, 0.3],
  [0.5, 0.16],
  [0, 0.13],
];

/** Turns a piece at `at`: its plain metal into one work, its chased band into another. */
export function turn(
  { profile, chased: band, segments, metres = 0.12 }: Turned,
  at: Vector3,
  plain: TurnedWork,
  fine: TurnedWork,
): void {
  const lay: LatheLay = { segments, metres, grime: 0.6 };
  const bare = (run: readonly Turn[]): Turn[] => run.map(([r, y]) => [r, y] as const);
  if (!band) {
    plain.lathe(profile, at, lay);
    return;
  }
  plain.lathe(bare(profile.slice(0, band.from + 1)), at, lay);
  fine.lathe(profile.slice(band.from, band.to + 1), at, { segments, repeats: band.repeats });
  plain.lathe(bare(profile.slice(band.to)), at, lay);
}

/* ----------------------------------------------------------------------- boards and joints */

/**
 * Lays the wood's grain along each board of a joined piece, every board cut from its own part
 * of the tree: its picture starts elsewhere, its tone is its own, and its bevelled edges are
 * rubbed lighter than its faces.
 */
export function boardUvs(mesh: Mesh, metres: number): void {
  const indices = mesh.getIndices();
  const points = mesh.getVerticesData(VertexBuffer.PositionKind);
  const lit = mesh.getVerticesData(VertexBuffer.NormalKind);
  if (!indices || !points || !lit) return;
  if (mesh.geometry && mesh.geometry.meshes.length > 1) mesh.makeGeometryUnique();
  const world = mesh.computeWorldMatrix(true);
  const at: Vector3[] = [];
  for (let i = 0; i < points.length; i += 3)
    at.push(Vector3.TransformCoordinates(Vector3.FromArray(points, i), world));
  // Corners in the same place belong to the same board.
  const parent = at.map((_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const placed = new Map<string, number>();
  at.forEach((p, i) => {
    const key = `${Math.round(p.x * 2e4)},${Math.round(p.y * 2e4)},${Math.round(p.z * 2e4)}`;
    const first = placed.get(key);
    if (first === undefined) placed.set(key, i);
    else parent[root(i)] = root(first);
  });
  for (let i = 0; i < indices.length; i += 3) {
    parent[root(indices[i])] = root(indices[i + 1]);
    parent[root(indices[i + 2])] = root(indices[i + 1]);
  }
  const boards = new Map<number, { lo: Vector3; hi: Vector3; own: number[] }>();
  const random = seededRandom(7731);
  at.forEach((p, i) => {
    const r = root(i);
    let board = boards.get(r);
    if (!board) {
      board = { lo: p.clone(), hi: p.clone(), own: [random(), random(), random()] };
      boards.set(r, board);
    }
    board.lo.minimizeInPlace(p);
    board.hi.maximizeInPlace(p);
  });
  const out = {
    positions: [] as number[],
    normals: [] as number[],
    uvs: [] as number[],
    colors: [] as number[],
  };
  const faces: number[] = [];
  const made = new Map<string, number>();
  const face = new Vector3();
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [at[indices[i]], at[indices[i + 1]], at[indices[i + 2]]];
    Vector3.CrossToRef(b.subtract(a), c.subtract(a), face);
    face.normalize();
    const look = [Math.abs(face.x), Math.abs(face.y), Math.abs(face.z)];
    const side = look.indexOf(Math.max(...look));
    const edge = look[side] < 0.94;
    const { lo, hi, own } = boards.get(root(indices[i]))!;
    const size = hi.subtract(lo).asArray();
    const long = size.indexOf(Math.max(...size));
    const shade = edge ? 1 : 0.7 + own[2] * 0.18;
    // Grain (u) runs down the board; on its cut end, whichever way is left.
    const u = side === long ? (long + 1) % 3 : long;
    const v = 3 - side - u;
    for (let k = 0; k < 3; k++) {
      const corner = indices[i + k];
      const key = `${corner},${side},${edge ? 1 : 0}`;
      let index = made.get(key);
      if (index === undefined) {
        index = out.positions.length / 3;
        made.set(key, index);
        const p = at[corner].asArray();
        for (let n = 0; n < 3; n++) {
          out.positions.push(points[corner * 3 + n]);
          out.normals.push(lit[corner * 3 + n]);
        }
        // End grain is fine and close.
        const close = side === long ? 2.6 : 1;
        out.uvs.push((p[u] / metres) * close + own[0], (p[v] / metres) * close + own[1]);
        out.colors.push(shade, shade * (edge ? 0.97 : 1), shade * (edge ? 0.92 : 1), 1);
      }
      faces.push(index);
    }
  }
  for (const kind of mesh.getVerticesDataKinds()) mesh.removeVerticesData(kind);
  mesh.setVerticesData(VertexBuffer.PositionKind, out.positions, false, 3);
  mesh.setVerticesData(VertexBuffer.NormalKind, out.normals, false, 3);
  mesh.setVerticesData(VertexBuffer.UVKind, out.uvs, false, 2);
  mesh.setVerticesData(VertexBuffer.ColorKind, out.colors, false, 4);
  mesh.setIndices(faces, out.positions.length / 3);
  mesh.refreshBoundingInfo();
}

/* ------------------------------------------------------------------------------- the altar */

/**
 * Remakes the family altar upstairs, down to the rice: the cabinet's boards get their own
 * grain, the brass is turned and chased anew, the candles have run, the bowl is painted, the
 * oranges are oranges. The level's small things keep their places and their names; runs before
 * the statics are merged.
 */
export function refineHallAltar(scene: Scene, container: AssetContainer): void {
  const random = seededRandom(19980516);
  const { surfacer, live, named, spent, own, add, stuff } = new LevelParts(scene, container);

  // What the level has, in its real stuff.
  for (const material of container.materials) {
    if (!(material instanceof PBRMaterial)) continue;
    const surface = ALTAR_SURFACES[material.name];
    if (surface)
      surfacer.dress(
        material,
        surface,
        surface.metres === 0 && material.name !== "M_hall_altar_ash",
      );
    // Two candles and the incense burn a hand from his face: the print must not burn out.
    if (material.name === "M_rv_photo_sok_blue") {
      material.directIntensity = 0.42;
      material.metallicF0Factor = 0.15;
    }
    if (material.name === "M_shrine_folded_banana_leaf" && material.albedoTexture) {
      material.albedoTexture.hasAlpha = true;
      material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
      material.alphaCutOff = 0.5;
    }
    if (material.name === "M_rv_frame_glass") {
      // Years of dust, thick in the corners: that is how you know there is glass. Never cracked.
      material.albedoTexture = surfacer.texture("oa_glass_bc", true);
      material.albedoTexture.hasAlpha = true;
      material.useAlphaFromAlbedoTexture = true;
      material.albedoColor = new Color3(0.4, 0.39, 0.36);
      material.alpha = 1;
      material.roughness = 0.08;
      material.directIntensity = 0.12;
    }
    if (
      material.name === "Material.014" &&
      /banana/.test(material.albedoTexture?.name ?? "banana")
    ) {
      surfacer.drop(material.albedoTexture);
      material.albedoTexture = surfacer.texture("al_banana_bc", true);
      material.albedoColor = new Color3(0.54, 0.5, 0.4);
    }
    if (/^food_(pears_asian|apple)_01$/.test(material.name))
      material.albedoColor = new Color3(0.72, 0.68, 0.62);
  }
  surfacer.sweep(container);
  for (const mesh of live()) {
    const surface = ALTAR_SURFACES[mesh.material?.name ?? ""];
    if (!surface?.metres) continue;
    if (surface.boards) boardUvs(mesh, surface.metres);
    else boxUvs(mesh, surface.metres);
  }

  // Sok's photograph stands on two dark steps of the cabinet's own wood.
  const rosewood = container.materials.find((m) => m.name === "M_hall_altar_end");
  for (const block of named("M_hr_dark_teak", /^hall_altar_review/)) {
    if (!rosewood) break;
    block.material = rosewood;
    boardUvs(block, ALTAR_SURFACES.M_hall_altar_end.metres);
  }

  /* The brass, turned anew. */
  const brass = own("M_al_brass", {
    map: "al_brass",
    worn: true,
    metres: 0,
    tint: "#c8ae80",
    roughness: 1,
    metallic: 0.9,
    relief: 0.7,
  });
  const chased = own("M_al_chased", {
    map: "al_chased",
    worn: true,
    metres: 0,
    tint: "#c8ae80",
    roughness: 1,
    metallic: 0.9,
    relief: 0.7,
  });
  // His own brass has not seen a cloth in years; the house's other brass has.
  const black = own("M_oa_brass", {
    map: "oa_brass",
    worn: true,
    metres: 0,
    tint: "#c8ae80",
    roughness: 1,
    metallic: 0.8,
    relief: 0.8,
  });
  const blackChased = own("M_oa_chased", {
    map: "oa_chased",
    worn: true,
    metres: 0,
    tint: "#d8c090",
    roughness: 1,
    metallic: 0.8,
    relief: 0.9,
  });
  const ware = /^hall_altar_brassware/;
  const shelfBrass = [...named("M_hall_altar_brass", ware), ...named("M_hall_altar_edge", ware)];
  if (shelfBrass.length) {
    spent(shelfBrass);
    const plain = new TurnedWork();
    const fine = new TurnedWork();
    for (const side of [-1, 1]) {
      turn(VASE, new Vector3(side * ALTAR_VASES.x, SHELF, ALTAR_VASES.z), plain, fine);
      turn(CANDLESTICK, new Vector3(side * CANDLES.x, SHELF, CANDLES.z), plain, fine);
    }
    turn(BURNER, POT, plain, fine);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.5;
      plain.lathe(
        [
          [0, 0],
          [0.0085, 0.0002],
          [0.0108, 0.0032],
          [0.0098, 0.0072],
          [0.0072, 0.0098],
          [0.0088, 0.0165],
        ],
        POT.add(new Vector3(Math.cos(a) * 0.047, 0, Math.sin(a) * 0.047)),
        { segments: 18, metres: 0.12, grime: 0.6 },
      );
    }
    for (const side of [-1, 1]) {
      // An ear on either side, its ends riveted to the pot.
      const ear = (out: number, up: number): Vector3 => POT.add(new Vector3(side * out, up, 0));
      plain.rod(
        [
          ear(0.0675, 0.077),
          ear(0.079, 0.0835),
          ear(0.0915, 0.0845),
          ear(0.0992, 0.075),
          ear(0.0985, 0.0625),
          ear(0.0905, 0.0535),
          ear(0.0785, 0.0505),
          ear(0.0675, 0.0525),
        ],
        0.0034,
      );
      for (const y of [0.077, 0.0525])
        plain.ball(ear(0.0712, y), new Vector3(0.0042, 0.0062, 0.0062), Vector3.Up(), 8, 12);
    }
    const ash = container.materials.find((m) => m.name === "M_hall_altar_ash");
    if (ash instanceof PBRMaterial) {
      spent(named("M_hall_altar_ash", ware));
      add(ashBed(POT, random), "hall_altar_brassware_ash", ash);
    }
    add(plain, "hall_altar_brassware_turned", black);
    add(fine, "hall_altar_brassware_chased", blackChased);
    // The pot is choked with the stumps of every stick burnt here.
    container.meshes.push(spentIncense(scene, POT, new Vector3(0.5, STEP, -17), random));
  }

  /* The two candles before him, burnt a third down, the wax run and set. */
  const wax = container.materials.find((m) => m.name === "M_phra_phum_beeswax");
  const oldWax = named("M_hall_altar_wax", ware);
  if (oldWax.length && wax instanceof PBRMaterial) {
    spent(oldWax);
    const work = new TurnedWork(true);
    for (const side of [-1, 1])
      work.lathe(
        ...candle(new Vector3(side * CANDLES.x, SHELF + 0.1455, CANDLES.z), 0.16, 0.0132, random),
      );
    add(work, "hall_altar_brassware_wax", wax);
    const old = own("M_oa_wax", { map: "fu_wax", metres: 0, tint: "#b8a27c", roughness: 0.52 });
    const shed = new TurnedWork(true);
    const wicks = new TurnedWork(true);
    for (const side of [-1, 1]) {
      shed.append(shedWax(new Vector3(side * CANDLES.x, SHELF, CANDLES.z), random));
      // The ends of older candles, stuck in what they shed.
      for (const [x, z, high, thick] of [
        [0.062, 0.046, 0.03, 0.0115],
        [-0.056, 0.062, 0.017, 0.0125],
      ]) {
        const foot = new Vector3(side * (CANDLES.x + x), SHELF + 0.001, CANDLES.z + z);
        shed.lathe(...candle(foot, high, thick, random));
        const top = foot.add(new Vector3(0, high * 0.965, 0));
        wicks.rod(
          [
            top,
            top.add(new Vector3(0.0004, 0.003, 0)),
            top.add(new Vector3(0.0021, 0.0056, 0.001)),
          ],
          0.0007,
          0.05,
          6,
        );
      }
    }
    add(shed, "hall_altar_old_wax", old);
    const char = stuff("M_offering_char");
    if (char) add(wicks, "hall_altar_old_wicks", char);
  }

  /* The lotuses, dead in their vases. */
  if (shelfBrass.length) {
    const petals = new TurnedWork(true);
    const stalks = new TurnedWork(true);
    for (const side of [-1, 1]) {
      const mouth = new Vector3(side * ALTAR_VASES.x, ALTAR_VASES.mouth, ALTAR_VASES.z);
      const made = deadLotuses(mouth, side, random);
      petals.append(made.petals);
      stalks.append(made.stalks);
    }
    const dry = { worn: true, metres: 0, tint: "#ffffff", roughness: 1, relief: 0.8 };
    add(
      petals,
      "hall_altar_dead_lotus_petals",
      own("M_oa_petal", { map: "oa_petal", thin: true, ...dry }),
    );
    add(stalks, "hall_altar_dead_lotus_stalks", own("M_oa_stalk", { map: "oa_stalk", ...dry }));

    /* The smoke on the wall over it all, and what came down through the smoke. */
    const soot = new PBRMaterial("M_oa_soot", scene);
    soot.albedoTexture = surfacer.texture("oa_soot_bc");
    soot.albedoTexture.hasAlpha = true;
    soot.albedoTexture.wrapU = soot.albedoTexture.wrapV = Texture.CLAMP_ADDRESSMODE;
    soot.useAlphaFromAlbedoTexture = true;
    soot.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    soot.metallic = 0;
    soot.roughness = 0.95;
    soot.zOffset = -1;
    soot.maxSimultaneousLights = 8;
    container.materials.push(soot);
    add(sootedWall(), "hall_altar_soot", soot);
  }

  /* The footed trays, the candle's dish. */
  for (const [name, foot] of [
    ["hall_altar_review", 0.095],
    ["hall_table_offerings", 0.1],
  ] as const) {
    const old = named("M_rv_brass", new RegExp(`^${name}`));
    if (!old.length) continue;
    const at = seat(old[0]);
    spent(old);
    const plain = new TurnedWork();
    const fine = new TurnedWork();
    turn(tray(foot), at, plain, fine);
    if (name === "hall_table_offerings") {
      const dish = named("M_rv_brass_old", /^hall_table_offerings/);
      if (dish.length) {
        const place = seat(dish[0]);
        spent(dish);
        turn(DISH, place, plain, fine);
      }
    }
    const his = name === "hall_altar_review";
    add(plain, `${name}_tray`, his ? black : brass);
    add(fine, `${name}_tray_chased`, his ? blackChased : chased);
  }

  /* The spittoons of the house, this one by the altar first: twelve-sided lumps in the level. */
  for (const old of live().filter((m) => /spittoon/.test(m.name))) {
    const at = seat(old);
    const size = old.getBoundingInfo().boundingBox.extendSizeWorld.y / 0.08;
    const name = old.name;
    spent([old]);
    const plain = new TurnedWork();
    const fine = new TurnedWork();
    const { profile, ...rest } = SPITTOON;
    const scaled = profile.map(([r, y, v]): Turn => [r * size, y * size, v]);
    turn({ ...rest, profile: scaled }, at, plain, fine);
    add(plain, name, brass);
    add(fine, `${name}_chased`, chased);
  }

  /* The bowls: painted porcelain, with the rice in them grain by grain. */
  const porcelain = own("M_al_porcelain", {
    map: "al_porcelain",
    worn: true,
    metres: 0,
    tint: "#ece8dc",
    roughness: 1,
  });
  porcelain.clearCoat.isEnabled = true;
  porcelain.clearCoat.intensity = 0.5;
  porcelain.clearCoat.roughness = 0.12;
  const rice = container.materials.find((m) => m.name === "M_offering_rice");
  // His has stood for weeks: dry, yellow and grey.
  const staleRice = own("M_oa_rice", {
    map: "al_rice",
    worn: true,
    metres: 0,
    tint: "#c6b892",
    roughness: 1,
    relief: 0.5,
  });
  for (const [name, rim, height, spill] of [
    ["hall_altar_review", 0.052, 0.05, 16],
    ["hall_table_offerings", 0.034, 0.035, 5],
  ] as const) {
    const old = named("M_hr_porcelain", new RegExp(`^${name}`));
    const heap = named("M_offering_rice", new RegExp(`^${name}`));
    if (!old.length) continue;
    const at = seat(old[0]);
    spent([...old, ...heap, ...named("M_hr_porcelain_blue", new RegExp(`^${name}`))]);
    const pot = new TurnedWork(true);
    pot.lathe(bowl(rim, height), at, {
      segments: 56,
      repeats: 1,
      // Thrown by hand: not quite round.
      swell: (t, y) => Math.sin(t * Math.PI * 4 + 0.7) * 0.006 * rim * (y / height),
    });
    add(pot, `${name}_bowl`, porcelain);
    if (rice instanceof PBRMaterial)
      add(
        heapOfRice(at, rim, height, spill, random),
        `${name}_rice`,
        name === "hall_altar_review" ? staleRice : rice,
      );
  }

  /* Two little clay cups for his water, thrown on a kick wheel. */
  const clay = container.materials.find((m) => m.name === "M_phra_phum_offering_clay");
  const cups = named("M_phra_phum_offering_clay", /^hall_altar_review/);
  if (cups.length && clay instanceof PBRMaterial) {
    spent(cups);
    const work = new TurnedWork(true);
    const still = new TurnedWork(true);
    const water = named("M_offering_stale_water", /^hall_altar_review/);
    for (const [x, r, h] of [
      [0.68, 0.028, 0.05],
      [0.34, 0.024, 0.035],
    ]) {
      still.lathe(
        [
          [r * 0.89, h * 0.72],
          [r * 0.4, h * 0.718],
          [0, h * 0.718],
        ],
        new Vector3(x, STEP, -17),
        { segments: 32 },
      );
      work.lathe(
        CUP.map(([a, b]) => [a * r, b * h] as const),
        new Vector3(x, STEP, -17),
        {
          segments: 40,
          metres: 0.09,
          swell: (t, y) =>
            r * (0.012 * Math.sin(t * Math.PI * 4 + x * 9) + 0.01 * Math.sin((y / h) * 26)),
        },
      );
    }
    add(work, "hall_altar_review_cups", clay);
    if (water.length) {
      const material = water[0].material as PBRMaterial;
      spent(water);
      add(still, "hall_altar_review_water", material);
    }
  }

  /* The leaves under the fruit, whole, a little sprung off the wood. */
  const frond = container.materials.find((m) => m.name === "M_shrine_folded_banana_leaf");
  for (const [name, x, y, z, w, d, turn] of [
    ["hall_altar_review", -0.62, STEP, -17, 0.21, 0.13, 0.1],
    // Under the bananas and the fruit tray, along the back of the bigger table (VillagePropsPass).
    ["hall_table_offerings", 1.14, 0, -17.3, 0.5, 0.22, 0],
  ] as const) {
    const old = named("M_shrine_folded_banana_leaf", new RegExp(`^${name}`));
    if (!old.length || !(frond instanceof PBRMaterial)) continue;
    const floor = y || old[0].getBoundingInfo().boundingBox.centerWorld.y - 0.0015;
    spent(old);
    add(
      new TurnedWork(true).sheet(26, 12, (u, v) => {
        const [across, along] = [(u - 0.5) * w, (v - 0.5) * d];
        const rim = Math.max(0, Math.abs(v - 0.5) * 2 - 0.72) / 0.28;
        const tip = Math.max(0, Math.abs(u - 0.5) * 2 - 0.86) / 0.14;
        const lift =
          0.0012 +
          0.0011 * (1 + Math.sin(u * 23 + Math.sin(v * 5))) * Math.min(1, Math.abs(v - 0.5) * 4) +
          0.007 * rim ** 2 * (0.6 + 0.4 * Math.sin(u * 17 + (v > 0.5 ? 2 : 0))) +
          0.004 * tip ** 2;
        return new Vector3(
          x + Math.cos(turn) * across - Math.sin(turn) * along,
          floor + lift,
          z + Math.sin(turn) * across + Math.cos(turn) * along,
        );
      }),
      `${name}_leaf`,
      frond,
    );
  }

  /* Oranges, where the level had orange lemons. */
  const peel = own("M_al_orange", {
    map: "al_orange",
    worn: true,
    metres: 0,
    tint: "#dcbfa0",
    roughness: 1,
    relief: 0.5,
  });
  const rotten = own("M_oa_orange", {
    map: "oa_orange",
    worn: true,
    metres: 0,
    tint: "#e6d6c2",
    roughness: 1,
    relief: 0.9,
  });
  for (const old of live().filter((m) => m.material?.name === "M_rv_orange_scan")) {
    const gone = old.name.startsWith("hall_altar_");
    old.computeWorldMatrix(true);
    const box = old.getBoundingInfo().boundingBox;
    const e = box.extendSizeWorld;
    const size = (e.x + e.y + e.z) / 3;
    const lumps = [random() * 6, random() * 6, random() * 6];
    const work = new TurnedWork(true).ball(
      box.centerWorld.add(new Vector3(0, size * 0.96 - e.y, 0)),
      new Vector3(size, size * 0.95, size),
      new Vector3((random() - 0.5) * 1.7, 0.75, (random() - 0.5) * 1.7),
      24,
      32,
      gone
        ? sunken(lumps[0])
        : (round, down) =>
            1 +
            0.012 * Math.sin(round * Math.PI * 4 + lumps[0]) * Math.sin(down * Math.PI) +
            0.01 * Math.sin(down * 7 + lumps[1]) -
            0.1 * Math.exp(-((down / 0.06) ** 2)) -
            0.05 * Math.exp(-(((1 - down) / 0.05) ** 2)),
    );
    const name = old.name;
    spent([old]);
    add(work, name, gone ? rotten : peel);
  }

  /* His bananas have spotted and his pear browned; the others in the house are only ripe. */
  const spoiled = (name: RegExp, as: string, tint: string, map?: string): void => {
    for (const mesh of live().filter((m) => name.test(m.name))) {
      const fresh = mesh.material;
      if (!(fresh instanceof PBRMaterial) || fresh === rotten) continue;
      const gone = fresh.clone(as);
      if (map) gone.albedoTexture = surfacer.texture(map, true);
      gone.albedoColor = Color3.FromHexString(tint).toLinearSpace();
      gone.metallicTexture = null;
      gone.metallic = 0;
      gone.roughness = 0.82;
      container.materials.push(gone);
      mesh.material = gone;
    }
  };
  spoiled(/^hall_altar_bananas/, "M_oa_banana", "#e6dccb", "oa_banana_bc");
  spoiled(/^hall_altar_fruit/, "M_oa_pear", "#b98f58");
  spoiled(/^hall_altar_review_leaf/, "M_oa_leaf", "#dcb488");

  /* What all of it has left on the wood. */
  const marks = new PBRMaterial("M_al_marks", scene);
  marks.albedoTexture = surfacer.texture("al_marks_bc");
  marks.albedoTexture.hasAlpha = true;
  marks.useAlphaFromAlbedoTexture = true;
  marks.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  marks.metallic = 0;
  marks.roughness = 0.75;
  marks.zOffset = -1;
  marks.maxSimultaneousLights = 8;
  container.materials.push(marks);
  const cell = (u: number, v: number): [number, number, number, number] => [u, v, 0.5, 0.5];
  const SHADE = cell(0, 0.5);
  const RING = cell(0.5, 0.5);
  const ASH = cell(0, 0);
  const WAX = cell(0.5, 0);
  const left = new TurnedWork(true);
  const mark = (
    sheet: [number, number, number, number],
    x: number,
    y: number,
    z: number,
    width: number,
    depth = width,
  ): void => {
    left.decal(new Vector3(x, y + 0.0008, z), width, depth, random() * Math.PI * 2, sheet);
  };
  for (const side of [-1, 1]) {
    mark(SHADE, side * ALTAR_VASES.x, SHELF, ALTAR_VASES.z, 0.14);
    mark(SHADE, side * CANDLES.x, SHELF, CANDLES.z, 0.17);
    mark(WAX, side * (CANDLES.x - 0.02), SHELF, CANDLES.z + 0.03, 0.15);
  }
  mark(SHADE, POT.x, SHELF, POT.z, 0.2);
  mark(ASH, POT.x + 0.02, SHELF, POT.z + 0.045, 0.26);
  mark(ASH, POT.x - 0.07, SHELF, POT.z + 0.02, 0.2);
  for (const [x, width] of [
    [0.5, 0.11],
    [0.68, 0.085],
    [0.34, 0.075],
    [-0.33, 0.15],
  ])
    mark(SHADE, x, STEP, -17, width);
  mark(SHADE, -0.3, STEP, -17.21, 0.13);
  mark(RING, 0.6, STEP, -16.965, 0.075);
  mark(RING, 0.275, STEP, -17.03, 0.062);
  mark(WAX, -0.44, STEP, -16.99, 0.1);
  add(left, "hall_altar_marks", marks);
  surfacer.sweep(container);
}

/** The middle of a small thing's foot, in the world. */
export function seat(mesh: Mesh): Vector3 {
  mesh.computeWorldMatrix(true);
  const box = mesh.getBoundingInfo().boundingBox;
  return new Vector3(box.centerWorld.x, box.minimumWorld.y, box.centerWorld.z);
}

/** A hand-rolled candle that has burned: a hollow of melted wax, and runs down its sides. */
export function candle(
  at: Vector3,
  height: number,
  radius: number,
  random: () => number,
): [Turn[], Vector3, LatheLay] {
  const runs = Array.from({ length: 9 }, (_, k) => ({
    at: (k + random() * 0.8) / 9,
    long: height * (0.12 + random() ** 1.6 * 0.72),
    wide: 0.02 + random() * 0.018,
    thick: 0.0012 + random() * 0.0016,
  }));
  // A short stub needs no more corners than show.
  const rows = Math.max(9, Math.min(46, Math.round(height * 290)));
  const profile: Turn[] = [[radius * 1.25, 0]];
  for (let i = 1; i <= rows; i++) profile.push([radius, (height * 0.985 * i) / rows]);
  profile.push(
    [radius * 0.9, height],
    [radius * 0.72, height * 0.993],
    [radius * 0.5, height * 0.974],
    [0, height * 0.968],
  );
  return [
    profile,
    at,
    {
      segments: radius < 0.012 ? 44 : 72,
      metres: 0.083,
      swell: (t, y) => {
        // Rolled by hand, and a little slumped at the foot.
        let out =
          0.00035 * Math.sin(t * Math.PI * 4 + y * 60) + 0.0016 * Math.exp(-((y / 0.006) ** 2));
        for (const run of runs) {
          const away = Math.abs(((t - run.at + 1.5) % 1) - 0.5);
          const end = height - run.long;
          if (y < end - 0.004) continue;
          const bead = 1 + 0.8 * Math.exp(-(((y - end - 0.002) / 0.004) ** 2));
          const down = Math.min(1, (y - end + 0.004) / 0.005);
          out += run.thick * bead * down * Math.exp(-((away / (run.wide * bead ** 0.4)) ** 2));
        }
        return out;
      },
    },
  ];
}

/** Years of incense in the pot: a soft uneven bed, heaped where the sticks stand thickest. */
export function ashBed(
  pot: Vector3,
  random: () => number,
  level = 0.0815,
  wide = 0.0628,
): TurnedWork {
  const work = new TurnedWork(true);
  const METRES = 0.09;
  const scale = wide / 0.0628;
  const heaps = Array.from({ length: 16 }, () => {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * 0.052 * scale;
    return [
      Math.cos(a) * r,
      Math.sin(a) * r,
      (0.005 + random() * 0.011) * scale,
      random() * 0.0045 * scale,
    ];
  });
  const height = (x: number, z: number): number => {
    let up = level + 0.004 * scale * (1 - Math.hypot(x, z) / wide);
    for (const [hx, hz, spread, high] of heaps)
      up += high * Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / spread ** 2);
    return up;
  };
  const polar = (u: number, v: number): [number, number] => {
    // Into the brass at the edge, so no light shows round it.
    const r = 0.0004 + v * wide;
    return [Math.cos(u * Math.PI * 2) * r, Math.sin(u * Math.PI * 2) * r];
  };
  work.sheet(
    56,
    18,
    (u, v) => {
      const [x, z] = polar(u, v);
      return pot.add(new Vector3(x, height(x, z), z));
    },
    (u, v) => {
      const [x, z] = polar(u, v);
      return [x / METRES + 0.5, z / METRES + 0.5];
    },
  );
  // The ash of a stick falls in one piece and lies there, curled, until it is stirred.
  for (let k = 0; k < 26; k++) {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * 0.05 * scale;
    const way = random() * Math.PI * 2;
    const long = 0.003 + random() ** 2 * 0.01;
    const bow = (random() - 0.5) * 0.5 * long;
    const thick = 0.0009 + random() * 0.0005;
    const at = (t: number): Vector3 => {
      const side = bow * (1 - (2 * t - 1) ** 2);
      const x = Math.cos(a) * r + Math.cos(way) * long * (t - 0.5) - Math.sin(way) * side;
      const z = Math.sin(a) * r + Math.sin(way) * long * (t - 0.5) + Math.cos(way) * side;
      return pot.add(new Vector3(x, height(x, z) + thick * 0.75, z));
    };
    work.rod([at(0), at(0.5), at(1)], thick, METRES, 5);
  }
  return work;
}

/** Rice heaped in a bowl: a mound of it, real grains on top, and a few that fell. */
export function heapOfRice(
  at: Vector3,
  rim: number,
  height: number,
  spill: number,
  random: () => number,
): TurnedWork {
  const work = new TurnedWork(true);
  const wide = rim * 0.925;
  const top = height * 1.3;
  const dome = (r: number): number =>
    height * 0.86 + (top - height * 0.86) * Math.max(0, 1 - (r / wide) ** 2) ** 0.85;
  const profile: Turn[] = [];
  for (let i = 12; i >= 0; i--) profile.push([(wide * i) / 12, dome((wide * i) / 12)]);
  work.lathe(profile, at, { segments: 40, metres: 0.055 });
  const grain = (p: Vector3, lean: Vector3): void => {
    const u = random();
    const v = random();
    work.ball(p, new Vector3(0.00105, 0.0031, 0.00092), lean, 4, 5, undefined, [u, v, 0.03, 0.03]);
  };
  const grains = Math.round(230 * (rim / 0.052) ** 2);
  for (let k = 0; k < grains; k++) {
    const r = wide * Math.sqrt(random()) * 0.97;
    const a = random() * Math.PI * 2;
    const turn = random() * Math.PI * 2;
    grain(
      at.add(new Vector3(Math.cos(a) * r, dome(r) + 0.0004, Math.sin(a) * r)),
      new Vector3(Math.cos(turn), (random() - 0.5) * 0.7, Math.sin(turn)),
    );
  }
  for (let k = 0; k < spill; k++) {
    const r = rim * (0.75 + random() * 1.0);
    const a = random() * Math.PI * 2;
    const turn = random() * Math.PI * 2;
    grain(
      at.add(new Vector3(Math.cos(a) * r, 0.001, Math.sin(a) * r)),
      new Vector3(Math.cos(turn), 0, Math.sin(turn)),
    );
  }
  return work;
}
