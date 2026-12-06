#!/usr/bin/env node
/**
 * Applies `/tmp/village_round5_patch.glb` (from `export-village-round5-patch.py`) to
 * `public/assets/ep1/ep1_area_village.glb`:
 *
 *  1. Replaces every round-4 mesh (`r4_*`) with its re-export: split normals at hard edges
 *     (no more black ends on rolled mats, posts and planks) and spiral-rolled reed mats.
 *  2. Replaces the loft ladder (`ladder_attic`), hatch, ceiling and joists over the loom room
 *     with the round-5 stair, stairwell, ceiling, joists and attic floor, and the round-4
 *     attic props with the round-5 set (also drops the gingham cloth floating in mid-air).
 *  3. Replaces the walkway bridge's visual meshes (its colliders stay).
 *  4. Replaces the overlapping pillow pairs on Yay Mey's and the back bedroom's mats.
 *  5. Adds ridge, finial, bracing and under-house detail to the small houses, and gives the
 *     outbuildings' stilt footings a weathered stone material (`M_r5_footing_stone`).
 *  6. Recomputes angle-split normals on older props whose smooth normals bled across hard
 *     edges (dark ends and corners): yard tools, shower jars, carts, spittoon, betel tray.
 *
 * Usage:
 *   node tools/areas/apply-village-round5-patch.mjs public/assets/ep1/ep1_area_village.glb /tmp/village_round5_patch.glb
 */
import { renameSync, statSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { copyToDocument, prune, unpartition } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const [villagePath, patchPath] = process.argv.slice(2);
if (!villagePath || !patchPath) {
  throw new Error(
    "Usage: node tools/areas/apply-village-round5-patch.mjs <village.glb> <patch.glb>",
  );
}

const beforeBytes = statSync(villagePath).size;
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder": MeshoptDecoder,
  "meshopt.encoder": MeshoptEncoder,
});

const [target, source] = await Promise.all([io.read(villagePath), io.read(patchPath)]);
const root = target.getRoot();

const canonical = (name) => name.replace(/^__stub__/, "").replace(/\.\d+$/, "");
const stripStub = (name) => name.replace(/^__stub__/, "");

// ------------------------------------------------------------------ materials

const materials = new Map();
for (const m of root.listMaterials()) {
  materials.set(m.getName(), m);
  if (!materials.has(canonical(m.getName()))) materials.set(canonical(m.getName()), m);
}

/** Weathered stone footing pads: the laterite, darker and greyer (moss, soot, rain). */
function footingStone() {
  const existing = materials.get("M_r5_footing_stone");
  if (existing) return existing;
  const base = materials.get("M_neakta_laterite");
  if (!base) throw new Error("M_neakta_laterite not found");
  const m = base.clone().setName("M_r5_footing_stone");
  const [r, g, b, a] = base.getBaseColorFactor();
  const lum = 0.3 * r + 0.59 * g + 0.11 * b;
  const desat = (c) => (lum + (c - lum) * 0.35) * 0.62;
  m.setBaseColorFactor([desat(r), desat(g) * 1.02, desat(b) * 1.04, a]);
  m.setRoughnessFactor(Math.min(1, base.getRoughnessFactor() * 1.1 + 0.05));
  materials.set("M_r5_footing_stone", m);
  return m;
}
footingStone();

// ------------------------------------------------------------------ removals

const patchNodeNames = new Set(
  source
    .getRoot()
    .listNodes()
    .map((n) => n.getName()),
);

const REMOVE_EXACT = new Set([
  // Loft ladder, hatch, ceiling and joists over the loom room (rebuilt round the stairwell).
  "ladder_attic",
  "attic_hatch_lid",
  "attic_joists",
  "house_ceiling_0",
  "house_ceiling_1",
  "house_ceiling_2",
  "house_ceiling_3",
  // The gingham cloth hanging in mid-air in the attic.
  "dress_attic_hp_pillow_gingham",
  // Overlapping pillow pairs.
  "dress_yaymey_hp_pillow_embroidered",
  "dress_yaymey_hp_pillow_floral",
  "dress_bedroom_hp_pillow_embroidered",
  "dress_bedroom_hp_pillow_gingham",
  // The walkway bridge's meshes (its colliders stay).
  "walkway_boards",
  "walkway_frame",
  "walkway_girder_0",
  "walkway_girder_1",
  "walkway_joists",
]);

const shouldRemove = (name) =>
  patchNodeNames.has(name) ||
  REMOVE_EXACT.has(name) ||
  /^attic_hatch_frame(\.\d+)?$/.test(name) ||
  /^r4_/.test(name) ||
  /^r5_/.test(name) ||
  /^col_attic_floor_\d+$/.test(name) ||
  /^col_attic_bound_/.test(name) ||
  /^col_attic_(stair|well)/.test(name);

let removedCount = 0;
for (const node of [...root.listNodes()]) {
  if (shouldRemove(node.getName())) {
    node.dispose();
    removedCount++;
  }
}

// ------------------------------------------------------------------ footing stone

const FOOTINGS = [
  "fs_barn_neakta_laterite",
  "fs_kitchen_neakta_laterite",
  "fs_servants_neakta_laterite",
  "wy_byre_neakta_laterite",
];
for (const node of root.listNodes()) {
  if (!FOOTINGS.includes(node.getName())) continue;
  for (const prim of node.getMesh()?.listPrimitives() ?? []) prim.setMaterial(footingStone());
}

