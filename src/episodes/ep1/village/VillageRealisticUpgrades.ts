import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { jarWareMaterial } from "@/shared/KhmerJars";
import { seededRandom } from "@/audio/synth";
import { boxUvs } from "./FuneralTextures";
import { buildSewingBox } from "./SewingBox";
import { frameStandingPhoto, layPictureOn } from "./paperPictures";
import {
  RealisticPropLibrary,
  buildRealisticBottle,
  buildRealisticBook,
  buildRealisticLotus,
  buildRealisticPeangJar,
  type BookAtlasKind,
  type BottleSilhouette,
} from "@/shared/RealisticKhmerProps";
import { villageBrandTextureUrl, type Ep1BrandKey } from "./VillageBrandLibrary";
import { refineNoodleShop, refineShopMaterials } from "./VillageShopUpgrades";

export interface VillageRealisticUpgradesResult {
  root: TransformNode;
  jarsReplaced: number;
  bottlesReplaced: number;
  booksCreated: number;
  lotusesCreated: number;
  /** World-space base position of the funeral fire pot (replaced by animated FuneralFirePot). */
  firePotBase: Vector3 | null;
  dispose: () => void;
}

interface BottlePreset {
  brand: Ep1BrandKey;
  silhouette: BottleSilhouette;
  glassHex: string;
  glassAlpha: number;
  liquidHex: string;
  liquidAlpha?: number;
  liquidFill: number;
  capHex: string;
  capMetallic?: number;
}

const HOUSEHOLD_BOTTLES: readonly BottlePreset[] = [
  {
    brand: "angkor_beer_label",
    silhouette: "longneck",
    glassHex: "#422108",
    glassAlpha: 0.74,
    liquidHex: "#6f390a",
    liquidAlpha: 0.78,
    liquidFill: 0.76,
    capHex: "#c9a038",
    capMetallic: 0.84,
  },
  {
    brand: "kampot_fish_sauce",
    silhouette: "longneck",
    glassHex: "#361808",
    glassAlpha: 0.68,
    liquidHex: "#240d04",
    liquidAlpha: 0.82,
    liquidFill: 0.8,
    capHex: "#c8241c",
  },
  {
    brand: "knife_oil_label",
    silhouette: "oilFlask",
    glassHex: "#d6d8c8",
    glassAlpha: 0.22,
    liquidHex: "#c98512",
    liquidAlpha: 0.62,
    liquidFill: 0.76,
    capHex: "#e6b822",
  },
  {
    brand: "pearl_river_vinegar",
    silhouette: "oilFlask",
    glassHex: "#c8d6ce",
    glassAlpha: 0.24,
    liquidHex: "#d4dfd4",
    liquidAlpha: 0.16,
    liquidFill: 0.78,
    capHex: "#e4e2da",
  },
  {
    brand: "erguotou_rice_wine",
    silhouette: "oilFlask",
    glassHex: "#1c5e32",
    glassAlpha: 0.48,
    liquidHex: "#c0dac8",
    liquidAlpha: 0.16,
    liquidFill: 0.74,
    capHex: "#c62420",
  },
  {
    brand: "three_crabs_sauce",
    silhouette: "longneck",
    glassHex: "#3b1b0a",
    glassAlpha: 0.72,
    liquidHex: "#2a1106",
    liquidFill: 0.82,
    capHex: "#1d7a3a",
  },
  {
    brand: "chinsu_chili_label",
    silhouette: "longneck",
    glassHex: "#8c1a12",
    glassAlpha: 0.82,
    liquidHex: "#a81810",
    liquidFill: 0.84,
    capHex: "#c82018",
  },
  {
    brand: "coca_cola_label",
    silhouette: "longneck",
    glassHex: "#2c4632",
    glassAlpha: 0.56,
    liquidHex: "#1c0e08",
    liquidFill: 0.78,
    capHex: "#c8241c",
    capMetallic: 0.75,
  },
  {
    brand: "maggi_seasoning",
    silhouette: "longneck",
    glassHex: "#28180a",
    glassAlpha: 0.8,
    liquidHex: "#1a0c04",
    liquidFill: 0.78,
    capHex: "#e8bc28",
  },
  {
    brand: "nin_jiom_bottle",
    silhouette: "apothecary",
    glassHex: "#3a2210",
    glassAlpha: 0.78,
    liquidHex: "#1e0e06",
    liquidFill: 0.75,
    capHex: "#b8241a",
  },
  {
    brand: "dettol_label",
    silhouette: "apothecary",
    glassHex: "#5c3614",
    glassAlpha: 0.72,
    liquidHex: "#8c5618",
    liquidFill: 0.7,
    capHex: "#1c6b3a",
  },
  {
    brand: "florida_water_label",
    silhouette: "tonic",
    glassHex: "#1c5e32",
    glassAlpha: 0.64,
    liquidHex: "#2e7c44",
    liquidFill: 0.76,
    capHex: "#c9a44c",
    capMetallic: 0.72,
  },
];

function hideMesh(mesh: Mesh): void {
  mesh.isVisible = false;
  mesh.isPickable = false;
  mesh.setEnabled(false);
}

function worldBox(mesh: Mesh) {
  mesh.computeWorldMatrix(true);
  return mesh.getBoundingInfo().boundingBox;
}

/**
 * Sok's painted shelves in the study, measured (m) from the model's box: its boards' tops above
 * its foot, the inside of its sides, and the front of its back panel. It stands with its back to
 * the wall at its greatest z, its front to -z; the lowest board is the floor of the bin.
 */
const SOK_SHELVES = { bin: 0.006, lower: 0.462, upper: 0.739, side: 0.036, back: 0.02 };
/** His books on the lower board, from its left: thickness and height (m), atlas and cell. */
const SOK_LOWER_ROW: readonly [number, number, BookAtlasKind, number][] = [
  [0.036, 0.205, "classicA", 2],
  [0.028, 0.196, "khmer", 7],
  [0.041, 0.212, "khmer", 12],
  [0.026, 0.188, "classicB", 1],
  [0.033, 0.201, "classicA", 6],
  [0.038, 0.209, "khmer", 11],
  [0.027, 0.182, "khmer", 0],
  [0.035, 0.204, "classicB", 5],
  [0.03, 0.193, "khmer", 10],
  [0.039, 0.21, "classicA", 15],
];
const SOK_UPPER_ROW: readonly [number, number, BookAtlasKind, number][] = [
  [0.034, 0.214, "khmer", 4],
  [0.029, 0.2, "classicB", 9],
  [0.04, 0.222, "khmer", 14],
  [0.031, 0.206, "classicA", 3],
];
/** Lying flat, from the bottom of the stack: thickness, length and depth (m), atlas and cell. */
const SOK_UPPER_STACK: readonly [number, number, number, BookAtlasKind, number][] = [
  [0.038, 0.2, 0.15, "classicA", 8],
  [0.03, 0.185, 0.14, "khmer", 13],
];
const SOK_BIN_STACK: readonly [number, number, number, BookAtlasKind, number][] = [
  [0.046, 0.29, 0.21, "khmer", 7],
  [0.042, 0.28, 0.2, "khmer", 8],
  [0.036, 0.26, 0.19, "classicB", 12],
];

/**
 * Stands Sok's books on the boards of his shelves. The level's two rows of blocks were at heights
 * the shelves have no board at, and real books in their place hung in the air in front of it (the
 * user, December 12, 2026). Returns how many were made.
 */
function fillSokShelves(
  scene: Scene,
  lib: RealisticPropLibrary,
  root: TransformNode,
  out: Mesh[],
  shelves: Mesh,
): number {
  shelves.computeWorldMatrix(true);
  const { minimumWorld: lo, maximumWorld: hi } = shelves.getBoundingInfo().boundingBox;
  const left = lo.x + SOK_SHELVES.side + 0.003;
  const right = hi.x - SOK_SHELVES.side - 0.003;
  const back = hi.z - SOK_SHELVES.back;
  let made = 0;
  const book = (
    size: readonly [thickness: number, height: number, depth: number],
    atlas: BookAtlasKind,
    cellIndex: number,
    pos: Vector3,
    rot: Vector3,
  ): void => {
    const [thickness, height, depth] = size;
    const name = `vreal_sok_book_${made++}`;
    buildRealisticBook(scene, lib, root, out, {
      name,
      thickness,
      height,
      depth,
      atlas,
      cellIndex,
      pos,
      rot,
    });
  };
  const DEPTH = 0.15;
  const STAND = new Vector3(0, Math.PI, 0);
  /** A row from the left, spines out, the last book leaning on it. */
  const row = (books: typeof SOK_LOWER_ROW, board: number, end: number): void => {
    let x = left;
    let last = 0;
    books.forEach(([thick, high, atlas, cell], i) => {
      // Pushed back by hand, never quite in line.
      const z = back - 0.008 - DEPTH / 2 - 0.006 * ((i * 3) % 4 === 1 ? 1 : 0);
      const leaning = i === books.length - 1;
      if (!leaning) {
        if (x + thick > end) return;
        book([thick, high, DEPTH], atlas, cell, new Vector3(x + thick / 2, lo.y + board, z), STAND);
        x += thick + 0.0015;
        last = high;
        return;
      }
      const tip = 0.2;
      const lift = (thick / 2) * Math.sin(tip);
      const reach = Math.min(last, high * Math.cos(tip));
      const foot = x + thick / 2 / Math.cos(tip) + (reach - lift) * Math.tan(tip) + 0.001;
      if (foot + thick / 2 > end) return;
      book(
        [thick, high, DEPTH],
        atlas,
        cell,
        new Vector3(foot, lo.y + board + lift, z),
        new Vector3(0, Math.PI, -tip),
      );
    });
  };
  /** A stack lying flat, spines out, its middle at x. */
  const stack = (books: typeof SOK_BIN_STACK, board: number, x: number, rear: number): void => {
    let y = lo.y + board;
    books.forEach(([thick, long, deep, atlas, cell], i) => {
      const turn = [0.02, -0.05, 0.06][i % 3];
      const way = new Vector3(Math.cos(turn), 0, -Math.sin(turn));
      const at = new Vector3(x, y + thick / 2, rear - SOK_BIN_STACK[0][2] / 2);
      book(
        [thick, long, deep],
        atlas,
        cell,
        at.subtractInPlace(way.scale(long / 2)),
        new Vector3(0, Math.PI + turn, Math.PI / 2),
      );
      y += thick + 0.001;
    });
  };
  row(SOK_LOWER_ROW, SOK_SHELVES.lower, right);
  row(SOK_UPPER_ROW, SOK_SHELVES.upper, right);
  stack(SOK_UPPER_STACK, SOK_SHELVES.upper, right - 0.108, back + 0.02);
  stack(SOK_BIN_STACK, SOK_SHELVES.bin, (left + right) / 2, back - 0.03);
  return made;
}

const DRAWING_TORN = "M_kanha_drawing_torn";
const DRAWING_WHOLE = "M_kanha_drawing_photoreal";

/** Spreads a picture over the whole of a mesh that was made to show only a corner of one. */
function fillSheet(mesh: Mesh): void {
  const uvs = mesh.getVerticesData("uv");
  if (!uvs) return;
  for (const axis of [0, 1]) {
    const along = Array.from(uvs).filter((_, i) => i % 2 === axis);
    const low = Math.min(...along);
    const span = Math.max(...along) - low || 1;
    for (let i = axis; i < uvs.length; i += 2) uvs[i] = (uvs[i] - low) / span;
  }
  mesh.setVerticesData("uv", uvs);
}

/** Kanha's drawing beside the altar: torn, or whole once Sora has put its missing half back. */
export function showKanhaDrawing(scene: Scene, whole: boolean): void {
  const from = whole ? DRAWING_TORN : DRAWING_WHOLE;
  const to = scene.getMaterialByName(whole ? DRAWING_WHOLE : DRAWING_TORN);
  if (!to) return;
  for (const mesh of scene.meshes) if (mesh.material?.name === from) mesh.material = to;
}

/**
 * Runs inside `ActOne.ts` `beforeBatch` BEFORE `loadArea` merges static meshes:
 *
 * 1. **Water Jars (`MAHS-IDN-COL-028-O-0002*`)**: Replaces all 11 broken crusty photogrammetry
 *    water jars (`bath_jar_0/1`, `front_water_jar_0..2`, `water_jar.002..008`) with clean,
 *    sculptural glazed Cambodian Martaban stoneware `peang` jars whose rims align flush with
 *    existing wooden lids & dippers (saving ~200K triangles!).
 * 2. **Enamelware Pots (`pot_enamel_01*`)**: Replaces the garish spiky red-flame texture on
 *    all village enamel pots (`store_shelving` pot, `bath_basin`, etc.) with clean vintage
 *    speckled dark-cobalt enamelware (`enamel_pot_clean.webp`).
 * 3. **Real Wall Calendar (`hall_calendar`)**: Upgrades the village house hall wall calendar
 *    to our crisp May 1998 Cambodian wall calendar (`cambodia_real_calendar.webp`).
 * 4. **All Lotuses (`hall_altar_review`, `hall_table_offerings`, `kanha_offering_lotus_stem`)**:
 *    Replaces crude bulbous altar/table lotuses & fixes the missing lotus buds on Kanha's shrine
 *    with 3-tier sculpted botanical pink Khmer lotuses (`ផ្កាឈូក`) seated properly inside vases.
 * 5. **All Blank & Generic Bottles**:
 *    - Replaces all 4 blank white store shelf bottles (`store_shelf_things_hp_bottle_glass`)
 *      plus `bath_things`, `dress_locked`, `dress_store` blank glass bottles, funeral table
 *      water bottles (`fu_table_water_rv_*`), Neak Ta shrine bottles, and oil pickup bottle meshes
 *      with photorealistic translucent real-branded Cambodian & non-Thai regional bottles.
 *    - Upgrades shop glass bottle materials (`M_vroad_goods_glass*`) to realistic glossy glass.
 * 6. **All Books (`wash_room_shelf`, `dress_vuthy`, `study_books`, `dress_attic`)**:
 *    - Replaces the ugly grey flat slabs (`wash_room_rv_folded_linen`) and protruding red joss
 *      sticks (`wash_room_offering_joss_stick`) on `wash_room_shelf` with ~76 real multi-part
 *      Cambodian & classic hardcover books across all 6 wooden shelf tiers!
 *    - Replaces plain untextured book/ledger blocks in Vuthy's room, Uncle Sok's study, and
 *      the attic with detailed multi-part real Cambodian books & ledgers.
 */
