import type { Material } from "@babylonjs/core/Materials/material";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";
import { tube } from "../act1/TreeOmens";
import { trailAt, trailNear } from "../data/oldForestPath";
import { SHRINE_LINES, hangAt, written, type StringLine } from "../data/shrineStrings";

/** A trunk by the clearing, where a cord can go round it. */
export interface ForestPost {
  readonly x: number;
  readonly z: number;
  /** The ground at its foot. */
  readonly y: number;
  /** How far from (x, z) a cord tied round it at height `y` lies, toward `angle` (from +x). */
  radius(angle: number, y: number): number;
}

/** One length of the thread that is led along the trail. */
export interface ThreadGap {
  readonly from: Vector3;
  readonly to: Vector3;
  readonly sag: number;
}

/** What the forest gives the shrine to be tied to. */
export interface ShrineWoods {
  readonly posts: readonly ForestPost[];
  readonly led: readonly ThreadGap[];
  /** The thread itself, which is the shrine's own cord. */
  readonly thread: Mesh | null;
}

/** Something that hangs by its top, as many times over as wanted. */
export interface Hanger {
  readonly mesh: Mesh;
  /** The mesh's own offset and scale, which packing left it with. */
  readonly own: Matrix;
}

export interface ShrineStrings {
  readonly meshes: readonly Mesh[];
  /** Moves what hangs; `still` 1 and nothing stirs at all. */
  sway(dt: number, still: number): void;
  /** Everything is flung away from the doors, and takes its time to settle. */
  gust(): void;
}

type Geometry = Parameters<typeof tube>[0];
export const empty = (): Geometry => ({
  positions: [],
  normals: [],
  uvs: [],
  wind: [],
  indices: [],
});

/** The single threads up from the straw people (m, radius). */
const THREAD = 0.0018;

/** An arm that a thread is tied round. */
export interface Limb {
  /** On its sleeve and `off` from it, `turn` radians round and `along` metres down the arm. */
  round(turn: number, along: number, off: number): Vector3;
}

/** Cord of this radius along `path`; its picture's twist keeps its own proportions. */
export function lay(out: Geometry, path: readonly Vector3[], radius: number, sides = 6): void {
  tube(
    out,
    path,
    () => radius,
    sides,
    () => 0,
    0,
    1 / Math.max(0.05, radius * Math.PI * 2),
    1 / (4 * Math.PI * radius),
  );
}

/** A cord let go between two places: how it lies at `t`. */
export function slack(from: Vector3, to: Vector3, sag: number, t: number): Vector3 {
  return Vector3.Lerp(from, to, t).addInPlaceFromFloats(0, -4 * sag * t * (1 - t), 0);
}

/** Two cords turned about each other. */
export function twisted(
  out: Geometry,
  from: Vector3,
  to: Vector3,
  sag: number,
  radius = 0.0032,
): void {
  const along = to.subtract(from);
  const length = along.length();
  const side = Vector3.Cross(along, Vector3.UpReadOnly).normalize();
  const steps = Math.max(8, Math.round(length * 22));
  for (const strand of [0, 1]) {
    const path = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      const turn = strand * Math.PI + t * length * 26;
      const apart = radius * (0.95 + 0.5 * Math.max(0, Math.sin(t * 17 + length * 5)));
      return slack(from, to, sag, t)
        .addInPlace(side.scale(Math.cos(turn) * apart))
        .addInPlaceFromFloats(0, Math.sin(turn) * apart, 0);
    });
    lay(out, path, radius, 7);
  }
}

