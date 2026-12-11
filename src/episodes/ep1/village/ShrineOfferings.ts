import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";
import { pieces, type Piece } from "@/shared/JossSticks";
import { TurnedWork, type Turn } from "@/shared/TurnedWork";
import { boxUvs, type Surface } from "./FuneralTextures";
import { ashBed, boardUvs, bowl, candle, CUP, heapOfRice, turn, type Turned } from "./HallAltar";
import { LevelParts } from "./LevelParts";

/**
 * What the two shrines by the road are made of, by the level's material names
 * (tools/build-shrine-textures.mjs). `metres` 0 keeps the piece's own picture coordinates;
 * `boards` lays the grain along each board.
 */
export const SHRINE_SURFACES: Readonly<Record<string, Surface & { boards?: boolean }>> = {
  M_neakta_brick: {
    map: "sh_brick",
    worn: true,
    metres: 0.75,
    tint: "#cfc6bd",
    roughness: 1,
    relief: 0.9,
  },
  M_neakta_limewash: {
    map: "sh_lime",
    worn: true,
    metres: 1.3,
    tint: "#d6d0c4",
    roughness: 1,
    relief: 0.6,
  },
  M_neakta_laterite: {
    map: "sh_laterite",
    worn: true,
    metres: 0.55,
    tint: "#d4c8be",
    roughness: 1,
    relief: 0.8,
  },
  M_phra_phum_grey_teak: {
    map: "sh_grey",
    worn: true,
    boards: true,
    metres: 0.55,
    tint: "#cdc2b2",
    roughness: 1,
    relief: 0.8,
  },
  M_sp_boards: {
    map: "sh_grey",
    worn: true,
    boards: true,
    metres: 0.3,
    tint: "#d8c8b2",
    roughness: 1,
    relief: 0.8,
  },
  M_sp_post: {
    map: "sh_grey",
    worn: true,
    boards: true,
    metres: 0.36,
    tint: "#b5a48e",
    roughness: 1,
    relief: 0.8,
  },
  M_sp_red_paint: {
    map: "sh_red",
    worn: true,
    boards: true,
    metres: 0.36,
    tint: "#d6b4a6",
    roughness: 1,
    relief: 0.7,
  },
  M_sp_shingle: {
    map: "sh_moss",
    worn: true,
    boards: true,
    metres: 0.24,
    tint: "#d6d2c6",
    roughness: 1,
    relief: 0.9,
  },
  M_sp_shingle_dark: {
    map: "sh_grey",
    worn: true,
    boards: true,
    metres: 0.26,
    tint: "#7d7266",
    roughness: 1,
    relief: 0.9,
  },
  M_sp_soot: {
    map: "sh_grey",
    worn: true,
    boards: true,
    metres: 0.34,
    tint: "#3a322b",
    roughness: 1,
    relief: 0.7,
  },
  M_neakta_rusted_iron: {
    map: "sh_rust",
    worn: true,
    metres: 0.05,
    tint: "#ffffff",
    roughness: 1,
  },
  M_rv_rust: { map: "sh_rust", worn: true, metres: 0.05, tint: "#ffffff", roughness: 1 },
  M_sp_white_thread: { map: "prop_cotton_skein", metres: 0.02, tint: "#a89f8a", roughness: 0.95 },
  M_sp_twine: { map: "prop_cotton_skein", metres: 0.02, tint: "#8a6d45", roughness: 0.95 },
  M_sp_doll_cloth: {
    map: "sh_doll",
    worn: true,
    metres: 0,
    tint: "#d6cdbd",
    roughness: 1,
    relief: 0.9,
  },
};

/** The brick shrine (tools/areas/neakta_shrine.py): its middle, and the height of its floor. */
const SHRINE = { x: 3.9, z: 34.9, floor: 0.342, step: 0.54 } as const;
/** The spirit house (tools/areas/village_review.py): its middle, its porch, its inner floor. */
const HOUSE = { x: 3.97, z: 36.48, porch: 1.24, floor: 1.27 } as const;

type Cell = readonly [u: number, v: number, w: number, h: number];
const SHADE: Cell = [0, 0.5, 0.5, 0.5];
const ASH: Cell = [0, 0, 0.5, 0.5];
const WAX: Cell = [0.5, 0, 0.5, 0.5];
const RING: Cell = [0.5, 0.5, 0.5, 0.5];

/* ------------------------------------------------------------------------------ the shapes */

/** An offering bowl (ផ្តិល) for a rim of 0.056 m: its belly wears the chased lotus band. */
const WATER_BOWL: Turned = {
  segments: 56,
  chased: { from: 6, to: 9, repeats: 3 },
  profile: [
    [0, 0.0012],
    [0.024, 0.0012],
    [0.0255, 0],
    [0.0285, 0.0015],
    [0.028, 0.005],
    [0.0255, 0.0068],
    [0.033, 0.0105, 0],
    [0.0415, 0.0165, 0.3],
    [0.0475, 0.0235, 0.64],
    [0.0502, 0.0305, 1],
    [0.0498, 0.0335],
    [0.0525, 0.0375],
    [0.0555, 0.0398],
    [0.0562, 0.0415],
    [0.0545, 0.0428],
    [0.0508, 0.0402],
    [0.0482, 0.033],
    [0.0435, 0.0225],
    [0.0335, 0.0135],
    [0, 0.0098],
  ],
};

const scaled = (piece: Turned, by: number): Turned => ({
  ...piece,
  metres: 0.2,
  profile: piece.profile.map(([r, y, v]) => [r * by, y * by, v] as const),
});

/** A clay incense pot thrown on a kick wheel: a foot, a shoulder with a cut line, a thick lip. */
const pot = (r: number, h: number): Turn[] =>
  (
    [
      [0, 0.03],
      [0.5, 0.03],
      [0.54, 0],
      [0.6, 0.015],
      [0.6, 0.07],
      [0.585, 0.1],
      [0.72, 0.22],
      [0.85, 0.4],
      [0.93, 0.58],
      [0.95, 0.66],
      [0.925, 0.69],
      [0.955, 0.72],
      [0.955, 0.82],
      [0.975, 0.88],
      [1.03, 0.93],
      [1.045, 0.97],
      [1.02, 1.01],
      [0.97, 1.02],
      [0.915, 0.985],
      [0.895, 0.9],
      [0.885, 0.74],
    ] as const
  ).map(([a, b]) => [a * r, b * h] as const);

/** A flat clay plate for a rim of 1 and a height of 1. */
const plate = (r: number, h: number): Turn[] =>
  (
    [
      [0, 0.06],
      [0.5, 0.06],
      [0.52, 0],
      [0.56, 0.04],
      [0.57, 0.2],
      [0.78, 0.42],
      [0.95, 0.78],
      [1, 0.96],
      [0.985, 1],
      [0.93, 0.92],
      [0.78, 0.62],
      [0.6, 0.44],
      [0.35, 0.4],
      [0, 0.39],
    ] as const
  ).map(([a, b]) => [a * r, b * h] as const);

const saucer = (r: number): Turn[] => plate(r, r * 0.42);

const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const round = (a: number, y = 0): Vector3 => new Vector3(Math.cos(a), y, Math.sin(a));

/** Wax that ran off a candle and set on the floor: a lobed pool, thick in the middle. */
function pool(work: TurnedWork, where: Vector3, radius: number, random: () => number): void {
  const [a, b, c] = [random() * 6.3, random() * 6.3, random() * 6.3];
  work.lathe(
    [
      [radius, -0.0012],
      [radius * 0.985, 0.0008],
      [radius * 0.93, 0.0022],
      [radius * 0.8, 0.0029],
      [radius * 0.5, 0.0033],
      [0, 0.0036],
    ],
    where,
    {
      segments: 48,
      flat: 0.075 + random() * 0.05,
      swell: (t, y) => {
        const turn = t * Math.PI * 2;
        const lobes =
          0.16 * Math.sin(turn * 2 + a) +
          0.11 * Math.sin(turn * 5 + b) +
          0.07 * Math.sin(turn * 9 + c);
        return radius * lobes * Math.min(1, Math.max(0, (0.0034 - y) / 0.0012));
      },
    },
  );
}

/**
 * Wax over an edge that looks toward −x, from a pool behind it: a broad tongue that narrows as
 * it goes down, a bead at its end. `edge` is the lip; it lies against the stone, half sunk.
 */
