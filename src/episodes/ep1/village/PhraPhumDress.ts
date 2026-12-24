import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import type { Scene } from "@babylonjs/core/scene";
import { boxUvs, Surfacer, type Surface } from "./FuneralTextures";
import { boardUvs } from "./HallAltar";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";

/**
 * The family's Preah Phum (public/assets/ep1/phra_phum.glb) in painted map sets
 * (tools/build-village-detail-textures.mjs and the shrines' and altar's): red lacquer faded and
 * finely crazed, chipped to the dark teak in small spots; gold leaf laid in squares, tarnished and
 * rubbed thin to its red bole; grey weathered boards, a soot-black chamber, a laterite block; and
 * its little offerings, which the asset colours from one palette, each in its own stuff: brass
 * vases, wax run down the fascia, rice, ash.
 */
const HOUSE_SURFACES: Readonly<Record<string, Surface & { boards?: boolean; tie?: number }>> = {
  M_phra_phum_red_lacquer_teak: {
    map: "vd_lacquer",
    worn: true,
    boards: true,
    metres: 0.5,
    tint: "#d4c2ba",
    roughness: 1,
    relief: 0.7,
  },
  M_phra_phum_grey_teak: {
    map: "vd_plank",
    worn: true,
    boards: true,
    metres: 0.6,
    tint: "#cfc6ba",
    roughness: 1,
    relief: 0.8,
  },
  M_phra_phum_soot_chamber: {
    map: "vd_plank",
    worn: true,
    boards: true,
    metres: 0.45,
    tint: "#4a4038",
    roughness: 1,
    relief: 0.7,
  },
  M_phra_phum_gilt_carving: {
    map: "vd_gilt",
    worn: true,
    metres: 0.4,
    tint: "#ffffff",
    roughness: 1,
    metallic: 0.55,
    relief: 0.7,
    tie: 1.4,
  },
  M_phra_phum_laterite: {
    map: "sh_laterite",
    worn: true,
    metres: 0.5,
    tint: "#d4c8be",
    roughness: 1,
    relief: 0.8,
    tie: 1.8,
  },
  M_phra_phum_offering_clay: {
    map: "al_clay",
    worn: true,
    metres: 0.16,
    tint: "#e8d6c4",
    roughness: 1,
    relief: 0.7,
    tie: 1.2,
  },
  M_offering_lotus_bud: {
    map: "al_petal",
    metres: 0.08,
    tint: "#f0e4e8",
    roughness: 1,
    relief: 0.85,
    tie: 1.0,
  },
  M_offering_lotus_wilted: {
    map: "oa_petal",
    metres: 0.08,
    tint: "#d8c8be",
    roughness: 1,
    relief: 0.9,
    tie: 1.0,
  },
};

/**
 * What the palette's swatches are (tools/areas/build-phra-phum.py packs one swatch per plain
 * material, 8 by 8, in the order phra_phum.py makes them), by swatch column and row as the
 * glTF lays its coordinates; the rest keep their flat colour.
 */
const SWATCHES: Readonly<Record<string, { surface: Surface; metres: number }>> = {
  // The two little brass vases of lotus buds either side of the door.
  "7,7": {
    surface: {
      map: "al_brass",
      worn: true,
      metres: 0,
      tint: "#c8ae80",
      roughness: 1,
      metallic: 0.9,
      relief: 0.7,
    },
    metres: 0.08,
  },
  // Wax: the candles' old stubs on the tray, and what ran down the fascia under them.
  "5,7": {
    surface: { map: "sh_wax", worn: true, metres: 0, tint: "#e2cfa8", roughness: 1, relief: 0.5 },
    metres: 0.12,
  },
  "4,7": {
    surface: { map: "sh_wax", worn: true, metres: 0, tint: "#cdb48a", roughness: 1, relief: 0.5 },
    metres: 0.12,
  },
  // Spilled rice beside the house; the ash in the pot of sand.
  "6,6": {
    surface: { map: "al_rice", metres: 0, tint: "#f0e6d4", roughness: 0.95, relief: 0.6 },
    metres: 0.06,
  },
  "6,7": {
    surface: { map: "al_ash", metres: 0, tint: "#c8c0b4", roughness: 1, relief: 0.5 },
    metres: 0.08,
  },
};

