import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TurnedWork, type Turn } from "@/shared/TurnedWork";
import type { Surface } from "./FuneralTextures";
import { keepFaces, pieces, type LevelParts } from "./LevelParts";

/**
 * The road shops' props, remade before the statics are merged (the user, Dec 11, 2026):
 * - every rectangular wicker basket had no bottom to speak of (its weave was thinned out when
 *   the scan was cut down): each gets a woven floor under its own;
 * - the three tea trays' squat white teapots looked like cartoons: each is a glazed porcelain
 *   pot now, cobalt-painted under a crazed glaze, with a cane-bound bail handle, and its two
 *   cups hold tea;
 * - the moto shop's blocky motorbike goes, for the scanned step-through the user supplied
 *   (Dec 12, 2026: MotoCub.ts sets it in its place), and its wooden bucket is a coopered one with
 *   iron hoops, water in it for finding punctures.
 */
export function applyShopPropsPass(
  parts: LevelParts,
  floor: (x: number, z: number, top: number) => number | null,
): void {
  floorBaskets(parts);
  brewShopTea(parts);
  rebuildMotoShop(parts, floor);
}

/* ---------------------------------------------------------------------------------- tools */

const look = (
  map: string,
  tint: string,
  roughness: number,
  more: Partial<Surface> = {},
): Surface => ({
  map,
  worn: true,
  metres: 0,
  tint,
  roughness,
  ...more,
});

/** Work in hand, one per material, each built into one mesh at the end. */
class Bench {
  private readonly works = new Map<PBRMaterial, TurnedWork>();

  constructor(readonly parts: LevelParts) {}

  on(material: PBRMaterial): TurnedWork {
    let work = this.works.get(material);
    if (!work) this.works.set(material, (work = new TurnedWork(true)));
    return work;
  }

  /** Moves everything made so far: `point` and `normal` from the piece's own frame. */
  place(point: (at: Vector3) => Vector3, normal: (n: Vector3) => Vector3): void {
    for (const work of this.works.values()) work.reshape(point, normal);
  }

  /** Hands everything made so far to `other`. */
  into(other: Bench): void {
    for (const [material, work] of this.works) other.on(material).append(work);
    this.works.clear();
  }

  build(prefix: string): void {
    for (const [material, work] of this.works)
      this.parts.add(work, `${prefix}_${material.name.replace(/^M_sp_/, "")}`, material);
    this.works.clear();
  }
}

/** A turned piece about `axis` through `at` (the profile's height runs along the axis). */
function spin(
  work: TurnedWork,
  profile: readonly Turn[],
  at: Vector3,
  axis: Vector3,
  lay: Parameters<TurnedWork["lathe"]>[2] = {},
): void {
  const piece = new TurnedWork(true).lathe(profile.map(pictureUp), Vector3.Zero(), lay);
  const turn = toward(axis);
  piece.reshape(
    (p) => p.applyRotationQuaternion(turn).addInPlace(at),
    (n) => n.applyRotationQuaternion(turn),
  );
  work.append(piece);
}

/**
 * The profiles here give v down the picture, from its top (as the texture scripts paint it); the
 * surfacer loads pictures the other way up.
 */
const pictureUp = ([r, y, v]: Turn): Turn => (v === undefined ? [r, y] : [r, y, 1 - v]);

/** The turn that brings the upright onto `axis`. */
function toward(axis: Vector3): Quaternion {
  const to = axis.normalizeToNew();
  if (Vector3.Dot(to, Vector3.Up()) < -0.9999)
    return Quaternion.RotationAxis(Vector3.Right(), Math.PI);
  return Quaternion.FromUnitVectorsToRef(Vector3.Up(), to, new Quaternion());
}

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/* -------------------------------------------------------------------------- basket floors */

/**
 * Each rectangular wicker basket's floor: a panel of tight twill weave just over the bottom of
 * its own, the size of its foot (found from the lowest of its points, along their main axes).
 */
