#!/usr/bin/env node
/**
 * Surgically applies `/tmp/village_round4_patch.glb` into `public/assets/ep1/ep1_area_village.glb`
 * and fixes all village-wide clipping, floating, and removed-prop bugs:
 *
 *  1. Image 9: Removes `well_cloth` (red string coiled around the brick well sweep post).
 *  2. Image 8: Relocates `Rockingchair_01`, `col_kanha_rocking_chair`, and `ornate_mirror_01.001`
 *              cleanly out of Kanha's wardrobe (`H2`) so chair, mirror, and wardrobe doors never clip.
 *  3. Image 7 + Village-wide clipping/floating audit:
 *     - Repositions `rice_sack.001/002/003` cleanly in front of `store_rice_bin_hr_dark_teak` on the floor.
 *     - Moves `dress_store_hp_tin` onto the top of `wooden_crate_01.002` (no longer buried in crate 1).
 *     - Moves `manuscript_wrapped` clear of `vintage_oil_lamp.007` on Sok's study desk.
 *     - Moves `winnowing_tray.004` clear of `fs_barn_ladder` in the rice barn.
 *     - Moves `dress_attic_nr_ledger` onto top of `vintage_wooden_drawer_01_body.001` in the attic.
 *  4. Images 1–5: Replaces floating-rope `straw_mat.002/003`, crude `attic_ladder` & outbuilding ladders,
 *     narrow `col_attic_paths*` strips, cartoon `attic_form_*` & `dress_*_hp_cotton` slabs,
 *     clipping Yay Mey betel/water/stick meshes, and old blocky `loom_*` with the ultra-detailed
 *     realistic meshes and colliders from `export-village-round4-patch.py`.
 *
 * Usage:
 *   node tools/areas/apply-village-round4-patch.mjs public/assets/ep1/ep1_area_village.glb /tmp/village_round4_patch.glb
 */
import { renameSync, statSync } from "node:fs";
import { NodeIO, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { copyToDocument, prune, unpartition } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const [villagePath, patchPath] = process.argv.slice(2);
if (!villagePath || !patchPath) {
  throw new Error(
    "Usage: node tools/areas/apply-village-round4-patch.mjs <village.glb> <patch.glb>",
  );
}

const beforeBytes = statSync(villagePath).size;
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder": MeshoptDecoder,
  "meshopt.encoder": MeshoptEncoder,
});

const [target, source] = await Promise.all([io.read(villagePath), io.read(patchPath)]);

const canonical = (name) => name.replace(/^__stub__/, "").replace(/\.\d+$/, "");
const stripStub = (name) => name.replace(/^__stub__/, "");

const materials = new Map();
for (const m of target.getRoot().listMaterials()) {
  materials.set(m.getName(), m);
  if (!materials.has(canonical(m.getName()))) {
    materials.set(canonical(m.getName()), m);
  }
}

const patchNodeNames = new Set(
  source
    .getRoot()
    .listNodes()
    .map((n) => n.getName()),
);

// 1. Remove replaced & buggy nodes cleanly
const REMOVE_EXACT = new Set([
  // Image 9: red string on the brick village well post
  "well_cloth",
  // Image 1: floating-rope straw mats & crude ladders in outbuildings
  "straw_mat.002",
  "straw_mat.003",
  "fs_servants_ladder",
  "fs_kitchen_ladder",
  "fs_barn_ladder",
  // Image 2: narrow attic paths, old cartoon dress form, crude loft ladder & low-poly mat rolls
  "attic_ladder",
  "attic_planks",
  "col_attic_paths",
  "col_attic_paths_0",
  "col_attic_paths_2",
  "col_attic_paths_3",
  "attic_form_ep1_colonial_trim.001",
  "attic_form_nr_linen",
  "dress_attic_hp_cotton",
  // Images 3 & 4: flat blue-grey cotton boxes & clipping Yay Mey room props
  "dress_yaymey_hp_cotton",
  "dress_bedroom_hp_cotton",
  "dress_vuthy_hp_cotton",
  "yaymey_betel_tray",
  "yaymey_betel_box",
  "yaymey_mortar",
  "yaymey_pestle",
  "yaymey_spittoon",
  "yaymey_water_pot",
  "yaymey_cup",
  "yaymey_walking_stick",
  "col_yaymey_shelfside",
  // Image 5: old blocky loom meshes
  "loom_ep1_colonial_trim.001",
  "loom_nr_silk",
  "loom_nr_warp",
  "loom_rope",
]);

const shouldRemove = (name) =>
  patchNodeNames.has(name) ||
  REMOVE_EXACT.has(name) ||
  /^attic_store_board_\d+$/.test(name) ||
  /^attic_mat_roll_\d+$/.test(name) ||
  /^r4_/.test(name) ||
  /^col_attic_floor_\d+$/.test(name) ||
  /^col_attic_bound_/.test(name) ||
  name === "col_khmer_loom" ||
  name === "col_yaymey_bedside_table" ||
  name === "col_fs_servants_bed";

let removedCount = 0;
for (const node of [...target.getRoot().listNodes()]) {
  if (shouldRemove(node.getName())) {
    node.dispose();
    removedCount++;
  }
}

