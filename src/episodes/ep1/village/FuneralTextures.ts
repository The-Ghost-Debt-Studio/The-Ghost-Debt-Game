import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Scene } from "@babylonjs/core/scene";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";

export interface Surface {
  /** The map set: `<map>_bc` and `<map>_n`. */
  map: string;
  /** The set has a roughness map too (`<map>_r`), which `roughness` then scales. */
  worn?: boolean;
  /** How much of the world one repeat covers (m); 0 for one repeat over the whole piece. */
  metres: number;
  tint: string;
  roughness: number;
  metallic?: number;
  /** How deep the normal map cuts. */
  relief?: number;
  /** Silk and satin: the colour the cloth shines at a glancing angle. */
  sheen?: string;
  /** Thin cloth, seen and lit from both sides. */
  thin?: boolean;
}

/** What the funeral's plain-coloured pieces are really made of, by the level's material names. */
export const FUNERAL_SURFACES: Readonly<Record<string, Surface>> = {
  M_fu_kantel_mat: { map: "fu_kantel", metres: 0, tint: "#cdc5ba", roughness: 0.86 },
  M_fu_white_cotton: {
    map: "fu_cotton",
    metres: 0.8,
    tint: "#d0c5af",
    roughness: 0.93,
    thin: true,
  },
  M_fu_red_cloth: {
    map: "fu_brocade",
    metres: 0.24,
    tint: "#c4b4a6",
    roughness: 0.66,
    sheen: "#5c1d16",
    thin: true,
  },
  M_funeral_ribbon: {
    map: "fu_cotton",
    metres: 0.4,
    tint: "#fff8ea",
    roughness: 0.6,
    sheen: "#6b675c",
    thin: true,
  },
  M_fu_yellow_fringe: { map: "fu_fringe", metres: 0.07, tint: "#ffffff", roughness: 0.7 },
  M_fu_cotton_thread: { map: "prop_cotton_skein", metres: 0.03, tint: "#efe6d2", roughness: 0.95 },
  M_fu_brass: {
    map: "aged_brass_patina",
    metres: 0.22,
    tint: "#d9b36a",
    roughness: 0.4,
    metallic: 0.85,
  },
  M_fu_coffin_gilt: {
    map: "aged_brass_patina",
    metres: 0.3,
    tint: "#a87a3c",
    roughness: 0.52,
    metallic: 0.8,
  },
  M_fu_gilt_tray: {
    map: "aged_brass_patina",
    metres: 0.3,
    tint: "#ecc278",
    roughness: 0.48,
    metallic: 0.45,
  },
  "M_funeral_gilt.001": {
    map: "aged_brass_patina",
    metres: 0.25,
    tint: "#e0b46c",
    roughness: 0.5,
    metallic: 0.35,
  },
  M_fu_lacquer_vase: { map: "khmer_lacquer", metres: 0.35, tint: "#7a3a2a", roughness: 0.34 },
  M_offering_marigold: {
    map: "fu_marigold",
    metres: 0.03,
    tint: "#fff0dc",
    roughness: 0.82,
  },
  M_offering_marigold_dead: {
    map: "fu_marigold",
    metres: 0.03,
    tint: "#8f6a4c",
    roughness: 0.95,
  },
  M_phra_phum_beeswax: { map: "fu_wax", metres: 0.12, tint: "#ffffff", roughness: 0.44 },
  M_offering_wax_dirty: { map: "fu_wax", metres: 0.12, tint: "#b39a78", roughness: 0.58 },
};

/** Painted or printed cloth that only lacks its weave: the repeats of thread over the picture. */
const WOVEN: Readonly<Record<string, { threads: number; relief: number }>> = {
  M_fu_krama: { threads: 5, relief: 0.9 },
  M_fu_banner_nirvana: { threads: 9, relief: 0.55 },
  M_fu_banner_mara: { threads: 5, relief: 0.55 },
};

/** Leaves the level lights like wet plastic: cut two days ago, they have dulled. */
const WILTED: Readonly<Record<string, string>> = {
  "M_funeral_leaf.002": "#2c3a22",
  "M_funeral_leaf_light.002": "#3d4a29",
  "M_funeral_stem.002": "#39401f",
};

/** Cloth that was built faceted: its folds turn smoothly. */
const DRAPED = /^(coffin_skirt_|fu_monks_cloth_)/;

type Kinds = Map<string, { data: ArrayLike<number>; size: number }>;

function ownGeometry(mesh: Mesh): void {
  if (mesh.geometry && mesh.geometry.meshes.length > 1) mesh.makeGeometryUnique();
}

function read(mesh: Mesh): Kinds {
  const kinds: Kinds = new Map();
  for (const kind of mesh.getVerticesDataKinds()) {
    const data = mesh.getVerticesData(kind);
    const size = mesh.getVertexBuffer(kind)?.getSize();
    if (data && size) kinds.set(kind, { data, size });
  }
  return kinds;
}

