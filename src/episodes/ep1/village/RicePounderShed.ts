import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TurnedWork } from "@/shared/TurnedWork";
import { boxUvs } from "./FuneralTextures";
import { keepFaces, type LevelParts } from "./LevelParts";

/**
 * The foot-driven rice pounder (ត្បាល់កើង) in the front yard, and the lean-to over it, built
 * again in place of the level's: four debarked posts sunk in the beaten earth, hewn beams with
 * knee braces, bamboo rafters and laths lashed with rattan, a roof of nipa-palm shingles in
 * overlapping rows; under it the hewn lever on its pivot, the pestle in a hollowed-log mortar
 * with an iron hoop, the hand rail, a sack of paddy and husks blown about the floor. The
 * level's winnowing tray, basket, grain and floor stay. Same footprint, so its collider holds.
 */

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** The posts' corners, front (toward the yard) and back (toward the house). */
const LEFT = -11.25;
const RIGHT = -8.75;
const FRONT = -4.55;
const BACK = -6.45;
/** Where the beams' tops are: the roof falls from the back to the front. */
const FRONT_TOP = 1.9;
const BACK_TOP = 2.36;
const FALL = (BACK_TOP - FRONT_TOP) / (FRONT - BACK);
const BEAM_THICK = 0.11;
const RAFTER = 0.034;
const LATH = 0.014;
/** The roof's line over the beams' tops at a depth `z`. */
const roof = (z: number): number => FRONT_TOP + (FRONT - z) * FALL;

/** The pounder, along x at the shed's middle. */
const LINE = -5.5;
const PIVOT = V(-10.26, 0.49, LINE);
const FOOT_END = V(-11.14, 0.565, LINE);
const HEAD_END = V(-9.18, 0.4, LINE);
const MORTAR = V(-9.32, 0, LINE);