function floorBaskets(parts: LevelParts): void {
  const baskets = parts.live().filter((m) => /^wicker_basket_01/.test(m.material?.name ?? ""));
  if (!baskets.length) return;
  const weave = parts.own(
    "M_sp_basket_floor",
    look("vd_weave", "#d2b48a", 1, { relief: 0.8, thin: true }),
  );
  const work = new TurnedWork(true);
  for (const basket of baskets) {
    const points = basket.getVerticesData(VertexBuffer.PositionKind);
    if (!points) continue;
    const world = basket.computeWorldMatrix(true);
    const at: Vector3[] = [];
    for (let i = 0; i < points.length; i += 3)
      at.push(Vector3.TransformCoordinates(Vector3.FromArray(points, i), world));
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of at) {
      lo = Math.min(lo, p.y);
      hi = Math.max(hi, p.y);
    }
    const foot = at.filter((p) => p.y < lo + (hi - lo) * 0.12);
    if (foot.length < 12) continue;
    let cx = 0;
    let cz = 0;
    for (const p of foot) {
      cx += p.x / foot.length;
      cz += p.z / foot.length;
    }
    let xx = 0;
    let xz = 0;
    let zz = 0;
    for (const p of foot) {
      xx += (p.x - cx) ** 2;
      xz += (p.x - cx) * (p.z - cz);
      zz += (p.z - cz) ** 2;
    }
    const turn = 0.5 * Math.atan2(2 * xz, xx - zz);
    const a = v3(Math.cos(turn), 0, Math.sin(turn));
    const b = v3(-Math.sin(turn), 0, Math.cos(turn));
    const spread = (axis: Vector3): [number, number] => {
      const s = foot.map((p) => (p.x - cx) * axis.x + (p.z - cz) * axis.z).sort((m, n) => m - n);
      return [s[Math.floor(s.length * 0.03)], s[Math.floor(s.length * 0.97)]];
    };
    const [a0, a1] = spread(a);
    const [b0, b1] = spread(b);
    const inset = 0.012;
    const y = lo + 0.005;
    work.sheet(
      6,
      6,
      (u, v) =>
        v3(cx, y, cz)
          .addInPlace(a.scale(a0 + inset + (a1 - a0 - inset * 2) * u))
          .addInPlace(b.scale(b0 + inset + (b1 - b0 - inset * 2) * v)),
      (u, v) => [((a1 - a0) * u) / 0.16, ((b1 - b0) * v) / 0.16],
    );
  }
  parts.add(work, "sp_basket_floors", weave);
}

/* --------------------------------------------------------------------------------- teapots */

const TEA_TRAYS = ["r6_shop1_coffee_tray", "r6_shop3_porch_tray", "r6_shop4_porch_tray"];

/**
 * The trays' teapots and cups, remade where they stood: the old pot's bail handle marks the
 * pot, the tea in each cup marks the cup.
 */
function brewShopTea(parts: LevelParts): void {
  const live = parts.live();
  const mesh = (name: string): Mesh | undefined => live.find((m) => m.name === name);
  let china: PBRMaterial | null = null;
  let cane: PBRMaterial | null = null;
  let wire: PBRMaterial | null = null;
  let tea: PBRMaterial | null = null;
  const bench = new Bench(parts);
  for (const tray of TEA_TRAYS) {
    const pot = mesh(`${tray}_M_r7_stoneware_bowl`);
    const bail = mesh(`${tray}_M_r7_forged_iron`);
    const drink = mesh(`${tray}_M_r7_bowl_water`);
    const board = mesh(`${tray}_M_r7_dark_teak`) ?? mesh(`${tray}_M_r7_rattan`);
    if (!pot || !bail || !board) continue;
    china ??= parts.own("M_sp_china", look("vp_china", "#ffffff", 1, { relief: 0.5 }));
    cane ??= parts.own("M_sp_cane", look("vd_cord", "#b08a5c", 1, { relief: 1 }));
    wire ??= parts.own("M_sp_teapot_wire", look("vp_chrome", "#8a8178", 1, { metallic: 0.9 }));
    tea ??= parts.own("M_sp_tea", look("vp_paint", "#4a2a10", 0.25, { relief: 0.05 }));
    board.computeWorldMatrix(true);
    const base = board.getBoundingInfo().boundingBox.minimumWorld.y + 0.009;
    const potAt = bail.getBoundingInfo().boundingBox.centerWorld.clone();
    potAt.y = base;
    const cups = drink ? pieces(drink).pieces.map((p) => v3(p.centre.x, base, p.centre.z)) : [];
    parts.spent([pot, bail, ...(drink ? [drink] : [])]);
    // The spout looks away from the cups.
    const mid = cups.length
      ? cups.reduce((s, c) => s.addInPlace(c), Vector3.Zero()).scaleInPlace(1 / cups.length)
      : potAt.add(v3(0.05, 0, 0));
    const away = potAt.subtract(mid);
    away.y = 0;
    const heading = Math.atan2(away.z, away.x) + 0.5;
    teapot(bench, china, cane, wire, potAt, heading, TEA_TRAYS.indexOf(tray));
    cups.forEach((c, k) => teacup(bench, china!, tea!, c, k));
  }
  bench.build("sp_tea");
}

