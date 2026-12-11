import type { Scene } from "@babylonjs/core/scene";
import { Constants } from "@babylonjs/core/Engines/constants";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { BoundingInfo } from "@babylonjs/core/Culling/boundingInfo";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { villageBrandTextureUrl } from "@/episodes/ep1/village/VillageBrandLibrary";

/** Seconds the smoke lives off the stick, and how often a new stretch of it is let go. */
const LIFE = 5;
/** Where, up from the ember (m), the straight thread breaks and begins to curl. */
const BREAKS_AT = 0.13;
/** A thread is let go round the stick as a ring this wide (m). */
const RING = 0.0014;
/** Rings closer together than this (m, over two of them) lie on each other: each shows less. */
const PACKED = 0.014;

/** One stick's smoke. */
export interface Plume {
  /** Where it leaves the ember; it may move. */
  readonly at: Vector3;
  /** How thickly it smokes: 0 none, 1 an ordinary stick. */
  strength: number;
  /** Air pushing it aside (m/s). */
  readonly push: Vector3;
  /** How much of its rise it keeps: 1 straight up, 0 hanging in the air. */
  rise: number;
  /** Its colour as the light about it makes it; its own, to be changed as that light does. */
  readonly tint: Color3;
}

interface Slot {
  plume: Plume | null;
  /** Newest point first from `head`, wrapping: x, y, z for every strand. */
  readonly points: Float32Array;
  /** Per point: age (s), thickness it was let go with, its own number. */
  readonly age: Float32Array;
  readonly born: Float32Array;
  readonly mark: Float32Array;
  head: number;
  since: number;
  count: number;
  seed: number;
  shown: number;
}

const smooth = (a: number, b: number, v: number): number => {
  const t = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a);
  return t * t * (3 - 2 * t);
};

/**
 * Incense smoke as it really goes: a smooth thread straight up off the ember, which a hand's
 * breadth higher starts to waver, rolls over into thin folded sheets, and is pulled out until
 * it is gone. Each stick lets go a small ring of smoke many times a second; every ring is
 * carried by the same turning air, and the surface through them is the smoke. It is drawn
 * thickest where a sheet turns edge-on, which is what makes the bright curling lines.
 *
 * One mesh and one draw for all the sticks; only the nearest few are worked out.
 */
export class IncenseSmoke {
  private readonly plumes: Plume[] = [];
  private readonly given = new Map<Plume, Color3>();
  private readonly slots: Slot[] = [];
  private readonly strands: number;
  private readonly steps: number;
  private readonly every: number;
  private readonly threads: number[];
  private readonly mesh: Mesh;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly uvs: Float32Array;
  private readonly perSlot: number;
  private time = 0;
  private sort = 0;