function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildRicePounderShed(parts: LevelParts, container: AssetContainer): void {
  const { own, add, spent } = parts;
  const named = (name: RegExp): Mesh[] =>
    container.meshes.filter(
      (m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0 && name.test(m.name),
    );
  if (!named(/^yard_pounder_/).length) return;

  // What goes: the old frame, roof, lever, mortar and their lashings. The bamboo and its nodes
  // also ring the basket and the tray, which stay.
  spent(named(/^yard_pounder_(rk_hewn|vf_hardwood|rk_bark|iron|lashings|vf_straw_stack)(\.\d+)?$/));
  for (const mesh of named(/^yard_pounder_(rk_bamboo|nodes)(\.\d+)?$/))
    if (!keepFaces(mesh, (c) => c.x > -10.1 && c.y < 0.45)) spent([mesh]);
  // The paddy that sat in the old mortar's mouth goes down into the new one's.
  for (const mesh of named(/^yard_pounder_grain(\.\d+)?$/))
    shift(mesh, V(-9.55, 0.25, -5.75), V(-9.1, 0.4, -5.25), V(0, -0.15, 0));

  const rnd = random(4127);
  const cut = (material: PBRMaterial): PBRMaterial => {
    if (material.albedoTexture) material.albedoTexture.hasAlpha = true;
    material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
    material.alphaCutOff = 0.5;
    return material;
  };
  const surface = (map: string, tint: string, roughness = 1) =>
    ({ map, worn: true, metres: 0, tint, roughness, relief: 0.9 }) as const;

  const works = {
    post: new TurnedWork(true),
    beam: new TurnedWork(true),
    lever: new TurnedWork(true),
    pestle: new TurnedWork(true),
    mortar: new TurnedWork(true),
    bamboo: new TurnedWork(true),
    thatch: new TurnedWork(true),
    rattan: new TurnedWork(true),
    iron: new TurnedWork(true),
    sack: new TurnedWork(true),
    husk: new TurnedWork(true),
  };

  /* ---------------------------------------------------------------------------- the frame */

  const corners = [
    [LEFT, FRONT, FRONT_TOP],
    [RIGHT, FRONT, FRONT_TOP],
    [LEFT, BACK, BACK_TOP],
    [RIGHT, BACK, BACK_TOP],
  ] as const;
  for (const [x, z, top] of corners) {
    const head = top - BEAM_THICK;
    const lean = V((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.03);
    works.post.rod(
      [
        V(x, -0.18, z),
        V(x + (rnd() - 0.5) * 0.02, head * 0.45, z + (rnd() - 0.5) * 0.02),
        V(x, head + 0.01, z).addInPlace(lean),
      ],
      (t) => 0.082 - t * 0.016 + Math.sin(t * 9 + x) * 0.003,
      head + 0.2,
      14,
    );
    lash(works.rattan, V(x, head - 0.06, z).addInPlace(lean), Vector3.Up(), 0.078, 0.078, 0.035, 4);
    // Knee braces out along the beam, both ways that it runs.
    for (const way of [-1, 1]) {
      if ((x === LEFT && way < 0) || (x === RIGHT && way > 0)) continue;
      works.beam.bar(
        [V(x, head - 0.52, z + 0.0), V(x + way * 0.5, head - 0.02, z)],
        0.075,
        0.05,
        V(0, 0, 1),
        1,
        rnd(),
      );
    }
  }
  // The beams, overhanging the posts at both ends.
  for (const [z, top] of [
    [FRONT, FRONT_TOP],
    [BACK, BACK_TOP],
  ] as const)
    works.beam.bar(
      [V(LEFT - 0.32, top - BEAM_THICK / 2, z), V(RIGHT + 0.32, top - BEAM_THICK / 2, z)],
      0.14,
      BEAM_THICK,
      V(0, 1, 0),
      1,
      rnd(),
    );

  // Bamboo rafters down the fall, lashed where they cross the beams.
  const rafters = [-11.44, -10.72, -10.0, -9.28, -8.56];
  const rafterAt = (x: number, z: number): Vector3 => V(x, roof(z) + RAFTER, z);
  for (const x of rafters) {
    works.bamboo.rod(
      [rafterAt(x, -6.92), rafterAt(x, -6.0), rafterAt(x, -5.0), rafterAt(x, -4.22)],
      (t) => RAFTER * (1 - t * 0.12),
      0.42,
      10,
    );
    for (const z of [FRONT, BACK])
      lash(works.rattan, V(x, roof(z) - 0.025, z), V(1, 0, 0), 0.088, 0.074, 0.024, 2);
  }
  // Split-bamboo laths across them, one to a row of shingles.
  const laths = Array.from({ length: 8 }, (_, i) => -6.78 + (i * (6.78 - 4.46)) / 7);
  const lathY = (z: number): number => roof(z) + RAFTER * 2 + LATH;
  for (const z of laths)
    works.bamboo.rod(
      [V(LEFT - 0.37, lathY(z), z), V(-10, lathY(z) + 0.004, z), V(RIGHT + 0.37, lathY(z), z)],
      LATH,
      0.46,
      6,
    );

  /* ----------------------------------------------------------------------------- the roof */

  // Each row of shingles hangs from its lath over the top of the row below, a little less
  // steep than the roof, so every row lies on the next and the eave is ragged leaf tips.
  const down = V(0, -FALL, 1).normalize();
  const up = V(0, 1, FALL).normalize();
  laths.forEach((z, row) => {
    const long = row === laths.length - 1 ? 0.5 : 0.64;
    const thick = 0.03 + rnd() * 0.01;
    const left = LEFT - 0.42 + (rnd() - 0.5) * 0.04;
    const right = RIGHT + 0.42 + (rnd() - 0.5) * 0.04;
    const shift = rnd();
    const lathe = V(0, lathY(z), z);
    works.thatch.sheet(
      44,
      7,
      (u, v) => {
        const x = left + (right - left) * u;
        const ripple = 0.004 * Math.sin(u * 37 + row) + 0.003 * Math.sin(u * 91 + row * 3);
        return lathe
          .add(V(x, 0, 0))
          .addInPlace(down.scale(-0.05 + v * long))
          .addInPlace(up.scale(LATH + 0.006 + thick * v - 0.006 * v * v + ripple * v));
      },
      (u, v) => [(left + (right - left) * u) / 0.8 + shift, 1 - v],
      () => up,
    );
  });
  // A fringe over the back edge, hanging toward the house.
  {
    const z = laths[0] - 0.06;
    const top = V(0, lathY(laths[0]) + LATH + 0.03, z);
    const hang = V(0, -1, -0.32).normalize();
    works.thatch.sheet(
      44,
      4,
      (u, v) =>
        top
          .add(V(LEFT - 0.42 + (RIGHT - LEFT + 0.84) * u, 0, 0))
          .addInPlace(hang.scale(-0.04 + v * 0.36)),
      (u, v) => [(LEFT - 0.42 + (RIGHT - LEFT + 0.84) * u) / 0.8 + 0.5, 1 - v],
      () => V(0, 0.3, -1),
    );
  }

  /* -------------------------------------------------------------------------- the pounder */

  // The lever, hewn square, broad and worn flat at the foot.
  const along = HEAD_END.subtract(FOOT_END).normalize();
  const face = V(-along.y, along.x, 0);
  works.lever.bar(
    [FOOT_END, PIVOT.add(V(0, -0.005, 0)), HEAD_END],
    (t) => (t < 0.35 ? 0.175 - t * 0.15 : 0.12 + (t - 0.35) * 0.02),
    0.13,
    face,
    1,
    0.2,
  );
  // The pivot: two short hewn posts and an iron pin through the lever.
  for (const side of [-1, 1])
    works.beam.bar(
      [V(PIVOT.x, -0.12, LINE + side * 0.105), V(PIVOT.x, 0.62, LINE + side * 0.105)],
      0.11,
      0.06,
      V(0, 0, 1),
      1,
      rnd(),
    );
  works.iron.rod(
    [V(PIVOT.x, PIVOT.y, LINE - 0.16), V(PIVOT.x, PIVOT.y, LINE + 0.16)],
    0.016,
    0.2,
    8,
  );
  // The pestle, mortised through the lever's head, its foot shod with iron.
  const pestleFoot = 0.07;
  works.pestle.lathe(
    [
      [0, pestleFoot, 0.25],
      [0.04, pestleFoot + 0.004, 0.26],
      [0.054, pestleFoot + 0.03, 0.28],
      [0.056, 0.4, 0.6],
      [0.054, 0.64, 0.86],
      [0.044, 0.7, 0.92],
      [0.024, 0.722, 0.95],
      [0, 0.728, 0.96],
    ],
    V(MORTAR.x, 0, MORTAR.z),
    { segments: 22, repeats: 1, swell: (t, y) => 0.0015 * Math.sin(t * 40 + y * 30) },
  );
  works.iron.lathe(
    [
      [0, pestleFoot + 0.02],
      [0.0585, pestleFoot + 0.02],
      [0.059, pestleFoot + 0.07],
      [0.056, pestleFoot + 0.075],
    ],
    V(MORTAR.x, 0, MORTAR.z),
    { segments: 24, metres: 0.1 },
  );
  // The mortar: a hollowed log sunk in the earth, its mouth worn smooth, an iron hoop below it.
  works.mortar.lathe(
    [
      [0.2, -0.26, 0],
      [0.236, -0.05, 0.12],
      [0.242, 0.12, 0.24],
      [0.238, 0.19, 0.3],
      [0.226, 0.206, 0.32],
      [0.192, 0.212, 0.34],
      [0.178, 0.19, 0.37],
      [0.17, 0.13, 0.45],
      [0.14, 0.07, 0.55],
      [0.08, 0.036, 0.62],
      [0, 0.03, 0.65],
    ],
    V(MORTAR.x, 0, MORTAR.z),
    {
      segments: 40,
      repeats: 1,
      swell: (t, y) => (y < 0.2 ? 0.004 * Math.sin(t * 6.3 * 3 + 1) + 0.002 * Math.sin(t * 55) : 0),
    },
  );
  works.iron.lathe(
    [
      [0.241, 0.1],
      [0.247, 0.102],
      [0.248, 0.142],
      [0.241, 0.145],
    ],
    V(MORTAR.x, 0, MORTAR.z),
    { segments: 48, metres: 0.25 },
  );

  // The hand rail the one pounding holds: a bamboo bar across the lever on two bamboo posts.
  const railX = -10.92;
  for (const z of [-4.93, -6.07]) {
    works.bamboo.rod([V(railX, -0.12, z), V(railX, 1.12, z)], 0.028, 0.42, 10);
    lash(works.rattan, V(railX, 1.03, z), Vector3.Up(), 0.042, 0.042, 0.03, 3);
  }
  works.bamboo.rod(
    [V(railX, 1.03, -4.84), V(railX, 1.035, -5.5), V(railX, 1.03, -6.16)],
    0.025,
    0.42,
    10,
  );

  /* ------------------------------------------------------------------- what is left about */

  // A sack of paddy by the front post, its neck tied with rope.
  {
    const at = V(-9.0, 0.255, -4.88);
    const lean = V(0.12, 1, 0.1);
    works.sack.ball(
      at,
      V(0.2, 0.27, 0.17),
      lean,
      18,
      26,
      (round, fall) => {
        const neck = 0.5 + 0.5 * Math.min(1, fall / 0.22);
        const slump = 1 + 0.08 * Math.sin(fall * Math.PI) * Math.sin(round * Math.PI * 2 * 3 + 1);
        const sit = fall > 0.8 ? 1 - (fall - 0.8) * 0.6 : 1;
        return neck * slump * sit;
      },
      [0, 0, 3, 2],
    );
    const top = lean.normalizeToNew();
    const tie = at.add(top.scale(0.27 * 0.78));
    lash(works.rattan, tie, top, 0.058, 0.05, 0.012, 2);
  }

  // Husks and chaff about the mortar.
  works.husk.sheet(
    8,
    8,
    (u, v) => V(MORTAR.x + (u - 0.5) * 1.5, 0.036, MORTAR.z + (v - 0.5) * 1.5),
    (u, v) => [u, v],
  );

  /* ------------------------------------------------------------------------ the materials */

  const post = own("M_rp_post", surface("vd_post", "#d2c8ba"));
  const beam = own("M_rp_beam", surface("vd_beam", "#c2ae9a"));
  const lever = own("M_rp_lever", surface("vd_beam", "#b39886", 0.82));
  const pestle = own("M_rp_pestle", surface("vd_post", "#a68e7a", 0.9));
  const mortar = own("M_rp_mortar", surface("vd_post", "#9c8a78"));
  const bamboo = own("M_rp_bamboo", { ...surface("vd_bamboo", "#b4a88e"), thin: true });
  const thatch = cut(own("M_rp_thatch", { ...surface("vd_thatch", "#c8b9a2"), thin: true }));
  const rattan = own("M_rp_rattan", { ...surface("vd_rope", "#6e5a42"), relief: 0.7 });
  const iron = own("M_rp_iron", { ...surface("vd_hardware", "#bcb2a8"), metallic: 0.35 });
  const sack = own("M_rp_sack", surface("vd_hessian", "#d6c8b2"));
  const husk = cut(own("M_rp_husk", surface("vd_husk", "#ffffff")));

  // The basket and the winnowing tray wore pictures laid for other models: woven bamboo.
  const weave = own("M_rp_basket", surface("vd_weave", "#d8c8b0", 0.95));
  for (const basket of named(/^yard_pounder_(basket|tray)(\.\d+)?$/)) {
    boxUvs(basket, 0.3, 1.2);
    basket.material = weave;
  }
  // The yard's paddy (here, and on the two drying mats) was a smear: loose grains instead.
  const paddy = parts.stuff("M_vf_paddy_grain");
  if (paddy) {
    parts.surfacer.dress(paddy, { ...surface("vd_paddy", "#e8dcc8", 0.95), relief: 1 });
    for (const grain of named(/^(yard_pounder_grain|yard_drying_\d+_vf_paddy_grain)(\.\d+)?$/))
      boxUvs(grain, 0.16, 1.4);
  }
  add(works.post, "yard_pounder_shed_posts", post);
  add(works.beam, "yard_pounder_shed_beams", beam);
  add(works.lever, "yard_pounder_lever", lever);
  add(works.pestle, "yard_pounder_pestle", pestle);
  add(works.mortar, "yard_pounder_mortar", mortar);
  add(works.bamboo, "yard_pounder_shed_bamboo", bamboo);
  add(works.thatch, "yard_pounder_shed_thatch", thatch);
  add(works.rattan, "yard_pounder_shed_lashings", rattan);
  add(works.iron, "yard_pounder_iron_work", iron);
  add(works.sack, "yard_pounder_sack", sack);
  add(works.husk, "yard_pounder_husks", husk);
}

/**
 * Rattan bound round a joint: `turns` turns about `axis` through `at`, `wide` along it, `a` and
 * `b` across it (the two ways at right angles to it).
 */
function lash(
  work: TurnedWork,
  at: Vector3,
  axis: Vector3,
  a: number,
  b: number,
  wide: number,
  turns: number,
): void {
  const way = axis.normalizeToNew();
  const p = Vector3.Cross(way, Math.abs(way.y) < 0.9 ? Vector3.Up() : Vector3.Right()).normalize();
  const q = Vector3.Cross(way, p);
  const steps = turns * 9;
  const points: Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * turns * Math.PI * 2;
    points.push(
      at
        .add(way.scale((t - 0.5) * wide))
        .addInPlace(p.scale(Math.cos(angle) * a))
        .addInPlace(q.scale(Math.sin(angle) * b)),
    );
  }
  work.rod(points, 0.0045, 0.05, 6);
}

/** Moves the points of `mesh` that lie (world) between `low` and `high` by `by`. */
function shift(mesh: Mesh, low: Vector3, high: Vector3, by: Vector3): void {
  if (mesh.geometry && mesh.geometry.meshes.length > 1) mesh.makeGeometryUnique();
  const points = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!points) return;
  const world = mesh.computeWorldMatrix(true);
  const local = Vector3.TransformNormal(by, world.clone().invert());
  let moved = false;
  for (let i = 0; i < points.length; i += 3) {
    const p = Vector3.TransformCoordinates(Vector3.FromArray(points, i), world);
    if (p.x < low.x || p.y < low.y || p.z < low.z || p.x > high.x || p.y > high.y || p.z > high.z)
      continue;
    points[i] += local.x;
    points[i + 1] += local.y;
    points[i + 2] += local.z;
    moved = true;
  }
  if (!moved) return;
  mesh.setVerticesData(VertexBuffer.PositionKind, points, false);
  mesh.refreshBoundingInfo();
}