function trickle(work: TurnedWork, edge: Vector3, long: number, random: () => number): void {
  const back = 0.022 + random() * 0.022;
  const whole = back + long;
  const wide = 0.0034 + random() * 0.0022;
  const sway = (random() - 0.5) * 0.012;
  const own = random() * 6;
  const BEND = 0.006;
  work.sheet(
    10,
    40,
    (u, v) => {
      const far = v * whole;
      const a = u * Math.PI;
      const down = Math.max(0, (far - back) / long);
      // Over the lip by a quarter turn.
      const bend = Math.min(1, Math.max(0, (far - back) / BEND + 0.5)) * (Math.PI / 2);
      const bead = Math.exp(-(((far - (whole - wide * 1.5)) / (wide * 1.4)) ** 2));
      const shut = Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - (whole - far) / (wide * 1.3)) ** 2));
      const open = Math.sqrt(Math.min(1, Math.max(0, far) / 0.016));
      const half =
        (wide * (0.62 + 1.7 * Math.exp(-down * 7) + 0.1 * Math.sin(far * 130 + own)) +
          wide * 0.55 * bead) *
        shut *
        open;
      const high = (0.0017 + 0.0011 * Math.exp(-down * 5) + wide * 0.75 * bead) * shut * open;
      const out = Math.sin(a) * high - 0.0004;
      const side = Math.cos(a) * half + sway * down ** 1.5;
      const x = -Math.min(0, back - far > 0 ? far - back : 0);
      return at(
        edge.x + x - Math.sin(bend) * out - (far > back ? 0.0004 : 0),
        edge.y - Math.max(0, far - back) + Math.cos(bend) * out,
        edge.z + side,
      );
    },
    (u, v) => [0.2 + u * 0.12 + own, (v * whole) / 0.09 + own],
    (p) => at(edge.x - p.x + (p.y < edge.y - 0.002 ? -1 : 0), p.y >= edge.y - 0.002 ? 1 : 0, 0),
  );
}

/** What a burned candle leaves standing in its wax: a curled black thread. */
function wick(work: TurnedWork, top: Vector3, random: () => number): void {
  const way = round(random() * 6.3);
  work.rod(
    [
      top.add(at(0, -0.003, 0)),
      top.add(at(0, 0.0045, 0)),
      top.add(way.scale(0.0012)).addInPlace(at(0, 0.009, 0)),
      top.add(way.scale(0.0034)).addInPlace(at(0, 0.0118, 0)),
    ],
    (t) => 0.00095 - t * 0.0004,
    0.02,
    6,
  );
}

/** A leaf or a petal: it leaves `base` along `out`, cups about its middle, and bends over. */
function blade(
  work: TurnedWork,
  base: Vector3,
  out: Vector3,
  length: number,
  width: number,
  { cup = 0.3, curl = 0, columns = 4, rows = 6, up = Vector3.Up() } = {},
): void {
  const way = out.normalizeToNew();
  const side = Vector3.Cross(up, way);
  if (side.lengthSquared() < 1e-6) side.copyFrom(Vector3.Right());
  side.normalize();
  const face = Vector3.Cross(way, side).normalize();
  work.sheet(
    columns,
    rows,
    (u, v) => {
      const across = (u - 0.5) * width;
      const bend = curl * v;
      const run = Math.abs(bend) < 1e-3 ? length * v : (Math.sin(bend) / curl) * length;
      const lift = Math.abs(bend) < 1e-3 ? 0 : ((1 - Math.cos(bend)) / curl) * length;
      return base
        .add(way.scale(run))
        .addInPlace(side.scale(across))
        .addInPlace(face.scale(lift + cup * width * (2 * u - 1) ** 2));
    },
    undefined,
    () => face,
  );
}

/** A marigold: rays in six rings, the outer ones open, the heart shut. `limp`: days old. */
function marigold(
  work: TurnedWork,
  where: Vector3,
  size: number,
  random: () => number,
  { limp = 0, axis = Vector3.Up() } = {},
): void {
  const lean = new Quaternion();
  Quaternion.FromUnitVectorsToRef(Vector3.Up(), axis.normalizeToNew(), lean);
  const put = (v: Vector3): Vector3 => v.applyRotationQuaternion(lean);
  const rings = [
    [13, 0.12, 1],
    [12, 0.42, 0.94],
    [11, 0.72, 0.84],
    [9, 1.0, 0.7],
    [7, 1.24, 0.56],
    [4, 1.45, 0.42],
  ] as const;
  rings.forEach(([count, climb, long], ring) => {
    for (let k = 0; k < count; k++) {
      const a = ((k + ring * 0.37 + random() * 0.4) / count) * Math.PI * 2;
      const rise = climb - limp * (0.45 - ring * 0.05) * (0.5 + random());
      const out = put(
        at(Math.cos(a) * Math.cos(rise), Math.sin(rise), Math.sin(a) * Math.cos(rise)),
      );
      const base = where.add(put(round(a, 0.5 + ring * 0.22).scaleInPlace(size * 0.12)));
      blade(work, base, out, size * long * (0.86 + random() * 0.2), size * 0.52, {
        cup: 0.22 + limp * 0.25,
        curl: limp ? -0.5 + random() * 1.2 : 0.35,
        columns: 2,
        rows: 2,
        up: put(Vector3.Up()),
      });
    }
  });
}

/* ----------------------------------------------------------------------------- the shrines */

/**
 * Remakes the two shrines by the road, down to the grains of rice: the walls get real brick,
 * limewash and silvered wood, and every offering is turned, folded or tied anew where the level
 * had it. Runs before the statics are merged, after the house's altar (HallAltar.ts), whose
 * brass, clay and ash these share.
 */