  constructor(
    scene: Scene,
    private readonly options: { low?: boolean; reach?: number; most?: number } = {},
  ) {
    const low = options.low ?? false;
    this.strands = low ? 5 : 8;
    this.steps = low ? 40 : 72;
    this.every = LIFE / (this.steps - 2);
    this.threads = low ? [0, 2] : [0, 3, 5];
    const most = options.most ?? (low ? 4 : 12);
    const row = this.strands + 1 + this.threads.length * 2;
    this.perSlot = row * this.steps;
    const total = this.perSlot * most;
    this.positions = new Float32Array(total * 3);
    this.colors = new Float32Array(total * 4);
    this.uvs = new Float32Array(total * 2);
    const indices: number[] = [];
    for (let s = 0; s < most; s++) {
      this.slots.push({
        plume: null,
        points: new Float32Array(this.steps * this.strands * 3),
        age: new Float32Array(this.steps),
        born: new Float32Array(this.steps),
        mark: new Float32Array(this.steps),
        head: 0,
        since: 0,
        count: 0,
        seed: s * 7.13,
        shown: 0,
      });
      for (let i = 0; i < this.steps - 1; i++) {
        const a = s * this.perSlot + i * row;
        const quad = (k: number): void => {
          indices.push(a + k, a + k + 1, a + k + row, a + k + 1, a + k + row + 1, a + k + row);
        };
        for (let k = 0; k < this.strands; k++) quad(k);
        for (let k = 0; k < this.threads.length; k++) quad(this.strands + 1 + k * 2);
      }
    }
    const mesh = new Mesh("incense_smoke", scene);
    const data = new VertexData();
    data.positions = this.positions;
    data.colors = this.colors;
    data.uvs = this.uvs;
    data.indices = indices;
    data.applyToMesh(mesh, true);
    // It is rebuilt every frame in world space: never culled by a stale box.
    mesh.setBoundingInfo(
      new BoundingInfo(new Vector3(-1e3, -1e3, -1e3), new Vector3(1e3, 1e3, 1e3)),
    );
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.isPickable = false;
    mesh.hasVertexAlpha = true;
    mesh.receiveShadows = false;

    const material = new StandardMaterial("M_incense_smoke", scene);
    const texture = new Texture(
      villageBrandTextureUrl("fu_smoke_bc"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    texture.hasAlpha = true;
    texture.anisotropicFilteringLevel = 4;
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.emissiveColor = Color3.White();
    material.specularColor = Color3.Black();
    material.disableLighting = true;
    material.backFaceCulling = false;
    material.disableDepthWrite = true;
    material.alphaMode = Constants.ALPHA_COMBINE;
    mesh.material = material;
    this.mesh = mesh;
  }

  /** Adds a stick's smoke. */
  add(at: Vector3, tint: Color3, strength = 1): Plume {
    const plume: Plume = {
      at: at.clone(),
      strength,
      push: Vector3.Zero(),
      rise: 1,
      tint: tint.clone(),
    };
    this.plumes.push(plume);
    this.given.set(plume, tint.clone());
    return plume;
  }

  /** The sticks being worked out now, and the colour each was given. */
  get shown(): { plume: Plume; dark: Color3 }[] {
    return this.slots.flatMap(({ plume }) =>
      plume ? [{ plume, dark: this.given.get(plume) ?? plume.tint }] : [],
    );
  }

  /** How many sticks are being worked out now (for the debug report and the tests). */
  get active(): number {
    return this.slots.reduce((n, s) => n + (s.plume ? 1 : 0), 0);
  }

  update(dt: number, eye: Vector3): void {
    const step = Math.min(dt, 0.05);
    this.time += step;
    this.sort -= step;
    if (this.sort <= 0) {
      this.sort = 0.3;
      this.choose(eye);
    }
    let drawn = false;
    for (const [n, slot] of this.slots.entries()) {
      if (!slot.plume) {
        if (slot.shown > 0) {
          slot.shown = 0;
          this.colors.fill(0, n * this.perSlot * 4, (n + 1) * this.perSlot * 4);
          drawn = true;
        }
        continue;
      }
      if (step > 0) this.carry(slot, step, this.time);
      slot.shown = Math.min(1, slot.shown + step * 1.5);
      this.draw(slot, n * this.perSlot, eye);
      drawn = true;
    }
    if (!drawn) return;
    this.mesh.updateVerticesData("position", this.positions, false, false);
    this.mesh.updateVerticesData("color", this.colors, false, false);
    this.mesh.updateVerticesData("uv", this.uvs, false, false);
  }

  dispose(): void {
    this.mesh.dispose(false, true);
  }

  /** Gives the nearest sticks the places there are; one already shown keeps its place a while. */
  private choose(eye: Vector3): void {
    const reach = this.options.reach ?? (this.options.low ? 9 : 14);
    const shown = new Set(this.slots.map((s) => s.plume));
    const near = this.plumes
      .map((plume) => ({
        plume,
        d: Vector3.Distance(eye, plume.at) - (shown.has(plume) ? 0.8 : 0),
      }))
      .filter(({ plume, d }) => d < reach && (plume.strength > 0 || shown.has(plume)))
      .sort((a, b) => a.d - b.d)
      .slice(0, this.slots.length);
    const wanted = new Set(near.map((n) => n.plume));
    for (const slot of this.slots)
      if (slot.plume && (!wanted.has(slot.plume) || this.empty(slot))) slot.plume = null;
    for (const { plume } of near) {
      if (this.slots.some((s) => s.plume === plume) || plume.strength <= 0) continue;
      const free = this.slots.find((s) => !s.plume && s.shown === 0);
      if (free) this.begin(free, plume);
    }
  }

  private empty(slot: Slot): boolean {
    if ((slot.plume?.strength ?? 0) > 0) return false;
    return !slot.born.some((b) => b > 0);
  }

  /** The stick has been burning for a while: its smoke is already up in the air. */
  private begin(slot: Slot, plume: Plume): void {
    slot.plume = plume;
    slot.head = 0;
    slot.since = 0;
    slot.count = 0;
    slot.shown = 0.001;
    slot.seed = plume.at.x * 13.7 + plume.at.z * 7.9 + plume.at.y * 3.1;
    slot.born.fill(0);
    slot.age.fill(LIFE);
    for (let i = 0; i < this.steps; i++) this.place(slot, i);
    const dt = this.every;
    for (let i = this.steps; i > 0; i--) this.carry(slot, dt, this.time - i * dt);
  }

  /** Sets a point's ring round the ember. */
  private place(slot: Slot, i: number): void {
    const { at } = slot.plume!;
    const n = this.strands;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + slot.seed;
      const p = (i * n + k) * 3;
      slot.points[p] = at.x + Math.cos(a) * RING;
      slot.points[p + 1] = at.y;
      slot.points[p + 2] = at.z + Math.sin(a) * RING;
    }
  }

  /** Lets the smoke go and carries what is in the air on by `dt`. */
  private carry(slot: Slot, dt: number, t: number): void {
    const plume = slot.plume!;
    const { points, age, seed } = slot;
    const n = this.strands;
    const { x: px, y: py, z: pz } = plume.push;
    const base = plume.at.y;
    // The whole room's air, never quite still.
    const dx = 0.012 * Math.sin(t * 0.31 + seed) + 0.008 * Math.sin(t * 0.83 + seed * 2);
    const dz = 0.012 * Math.cos(t * 0.27 + seed * 1.3) + 0.008 * Math.sin(t * 0.71 + seed * 3);
    // Where the thread breaks wanders up and down.
    const breaks =
      BREAKS_AT * (1 + 0.45 * Math.sin(t * 0.53 + seed * 1.7)) * (0.4 + 0.6 * plume.rise);
    // The newest ring stays on the ember until the next leaves it, so the thread never parts.
    if (age[slot.head] < LIFE) this.place(slot, slot.head);
    for (let i = 0; i < this.steps; i++) {
      if (age[i] >= LIFE || i === slot.head) continue;
      age[i] += dt;
      for (let k = 0; k < n; k++) {
        const p = (i * n + k) * 3;
        const x = points[p];
        const y = points[p + 1];
        const z = points[p + 2];
        const h = Math.max(0, y - base);
        const loose = smooth(breaks * 0.45, breaks * 3.4, h);
        const u = (0.13 + 0.15 * smooth(0, 0.1, h) - 0.1 * smooth(0.35, 1.1, h)) * plume.rise;
        // Eddies riding up a little slower than the smoke, each half the size of the last.
        const a = y * 9 - t * 1.6 + seed;
        const b = y * 21 - t * 3.1 + seed * 2.3;
        const c = y * 52 - t * 6.2 + seed * 0.7;
        const w = loose * 0.105;
        const f = loose * 0.05;
        const g = loose * loose * 0.02;
        const aside = smooth(0, 0.25, h + 0.04);
        points[p] +=
          (w * Math.sin(a + z * 11) +
            f * Math.sin(b + z * 31 + x * 9) +
            g * Math.sin(c + z * 88) +
            (dx + px) * aside) *
          dt;
        points[p + 1] +=
          (u +
            f * 0.8 * Math.sin(x * 34 + z * 27 - t * 1.1 + seed) +
            g * 1.2 * Math.sin(x * 90 - z * 71 + b) +
            py) *
          dt;
        points[p + 2] +=
          (w * Math.cos(a * 0.93 + x * 12 + 1.1) +
            f * Math.cos(b * 1.07 + x * 33 - z * 8) +
            g * Math.sin(c * 0.9 + x * 91 + 2) +
            (dz + pz) * aside) *
          dt;
      }
    }
    this.settle(slot, dt);
    slot.since += dt;
    while (slot.since >= this.every) {
      slot.since -= this.every;
      slot.head = (slot.head + this.steps - 1) % this.steps;
      const i = slot.head;
      this.place(slot, i);
      age[i] = 0.0001;
      slot.born[i] = plume.strength;
      slot.mark[i] = slot.count++;
    }
    for (let i = 0; i < this.steps; i++) if (age[i] >= LIFE) slot.born[i] = 0;
  }

  /**
   * Air is thick to something this light: it drags each bit of smoke along with the smoke next
   * to it, so sharp creases open into curls. Along the thread, then round the ring.
   */
  private settle(slot: Slot, dt: number): void {
    const { points, age, head } = slot;
    const { steps, strands: n } = this;
    const along = (1 - Math.exp(-dt * 7)) / 2;
    const round = (1 - Math.exp(-dt * 2.2)) / 2;
    for (let s = 1; s < steps - 1; s++) {
      const i = (head + s) % steps;
      const before = (head + s - 1) % steps;
      const after = (head + s + 1) % steps;
      if (age[after] >= LIFE) break;
      for (let k = 0; k < n; k++) {
        const p = (i * n + k) * 3;
        const a = (before * n + k) * 3;
        const b = (after * n + k) * 3;
        const c = (i * n + ((k + 1) % n)) * 3;
        const d = (i * n + ((k + n - 1) % n)) * 3;
        for (let j = 0; j < 3; j++) {
          const at = points[p + j];
          points[p + j] +=
            (points[a + j] + points[b + j] - 2 * at) * along +
            (points[c + j] + points[d + j] - 2 * at) * round;
        }
      }
    }
  }

  private draw(slot: Slot, first: number, eye: Vector3): void {
    const { points, age, born, mark, head, plume } = slot;
    const { positions, uvs, steps, strands: n, threads } = this;
    const tint = plume!.tint;
    const row = n + 1 + threads.length * 2;
    const source = plume!.at;
    for (let s = 0; s < steps; s++) {
      const i = (head + s) % steps;
      // The neighbours up and down the thread, for which way it runs here.
      const up = (head + Math.min(steps - 1, s + 1)) % steps;
      const down = (head + Math.max(0, s - 1)) % steps;
      const p = age[i] / LIFE;
      const gone = s === steps - 1 || born[i] <= 0 || p >= 1;
      const fade = gone ? 0 : born[i] * slot.shown * (1 - p) ** 1.25;
      const v = mark[i] * this.every * 0.42 + slot.seed;
      let out = first + s * row;
      for (let k = 0; k <= n; k++, out++) {
        const me = (i * n + (k % n)) * 3;
        const next = (i * n + ((k + 1) % n)) * 3;
        const prev = (i * n + ((k + n - 1) % n)) * 3;
        const a = (up * n + (k % n)) * 3;
        const b = (down * n + (k % n)) * 3;
        const x = points[me];
        const y = points[me + 1];
        const z = points[me + 2];
        positions[out * 3] = x;
        positions[out * 3 + 1] = y;
        positions[out * 3 + 2] = z;
        uvs[out * 2] = 0.01 + (k <= n / 2 ? k : n - k) * (0.94 / n);
        uvs[out * 2 + 1] = v;
        let alpha = 0;
        if (fade > 0.002) {
          const cx = points[next] - points[prev];
          const cy = points[next + 1] - points[prev + 1];
          const cz = points[next + 2] - points[prev + 2];
          const lx = points[a] - points[b];
          const ly = points[a + 1] - points[b + 1];
          const lz = points[a + 2] - points[b + 2];
          const nx = cy * lz - cz * ly;
          const ny = cz * lx - cx * lz;
          const nz = cx * ly - cy * lx;
          const ex = eye.x - x;
          const ey = eye.y - y;
          const ez = eye.z - z;
          const away = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
          const area = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1e-9;
          const facing = Math.abs(nx * ex + ny * ey + nz * ez) / (area * away);
          // The same smoke spread over a wider sheet is thinner.
          const width = Math.sqrt(cx * cx + cy * cy + cz * cz) / 2;
          const spread = 1 / (1 + width / 0.011 + (width / 0.03) ** 2);
          const run = Math.sqrt(lx * lx + ly * ly + lz * lz);
          alpha =
            ((fade * spread * 0.66) / Math.max(0.2, facing)) *
            Math.min(1, run / PACKED) *
            smooth(0.12, 0.5, away) *
            smooth(-0.004, 0.03, y - source.y);
        }
        this.paint(out, tint, Math.min(0.6, alpha));
      }
      for (const k of threads) {
        const me = (i * n + k) * 3;
        const a = (up * n + k) * 3;
        const b = (down * n + k) * 3;
        const x = points[me];
        const y = points[me + 1];
        const z = points[me + 2];
        const lx = points[a] - points[b];
        const ly = points[a + 1] - points[b + 1];
        const lz = points[a + 2] - points[b + 2];
        const ex = eye.x - x;
        const ey = eye.y - y;
        const ez = eye.z - z;
        const away = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
        let wx = ly * ez - lz * ey;
        let wy = lz * ex - lx * ez;
        let wz = lx * ey - ly * ex;
        const w = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1e-9;
        const run = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1e-9;
        const h = Math.max(0, y - source.y);
        const half = 0.0028 + 0.034 * smooth(0.05, 0.9, h) + away * 0.0007;
        wx *= half / w;
        wy *= half / w;
        wz *= half / w;
        // Drawn out along itself, a thread thins; looked at end-on, it would smear.
        const pulled = 1 / (1 + Math.max(0, run / (this.every * 0.5) - 1) * 0.6);
        const alpha =
          fade *
          (0.56 - 0.44 * smooth(0.08, 0.6, h)) *
          pulled *
          Math.min(1, run / PACKED) *
          smooth(0.12, 0.5, away) *
          smooth(0.12, 0.5, w / (run * away));
        for (const sign of [-1, 1]) {
          positions[out * 3] = x + wx * sign;
          positions[out * 3 + 1] = y + wy * sign;
          positions[out * 3 + 2] = z + wz * sign;
          uvs[out * 2] = sign < 0 ? 0.52 : 0.98;
          uvs[out * 2 + 1] = v;
          this.paint(out, tint, alpha);
          out++;
        }
      }
    }
  }

  private paint(i: number, tint: Color3, alpha: number): void {
    const { colors } = this;
    colors[i * 4] = tint.r;
    colors[i * 4 + 1] = tint.g;
    colors[i * 4 + 2] = tint.b;
    colors[i * 4 + 3] = alpha;
  }
}