/**
 * Lays a texture on the mesh from whichever side each face looks at, in repeats of `metres`.
 * A corner is only doubled where two faces around it look different ways. A bevel looks two ways
 * alike, and on rough stone its triangles would each choose for themselves: one way has to win
 * by `tie` to be taken.
 */
export function boxUvs(mesh: Mesh, metres: number, tie = 1): void {
  const indices = mesh.getIndices();
  const points = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!indices || !points) return;
  ownGeometry(mesh);
  const world = mesh.computeWorldMatrix(true);
  const at: Vector3[] = [];
  for (let i = 0; i < points.length; i += 3)
    at.push(Vector3.TransformCoordinates(Vector3.FromArray(points, i), world));
  const made = new Map<number, number>();
  const from: number[] = [];
  const uvs: number[] = [];
  const faces: number[] = [];
  const ab = new Vector3();
  const ac = new Vector3();
  const face = new Vector3();
  for (let i = 0; i < indices.length; i += 3) {
    const a = at[indices[i]];
    at[indices[i + 1]].subtractToRef(a, ab);
    at[indices[i + 2]].subtractToRef(a, ac);
    Vector3.CrossToRef(ab, ac, face);
    const x = Math.abs(face.x);
    const y = Math.abs(face.y);
    const z = Math.abs(face.z);
    const side = y > x * tie && y > z * tie ? 1 : x * tie > z ? 0 : 2;
    for (let k = 0; k < 3; k++) {
      const corner = indices[i + k];
      const key = corner * 3 + side;
      let index = made.get(key);
      if (index === undefined) {
        index = from.length;
        made.set(key, index);
        from.push(corner);
        const p = at[corner];
        uvs.push((side === 0 ? p.z : p.x) / metres, (side === 1 ? p.z : p.y) / metres);
      }
      faces.push(index);
    }
  }
  for (const [kind, { data, size }] of read(mesh)) {
    if (kind === VertexBuffer.UVKind) continue;
    const out = new Float32Array(from.length * size);
    from.forEach((corner, n) => {
      for (let k = 0; k < size; k++) out[n * size + k] = data[corner * size + k];
    });
    mesh.setVerticesData(kind, out, false, size);
  }
  mesh.setVerticesData(VertexBuffer.UVKind, Float32Array.from(uvs), false, 2);
  mesh.setIndices(faces, from.length);
}

/** One repeat over the whole piece, long side down the mat; `turn` sets which way round it lies. */
function wholeUvs(mesh: Mesh, turn: number): void {
  const uvs = mesh.getVerticesData(VertexBuffer.UVKind);
  if (!uvs) return;
  ownGeometry(mesh);
  const lo = [Infinity, Infinity];
  const hi = [-Infinity, -Infinity];
  for (let i = 0; i < uvs.length; i++) {
    lo[i % 2] = Math.min(lo[i % 2], uvs[i]);
    hi[i % 2] = Math.max(hi[i % 2], uvs[i]);
  }
  const out = new Float32Array(uvs.length);
  for (let i = 0; i < uvs.length; i++) {
    const t = (uvs[i] - lo[i % 2]) / Math.max(1e-6, hi[i % 2] - lo[i % 2]);
    out[i] = turn & (1 << (i % 2)) ? 1 - t : t;
  }
  mesh.setVerticesData(VertexBuffer.UVKind, out, false, 2);
}

/** -1 where the mesh winds its faces the other way round from how it lights them (glTF does). */
function winding(mesh: Mesh): number {
  const points = mesh.getVerticesData(VertexBuffer.PositionKind);
  const lit = mesh.getVerticesData(VertexBuffer.NormalKind);
  const indices = mesh.getIndices();
  if (!points || !lit || !indices) return 1;
  const wound = new Float32Array(points.length);
  VertexData.ComputeNormals(points, indices, wound);
  let agree = 0;
  for (let i = 0; i < wound.length; i++) agree += wound[i] * lit[i];
  return agree < 0 ? -1 : 1;
}

/** Turns a faceted cloth's light smoothly over its folds. */
function smooth(mesh: Mesh): void {
  const points = mesh.getVerticesData(VertexBuffer.PositionKind);
  const indices = mesh.getIndices();
  if (!points || !indices) return;
  ownGeometry(mesh);
  const way = winding(mesh);
  const normals = new Float32Array(points.length);
  VertexData.ComputeNormals(points, indices, normals);
  const key = (i: number): string =>
    [points[i], points[i + 1], points[i + 2]].map((v) => Math.round(v * 5000)).join();
  const shared = new Map<string, Vector3>();
  for (let i = 0; i < points.length; i += 3) {
    const sum = shared.get(key(i));
    const normal = Vector3.FromArray(normals, i);
    if (sum) sum.addInPlace(normal);
    else shared.set(key(i), normal);
  }
  for (const sum of shared.values()) sum.normalize().scaleInPlace(way);
  for (let i = 0; i < points.length; i += 3) shared.get(key(i))?.toArray(normals, i);
  mesh.setVerticesData(VertexBuffer.NormalKind, normals);
}