export function applyVillageRealisticUpgrades(
  scene: Scene,
  container: AssetContainer,
  maxLights = 8,
): VillageRealisticUpgradesResult {
  const root = new TransformNode("village_realistic_upgrades_root", scene);
  const lib = new RealisticPropLibrary(scene, "vreal", maxLights);
  const createdMeshes: Mesh[] = [];
  const swappedTextures: Texture[] = [];
  const customMats: PBRMaterial[] = [];

  let jarsReplaced = 0;
  let bottlesReplaced = 0;
  let booksCreated = 0;
  let lotusesCreated = 0;

  const findMesh = (name: string): Mesh | undefined =>
    container.meshes.find((m): m is Mesh => m instanceof Mesh && m.name === name);

  // 1. The shops' enamel pots and bottle glass (shared with the taxi ride's shops).
  swappedTextures.push(...refineShopMaterials(scene, container));

  // =========================================================================
  // 2. REAL CAMBODIAN WALL CALENDAR ON VILLAGE HOUSE `hall_calendar`
  // =========================================================================
  const hallCal = findMesh("hall_calendar");
  if (hallCal) {
    const calMat = new PBRMaterial("M_hall_calendar_real_khmer", scene);
    const calTex = new Texture(
      villageBrandTextureUrl("cambodia_real_calendar"),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    calTex.wrapU = Texture.CLAMP_ADDRESSMODE;
    calTex.wrapV = Texture.CLAMP_ADDRESSMODE;
    calTex.anisotropicFilteringLevel = 4;
    calMat.albedoTexture = calTex;
    calMat.albedoColor = new Color3(0.92, 0.9, 0.86);
    calMat.roughness = 0.84;
    calMat.metallic = 0;
    calMat.maxSimultaneousLights = maxLights;
    hallCal.material = calMat;
    swappedTextures.push(calTex);
    customMats.push(calMat);
  }

  // =========================================================================
  // 2b. PHOTOREALISTIC AGED KHMER PAPERS, DRAWINGS, PHOTO & WEATHERED JARS
  //     Replaces flat cartoon papers & jagged white alpha-fringe drawings across
  //     Episode 1 (`kanha_drawing`, `kanha_drawing_0`, `hall_tax_receipt`,
  //     `vuthy_letter`, `vuthy_ledger_page_0/1`, `land_deed`, `kanha_photo`),
  //     upgrades glossy plastic `M_jar_glaze` on Act 3 jars to weathered stoneware,
  //     and hides static duplicate `well_bucket` / `well_iron` before batching.
  // =========================================================================
  const paperBumpTex = new Texture(
    villageBrandTextureUrl("paper_fiber_n"),
    scene,
    false,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  paperBumpTex.level = 0.72;
  swappedTextures.push(paperBumpTex);

  const makeRealisticPaperMat = (
    name: string,
    brand:
      | "kanha_drawing_real"
      | "kanha_drawing_torn_real"
      | "kanha_flowers_real"
      | "old_document_real"
      | "kanha_photo_real",
  ): PBRMaterial => {
    const tex = new Texture(
      villageBrandTextureUrl(brand),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    tex.wrapU = Texture.CLAMP_ADDRESSMODE;
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    tex.anisotropicFilteringLevel = 4;
    swappedTextures.push(tex);
    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = tex;
    mat.bumpTexture = paperBumpTex;
    mat.albedoColor = new Color3(0.92, 0.9, 0.86);
    mat.roughness = 0.93;
    mat.metallic = 0;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_OPAQUE;
    mat.maxSimultaneousLights = maxLights;
    customMats.push(mat);
    return mat;
  };

  // Its right side is torn off and lies in the servants' hut (see showKanhaDrawing).
  const kanhaDrawingMat = makeRealisticPaperMat(DRAWING_TORN, "kanha_drawing_torn_real");
  kanhaDrawingMat.albedoTexture!.hasAlpha = true;
  kanhaDrawingMat.useAlphaFromAlbedoTexture = true;
  kanhaDrawingMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
  kanhaDrawingMat.alphaCutOff = 0.5;
  makeRealisticPaperMat(DRAWING_WHOLE, "kanha_drawing_real");
  // In her old room hangs another page of hers.
  const flowersMat = makeRealisticPaperMat("M_kanha_flowers_photoreal", "kanha_flowers_real");
  flowersMat.backFaceCulling = false;
  const oldDocMat = makeRealisticPaperMat("M_old_document_photoreal", "old_document_real");
  const kanhaPhotoMat = makeRealisticPaperMat("M_kanha_photo_photoreal", "kanha_photo_real");

  for (const m of container.meshes) {
    if (!(m instanceof Mesh) || m.getTotalVertices() === 0) continue;
    const mn = m.name;
    const matName = m.material?.name ?? "";
    if (mn === "kanha_drawing_0" || matName === "M_nr_kanha_drawing") {
      layPictureOn(m);
      fillSheet(m);
      m.material = flowersMat;
    } else if (mn === "kanha_drawing" || matName === "M_kanha_drawing") {
      m.material = kanhaDrawingMat;
    } else if (mn === "kanha_photo") {
      customMats.push(...frameStandingPhoto(scene, m, kanhaPhotoMat));
    } else if (
      mn === "hall_tax_receipt" ||
      mn === "vuthy_letter" ||
      mn === "vuthy_ledger_page_0" ||
      mn === "vuthy_ledger_page_1" ||
      mn === "land_deed"
    ) {
      layPictureOn(m);
      m.material = oldDocMat;
    } else if (mn === "well_bucket" || mn === "well_iron") {
      // Hide duplicate static well bucket/hook so only VillagePuzzles' animated well rig shows
      hideMesh(m);
    }
  }

  // Upgrade glossy untextured `M_jar_glaze` on Act 3 under-house jars to damp matte stoneware
  const jarGlazeMat = container.materials.find(
    (m): m is PBRMaterial => m instanceof PBRMaterial && m.name === "M_jar_glaze",
  );
  if (jarGlazeMat) {
    const glazeBc = new Texture(
      villageBrandTextureUrl("peang_glaze_bc"),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    const glazeN = new Texture(
      villageBrandTextureUrl("peang_glaze_n"),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    glazeN.level = 0.95;
    swappedTextures.push(glazeBc, glazeN);
    jarGlazeMat.albedoTexture = glazeBc;
    jarGlazeMat.bumpTexture = glazeN;
    jarGlazeMat.albedoColor = new Color3(0.76, 0.7, 0.64);
    jarGlazeMat.roughness = 0.64;
    jarGlazeMat.metallic = 0.02;
    jarGlazeMat.clearCoat.isEnabled = true;
    jarGlazeMat.clearCoat.intensity = 0.14;
    jarGlazeMat.clearCoat.roughness = 0.48;
  }

  // =========================================================================
  // 2c. PHOTOREALISTIC FABRIC, SILK, CLAY, BRASS & LACQUER MATERIAL UPGRADES
  //     Eliminates flat cartoon/blue-grey materials across the entire Village
  //     (`M_nr_linen`, `M_hp_cotton`, `M_nr_silk`, `M_clay`, `M_brass`,
  //     `M_red_lacquer`, `M_coconut`, `M_nr_warp`) with tiled WebP PBR maps!
  // =========================================================================
  const loadTiledTex = (
    brand: Parameters<typeof villageBrandTextureUrl>[0],
    uScale: number,
    vScale: number,
    isNormal = false,
  ): Texture => {
    const t = new Texture(
      villageBrandTextureUrl(brand),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    t.wrapU = Texture.WRAP_ADDRESSMODE;
    t.wrapV = Texture.WRAP_ADDRESSMODE;
    t.uScale = uScale;
    t.vScale = vScale;
    t.anisotropicFilteringLevel = 4;
    if (isNormal) t.level = 1.05;
    swappedTextures.push(t);
    return t;
  };

  /**
   * Generates triplanar box-projected UV coordinates for any container mesh bound to `mat`
   * whose GLB primitive had `TEXCOORD_0` stripped (because its original GLB material had no
   * texture). Without UVs, WebGPU samples UV (0, 0) everywhere and renders a flat solid color.
   */
  const ensureBoxProjectedUVs = (mat: PBRMaterial, metersPerTile = 0.8): void => {
    const invScale = 1 / Math.max(0.05, metersPerTile);
    const wp = new Vector3();
    const wn = new Vector3();
    for (const raw of container.meshes) {
      if (!(raw instanceof Mesh) || raw.material !== mat) continue;
      if (raw.isVerticesDataPresent(VertexBuffer.UVKind)) continue;
      const positions = raw.getVerticesData(VertexBuffer.PositionKind);
      if (!positions || positions.length < 3) continue;
      const normals = raw.getVerticesData(VertexBuffer.NormalKind);
      raw.computeWorldMatrix(true);
      const world = raw.getWorldMatrix();
      const sharedGeom = (raw.geometry?.meshes?.length ?? 0) > 1;
      const sx = sharedGeom ? Math.abs(raw.scaling.x || 1) : 1;
      const sy = sharedGeom ? Math.abs(raw.scaling.y || 1) : 1;
      const sz = sharedGeom ? Math.abs(raw.scaling.z || 1) : 1;
      const count = positions.length / 3;
      const uvs = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        if (sharedGeom) {
          wp.set(positions[i3] * sx, positions[i3 + 1] * sy, positions[i3 + 2] * sz);
        } else {
          Vector3.TransformCoordinatesFromFloatsToRef(
            positions[i3],
            positions[i3 + 1],
            positions[i3 + 2],
            world,
            wp,
          );
        }
        let ax = 0;
        let ay = 1;
        let az = 0;
        if (normals && normals.length >= i3 + 3) {
          if (sharedGeom) {
            ax = Math.abs(normals[i3]);
            ay = Math.abs(normals[i3 + 1]);
            az = Math.abs(normals[i3 + 2]);
          } else {
            Vector3.TransformNormalFromFloatsToRef(
              normals[i3],
              normals[i3 + 1],
              normals[i3 + 2],
              world,
              wn,
            );
            ax = Math.abs(wn.x);
            ay = Math.abs(wn.y);
            az = Math.abs(wn.z);
          }
        }
        if (ay >= ax && ay >= az) {
          uvs[i * 2] = wp.x * invScale;
          uvs[i * 2 + 1] = wp.z * invScale;
        } else if (ax >= az) {
          uvs[i * 2] = wp.z * invScale;
          uvs[i * 2 + 1] = wp.y * invScale;
        } else {
          uvs[i * 2] = wp.x * invScale;
          uvs[i * 2 + 1] = wp.y * invScale;
        }
      }
      raw.setVerticesData(VertexBuffer.UVKind, uvs, false);
    }
  };

  const upgradeMat = (
    name: string,
    opts: {
      bc?: Parameters<typeof villageBrandTextureUrl>[0];
      n?: Parameters<typeof villageBrandTextureUrl>[0];
      uScale?: number;
      vScale?: number;
      albedoHex?: string;
      roughness: number;
      metallic: number;
      clearCoat?: number;
      clearCoatRough?: number;
      bumpLevel?: number;
    },
  ) => {
    const mat = container.materials.find(
      (m): m is PBRMaterial => m instanceof PBRMaterial && m.name === name,
    );
    if (!mat) return;
    const us = opts.uScale ?? 1;
    const vs = opts.vScale ?? 1;
    if (opts.bc) {
      mat.albedoTexture = loadTiledTex(opts.bc, us, vs, false);
    }
    if (opts.n) {
      const nt = loadTiledTex(opts.n, us, vs, true);
      if (opts.bumpLevel !== undefined) nt.level = opts.bumpLevel;
      mat.bumpTexture = nt;
    }
    if (opts.bc || opts.n) {
      ensureBoxProjectedUVs(mat, 0.8);
    }
    // Clear any leftover ORM metallicTexture that forced metallic=1 blue-grey highlights
    mat.metallicTexture = null;
    mat.albedoColor = opts.albedoHex
      ? Color3.FromHexString(opts.albedoHex).toLinearSpace()
      : new Color3(0.94, 0.92, 0.88);
    mat.roughness = opts.roughness;
    mat.metallic = opts.metallic;
    if (opts.clearCoat && opts.clearCoat > 0) {
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = opts.clearCoat;
      mat.clearCoat.roughness = opts.clearCoatRough ?? 0.35;
    } else {
      mat.clearCoat.isEnabled = false;
    }
  };

  // Warm dusty unbleached handwoven Khmer cotton/linen (eliminates bright blue-grey cartoon sheen!)
  upgradeMat("M_nr_linen", {
    bc: "aged_cotton_linen_bc",
    n: "aged_cotton_linen_n",
    uScale: 2.5,
    vScale: 2.5,
    albedoHex: "#cfc4ae",
    roughness: 0.94,
    metallic: 0.0,
    bumpLevel: 0.9,
  });
  upgradeMat("M_hp_cotton", {
    bc: "aged_cotton_linen_bc",
    n: "aged_cotton_linen_n",
    uScale: 2.0,
    vScale: 2.0,
    albedoHex: "#c8bca6",
    roughness: 0.95,
    metallic: 0.0,
    bumpLevel: 0.85,
  });
  // Authentic Khmer Hol ikat silk weave for the rebuilt weaving loom (`ម៉ាស៊ីនត្បាញ`)
  upgradeMat("M_nr_silk", {
    bc: "khmer_hol_silk_bc",
    n: "khmer_hol_silk_n",
    uScale: 1.0,
    vScale: 1.0,
    albedoHex: "#ece4da",
    roughness: 0.58,
    metallic: 0.02,
    clearCoat: 0.12,
    clearCoatRough: 0.42,
    bumpLevel: 0.85,
  });
  // Hand-thrown fire-mottled Cambodian unglazed terracotta clay (`ក្អមទឹក`, bowls, braziers)
  upgradeMat("M_clay", {
    bc: "weathered_terracotta_bc",
    n: "weathered_terracotta_n",
    uScale: 1.0,
    vScale: 1.0,
    albedoHex: "#e6dcd2",
    roughness: 0.9,
    metallic: 0.0,
    bumpLevel: 1.25,
  });
  // Round-6 realism upgrades: eliminate ALL smooth untextured village materials!
  upgradeMat("M_rk_rattan", {
    bc: "woven_rattan_bc",
    n: "woven_rattan_n",
    uScale: 1.6,
    vScale: 1.6,
    albedoHex: "#d4c6ac",
    roughness: 0.9,
    metallic: 0.0,
    bumpLevel: 1.35,
  });
  upgradeMat("M_rk_rope", {
    bc: "hemp_rope_bc",
    n: "hemp_rope_n",
    uScale: 2.0,
    vScale: 2.0,
    albedoHex: "#c2b096",
    roughness: 0.95,
    metallic: 0.0,
    bumpLevel: 1.3,
  });
  for (const ashName of ["M_rk_ash", "M_offering_ash"]) {
    upgradeMat(ashName, {
      bc: "hearth_ash_bc",
      n: "hearth_ash_n",
      uScale: 1.5,
      vScale: 1.5,
      albedoHex: "#c8c2b8",
      roughness: 0.98,
      metallic: 0.0,
      bumpLevel: 1.35,
    });
  }
  for (const ironName of ["M_hr_cast_iron", "M_rk_iron"]) {
    upgradeMat(ironName, {
      bc: "forged_iron_bc",
      n: "forged_iron_n",
      uScale: 1.8,
      vScale: 1.8,
      albedoHex: ironName === "M_rk_iron" ? "#6e6862" : "#a2a4a8",
      roughness: 0.56,
      metallic: 0.78,
      bumpLevel: 1.15,
    });
  }
  upgradeMat("M_r6_granite", {
    bc: "carved_granite_bc",
    n: "carved_granite_n",
    uScale: 1.4,
    vScale: 1.4,
    albedoHex: "#b0aba2",
    roughness: 0.92,
    metallic: 0.0,
    bumpLevel: 1.35,
  });
  upgradeMat("M_r6_krama", {
    bc: "krama_check_red",
    n: "aged_cotton_linen_n",
    uScale: 1.0,
    vScale: 1.0,
    albedoHex: "#c2b4a4",
    roughness: 0.94,
    metallic: 0.0,
    bumpLevel: 1.0,
  });
  upgradeMat("M_r6_stoneware", {
    bc: "stoneware_bowl_bc",
    n: "stoneware_bowl_n",
    uScale: 1.0,
    vScale: 1.0,
    albedoHex: "#e0d8cc",
    roughness: 0.34,
    metallic: 0.02,
    clearCoat: 0.36,
    clearCoatRough: 0.24,
    bumpLevel: 0.85,
  });
  upgradeMat("M_r6_enamel", {
    bc: "enamel_pot_clean",
    n: "stoneware_bowl_n",
    uScale: 1.0,
    vScale: 1.0,
    albedoHex: "#c6ccd4",
    roughness: 0.3,
    metallic: 0.06,
    clearCoat: 0.48,
    clearCoatRough: 0.22,
    bumpLevel: 0.45,
  });
  const reedMat = container.materials.find(
    (m): m is PBRMaterial => m instanceof PBRMaterial && m.name === "M_reed_mat",
  );
  if (reedMat) {
    reedMat.bumpTexture = loadTiledTex("woven_rattan_n", 2.2, 2.2, true);
    reedMat.bumpTexture.level = 0.65;
    reedMat.albedoColor = Color3.FromHexString("#c8bfa4").toLinearSpace();
    reedMat.roughness = 0.88;
    reedMat.metallic = 0.0;
  }
  const winnowMat = container.materials.find(
    (m): m is PBRMaterial => m instanceof PBRMaterial && /^Traditionalbamboobasket/i.test(m.name),
  );
  if (winnowMat) {
    winnowMat.metallic = 0.0;
    winnowMat.roughness = 0.88;
    winnowMat.albedoColor = Color3.FromHexString("#c2b092").toLinearSpace();
  }
  for (const potMatName of ["Scene_-_Root.001", "Cooking_pot_lowpoly.001"]) {
    const pm = container.materials.find(
      (m): m is PBRMaterial => m instanceof PBRMaterial && m.name === potMatName,
    );
    if (pm) {
      pm.metallic = 0.0;
      pm.roughness = 0.9;
      pm.albedoColor = Color3.FromHexString("#b8a492").toLinearSpace();
    }
  }
  for (const offName of ["M_offering_char", "M_offering_marigold_dead", "M_phra_phum_beeswax"]) {
    const om = container.materials.find(
      (m): m is PBRMaterial => m instanceof PBRMaterial && m.name === offName,
    );
    if (om && !om.bumpTexture) {
      om.bumpTexture = loadTiledTex("hearth_ash_n", 2.0, 2.0, true);
      om.bumpTexture.level = 0.75;
      ensureBoxProjectedUVs(om, 0.4);
    }
  }
  // Hammered tarnished antique Khmer brass (never black mirror-chrome balls!)
  upgradeMat("M_brass", {
    bc: "aged_brass_patina_bc",
    n: "aged_brass_patina_n",
    uScale: 1.5,
    vScale: 1.5,
    albedoHex: "#e8d6b0",
    roughness: 0.48,
    metallic: 0.68,
    bumpLevel: 0.85,
  });
  // Aged Cambodian vermilion-and-black tree-sap lacquer (`ម្រ័ក្សណ៍`)
  upgradeMat("M_red_lacquer", {
    bc: "khmer_lacquer_bc",
    n: "khmer_lacquer_n",
    uScale: 1.4,
    vScale: 1.4,
    albedoHex: "#e6d8d2",
    roughness: 0.42,
    metallic: 0.0,
    clearCoat: 0.28,
    clearCoatRough: 0.32,
    bumpLevel: 0.75,
  });
  // Fibrous dark-brown aged coconut shell dipper (`ត្រឡោកដូង`) — fixes cartoon olive-green M_coconut
  upgradeMat("M_coconut", {
    bc: "khmer_terracotta_bc",
    n: "khmer_terracotta_n",
    uScale: 2.0,
    vScale: 2.0,
    albedoHex: "#5c3b22",
    roughness: 0.72,
    metallic: 0.0,
    clearCoat: 0.14,
    clearCoatRough: 0.45,
    bumpLevel: 0.9,
  });

  // Full house interior props material audit: eliminate every remaining flat untextured (NO-TEX)
  // and normal-less (BC-only) prop material in ep1_area_village.glb.
  const addNormalOnly = (
    name: string,
    nBrand: Parameters<typeof villageBrandTextureUrl>[0],
    uScale: number,
    vScale: number,
    bumpLevel: number,
    roughness?: number,
    clearCoat?: number,
  ): void => {
    const mat = container.materials.find(
      (m): m is PBRMaterial => m instanceof PBRMaterial && m.name === name,
    );
    if (!mat) return;
    if (!mat.bumpTexture) {
      const nt = loadTiledTex(nBrand, uScale, vScale, true);
      nt.level = bumpLevel;
      mat.bumpTexture = nt;
    }
    if (roughness !== undefined) mat.roughness = roughness;
    if (clearCoat !== undefined) {
      if (clearCoat > 0) {
        mat.clearCoat.isEnabled = true;
        mat.clearCoat.intensity = clearCoat;
        mat.clearCoat.roughness = 0.28;
      } else {
        mat.clearCoat.isEnabled = false;
      }
    }
  };

  // --- Wood, frames & bamboo
  upgradeMat("M_frame_wood", {
    bc: "al_rosewood_bc",
    n: "al_rosewood_n",
    uScale: 1.5,
    vScale: 1.5,
    albedoHex: "#543927",
    roughness: 0.52,
    metallic: 0.02,
    clearCoat: 0.18,
    bumpLevel: 1.0,
  });
  upgradeMat("M_fu_frame_red_gold", {
    bc: "khmer_lacquer_bc",
    n: "khmer_lacquer_n",
    uScale: 1.4,
    vScale: 1.4,
    albedoHex: "#8f2b1c",
    roughness: 0.42,
    metallic: 0.12,
    clearCoat: 0.26,
    bumpLevel: 0.9,
  });
  for (const bName of [
    "M_rv_bamboo_culm",
    "M_offering_bamboo_pin",
    "M_hall_altar_slathor_bamboo",
  ]) {
    upgradeMat(bName, {
      bc: "bamboo_culm_bc",
      n: "bamboo_culm_n",
      uScale: 1.8,
      vScale: 1.8,
      albedoHex: "#b8a074",
      roughness: 0.74,
      metallic: 0.0,
      bumpLevel: 1.15,
    });
  }
  for (const bName of ["M_rv_bamboo_node", "M_hall_altar_slathor_rib"]) {
    upgradeMat(bName, {
      bc: "bamboo_culm_bc",
      n: "bamboo_culm_n",
      uScale: 2.0,
      vScale: 2.0,
      albedoHex: "#8a7248",
      roughness: 0.78,
      metallic: 0.0,
      bumpLevel: 1.25,
    });
  }

  // --- Iron, tin, brass & gilt
  for (const iName of [
    "M_iron",
    "M_house_detail_iron_fixings.001",
    "M_rv_nail",
    "M_shrine_iron",
    "M_shrine_rust",
  ]) {
    upgradeMat(iName, {
      bc: "forged_iron_bc",
      n: "forged_iron_n",
      uScale: 1.8,
      vScale: 1.8,
      albedoHex: iName === "M_shrine_rust" ? "#6c4836" : "#66625e",
      roughness: iName === "M_shrine_rust" ? 0.78 : 0.58,
      metallic: iName === "M_shrine_rust" ? 0.42 : 0.8,
      bumpLevel: 1.2,
    });
  }
  upgradeMat("M_hr_tin_reflector", {
    bc: "brushed_steel_bc",
    n: "brushed_steel_n",
    uScale: 2.0,
    vScale: 2.0,
    albedoHex: "#a8a296",
    roughness: 0.36,
    metallic: 0.86,
    bumpLevel: 0.8,
  });
  for (const brName of [
    "M_rv_brass",
    "M_rv_brass_old",
    "M_fu_gilt_tray",
    "M_hr_gilt",
    "M_funeral_gilt.001",
    "M_hall_altar_edge",
    "M_offering_tarnished_brass",
  ]) {
    upgradeMat(brName, {
      bc: "aged_brass_patina_bc",
      n: "aged_brass_patina_n",
      uScale: 1.6,
      vScale: 1.6,
      albedoHex: brName.includes("old") || brName.includes("tarnished") ? "#b89c64" : "#d4b87a",
      roughness: brName.includes("old") || brName.includes("tarnished") ? 0.52 : 0.42,
      metallic: 0.82,
      bumpLevel: 0.95,
    });
  }

  // --- Lacquerware, porcelain, enamel & clay
  upgradeMat("M_hr_red_lacquer", {
    bc: "khmer_lacquer_bc",
    n: "khmer_lacquer_n",
    uScale: 1.4,
    vScale: 1.4,
    albedoHex: "#96261a",
    roughness: 0.34,
    metallic: 0.0,
    clearCoat: 0.34,
    bumpLevel: 0.7,
  });
  upgradeMat("M_rv_black_lacquer", {
    bc: "khmer_lacquer_bc",
    n: "khmer_lacquer_n",
    uScale: 1.4,
    vScale: 1.4,
    albedoHex: "#2b2422",
    roughness: 0.32,
    metallic: 0.04,
    clearCoat: 0.38,
    bumpLevel: 0.65,
  });
  for (const pName of ["M_hr_porcelain", "M_hp_enamel"]) {
    upgradeMat(pName, {
      bc: "al_porcelain_bc",
      n: "al_porcelain_n",
      uScale: 1.4,
      vScale: 1.4,
      albedoHex: "#dcd6ca",
      roughness: 0.26,
      metallic: 0.02,
      clearCoat: 0.4,
      bumpLevel: 0.55,
    });
  }
  for (const pName of ["M_hr_porcelain_blue", "M_hp_enamel_rim"]) {
    upgradeMat(pName, {
      bc: "al_porcelain_bc",
      n: "al_porcelain_n",
      uScale: 1.4,
      vScale: 1.4,
      albedoHex: "#2c4466",
      roughness: 0.26,
      metallic: 0.04,
      clearCoat: 0.4,
      bumpLevel: 0.55,
    });
  }
  upgradeMat("M_hall_altar_clay", {
    bc: "al_clay_bc",
    n: "al_clay_n",
    uScale: 1.4,
    vScale: 1.4,
    albedoHex: "#a86e4c",
    roughness: 0.86,
    metallic: 0.0,
    bumpLevel: 1.2,
  });
  addNormalOnly("MAHS-IDN-COL-028-O-0002.002", "jar_martaban_n", 1.0, 1.0, 1.0, 0.48, 0.22);

  // --- House fabrics, krama, hammock, rope, leather, books & sandals
  upgradeMat("M_krama", {
    bc: "krama_check_red",
    n: "aged_cotton_linen_n",
    uScale: 1.8,
    vScale: 1.8,
    albedoHex: "#c8bab0",
    roughness: 0.92,
    metallic: 0.0,
    bumpLevel: 0.95,
  });
  for (const cName of [
    "M_house_detail_hammock_cotton.001",
    "M_house_detail_hammock_hem",
    "M_cotton_dirty",
  ]) {
    upgradeMat(cName, {
      bc: "aged_cotton_linen_bc",
      n: "aged_cotton_linen_n",
      uScale: 2.2,
      vScale: 2.2,
      albedoHex: cName === "M_house_detail_hammock_hem" ? "#8a7e68" : "#b8ad98",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 0.95,
    });
  }
  upgradeMat("M_rv_black_satin", {
    bc: "al_satin_bc",
    n: "al_satin_n",
    uScale: 2.0,
    vScale: 2.0,
    albedoHex: "#282424",
    roughness: 0.56,
    metallic: 0.04,
    bumpLevel: 0.7,
  });
  for (const rName of ["M_funeral_ribbon", "M_rv_rag_red", "M_rv_rag_yellow"]) {
    upgradeMat(rName, {
      bc: "aged_cotton_linen_bc",
      n: "aged_cotton_linen_n",
      uScale: 2.0,
      vScale: 2.0,
      albedoHex: rName === "M_rv_rag_yellow" ? "#b08a3a" : "#7e201a",
      roughness: 0.88,
      metallic: 0.0,
      bumpLevel: 0.9,
    });
  }
  for (const rpName of ["M_rope", "M_hr_cord", "M_store_coir_rope", "M_rv_coir_rope"]) {
    upgradeMat(rpName, {
      bc: "hemp_rope_bc",
      n: "hemp_rope_n",
      uScale: 2.4,
      vScale: 4.0,
      albedoHex: "#9a8668",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 1.3,
    });
  }
  for (const thName of ["M_white_thread", "M_rv_red_thread", "M_hall_altar_fibre"]) {
    upgradeMat(thName, {
      bc: "prop_cotton_skein_bc",
      n: "prop_cotton_skein_n",
      uScale: 2.4,
      vScale: 2.4,
      albedoHex:
        thName === "M_rv_red_thread"
          ? "#681814"
          : thName === "M_hall_altar_fibre"
            ? "#9c8c70"
            : "#d8d0be",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 1.0,
    });
  }
  for (const lName of ["M_nr_ledger", "M_hp_book_brown", "M_sandal", "M_hp_book_red"]) {
    upgradeMat(lName, {
      bc: "prop_leather_ledger_bc",
      n: "prop_leather_ledger_n",
      uScale: 1.6,
      vScale: 1.6,
      albedoHex:
        lName === "M_hp_book_red" ? "#6c241c" : lName === "M_sandal" ? "#4e3422" : "#5c3c26",
      roughness: lName === "M_hp_book_red" ? 0.68 : 0.72,
      metallic: 0.0,
      bumpLevel: 1.0,
    });
  }
  for (const pgName of [
    "M_hp_book_pages",
    "M_old_paper",
    "M_rv_brown_paper",
    "M_house_detail_wasp_paper",
  ]) {
    upgradeMat(pgName, {
      bc: "aged_cotton_linen_bc",
      n: "paper_fiber_n",
      uScale: 1.6,
      vScale: 1.6,
      albedoHex:
        pgName === "M_rv_brown_paper"
          ? "#8e6e48"
          : pgName === "M_house_detail_wasp_paper"
            ? "#7c7260"
            : "#cbb994",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 0.8,
    });
  }

  // --- Altar & offering organic materials
  for (const aName of ["M_hall_altar_ash", "M_shrine_ash"]) {
    upgradeMat(aName, {
      bc: "al_ash_bc",
      n: "al_ash_n",
      uScale: 2.0,
      vScale: 2.0,
      albedoHex: "#b8b2a6",
      roughness: 0.98,
      metallic: 0.0,
      bumpLevel: 1.2,
    });
  }
  for (const rName of ["M_offering_rice", "M_shrine_rice", "M_shrine_rice_old"]) {
    upgradeMat(rName, {
      bc: "al_rice_bc",
      n: "al_rice_n",
      uScale: 2.5,
      vScale: 2.5,
      albedoHex: rName === "M_shrine_rice_old" ? "#b4a88c" : "#ddd4be",
      roughness: 0.88,
      metallic: 0.0,
      bumpLevel: 1.15,
    });
  }
  for (const wName of ["M_candle_wax", "M_hall_altar_wax"]) {
    upgradeMat(wName, {
      bc: "ep2_beeswax_bc",
      n: "ep2_beeswax_n",
      uScale: 1.8,
      vScale: 1.8,
      albedoHex: "#e6cfa2",
      roughness: 0.54,
      metallic: 0.0,
      clearCoat: 0.18,
      bumpLevel: 1.05,
    });
  }
  upgradeMat("M_offering_jasmine", {
    bc: "al_petal_bc",
    n: "al_petal_n",
    uScale: 2.0,
    vScale: 2.0,
    albedoHex: "#dfd8c2",
    roughness: 0.66,
    metallic: 0.0,
    bumpLevel: 0.8,
  });
  for (const lfName of ["M_betel_leaf", "M_offering_betel_leaf", "M_funeral_stem.002"]) {
    upgradeMat(lfName, {
      bc: "al_leaf_bc",
      n: "al_leaf_n",
      uScale: 1.8,
      vScale: 1.8,
      albedoHex: "#3c5828",
      roughness: 0.58,
      metallic: 0.0,
      bumpLevel: 1.0,
    });
  }
  upgradeMat("M_offering_lotus_bud", {
    bc: "al_petal_bc",
    n: "al_petal_n",
    uScale: 1.0,
    vScale: 1.0,
    albedoHex: "#f0e4e8",
    roughness: 0.46,
    metallic: 0.0,
    clearCoat: 0.16,
    bumpLevel: 0.9,
  });
  upgradeMat("M_offering_lotus_stem", {
    bc: "al_stalk_bc",
    n: "al_stalk_n",
    uScale: 2.0,
    vScale: 2.0,
    albedoHex: "#b8c4a6",
    roughness: 0.66,
    metallic: 0.0,
    bumpLevel: 1.0,
  });
  for (const arName of ["M_areca_nut", "M_hall_altar_slathor_areca"]) {
    upgradeMat(arName, {
      bc: "weathered_terracotta_bc",
      n: "weathered_terracotta_n",
      uScale: 2.4,
      vScale: 2.4,
      albedoHex: "#845834",
      roughness: 0.82,
      metallic: 0.0,
      bumpLevel: 1.1,
    });
  }
  upgradeMat("M_lime_paste", {
    bc: "hearth_ash_bc",
    n: "hearth_ash_n",
    uScale: 3.0,
    vScale: 3.0,
    albedoHex: "#e4dcc8",
    roughness: 0.9,
    metallic: 0.0,
    bumpLevel: 0.75,
  });
  for (const incName of [
    "M_incense",
    "M_incense_burnt",
    "M_hall_altar_char",
    "M_hall_altar_slathor_seam",
  ]) {
    upgradeMat(incName, {
      bc: "hearth_ash_bc",
      n: "hearth_ash_n",
      uScale: 2.4,
      vScale: 2.4,
      albedoHex: incName === "M_incense" ? "#724a2e" : "#282422",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 1.0,
    });
  }
  upgradeMat("M_straw", {
    bc: "woven_rattan_bc",
    n: "woven_rattan_n",
    uScale: 2.0,
    vScale: 2.0,
    albedoHex: "#a48c58",
    roughness: 0.94,
    metallic: 0.0,
    bumpLevel: 1.2,
  });

  // --- Normal-map relief for BC-only house fabrics, prints & organic props
  for (const fName of [
    "M_hp_pillow_embroidered",
    "M_hp_pillow_floral",
    "M_hp_pillow_gingham",
    "M_hp_pillow_triangle",
    "M_hp_mosquito_net",
    "M_rv_crocodile_flag",
    "M_rv_front_banner_mara",
    "M_rv_front_banner_nirvana",
  ]) {
    addNormalOnly(fName, "aged_cotton_linen_n", 3.0, 3.0, 0.72);
  }
  for (const pName of [
    "M_dress_cards",
    "M_family_prints",
    "M_house_papers",
    "M_house_print_house",
    "M_hp_ledger_page",
    "M_hp_news_page",
    "M_nr_kanha_colour",
    "M_nr_print_posters",
    "M_rv_photo_sok_blue",
  ]) {
    addNormalOnly(pName, "paper_fiber_n", 2.0, 2.0, 0.55);
  }
  for (const brName of ["wooden_broom_bristles", "M_offering_joss_stick", "M_r7_incense_red"]) {
    addNormalOnly(brName, "woven_rattan_n", 2.0, 2.0, 0.75);
  }
  for (const orgName of [
    "M_offering_coconut_skin",
    "M_offering_banana_skin",
    "M_offering_dry_banana_leaf",
  ]) {
    addNormalOnly(orgName, "al_leaf_n", 2.0, 2.0, 0.75);
  }

  // --- Deep audit pass: remaining yard shrines, spirit house, funeral misc, paddy & roadside shop goods
  upgradeMat("M_neakta_rusted_iron", {
    bc: "forged_iron_bc",
    n: "forged_iron_n",
    uScale: 1.8,
    vScale: 1.8,
    albedoHex: "#6a4432",
    roughness: 0.78,
    metallic: 0.55,
    bumpLevel: 1.25,
  });
  for (const crName of ["M_neakta_coir_string", "M_sp_twine"]) {
    upgradeMat(crName, {
      bc: "hemp_rope_bc",
      n: "hemp_rope_n",
      uScale: 2.6,
      vScale: 3.4,
      albedoHex: "#8d7858",
      roughness: 0.95,
      metallic: 0.0,
      bumpLevel: 1.3,
    });
  }
  upgradeMat("M_sp_white_thread", {
    bc: "prop_cotton_skein_bc",
    n: "prop_cotton_skein_n",
    uScale: 2.4,
    vScale: 2.4,
    albedoHex: "#d6cebc",
    roughness: 0.95,
    metallic: 0.0,
    bumpLevel: 1.0,
  });
  for (const prName of ["M_sp_old_porcelain", "M_vroad_porcelain"]) {
    upgradeMat(prName, {
      bc: "al_porcelain_bc",
      n: "al_porcelain_n",
      uScale: 1.5,
      vScale: 1.5,
      albedoHex: "#d0c8bc",
      roughness: 0.32,
      metallic: 0.02,
      clearCoat: 0.34,
      bumpLevel: 0.65,
    });
  }
  upgradeMat("M_sp_moss", {
    bc: "al_leaf_bc",
    n: "al_leaf_n",
    uScale: 2.4,
    vScale: 2.4,
    albedoHex: "#3c4e28",
    roughness: 0.94,
    metallic: 0.0,
    bumpLevel: 1.2,
  });
  upgradeMat("M_sp_feather", {
    bc: "aged_cotton_linen_bc",
    n: "aged_cotton_linen_n",
    uScale: 2.5,
    vScale: 2.5,
    albedoHex: "#8a7e6e",
    roughness: 0.88,
    metallic: 0.0,
    bumpLevel: 0.85,
  });
  for (const bnName of [
    "M_sp_rotten_banana",
    "M_offering_banana_crown",
    "M_rv_banana_stem",
    "M_rv_banana_stem_cut",
  ]) {
    upgradeMat(bnName, {
      bc: "al_stalk_bc",
      n: "al_stalk_n",
      uScale: 1.8,
      vScale: 1.8,
      albedoHex: bnName === "M_sp_rotten_banana" ? "#6a5834" : "#5c6838",
      roughness: 0.82,
      metallic: 0.0,
      bumpLevel: 1.05,
    });
  }
  upgradeMat("M_well_cloth_red", {
    bc: "aged_cotton_linen_bc",
    n: "aged_cotton_linen_n",
    uScale: 2.4,
    vScale: 2.4,
    albedoHex: "#7c1e18",
    roughness: 0.92,
    metallic: 0.0,
    bumpLevel: 0.95,
  });
  upgradeMat("M_rk_slate", {
    bc: "carved_granite_bc",
    n: "carved_granite_n",
    uScale: 1.6,
    vScale: 1.6,
    albedoHex: "#52504c",
    roughness: 0.88,
    metallic: 0.0,
    bumpLevel: 1.2,
  });
  upgradeMat("M_fu_wire", {
    bc: "forged_iron_bc",
    n: "forged_iron_n",
    uScale: 2.0,
    vScale: 2.0,
    albedoHex: "#3c3a38",
    roughness: 0.62,
    metallic: 0.78,
    bumpLevel: 1.0,
  });
  upgradeMat("M_funeral_flower_heart.002", {
    bc: "prop_marigold_petal_bc",
    n: "prop_marigold_petal_n",
    uScale: 2.0,
    vScale: 2.0,
    albedoHex: "#a86418",
    roughness: 0.82,
    metallic: 0.0,
    bumpLevel: 1.0,
  });
  upgradeMat("M_rv_bottle_cap", {
    bc: "brushed_steel_bc",
    n: "brushed_steel_n",
    uScale: 2.0,
    vScale: 2.0,
    albedoHex: "#9a241c",
    roughness: 0.42,
    metallic: 0.35,
    bumpLevel: 0.6,
  });
  upgradeMat("M_rv_bottle_label", {
    bc: "aged_cotton_linen_bc",
    n: "paper_fiber_n",
    uScale: 1.5,
    vScale: 1.5,
    albedoHex: "#d4cbb8",
    roughness: 0.85,
    metallic: 0.0,
    bumpLevel: 0.6,
  });
  for (const pdName of ["M_paddy_sheaf_grain", "M_paddy_straw_stalk", "M_paddy_straw_wisp"]) {
    upgradeMat(pdName, {
      bc: "woven_rattan_bc",
      n: "woven_rattan_n",
      uScale: 2.0,
      vScale: 2.0,
      albedoHex: pdName === "M_paddy_sheaf_grain" ? "#b89c5a" : "#9c844c",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 1.15,
    });
  }
  upgradeMat("M_rv_cable", {
    bc: "prop_dark_iron_bc",
    n: "prop_dark_iron_n",
    uScale: 2.0,
    vScale: 2.0,
    albedoHex: "#242220",
    roughness: 0.68,
    metallic: 0.12,
    bumpLevel: 0.8,
  });
  upgradeMat("M_rv_tape", {
    bc: "aged_cotton_linen_bc",
    n: "aged_cotton_linen_n",
    uScale: 2.0,
    vScale: 2.0,
    albedoHex: "#9c9484",
    roughness: 0.86,
    metallic: 0.0,
    bumpLevel: 0.65,
  });

  // Polish remaining glass bottles/vessels (preserve existing alpha & tint)
  for (const gName of [
    "M_fu_red_glass",
    "M_bottle_glass",
    "M_hp_bottle_glass",
    "M_neakta_bottle_glass",
    "M_nr_glass",
    "M_rv_pet_bottle",
    "M_rv_rice_wine_bottle",
  ]) {
    const gm = container.materials.find(
      (m): m is PBRMaterial => m instanceof PBRMaterial && m.name === gName,
    );
    if (!gm) continue;
    gm.roughness = gName === "M_rv_pet_bottle" ? 0.14 : 0.09;
    gm.clearCoat.isEnabled = true;
    gm.clearCoat.intensity = gName === "M_rv_pet_bottle" ? 0.55 : 0.68;
    gm.clearCoat.roughness = 0.08;
  }

  // Vertex-colored roadside shop goods (COLOR_0, no TEXCOORD_0): keep albedo null so vertex colors stay intact!
  const addBumpToVertexColor = (
    name: string,
    nBrand: Parameters<typeof villageBrandTextureUrl>[0],
    level: number,
    roughness: number,
    metallic: number,
    clearCoat = 0,
  ): void => {
    const mat = container.materials.find(
      (m): m is PBRMaterial => m instanceof PBRMaterial && m.name === name,
    );
    if (!mat) return;
    const nt = loadTiledTex(nBrand, 2.0, 2.0, true);
    nt.level = level;
    mat.bumpTexture = nt;
    ensureBoxProjectedUVs(mat, 0.35);
    mat.roughness = roughness;
    mat.metallic = metallic;
    if (clearCoat > 0) {
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = clearCoat;
      mat.clearCoat.roughness = 0.22;
    }
  };
  addBumpToVertexColor("M_vroad_goods_metal", "brushed_steel_n", 0.55, 0.36, 0.82);
  addBumpToVertexColor("M_vroad_goods_gloss", "stoneware_bowl_n", 0.35, 0.28, 0.04, 0.42);
  addBumpToVertexColor("M_vroad_goods_matte", "paper_fiber_n", 0.55, 0.86, 0.0);

  // Remaining BC-only materials: add normal micro-relief while preserving existing textures
  for (const fName of [
    "M_sp_doll_cloth",
    "M_sp_doll_face",
    "M_vroad_shop_hol_silk",
    "M_vroad_shop_krama",
  ]) {
    addNormalOnly(fName, "aged_cotton_linen_n", 2.5, 2.5, 0.72);
  }
  for (const pName of [
    "M_sp_talisman",
    "M_vroad_shop_news",
    "M_vroad_goods_labels",
    "M_vroad_khmer_posters",
  ]) {
    addNormalOnly(pName, "paper_fiber_n", 2.0, 2.0, 0.55);
  }
  for (const wName of [
    "M_vroad_shop_kantel",
    "M_vf_paddy_grain",
    "M_vf_straw_stack",
    "M_paddy_rice_full",
  ]) {
    addNormalOnly(wName, "woven_rattan_n", 2.2, 2.2, 0.8);
  }
  for (const flName of ["M_flora_banana_clump_Stem.001", "M_flora_sugar_palm_Material_54"]) {
    addNormalOnly(flName, "al_stalk_n", 2.0, 2.0, 0.75);
  }

  // Replace the two broken-bevel boxy placeholder sacks inside the downstairs yard ox cart
  // (`yard_cart_real_rattan` + their two flat rope end-cap discs in `yard_cart_real_rope`) with
  // real photo-scanned burlap rice sacks (`lambert1.001`) matching `fs_ox_cart_real`.
  const yardCartRattan = findMesh("yard_cart_real_rattan");
  const sackDonor =
    findMesh("r6_ox_cart_sack_0") ?? findMesh("wash_room_sack_2") ?? findMesh("rice_sack.004");
  if (yardCartRattan && sackDonor) {
    yardCartRattan.computeWorldMatrix(true);
    const rb = yardCartRattan.getBoundingInfo().boundingBox;
    const rMin = rb.minimumWorld.clone();
    const rMax = rb.maximumWorld.clone();
    const deckTop = rMin.y;

    // Hide the broken-bevel boxy placeholder sacks (`yard_cart_real_rattan` holds only these 2 blocks).
    yardCartRattan.isVisible = false;
    yardCartRattan.isPickable = false;
    yardCartRattan.setEnabled(false);

    // Strip only the two flat rope tie-end discs that sat on the faces of those two placeholder blocks
    // (preserving the coiled rope at y <= deckTop + 0.045, rail lashings at outer X, and yoke lashing).
    const yardCartRope = findMesh("yard_cart_real_rope");
    if (yardCartRope) {
      const positions = yardCartRope.getVerticesData(VertexBuffer.PositionKind);
      const indices = yardCartRope.getIndices();
      if (positions && indices && indices.length >= 3) {
        yardCartRope.computeWorldMatrix(true);
        const rw = yardCartRope.getWorldMatrix();
        const wp = new Vector3();
        const kept: number[] = [];
        for (let i = 0; i < indices.length; i += 3) {
          const i0 = indices[i] * 3;
          const i1 = indices[i + 1] * 3;
          const i2 = indices[i + 2] * 3;
          const cx = (positions[i0] + positions[i1] + positions[i2]) / 3;
          const cy = (positions[i0 + 1] + positions[i1 + 1] + positions[i2 + 1]) / 3;
          const cz = (positions[i0 + 2] + positions[i1 + 2] + positions[i2 + 2]) / 3;
          Vector3.TransformCoordinatesFromFloatsToRef(cx, cy, cz, rw, wp);
          const isSackEndDisc =
            wp.x >= rMin.x - 0.05 &&
            wp.x <= rMax.x + 0.05 &&
            wp.y >= deckTop + 0.055 &&
            wp.y <= rMax.y + 0.02 &&
            wp.z >= rMin.z - 0.05 &&
            wp.z <= rMax.z + 0.05;
          if (!isSackEndDisc) {
            kept.push(indices[i], indices[i + 1], indices[i + 2]);
          }
        }
        if (kept.length !== indices.length) {
          yardCartRope.setIndices(kept);
        }
      }
    }

    // Place two photorealistic photo-scanned burlap rice sacks lying naturally on their broad
    // bellies on the cart planks (r6_ox_cart_sack_0's thinnest axis is X, so rotZ = PI/2 lays
    // the sack flat on its broad face with zero upright corner perch).
    const midX = (rMin.x + rMax.x) * 0.5;
    const midZ = (rMin.z + rMax.z) * 0.5;
    const sackSpecs = [
      {
        name: "yard_cart_real_sack_0",
        x: midX - 0.24,
        z: midZ + 0.06,
        rotX: 0.08,
        rotY: Math.PI * 0.5 + 0.18,
        rotZ: Math.PI * 0.5,
        scaleMul: 1.12,
      },
      {
        name: "yard_cart_real_sack_1",
        x: midX + 0.23,
        z: midZ - 0.04,
        rotX: -0.06,
        rotY: Math.PI * 0.5 - 0.24,
        rotZ: -Math.PI * 0.5,
        scaleMul: 1.08,
      },
    ];
    sackDonor.computeWorldMatrix(true);
    const donorWorldScale = new Vector3();
    sackDonor.getWorldMatrix().decompose(donorWorldScale);
    const negZ = sackDonor.getWorldMatrix().determinant() < 0 ? -1 : 1;
    for (const spec of sackSpecs) {
      const clone = sackDonor.clone(spec.name, null);
      if (!clone) continue;
      clone.parent = null;
      clone.rotationQuaternion = null;
      clone.rotation.set(spec.rotX, spec.rotY, spec.rotZ);
      clone.scaling.set(
        Math.abs(donorWorldScale.x || 1) * spec.scaleMul * 0.9,
        Math.abs(donorWorldScale.y || 1) * spec.scaleMul * 1.12,
        Math.abs(donorWorldScale.z || 1) * spec.scaleMul * 1.05 * negZ,
      );
      clone.position.set(spec.x, deckTop + 0.3, spec.z);
      clone.computeWorldMatrix(true);
      const minY = clone.getBoundingInfo().boundingBox.minimumWorld.y;
      clone.position.y += deckTop - minY - 0.012;
      clone.computeWorldMatrix(true);
      clone.isVisible = true;
      clone.isPickable = false;
      clone.setEnabled(true);
      container.meshes.push(clone);
    }
  }

  // Image 8 (round 3): Photorealistic weathered Cambodian stoneware/cement texture + normal map
  // on the 3 giant outdoor shower jars (`back_shower_jars_body`) at the back of the house!
  const backShowerJars = findMesh("back_shower_jars_body");
  if (backShowerJars) {
    // The same raw stoneware as the village's other unglazed jars, salt bloom and all.
    backShowerJars.material = jarWareMaterial(scene, "stone", maxLights);
  }

  // Image 3 (round 3): Sculpted realistic weathered ceramic oval soap dish + ivory bath soap bar
  // cleanly seated on the bathroom shelf (`-7.835, 3.745, -31.045`), covering the old cartoon dish.
  const bathShelfPresent = container.meshes.some(
    (m) => m.name === "bath_things_hr_dark_teak" || m.name === "bath_things_offering_coconut_skin",
  );
  if (bathShelfPresent) {
    const dishMat = new PBRMaterial("M_bath_soap_dish_ceramic", scene);
    dishMat.albedoTexture = loadTiledTex("stoneware_bowl_bc", 1.2, 1.2, false);
    const dishN = loadTiledTex("stoneware_bowl_n", 1.2, 1.2, true);
    dishN.level = 0.8;
    dishMat.bumpTexture = dishN;
    dishMat.albedoColor = Color3.FromHexString("#8a8378").toLinearSpace();
    dishMat.roughness = 0.42;
    dishMat.metallic = 0.04;
    dishMat.clearCoat.isEnabled = true;
    dishMat.clearCoat.intensity = 0.25;
    dishMat.clearCoat.roughness = 0.35;
    dishMat.maxSimultaneousLights = maxLights;

    const soapMat = new PBRMaterial("M_bath_soap_bar_real", scene);
    const soapN = loadTiledTex("aged_cotton_linen_n", 2.0, 2.0, true);
    soapN.level = 0.35;
    soapMat.bumpTexture = soapN;
    soapMat.albedoColor = Color3.FromHexString("#dfd2bc").toLinearSpace();
    soapMat.roughness = 0.58;
    soapMat.metallic = 0.0;
    soapMat.subSurface.isTranslucencyEnabled = false;
    soapMat.maxSimultaneousLights = maxLights;
    customMats.push(dishMat, soapMat);

    const dish = CreateLathe(
      "vreal_bath_soap_dish",
      {
        shape: [
          new Vector3(0.0, 0.0),
          new Vector3(0.036, 0.0),
          new Vector3(0.046, 0.008),
          new Vector3(0.052, 0.017),
          new Vector3(0.048, 0.018),
          new Vector3(0.041, 0.009),
          new Vector3(0.028, 0.005),
          new Vector3(0.0, 0.005),
        ],
        tessellation: 22,
        closed: true,
      },
      scene,
    );
    dish.position.set(-7.835, 3.742, -31.045);
    dish.scaling.set(0.76, 1.0, 1.24);
    dish.material = dishMat;
    dish.parent = root;
    createdMeshes.push(dish);

    // Sculpted beveled ivory bath soap bar resting inside the ceramic dish
    const soap = CreateSphere(
      "vreal_bath_soap_bar",
      { diameterX: 0.056, diameterY: 0.024, diameterZ: 0.082, segments: 14 },
      scene,
    );
    soap.position.set(-7.835, 3.761, -31.045);
    soap.rotation.y = 0.14;
    soap.material = soapMat;
    soap.parent = root;
    createdMeshes.push(soap);
  }

  // Mak Yey's sewing box (`interact_sewing_box`): its plain level model makes way for the
  // lacquered box and its things on the lid (SewingBox.ts).
  const sewMeshes = container.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh &&
      m.getTotalVertices() > 0 &&
      /^sewing_box_(mesh|fittings|spool)/.test(m.name),
  );
  if (sewMeshes.length > 0) {
    const sewParent = (sewMeshes[0].parent as TransformNode | null) ?? root;
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const sm of sewMeshes) {
      const b = worldBox(sm);
      min.minimizeInPlace(b.minimumWorld);
      max.maximizeInPlace(b.maximumWorld);
      hideMesh(sm);
    }
    const cx = (min.x + max.x) * 0.5;
    const cz = (min.z + max.z) * 0.5;
    const baseY = min.y;

    const sewRoot = new TransformNode("vreal_sewing_box_root", scene);
    sewRoot.parent = sewParent;
    sewRoot.setAbsolutePosition(new Vector3(cx, baseY, cz));
    container.transformNodes.push(sewRoot);

    buildSewingBox(scene, sewRoot, maxLights);

    const mergedSew = mergeRigidHierarchy(sewRoot, { pickable: true });
    for (const sp of mergedSew) container.meshes.push(sp);
  }

  // =========================================================================
  // 2c. REAL TRANSLUCENT GLASS KHMER BOTTLES ON OUTDOOR BAMBOO BED (`yard_kre`)
  //     Bamboo slat top y = 0.464; paired with Khmer household goods in VillageKhmerProps.
  // =========================================================================
  buildRealisticBottle(scene, lib, root, createdMeshes, {
    name: "vreal_kre_vital_water",
    brand: "vital_water_label",
    silhouette: "waterPet",
    glassHex: "#d8eaf2",
    glassAlpha: 0.34,
    glassRoughness: 0.09,
    liquidHex: "#b8d6e4",
    liquidFill: 0.78,
    capHex: "#1c5ea8",
    capMetallic: 0.1,
    height: 0.225,
    radius: 0.032,
    pos: new Vector3(5.82, 0.464, 0.72),
    rotY: -0.4,
  });
  bottlesReplaced++;

  for (const [idx, bx, bz, yaw, fill] of [
    [0, 5.76, 1.18, 0.32, 0.68],
    [1, 5.94, 1.32, -0.55, 0.85],
  ] as const) {
    buildRealisticBottle(scene, lib, root, createdMeshes, {
      name: `vreal_kre_angkor_beer_${idx}`,
      brand: "angkor_beer_label",
      silhouette: "longneck",
      glassHex: "#5c2f0c",
      glassAlpha: 0.64,
      glassRoughness: 0.08,
      liquidHex: "#8c4a12",
      liquidFill: fill,
      capHex: "#c99b2c",
      capMetallic: 0.78,
      height: 0.255,
      radius: 0.035,
      pos: new Vector3(bx, 0.464, bz),
      rotY: yaw,
    });
    bottlesReplaced++;
  }

  // =========================================================================
  // 3. REPLACE ALL 11 BROKEN CRUSTY WATER JARS (`MAHS-IDN-COL-028-O-0002*`)
  // =========================================================================
  const jarMeshes = container.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh &&
      m.isVisible &&
      m.getTotalVertices() > 0 &&
      /MAHS-IDN-COL-028-O-0002/i.test(m.material?.name ?? ""),
  );
  jarMeshes.forEach((jar, idx) => {
    const box = worldBox(jar);
    const maxR = Math.max(box.extendSizeWorld.x, box.extendSizeWorld.z);
    // Slightly refine radius to 94% of noisy shard bbox so smooth stoneware sits cleanly inside colliders
    buildRealisticPeangJar(scene, lib, root, createdMeshes, {
      name: `vreal_peang_${jar.name}_${idx}`,
      x: box.centerWorld.x,
      z: box.centerWorld.z,
      minY: box.minimumWorld.y,
      maxY: box.maximumWorld.y,
      maxRadius: maxR * 0.94,
      rotY: idx * 1.15,
      withWater: true,
    });
    hideMesh(jar);
    jarsReplaced++;
  });

  // =========================================================================
  // 4. PHOTOREALISTIC BOTANICAL PINK LOTUSES (`hall_altar`, `hall_table`, `kanha`)
  // =========================================================================
  // A. Upstairs hall altar: nobody has changed its lotuses, and HallAltar.ts makes them dead.
  const altarStem = findMesh("hall_altar_review_offering_lotus_stem");
  const altarBud = findMesh("hall_altar_review_offering_lotus_bud");
  if (altarStem) {
    hideMesh(altarStem);
    if (altarBud) hideMesh(altarBud);
  }

  // B. Hall side table brass vase (Image 9 bottom-left poking lotus bug — properly seated!)
  const tableVase = findMesh("hall_table_vase");
  const tableStem = findMesh("hall_table_offerings_offering_lotus_stem");
  const tableBud = findMesh("hall_table_offerings_offering_lotus_bud");
  if (tableVase || tableStem) {
    const vbox = tableVase ? worldBox(tableVase) : worldBox(tableStem!);
    const mouthY = tableVase ? vbox.maximumWorld.y : vbox.minimumWorld.y + 0.045;
    const vx = vbox.centerWorld.x;
    const vz = vbox.centerWorld.z;
    const specs = [
      { dx: -0.012, dz: -0.008, h: 0.105, scale: 0.86, rot: new Vector3(0.08, 0.3, 0.12) },
      { dx: 0.018, dz: 0.01, h: 0.082, scale: 0.78, rot: new Vector3(-0.1, 2.1, -0.16) },
    ];
    specs.forEach((sp, k) => {
      buildRealisticLotus(scene, lib, root, createdMeshes, {
        name: `vreal_hall_table_lotus_${k}`,
        budPos: new Vector3(vx + sp.dx, mouthY + sp.h, vz + sp.dz),
        stemStart: new Vector3(vx, mouthY - 0.035, vz),
        scale: sp.scale,
        rot: sp.rot,
        style: k === 0 ? "halfOpen" : "bud",
      });
      lotusesCreated++;
    });
    if (tableStem) hideMesh(tableStem);
    if (tableBud) hideMesh(tableBud);
  }

  // C. Kanha's shrine: anchor natural lotus buds cleanly inside the rebuilt brass offering vase
  //    (`r6_kanha_vase`, Poly Haven `brass_vase_03`) or fallback to legacy `kanha_offering_lotus_stem`.
  const kanhaVase = findMesh("r6_kanha_vase");
  const kanhaStem = findMesh("kanha_offering_lotus_stem");
  if (kanhaVase || kanhaStem) {
    const kbox = worldBox(kanhaVase ?? kanhaStem!);
    const kx = kbox.centerWorld.x;
    const kz = kbox.centerWorld.z;
    const mouthY = kanhaVase ? kbox.maximumWorld.y - 0.008 : kbox.minimumWorld.y;
    const specs = [
      { dx: -0.014, dz: -0.006, h: 0.135, scale: 0.86, rot: new Vector3(0.06, 0.4, 0.14) },
      { dx: 0.016, dz: 0.01, h: 0.108, scale: 0.78, rot: new Vector3(-0.12, 2.4, -0.15) },
    ];
    specs.forEach((sp, k) => {
      buildRealisticLotus(scene, lib, root, createdMeshes, {
        name: `vreal_kanha_lotus_${k}`,
        budPos: new Vector3(kx + sp.dx, mouthY + sp.h, kz + sp.dz),
        stemStart: new Vector3(kx, mouthY - 0.032, kz),
        scale: sp.scale,
        rot: sp.rot,
        style: k === 0 ? "halfOpen" : "bud",
      });
      lotusesCreated++;
    });
    if (kanhaStem) hideMesh(kanhaStem);
  }

  // D. Yay Mey's rebuilt wall-shelf chased antique-brass lotus vase (`r6_yaymey_vase`, Poly Haven `brass_vase_03`)
  //    Populates the exact vase mouth with 3 sculpted botanical pink Khmer lotus buds & stems!
  const ymVase = findMesh("r6_yaymey_vase") ?? findMesh("r6_yaymey_props_M_brass");
  if (ymVase) {
    const vbox = ymVase.name === "r6_yaymey_vase" ? worldBox(ymVase) : null;
    const mouthY = vbox ? vbox.maximumWorld.y - 0.006 : 4.342;
    const vx = vbox ? vbox.centerWorld.x : 5.81;
    const vz = vbox ? vbox.centerWorld.z : -14.42;
    const ymSpecs: readonly {
      dx: number;
      dz: number;
      h: number;
      scale: number;
      rot: Vector3;
      style: "bud" | "halfOpen";
    }[] = [
      {
        dx: -0.015,
        dz: -0.004,
        h: 0.155,
        scale: 0.94,
        rot: new Vector3(0.06, 0.3, 0.1),
        style: "halfOpen",
      },
      {
        dx: -0.042,
        dz: 0.022,
        h: 0.125,
        scale: 0.84,
        rot: new Vector3(-0.1, 2.1, 0.2),
        style: "bud",
      },
      {
        dx: -0.036,
        dz: -0.024,
        h: 0.105,
        scale: 0.78,
        rot: new Vector3(0.14, -1.6, 0.18),
        style: "bud",
      },
    ];
    ymSpecs.forEach((sp, k) => {
      buildRealisticLotus(scene, lib, root, createdMeshes, {
        name: `vreal_yaymey_lotus_${k}`,
        budPos: new Vector3(vx + sp.dx, mouthY + sp.h, vz + sp.dz),
        stemStart: new Vector3(vx, mouthY - 0.04, vz),
        scale: sp.scale,
        rot: sp.rot,
        style: sp.style,
      });
      lotusesCreated++;
    });
  }

  // =========================================================================
  // 5. REPLACE ALL BLANK / UNBRANDED BOTTLES WITH REAL-BRANDED MULTI-PART BOTTLES
  // =========================================================================
  const replaceBottleRow = (
    meshName: string,
    count: number,
    brandIndices: readonly number[],
    heights: readonly number[],
    radius = 0.033,
    yawBase = Math.PI,
  ) => {
    const m = findMesh(meshName);
    if (!m) return;
    const box = worldBox(m);
    const minY = box.minimumWorld.y;
    const zMid = box.centerWorld.z;
    const xStart = count === 1 ? box.centerWorld.x : box.minimumWorld.x + radius * 1.15;
    const xEnd = count === 1 ? box.centerWorld.x : box.maximumWorld.x - radius * 1.15;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const bx = xStart + (xEnd - xStart) * t;
      const bz = zMid + (i % 2 === 0 ? -0.008 : 0.009);
      const preset =
        HOUSEHOLD_BOTTLES[brandIndices[i % brandIndices.length] % HOUSEHOLD_BOTTLES.length];
      buildRealisticBottle(scene, lib, root, createdMeshes, {
        name: `vreal_btl_${meshName}_${i}`,
        ...preset,
        height: heights[i % heights.length],
        radius,
        pos: new Vector3(bx, minY, bz),
        rotY: yawBase + (((i * 37) % 10) - 5) * 0.06,
      });
      bottlesReplaced++;
    }
    hideMesh(m);
  };

  // A. Image 11: 4 blank white frosted bottles on store_shelving -> Angkor Beer, Kampot Fish Sauce, Knife Oil, Pearl River Vinegar
  replaceBottleRow(
    "store_shelf_things_hp_bottle_glass",
    4,
    [0, 1, 2, 3],
    [0.245, 0.272, 0.238, 0.268],
    0.033,
    0,
  );
  // B. Bathroom shelf single blank bottle -> Florida Water green cologne
  replaceBottleRow("bath_things_hp_bottle_glass", 1, [11], [0.185], 0.028, Math.PI * 0.5);
  // C. Locked room table 5 blank bottles
  replaceBottleRow(
    "dress_locked_hp_bottle_glass",
    5,
    [0, 4, 9, 10, 7],
    [0.235, 0.215, 0.195, 0.22, 0.23],
    0.031,
    0,
  );
  // D. Store room floor 6 blank bottles
  replaceBottleRow(
    "dress_store_hp_bottle_glass",
    6,
    [0, 1, 5, 2, 6, 8],
    [0.265, 0.285, 0.25, 0.275, 0.24, 0.258],
    0.034,
    0,
  );

  // E. The funeral table's plastic water bottles are gone: Sok's water is in a brass bowl
  //    (FuneralProps.ts).
  for (const part of [
    "fu_table_water_rv_pet_bottle",
    "fu_table_water_rv_bottle_water",
    "fu_table_water_rv_bottle_label",
    "fu_table_water_rv_bottle_cap",
  ]) {
    const pm = findMesh(part);
    if (pm) hideMesh(pm);
  }

  // F. Neak Ta roadside shrine: its rice-wine bottle is gone (bananas lie there now,
  //    ShrineOfferings.ts); the beer bottle at its far end stays, branded.
  for (const part of ["neakta_review_rv_rice_wine_bottle", "neakta_review_rv_rice_wine"]) {
    const pm = findMesh(part);
    if (pm) hideMesh(pm);
  }
  replaceBottleRow("neakta_shrine_neakta_bottle_glass", 1, [0], [0.248], 0.033, -Math.PI * 0.4);

  // G. Oil pickup bottles (`oil_*_mesh` — multi-primitive glTF meshes split into `_primitive0/1`!
  //    Replace EVERY blank green bottle with a distinct authentic realistic glass bottle while
  //    preserving `interact_oil_*` pickability!)
  const oilBottleSpecs: readonly {
    oilName: string;
    brand: Ep1BrandKey;
    silhouette: BottleSilhouette;
    glassHex: string;
    glassAlpha: number;
    liquidHex: string;
    capHex: string;
    capMetallic: number;
    rotY: number;
  }[] = [
    {
      oilName: "oil_hall_mesh",
      brand: "caltex_kerosene",
      silhouette: "oilFlask",
      glassHex: "#cfd4b8",
      glassAlpha: 0.44,
      liquidHex: "#c99628",
      capHex: "#b82218",
      capMetallic: 0.2,
      rotY: Math.PI * 0.5 + 0.15,
    },
    {
      oilName: "oil_kitchen_mesh",
      brand: "knife_oil_label",
      silhouette: "oilFlask",
      glassHex: "#d6cfa4",
      glassAlpha: 0.42,
      liquidHex: "#c48e1a",
      capHex: "#b82218",
      capMetallic: 0.15,
      rotY: 0.25,
    },
    {
      oilName: "oil_shed_1_mesh",
      brand: "angkor_beer_label",
      silhouette: "longneck",
      glassHex: "#5c2f0c",
      glassAlpha: 0.64,
      liquidHex: "#8c5616",
      capHex: "#b89030",
      capMetallic: 0.78,
      rotY: -0.3,
    },
    {
      oilName: "oil_shed_2_mesh",
      brand: "pearl_river_vinegar",
      silhouette: "longneck",
      glassHex: "#3a2210",
      glassAlpha: 0.68,
      liquidHex: "#6e4216",
      capHex: "#9e1c18",
      capMetallic: 0.25,
      rotY: 0.55,
    },
    {
      oilName: "oil_tent_mesh",
      brand: "erguotou_rice_wine",
      silhouette: "tonic",
      glassHex: "#c8dcc6",
      glassAlpha: 0.36,
      liquidHex: "#c2922a",
      capHex: "#a8241c",
      capMetallic: 0.4,
      rotY: -0.2,
    },
  ];

  for (const spec of oilBottleSpecs) {
    const parts = container.meshes.filter(
      (m): m is Mesh =>
        m instanceof Mesh &&
        m.getTotalVertices() > 0 &&
        (m.name === spec.oilName || m.name.startsWith(`${spec.oilName}_primitive`)),
    );
    if (parts.length === 0) continue;
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    let parentNode: TransformNode | null = null;
    for (const pm of parts) {
      const b = worldBox(pm);
      min.minimizeInPlace(b.minimumWorld);
      max.maximizeInPlace(b.maximumWorld);
      if (!parentNode && pm.parent) {
        // Multi-primitive glTF meshes sit under a wrapper TransformNode whose parent is `interact_oil_*`
        const p = pm.parent as TransformNode;
        parentNode = (p.name === spec.oilName && p.parent ? p.parent : p) as TransformNode;
      }
      hideMesh(pm);
    }
    if (!parentNode) continue;
    const pickupParts: Mesh[] = [];
    const oilModel = buildRealisticBottle(scene, lib, parentNode, pickupParts, {
      name: `vreal_${spec.oilName}`,
      brand: spec.brand,
      silhouette: spec.silhouette,
      glassHex: spec.glassHex,
      glassAlpha: spec.glassAlpha,
      glassRoughness: 0.09,
      liquidHex: spec.liquidHex,
      liquidFill: 0.84,
      capHex: spec.capHex,
      capMetallic: spec.capMetallic,
      height: Math.max(0.21, max.y - min.y),
      radius: 0.036,
      pos: Vector3.Zero(),
      rotY: spec.rotY,
    });
    oilModel.setAbsolutePosition(new Vector3((min.x + max.x) * 0.5, min.y, (min.z + max.z) * 0.5));
    for (const pm of pickupParts) {
      pm.isPickable = true; // Keep interactable pickup raycast working!
      container.meshes.push(pm);
    }
    container.transformNodes.push(oilModel);
    bottlesReplaced++;
  }

  // =========================================================================
  // 6. REAL DETAILED CAMBODIAN & CLASSIC BOOKS ACROSS VILLAGE HOUSE
  // =========================================================================
  const rand = seededRandom(199805);
  const atlases: readonly BookAtlasKind[] = ["khmer", "khmer", "classicA", "classicB"];

  // A. Image 13: `wash_room_shelf` — replace ugly grey flat slabs & protruding red joss sticks
  //    with a rich 6-tier library of real multi-part Cambodian & classic hardcover books!
  const washShelf = findMesh("wash_room_shelf");
  if (washShelf) {
    for (const ugly of [
      "wash_room_rv_folded_linen",
      "wash_room_rv_brown_paper",
      "wash_room_offering_joss_stick",
      "wash_room_rv_red_thread",
    ]) {
      const m = findMesh(ugly);
      if (m) hideMesh(m);
    }

    const sb = worldBox(washShelf);
    // Exact 6 shelf surface offsets above wash_room_shelf base (verified against GLB vertices)
    const shelfTiers: readonly { dy: number; maxH: number; mode: "standing" | "mixed" }[] = [
      { dy: 0.108, maxH: 0.215, mode: "mixed" },
      { dy: 0.392, maxH: 0.212, mode: "standing" },
      { dy: 0.672, maxH: 0.216, mode: "mixed" },
      { dy: 0.96, maxH: 0.24, mode: "standing" },
      { dy: 1.276, maxH: 0.285, mode: "mixed" },
      { dy: 1.666, maxH: 0.29, mode: "standing" },
    ];

    // Shelf back is at maxX (+2.92), open front faces -X (+2.339).
    // Align book spines facing -X (rotY = -Math.PI/2) neatly recessed inside the front edge!
    const spineFaceX = sb.minimumWorld.x + 0.125;
    const zMin = sb.minimumWorld.z + 0.085;
    const zMax = sb.maximumWorld.z - 0.085;
    let bookId = 0;

    for (let ti = 0; ti < shelfTiers.length; ti++) {
      const tier = shelfTiers[ti];
      const shelfY = sb.minimumWorld.y + tier.dy;
      let cursorZ = zMin;

      // On mixed shelves, place a neat horizontal stack of 3–4 classic books on one end
      if (tier.mode === "mixed" && ti % 2 === 0) {
        let stackY = shelfY;
        const stackCount = 3 + (ti === 4 ? 1 : 0);
        const stackCenterZ = cursorZ + 0.125;
        for (let s = 0; s < stackCount; s++) {
          const bt = 0.026 + rand() * 0.014;
          const bh = 0.195 + rand() * 0.035;
          const bd = 0.145 + rand() * 0.025;
          const atlas = atlases[bookId % atlases.length];
          const cell = (bookId * 5 + ti * 3 + s) % 16;
          // Lying book: rotate -PI/2 around Z so local +X (front cover) faces +Y (up!),
          // and rotY = -PI/2 so spine faces -X (outward from shelf!).
          // When rotated around Z by +PI/2, local X in [-bt/2..bt/2] becomes Y in [-bt/2..bt/2],
          // local Y in [0..bh] becomes -X! So place pos.x at spineFaceX + bd/2 + 0.02 and center properly:
          const bNode = buildRealisticBook(scene, lib, root, createdMeshes, {
            name: `vreal_ws_stack_${bookId++}`,
            thickness: bt,
            height: bh,
            depth: bd,
            atlas,
            cellIndex: cell,
            pos: new Vector3(
              spineFaceX + bd * 0.5 + 0.02,
              stackY + bt * 0.5,
              stackCenterZ + (rand() - 0.5) * 0.016,
            ),
            rot: new Vector3(Math.PI * 0.5, -Math.PI * 0.5 + (rand() - 0.5) * 0.12, Math.PI * 0.5),
          });
          // Re-center the lying book along local Y (height) since origin was at bottom edge of standing book
          bNode.position.z -= bh * 0.5;
          // Shift back onto stackCenterZ cleanly
          bNode.position.z = stackCenterZ - bh * 0.5 + (rand() - 0.5) * 0.014;
          // Actually simplest zero-ambiguity horizontal book: place pos at (x, stackY + bt/2, z) with rot = (0, -PI/2, PI/2)
          // Wait: in Babylon Euler YXZ order: rotZ=PI/2 turns local Y->-X, local X->+Y!
          // Then rotY=-PI/2 turns local +Z->-X (spine outward!) and local -X->-Z (height along -Z)!
          // Let's keep horizontal book orientation super clean using rotZ = Math.PI/2, rotY = -Math.PI/2:
          // Local Y (0..bh) goes along -Z! So setting pos.z = stackCenterZ + bh*0.5 centers the book at stackCenterZ!
          bNode.rotation.set(0, -Math.PI * 0.5 + (rand() - 0.5) * 0.1, Math.PI * 0.5);
          bNode.position.set(
            spineFaceX + bd * 0.5 + 0.03,
            stackY + bt * 0.5,
            stackCenterZ + bh * 0.5,
          );
          stackY += bt + 0.001;
          booksCreated++;
        }
        cursorZ += 0.285;
      }

      // Standing row of varied real books filling the shelf cleanly with organic height/thickness rhythm
      while (cursorZ < zMax - 0.05) {
        // Occasional tiny realistic gap between book clusters
        if (rand() < 0.08 && cursorZ > zMin + 0.18 && cursorZ < zMax - 0.22) {
          cursorZ += 0.045;
        }
        const bt = 0.024 + rand() * 0.024;
        if (cursorZ + bt > zMax) break;
        const bh = Math.min(tier.maxH, Math.max(0.165, tier.maxH * (0.76 + rand() * 0.22)));
        const bd = 0.155 + rand() * 0.042;
        const atlas = atlases[bookId % atlases.length];
        const cell = (bookId * 7 + ti * 5) % 16;

        // Slight natural lean on the very last book of a cluster if space remains
        const isLast = cursorZ + bt + 0.06 > zMax;
        const tilt = isLast && rand() < 0.55 ? 0.14 : (rand() - 0.5) * 0.03;

        // Standing book: rotY = -Math.PI/2 points spine (+Z) directly outward (-X),
        // thickness (local X) runs along +Z!
        buildRealisticBook(scene, lib, root, createdMeshes, {
          name: `vreal_ws_book_${bookId++}`,
          thickness: bt,
          height: bh,
          depth: bd,
          atlas,
          cellIndex: cell,
          pos: new Vector3(
            spineFaceX + bd * 0.5 + (rand() - 0.5) * 0.014,
            shelfY + bt * 0.5 * Math.abs(Math.sin(tilt)),
            cursorZ + bt * 0.5 + (tilt > 0.05 ? 0.015 : 0),
          ),
          rot: new Vector3(0, -Math.PI * 0.5, tilt),
        });
        cursorZ += bt + 0.003;
        booksCreated++;
      }
    }
  }

  // B. Replace flat untextured book rows in Vuthy's bedroom & Uncle Sok's study
  const replaceBookRow = (
    meshNames: readonly string[],
    spineFacesPosZ: boolean,
    atlasBias: BookAtlasKind,
  ) => {
    const found = meshNames.map(findMesh).filter((m): m is Mesh => !!m);
    if (!found.length) return;
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const m of found) {
      const b = worldBox(m);
      min.minimizeInPlace(b.minimumWorld);
      max.maximizeInPlace(b.maximumWorld);
      hideMesh(m);
    }
    const spanX = max.x - min.x;
    const shelfY = min.y;
    const midZ = (min.z + max.z) * 0.5;
    const maxH = Math.min(0.26, Math.max(0.18, max.y - min.y));
    const depth = Math.min(0.19, Math.max(0.14, max.z - min.z));
    let x = min.x + 0.01;
    let i = 0;
    while (x < max.x - 0.035) {
      const bt = 0.025 + rand() * 0.02;
      if (x + bt > max.x) break;
      const bh = maxH * (0.8 + rand() * 0.18);
      buildRealisticBook(scene, lib, root, createdMeshes, {
        name: `vreal_row_${meshNames[0]}_${i}`,
        thickness: bt,
        height: bh,
        depth,
        atlas: i % 3 === 0 ? "classicA" : atlasBias,
        cellIndex: (i * 5 + 2) % 16,
        pos: new Vector3(x + bt * 0.5, shelfY, midZ),
        rot: new Vector3(0, spineFacesPosZ ? 0 : Math.PI, 0),
      });
      x += bt + 0.003;
      i++;
      booksCreated++;
    }
    if (spanX < 0.05) return;
  };

  replaceBookRow(
    [
      "dress_vuthy_hp_book_brown",
      "dress_vuthy_hp_book_red",
      "dress_vuthy_hp_book_pages",
      "dress_vuthy_nr_ledger",
    ],
    true,
    "khmer",
  );

  // Sok's painted shelves: his books stand on its boards, between its sides.
  for (const name of ["study_books_nr_ledger", "study_books_hp_ledger_page"]) {
    const blocks = findMesh(name);
    if (blocks) hideMesh(blocks);
  }
  const sokShelves = findMesh("painted_wooden_shelves");
  if (sokShelves) booksCreated += fillSokShelves(scene, lib, root, createdMeshes, sokShelves);

  // C. Attic ledger stack (`dress_attic_nr_ledger`) -> 3 detailed antique Khmer ledgers stacked neatly
  const atticLedgers = findMesh("dress_attic_nr_ledger");
  if (atticLedgers) {
    const ab = worldBox(atticLedgers);
    let sy = ab.minimumWorld.y;
    for (let k = 0; k < 3; k++) {
      const bt = 0.048;
      buildRealisticBook(scene, lib, root, createdMeshes, {
        name: `vreal_attic_ledger_${k}`,
        thickness: bt,
        height: 0.28,
        depth: 0.22,
        atlas: "khmer",
        cellIndex: 7 + k,
        pos: new Vector3(ab.centerWorld.x + (k - 1) * 0.03, sy + bt * 0.5, ab.centerWorld.z + 0.14),
        rot: new Vector3(0, -Math.PI * 0.5 + (k - 1) * 0.14, Math.PI * 0.5),
      });
      sy += bt + 0.002;
      booksCreated++;
    }
    hideMesh(atticLedgers);
  }

  // 7. The noodle shop's bowls and veranda (shared with the taxi ride's shops).
  const noodle = refineNoodleShop(scene, container, root, maxLights);
  createdMeshes.push(...noodle.meshes);
  swappedTextures.push(...noodle.textures);
  if (noodle.material) customMats.push(noodle.material);

  // =========================================================================
  // 8. CEREMONIAL FUNERAL OFFERING TABLE REBUILD (Image 6):
  //    Replaces the jagged, torn blue-grey cloth-sim `fu_table_cloth` & crude
  //    white leg boxes with a handcrafted dark-teak altar frame, smoothly
  //    tailored ivory Khmer linen tablecloth (zero tearing/clipping), antique
  //    gold hem border trim, and ceremonial Khmer Hol silk center runner!
  // =========================================================================
  const fuTableTop = findMesh("fu_table_top");
  if (fuTableTop) {
    const tb = worldBox(fuTableTop);
    const cx = tb.centerWorld.x;
    const cz = tb.centerWorld.z;
    const topY = tb.maximumWorld.y;
    const halfW = (tb.maximumWorld.x - tb.minimumWorld.x) * 0.5;
    const halfD = (tb.maximumWorld.z - tb.minimumWorld.z) * 0.5;
    let floorY = 0.02;
    for (const m of container.meshes) {
      if (!(m instanceof Mesh)) continue;
      if (/^fu_table_(cloth|top|leg_)/.test(m.name)) {
        if (/^fu_table_leg_/.test(m.name)) {
          floorY = Math.min(floorY, worldBox(m).minimumWorld.y);
        }
        hideMesh(m);
      }
    }
    const matFloorY = Math.max(0.015, floorY + 0.025);
    const hemY = matFloorY + 0.07;

    const makeTablePbr = (
      name: string,
      bcId: Parameters<typeof villageBrandTextureUrl>[0],
      nId: Parameters<typeof villageBrandTextureUrl>[0],
      hex: string,
      roughness: number,
      metallic: number,
      uScale: number,
      vScale: number,
      bumpLevel = 0.9,
      doubleSided = false,
    ): PBRMaterial => {
      const mat = new PBRMaterial(name, scene);
      const bc = new Texture(
        villageBrandTextureUrl(bcId),
        scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      bc.wrapU = Texture.WRAP_ADDRESSMODE;
      bc.wrapV = Texture.WRAP_ADDRESSMODE;
      bc.uScale = uScale;
      bc.vScale = vScale;
      bc.anisotropicFilteringLevel = 4;
      const nt = new Texture(
        villageBrandTextureUrl(nId),
        scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      nt.wrapU = Texture.WRAP_ADDRESSMODE;
      nt.wrapV = Texture.WRAP_ADDRESSMODE;
      nt.uScale = uScale;
      nt.vScale = vScale;
      nt.level = bumpLevel;
      mat.albedoTexture = bc;
      mat.bumpTexture = nt;
      mat.albedoColor = Color3.FromHexString(hex).toLinearSpace();
      mat.roughness = roughness;
      mat.metallic = metallic;
      mat.maxSimultaneousLights = maxLights;
      if (doubleSided) {
        mat.backFaceCulling = false;
        mat.twoSidedLighting = true;
      }
      swappedTextures.push(bc, nt);
      customMats.push(mat);
      return mat;
    };

    const teakMat = makeTablePbr(
      "M_vreal_fu_table_teak",
      "prop_teak_aged_bc",
      "prop_teak_aged_n",
      "#4d3322",
      0.64,
      0.02,
      2,
      2,
      1.1,
    );
    const brassFootMat = makeTablePbr(
      "M_vreal_fu_table_brass",
      "aged_brass_patina_bc",
      "aged_brass_patina_n",
      "#b6924a",
      0.38,
      0.78,
      1,
      1,
      0.7,
    );
    const linenMat = makeTablePbr(
      "M_vreal_fu_table_linen",
      "fu_cotton_bc",
      "fu_cotton_n",
      "#ece2cd",
      0.9,
      0.0,
      1,
      1,
      1,
      true,
    );
    const goldTrimMat = makeTablePbr(
      "M_vreal_fu_table_gold_trim",
      "aged_cotton_linen_bc",
      "aged_cotton_linen_n",
      "#c89d46",
      0.62,
      0.24,
      8.0,
      1.0,
      0.9,
      true,
    );
    const silkRunnerMat = makeTablePbr(
      "M_vreal_fu_table_silk_runner",
      "khmer_hol_silk_bc",
      "khmer_hol_silk_n",
      "#8b2c22",
      0.66,
      0.08,
      1.6,
      3.6,
      0.95,
      true,
    );

    // A. Solid dark-teak wooden altar frame (legs, brass ferrules, and lower stretchers)
    const legH = topY - matFloorY - 0.02;
    const legX = halfW - 0.065;
    const legZ = halfD - 0.055;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = CreateBox(
          `vreal_fu_table_leg_${sx}_${sz}`,
          { width: 0.05, height: legH, depth: 0.05 },
          scene,
        );
        leg.parent = root;
        leg.position.set(cx + sx * legX, matFloorY + legH * 0.5, cz + sz * legZ);
        leg.material = teakMat;
        leg.isPickable = false;
        createdMeshes.push(leg);

        const ferrule = CreateBox(
          `vreal_fu_table_ferrule_${sx}_${sz}`,
          { width: 0.054, height: 0.042, depth: 0.054 },
          scene,
        );
        ferrule.parent = root;
        ferrule.position.set(cx + sx * legX, matFloorY + 0.021, cz + sz * legZ);
        ferrule.material = brassFootMat;
        ferrule.isPickable = false;
        createdMeshes.push(ferrule);
      }
    }
    // Perimeter lower wood stretchers peeking cleanly just below the linen hem
    const stretcherY = matFloorY + 0.055;
    for (const sz of [-1, 1]) {
      const rail = CreateBox(
        `vreal_fu_table_stretcher_x_${sz}`,
        { width: legX * 2, height: 0.028, depth: 0.028 },
        scene,
      );
      rail.parent = root;
      rail.position.set(cx, stretcherY, cz + sz * legZ);
      rail.material = teakMat;
      rail.isPickable = false;
      createdMeshes.push(rail);
    }
    for (const sx of [-1, 1]) {
      const rail = CreateBox(
        `vreal_fu_table_stretcher_z_${sx}`,
        { width: 0.028, height: 0.028, depth: legZ * 2 },
        scene,
      );
      rail.parent = root;
      rail.position.set(cx + sx * legX, stretcherY, cz);
      rail.material = teakMat;
      rail.isPickable = false;
      createdMeshes.push(rail);
    }

    // B. Sculpted continuous ceremonial ivory linen tablecloth (flat top + rounded edge bevel +
    //    smooth tailored pleated skirt hanging cleanly to `hemY` — ZERO torn cloth-sim corners!)
    const nPerim = 96;
    const rc = 0.038;
    const flatHX = halfW - rc;
    const flatHZ = halfD - rc;
    // Sample a rounded-rectangle perimeter cleanly with outward normals & corner weight
    interface PerimPt {
      px: number;
      pz: number;
      nx: number;
      nz: number;
      u: number;
      cornerWeight: number;
    }
    const perim: PerimPt[] = [];
    const segLens = [flatHX * 2, Math.PI * 0.5 * rc, flatHZ * 2, Math.PI * 0.5 * rc];
    const totalPerim = (segLens[0] + segLens[1] + segLens[2] + segLens[3]) * 2;
    for (let i = 0; i < nPerim; i++) {
      let s = (i / nPerim) * totalPerim;
      let px = 0;
      let pz = 0;
      let nx = 0;
      let nz = 0;
      let cornerWeight = 0;
      // Walk 4 edges + 4 quarter-circle corners clockwise around +Y
      const segs: readonly [number, (t: number) => void][] = [
        [
          flatHX * 2,
          (t) => {
            px = -flatHX + t * flatHX * 2;
            pz = halfD;
            nx = 0;
            nz = 1;
          },
        ],
        [
          Math.PI * 0.5 * rc,
          (t) => {
            const a = t * Math.PI * 0.5;
            nx = Math.sin(a);
            nz = Math.cos(a);
            px = flatHX + nx * rc;
            pz = flatHZ + nz * rc;
            cornerWeight = Math.sin(t * Math.PI);
          },
        ],
        [
          flatHZ * 2,
          (t) => {
            px = halfW;
            pz = flatHZ - t * flatHZ * 2;
            nx = 1;
            nz = 0;
          },
        ],
        [
          Math.PI * 0.5 * rc,
          (t) => {
            const a = t * Math.PI * 0.5;
            nx = Math.cos(a);
            nz = -Math.sin(a);
            px = flatHX + nx * rc;
            pz = -flatHZ + nz * rc;
            cornerWeight = Math.sin(t * Math.PI);
          },
        ],
        [
          flatHX * 2,
          (t) => {
            px = flatHX - t * flatHX * 2;
            pz = -halfD;
            nx = 0;
            nz = -1;
          },
        ],
        [
          Math.PI * 0.5 * rc,
          (t) => {
            const a = t * Math.PI * 0.5;
            nx = -Math.sin(a);
            nz = -Math.cos(a);
            px = -flatHX + nx * rc;
            pz = -flatHZ + nz * rc;
            cornerWeight = Math.sin(t * Math.PI);
          },
        ],
        [
          flatHZ * 2,
          (t) => {
            px = -halfW;
            pz = -flatHZ + t * flatHZ * 2;
            nx = -1;
            nz = 0;
          },
        ],
        [
          Math.PI * 0.5 * rc,
          (t) => {
            const a = t * Math.PI * 0.5;
            nx = -Math.cos(a);
            nz = Math.sin(a);
            px = -flatHX + nx * rc;
            pz = flatHZ + nz * rc;
            cornerWeight = Math.sin(t * Math.PI);
          },
        ],
      ];
      for (let k = 0; k < segs.length; k++) {
        const [len, fn] = segs[k];
        if (s <= len || k === segs.length - 1) {
          fn(Math.max(0, Math.min(1, s / Math.max(1e-5, len))));
          break;
        }
        s -= len;
      }
      perim.push({ px, pz, nx, nz, u: i / nPerim, cornerWeight });
    }

    const bevelR = 0.017;
    const clothTopY = topY - 0.0008;
    const skirtTopY = clothTopY - bevelR;
    const skirtH = skirtTopY - hemY;
    // Rings: 0 = top inner edge, 1..4 = smooth rounded overhang bevel, 5..16 = draped vertical skirt
    const skirtSteps = 12;
    const ringCount = 5 + skirtSteps;
    const clothPos: number[] = [];
    const clothUvs: number[] = [];
    const clothIdx: number[] = [];

    // Vertex 0: center of flat tabletop
    clothPos.push(cx, clothTopY, cz);
    clothUvs.push(0.5, 0.5);

    const evalRingPt = (
      p: PerimPt,
      rIdx: number,
      radialBias = 0,
    ): [number, number, number, number] => {
      if (rIdx <= 4) {
        const ang = (rIdx / 4) * Math.PI * 0.5;
        const out = Math.sin(ang) * bevelR + radialBias;
        const y = clothTopY - (1 - Math.cos(ang)) * bevelR;
        const vCoord = (rIdx / 4) * 0.08;
        return [cx + p.px + p.nx * out, y, cz + p.pz + p.nz * out, vCoord];
      }
      const v = (rIdx - 4) / skirtSteps;
      const y = skirtTopY - v * skirtH;
      // Smooth tailored linen ripples + gentle gravity flare (dampened cleanly at mitered corners)
      const wave =
        (Math.sin(p.u * Math.PI * 2 * 14) * 0.0055 + Math.cos(p.u * Math.PI * 2 * 22) * 0.0024) *
        (1 - p.cornerWeight * 0.55);
      const flare = 0.008 * v * v + p.cornerWeight * 0.014 * v * v;
      const out = bevelR + (wave * Math.pow(v, 1.25) + flare) + radialBias;
      return [cx + p.px + p.nx * out, y, cz + p.pz + p.nz * out, 0.08 + v * 0.92];
    };

    for (let r = 0; r < ringCount; r++) {
      for (let i = 0; i <= nPerim; i++) {
        const p = perim[i % nPerim];
        const [x, y, z, vCoord] = evalRingPt(p, r, 0);
        clothPos.push(x, y, z);
        clothUvs.push(i / nPerim, vCoord);
      }
    }
    const stride = nPerim + 1;
    // Fan triangles for flat tabletop (ring 0) — outward +Y normal in Babylon left-handed coords
    for (let i = 0; i < nPerim; i++) {
      clothIdx.push(0, 1 + i + 1, 1 + i);
    }
    // Quad strips down bevel and skirt — outward radial normals
    for (let r = 0; r < ringCount - 1; r++) {
      const rowA = 1 + r * stride;
      const rowB = 1 + (r + 1) * stride;
      for (let i = 0; i < nPerim; i++) {
        const a = rowA + i;
        const b = rowA + i + 1;
        const c = rowB + i;
        const d = rowB + i + 1;
        clothIdx.push(a, b, c, b, d, c);
      }
    }
    const clothNorms: number[] = [];
    VertexData.ComputeNormals(clothPos, clothIdx, clothNorms);
    const clothVd = new VertexData();
    clothVd.positions = clothPos;
    clothVd.indices = clothIdx;
    clothVd.normals = clothNorms;
    clothVd.uvs = clothUvs;
    const clothMesh = new Mesh("vreal_fu_table_cloth", scene);
    clothVd.applyToMesh(clothMesh);
    // The rings' own coordinates fan out across the top: lay the weave straight instead.
    boxUvs(clothMesh, 0.8);
    clothMesh.parent = root;
    clothMesh.material = linenMat;
    clothMesh.isPickable = false;
    createdMeshes.push(clothMesh);

    // C. Woven antique-gold brocade hem trim band hugging the lower skirt border (rings 14..16)
    const trimPos: number[] = [];
    const trimUvs: number[] = [];
    const trimIdx: number[] = [];
    const trimStart = ringCount - 3;
    for (let r = trimStart; r < ringCount; r++) {
      for (let i = 0; i <= nPerim; i++) {
        const p = perim[i % nPerim];
        const [x, y, z] = evalRingPt(p, r, 0.0022);
        trimPos.push(x, y, z);
        trimUvs.push(i / nPerim, (r - trimStart) / 2);
      }
    }
    for (let r = 0; r < 2; r++) {
      const rowA = r * stride;
      const rowB = (r + 1) * stride;
      for (let i = 0; i < nPerim; i++) {
        const a = rowA + i;
        const b = rowA + i + 1;
        const c = rowB + i;
        const d = rowB + i + 1;
        trimIdx.push(a, b, c, b, d, c);
      }
    }
    const trimNorms: number[] = [];
    VertexData.ComputeNormals(trimPos, trimIdx, trimNorms);
    const trimVd = new VertexData();
    trimVd.positions = trimPos;
    trimVd.indices = trimIdx;
    trimVd.normals = trimNorms;
    trimVd.uvs = trimUvs;
    const trimMesh = new Mesh("vreal_fu_table_gold_trim", scene);
    trimVd.applyToMesh(trimMesh);
    trimMesh.parent = root;
    trimMesh.material = goldTrimMat;
    trimMesh.isPickable = false;
    createdMeshes.push(trimMesh);

    // D. Ceremonial Khmer Hol silk center runner draped cleanly over the front & back edges
    //    (kept narrow and crisp so it frames the offerings without overlapping Act II blood handprints)
    const runnerHalfW = 0.135;
    const runnerDropY = Math.max(hemY + 0.16, skirtTopY - 0.19);
    const runnerOut = bevelR + 0.011;
    const runnerPts: readonly [number, number][] = [
      [-(halfD + runnerOut + 0.004), runnerDropY],
      [-(halfD + runnerOut + 0.001), (skirtTopY + runnerDropY) * 0.5],
      [-(halfD + bevelR + 0.006), skirtTopY],
      [-(halfD + bevelR * 0.72 + 0.003), clothTopY - bevelR * 0.25 + 0.002],
      [-halfD + 0.005, clothTopY + 0.0018],
      [0, clothTopY + 0.0018],
      [halfD - 0.005, clothTopY + 0.0018],
      [halfD + bevelR * 0.72 + 0.003, clothTopY - bevelR * 0.25 + 0.002],
      [halfD + bevelR + 0.006, skirtTopY],
      [halfD + runnerOut + 0.001, (skirtTopY + runnerDropY) * 0.5],
      [halfD + runnerOut + 0.004, runnerDropY],
    ];
    const runPos: number[] = [];
    const runUvs: number[] = [];
    const runIdx: number[] = [];
    for (let j = 0; j < runnerPts.length; j++) {
      const [dz, py] = runnerPts[j];
      const v = j / (runnerPts.length - 1);
      for (let ix = 0; ix <= 6; ix++) {
        const u = ix / 6;
        const px = cx - runnerHalfW + u * runnerHalfW * 2;
        runPos.push(px, py, cz + dz);
        runUvs.push(u, v);
      }
    }
    for (let j = 0; j < runnerPts.length - 1; j++) {
      for (let ix = 0; ix < 6; ix++) {
        const a = j * 7 + ix;
        const b = a + 1;
        const c = (j + 1) * 7 + ix;
        const d = c + 1;
        runIdx.push(a, b, c, b, d, c);
      }
    }
    const runNorms: number[] = [];
    VertexData.ComputeNormals(runPos, runIdx, runNorms);
    const runVd = new VertexData();
    runVd.positions = runPos;
    runVd.indices = runIdx;
    runVd.normals = runNorms;
    runVd.uvs = runUvs;
    const runnerMesh = new Mesh("vreal_fu_table_silk_runner", scene);
    runVd.applyToMesh(runnerMesh);
    runnerMesh.parent = root;
    runnerMesh.material = silkRunnerMat;
    runnerMesh.isPickable = false;
    createdMeshes.push(runnerMesh);
  }

  // =========================================================================
  // 9. CAPTURE & HIDE STATIC CARTOON FUNERAL FIRE POT (`fu_fire_pot_*`, `fu_fire_flames`)
  //    Replaced at runtime by our detailed, animated `FuneralFirePot` inside `FuneralRoom`.
  // =========================================================================
  let firePotBase: Vector3 | null = null;
  for (const m of container.meshes) {
    if (!(m instanceof Mesh)) continue;
    if (/^fu_fire_pot/.test(m.name)) {
      const fb = worldBox(m);
      if (!firePotBase) {
        firePotBase = new Vector3(fb.centerWorld.x, fb.minimumWorld.y, fb.centerWorld.z);
      }
      hideMesh(m);
    } else if (/^fu_fire_flames/.test(m.name)) {
      hideMesh(m);
    }
  }

  // Push all newly created static meshes into `container.meshes` so `loadArea`'s `batchStatics`
  // automatically merges them into optimal spatial batches by material!
  for (const m of createdMeshes) {
    m.computeWorldMatrix(true);
    m.setParent(null);
    container.meshes.push(m);
  }

  console.info(
    `[VillageRealisticUpgrades] ${jarsReplaced} peang jars, ${bottlesReplaced} real bottles, ${booksCreated} real books, ${lotusesCreated} botanical lotuses upgraded`,
  );

  return {
    root,
    jarsReplaced,
    bottlesReplaced,
    booksCreated,
    lotusesCreated,
    firePotBase,
    dispose: () => {
      root.dispose();
      for (const m of customMats) m.dispose(false, false);
      for (const t of swappedTextures) t.dispose();
      lib.dispose();
    },
  };
}