// 2. Surgically shift clipping / floating existing nodes in glTF world space
//    (Shifts the node or its parent transform so child sub-meshes move together cleanly!)
function shiftNodeWorld(nodeName, dx, dy, dz) {
  const node = target
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === nodeName);
  if (!node) {
    console.warn(`  [warn] node not found for shift: ${nodeName}`);
    return;
  }
  const before = getBounds(node);
  // Check if node has a parent with non-identity transform; if parent is root or Scene, direct translation works
  const parent = node.getParentNode();
  const targetNode =
    parent &&
    /^(kanha_rocking|kanha_mirror|house_rice|fs_barn_winnowing|dress_store|dress_attic)/.test(
      parent.getName(),
    )
      ? parent
      : node;
  const t = targetNode.getTranslation();
  // If parent is rotated/scaled, compute world delta -> local delta via parent matrix inverse
  const pNode = targetNode.getParentNode();
  if (pNode) {
    const pm = pNode.getWorldMatrix();
    // Extract 3x3 linear part & invert for delta
    const a = pm[0],
      b = pm[4],
      c = pm[8];
    const d = pm[1],
      e = pm[5],
      f = pm[9];
    const g = pm[2],
      h = pm[6],
      k = pm[10];
    const det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g);
    if (Math.abs(det) > 1e-8) {
      const invDet = 1 / det;
      const lx = ((e * k - f * h) * dx + (c * h - b * k) * dy + (b * f - c * e) * dz) * invDet;
      const ly = ((f * g - d * k) * dx + (a * k - c * g) * dy + (c * d - a * f) * dz) * invDet;
      const lz = ((d * h - e * g) * dx + (b * g - a * h) * dy + (a * e - b * d) * dz) * invDet;
      targetNode.setTranslation([t[0] + lx, t[1] + ly, t[2] + lz]);
    } else {
      targetNode.setTranslation([t[0] + dx, t[1] + dy, t[2] + dz]);
    }
  } else {
    targetNode.setTranslation([t[0] + dx, t[1] + dy, t[2] + dz]);
  }
  const after = getBounds(node);
  console.log(
    `  shifted ${nodeName} (via ${targetNode.getName()}): min ${before.min.map((v) => v.toFixed(2))} -> ${after.min.map((v) => v.toFixed(2))}`,
  );
}

// Image 8: Kanha's bedroom rocking chair & ornate mirror cleanly clear of wardrobe H2
shiftNodeWorld("Rockingchair_01", -2.05, 0.0, 0.22);
shiftNodeWorld("col_kanha_rocking_chair", -2.05, 0.0, 0.22);
shiftNodeWorld("ornate_mirror_01.001", 0.0, 0.0, -0.26);

// Image 7: Main house store room rice sacks cleanly in front of `store_rice_bin` & grounded
shiftNodeWorld("rice_sack.001", 0.12, 0.0, 0.48);
shiftNodeWorld("rice_sack.002", -0.04, 0.0, 0.5);
shiftNodeWorld("rice_sack.003", 0.16, -0.131, 0.54);

// Store room tin cleanly atop stacked crate 2 (was buried inside crate 1)
shiftNodeWorld("dress_store_hp_tin", 0.0, 0.7, 0.0);

// Sok's study desk wrapped manuscript clear of `vintage_oil_lamp.007`
shiftNodeWorld("manuscript_wrapped", -0.26, 0.0, 0.0);

// Rice barn winnowing tray clear of `fs_barn_ladder`
shiftNodeWorld("winnowing_tray.004", -1.05, 0.0, -0.45);

// Attic ledger stack cleanly atop `vintage_wooden_drawer_01_body.001` (was clipping inside dresser)
shiftNodeWorld("dress_attic_nr_ledger", -0.75, 1.125, 0.0);

// 3. Copy required extensions & new patch nodes into target GLB
for (const ext of source.getRoot().listExtensionsUsed()) {
  if (
    !target
      .getRoot()
      .listExtensionsUsed()
      .some((e) => e.extensionName === ext.extensionName)
  ) {
    target.createExtension(ext.constructor).setRequired(ext.isRequired());
  }
}

const sourceNodes = source.getRoot().listNodes();
const copied = copyToDocument(target, source, sourceNodes);

// Rebind every imported primitive onto the target GLB's real PBR materials by name
let rebound = 0;
const missing = [];
for (const original of source.getRoot().listMeshes()) {
  const mesh = copied.get(original);
  if (!mesh) continue;
  for (const prim of mesh.listPrimitives()) {
    const imp = prim.getMaterial();
    if (!imp) continue;
    const raw = stripStub(imp.getName());
    const existing = materials.get(raw) ?? materials.get(canonical(raw));
    if (existing) {
      prim.setMaterial(existing);
      rebound++;
    } else {
      missing.push(raw);
    }
  }
}

// Add imported top-level nodes to target default scene
const targetScene = target.getRoot().getDefaultScene() ?? target.getRoot().listScenes()[0];
let addedCount = 0;
for (const origNode of sourceNodes) {
  if (origNode.getParentNode()) continue;
  const copiedNode = copied.get(origNode);
  if (copiedNode) {
    targetScene.addChild(copiedNode);
    addedCount++;
  }
}

// Prune unreferenced stub materials/meshes/accessors (keeping all leaf markers/spawns/flames!)
await target.transform(prune({ keepLeaves: true }), unpartition());

const tmpOut = `${villagePath}.tmp.glb`;
await io.write(tmpOut, target);
renameSync(tmpOut, villagePath);

const afterBytes = statSync(villagePath).size;
console.log(
  `[apply-round4] Removed ${removedCount} nodes, added ${addedCount} nodes, rebound ${rebound} primitives`,
);
if (missing.length > 0) {
  console.warn(`[apply-round4] Missing materials: ${[...new Set(missing)].join(", ")}`);
}
console.log(
  `[apply-round4] ${villagePath}: ${(beforeBytes / 1024 / 1024).toFixed(2)} MB -> ${(afterBytes / 1024 / 1024).toFixed(2)} MB`,
);