export function refineShrines(scene: Scene, container: AssetContainer): void {
  const parts = new LevelParts(scene, container);
  const { surfacer, live, named, spent, stuff, own, add } = parts;
  const random = seededRandom(19340408);
  const ground = live().find((m) => m.name === "neakta_shrine_neakta_brick");
  if (!ground) return;
  const floor = heights(ground);
  const stones = heights(live().find((m) => m.name === "neakta_shrine_neakta_sandstone"));

  for (const material of container.materials) {
    const surface = SHRINE_SURFACES[material.name];
    if (surface && material instanceof PBRMaterial)
      surfacer.dress(material, surface, surface.metres === 0);
  }
  const pavers = splitPavers(ground);
  if (pavers) {
    pavers.material = own("M_sh_paver", {
      map: "sh_paver",
      worn: true,
      metres: 0,
      tint: "#efe2d6",
      roughness: 1,
      relief: 0.8,
    });
    container.meshes.push(pavers);
    boardUvs(pavers, 0.6);
  }
  // The board somebody stood in front of her photograph.
  for (const mesh of named("M_sp_post", /^spirit_house/))
    carve(
      mesh,
      ({ low, high }) =>
        low.x > HOUSE.x + 0.2 && low.y > HOUSE.floor - 0.01 && high.y < 1.4 && high.z - low.z < 0.1,
    );
  for (const mesh of live()) {
    const surface = SHRINE_SURFACES[mesh.material?.name ?? ""];
    if (!surface?.metres) continue;
    if (surface.boards) boardUvs(mesh, surface.metres);
    else boxUvs(mesh, surface.metres, 1.8);
  }

  /* What the offerings are made of. */
  const plain = (name: string, map: string, tint: string, more: Partial<Surface> = {}) =>
    own(name, { map, worn: true, metres: 0, tint, roughness: 1, ...more });
  const cut = (material: PBRMaterial): PBRMaterial => {
    if (material.albedoTexture) material.albedoTexture.hasAlpha = true;
    material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
    material.alphaCutOff = 0.5;
    return material;
  };
  const BRASS = { metallic: 0.9, relief: 0.7 };
  const brass = stuff("M_al_brass") ?? plain("M_al_brass", "al_brass", "#c8ae80", BRASS);
  const chased = stuff("M_al_chased") ?? plain("M_al_chased", "al_chased", "#c8ae80", BRASS);
  const porcelain = stuff("M_al_porcelain") ?? plain("M_al_porcelain", "al_porcelain", "#ece8dc");
  const clay = plain("M_sh_clay", "al_clay", "#ecdccc", { relief: 0.7 });
  const ash = own("M_sh_ash", {
    map: "al_ash",
    metres: 0,
    tint: "#d2cabe",
    roughness: 1,
    relief: 0.5,
  });
  const rice = stuff("M_offering_rice") ?? plain("M_offering_rice", "al_rice", "#f4ecdc");
  const tallow =
    stuff("M_phra_phum_beeswax") ??
    own("M_phra_phum_beeswax", { map: "fu_wax", metres: 0, tint: "#d8c8a4", roughness: 0.5 });
  const spilt = plain("M_sh_wax", "sh_wax", "#e6dcc8", { relief: 0.55 });
  const stem = plain("M_sh_stem", "sh_stem", "#d2d2c0", { relief: 0.8 });
  const stemEnd = plain("M_sh_stemcut", "sh_stemcut", "#dcd6c4");
  const bamboo = plain("M_sh_bamboo", "sh_bamboo", "#d8cdb4");
  const betel = cut(plain("M_sh_betel", "sh_betel", "#d8dccc", { thin: true, relief: 0.8 }));
  const fresh = cut(plain("M_sh_leaf", "al_leaf", "#d8d8d0", { thin: true, relief: 0.6 }));
  const withered = cut(plain("M_sh_dryleaf", "sh_dryleaf", "#dccfbc", { thin: true }));
  const petals = (name: string, tint: string): PBRMaterial =>
    cut(own(name, { map: "sh_marigold", metres: 0, tint, roughness: 0.8, thin: true }));
  const bloom = petals("M_sh_marigold", "#f0d8c0");
  const faded = petals("M_sh_marigold_old", "#6a4634");
  const husk = plain("M_sh_coconut", "sh_coconut", "#dfe0d0", { relief: 0.8 });
  const feather = cut(plain("M_sh_feather", "sh_feather", "#ffffff", { thin: true }));
  const iron = plain("M_sh_rust", "sh_rust", "#f0e4da");
  const gilt = plain("M_sh_gilt", "sh_gilt", "#b89c70", { metallic: 0.35, relief: 0.8 });
  const grey = plain("M_sh_grey", "sh_grey", "#b5a48e", { relief: 0.8 });
  const cord = own("M_sh_cord", {
    map: "prop_cotton_skein",
    metres: 0,
    tint: "#9a7c50",
    roughness: 0.95,
  });
  const rag = (name: string, tint: string): PBRMaterial =>
    cut(own(name, { map: "sh_rag", metres: 0, tint, roughness: 0.94, thin: true, relief: 0.8 }));
  const soot = new PBRMaterial("M_sh_char", scene);
  soot.albedoColor = new Color3(0.014, 0.011, 0.01);
  soot.metallic = 0;
  soot.roughness = 0.95;
  const water = new PBRMaterial("M_sh_water", scene);
  water.albedoColor = new Color3(0.035, 0.03, 0.02);
  water.metallic = 0;
  water.roughness = 0.06;
  water.environmentIntensity = 0.3;
  for (const made of [soot, water]) {
    made.maxSimultaneousLights = 8;
    container.materials.push(made);
  }

  /* One mesh for each stuff, gathered as the offerings are set down. */
  const works = {
    plainBrass: new TurnedWork(),
    fineBrass: new TurnedWork(),
    clay: new TurnedWork(true),
    ash: new TurnedWork(true),
    wax: new TurnedWork(true),
    pools: new TurnedWork(true),
    char: new TurnedWork(true),
    water: new TurnedWork(true),
    stem: new TurnedWork(true),
    stemEnd: new TurnedWork(true),
    bamboo: new TurnedWork(true),
    betel: new TurnedWork(true),
    fresh: new TurnedWork(true),
    withered: new TurnedWork(true),
    bloom: new TurnedWork(true),
    faded: new TurnedWork(true),
    cord: new TurnedWork(true),
    iron: new TurnedWork(true),
    marks: new TurnedWork(true),
  };
  const mark = (cell: Cell, where: Vector3, size: number, lift = 0.0035): void => {
    works.marks.decal(where.add(at(0, lift, 0)), size, size, random() * 6.3, cell);
  };
  const burn = (foot: Vector3, height: number, radius: number): void => {
    works.wax.lathe(...candle(foot, height, radius, random));
    wick(works.char, foot.add(at(0, height * 0.97, 0)), random);
  };
  const censer = (foot: Vector3, r: number, h: number): void => {
    const wob = random() * 6;
    works.clay.lathe(pot(r, h), foot, {
      segments: 56,
      metres: 0.13,
      swell: (t, y) =>
        r * (0.012 * Math.sin(t * Math.PI * 4 + wob) + 0.006 * Math.sin((y / h) * 40 + t * 6.3)),
    });
    // Up to just under the sticks' own level in it.
    works.ash.append(ashBed(foot, random, h * 0.86, r * 0.9));
    mark(SHADE, foot, r * 3);
    mark(ASH, foot.add(at(-r * 0.5, 0.0004, r * 0.3)), r * 3.6);
  };
  const cup = (foot: Vector3, r: number, h: number): void => {
    works.clay.lathe(
      CUP.map(([a, b]) => [a * r, b * h] as const),
      foot,
      { segments: 36, metres: 0.08, swell: (t) => r * 0.014 * Math.sin(t * Math.PI * 4 + r * 900) },
    );
    works.water.lathe(
      [
        [r * 0.86, h * 0.7],
        [0, h * 0.7],
      ],
      foot,
      { segments: 24 },
    );
    mark(SHADE, foot, r * 3.2);
    mark(RING, foot.add(at(r * 0.5, 0.0003, -r * 0.7)), r * 2.6);
  };

  /* ---- the brick shrine ---- */
  const on = (x: number, z: number): Vector3 => at(x, floor(x, z, 0.5) ?? SHRINE.floor, z);

  // All that stood there in plain colours.
  const OLD =
    /^neakta_(review|shrine)_(phra_phum_(beeswax|incense_sand|offering_clay)|offering_(?!palette)\w+|rv_(bamboo_culm|banana_stem|banana_stem_cut|rag_\w+|scented_water)|shrine_folded_banana_leaf|neakta_(white_cloth|red_cloth|coir_string|rusted_iron))(\.\d+)?$/;
  const nails = named("M_neakta_rusted_iron", /./).flatMap((m) => pieces(m));
  spent(live().filter((m) => OLD.test(m.name)));

  // The candles along the lip, burnt down where they stood; the fourth is still alight.
  for (const [lx, height] of [
    [-0.42, 0.028],
    [-0.24, 0.021],
    [-0.08, 0.042],
    [0.05, 0.12],
    [0.2, 0.05],
    [0.36, 0.024],
  ]) {
    const foot = on(SHRINE.x - 0.66, SHRINE.z - lx);
    for (let k = 0; k < 3; k++) {
      const a = random() * 6.3;
      const far = k * (0.014 + random() * 0.014);
      pool(
        works.pools,
        foot.add(at(Math.cos(a) * far, k * 0.0011, Math.sin(a) * far)),
        0.034 - k * 0.008 + random() * 0.008,
        random,
      );
    }
    burn(foot.add(at(0, 0.002, 0)), height, 0.0105);
    mark(WAX, foot.add(at(-0.012, 0, 0)), 0.17);
    mark(SHADE, foot, 0.1);
  }
  // What ran over the edge, and hangs there: from each pool a few together.
  for (let k = 0; k < 8; k++) {
    const z = SHRINE.z - 0.5 + k * 0.135 + random() * 0.06;
    const top = floor(SHRINE.x - 0.785, z, 0.5) ?? SHRINE.floor;
    for (let n = 0; n < 1 + (k % 3); n++)
      trickle(
        works.pools,
        at(SHRINE.x - 0.8, top, z + (random() - 0.5) * 0.03),
        0.03 + random() ** 1.6 * 0.17,
        random,
      );
  }
  // Five small ones in saucers; their flames are the level's.
  for (const [k, top] of [
    [0, 0.392],
    [1, 0.4],
    [2, 0.375],
    [3, 0.442],
    [4, 0.41],
  ]) {
    const foot = on(SHRINE.x - 0.65, SHRINE.z + 0.18 - k * 0.09);
    works.clay.lathe(saucer(0.026), foot, {
      segments: 40,
      metres: 0.09,
      swell: (t) => 0.0005 * Math.sin(t * Math.PI * 4 + k),
    });
    pool(works.pools, foot.add(at(0, 0.0052, 0)), 0.0155, random);
    burn(foot.add(at(0, 0.005, 0)), top - 0.011 - foot.y - 0.005, 0.0082);
    mark(SHADE, foot, 0.085);
  }
  // One stands in the ash at his feet.
  censer(at(SHRINE.x + 0.08, SHRINE.step, SHRINE.z), 0.05, 0.045);
  burn(at(SHRINE.x + 0.1, SHRINE.step + 0.036, SHRINE.z), 0.066, 0.0092);
  censer(on(SHRINE.x - 0.45, SHRINE.z), 0.06, 0.05);
  censer(on(SHRINE.x - 0.5, SHRINE.z - 0.5), 0.075, 0.1);

  // A stub on the step, and one on the stone beside him.
  for (const [x, z, height] of [
    [SHRINE.x + 0.1, SHRINE.z - 0.16, 0.028],
    [SHRINE.x + 0.35, SHRINE.z - 0.55, 0.018],
  ]) {
    const y = x > SHRINE.x + 0.2 ? stones(x, z, 1) : SHRINE.step;
    if (y === null) continue;
    pool(works.pools, at(x, y, z), 0.026, random);
    pool(works.pools, at(x - 0.012, y + 0.001, z + 0.01), 0.017, random);
    burn(at(x, y + 0.002, z), height, 0.011);
  }

  // Sla thor (ស្លាធម៌): a length of banana trunk on three legs, dressed in betel leaves.
  for (const side of [-1, 1]) {
    const foot = on(SHRINE.x - 0.55, SHRINE.z + side * 0.42);
    const base = foot.add(at(0, 0.08, 0));
    const lean = random() * 6;
    works.stem.lathe(
      [
        [0, 0, 0],
        [0.0335, 0, 0.02],
        [0.0352, 0.002, 0.04],
        [0.0362, 0.03, 0.28],
        [0.0364, 0.06, 0.52],
        [0.0358, 0.09, 0.76],
        [0.0348, 0.1175, 0.98],
        [0.0335, 0.1185, 1],
      ],
      base,
      {
        segments: 56,
        repeats: 1,
        swell: (t) =>
          0.0009 * Math.sin(t * Math.PI * 4 + lean) +
          0.0007 * Math.abs(Math.sin(t * Math.PI * 5 + lean)),
      },
    );
    works.stemEnd.lathe(
      [
        [0.0345, 0.1178],
        [0.03, 0.1192],
        [0.017, 0.1205],
        [0, 0.1208],
      ],
      base,
      { segments: 40, flat: 0.072 },
    );
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.3 + side;
      works.bamboo.rod(
        [
          foot.add(round(a).scale(0.037)).addInPlace(at(0, -0.002, 0)),
          foot.add(round(a).scale(0.0285)).addInPlace(at(0, 0.045, 0)),
          foot.add(round(a).scale(0.0205)).addInPlace(at(0, 0.086, 0)),
        ],
        0.0043,
        0.086,
        10,
      );
    }
    // Two rounds of leaves, each pinned by its stalk under a turn of red thread.
    for (const [height, count, climb, long] of [
      [0.03, 8, 0.55, 0.058],
      [0.082, 7, 0.85, 0.062],
    ]) {
      for (let k = 0; k < count; k++) {
        const a = ((k + height * 6 + random() * 0.3) / count) * Math.PI * 2;
        const rise = climb + (random() - 0.5) * 0.35;
        blade(
          works.betel,
          base.add(round(a).scale(0.0345)).addInPlace(at(0, height, 0)),
          at(Math.cos(a) * Math.cos(rise), Math.sin(rise), Math.sin(a) * Math.cos(rise)),
          long * (0.88 + random() * 0.22),
          long * 0.82,
          { cup: 0.1 + random() * 0.12, curl: -0.35 - random() * 0.6, columns: 6, rows: 7 },
        );
      }
      const coil: Vector3[] = [];
      for (let k = 0; k <= 16; k++) {
        const a = (k / 8) * Math.PI * 2;
        coil.push(
          base.add(round(a).scale(0.0374)).addInPlace(at(0, height + 0.004 + k * 1.5e-4, 0)),
        );
      }
      works.cord.rod(coil, 0.0009, 0.02, 6);
    }
    marigold(works.bloom, base.add(at(-0.0375, 0.062, 0)), 0.0185, random, {
      axis: at(-1, 0.25, 0),
    });
    for (const a of [2.1, 4.2])
      marigold(
        works.bloom,
        base.add(round(a).scale(0.037)).addInPlace(at(0, 0.064, 0)),
        0.016,
        random,
        {
          axis: round(a, 0.3),
        },
      );
    burn(base.add(at(0, 0.119, 0)), 0.0745, 0.0088);
    pool(works.pools, base.add(at(0.002, 0.1195, 0.001)), 0.019, random);
    mark(SHADE, foot, 0.17);
  }

  // Scented water in brass, with marigolds on it; an empty bowl on his step.
  const pour = (foot: Vector3, by: number): void => {
    turn(scaled(WATER_BOWL, by), foot, works.plainBrass, works.fineBrass);
    works.water.lathe(
      [
        [0.0484 * by, 0.0332 * by],
        [0, 0.033 * by],
      ],
      foot,
      { segments: 40 },
    );
    mark(SHADE, foot, 0.15 * by);
  };
  for (const side of [-1, 1]) {
    const foot = on(SHRINE.x - 0.57, SHRINE.z + side * 0.2604);
    pour(foot, 1);
    for (let k = 0; k < 4; k++) {
      const a = k * 2.1 + side + random() * 0.6;
      const far = k === 0 ? 0.004 : 0.026;
      marigold(
        k % 2 ? works.faded : works.bloom,
        foot.add(round(a).scale(far)).addInPlace(at(0, 0.0335, 0)),
        0.0135 + random() * 0.003,
        random,
        { limp: k % 2 ? 0.7 : 0.15, axis: round(random() * 6, 3) },
      );
    }
    for (let k = 0; k < 7; k++) {
      const a = random() * 6.3;
      blade(
        works.bloom,
        foot.add(round(a).scale(0.012 + random() * 0.028)).addInPlace(at(0, 0.0342, 0)),
        round(random() * 6.3, 0.05),
        0.009,
        0.006,
        { columns: 2, rows: 2, cup: 0.2 },
      );
    }
  }
  pour(at(SHRINE.x + 0.1, SHRINE.step, SHRINE.z + 0.18), 1.3);

  cup(on(SHRINE.x - 0.58, SHRINE.z - 0.32), 0.022, 0.03);
  cup(on(SHRINE.x - 0.7, SHRINE.z + 0.62), 0.02, 0.028);

  // Boats of banana leaf (កន្ទោង), their corners pinned with slivers of bamboo.
  const boat = (foot: Vector3, size: number, height: number, turned: number, old: boolean) => {
    const leaf = old ? works.withered : works.fresh;
    const half = size / 2;
    const c = Math.cos(turned);
    const s = Math.sin(turned);
    const put = (x: number, y: number, z: number): Vector3 =>
      foot.add(at(x * c - z * s, y, x * s + z * c));
    const wave = random() * 6;
    const wall = (u: number, v: number, inner: number): Vector3 => {
      const a = u * Math.PI * 2 + Math.PI / 4;
      const square = 1 / (Math.abs(Math.cos(a)) ** 7 + Math.abs(Math.sin(a)) ** 7) ** (1 / 7);
      const between = Math.abs(Math.sin(u * Math.PI * 4));
      const slack = old ? 0.16 : 0.05;
      const tall =
        height *
        (1 - slack * between * (0.6 + 0.4 * Math.sin(u * 21 + wave)) - inner * 0.12) *
        (1 + 0.03 * Math.sin(u * 47 + wave));
      const out =
        half * square * (1 + 0.17 * v + (old ? 0.05 : 0.02) * Math.sin(u * 33 + wave) * v) -
        inner * 0.0022;
      return put(Math.cos(a) * out, 0.0008 + tall * v, Math.sin(a) * out);
    };
    for (const inner of [0, 1])
      leaf.sheet(
        56,
        4,
        (u, v) => wall(u, v, inner),
        (u, v) => [0.08 + ((u * 1.6 + inner * 0.3) % 0.84), 0.58 + v * 0.36 - inner * 0.02],
        (p) => p.subtract(foot).multiplyByFloats(inner ? -1 : 1, 0, inner ? -1 : 1),
      );
    leaf.sheet(
      6,
      6,
      (u, v) => put((u - 0.5) * size * 1.02, 0.0016, (v - 0.5) * size * 1.02),
      (u, v) => [0.1 + u * 0.3, 0.08 + v * 0.36],
    );
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      const r = half * Math.SQRT2 * 1.06;
      // The spare leaf at the corner, folded flat against the side.
      leaf.sheet(
        3,
        3,
        (u, v) =>
          put(
            Math.cos(a) * (r * 0.985) - Math.sin(a) * u * size * 0.3 * (1 - v * 0.5),
            height * (0.1 + v * 0.95),
            Math.sin(a) * (r * 0.985) + Math.cos(a) * u * size * 0.3 * (1 - v * 0.5),
          ).addInPlace(
            at(
              Math.cos(a + turned) * (0.002 - u * size * 0.1),
              0,
              Math.sin(a + turned) * (0.002 - u * size * 0.1),
            ),
          ),
        (u, v) => [0.2 + k * 0.17 + u * 0.1, 0.6 + v * 0.3],
        () => round(a + turned),
      );
      const pin = (t: number, y: number): Vector3 =>
        put(
          Math.cos(a) * r * 1.02 - Math.sin(a) * t,
          height * y,
          Math.sin(a) * r * 1.02 + Math.cos(a) * t,
        );
      works.bamboo.rod([pin(-0.013, 0.52), pin(0, 0.6), pin(0.014, 0.7)], 0.0008, 0.05, 5);
    }
    mark(SHADE, foot, size * 1.9);
  };
  const riceBoat = on(SHRINE.x - 0.52, SHRINE.z + 0.6);
  boat(riceBoat, 0.09, 0.04, 0.3, true);
  add(
    heapOfRice(riceBoat, 0.053, 0.0315, 110, random).sheet(
      6,
      6,
      (u, v) => {
        const [a, b] = [(u - 0.5) * 0.093, (v - 0.5) * 0.093];
        const [c, s] = [Math.cos(0.3), Math.sin(0.3)];
        return riceBoat.add(at(a * c - b * s, 0.0336, a * s + b * c));
      },
      (u, v) => [u * 1.7, v * 1.7],
    ),
    "neakta_rice",
    rice,
  );

  const betelBoat = on(SHRINE.x - 0.42, SHRINE.z + 0.32);
  boat(betelBoat, 0.078, 0.034, -0.2, false);
  for (let k = 0; k < 6; k++) {
    const a = k * 1.1 + random() * 0.4;
    blade(
      works.betel,
      betelBoat.add(round(a + Math.PI).scale(0.02)).addInPlace(at(0, 0.012 + k * 0.003, 0)),
      round(a, 0.35 + random() * 0.25),
      0.056,
      0.048,
      { cup: 0.14, curl: -0.3, columns: 6, rows: 7 },
    );
  }
  for (let k = 0; k < 3; k++) {
    // Rolled round its lime and areca, ready to chew, a clove through it.
    const a = k * 2.1 + 0.4;
    const heart = betelBoat.add(round(a).scale(0.016)).addInPlace(at(0, 0.026, 0));
    const way = round(a + 0.5, 1.1).normalize();
    const side = Vector3.Cross(way, Vector3.Up()).normalize();
    const face = Vector3.Cross(way, side);
    works.betel.sheet(
      18,
      5,
      (u, v) => {
        const t = u * Math.PI * 2.6;
        const r = (0.0095 - u * 0.0016) * (1 - v * 0.86) + 0.0006;
        return heart
          .add(way.scale(v * 0.046))
          .addInPlace(side.scale(Math.cos(t) * r))
          .addInPlace(face.scale(Math.sin(t) * r));
      },
      (u, v) => [0.22 + u * 0.56, 0.3 + v * 0.4],
      (p) => {
        const along = p.subtract(heart);
        return along.subtract(way.scale(Vector3.Dot(along, way)));
      },
    );
    works.bamboo.rod(
      [heart.add(side.scale(-0.011)), heart.add(way.scale(0.012)).addInPlace(side.scale(0.011))],
      0.0007,
      0.05,
      5,
    );
  }

  const flowerBoat = on(SHRINE.x - 0.4, SHRINE.z - 0.17);
  boat(flowerBoat, 0.072, 0.034, 0.5, true);
  for (let k = 0; k < 6; k++)
    marigold(
      works.faded,
      flowerBoat
        .add(round(k * 1.26).scale(k === 5 ? 0 : 0.021))
        .addInPlace(at(0, k === 5 ? 0.03 : 0.018, 0)),
      0.0165 + random() * 0.003,
      random,
      { limp: 0.35 + random() * 0.5, axis: round(k * 1.26, 2) },
    );

  // On the ground behind it, for those who have no house: a boat of rice, a boat of flowers.
  const outside = live().filter((m) => /^ground_offering_1/.test(m.name));
  if (outside.length) {
    spent(outside);
    const first = at(4.79, 0.03, 36.2);
    boat(first, 0.12, 0.04, 0.9, true);
    add(heapOfRice(first, 0.064, 0.022, 90, random), "neakta_rice_outside", rice);
    const second = at(4.58, 0.008, 36.27);
    boat(second, 0.1, 0.038, 0.1, true);
    for (let k = 0; k < 6; k++)
      marigold(
        works.faded,
        second
          .add(round(k * 1.26).scale(k === 5 ? 0 : 0.029))
          .addInPlace(at(0, k === 5 ? 0.032 : 0.02, 0)),
        0.021,
        random,
        { limp: 0.4 + random() * 0.4, axis: round(k * 1.26, 2) },
      );
  }

  // Flowers that were thrown, and have lain there.
  for (const [x, z] of [
    [-0.28, 0.42],
    [-0.33, 0.68],
    [-0.72, 0.52],
    [-0.36, -0.28],
    [-0.22, -0.46],
    [-0.7, -0.5],
    [-0.14, 0.12],
  ]) {
    const foot = on(SHRINE.x + x, SHRINE.z + z);
    marigold(works.faded, foot.add(at(0, 0.003, 0)), 0.0135 + random() * 0.004, random, {
      limp: 0.8,
      axis: round(random() * 6.3, 0.9 + random()),
    });
    mark(SHADE, foot, 0.05);
  }

  // A hand of small bananas on a leaf, on a clay plate.
  const dish = on(SHRINE.x - 0.3, SHRINE.z - 0.71);
  works.clay.lathe(plate(0.125, 0.02), dish, {
    segments: 72,
    metres: 0.16,
    swell: (t, y) =>
      0.0012 * Math.sin(t * Math.PI * 4) + 0.0006 * Math.sin(t * Math.PI * 14 + y * 90),
  });
  mark(SHADE, dish, 0.34);
  works.withered.sheet(14, 8, (u, v) => {
    const x = (v - 0.5) * 0.135;
    const z = (u - 0.5) * 0.2;
    const rim = Math.max(0, Math.hypot(x, z) / 0.1 - 0.62);
    return dish.add(at(x, 0.0094 + rim ** 2 * 0.045 + 0.0012 * Math.sin(u * 19 + v * 6), z));
  });
  const hand = live().find((m) => m.name === "hall_table_bananas");
  const lay = (name: string, where: Vector3, long: number, way: number): Mesh | null => {
    if (!hand) return null;
    const copy = hand.clone(name, null);
    copy.makeGeometryUnique();
    const world = hand.computeWorldMatrix(true);
    copy.parent = null;
    copy.bakeTransformIntoVertices(world);
    copy.position.setAll(0);
    copy.rotationQuaternion = null;
    copy.rotation.setAll(0);
    copy.scaling.setAll(1);
    copy.computeWorldMatrix(true);
    const { centerWorld, minimumWorld, extendSizeWorld: e } = copy.getBoundingInfo().boundingBox;
    const size = long / (Math.max(e.x, e.z) * 2);
    copy.position.set(-centerWorld.x, -minimumWorld.y, -centerWorld.z);
    copy.bakeCurrentTransformIntoVertices();
    copy.scaling.setAll(size);
    copy.rotation.y = way;
    copy.position.copyFrom(where);
    copy.computeWorldMatrix(true);
    container.meshes.push(copy);
    return copy;
  };
  lay("neakta_bananas", dish.add(at(0, 0.0105, 0)), 0.185, 0.5);

  // A green coconut, its stalk still on it.
  {
    const foot = on(SHRINE.x - 0.35, SHRINE.z + 0.78);
    const top = at(-0.45, 0.62, 0.35).normalize();
    const heart = foot.add(at(0, 0.0665, 0));
    const work = new TurnedWork(true).ball(
      heart,
      at(0.0685, 0.082, 0.0685),
      top,
      28,
      40,
      (t, down) =>
        1 +
        0.035 * Math.cos(t * Math.PI * 6) * Math.sin(down * Math.PI) +
        0.045 * Math.exp(-(((1 - down) / 0.1) ** 2)) -
        0.07 * Math.exp(-((down / 0.07) ** 2)),
    );
    add(work, "neakta_coconut", husk);
    const crown = heart.add(top.scale(0.0755));
    const east = Vector3.Cross(top, Vector3.Up()).normalize();
    const north = Vector3.Cross(top, east);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const out = east
        .scale(Math.cos(a))
        .addInPlace(north.scale(Math.sin(a)))
        .addInPlace(top.scale(0.16 - (k % 2) * 0.12));
      blade(works.withered, crown.add(top.scale(0.001 + (k % 2) * 0.001)), out, 0.026, 0.026, {
        cup: -0.08,
        curl: -0.7,
        columns: 3,
        rows: 4,
        up: top,
      });
    }
    works.bamboo.rod(
      [crown, crown.add(top.scale(0.012)), crown.add(top.scale(0.024)).addInPlace(at(0.004, 0, 0))],
      (t) => 0.0055 - t * 0.0012,
      0.05,
      9,
    );
    mark(SHADE, foot, 0.2);
  }

  /* ---- the cloths tied round its pillars ---- */
  for (const [name, tint, y, long] of [
    ["red", "#5c1510", 1.045, 0.3],
    ["yellow", "#8f641c", 1.092, 0.42],
    ["white", "#a0967f", 1.139, 0.54],
  ] as const) {
    const work = new TurnedWork(true);
    for (const side of [-1, 1]) tie(work, side, y, long, random);
    add(work, `neakta_sash_${name}`, rag(`M_sh_rag_${name}`, tint));
  }

  /* ---- the sealed pot beside it ---- */
  {
    const foot = at(SHRINE.x + 0.35, -0.03, SHRINE.z - 1.35);
    works.clay.lathe(
      [
        [0, 0.002],
        [0.092, 0.002],
        [0.1, 0.008],
        [0.126, 0.034],
        [0.15, 0.072],
        [0.1655, 0.115],
        [0.1695, 0.15],
        [0.1655, 0.184],
        [0.152, 0.216],
        [0.13, 0.244],
        [0.108, 0.263],
        [0.0985, 0.275],
        [0.0985, 0.288],
        [0.107, 0.3],
        [0.109, 0.306],
      ],
      foot,
      {
        segments: 72,
        metres: 0.2,
        swell: (t, y) => 0.0018 * Math.sin(t * Math.PI * 4 + 1) + 0.0007 * Math.sin(y * 210),
      },
    );
    const cloth = new TurnedWork(true);
    cloth.sheet(
      96,
      18,
      (u, v) => {
        const a = u * Math.PI * 2;
        const pleat = Math.sin(a * 17 + Math.sin(a * 3) * 1.5);
        // Over the mouth, in at the string, and out again in a skirt of pleats.
        const over = Math.min(1, Math.max(0, v) / 0.55);
        const skirt = Math.max(0, (v - 0.55) / 0.45);
        const r =
          v < 0.55
            ? 0.117 * over ** 0.9
            : 0.1135 +
              0.05 * skirt +
              (0.004 + 0.011 * skirt) * pleat * Math.min(1, skirt * 4 + 0.3);
        const y =
          v < 0.55
            ? 0.3135 - 0.006 * (1 - over ** 2) + 0.0012 * Math.sin(a * 4) * over
            : 0.3135 -
              0.032 * Math.min(1, skirt * 4) -
              0.05 * skirt ** 1.3 * (1 + 0.14 * Math.sin(a * 5));
        return foot.add(at(Math.cos(a) * r, y, Math.sin(a) * r));
      },
      (u, v) => {
        const a = u * Math.PI * 2;
        return [0.5 + Math.cos(a) * v * 0.46, 0.52 + Math.sin(a) * v * 0.23];
      },
      (p) => p.subtract(foot).addInPlace(at(0, 0.1, 0)),
    );
    add(cloth, "neakta_pot_cloth", rag("M_sh_rag_pot", "#b7ac94"));
    const string: Vector3[] = [];
    for (let k = 0; k <= 27; k++) {
      const a = (k / 9) * Math.PI * 2;
      string.push(foot.add(round(a).scale(0.1225)).addInPlace(at(0, 0.277 + k * 0.0003, 0)));
    }
    works.cord.rod(string, 0.0024, 0.03, 7);
    for (const [a, long] of [
      [3.0, 0.1],
      [3.2, 0.07],
    ])
      works.cord.rod(
        [
          foot.add(round(a).scale(0.112)).addInPlace(at(0, 0.281, 0)),
          foot.add(round(a).scale(0.128)).addInPlace(at(0, 0.268, 0)),
          foot.add(round(a + 0.08).scale(0.158)).addInPlace(at(0, 0.281 - long * 0.7, 0)),
          foot.add(round(a + 0.05).scale(0.174)).addInPlace(at(0, 0.281 - long * 1.3, 0)),
        ],
        0.0022,
        0.03,
        7,
      );
    // The nails somebody drove into it.
    for (const { low, high } of nails) {
      const far = (p: Vector3): number => Math.hypot(p.x - foot.x, p.z - foot.z);
      const [inside, outside] = far(low) < far(high) ? [low, high] : [high, low];
      nail(works.iron, inside, outside, 0.0034);
    }
  }

  /* ---- the spirit house ---- */
  const HOUSE_OLD =
    /^spirit_house_(offering_(?!palette)\w+|phra_phum_(beeswax|incense_sand)|sp_(feather|gilt_old|old_porcelain|rotten_banana|sooty_clay|photo)|rv_rust|doll_rv_rust)$/;
  const oldNails = live()
    .filter((m) => /^spirit_house_(doll_)?rv_rust$/.test(m.name))
    .flatMap((m) => pieces(m));
  const print = live().find((m) => m.name === "spirit_house_sp_photo")?.material;
  const { x, z, porch } = HOUSE;
  if (live().some((m) => /^spirit_house_/.test(m.name))) {
    spent(live().filter((m) => HOUSE_OLD.test(m.name)));
    censer(at(x - 0.21, porch, z), 0.05, 0.045);

    // Nails: each shank and its head were two pieces.
    for (const piece of oldNails) {
      const long = Vector3.Distance(piece.low, piece.high);
      if (long < 0.0165) continue;
      const doll = Math.hypot(piece.low.x - (x - 0.334), piece.low.z - (z + 0.194)) < 0.07;
      const middle = doll ? at(x - 0.334, 0, z + 0.194) : at(x + 0.03, 0, z);
      const far = (p: Vector3): number => Math.hypot(p.x - middle.x, p.z - middle.z);
      const [inside, outside] =
        far(piece.low) < far(piece.high) ? [piece.low, piece.high] : [piece.high, piece.low];
      nail(works.iron, inside, outside, doll ? 0.0017 : 0.0024);
    }

    // Two porcelain cups, the good ones once; one has been knocked over.
    const rim = { r: 0.0178, h: 0.025 };
    const china = new TurnedWork(true).lathe(bowl(rim.r, rim.h), at(x - 0.24, porch, z + 0.16), {
      segments: 44,
      repeats: 1,
    });
    works.water.lathe(
      [
        [rim.r * 0.88, rim.h * 0.72],
        [0, rim.h * 0.72],
      ],
      at(x - 0.24, porch, z + 0.16),
      { segments: 28 },
    );
    add(china, "spirit_house_cup", porcelain);
    const fallen = add(
      new TurnedWork(true).lathe(bowl(rim.r, rim.h), Vector3.Zero(), { segments: 44, repeats: 1 }),
      "spirit_house_cup_fallen",
      porcelain,
    );
    fallen.rotation.set(1.42, 0.5, 0);
    fallen.position.set(x - 0.26, porch + rim.r * 0.95, z - 0.145);
    fallen.bakeCurrentTransformIntoVertices();
    for (const side of [0.16, -0.15]) mark(SHADE, at(x - 0.25, porch, z + side), 0.06, 0.0015);
    mark(RING, at(x - 0.23, porch, z + 0.152), 0.045, 0.0018);

    // A black cock's feathers, where it was bled.
    const down = new TurnedWork(true);
    for (let k = 0; k < 19; k++) {
      const a = random() * 6.3;
      const far = Math.sqrt(random()) * 0.075;
      const long = 0.05 + random() ** 1.4 * 0.062;
      blade(
        down,
        at(x - 0.15 + Math.cos(a) * far, porch + 0.002 + k * 0.0004, z - 0.12 + Math.sin(a) * far),
        round(random() * 6.3, 0.02 + random() * 0.14),
        long,
        long * 0.27,
        { cup: 0.12, curl: 0.25 + random() * 0.5, columns: 4, rows: 8 },
      );
    }
    add(down, "spirit_house_feathers", feather);

    const gone = lay("spirit_house_bananas", at(x - 0.07, porch, z + 0.175), 0.115, 2.4);
    const ripe = hand?.material;
    if (gone && ripe instanceof PBRMaterial) {
      const rotten = ripe.clone("M_sh_banana_rotten");
      rotten.albedoColor = new Color3(0.03, 0.019, 0.012);
      rotten.roughness = 0.8;
      rotten.metallic = 0;
      rotten.metallicTexture = null;
      rotten.clearCoat.isEnabled = false;
      container.materials.push(rotten);
      gone.material = rotten;
      gone.scaling.y *= 0.72;
    }

    for (const [dx, dz] of [
      [-0.28, 0.1],
      [-0.3, 0.02],
      [-0.27, -0.07],
      [-0.16, 0.09],
      [-0.2, -0.19],
      [-0.31, -0.22],
    ]) {
      const foot = at(x + dx, porch, z + dz);
      marigold(works.faded, foot.add(at(0, 0.003, 0)), 0.0115 + random() * 0.003, random, {
        limp: 0.8,
        axis: round(random() * 6.3, 0.9 + random()),
      });
      mark(SHADE, foot, 0.04, 0.0015);
    }

    // The candle inside, nearly out, in a saucer of its own wax.
    const light = at(x + 0.06, HOUSE.floor + 0.002, z + 0.17);
    works.clay.lathe(saucer(0.023), light, { segments: 36, metres: 0.09 });
    pool(works.pools, light.add(at(0, 0.0046, 0)), 0.015, random);
    burn(light.add(at(0, 0.004, 0)), 0.026, 0.0092);

    // Wax over the porch's edge.
    for (const [dz, long] of [
      [0.14, 0.035],
      [0.11, 0.058],
      [0.095, 0.02],
      [-0.03, 0.024],
    ])
      trickle(works.pools, at(x - 0.3425, porch, z + dz), long, random);

    const gold = new TurnedWork(true);
    for (const [front, half, eave, ridge] of [
      [x - 0.142, 0.36, 1.675, 1.975],
      [x - 0.372, 0.31, 1.595, 1.845],
    ])
      naga(gold, front, z, half, eave, ridge);
    sunburst(gold, x - 0.111, 1.687, z);
    add(gold, "spirit_house_gilding", gilt);

    // Her photograph, which the level had hidden behind its own frame.
    if (print instanceof PBRMaterial) {
      const faint = print.clone("M_sh_photo");
      faint.directIntensity = 0.26;
      container.materials.push(faint);
      frame(add, grey, faint, at(x + 0.25, HOUSE.floor + 0.002, z));
    }
  }

  /* ---- all of it, set down ---- */
  add(works.plainBrass, "shrine_brass", brass);
  add(works.fineBrass, "shrine_brass_chased", chased);
  add(works.clay, "shrine_clay", clay);
  add(works.ash, "shrine_ash", ash);
  add(works.wax, "shrine_candles", tallow);
  add(works.pools, "shrine_wax", spilt);
  add(works.char, "shrine_wicks", soot);
  add(works.water, "shrine_water", water);
  add(works.stem, "shrine_stems", stem);
  add(works.stemEnd, "shrine_stem_ends", stemEnd);
  add(works.bamboo, "shrine_bamboo", bamboo);
  add(works.betel, "shrine_betel", betel);
  add(works.fresh, "shrine_leaf", fresh);
  add(works.withered, "shrine_leaf_dry", withered);
  add(works.bloom, "shrine_marigolds", bloom);
  add(works.faded, "shrine_marigolds_old", faded);
  add(works.cord, "shrine_cord", cord);
  add(works.iron, "shrine_nails", iron);
  const marks = stuff("M_al_marks");
  if (marks) add(works.marks, "shrine_marks", marks);
  surfacer.sweep(container);
}