/**
 * A glazed porcelain teapot, its spout along `heading` (radians from +x toward +z): a round
 * body on a foot ring, a gallery the lid drops into, a curved spout grown out of the belly,
 * two loops on the shoulder for a cane-bound bail handle.
 */
function teapot(
  bench: Bench,
  china: PBRMaterial,
  cane: PBRMaterial,
  wire: PBRMaterial,
  at: Vector3,
  heading: number,
  seed: number,
): void {
  const piece = new Bench(bench.parts);
  const body = piece.on(china);
  // v: 0 at the lid's seat, 1 at the foot (the map's bands sit under the shoulder and above
  // the foot, the scroll round the belly).
  const outside: Turn[] = [
    [0, 0.002, 1],
    [0.03, 0.002, 1],
    [0.031, 0.0, 0.99],
    [0.035, 0.0, 0.98],
    [0.037, 0.006, 0.96],
    [0.034, 0.009, 0.94],
    [0.045, 0.014, 0.88],
    [0.058, 0.026, 0.76],
    [0.066, 0.042, 0.6],
    [0.068, 0.056, 0.47],
    [0.065, 0.071, 0.34],
    [0.056, 0.086, 0.21],
    [0.045, 0.096, 0.12],
    [0.04, 0.101, 0.06],
    [0.0405, 0.106, 0.02],
    [0.038, 0.108, 0.0],
    [0.0345, 0.106, 0.0],
    [0.034, 0.098, 0.03],
    [0.05, 0.088, 0.05],
    [0.056, 0.05, 0.06],
    [0.03, 0.014, 0.07],
    [0, 0.012, 0.07],
  ];
  spin(body, outside, Vector3.Zero(), Vector3.Up(), {
    segments: 56,
    repeats: 1,
    // Thrown by hand: never quite round.
    swell: (round, y) => 0.0012 * Math.sin(round * Math.PI * 4 + seed) * Math.min(1, y / 0.05),
  });
  // The lid: a flange that drops into the gallery, a low dome, a bud knob with a steam hole.
  spin(
    body,
    [
      [0.031, 0.094, 0.16],
      [0.033, 0.106, 0.155],
      [0.0405, 0.108, 0.15],
      [0.041, 0.111, 0.145],
      [0.034, 0.118, 0.13],
      [0.022, 0.125, 0.11],
      [0.012, 0.128, 0.095],
      [0.01, 0.131, 0.09],
      [0.013, 0.137, 0.085],
      [0.011, 0.144, 0.08],
      [0.005, 0.148, 0.075],
      [0, 0.149, 0.07],
    ],
    Vector3.Zero(),
    Vector3.Up(),
    { segments: 40, repeats: 1 },
  );
  // The spout, grown from a swelling on the belly, curving up and out to a cut lip.
  const spout = [
    v3(0.048, 0.03, 0),
    v3(0.072, 0.05, 0),
    v3(0.094, 0.082, 0),
    v3(0.108, 0.112, 0),
    v3(0.118, 0.124, 0),
  ];
  body.rod(spout, (t) => 0.0145 - t * 0.0085, 2.2, 14);
  body.ball(
    v3(0.058, 0.043, 0),
    v3(0.024, 0.022, 0.02),
    v3(0.6, 0.8, 0),
    10,
    14,
    () => 1,
    [0, 0.02, 1, 0.04],
  );
  spin(
    body,
    [
      [0.006, 0, 0.03],
      [0.0072, 0.004, 0.02],
      [0.0055, 0.004, 0.02],
    ],
    v3(0.118, 0.124, 0),
    v3(0.65, 0.76, 0),
    { segments: 14, repeats: 1 },
  );
  // Two loops on the shoulder, side to side, and the bail through them.
  for (const side of [-1, 1]) {
    body.rod(
      [v3(-0.006, 0.088, side * 0.05), v3(0, 0.104, side * 0.052), v3(0.006, 0.088, side * 0.05)],
      0.0042,
      1,
      8,
    );
    piece
      .on(wire)
      .rod(
        [v3(0, 0.096, side * 0.05), v3(0, 0.108, side * 0.06), v3(0, 0.13, side * 0.06)],
        0.0018,
        0.3,
        6,
      );
  }
  const arc: Vector3[] = [];
  for (let k = 0; k <= 10; k++) {
    const a = (k / 10) * Math.PI;
    arc.push(v3(0, 0.13 + Math.sin(a) * 0.075, Math.cos(a) * 0.06));
  }
  piece.on(cane).rod(arc, 0.0052, 0.02, 10);
  const turn = Quaternion.RotationAxis(Vector3.Up(), -heading);
  piece.place(
    (p) => p.applyRotationQuaternion(turn).addInPlace(at),
    (n) => n.applyRotationQuaternion(turn),
  );
  piece.into(bench);
}