/** The far end of a cord come undone: its strands let go of one another, and each of its yarns. */
function frayed(out: Geometry, end: Vector3, way: Vector3, radius: number, random: () => number) {
  const side = Vector3.Cross(
    way,
    Math.abs(way.y) < 0.9 ? Vector3.UpReadOnly : Vector3.RightReadOnly,
  );
  side.normalize();
  const other = Vector3.Cross(way, side);
  for (let n = 0; n < 9; n++) {
    const a = (n / 9) * Math.PI * 2 + random();
    const spread = 0.25 + random() * 0.55;
    const long = 0.022 + random() * 0.026;
    const out_ = side.scale(Math.cos(a)).add(other.scale(Math.sin(a)));
    const path = Array.from({ length: 6 }, (_, i) => {
      const t = i / 5;
      return end
        .add(way.scale(long * t))
        .addInPlace(out_.scale(radius * 0.5 + long * spread * t * t))
        .addInPlaceFromFloats(0, -0.3 * long * t * t, 0);
    });
    tube(
      out,
      path,
      (i) => radius * (n % 3 ? 0.16 : 0.3) * (1 - 0.12 * i),
      3,
      () => 0,
      0,
      1 / Math.max(0.05, radius),
      1 / (4 * Math.PI * radius),
    );
  }
}

/**
 * A cord made fast at `at`, on something that lies behind it (`away` points off that): turned
 * over itself and pulled down hard, with both its ends left hanging.
 */
export function knotted(
  out: Geometry,
  at: Vector3,
  away: Vector3,
  radius: number,
  random: () => number,
): void {
  const side = Vector3.Cross(Vector3.UpReadOnly, away).normalize();
  const spot = (x: number, y: number, z: number) =>
    at
      .add(side.scale(x * radius))
      .addInPlace(away.scale(z * radius))
      .addInPlaceFromFloats(0, y * radius, 0);
  const lean = (random() - 0.5) * 0.6;
  // Two loops of a trefoil, pulled flat against each other.
  lay(
    out,
    Array.from({ length: 49 }, (_, i) => {
      const a = (i / 48) * Math.PI * 2;
      const r = 1.55 + 0.75 * Math.cos(a * 3);
      const turn = a * 2 + lean;
      return spot(r * Math.cos(turn) * 1.15, r * Math.sin(turn), 0.9 + 0.95 * Math.sin(a * 3));
    }),
    radius,
    7,
  );
  for (const hand of [-1, 1]) {
    const long = 0.07 + random() * 0.13;
    const swing = random() * 6;
    const steps = 14;
    const tail = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      const over = Math.min(1, t * 4);
      return spot(hand * (1.2 + 2.2 * over + 0.6 * Math.sin(t * 4 + swing)), -0.6, 1.5 + 0.8 * over)
        .addInPlaceFromFloats(0, -long * t * (0.55 + 0.45 * t), 0)
        .addInPlace(side.scale(hand * 0.004 * Math.sin(t * 7 + swing)));
    });
    lay(out, tail, radius * 0.92, 7);
    frayed(out, tail[steps], tail[steps].subtract(tail[steps - 1]).normalize(), radius, random);
  }
}

/** Colours for a cord that has hung out for years: gone pale in lengths, and dark in others. */
export function aged(positions: readonly number[]): number[] {
  const colours: number[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]];
    const broad = Math.sin(x * 2.3 + z * 1.7) * Math.sin(z * 2.9 - x * 0.8 + 1.3);
    const fine = Math.sin(x * 19 + y * 31) * Math.sin(z * 23 - y * 17 + 2);
    const pale = Math.max(0, broad * 0.7 + fine * 0.3);
    const dark = 1 - 0.42 * Math.max(0, -broad * 0.75 - fine * 0.35);
    // What the sun takes out of the red is the red: the rest comes up toward it.
    colours.push(dark, dark * (1 + 0.5 * pale), dark * (1 + 0.42 * pale), 1);
  }
  return colours;
}

function solid(
  name: string,
  scene: Scene,
  geometry: Geometry,
  material: Material,
  parent: TransformNode | null,
): Mesh {
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = geometry.positions;
  data.normals = geometry.normals;
  data.uvs = geometry.uvs;
  data.colors = aged(geometry.positions);
  data.indices = geometry.indices;
  data.applyToMesh(mesh);
  mesh.material = material;
  mesh.parent = parent;
  return mesh;
}