/* ------------------------------------------------------------------------ what it stands on */

/** How high a merged mesh stands at a place, below `under`. */
function heights(mesh: Mesh | undefined): (x: number, z: number, under: number) => number | null {
  const points = mesh?.getVerticesData(VertexBuffer.PositionKind);
  const indices = mesh?.getIndices();
  if (!mesh || !points || !indices) return () => null;
  const world = mesh.computeWorldMatrix(true);
  const all: Vector3[] = [];
  for (let i = 0; i < points.length; i += 3)
    all.push(Vector3.TransformCoordinates(Vector3.FromArray(points, i), world));
  return (x, z, under) => {
    let best: number | null = null;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [all[indices[i]], all[indices[i + 1]], all[indices[i + 2]]];
      const whole = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
      if (Math.abs(whole) < 1e-9) continue;
      const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / whole;
      const v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / whole;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const y = u * a.y + v * b.y + (1 - u - v) * c.y;
      if (y < under && (best === null || y > best)) best = y;
    }
    return best;
  };
}

/** Takes the pieces `which` picks out of a merged mesh, and gives their triangles. */
function carve(mesh: Mesh | undefined, which: (piece: Piece) => boolean): number[] {
  const indices = mesh?.getIndices();
  if (!mesh || !indices) return [];
  const out = new Set(
    pieces(mesh)
      .filter(which)
      .flatMap((piece) => piece.triangles),
  );
  if (!out.size) return [];
  const taken: number[] = [];
  const rest: number[] = [];
  for (let i = 0; i < indices.length; i += 3)
    (out.has(i) ? taken : rest).push(indices[i], indices[i + 1], indices[i + 2]);
  mesh.setIndices(rest);
  return taken;
}

