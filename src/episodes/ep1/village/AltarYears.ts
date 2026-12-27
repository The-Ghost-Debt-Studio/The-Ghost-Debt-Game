import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { JossBundle, jossMaterial } from "@/shared/JossSticks";
import { TurnedWork, type Turn } from "@/shared/TurnedWork";

/**
 * What years of smoke and nobody to clean have done to the family altar (HallAltar.ts): wax
 * that ran over the shelf's edge and set there, a pot choked with burnt sticks, lotuses that
 * died in their vases, fruit that sank, and the smoke on the wall with two hands in it.
 */

const clamp = (n: number): number => Math.max(0, Math.min(1, n));
const ease = (from: number, to: number, n: number): number => {
  const t = clamp((n - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/* -------------------------------------------------------------------------------- the wax */

/** The front edge of the upper shelf (world z). */
export const SHELF_EDGE = -17.11;

/**
 * The wax one candle has shed in its time: a pool round its stick, a tongue or two that reached
 * the edge of the shelf and went over, and drips hanging from there and from the stick's pan.
 */
export function shedWax(stick: Vector3, random: () => number): TurnedWork {
  const work = new TurnedWork(true);
  const blobs: [x: number, z: number, wide: number][] = [];
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + random() * 0.5;
    const r = 0.036 + random() * 0.024;
    blobs.push([Math.cos(a) * r, Math.sin(a) * r, 0.02 + random() * 0.011]);
  }
  const reach = SHELF_EDGE - stick.z;
  const tongues = [-0.032 - random() * 0.02, 0.026 + random() * 0.022];
  for (const x of tongues)
    for (let t = 0; t <= 1.001; t += 0.125)
      blobs.push([
        x * (0.55 + 0.45 * t) + Math.sin(t * 7 + x * 90) * 0.004,
        0.03 + (reach - 0.02) * t,
        0.016 + random() * 0.004,
      ]);
  // Where there is no wax the sheet lies inside the board, behind its rounded edge.
  const SUNK = 0.004;
  const depth = (x: number, z: number): number => {
    let sum = 0;
    for (const [bx, bz, wide] of blobs)
      sum += Math.exp(-((x - bx) ** 2 + (z - bz) ** 2) / wide ** 2);
    const lumps = 1 + 0.3 * Math.sin(x * 190 + z * 60) * Math.sin(z * 170 - x * 40);
    return -SUNK + (0.0046 * lumps + SUNK) * ease(0.36, 0.95, sum);
  };
  // Over the edge the sheet folds down the front of the board.
  const HALF = 0.098;
  const BACK = -0.1;
  const FOLD = 0.0145;
  work.sheet(
    64,
    78,
    (u, v) => {
      const x = (u - 0.5) * 2 * HALF;
      const s = BACK + (reach + FOLD - BACK) * v;
      const over = s - reach;
      const thick = depth(x, Math.min(s, reach + 0.008));
      const turn = ease(-0.004, 0.004, over) * (Math.PI / 2);
      // Thinning out as it runs down, and gone before the board ends.
      const t = over > 0 ? thick - Math.max(0, over - 0.004) ** 1.4 * 5 : thick;
      return stick.add(
        new Vector3(
          x,
          -Math.max(0, over) + Math.cos(turn) * t,
          Math.min(s, reach) + Math.sin(turn) * t,
        ),
      );
    },
    (u, v) => [u * 2.3, v * 2.6],
    () => new Vector3(0, 1, 0.5),
  );
  const drip = (from: Vector3, long: number, thick: number): void => {
    const lean = (random() - 0.5) * 0.004;
    const at = (t: number): Vector3 =>
      from.add(new Vector3(lean * t + Math.sin(t * 9 + lean * 900) * 0.0007, -long * t, 0));
    work.rod(
      [0, 0.25, 0.5, 0.75, 1].map(at),
      (t) => thick * (1 - 0.52 * t ** 0.7) + thick * 0.3 * Math.exp(-(((t - 0.96) / 0.07) ** 2)),
      0.083,
      9,
    );
    work.ball(at(1), new Vector3(0.74, 1.15, 0.74).scale(thick), Vector3.Up(), 7, 9);
  };
  for (const x of tongues)
    for (let k = -1; k <= 1; k++) {
      const long = k === 0 ? 0.045 + random() * 0.05 : 0.016 + random() ** 1.5 * 0.034;
      drip(
        stick.add(new Vector3(x + k * (0.0075 + random() * 0.003), -0.004, reach + 0.0024)),
        long,
        0.0032 + random() * 0.0012,
      );
    }
  // From the candlestick's own pan (its rim 0.036 out and 0.138 up).
  for (let k = 0; k < 6; k++) {
    const a = ((k + random() * 0.7) / 6) * Math.PI * 2;
    drip(
      stick.add(new Vector3(Math.cos(a) * 0.0355, 0.1385, Math.sin(a) * 0.0355)),
      0.009 + random() ** 1.7 * 0.042,
      0.0021 + random() * 0.0009,
    );
  }
  return work;
}

/* ----------------------------------------------------------------------------- the incense */

/**
 * Sticks burnt to their stumps and never pulled: the pot is full of them, and three were stood
 * in his rice.
 */
export function spentIncense(
  scene: Scene,
  pot: Vector3,
  rice: Vector3,
  random: () => number,
): Mesh {
  const bundle = new JossBundle(1998);
  for (let k = 0; k < 46; k++) {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * 0.052;
    const lean = 0.05 + random() * 0.3;
    const way = a + (random() - 0.5) * 2.2;
    const burnt = random() < 0.3;
    bundle.add({
      foot: pot.add(new Vector3(Math.cos(a) * r, 0.0795, Math.sin(a) * r)),
      way: new Vector3(Math.cos(way) * lean, 1, Math.sin(way) * lean).normalize(),
      stem: 0.016 + random() * 0.034,
      coat: burnt ? 0.006 + random() * 0.018 : 0,
      state: "out",
      radius: 0.0017 + random() * 0.0004,
    });
  }
  for (const [x, z, lean, long] of [
    [-0.008, 0.004, -0.09, 0.052],
    [0.001, -0.005, 0.02, 0.071],
    [0.009, 0.005, 0.11, 0.034],
  ])
    bundle.add({
      foot: rice.add(new Vector3(x, 0.05, z)),
      way: new Vector3(lean, 1, lean * 0.4).normalize(),
      stem: 0.052,
      coat: long,
      state: "out",
    });
  return bundle.mesh("hall_altar_spent_incense", scene, jossMaterial(scene));
}

/* ------------------------------------------------------------------------------ the lotuses */

interface Dead {
  /** The stalk from the vase's mouth, outwards for +x. */
  stalk: readonly (readonly [x: number, y: number, z: number])[];
  /** A seed pod with a few petals left, or a bud that never opened. */
  pod: boolean;
  size: number;
}
const DEAD: readonly Dead[] = [
  {
    pod: true,
    size: 1.06,
    stalk: [
      [0, -0.045, 0],
      [0.003, 0.06, -0.004],
      [-0.006, 0.135, 0],
      [-0.026, 0.182, 0.008],
      [-0.05, 0.181, 0.018],
    ],
  },
  {
    pod: false,
    size: 1,
    stalk: [
      [0, -0.045, 0],
      [0.012, 0.055, 0.002],
      [0.036, 0.112, 0.008],
      [0.062, 0.119, 0.014],
      [0.073, 0.092, 0.018],
    ],
  },
  {
    pod: true,
    size: 0.9,
    stalk: [
      [0, -0.045, 0],
      [-0.004, 0.035, 0.01],
      [-0.01, 0.07, 0.03],
      [-0.014, 0.062, 0.052],
      [-0.016, 0.03, 0.06],
    ],
  },
];

/** A petal dried to paper: cupped, its edges rolled, hanging by its foot. */
function petal(
  work: TurnedWork,
  root: Vector3,
  stand: Quaternion,
  round: number,
  long: number,
  lean: number,
  sag: number,
  random: () => number,
): void {
  const wide = long * (0.2 + random() * 0.09);
  const cup = 1.3 + random() * 1.3;
  const own = random() * 9;
  const twist = (random() - 0.5) * 0.9;
  const place = (u: number, v: number): Vector3 => {
    const half = wide * Math.sin(Math.PI * (0.1 + 0.9 * clamp(v)) ** 0.85) ** 0.8 + wide * 0.04;
    const turn = (u - 0.5) * 2 * cup;
    const across = (Math.sin(turn) / cup) * half;
    const inward = ((1 - Math.cos(turn)) / cup) * half;
    const crumple = 0.0009 * Math.sin(v * 17 + u * 5 + own) + 0.0007 * Math.sin(u * 13 + own * 2);
    const out =
      0.0045 + long * (Math.sin(lean) * v + 0.1 * Math.sin(Math.PI * v)) - inward + crumple;
    const a = round + twist * v * v;
    const p = new Vector3(
      Math.cos(a) * out - Math.sin(a) * across,
      long * Math.cos(lean) * v,
      Math.sin(a) * out + Math.cos(a) * across,
    ).applyRotationQuaternion(stand);
    p.y -= sag * long * v * v;
    return p.addInPlace(root);
  };
  work.sheet(
    6,
    10,
    place,
    (u, v) => [
      0.5 + (u - 0.5) * (0.1 + 0.72 * Math.sin(Math.pow(v, 0.72) * Math.PI)),
      0.04 + v * 0.92,
    ],
    (at) => at.subtract(root).addInPlace(new Vector3(0, 0.001, 0)),
  );
}

/** One vase's three lotuses, dead where they stood. No fallen petals: the shelf is kept clear. */
export function deadLotuses(
  mouth: Vector3,
  side: number,
  random: () => number,
): { petals: TurnedWork; stalks: TurnedWork } {
  const petals = new TurnedWork(true);
  const stalks = new TurnedWork(true);
  for (const { stalk, pod, size } of DEAD) {
    const path = stalk.map(([x, y, z]) => mouth.add(new Vector3(x * side, y, z)));
    // Wrung thin where it gave way.
    stalks.rod(path, (t) => 0.0031 * (1 - t * 0.28) * (1 - 0.3 * ease(0.1, 0, Math.abs(t - 0.7))));
    const head = path[path.length - 1];
    const way = head.subtract(path[path.length - 2]).normalize();
    const stand = Quaternion.FromUnitVectorsToRef(Vector3.Up(), way, new Quaternion());
    const core = new TurnedWork(true);
    if (pod) {
      const profile: Turn[] = [
        [0, -0.002],
        [0.0036, -0.002],
        [0.0062, 0.005],
        [0.0108, 0.0165],
        [0.0152, 0.0255],
        [0.0164, 0.0292],
        [0.0152, 0.0308],
        [0.0118, 0.0298],
        [0, 0.0292],
      ].map(([r, y]) => [r * size, y * size] as const);
      core.lathe(profile, Vector3.Zero(), {
        segments: 36,
        metres: 0.05,
        swell: (t, y) => 0.0007 * Math.sin(t * Math.PI * 22) * clamp(y / 0.02),
      });
      // The seeds, shrunk loose in their holes.
      for (let k = 0; k < 10; k++) {
        const a = k < 7 ? (k / 7) * Math.PI * 2 : (k / 3) * Math.PI * 2 + 0.4;
        const r = (k < 7 ? 0.0104 : 0.0042) * size;
        core.ball(
          new Vector3(Math.cos(a) * r, 0.0296 * size, Math.sin(a) * r),
          new Vector3(0.00195, 0.0016, 0.00195).scale(size),
          Vector3.Up(),
          5,
          8,
          undefined,
          [0.4, 0.05, 0.1, 0.1],
        );
      }
    } else
      core.ball(
        new Vector3(0, 0.003 * size, 0),
        new Vector3(0.0062, 0.0058, 0.0062).scale(size),
        Vector3.Up(),
        8,
        12,
      );
    core.reshape(
      (p) => p.applyRotationQuaternion(stand).add(head),
      (n) => n.applyRotationQuaternion(stand),
    );
    stalks.append(core);
    const count = pod ? 5 : 9;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + random() * 0.6;
      const long = (pod ? 0.046 + random() * 0.014 : 0.05 + random() * 0.012) * size;
      const lean = pod ? 0.34 + random() * 0.4 : 0.04 + (k % 2) * 0.09 + random() * 0.05;
      petal(petals, head, stand, a, long, lean, pod ? 0.3 + random() * 0.35 : 0.04, random);
    }
  }
  return { petals, stalks };
}

/* -------------------------------------------------------------------------------- the fruit */

/** How far (of 1) an orange left for weeks has sunk, by turn and latitude. */
export function sunken(seed: number): (round: number, down: number) => number {
  const a = Math.PI * 2;
  return (round, down) => {
    const belly = Math.sin(down * Math.PI);
    const folds =
      Math.sin(round * a * 3 + seed) * Math.sin(down * 9 + seed * 2) +
      0.6 * Math.sin(round * a * 5 + down * 7 + seed * 3);
    const pit = Math.exp(
      -(
        (Math.abs(((round - 0.3 - (seed % 1) * 0.3 + 1.5) % 1) - 0.5) / 0.13) ** 2 +
        ((down - 0.45) / 0.2) ** 2
      ),
    );
    return (
      0.965 +
      0.026 * folds * belly -
      0.13 * pit * belly -
      0.1 * Math.exp(-((down / 0.07) ** 2)) -
      0.06 * Math.exp(-(((1 - down) / 0.06) ** 2))
    );
  };
}

/* --------------------------------------------------------------------------------- the wall */

/** The picture of the smoke (tools/build-altar-textures.mjs, oa_soot): its size on the wall. */
export const SOOT = { wide: 1.4, high: 1.15, foot: 3.95, z: -17.4655 } as const;

export function sootedWall(): TurnedWork {
  const { wide, high, foot, z } = SOOT;
  return new TurnedWork(true).sheet(
    2,
    2,
    (u, v) => new Vector3((0.5 - u) * wide, foot + v * high, z),
    undefined,
    () => new Vector3(0, 0, 1),
  );
}