// ------------------------------------------------------------------ angle-split normals

/**
 * Splits shared vertices whose faces meet at more than `deg` and recomputes normals:
 * smooth across gentle curves, hard at box corners and cylinder caps.
 */
function splitNormals(prim, deg) {
  const pos = prim.getAttribute("POSITION");
  const idx = prim.getIndices();
  if (!pos || !idx) return false;
  const cosT = Math.cos((deg * Math.PI) / 180);
  const n = idx.getCount();
  const P = (i) => pos.getElement(i, []);
  const faceN = [];
  for (let t = 0; t < n; t += 3) {
    const a = P(idx.getScalar(t)),
      b = P(idx.getScalar(t + 1)),
      c = P(idx.getScalar(t + 2));
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cx = u[1] * v[2] - u[2] * v[1],
      cy = u[2] * v[0] - u[0] * v[2],
      cz = u[0] * v[1] - u[1] * v[0];
    const l = Math.hypot(cx, cy, cz) || 1;
    // Area-weighted unit normal: keep the length (2 × area) for weighting.
    faceN.push([cx / l, cy / l, cz / l, l]);
  }
  // Corners that share a position (welded or not).
  const key = (p) => p.map((x) => Math.round(x * 1e5)).join(",");
  const byPos = new Map();
  for (let k = 0; k < n; k++) {
    const kk = key(P(idx.getScalar(k)));
    if (!byPos.has(kk)) byPos.set(kk, []);
    byPos.get(kk).push(k);
  }
  const cornerN = new Array(n);
  for (const corners of byPos.values()) {
    for (const k of corners) {
      const f = faceN[(k / 3) | 0];
      let sx = 0,
        sy = 0,
        sz = 0;
      for (const j of corners) {
        const g = faceN[(j / 3) | 0];
        if (f[0] * g[0] + f[1] * g[1] + f[2] * g[2] >= cosT) {
          sx += g[0] * g[3];
          sy += g[1] * g[3];
          sz += g[2] * g[3];
        }
      }
      const l = Math.hypot(sx, sy, sz) || 1;
      cornerN[k] = [sx / l, sy / l, sz / l];
    }
  }
  // Unweld so each corner owns its normal, then write.
  unweldPrim(prim);
  const nrm = prim.getAttribute("NORMAL");
  if (!nrm) return false;
  for (let k = 0; k < n; k++) nrm.setElement(k, cornerN[k]);
  return true;
}

function unweldPrim(prim) {
  const idx = prim.getIndices();
  const n = idx.getCount();
  for (const sem of prim.listSemantics()) {
    const acc = prim.getAttribute(sem);
    const size = acc.getElementSize();
    const out = new Float32Array(n * size);
    const el = [];
    for (let k = 0; k < n; k++) {
      acc.getElement(idx.getScalar(k), el);
      for (let c = 0; c < size; c++) out[k * size + c] = el[c];
    }
    const fresh = target
      .createAccessor()
      .setType(acc.getType())
      .setArray(out)
      .setNormalized(false)
      .setBuffer(acc.getBuffer());
    prim.setAttribute(sem, fresh);
  }
  const seq = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
  for (let k = 0; k < n; k++) seq[k] = k;
  prim.setIndices(
    target.createAccessor().setType("SCALAR").setArray(seq).setBuffer(idx.getBuffer()),
  );
}

const RENORMAL = [
  /^yard_kre_/,
  /^yard_pounder_/,
  /^yard_cart_real_/,
  /^fs_ox_cart_real_/,
  /^back_shower_jars/,
  /^hall_spittoon$/,
  /^hall_betel_tray$/,
  /^yaymey_incense_bowl$/,
  /^fs_gate_shackle$/,
];
let renormaled = 0;
const seenMeshes = new Set();
for (const node of root.listNodes()) {
  if (!RENORMAL.some((re) => re.test(node.getName()))) continue;
  const mesh = node.getMesh();
  if (!mesh || seenMeshes.has(mesh)) continue;
  seenMeshes.add(mesh);
  for (const prim of mesh.listPrimitives()) {
    if (splitNormals(prim, 55)) renormaled++;
  }
}

// ------------------------------------------------------------------ copy the patch in

for (const ext of source.getRoot().listExtensionsUsed()) {
  if (!root.listExtensionsUsed().some((e) => e.extensionName === ext.extensionName)) {
    target.createExtension(ext.constructor).setRequired(ext.isRequired());
  }
}

const sourceNodes = source.getRoot().listNodes();
const copied = copyToDocument(target, source, sourceNodes);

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

const tmpOut = `${villagePath}.tmp.glb`;
await io.write(tmpOut, target);
renameSync(tmpOut, villagePath);

const afterBytes = statSync(villagePath).size;
console.log(
  `[apply-round5] Removed ${removedCount} nodes, added ${addedCount}, rebound ${rebound} primitives, re-normalled ${renormaled}`,
);
if (missing.length > 0) {
  console.warn(`[apply-round5] Missing materials: ${[...new Set(missing)].join(", ")}`);
}
console.log(
  `[apply-round5] ${villagePath}: ${(beforeBytes / 1024 / 1024).toFixed(2)} MB -> ${(afterBytes / 1024 / 1024).toFixed(2)} MB`,
);