/** The floor tiles are one mesh with the brickwork: takes them out of it. */
function splitPavers(brick: Mesh): Mesh | null {
  const floor = brick.clone("neakta_shrine_floor", brick.parent);
  floor.makeGeometryUnique();
  const taken = carve(
    brick,
    ({ low, high }) =>
      high.y - low.y < 0.06 && high.x - low.x < 0.35 && high.z - low.z < 0.35 && high.y < 0.5,
  );
  if (taken.length) {
    floor.setIndices(taken);
    return floor;
  }
  floor.dispose();
  return null;
}

/* ----------------------------------------------------------------------- cloth, iron, gold */

/** A strip of cotton tied round a front pillar: the band, its knot, and two tails hanging. */
function tie(work: TurnedWork, side: number, y: number, long: number, random: () => number): void {
  const middle = at(SHRINE.x - 0.64, y, SHRINE.z + side * 0.91);
  const HALF = 0.1035;
  const own = random() * 6;
  // The red knot to one side, the white to the other, so that each is seen.
  const layer = Math.round((y - 1.045) / 0.047);
  const z = side * (layer - 1) * 0.046 + (random() - 0.5) * 0.02;
  // Round from the knot, and back to it.
  const way = (u: number): number => u * Math.PI * 2 + Math.atan2(z, -HALF);
  work.sheet(
    80,
    15,
    (u, v) => {
      const a = way(u);
      const square = 1 / (Math.abs(Math.cos(a)) ** 14 + Math.abs(Math.sin(a)) ** 14) ** (1 / 14);
      // Pulled into long creases, drawn together toward the knot.
      const knot = Math.exp(-((Math.min(u, 1 - u) / 0.05) ** 2));
      const crease =
        0.0021 * Math.sin(v * 17 + Math.sin(a * 2 + own) * 2) +
        0.0012 * Math.sin(v * 31 + a * 3 + own);
      const out = HALF * square + 0.0046 + crease + 0.004 * Math.sin(v * Math.PI);
      const tall = (v - 0.5) * (0.04 + 0.006 * Math.sin(a * 3 + own)) * (1 - knot * 0.5);
      const sag = 0.006 * Math.sin(a * 2 + own) - 0.004 * knot;
      return middle.add(at(Math.cos(a) * out, tall + sag, Math.sin(a) * out));
    },
    (u, v) => [0.1 + v * 0.8, 0.12 + u * 0.86],
    (p) => p.subtract(middle).multiplyByFloats(1, 0, 1),
  );
  const knot = middle.add(at(-HALF - 0.011, -0.003, z));
  work.ball(
    knot,
    at(0.0125, 0.0165, 0.014),
    at(0.2, 0.5, 1),
    14,
    22,
    (t, down) => 1 + 0.13 * Math.sin(t * Math.PI * 6 + down * 7 + own) * Math.sin(down * Math.PI),
    [0.2, 0.5, 0.5, 0.2],
  );
  for (const [lean, length] of [
    [-1, long],
    [1, long * (0.62 + random() * 0.16)],
  ]) {
    const turn = random() * 6;
    const width = 0.036 + random() * 0.006;
    work.sheet(
      8,
      26,
      (u, v) => {
        const far = v * length;
        const open = 0.35 + 0.65 * Math.min(1, v * 3.2);
        const fold = Math.sin(u * 9 + turn + v * 1.4) * 0.0042 * open;
        const across = (u - 0.5) * width * open;
        const out =
          0.004 +
          layer * 0.0105 * Math.min(1, v * 9) +
          0.011 * Math.exp(-v * 9) +
          fold +
          0.005 * Math.sin(v * 5 + turn) * v;
        return at(
          middle.x - HALF - 0.004 - Math.max(0.001, out),
          knot.y - 0.004 - far,
          knot.z +
            lean * (0.007 + 0.012 * Math.min(1, v * 3)) +
            across +
            0.008 * Math.sin(v * 3 + turn) * v,
        );
      },
      (u, v) => [0.02 + u * 0.96, Math.max(0, 1 - v) * Math.min(0.96, length * 1.9)],
      () => at(-1, 0, 0),
    );
  }
}