/** Dresses materials in painted map sets, each texture loaded once. */
export class Surfacer {
  private readonly loaded = new Map<string, Texture>();
  private readonly dropped = new Set<BaseTexture>();

  constructor(private readonly scene: Scene) {}

  /** `level` for pieces that keep the picture coordinates of the level file (the glTF way up). */
  texture(id: string, level = false): Texture {
    const key = `${id}${level ? "|level" : ""}`;
    let made = this.loaded.get(key);
    if (!made) {
      made = new Texture(
        villageBrandTextureUrl(id as VillageBrandId),
        this.scene,
        false,
        !level,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      made.name = id;
      made.anisotropicFilteringLevel = 8;
      this.loaded.set(key, made);
    }
    return made;
  }

  dress(material: PBRMaterial, surface: Surface, level = false): void {
    for (const old of material.getActiveTextures()) this.dropped.add(old);
    material.metallicTexture = null;
    material.ambientTexture = null;
    material.albedoTexture = this.texture(`${surface.map}_bc`, level);
    const relief = this.texture(`${surface.map}_n`, level);
    relief.level = surface.relief ?? 1;
    material.bumpTexture = relief;
    if (!level) {
      // The level's own maps are laid the glTF way up; these are not.
      material.invertNormalMapX = false;
      material.invertNormalMapY = false;
    }
    material.albedoColor = Color3.FromHexString(surface.tint).toLinearSpace();
    material.roughness = surface.roughness;
    material.metallic = surface.metallic ?? 0;
    if (surface.worn) {
      material.metallicTexture = this.texture(`${surface.map}_r`, level);
      material.useRoughnessFromMetallicTextureAlpha = false;
      material.useRoughnessFromMetallicTextureGreen = true;
      material.useMetallnessFromMetallicTextureBlue = false;
      material.useAmbientOcclusionFromMetallicTextureRed = false;
    }
    if (surface.sheen) {
      material.sheen.isEnabled = true;
      material.sheen.color = Color3.FromHexString(surface.sheen).toLinearSpace();
      material.sheen.roughness = 0.6;
    }
    if (surface.thin) {
      material.backFaceCulling = false;
      material.twoSidedLighting = true;
    }
  }

  /** Lets go of a texture a material has just stopped wearing. */
  drop(old: BaseTexture | null): void {
    if (old) this.dropped.add(old);
  }

  /** Whatever the old looks used alone is memory for nothing now. */
  sweep(container: AssetContainer): void {
    const worn = [...container.materials, ...this.scene.materials];
    for (const old of this.dropped) if (!worn.some((m) => m.hasTexture(old))) old.dispose();
    this.dropped.clear();
  }
}

/**
 * Gives the funeral under the house its real surfaces. The level has most of it in flat colours:
 * here the mats are woven, the cotton is slubbed and water-stained, the red cloth is brocade,
 * the brass is tarnished and the candles have run. Runs before the statics are merged.
 */
export function applyFuneralTextures(scene: Scene, container: AssetContainer): void {
  const surfacer = new Surfacer(scene);
  for (const material of container.materials) {
    if (!(material instanceof PBRMaterial)) continue;
    const woven = WOVEN[material.name];
    const picture = material.albedoTexture;
    if (woven && picture instanceof Texture) {
      const threads = surfacer.texture("aged_cotton_linen_n").clone();
      threads.uScale = picture.uScale * woven.threads;
      threads.vScale = picture.vScale * woven.threads;
      threads.level = woven.relief;
      material.bumpTexture = threads;
      picture.anisotropicFilteringLevel = 8;
      continue;
    }
    if (material.name === "M_fu_red_glass") {
      // Dark ruby glass: what is clear in it is the candle, not the wall of the cup.
      material.albedoColor = new Color3(0.2, 0.006, 0.004);
      material.alpha = 0.62;
      material.roughness = 0.06;
      material.emissiveColor = new Color3(0.025, 0.002, 0.001);
      continue;
    }
    const wilted = WILTED[material.name];
    if (wilted) {
      material.albedoColor = Color3.FromHexString(wilted).toLinearSpace();
      material.roughness = 0.82;
      material.metallicTexture = null;
      material.metallic = 0;
      continue;
    }
    const surface = FUNERAL_SURFACES[material.name];
    if (surface) surfacer.dress(material, surface);
  }
  surfacer.sweep(container);

  let mats = 0;
  for (const mesh of container.meshes) {
    const surface = FUNERAL_SURFACES[mesh.material?.name ?? ""];
    if (!surface || !(mesh instanceof Mesh) || !mesh.geometry) continue;
    if (!mesh.isEnabled()) continue;
    if (surface.metres) boxUvs(mesh, surface.metres);
    else wholeUvs(mesh, (mats++ * 7) % 4);
    if (DRAPED.test(mesh.name)) smooth(mesh);
  }
}
