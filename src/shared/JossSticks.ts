import type { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { seededRandom } from "@/audio/synth";
import {
  villageBrandTextureUrl,
  type VillageBrandId,
} from "@/episodes/ep1/village/VillageBrandLibrary";

/** Where each part of a stick lies up the fu_joss maps (tools/build-funeral-textures.mjs). */
const MAP = { stem: 0.3, coat: 0.335, coatEnd: 0.775, scorch: 0.8, ember: 0.86, ash: 0.91 };
/** The black end of a stick gone out: below where the map begins to glow. */
const DEAD = 0.81;
/** How much stick one whole map stretch covers (m), so the grain keeps its size. */
const STEM_METRES = 0.08;
const COAT_METRES = 0.17;
const SIDES = 8;
const UP = new Vector3(0, 1, 0);

/** One incense stick. Lengths are in metres up the stick from its foot. */
export interface Joss {
  foot: Vector3;
  /** Which way it stands (unit). */
  way: Vector3;
  /** The bare bamboo below the paste. */
  stem: number;
  /** The paste still unburnt; 0 for a spent splint. */
  coat: number;
  /** "fresh" was never lit, "lit" is burning, "out" is burnt to here and dead. */
  state: "fresh" | "lit" | "out";
  /** The grey ash still standing on the end. */
  ash?: number;
  /** The paste's radius. */
  radius?: number;
}

/** Which parts of the sticks to build: the vigil burns the paste down and lowers the tips. */
export type JossPart = "stem" | "coat" | "tip";
const WHOLE: readonly JossPart[] = ["stem", "coat", "tip"];

interface Ring {
  at: Vector3;
  radius: number;
  t: number;
}

/** The one material of every incense stick: bamboo, paste, ember and ash off one map. */
export function jossMaterial(scene: Scene): PBRMaterial {
  const name = "M_incense_joss";
  const made = scene.getMaterialByName(name);
  if (made instanceof PBRMaterial) return made;
  const load = (id: VillageBrandId): Texture => {
    const texture = new Texture(
      villageBrandTextureUrl(id),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    texture.anisotropicFilteringLevel = 8;
    texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    return texture;
  };
  const material = new PBRMaterial(name, scene);
  material.albedoTexture = load("fu_joss_bc");
  material.bumpTexture = load("fu_joss_n");
  material.emissiveTexture = load("fu_joss_e");
  material.emissiveColor = Color3.White();
  material.emissiveIntensity = JOSS_GLOW;
  material.roughness = 0.94;
  material.metallic = 0;
  material.maxSimultaneousLights = 8;
  return material;
}
/** How brightly an ember burns. */
export const JOSS_GLOW = 2.6;

/** Gathers any number of sticks into one mesh. */
export class JossBundle {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];
  private readonly random: () => number;

  constructor(seed: number) {
    this.random = seededRandom(seed);
  }

  /** Adds a stick; gives the place its smoke leaves it. */
  add(joss: Joss, parts: readonly JossPart[] = WHOLE): Vector3 {
    const { foot, way, stem, coat, state } = joss;
    const r = joss.radius ?? 0.0019;
    const random = this.random;
    const splint = r * 0.62;
    // Nothing rolled by hand is straight, or round, or the same all along.
    const side = Vector3.Cross(way, Math.abs(way.y) > 0.9 ? new Vector3(1, 0, 0) : UP).normalize();
    side.applyRotationQuaternionInPlace(turn(way, random() * Math.PI * 2));
    const bow = (random() - 0.5) * 0.03;
    const whole = stem + coat;
    const at = (d: number): Vector3 =>
      foot.add(way.scale(d)).addInPlace(side.scale(bow * d * (d / Math.max(whole, 0.05))));
    const rough = (amount: number): number => 1 + (random() - 0.5) * 2 * amount;
    const around = random();

    if (parts.includes("stem")) {
      const rings: Ring[] = [];
      for (let k = 0; k <= 3; k++) {
        const d = (stem * k) / 3;
        rings.push({
          at: at(d),
          radius: splint * rough(0.08),
          t: Math.max(0.002, MAP.stem - ((stem - d) / STEM_METRES) * MAP.stem) - 0.004,
        });
      }
      if (coat <= 0) {
        // A spent splint: its end burnt to a black point.
        const end = rings[rings.length - 1];
        rings.push({ at: end.at, radius: end.radius, t: DEAD - 0.01 });
        rings.push({ at: at(stem + 0.004), radius: splint * 0.45, t: DEAD });
      }
      this.tube(rings, around, true);
    }
    const end = at(whole);
    if (coat <= 0) return end;

    const burnt = state !== "fresh";
    const scorch = burnt ? Math.min(0.009, coat * 0.5) : 0;
    if (parts.includes("coat")) {
      const rings: Ring[] = [
        { at: at(stem - 0.0006), radius: splint * 0.95, t: MAP.stem + 0.008 },
        { at: at(stem + 0.0018), radius: r * 0.96, t: MAP.coat },
      ];
      const steps = Math.max(1, Math.round((coat - scorch) / 0.014));
      let t = MAP.coat;
      for (let k = 1; k <= steps; k++) {
        const d = ((coat - scorch) * k) / steps;
        t = Math.min(MAP.coatEnd, MAP.coat + (d / COAT_METRES) * (MAP.coatEnd - MAP.coat));
        rings.push({ at: at(stem + d), radius: r * rough(0.06), t });
      }
      if (burnt) {
        const last = rings[rings.length - 1];
        rings.push({ at: last.at, radius: last.radius, t: MAP.scorch - 0.02 });
        rings.push({
          at: at(whole - scorch * 0.3),
          radius: r * 0.97,
          t: state === "lit" ? MAP.ember - 0.02 : DEAD - 0.005,
        });
        rings.push({ at: end, radius: r * 0.9, t: state === "lit" ? MAP.ember - 0.005 : DEAD });
      } else rings.push({ at: at(whole + 0.0008), radius: r * 0.6, t });
      this.tube(rings, around, true);
    }
    if (state === "lit" && parts.includes("tip")) {
      // The ember, and above it the ash, keeping the stick's shape until it droops and falls.
      const ash = joss.ash ?? 0.008 + random() * 0.012;
      const lean = side.scale((random() - 0.5) * 9).addInPlace(UP.scale(-6 * (1 - way.y * 0.6)));
      const curl = (s: number): Vector3 => end.add(way.scale(s)).addInPlace(lean.scale(s * s));
      const rings: Ring[] = [
        { at: at(whole - 0.0012), radius: r * 1.02, t: MAP.ember - 0.012 },
        { at: end, radius: r * 1.0, t: MAP.ember + 0.004 },
        { at: curl(0.0022), radius: r * 0.96, t: MAP.ember + 0.03 },
      ];
      const steps = Math.max(2, Math.round(ash / 0.0026));
      for (let k = 1; k <= steps; k++)
        rings.push({
          at: curl(0.0022 + (ash * k) / steps),
          radius: r * rough(0.13) * (k === steps ? 0.7 : 0.94),
          t: Math.min(0.995, MAP.ash + (0.085 * k) / steps),
        });
      this.tube(rings, around, true);
    }
    return end;
  }

  mesh(name: string, scene: Scene, material: PBRMaterial): Mesh {
    const data = new VertexData();
    data.positions = this.positions;
    data.normals = this.normals;
    data.uvs = this.uvs;
    data.indices = this.indices;
    const mesh = new Mesh(name, scene);
    data.applyToMesh(mesh);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    return mesh;
  }

  /** A run of rings, closed at the far end. */
  private tube(rings: readonly Ring[], around: number, cap: boolean): void {
    const { positions, normals, uvs, indices } = this;
    const first = positions.length / 3;
    const along = rings[rings.length - 1].at.subtract(rings[0].at).normalize();
    const u = Vector3.Cross(along, Math.abs(along.y) > 0.9 ? new Vector3(1, 0, 0) : UP).normalize();
    const v = Vector3.Cross(along, u);
    for (const ring of rings)
      for (let k = 0; k <= SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2;
        const nx = u.x * Math.cos(a) + v.x * Math.sin(a);
        const ny = u.y * Math.cos(a) + v.y * Math.sin(a);
        const nz = u.z * Math.cos(a) + v.z * Math.sin(a);
        const { at, radius } = ring;
        positions.push(at.x + nx * radius, at.y + ny * radius, at.z + nz * radius);
        normals.push(nx, ny, nz);
        uvs.push(k / SIDES + around, ring.t);
      }
    const row = SIDES + 1;
    for (let r = 0; r < rings.length - 1; r++)
      for (let k = 0; k < SIDES; k++) {
        const i = first + r * row + k;
        indices.push(i, i + 1, i + row, i + 1, i + row + 1, i + row);
      }
    if (!cap) return;
    const last = rings[rings.length - 1];
    const ring = first + (rings.length - 1) * row;
    const tip = last.at.add(along.scale(last.radius * 0.5));
    positions.push(tip.x, tip.y, tip.z);
    normals.push(along.x, along.y, along.z);
    uvs.push(0.5 + around, last.t);
    const point = positions.length / 3 - 1;
    for (let k = 0; k < SIDES; k++) indices.push(ring + k, ring + k + 1, point);
  }
}

function turn(axis: Vector3, angle: number) {
  return Quaternion.RotationAxis(axis, angle);
}

/** One piece of a merged mesh: its points and the triangles it is made of. */
export interface Piece {
  points: Vector3[];
  triangles: number[];
  low: Vector3;
  high: Vector3;
}

/** Takes a merged mesh apart into the separate things in it. */
export function pieces(mesh: AbstractMesh): Piece[] {
  const points = mesh.getVerticesData(VertexBuffer.PositionKind);
  const indices = mesh.getIndices();
  if (!points || !indices) return [];
  const world = mesh.computeWorldMatrix(true);
  const owner: number[] = [];
  const seen = new Map<string, number>();
  const find = (i: number): number => {
    while (owner[i] !== i) i = owner[i] = owner[owner[i]];
    return i;
  };
  const weld = new Int32Array(points.length / 3);
  for (let i = 0; i < weld.length; i++) {
    const key = `${points[i * 3].toFixed(6)},${points[i * 3 + 1].toFixed(6)},${points[i * 3 + 2].toFixed(6)}`;
    let id = seen.get(key);
    if (id === undefined) {
      id = i;
      seen.set(key, i);
    }
    weld[i] = id;
    owner[i] = i;
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = find(weld[indices[i]]);
    owner[find(weld[indices[i + 1]])] = a;
    owner[find(weld[indices[i + 2]])] = a;
  }
  const made = new Map<number, Piece>();
  for (let i = 0; i < indices.length; i += 3) {
    const id = find(weld[indices[i]]);
    let piece = made.get(id);
    if (!piece) {
      piece = { points: [], triangles: [], low: Vector3.Zero(), high: Vector3.Zero() };
      made.set(id, piece);
    }
    piece.triangles.push(i);
  }
  for (const id of seen.values()) {
    const piece = made.get(find(id));
    piece?.points.push(Vector3.TransformCoordinates(Vector3.FromArray(points, id * 3), world));
  }
  for (const piece of made.values()) ends(piece);
  return [...made.values()];
}

/** Lies spread out both ways, as no stick or curl does. */
function wide(piece: Piece): boolean {
  const span = (pick: (p: Vector3) => number): number => {
    const all = piece.points.map(pick);
    return Math.max(...all) - Math.min(...all);
  };
  return span((p) => p.x) > 0.02 && span((p) => p.z) > 0.02;
}

/** The middles of a thin piece's two ends, the lower first. */
function ends(piece: Piece): void {
  const far = (from: Vector3): Vector3 =>
    piece.points.reduce((best, p) =>
      Vector3.DistanceSquared(p, from) > Vector3.DistanceSquared(best, from) ? p : best,
    );
  const a = far(piece.points[0]);
  const b = far(a);
  const axis = b.subtract(a);
  const l = axis.lengthSquared() || 1;
  const middle = (near: (k: number) => boolean): Vector3 => {
    const sum = Vector3.Zero();
    let n = 0;
    for (const p of piece.points) {
      if (!near(Vector3.Dot(p.subtract(a), axis) / l)) continue;
      sum.addInPlace(p);
      n++;
    }
    return sum.scaleInPlace(1 / Math.max(1, n));
  };
  // Only the ring at the very end: some sticks have many rings up them.
  const edge = Math.min(0.2, 0.002 / Math.sqrt(l));
  const one = middle((k) => k < edge);
  const two = middle((k) => k > 1 - edge);
  [piece.low, piece.high] = one.y < two.y ? [one, two] : [two, one];
}

function without(mesh: Mesh, gone: ReadonlySet<Piece>): void {
  if (!gone.size) return;
  const old = mesh.getIndices();
  if (!old) return;
  if (mesh.geometry && mesh.geometry.meshes.length > 1) mesh.makeGeometryUnique();
  const drop = new Set<number>();
  for (const piece of gone) for (const i of piece.triangles) drop.add(i);
  const kept: number[] = [];
  for (let i = 0; i < old.length; i += 3)
    if (!drop.has(i)) kept.push(old[i], old[i + 1], old[i + 2]);
  mesh.setIndices(kept);
}

/** The meshes a level's plain sticks are in. One mesh may hold both the splints and the paste. */
export interface PlainSticks {
  sticks: Mesh[];
  ash?: Mesh | null;
  char?: Mesh | null;
  /** Burning even though no ash stands on them in the level. */
  lit?: boolean;
  radius?: number;
  /** How far above the paste its ash may sit (m), where the level has an ember between. */
  gap?: number;
  /** Each stick is one plain rod, its bamboo and its paste together. */
  whole?: boolean;
  /** Whether the stick standing here has long gone out, whatever ash is on it. */
  dead?: (foot: Vector3) => boolean;
}

export interface Refined {
  mesh: Mesh;
  /** The burning tips, where the smoke leaves. */
  tips: Vector3[];
  /** The old meshes with nothing left in them, for the caller to take out of its level. */
  spent: Mesh[];
}

/**
 * Rebuilds a level's plain sticks (four- and five-sided, one flat colour a part) as real ones,
 * each where it stood, as long as it stood and burnt down as far. The old ash curls and
 * blackened ends of these sticks go with them; ash fallen in the sand stays.
 */
export function refineSticks(
  scene: Scene,
  name: string,
  plain: PlainSticks,
  material: PBRMaterial,
): Refined | null {
  const parts = plain.sticks.flatMap((mesh) => pieces(mesh));
  if (!parts.length) return null;
  // A paste piece stands on the top of a splint.
  const joins = (top: Piece, foot: Piece): boolean =>
    top !== foot && Vector3.DistanceSquared(top.low, foot.high) < 0.004 ** 2;
  const taken = new Set<Piece>();
  const pairs: { stem: Piece; coat: Piece | null }[] = [];
  for (const stem of parts) {
    if (taken.has(stem) || parts.some((p) => joins(stem, p))) continue;
    const way = stem.high.subtract(stem.low).normalize();
    let best: Piece | null = null;
    let straight = 0.9;
    for (const coat of parts) {
      if (taken.has(coat) || !joins(coat, stem)) continue;
      const k = Vector3.Dot(way, coat.high.subtract(coat.low).normalize());
      if (k > straight) [best, straight] = [coat, k];
    }
    taken.add(stem);
    if (best) taken.add(best);
    pairs.push({ stem, coat: best });
  }
  // The bed of sand or ash the sticks stand in is one piece too: never a stick's own ash.
  const ashes = plain.ash ? pieces(plain.ash).filter((ash) => !wide(ash)) : [];
  const beds = plain.ash ? pieces(plain.ash).length - ashes.length : 0;
  const chars = plain.char ? pieces(plain.char) : [];
  const goneAsh = new Set<Piece>();
  const goneChar = new Set<Piece>();
  const seed = Math.round(Math.abs(parts[0].low.x * 971 + parts[0].low.z * 577) * 100) + 7;
  const bundle = new JossBundle(seed);
  const tips: Vector3[] = [];
  for (const { stem, coat } of pairs) {
    const top = coat ?? stem;
    const way = top.high.subtract(stem.low);
    const length = way.length();
    if (length < 0.004) continue;
    way.scaleInPlace(1 / length);
    const reach = plain.gap ?? 0.005;
    const atTip = (piece: Piece, size: number): boolean => {
      let near = Infinity;
      for (const p of piece.points) {
        const d = Vector3.DistanceSquared(p, top.high);
        if (d > size * size) return false;
        near = Math.min(near, d);
      }
      return near < reach * reach;
    };
    let curl = 0;
    for (const ash of ashes) {
      if (goneAsh.has(ash) || !atTip(ash, plain.whole ? 0.09 : 0.035)) continue;
      const long = Vector3.Distance(ash.low, ash.high);
      // A shorter crumb is only its blackened end: that stick has gone out.
      if (long > 0.006) curl = Math.max(curl, long);
      goneAsh.add(ash);
    }
    for (const char of chars) if (atTip(char, 0.014)) goneChar.add(char);
    const split = !coat && !!plain.whole && length > 0.03;
    const bare = split ? length * 0.3 : coat ? Vector3.Distance(stem.low, stem.high) : length;
    const pasted = split || !!coat;
    const lit = pasted && (curl > 0 || !!plain.lit) && !plain.dead?.(stem.low);
    const tip = bundle.add({
      foot: stem.low,
      way,
      stem: bare,
      coat: pasted ? length - bare : 0,
      state: lit ? "lit" : "out",
      ash: curl > 0 ? Math.min(0.02, curl) : undefined,
      radius: plain.radius,
    });
    if (lit) tips.push(tip);
  }
  const spent = [...plain.sticks];
  for (const [mesh, gone, all] of [
    [plain.ash, goneAsh, ashes],
    [plain.char, goneChar, chars],
  ] as const) {
    if (!mesh) continue;
    if (gone.size === all.length && !(mesh === plain.ash && beds)) spent.push(mesh);
    else without(mesh, gone);
  }
  return { mesh: bundle.mesh(name, scene, material), tips, spent };
}