/** A small handleless teacup on a foot ring, tea standing in it. */
function teacup(bench: Bench, china: PBRMaterial, tea: PBRMaterial, at: Vector3, k: number): void {
  spin(
    bench.on(china),
    [
      [0, 0.002, 1],
      [0.016, 0.002, 1],
      [0.017, 0.0, 0.98],
      [0.02, 0.0, 0.97],
      [0.021, 0.005, 0.93],
      [0.019, 0.007, 0.9],
      [0.025, 0.016, 0.7],
      [0.029, 0.03, 0.45],
      [0.031, 0.041, 0.2],
      [0.0315, 0.043, 0.1],
      [0.0295, 0.043, 0.05],
      [0.0285, 0.03, 0.06],
      [0.022, 0.014, 0.07],
      [0, 0.009, 0.07],
    ],
    at,
    Vector3.Up(),
    { segments: 40, repeats: 1, swell: (round) => 0.0004 * Math.sin(round * Math.PI * 6 + k) },
  );
  spin(
    bench.on(tea),
    [
      [0.0272, 0.034],
      [0, 0.0345],
    ],
    at,
    Vector3.Up(),
    { segments: 32, flat: 0.06 },
  );
}

/* ------------------------------------------------------------------------------- moto shop */

/**
 * The bike's place (from the export: the moto shop's frame, then (0.95, 0.45) in it, turned
 * 0.6): its middle, and the way its nose looks (toward the road).
 */
export const MOTO = { x: 13.275, z: 58.47, heading: v3(0.6437, 0, -0.7653) };
/** The old bike's room, in its own frame: along it, across it, and how high (its mirrors, 1.48). */
const OLD_BIKE = { along: 1.02, across: 0.44, high: 1.6 };
/** The wooden bucket by the bike, replaced where it stood. */
const OLD_BUCKET = "vroad_shop_2_ph_wooden_bucket_01";