/** A hand-forged nail, driven in as far as `inside`, its head beaten flat. */
function nail(work: TurnedWork, inside: Vector3, outside: Vector3, radius: number): void {
  const way = outside.subtract(inside).normalize();
  work.rod(
    [inside, Vector3.Lerp(inside, outside, 0.6), outside],
    (t) => radius * (0.75 + 0.25 * t),
    0.05,
    8,
  );
  work.ball(
    outside,
    new Vector3(radius * 2.5, radius * 0.75, radius * 2.3),
    way,
    8,
    14,
    (t) => 1 + 0.08 * Math.sin(t * Math.PI * 6),
    [0, 0, 0.3, 0.2],
  );
}

/**
 * A gable's bargeboards: they sag a little toward the eaves, where each turns up into a naga's
 * head; flames stand along their backs, and the chofa (ជហ្វា) rises from the ridge.
 */
function naga(
  work: TurnedWork,
  x: number,
  z: number,
  half: number,
  eave: number,
  ridge: number,
): void {
  const face = at(-1, 0, 0);
  for (const side of [-1, 1]) {
    const on = (t: number): Vector3 =>
      at(x, eave + (ridge - eave) * t - 0.02 * Math.sin(t * Math.PI), z + side * half * (1 - t));
    const board = Array.from({ length: 9 }, (_, k) => on(k / 8));
    work.bar(board, 0.03, 0.013, face, 0.22, side);
    // A raised moulding down its middle.
    work.bar(
      board.map((p) => p.add(at(-0.008, 0, 0))),
      0.009,
      0.006,
      face,
      0.22,
      side + 0.4,
    );
    // The neck, and the head drawn back.
    const eaveEnd = on(0);
    const reach = (a: number, b: number): Vector3 => eaveEnd.add(at(0, b, side * a));
    work.bar(
      [
        on(0.06),
        reach(0.012, -0.004),
        reach(0.04, 0.001),
        reach(0.058, 0.022),
        reach(0.057, 0.05),
        reach(0.046, 0.074),
        reach(0.05, 0.1),
      ],
      (t) => (t < 0.62 ? 0.03 - t * 0.008 : 0.025 * (1 - (t - 0.62) / 0.38) ** 0.8 + 0.002),
      0.012,
      face,
      0.22,
      side,
    );
    for (const [from, to, wide] of [
      [reach(0.056, 0.03), reach(0.088, 0.052), 0.013],
      [reach(0.06, 0.012), reach(0.092, 0.024), 0.012],
      [reach(0.048, -0.002), reach(0.076, 0), 0.011],
    ] as const)
      flame(work, from, to, wide, face);
    const slope = on(0.6).subtract(on(0.4)).normalize();
    const back = at(0, Math.abs(slope.z), side * slope.y).normalize();
    for (let k = 0; k < 11; k++) {
      const from = on(0.05 + k * 0.083).add(back.scale(0.011));
      const tall = 0.03 + 0.006 * Math.sin(k * 1.3);
      flame(
        work,
        from,
        from.add(back.scale(tall)).addInPlace(slope.scale(tall * 0.75)),
        0.018,
        face,
      );
    }
  }
  const top = at(x, ridge - 0.006, z);
  const horn = (a: number, b: number): Vector3 => top.add(at(a, b, 0));
  work.rod(
    [
      horn(0.004, -0.01),
      horn(-0.004, 0.035),
      horn(-0.02, 0.068),
      horn(-0.018, 0.098),
      horn(0.004, 0.132),
      horn(0.012, 0.168),
      horn(0.002, 0.2),
    ],
    (t) => 0.0125 * (1 - t) ** 0.75 + 0.0016 + 0.004 * Math.exp(-(((t - 0.36) / 0.08) ** 2)),
    0.2,
    12,
  );
}