/** One twisted cord on its own, from one place to another. */
export function cordBetween(
  name: string,
  scene: Scene,
  run: { from: Vector3; to: Vector3; sag: number; radius: number },
  material: Material,
  parent: TransformNode,
): Mesh {
  const geometry = empty();
  twisted(geometry, run.from, run.to, run.sag, run.radius);
  return solid(name, scene, geometry, material, parent);
}

/** Where the strips round the shrine are read from: before its doors, in its own frame. */
const READER = { x: 0, z: 3.2 } as const;

interface Hung {
  readonly kind: number;
  readonly index: number;
  readonly at: Vector3;
  readonly yaw: number;
  readonly size: number;
  readonly phase: number;
  /** Which way a push on it from the doors swings it, and how long that takes to reach it (s). */
  readonly away: number;
  readonly late: number;
}

/** In the model's axes x, and with it every yaw, runs the other way. */
const inModel = (at: Vector3) => new Vector3(-at.x, at.y, at.z);

/**
 * The red cords that run from the old shrine's roots out over the clearing to the trees, hung
 * with written strips and small straw people, and the threads that go up to them from the
 * wrists and necks of the big ones. Everything here is in the shrine's own frame (+z the way it
 * faces); `holder` is under it, in the model's axes.
 */
export function stringShrine(
  scene: Scene,
  shrine: {
    root: TransformNode;
    holder: TransformNode;
    /** By name, where on the house a cord is made fast. */
    tie(name: string): Vector3;
    posts: readonly ForestPost[];
    /** Where threads go up from each of the straw people. */
    limbs: readonly Limb[];
    strips: readonly Hanger[];
    dolls: readonly Hanger[];
    cord: Material;
  },
): ShrineStrings {
  const random = seededRandom(86122);
  const { root, holder, strips, dolls, cord } = shrine;
  const world = root.getWorldMatrix();
  const inverse = world.clone().invert();
  const posts = shrine.posts.map((post) => {
    const foot = Vector3.TransformCoordinates(new Vector3(post.x, post.y, post.z), inverse);
    return { post, foot, used: 0 };
  });
  const geometry = empty();
  const lines: { line: StringLine; from: Vector3; to: Vector3 }[] = [];
  for (const line of SHRINE_LINES) {
    const from = shrine.tie(line.tie);
    const toward = line.toward * Math.sign(from.x || 1);
    const [best] = posts
      .map((one) => {
        const angle = Math.atan2(one.foot.x - from.x, one.foot.z - from.z) - toward;
        const off = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
        const far = Math.hypot(one.foot.x - from.x, one.foot.z - from.z);
        return { one, off, far, cost: off + one.used * 0.22 + Math.max(0, far - 6) * 0.08 };
      })
      .filter(({ off, far }) => off < 0.6 && far > 2.2 && far < 10)
      .sort((a, b) => a.cost - b.cost);
    if (!best) continue;
    const { post } = best.one;
    best.one.used += 1;
    // Two turns round the trunk, and away to the house from the side that faces it.
    const middle = new Vector3(post.x, post.y + line.high + (random() - 0.5) * 0.12, post.z);
    const house = Vector3.TransformCoordinates(from, world);
    const facing = Math.atan2(house.z - post.z, house.x - post.x);
    const round = (angle: number, rise: number) => {
      const r = post.radius(angle, middle.y + rise) + 0.0034;
      return Vector3.TransformCoordinates(
        middle.add(new Vector3(Math.cos(angle) * r, rise, Math.sin(angle) * r)),
        inverse,
      );
    };
    for (const strand of [0, 1])
      lay(
        geometry,
        Array.from({ length: 61 }, (_, i) =>
          round(facing + (i / 60) * Math.PI * 4, (i / 60 - 0.5) * 0.03 + strand * 0.0075),
        ),
        0.0034,
      );
    const to = round(facing, 0);
    twisted(geometry, from, to, line.sag);
    lines.push({ line, from, to });
  }

  // From one cord across to the next, so that they make a net and not a fan.
  const on = ({ line, from, to }: (typeof lines)[number], t: number) =>
    slack(from, to, line.sag, t);
  for (const side of [-1, 1]) {
    const near = lines
      .filter(({ to }) => Math.sign(to.x) === side)
      .sort((a, b) => Math.abs(Math.atan2(a.to.x, a.to.z)) - Math.abs(Math.atan2(b.to.x, b.to.z)));
    near.slice(1).forEach((next, i) => {
      for (const [a, b] of [
        [0.34, 0.5],
        [0.66, 0.46],
      ]) {
        const [from, to] = [on(near[i], a), on(next, b)];
        lay(
          geometry,
          Array.from({ length: 19 }, (_, k) => slack(from, to, 0.05, k / 18)),
          0.0017,
          5,
        );
      }
    });
  }
  // And up to them from the straw people, as from something that is worked by strings.
  const tying = seededRandom(86124);
  for (const limb of shrine.limbs) {
    const middle = limb
      .round(0, 0, 0)
      .add(limb.round(Math.PI, 0, 0))
      .scaleInPlace(0.5);
    const up = lines
      .flatMap((one) => [0.3, 0.45, 0.6, 0.75, 0.9].map((t) => on(one, t)))
      .filter((p) => p.y > middle.y + 0.25)
      .sort((a, b) => Vector3.Distance(a, middle) - Vector3.Distance(b, middle))[0];
    if (!up) continue;
    // It leaves the sleeve on the side that is nearest to where it goes.
    const sides = Array.from({ length: 16 }, (_, k) => (k / 16) * Math.PI * 2);
    const first = sides.sort(
      (a, b) =>
        Vector3.Distance(limb.round(a, 0, 0), up) - Vector3.Distance(limb.round(b, 0, 0), up),
    )[0];
    const loose = tying() * 6;
    lay(
      geometry,
      Array.from({ length: 97 }, (_, k) => {
        const t = k / 96;
        const along = (t - 0.5) * 0.017 + Math.sin(t * 23 + loose) * 0.0016;
        return limb.round(first + t * Math.PI * 8, along, THREAD);
      }),
      THREAD,
      6,
    );
    const from = limb.round(first, 0, THREAD * 2);
    knotted(geometry, from, from.subtract(middle).normalize(), THREAD, tying);
    lay(
      geometry,
      Array.from({ length: 23 }, (_, k) => slack(from, up, 0.015, k / 22)),
      THREAD,
      6,
    );
  }
  const cords = solid("old_shrine_strung_cords", scene, geometry, cord, root);

  // ------------------------------------------------------------- what hangs on them
  const hung: Hung[] = [];
  const counts = new Array<number>(strips.length + dolls.length).fill(0);
  let next = 0;
  for (const one of lines)
    for (const { t, doll } of hangAt(one.line)) {
      const at = on(one, t + (random() - 0.5) * 0.02);
      const way = one.to.subtract(one.from);
      const along = Math.atan2(-way.z, way.x) + (random() - 0.5) * 0.5;
      const about = random() < 0.5 ? Math.PI : 0;
      const yaw = doll ? along + about : written(along, at, READER);
      const kind = doll
        ? strips.length + Math.floor(random() * dolls.length)
        : next++ % strips.length;
      // Which way its foot goes when it is pitched forward, against the way out from the doors.
      const out = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const away = at.x * out.x + at.z * out.z >= 0 ? -1 : 1;
      hung.push({
        kind,
        index: counts[kind]++,
        at: inModel(at),
        yaw: -yaw,
        size: doll ? 1.15 + random() * 0.35 : 0.94 + random() * 0.2,
        phase: random() * Math.PI * 2,
        away,
        late: Math.hypot(at.x, at.z - 0.6) / 11,
      });
    }
  const kinds = [...strips, ...dolls];
  const worn: Mesh[] = [];
  kinds.forEach(({ mesh }, kind) => {
    mesh.parent = holder;
    mesh.position.setAll(0);
    mesh.rotationQuaternion = Quaternion.Identity();
    mesh.scaling.setAll(1);
    if (!counts[kind]) {
      mesh.setEnabled(false);
      return;
    }
    mesh.thinInstanceSetBuffer("matrix", new Float32Array(counts[kind] * 16), 16, false);
    worn.push(mesh);
  });

  let time = 0;
  let stir = 1;
  let blown = Infinity;
  const [scale, turn, spot, matrix] = [
    new Vector3(),
    new Quaternion(),
    new Vector3(),
    new Matrix(),
  ];
  const draw = (): void => {
    for (const one of hung) {
      const p = one.phase;
      let pitch =
        stir * (0.05 * Math.sin(time * 1.13 + p) + 0.028 * Math.sin(time * 2.07 + p * 1.7));
      let roll = stir * 0.03 * Math.sin(time * 0.83 + p * 2.3);
      let yaw = one.yaw + stir * 0.16 * Math.sin(time * 0.47 + p * 1.3);
      const since = blown - one.late;
      if (since > 0 && since < 9) {
        // Out with the first of it, then swinging to a rest.
        const left = Math.exp(-since * 0.62) * Math.min(1, since * 7);
        pitch += one.away * left * 1.25 * Math.cos(since * (4.1 + 0.5 * Math.sin(p)) - 0.35);
        roll += left * 0.35 * Math.sin(since * 3.3 + p);
        yaw += left * 0.9 * Math.sin(since * 2.1 + p);
      }
      scale.setAll(one.size);
      Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, turn);
      spot.copyFrom(one.at);
      Matrix.ComposeToRef(scale, turn, spot, matrix);
      const { mesh, own } = kinds[one.kind];
      own.multiplyToRef(matrix, matrix);
      mesh.thinInstanceSetMatrixAt(one.index, matrix, one.index === counts[one.kind] - 1);
    }
  };
  draw();
  for (const mesh of worn) mesh.thinInstanceRefreshBoundingInfo(false);

  return {
    meshes: [cords, ...worn],
    sway(dt, still) {
      time += dt;
      blown += dt;
      stir += (1 - still - stir) * (1 - Math.exp(-dt * 5));
      draw();
    },
    gust() {
      blown = 0;
    },
  };
}

