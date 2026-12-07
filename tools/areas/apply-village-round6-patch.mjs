#!/usr/bin/env node
/**
 * Optimizes (KTX2 ETC1S/UASTC + Meshopt) and applies `/tmp/village_round6_patch.glb`
 * (from `export-village-round6-patch.py`) onto `public/assets/ep1/ep1_area_village.glb`:
 *
 *  1. Preserves Havok-verified attic stair, stairwell, and loom colliders.
 *  2. Adds grounded photorealistic ward offering stations (`ward_altar_*`, `ward_solved_*`).
 *  3. Replaces small-house exterior stilt bracing & under-house props (`r5_kitchen_ext*`,
 *     `r5_servants_ext*`, `r5_barn_ext*`) — zero floating rings, real scans & Poly Haven props.
 *  4. Replaces Servants' Hut (`r4_servants*`, `r6_servants*`) with cloth-simulated krama,
 *     real Poly Haven tableware, scanned water jar/stove/pot, and real crate under torn drawing.
 *  5. Replaces Kitchen House (`r4_kitchen*`, `r6_kitchen*`, flat ash & clipping stove stones)
 *     with real ash bed, soot-blackened scanned hearth stones, real Caltex `oil_tin`,
 *     `tree_stump_01` butcher block, forged Khmer cleaver, dark-granite mortar, rafters & rack.
 *  6. Replaces Yay Mey's Room (`r4_yaymey*`, `r6_yaymey*`, legacy chest/vase/shelf/cloth)
 *     with real carved `gallinera_table` cabinet, `brass_diya_lantern`, dark-teak shrine shelf,
 *     `brass_vase_03`, `brass_pot_02`, `chinese_tea_table`, `tea_set_01`, `wicker_basket_02`,
 *     and cloth-simulated Hol silk shawl.
 *  7. Replaces remaining cartoon `hp_pillow_triangle` peg cloths & upgrades toolshed workbench.
 *
 * Usage:
 *   node tools/areas/apply-village-round6-patch.mjs public/assets/ep1/ep1_area_village.glb /tmp/village_round6_patch.glb
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, statSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { copyToDocument, prune, unpartition } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const [villagePath, patchPath] = process.argv.slice(2);
if (!villagePath || !patchPath) {
  throw new Error(
    "Usage: node tools/areas/apply-village-round6-patch.mjs <village.glb> <patch.glb>",
  );
}

// ------------------------------------------------------------------ 0. Transcode WebP -> PNG + KTX2 + Meshopt optimize patch
const stagedPatchPath = patchPath.replace(/\.glb$/i, "_png.glb");
const optPatchPath = patchPath.replace(/\.glb$/i, "_opt.glb");
function gltf(...args) {
  execFileSync("npx", ["gltf-transform", ...args], { stdio: "inherit" });
}
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder": MeshoptDecoder,
  "meshopt.encoder": MeshoptEncoder,
});

const rawPatchBytes = statSync(patchPath).size;
{
  // Convert any `image/webp` textures embedded by Blender into PNG so `ktx` encodes 100% of textures to KTX2!
  // Also assign every `__stub__*` material a unique baseColorFactor BEFORE `gltf-transform dedup`
  // so dedup can NEVER collapse distinct stub materials (M_house_teak, M_rk_bamboo, M_hr_dark_teak, etc.)
  // into a single shared material (which previously turned the attic stair, loom, and servants' bed white!).
  const rawDoc = await io.read(patchPath);
  let convertedWebp = 0;
  for (const tex of rawDoc.getRoot().listTextures()) {
    if (tex.getMimeType() === "image/webp" && tex.getImage()) {
      const pngBuf = await sharp(Buffer.from(tex.getImage())).png().toBuffer();
      tex.setImage(new Uint8Array(pngBuf));
      tex.setMimeType("image/png");
      convertedWebp++;
    }
  }
  // Create a tiny 4x4 dummy PNG texture attached to every `__stub__*` material so neither
  // `gltf-transform dedup` nor `gltf-transform meshopt`'s internal `prune` pass can EVER strip
  // `TEXCOORD_0` from stub-bound meshes before rebinding! Disposed automatically after rebinding.
  const dummyPng = await sharp({
    create: { width: 4, height: 4, channels: 4, background: { r: 128, g: 128, b: 128, alpha: 1 } },
  })
    .png()
    .toBuffer();
  const stubGuardTex = rawDoc
    .createTexture("__stub_uv_guard_tex")
    .setImage(new Uint8Array(dummyPng))
    .setMimeType("image/png");

  let taggedStubs = 0;
  for (const mat of rawDoc.getRoot().listMaterials()) {
    if (mat.getName().startsWith("__stub__")) {
      taggedStubs++;
      const r = ((taggedStubs * 37) % 251) / 255;
      const g = ((taggedStubs * 73 + 19) % 251) / 255;
      const b = ((taggedStubs * 131 + 53) % 251) / 255;
      mat.setBaseColorFactor([r, g, b, 1.0]);
      mat.setRoughnessFactor(0.1 + (taggedStubs % 17) * 0.05);
      mat.setBaseColorTexture(stubGuardTex);
    }
  }
  for (const ext of [...rawDoc.getRoot().listExtensionsUsed()]) {
    if (ext.extensionName === "EXT_texture_webp") ext.dispose();
  }
  await io.write(stagedPatchPath, rawDoc);
  console.log(
    `[apply-round6] Staged ${convertedWebp} WebP -> PNG textures & protected ${taggedStubs} __stub__ materials; optimizing ${(rawPatchBytes / 1024 / 1024).toFixed(2)} MB -> KTX2 + Meshopt...`,
  );
}
const DETAIL_MAPS = "@(*_N|*_n|*_nor_gl*|*_ORM|*_arm*)";
const CRISP_ART =
  "@(*caltex_oil_tin*|*krama_check*|*khmer_hol_silk*|*banana_leaf*|*noodle_pack_*|*carton_box*|*kuyteav_broth*|*sign_*|*barber_towel*|*kitchen_thatch_under*)";
const uastcRdo = ["--rdo", "--rdo-lambda", "2.2", "--rdo-dictionary-size", "4096", "--zstd", "18"];

// Each __stub__* material has a unique baseColorFactor + roughnessFactor assigned above,
// so `dedup` merges only identical textures/meshes/accessors and NEVER merges distinct stubs!
// CRITICAL: DO NOT run `gltf-transform prune` before stub rebinding — `prune` strips `TEXCOORD_0`
// from any mesh whose temporary `__stub__*` material has no texture yet, which destroyed all shop
// branding/labels, krama/news UVs, attic stairs, and Khmer loom textures!
gltf("dedup", stagedPatchPath, optPatchPath);
gltf("weld", optPatchPath, optPatchPath);
gltf("resize", optPatchPath, optPatchPath, "--width", "1024", "--height", "1024");
gltf(
  "resize",
  optPatchPath,
  optPatchPath,
  "--width",
  "512",
  "--height",
  "512",
  "--pattern",
  DETAIL_MAPS,
);
gltf(
  "uastc",
  optPatchPath,
  optPatchPath,
  "--pattern",
  CRISP_ART,
  "--slots",
  "baseColorTexture",
  ...uastcRdo,
);
gltf(
  "etc1s",
  optPatchPath,
  optPatchPath,
  "--quality",
  "160",
  "--slots",
  "@(baseColorTexture|emissiveTexture|occlusionTexture|metallicRoughnessTexture)",
);
gltf(
  "uastc",
  optPatchPath,
  optPatchPath,
  "--slots",
  "normalTexture",
  "--rdo",
  "--rdo-lambda",
  "1.5",
  "--rdo-dictionary-size",
  "4096",
  "--zstd",
  "18",
);
gltf("meshopt", optPatchPath, optPatchPath);
const optPatchBytes = statSync(optPatchPath).size;
console.log(
  `[apply-round6] Optimized patch: ${(rawPatchBytes / 1024 / 1024).toFixed(2)} MB -> ${(optPatchBytes / 1024 / 1024).toFixed(2)} MB`,
);

// ------------------------------------------------------------------ 1. Load village + opt patch
const beforeBytes = statSync(villagePath).size;

const [target, source] = await Promise.all([io.read(villagePath), io.read(optPatchPath)]);
const root = target.getRoot();

const canonical = (name) => name.replace(/^__stub__/, "").replace(/\.\d+$/, "");
const stripStub = (name) => name.replace(/^__stub__/, "");

// ------------------------------------------------------------------ 2. Existing village materials
const materials = new Map();
for (const m of root.listMaterials()) {
  materials.set(m.getName(), m);
  const c = canonical(m.getName());
  if (!materials.has(c)) materials.set(c, m);
}

function ensureMaterial(name, factor, roughness, metallic = 0) {
  if (materials.has(name)) return materials.get(name);
  const m = target
    .createMaterial(name)
    .setBaseColorFactor(factor)
    .setRoughnessFactor(roughness)
    .setMetallicFactor(metallic);
  materials.set(name, m);
  return m;
}

ensureMaterial("M_r6_krama", [0.46, 0.14, 0.12, 1.0], 0.92, 0.0);
ensureMaterial("M_r6_granite", [0.22, 0.21, 0.2, 1.0], 0.9, 0.0);
ensureMaterial("M_r6_stoneware", [0.68, 0.66, 0.59, 1.0], 0.34, 0.02);
ensureMaterial("M_r6_enamel", [0.2, 0.25, 0.34, 1.0], 0.28, 0.08);
ensureMaterial("M_rk_slate", [0.22, 0.21, 0.2, 1.0], 0.9, 0.0);
if (!materials.has("M_nr_warp")) {
  const warpMat = target
    .createMaterial("M_nr_warp")
    .setBaseColorFactor([1.0, 1.0, 1.0, 1.0])
    .setRoughnessFactor(0.65)
    .setMetallicFactor(0.0)
    .setDoubleSided(true);
  const warpTexPath = "art-source/textures/ep1/T_ep1_loom_warp_BC.png";
  if (existsSync(warpTexPath)) {
    const tex = target
      .createTexture("T_ep1_loom_warp_BC")
      .setImage(new Uint8Array(readFileSync(warpTexPath)))
      .setMimeType("image/png");
    warpMat.setBaseColorTexture(tex).setAlphaMode("MASK").setAlphaCutoff(0.5);
  }
  materials.set("M_nr_warp", warpMat);
}

// ------------------------------------------------------------------ 3. Removals
const patchNodeNames = new Set(
  source
    .getRoot()
    .listNodes()
    .map((n) => n.getName()),
);

const REMOVE_EXACT = new Set([
  "fs_kitchen_inside_rk_ash",
  "fs_kitchen_inside_neakta_laterite",
  "yaymey_chest",
  "brass_vase_01.001",
  "yaymey_shelf",
  "yaymey_shelf_bracket_0",
  "yaymey_shelf_bracket_1",
  "yaymey_incense_bowl",
  "yaymey_incense_stub_0",
  "yaymey_incense_stub_1",
  "yaymey_incense_stub_2",
  "yaymey_incense_stub_3",
  "yaymey_prayer_beads",
  "yaymey_prayer_tassel",
  "yaymey_jasmine_stem_0",
  "yaymey_jasmine_stem_1",
  "yaymey_jasmine_stem_2",
  "yaymey_jasmine_stem_3",
  "yaymey_jasmine_stem_4",
  "dress_yaymey_pegs_hang_0_hp_pillow_triangle",
  "dress_loom_silk_1_hp_pillow_triangle",
  "dress_bedroom_pegs_hang_2_hp_pillow_triangle",
  "dress_corr_pegs_hang_2_hp_pillow_triangle",
  // Shot 15: Kanha's crude clay pot & dead offering stems (replaced by carved teak stand + brass vase)
  "kanha_nr_clay_lamp",
  "kanha_offering_lotus_stem",
  "kanha_offering_marigold_dead",
  // Shot 17: Floating rainwater jar dipper (replaced by rim-grounded photorealistic dipper)
  "back_shower_dipper_cup",
  "back_shower_dipper_handle",
  // Shot 18: Boxy ox-cart rattan canopy/cargo & disconnected canopy hoops (replaced by curved woven hood + real crates/sacks)
  "fs_ox_cart_real_rattan",
  "fs_ox_cart_real_bamboo",
  // Round 9: Remove awkward spread-out European 8-piece catalog tea sets, floral jugs & Victorian floral oil lamps
  // from Cambodian roadside shops (replaced with authentic compact Khmer stoneware tea trays & clean dining layout!)
  "vroad_shop_0_ph_tea_set_01",
  "vroad_shop_0_ph_vintage_oil_lamp",
  "vroad_shop_1_ph_tea_set_01",
  "vroad_shop_1_ph_jug_01",
  "vroad_shop_3_ph_tea_set_01",
  "vroad_shop_3_ph_jug_01",
  "vroad_shop_4_ph_vintage_oil_lamp",
  "vroad_shop_5_ph_vintage_oil_lamp",
  // Round 10 (Image 6): Remove EVERY instance of the deformed horizontal scanned broom (`broom.glb`)
  // across the ENTIRE Village Scene (west gallery, kitchen house, and roadside shops 2, 5, 6, 7)!
  "broom.002",
  "house_broom_5",
  "broom.004",
  "fs_kitchen_broom_13",
  "vroad_shop_2_broom",
  "vroad_shop_5_broom",
  "vroad_shop_6_broom",
  "vroad_shop_7_broom",
  // Round 10 (Image 8): Remove the broken cartoony doll from Kanha's bed!
  "kanha_nr_doll_cloth",
  "kanha_nr_doll_dress",
  "kanha_nr_doll_hair",
  // Round 10 (Image 7): Remove legacy flat untextured peg cloths in the stair/loom room (keep cloth-sim krama!)
  "dress_loom_silk_0_nr_silk",
  "dress_loom_silk_2_nr_silk",
  // Round 11 (Image 7): Remove flat smooth beige ceiling slab (`fs_kitchen_inside_rk_soot`) hiding the pitched
  // kitchen thatch roof & remove unused orphan floating floor plank (`kitchen_drawer`/`interact_kitchen_drawer`)!
  "fs_kitchen_inside_rk_soot",
  "kitchen_drawer",
  "interact_kitchen_drawer",
  // Round 12: Remove attic vertical standing photo without a stand (`standing_picture_frame_01.001`).
  // (Keep original solid attic gables intact — the Krasue is seen directly overhead through the open roof rafters!)
  "standing_picture_frame_01.001",
]);

const REMOVE_PREFIXES = [
  "r4_servants",
  "r4_kitchen",
  "r4_yaymey",
  "r4_bedroom_quilt",
  "r4_vuthy_quilt",
  "r4_khmer_loom",
  "r4_toolshed",
  "r5_attic_ceiling",
  "r5_attic_frame",
  "r5_attic_floor",
  "r5_attic_stair",
  "r5_attic_props",
  "r5_kitchen_ext",
  "r5_servants_ext",
  "r5_barn_ext",
  "r6_",
  "ward_altar_",
  "ward_solved_",
  // Shot 16: Broken/exploded untextured palm-leaf manuscript clipping Sok's oil lamp
  "manuscript_",
];

// Rebuilt Kit-emitted roadside shop interiors & veranda fixtures across ALL 8 shops (0..7)
const REBUILT_SHOP_KIT_RE =
  /^vroad_goods_[0-7]_(matte|gloss|metal|glass|glass_amber|glass_green|glass_blue|label|dial_glow|led_red|crt_static|shop_.*)$/;
// Round 10 (Image 1): Remove old crooked Shop 3 grocery floor baskets, vertical coral ginger, loose produce
// & scattered rice sacks so our clean organized slatted produce rack + flat-laid ginger rebuild replaces them!
const OLD_GROCERY_PRODUCE_RE =
  /^vroad_goods_3_(basket|food_ginger_01|food_lime_01|yellow_onion|rice_sack)(\.\d+)?$/;

const shouldRemove = (name) =>
  patchNodeNames.has(name) ||
  REMOVE_EXACT.has(name) ||
  REMOVE_PREFIXES.some((p) => name.startsWith(p)) ||
  REBUILT_SHOP_KIT_RE.test(name) ||
  OLD_GROCERY_PRODUCE_RE.test(name) ||
  /^col_attic_floor_\d+$/.test(name) ||
  /^col_attic_bound_/.test(name) ||
  /^col_attic_(stair|well)/.test(name) ||
  name === "col_khmer_loom" ||
  name === "col_yaymey_bedside_table" ||
  name === "col_yaymey_cabinet" ||
  name === "col_fs_servants_bed";

let removedCount = 0;
for (const node of [...root.listNodes()]) {
  if (shouldRemove(node.getName())) {
    node.dispose();
    removedCount++;
  }
}

// ------------------------------------------------------------------ 3b. Surgical target-mesh fixes (idempotent!)
function transformPt(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

// Shot 15: Strip ONLY the crude solid-black altar cube island (X > 1.7, Z > -24.1) from kanha_ep1_colonial_trim.001
const kanhaTrim = root.listNodes().find((n) => n.getName() === "kanha_ep1_colonial_trim.001");
if (kanhaTrim?.getMesh()) {
  const wm = kanhaTrim.getWorldMatrix();
  for (const prim of kanhaTrim.getMesh().listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    const idx = prim.getIndices();
    if (!pos || !idx) continue;
    const kept = [];
    for (let i = 0; i < idx.getCount(); i += 3) {
      const i0 = idx.getScalar(i);
      const i1 = idx.getScalar(i + 1);
      const i2 = idx.getScalar(i + 2);
      const w0 = transformPt(wm, ...pos.getElement(i0, [0, 0, 0]));
      const w1 = transformPt(wm, ...pos.getElement(i1, [0, 0, 0]));
      const w2 = transformPt(wm, ...pos.getElement(i2, [0, 0, 0]));
      const cx = (w0[0] + w1[0] + w2[0]) / 3;
      const cz = (w0[2] + w1[2] + w2[2]) / 3;
      if (cx > 1.7 && cz > -24.1) continue; // drop the black altar box; keep rest intact
      kept.push(i0, i1, i2);
    }
    if (kept.length !== idx.getCount()) {
      const Arr = idx.getArray().constructor;
      idx.setArray(new Arr(kept));
      console.log(
        `[apply-round6] Stripped black altar cube from kanha_ep1_colonial_trim.001 (${idx.getCount()} indices kept)`,
      );
    }
  }
}

// Round 10 (Image 9): Strip ONLY the old rustic bare-bark gate posts & overhead hewn timber beam
// inside the compound gate opening so our redesigned 1999–2000s Cambodian concrete-pier &
// wrought-iron compound gate + overhead funeral cloth banner stand 100% cleanly unobstructed!
for (const [nodeName, maxAbsX, minY] of [
  ["fs_fence_rk_bark", 2.55, -Infinity],
  ["fs_fence_rk_hewn", 2.65, 1.75],
]) {
  const fenceNode = root.listNodes().find((n) => n.getName() === nodeName);
  if (!fenceNode?.getMesh()) continue;
  const wm = fenceNode.getWorldMatrix();
  for (const prim of fenceNode.getMesh().listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    const idx = prim.getIndices();
    if (!pos || !idx) continue;
    const kept = [];
    for (let i = 0; i < idx.getCount(); i += 3) {
      const i0 = idx.getScalar(i);
      const i1 = idx.getScalar(i + 1);
      const i2 = idx.getScalar(i + 2);
      const w0 = transformPt(wm, ...pos.getElement(i0, [0, 0, 0]));
      const w1 = transformPt(wm, ...pos.getElement(i1, [0, 0, 0]));
      const w2 = transformPt(wm, ...pos.getElement(i2, [0, 0, 0]));
      const cx = (w0[0] + w1[0] + w2[0]) / 3;
      const cy = (w0[1] + w1[1] + w2[1]) / 3;
      const cz = (w0[2] + w1[2] + w2[2]) / 3;
      if (cz > 39.5 && Math.abs(cx) < maxAbsX && cy > minY) continue;
      kept.push(i0, i1, i2);
    }
    if (kept.length !== idx.getCount()) {
      const Arr = idx.getArray().constructor;
      idx.setArray(new Arr(kept));
      console.log(
        `[apply-round6] Stripped old rustic gate geometry from ${nodeName} (${idx.getCount()} indices kept)`,
      );
    }
  }
}

// (Kanha's broken doll `kanha_nr_doll_*` is removed via `REMOVE_EXACT` per Image 8!)

// (Spread-out European tea sets `vroad_shop_{0,1,3}_ph_tea_set_01` and `vroad_shop_{1,3}_ph_jug_01`
// are removed via `REMOVE_EXACT` above and replaced with authentic compact Khmer stoneware tea trays!)

// ------------------------------------------------------------------ 4. Copy patch in
for (const ext of source.getRoot().listExtensionsUsed()) {
  if (!root.listExtensionsUsed().some((e) => e.extensionName === ext.extensionName)) {
    target.createExtension(ext.constructor).setRequired(ext.isRequired());
  }
}

const sourceNodes = source.getRoot().listNodes();
const copied = copyToDocument(target, source, sourceNodes);

let reboundStubs = 0;
let reusedReal = 0;
let keptEmbedded = 0;
const missingStubs = [];

const REUSE_VERTEX_COLOR_MATS = new Set([
  "M_vroad_goods_matte",
  "M_vroad_goods_gloss",
  "M_vroad_goods_metal",
  "M_vroad_goods_glass",
  "M_vroad_goods_glass_amber",
  "M_vroad_goods_glass_green",
  "M_vroad_goods_glass_blue",
  "M_vroad_goods_glaze",
  "M_vroad_goods_dial_glow",
  "M_vroad_goods_led_red",
  "M_vroad_goods_crt_static",
]);

for (const original of source.getRoot().listMeshes()) {
  const mesh = copied.get(original);
  if (!mesh) continue;
  for (const prim of mesh.listPrimitives()) {
    const imp = prim.getMaterial();
    if (!imp) continue;
    const matName = imp.getName();
    if (matName.startsWith("__stub__")) {
      const raw = stripStub(matName);
      const existing = materials.get(raw) ?? materials.get(canonical(raw));
      if (existing) {
        prim.setMaterial(existing);
        reboundStubs++;
      } else {
        missingStubs.push(raw);
      }
    } else if (!matName.startsWith("M_r7_")) {
      // Reuse identical textured Poly Haven/scan or shared roadside vertex-color material already in village GLB!
      const existing = materials.get(matName) ?? materials.get(canonical(matName));
      if (
        existing &&
        existing !== imp &&
        (existing.getBaseColorTexture() || REUSE_VERTEX_COLOR_MATS.has(canonical(matName)))
      ) {
        prim.setMaterial(existing);
        reusedReal++;
      } else {
        keptEmbedded++;
      }
    } else {
      keptEmbedded++;
    }
  }
}

// Calibrate roadside shop shared PBR roughness so plastic/metal/glass look weathered, never glowing toys/lightsabers!
const shopMatCalib = [
  ["M_vroad_goods_matte", 0.78, 0.0, null],
  ["M_vroad_goods_gloss", 0.26, 0.0, null],
  ["M_vroad_goods_metal", 0.42, 0.85, null],
  ["M_vroad_goods_glass", 0.12, 0.0, 0.22],
];
for (const [mName, rough, metal, alpha] of shopMatCalib) {
  const m = materials.get(mName);
  if (m) {
    m.setRoughnessFactor(rough);
    m.setMetallicFactor(metal);
    if (alpha !== null) {
      const c = m.getBaseColorFactor();
      m.setBaseColorFactor([c[0], c[1], c[2], alpha]);
    }
  }
}

const targetScene = root.getDefaultScene() ?? root.listScenes()[0];
let addedCount = 0;
for (const origNode of sourceNodes) {
  if (origNode.getParentNode()) continue;
  const copiedNode = copied.get(origNode);
  if (copiedNode) {
    targetScene.addChild(copiedNode);
    addedCount++;
  }
}

await target.transform(prune({ keepLeaves: true }), unpartition());

// Hard safety guard #1: NEVER allow any unbound `__stub__*` material to reach ep1_area_village.glb!
const survivingStubs = root
  .listMaterials()
  .map((m) => m.getName())
  .filter((nm) => nm.startsWith("__stub__"));
if (missingStubs.length > 0 || survivingStubs.length > 0) {
  throw new Error(
    `[apply-round6] ABORT: unbound __stub__ materials! missing=[${[...new Set(missingStubs)].join(", ")}] surviving=[${survivingStubs.join(", ")}]`,
  );
}

// Hard safety guard #2: NEVER allow ANY textured mesh to lose TEXCOORD_0 (which wipes out shop branding/wood grain)!
const missingUvs = [];
for (const n of root.listNodes()) {
  const mesh = n.getMesh();
  if (!mesh || n.getName() === "vroad_culvert_bore") continue;
  for (const prim of mesh.listPrimitives()) {
    if (prim.getMaterial()?.getBaseColorTexture() && !prim.getAttribute("TEXCOORD_0")) {
      missingUvs.push(`${n.getName()}(${prim.getMaterial().getName()})`);
    }
  }
}
if (missingUvs.length > 0) {
  throw new Error(
    `[apply-round6] ABORT: ${missingUvs.length} textured meshes are missing TEXCOORD_0: ${missingUvs.slice(0, 12).join(", ")}`,
  );
}

const tmpOut = `${villagePath}.tmp.glb`;
await io.write(tmpOut, target);
renameSync(tmpOut, villagePath);

const afterBytes = statSync(villagePath).size;
console.log(
  `[apply-round6] Removed ${removedCount} nodes, added ${addedCount}, rebound ${reboundStubs} stubs, reused ${reusedReal} existing real mats, kept ${keptEmbedded} new KTX2 mats`,
);
console.log(
  `[apply-round6] ${villagePath}: ${(beforeBytes / 1024 / 1024).toFixed(2)} MB -> ${(afterBytes / 1024 / 1024).toFixed(2)} MB`,
);