function rebuildMotoShop(
  parts: LevelParts,
  floor: (x: number, z: number, top: number) => number | null,
): void {
  const ground = floor(MOTO.x, MOTO.z, 1.2);
  if (ground === null) return;
  const forward = MOTO.heading.normalizeToNew();
  const left = Vector3.Cross(forward, Vector3.Up()).normalize();
  // Take the old bike out of the shop's merged goods.
  for (const goods of parts.live().filter((m) => /^vroad_goods_2_/.test(m.name)))
    keepFaces(goods, (c) => {
      const d = c.subtract(v3(MOTO.x, ground, MOTO.z));
      const along = Vector3.Dot(d, forward);
      const across = Vector3.Dot(d, left);
      return !(
        Math.abs(along) < OLD_BIKE.along &&
        Math.abs(across) < OLD_BIKE.across &&
        d.y > -0.03 &&
        d.y < OLD_BIKE.high
      );
    });
  // Its place is taken by the scanned bike (MotoCub.ts), loaded with the act.

  const old = parts.live().find((m) => m.name === OLD_BUCKET);
  if (old) {
    old.computeWorldMatrix(true);
    const box = old.getBoundingInfo().boundingBox;
    const foot = v3(box.centerWorld.x, box.minimumWorld.y, box.centerWorld.z);
    parts.spent([old]);
    const pail = new Bench(parts);
    bucket(pail, parts);
    pail.place(
      (p) => p.addInPlace(foot),
      (n) => n,
    );
    pail.build("sp_moto_bucket");
  }
  rebuildDrums(parts);
}

/* ---------------------------------------------------------------------------------- drums */

/**
 * The moto shop's frame (tools/areas/village_road.py's shop_frame, in the world): its origin,
 * the way its x runs (out to the road) and its y (along the front).
 */
const SHOP2 = { x: 12.733, z: 59.37, out: v3(0.0993, 0, -0.9951), along: v3(0.9951, 0, 0.0993) };
/** Its two 200 litre drums (shop_interiors.py): where each stands, and the blue one's pump. */
const DRUMS = [
  { at: [0.45, 2.35], paint: "red", pump: false },
  { at: [0.45, -2.35], paint: "blue", pump: true },
] as const;
const DRUM_R = 0.2925;

/**
 * The drums were 32-sided turnings in one flat colour, two bumps for hoops (the user, Dec 12,
 * 2026: "just like a cartoon"). Each is a pressed-steel drum now: rolled chimes standing proud
 * of a dished lid, two rolling hoops and two small swedges pressed into the side, a couple of
 * knocks in it, threaded bungs in the lid (the blue one's big bung carries the old hand pump),
 * its paint sun-faded, chipped, rubbed through to steel on every hoop and chime, rust run down
 * from them, oil spilt down one side.
 */
function rebuildDrums(parts: LevelParts): void {
  const goods = parts.live().filter((m) => /^vroad_goods_2_/.test(m.name));
  const matte = goods.find((m) => m.name === "vroad_goods_2_matte");
  if (!matte) return;
  const points = worldPoints(matte);
  const steel = parts.own(
    "M_sp_drum_steel",
    look("vp_chrome", "#9c968c", 1, { metallic: 0.85, relief: 0.6 }),
  );
  const bench = new Bench(parts);
  for (const drum of DRUMS) {
    const guess = v3(SHOP2.x, 0, SHOP2.z)
      .addInPlace(SHOP2.out.scale(drum.at[0]))
      .addInPlace(SHOP2.along.scale(drum.at[1]));
    // The drum's own axis and foot, from its points (it is round: their middle is its axis).
    const near = points.filter((p) => Math.hypot(p.x - guess.x, p.z - guess.z) < 0.34);
    if (near.length < 40) continue;
    const foot = Math.min(...near.map((p) => p.y));
    const body = near.filter((p) => p.y > foot + 0.1 && p.y < foot + 0.8);
    if (body.length < 20) continue;
    const axis = body
      .reduce((sum, p) => sum.addInPlace(v3(p.x, 0, p.z)), Vector3.Zero())
      .scaleInPlace(1 / body.length);
    const pump = axis.add(SHOP2.out.scale(0.16));
    for (const mesh of goods)
      keepFaces(mesh, (c) => {
        const inside =
          Math.hypot(c.x - axis.x, c.z - axis.z) < 0.33 && c.y > foot - 0.01 && c.y < foot + 0.91;
        const pumped =
          drum.pump && Math.hypot(c.x - pump.x, c.z - pump.z) < 0.045 && c.y > foot + 0.884;
        return !inside || pumped;
      });

    const paint = parts.own(
      `M_sp_drum_${drum.paint}`,
      look(`vp_drum_${drum.paint}`, "#ffffff", 1, { relief: 1 }),
    );
    const at = v3(axis.x, foot, axis.z);
    const seed = drum.pump ? 2.1 : 0.4;
    bench.on(paint).lathe(drumProfile().map(pictureUp), at, {
      segments: 72,
      repeats: 1,
      // Two knocks in the side.
      swell: (round, y) =>
        y < 0.03 || y > 0.85
          ? 0
          : -0.007 *
              Math.exp(-(((round - seed / 6.28) * 6.28 * DRUM_R) ** 2 + (y - 0.46) ** 2) / 0.006) -
            0.005 *
              Math.exp(
                -(((round - (seed + 2.6) / 6.28) * 6.28 * DRUM_R) ** 2 + (y - 0.7) ** 2) / 0.004,
              ),
    });
    // The bungs: the big one under the pump on the blue drum, a capped one on the red.
    const lid = foot + 0.866;
    const big = axis.add(SHOP2.out.scale(DRUM_R * 0.55));
    const small = axis.add(SHOP2.out.scale(-DRUM_R * 0.52)).addInPlace(SHOP2.along.scale(0.06));
    bung(bench.on(steel), v3(big.x, lid, big.z), 0.038, !drum.pump);
    bung(bench.on(steel), v3(small.x, lid, small.z), 0.022, true);
  }
  bench.build("sp_drum");
}