/** One carved tongue of flame, from its root to its tip, bent toward the tip's side. */
function flame(work: TurnedWork, from: Vector3, to: Vector3, wide: number, face: Vector3): void {
  const way = to.subtract(from);
  const bow = Vector3.Cross(way, face).scale(0.16 * Math.sign(way.z || 1));
  work.bar(
    [from, Vector3.Lerp(from, to, 0.45).addInPlace(bow), to],
    (t) => wide * (1 - t) ** 0.7 + 0.0012,
    0.007,
    face,
    0.14,
    from.y * 7,
  );
}

/** The gable's carving: rays out of half a lotus. */
function sunburst(work: TurnedWork, x: number, y: number, z: number): void {
  const face = at(-1, 0, 0);
  for (let k = 0; k < 11; k++) {
    const a = (Math.PI * (k + 1)) / 12;
    const out = at(0, Math.sin(a), Math.cos(a));
    const long = 0.075 + 0.11 * Math.sin(a) ** 2 + (k % 2 ? 0 : 0.022);
    work.bar(
      [
        at(x, y, z).add(out.scale(0.03)),
        at(x, y, z).add(out.scale(long * 0.6)),
        at(x, y, z).add(out.scale(long)),
      ],
      (t) => 0.002 + 0.011 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)),
      0.005,
      face,
      0.14,
      k,
    );
  }
  for (const [count, long, wide, lift] of [
    [9, 0.044, 0.02, 0],
    [7, 0.028, 0.016, 0.0035],
  ])
    for (let k = 0; k < count; k++) {
      const a = (Math.PI * (k + 0.5)) / count;
      const out = at(0, Math.sin(a), Math.cos(a));
      const root = at(x - 0.002 - lift, y - 0.002, z);
      work.bar(
        [root.add(out.scale(0.006)), root.add(out.scale(long * 0.6)), root.add(out.scale(long))],
        (t) => wide * Math.sin(Math.PI * (0.2 + t * 0.78)) + 0.001,
        0.006,
        face,
        0.14,
        k * 0.3,
      );
    }
  work.ball(at(x - 0.006, y, z), at(0.008, 0.013, 0.013), at(-1, 0, 0), 10, 16);
}