export function dressPhraPhum(scene: Scene, asset: AssetContainer): void {
  const surfacer = new Surfacer(scene);
  for (const material of asset.materials) {
    const surface = HOUSE_SURFACES[material.name];
    if (surface && material instanceof PBRMaterial) surfacer.dress(material, surface);
  }
  const addBumpOnly = (name: string, nId: VillageBrandId, level: number): void => {
    const mat = asset.materials.find(
      (m): m is PBRMaterial => m instanceof PBRMaterial && m.name === name,
    );
    if (!mat || mat.bumpTexture) return;
    const nt = new Texture(
      villageBrandTextureUrl(nId),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    nt.wrapU = Texture.WRAP_ADDRESSMODE;
    nt.wrapV = Texture.WRAP_ADDRESSMODE;
    nt.uScale = 2;
    nt.vScale = 2;
    nt.level = level;
    mat.bumpTexture = nt;
  };
  for (const leafName of [
    "M_offering_banana_skin",
    "M_offering_coconut_skin",
    "M_offering_dry_banana_leaf",
  ]) {
    addBumpOnly(leafName, "al_leaf_n", 0.75);
  }
  addBumpOnly("M_offering_joss_stick", "woven_rattan_n", 0.75);
  for (const mesh of asset.meshes) {
    if (!(mesh instanceof Mesh) || mesh.getTotalVertices() === 0) continue;
    const surface = HOUSE_SURFACES[mesh.material?.name ?? ""];
    if (!surface) continue;
    if (surface.boards) boardUvs(mesh, surface.metres);
    else boxUvs(mesh, surface.metres, surface.tie ?? 1.4);
  }
  const palette = asset.meshes.find(
    (m): m is Mesh => m instanceof Mesh && m.name === "phra_phum_offering_palette",
  );
  if (palette) splitPalette(scene, palette, asset);
  surfacer.sweep(asset);
}

/**
 * Splits the palette mesh into one submesh per swatch that has its own stuff, each drawn with
 * that stuff's maps laid on a second set of coordinates, so the swatches keep the first.
 */
function splitPalette(scene: Scene, mesh: Mesh, asset: AssetContainer): void {
  const indices = mesh.getIndices();
  const uvs = mesh.getVerticesData(VertexBuffer.UVKind);
  const points = mesh.getVerticesData(VertexBuffer.PositionKind);
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind);
  const flat = mesh.material;
  if (!indices || !uvs || !points || !normals || !(flat instanceof PBRMaterial)) return;
  if (mesh.geometry && mesh.geometry.meshes.length > 1) mesh.makeGeometryUnique();
  const swatchOf = (vertex: number): string =>
    `${Math.min(7, Math.floor(uvs[vertex * 2] * 8))},${Math.min(7, Math.floor(uvs[vertex * 2 + 1] * 8))}`;

  // Each stuff's own coordinates: the corner's position seen from the side its face looks at.
  const second = new Float32Array((points.length / 3) * 2);
  for (let v = 0; v < points.length / 3; v++) {
    const metres = SWATCHES[swatchOf(v)]?.metres ?? 1;
    const [x, y, z] = [points[v * 3], points[v * 3 + 1], points[v * 3 + 2]];
    const [nx, ny, nz] = [normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]].map(Math.abs);
    const [a, b] = ny > nx && ny > nz ? [x, z] : nx > nz ? [z, y] : [x, y];
    second[v * 2] = a / metres;
    second[v * 2 + 1] = b / metres;
  }
  mesh.setVerticesData(VertexBuffer.UV2Kind, second, false, 2);

  const own = new Surfacer(scene);
  const keys = Object.keys(SWATCHES);
  const materials: PBRMaterial[] = [flat];
  for (const key of keys) {
    const made = new PBRMaterial(`M_phra_phum_palette_${key.replace(",", "_")}`, scene);
    own.dress(made, SWATCHES[key].surface);
    for (const texture of [made.albedoTexture, made.bumpTexture, made.metallicTexture])
      if (texture) (texture as Texture).coordinatesIndex = 1;
    made.maxSimultaneousLights = 8;
    asset.materials.push(made);
    materials.push(made);
  }
  // Each stuff's triangles together, the flat-coloured ones first.
  const groups: number[][] = materials.map(() => []);
  for (let t = 0; t < indices.length; t += 3) {
    const which = keys.indexOf(swatchOf(indices[t])) + 1;
    groups[which].push(indices[t], indices[t + 1], indices[t + 2]);
  }
  const sorted = groups.flat();
  mesh.setIndices(sorted, points.length / 3);
  const multi = new MultiMaterial(`M_phra_phum_palette_multi`, scene);
  multi.subMaterials = materials;
  asset.multiMaterials.push(multi);
  mesh.subMeshes = [];
  const vertices = points.length / 3;
  let start = 0;
  groups.forEach((group, k) => {
    if (group.length) new SubMesh(k, 0, vertices, start, group.length, mesh);
    start += group.length;
  });
  mesh.material = multi;
}