/** The drum's profile, from the middle of its underside, up its side, over the chime, in. */
function drumProfile(): Turn[] {
  const R = DRUM_R;
  // v: the lid 0–0.19, the top chime, the side 0.215–0.795, the bottom chime, the underside to 1
  // (tools/build-village-props-textures.mjs paints them so).
  const side = (y: number): number => 0.215 + ((0.856 - y) / 0.832) * 0.58;
  const lid = (r: number): number => (0.19 * r) / (R - 0.013);
  const hoop = (y: number, out: number, half: number): Turn[] => [
    [R, y - half, side(y - half)],
    [R + out * 0.75, y - half * 0.45, side(y - half * 0.45)],
    [R + out, y, side(y)],
    [R + out * 0.75, y + half * 0.45, side(y + half * 0.45)],
    [R, y + half, side(y + half)],
  ];
  return [
    [0, 0.006, 1],
    [R - 0.014, 0.006, 0.826],
    [R - 0.008, 0.0, 0.82],
    [R + 0.003, 0.004, 0.812],
    [R + 0.006, 0.012, 0.805],
    [R + 0.003, 0.02, 0.799],
    [R, 0.024, side(0.024)],
    ...hoop(0.09, 0.0035, 0.008),
    ...hoop(0.293, 0.012, 0.019),
    ...hoop(0.587, 0.012, 0.019),
    ...hoop(0.79, 0.0035, 0.008),
    [R, 0.856, 0.215],
    [R + 0.003, 0.861, 0.209],
    [R + 0.006, 0.869, 0.202],
    [R + 0.003, 0.877, 0.196],
    [R - 0.003, 0.88, 0.193],
    [R - 0.009, 0.877, 0.191],
    [R - 0.013, 0.866, 0.19],
    // A ring pressed into the lid.
    [0.215, 0.866, lid(0.215)],
    [0.208, 0.8685, lid(0.208)],
    [0.195, 0.8685, lid(0.195)],
    [0.188, 0.866, lid(0.188)],
    [0, 0.866, 0],
  ];
}

/** A threaded bung in the lid: its flange, and (if `capped`) its eight-sided plug with a lug. */
function bung(work: TurnedWork, at: Vector3, r: number, capped: boolean): void {
  work.lathe(
    [
      [0, 0],
      [r, 0],
      [r + 0.002, 0.003],
      [r - 0.002, 0.008],
      [r * 0.82, 0.01],
      [0, 0.01],
    ],
    at,
    { segments: 24 },
  );
  if (!capped) return;
  const cap = r * 0.78;
  work.lathe(
    [
      [0, 0.008],
      [cap, 0.008],
      [cap, 0.02],
      [cap * 0.88, 0.023],
      [0, 0.023],
    ],
    at,
    { segments: 8 },
  );
  work.bar(
    [at.add(v3(-cap * 0.7, 0.026, 0)), at.add(v3(cap * 0.7, 0.026, 0))],
    cap * 0.35,
    0.006,
    Vector3.Up(),
    0.05,
  );
}