/** A small framed photograph, leaning back against the wall behind the two old ones. */
function frame(add: LevelParts["add"], wood: PBRMaterial, print: PBRMaterial, foot: Vector3): void {
  const LEAN = 0.17;
  const up = at(Math.sin(LEAN), Math.cos(LEAN), 0);
  const face = at(-Math.cos(LEAN), Math.sin(LEAN), 0);
  const [wide, tall, rail] = [0.084, 0.112, 0.0095];
  const on = (across: number, high: number, out = 0): Vector3 =>
    foot
      .add(up.scale(high))
      .addInPlace(face.scale(out))
      .addInPlace(at(0, 0, -across));
  const work = new TurnedWork(true);
  const [w, h, r] = [wide / 2 - rail / 2, tall, rail];
  work.bar([on(-wide / 2, r / 2), on(wide / 2, r / 2)], r, 0.008, face, 0.2, 0.1);
  work.bar([on(-wide / 2, h - r / 2), on(wide / 2, h - r / 2)], r, 0.008, face, 0.2, 0.5);
  work.bar([on(-w, r), on(-w, h - r)], r, 0.0074, face, 0.2, 0.3);
  work.bar([on(w, r), on(w, h - r)], r, 0.0074, face, 0.2, 0.8);
  add(work, "spirit_house_frame", wood);
  const picture = new TurnedWork(true);
  picture.sheet(
    1,
    1,
    (u, v) => on((u - 0.5) * (wide - rail), r * 0.5 + v * (h - r), 0.0012),
    // The woman's print on the sheet the house's own photographs share (glTF's way up).
    (u, v) => [0.419 + u * 0.162, 0.872 - v * 0.784],
    () => face,
  );
  add(picture, "spirit_house_photo", print);
}