/**
 * Strips on the thread that is led along the trail: a few to each length of it, more as it goes
 * on. Nothing stirs them; each length's are one mesh, gone with the mist like the rest.
 */
export function hangTrail(
  scene: Scene,
  led: readonly ThreadGap[],
  strips: readonly Hanger[],
  holder: TransformNode,
): Mesh[] {
  const random = seededRandom(86123);
  return led.map(({ from, to, sag }, n) => {
    const many = Math.round(1 + (3 * n) / Math.max(1, led.length - 1));
    const way = to.subtract(from);
    const copies = Array.from({ length: many }, (_, i) => {
      const { mesh, own } = strips[Math.floor(random() * strips.length)];
      const at = slack(from, to, sag, (i + 0.35 + random() * 0.3) / many);
      const yaw = written(
        Math.atan2(-way.z, way.x) + (random() - 0.5) * 0.4,
        at,
        trailAt(trailNear(at.x, at.z).along),
      );
      const size = 0.8 + random() * 0.15;
      const data = VertexData.ExtractFromMesh(mesh, true, true);
      data.transform(
        own.multiply(
          Matrix.Compose(
            new Vector3(size, size, size),
            Quaternion.RotationYawPitchRoll(-yaw, (random() - 0.5) * 0.12, 0),
            inModel(at),
          ),
        ),
      );
      return data;
    });
    const mesh = new Mesh(`old_shrine_trail_strips_${n}`, scene);
    copies[0].merge(copies.slice(1), true).applyToMesh(mesh);
    // Which way round its faces are is the loader's doing: without it they are lit from behind.
    mesh.sideOrientation = strips[0].mesh.sideOrientation;
    mesh.material = strips[0].mesh.material;
    mesh.parent = holder;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    mesh.freezeWorldMatrix();
    return mesh;
  });
}