/** A mesh's points in the world. */
function worldPoints(mesh: Mesh): Vector3[] {
  const data = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!data) return [];
  const world = mesh.computeWorldMatrix(true);
  const out: Vector3[] = [];
  for (let i = 0; i < data.length; i += 3)
    out.push(Vector3.TransformCoordinates(Vector3.FromArray(data, i), world));
  return out;
}

/**
 * A coopered water bucket: sixteen staves (two repeats of the map round it), slightly flared,
 * two iron hoops, an iron bail on two ears, water standing in it.
 */
function bucket(bench: Bench, parts: LevelParts): void {
  const wood = parts.own("M_sp_bucket_staves", look("vp_stave", "#ffffff", 1, { relief: 1 }));
  const iron = parts.own("M_sp_bucket_iron", look("vd_hardware", "#a08f80", 1, { metallic: 0.6 }));
  const water = parts.own(
    "M_sp_bucket_water",
    look("vp_chrome", "#2a2b24", 0.12, { relief: 0.05 }),
  );
  water.alpha = 0.92;
  const h = 0.3;
  spin(
    bench.on(wood),
    [
      [0, 0.0, 1],
      [0.148, 0.0, 1],
      [0.151, 0.004, 0.99],
      [0.17, h, 0.02],
      [0.168, h + 0.006, 0.0],
      [0.155, h + 0.006, 0.0],
      [0.155, h, 0.02],
      [0.136, 0.03, 0.9],
      [0, 0.03, 0.9],
    ],
    Vector3.Zero(),
    Vector3.Up(),
    {
      segments: 64,
      repeats: 2,
      swell: (round) => 0.0015 * Math.abs(Math.sin(round * Math.PI * 16)),
    },
  );
  for (const y of [0.045, 0.235]) {
    const r = 0.151 + (0.019 * y) / h + 0.003;
    spin(
      bench.on(iron),
      [
        [r - 0.003, -0.016],
        [r, -0.016],
        [r + 0.0015, -0.012],
        [r + 0.0015, 0.012],
        [r, 0.016],
        [r - 0.003, 0.016],
      ],
      v3(0, y, 0),
      Vector3.Up(),
      { segments: 64, metres: 0.12 },
    );
    // The hoop's lap, riveted.
    for (const dy of [-0.007, 0.007])
      bench.on(iron).ball(v3(r + 0.002, y + dy, 0.0), v3(0.003, 0.003, 0.003), v3(1, 0, 0), 4, 6);
  }
  // Two staves run up as ears, holed for the bail.
  for (const side of [-1, 1]) {
    bench
      .on(wood)
      .bar(
        [v3(0, h - 0.02, side * 0.166), v3(0, h + 0.05, side * 0.168)],
        0.05,
        0.018,
        v3(0, 0, side),
        0.3,
      );
    bench
      .on(iron)
      .rod(
        [
          v3(-0.012, h + 0.03, side * 0.18),
          v3(0, h + 0.03, side * 0.186),
          v3(0.012, h + 0.03, side * 0.18),
        ],
        0.004,
        0.1,
        6,
      );
  }
  const bail: Vector3[] = [];
  for (let s = 0; s <= 16; s++) {
    const a = (s / 16) * Math.PI;
    // Let down over the back, hanging against the staves.
    bail.push(v3(-Math.sin(a) * 0.2, h + 0.03 - Math.sin(a) * 0.07, Math.cos(a) * 0.18));
  }
  bench.on(iron).rod(bail, 0.0045, 0.1, 8);
  spin(
    bench.on(water),
    [
      [0.1505, h - 0.06],
      [0, h - 0.059],
    ],
    Vector3.Zero(),
    Vector3.Up(),
    { segments: 48, flat: 0.34 },
  );
}
