#!/usr/bin/env node
/**
 * Surgically merges `/tmp/village_bugfix_patch.glb` into `public/assets/ep1/ep1_area_village.glb`
 * AND repairs all 3 palm tree meshes (`sugar_palm`, `sugar_palm_lod1`, `sugar_palm_lod2`) so
 * every single palm trunk in the Village scene is 100% solid and watertight with zero holes:
 *
 *  1. Replaces `vroad_goods_6_*` (Dentist Shop: floor fan removed, realistic clinic interior)
 *  2. Replaces `well_stool` with the wider, grounded weathered wooden washing bench
 *  3. Replaces `ground` and `vroad_road` with the original watertight, unsimplified meshes (zero seam lines!)
 *  4. Adds `wash_room_crate_1_lid` flush atop `wash_room_crate_1`
 *  5. Replaces `yard_kre_*` with the upgraded multi-part realistic bamboo bed & props
 *  6. Rebuilds `prim[0]` (`M_flora_sugar_palm_Material_49`) on `sugar_palm`, `sugar_palm_lod1`,
 *     and `sugar_palm_lod2` as 100% watertight ringed bark trunks matching each mesh's exact centerline.
 */
import { renameSync, statSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { copyToDocument, prune, unpartition } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const [villagePath, patchPath] = process.argv.slice(2);
if (!villagePath || !patchPath) {
  throw new Error(
    "Usage: node tools/areas/apply-village-bugfix-patch.mjs <village.glb> <patch.glb>",
  );
}

const previousStamp = statSync(villagePath).mtimeMs;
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

// Remove replaced & retired nodes cleanly before importing patch nodes:
// - Dentist shop procedural goods (`vroad_goods_6_*`)
// - Old bamboo bed (`yard_kre_*`) and old rice pounder (`yard_pounder_*`)
// - Old tiny `well_stool`, `ground`, `vroad_road`, `wash_room_crate_1_lid`
// - Excess scattered ground-level water jars down/around the front & sides of the house
//   (`front_water_jar_*`, `front_jar_lids_*`, `col_water_jar_*`, `rain_jar_*`, `col_rain_jar_*`,
//   `footwash_jar*`, `col_footwash_jar`) — replaced by the 3 very big shower jars at the back!
const shouldRemove = (name) =>
  patchNodeNames.has(name) ||
  /^vroad_goods_6_(?!rice_sack|basket|food_|yellow_onion)/.test(name) ||
  /^yard_kre_/.test(name) ||
  /^yard_pounder_/.test(name) ||
  /^yard_cart(?:_|$)/.test(name) ||
  /^fs_ox_cart(?:_|$)/.test(name) ||
  /^back_shower_/.test(name) ||
  /^col_back_shower_jar_/.test(name) ||
  /^front_water_jar_\d+$/.test(name) ||
  /^front_jar_lids_/.test(name) ||
  /^col_water_jar_\d+$/.test(name) ||
  /^(col_)?rain_jar_\d+$/.test(name) ||
  /^(col_)?footwash_jar(_lid)?$/.test(name) ||
  /^folded_cloth_\d+$/.test(name) ||
  name === "wash_room_fu_coffin_lacquer" ||
  name === "wash_room_fu_coffin_gilt" ||
  name === "wash_room_rv_bed_wood" ||
  name === "bath_things_hr_soap" ||
  name === "footwash_ladle" ||
  name === "well_stool" ||
  name === "ground" ||
  name === "vroad_road" ||
  name === "wash_room_crate_1_lid";

let removedCount = 0;
for (const node of [...target.getRoot().listNodes()]) {
  if (shouldRemove(node.getName())) {
    node.dispose();
    removedCount++;
  }
}

// Copy extensions if needed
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
if (missing.length) {
  console.warn("WARNING: Unmatched materials:", [...new Set(missing)]);
}

const scene = target.getRoot().getDefaultScene() ?? target.getRoot().listScenes()[0];
for (const srcScene of source.getRoot().listScenes()) {
  for (const child of srcScene.listChildren()) {
    scene.addChild(copied.get(child));
  }
}

// =========================================================================
// Image 5: Repair ALL 3 palm tree trunk meshes (`sugar_palm`, `sugar_palm_lod1`,
// `sugar_palm_lod2`) by replacing the decimation-shredded `Material_49` trunk
// primitive with a 100% watertight, smoothly tapered & organically ringed trunk
// following each mesh's exact local centerline and radius profile!
// =========================================================================
function repairPalmTrunk(meshName, radialSegs, heightRings) {
  const mesh = target
    .getRoot()
    .listMeshes()
    .find((m) => m.getName() === meshName);
  if (!mesh) {
    console.warn(`Palm mesh not found: ${meshName}`);
    return false;
  }
  const trunkPrim = mesh
    .listPrimitives()
    .find((p) => p.getMaterial()?.getName() === "M_flora_sugar_palm_Material_49");
  if (!trunkPrim) {
    console.warn(`Trunk primitive not found on ${meshName}`);
    return false;
  }

  // Sample exact centerline (cx(y), cz(y)) and radius r(y) from existing trunk + inner petiole boots
  const posAcc = trunkPrim.getAttribute("POSITION");
  const pts = [];
  const v = [0, 0, 0];
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < posAcc.getCount(); i++) {
    posAcc.getElement(i, v);
    pts.push([v[0], v[1], v[2]]);
    if (v[1] < minY) minY = v[1];
    if (v[1] > maxY) maxY = v[1];
  }
  // Also sample prim[1] (shaggy petiole sheath) upper vertices for accurate upper centerline up to y=+0.74
  const sheathPts = [];
  for (const p of mesh.listPrimitives()) {
    const mn = p.getMaterial()?.getName() || "";
    if (mn === "M_flora_sugar_palm_Material_50" || mn === "M_flora_sugar_palm_Material_51") {
      const pa = p.getAttribute("POSITION");
      for (let i = 0; i < pa.getCount(); i++) {
        pa.getElement(i, v);
        sheathPts.push([v[0], v[1], v[2]]);
      }
    }
  }

  // Fit smooth centerline & radius across 10 vertical control stations from y=-1.02 to y=+0.74
  const yStart = Math.min(minY, -1.0) - 0.02; // slight root embed so trunk never floats
  const yEnd = Math.min(maxY, 0.74);
  const ctrlN = 10;
  const ctrl = [];
  let lastCx = 0;
  let lastCz = 0.015;
  for (let k = 0; k < ctrlN; k++) {
    const t = k / (ctrlN - 1);
    const y = yStart + (yEnd - yStart) * t;
    const band = 0.14;
    let sub = pts.filter((p) => Math.abs(p[1] - y) < band);
    if (sub.length < 12 && sheathPts.length > 0) {
      sub = sheathPts.filter((p) => Math.abs(p[1] - y) < band);
    }
    let cx = lastCx;
    let cz = lastCz;
    let r = 0.024;
    if (sub.length >= 6) {
      cx = sub.reduce((a, p) => a + p[0], 0) / sub.length;
      cz = sub.reduce((a, p) => a + p[2], 0) / sub.length;
      const rs = sub.map((p) => Math.hypot(p[0] - cx, p[2] - cz)).sort((a, b) => a - b);
      r = rs[Math.floor(rs.length * 0.55)];
      lastCx = cx;
      lastCz = cz;
    }
    // Enforce natural realistic sugar-palm silhouette: flared root buttress at base, smooth taper up
    const rootFlare = t < 0.12 ? (1.0 - t / 0.12) ** 1.6 * 0.014 : 0.0;
    const baseR = 0.036 * (1 - t) + 0.021 * t + rootFlare;
    const clampedR = Math.max(0.02, Math.min(0.056, 0.45 * r + 0.55 * baseR));
    ctrl.push({ t, y, cx, cz, r: clampedR });
  }
  // Smooth centerline with a 3-tap box filter so there are zero kinks
  for (let pass = 0; pass < 2; pass++) {
    const copy = ctrl.map((c) => ({ ...c }));
    for (let k = 1; k < ctrlN - 1; k++) {
      ctrl[k].cx = 0.25 * copy[k - 1].cx + 0.5 * copy[k].cx + 0.25 * copy[k + 1].cx;
      ctrl[k].cz = 0.25 * copy[k - 1].cz + 0.5 * copy[k].cz + 0.25 * copy[k + 1].cz;
      ctrl[k].r = 0.25 * copy[k - 1].r + 0.5 * copy[k].r + 0.25 * copy[k + 1].r;
    }
  }

  const sampleCtrl = (t) => {
    const f = t * (ctrlN - 1);
    const i0 = Math.min(ctrlN - 2, Math.max(0, Math.floor(f)));
    const i1 = i0 + 1;
    const a = f - i0;
    return {
      y: ctrl[i0].y + (ctrl[i1].y - ctrl[i0].y) * a,
      cx: ctrl[i0].cx + (ctrl[i1].cx - ctrl[i0].cx) * a,
      cz: ctrl[i0].cz + (ctrl[i1].cz - ctrl[i0].cz) * a,
      r: ctrl[i0].r + (ctrl[i1].r - ctrl[i0].r) * a,
    };
  };

  // Build watertight tube with duplicated UV seam column (s = 0..radialSegs) + top/bottom caps
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let iy = 0; iy <= heightRings; iy++) {
    const t = iy / heightRings;
    const c = sampleCtrl(t);
    // Subtle authentic Cambodian sugar-palm leaf-scar rings along the bark
    const ringWave = 1.0 + 0.032 * Math.sin(t * Math.PI * 36.0);
    const rRing = c.r * ringWave;
    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const ang = u * Math.PI * 2;
      const nx = Math.cos(ang);
      const nz = Math.sin(ang);
      // Slight natural root fluting near base
      const flute = t < 0.14 ? 1.0 + 0.06 * (1.0 - t / 0.14) * Math.cos(ang * 5.0 + 0.7) : 1.0;
      const rr = rRing * flute;
      positions.push(c.cx + nx * rr, c.y, c.cz + nz * rr);
      normals.push(nx, 0, nz);
      // Match original bark UV tiling (U ~ 0..2.0, V ~ 0..9.2)
      uvs.push(u * 2.0, t * 9.2);
    }
  }

  const stride = radialSegs + 1;
  for (let iy = 0; iy < heightRings; iy++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = iy * stride + s;
      const b = a + 1;
      const c = (iy + 1) * stride + s;
      const d = c + 1;
      // Right-handed CCW outward winding (positive normal = (cos a, 0, sin a))
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // Bottom cap & top cap so trunk is 100% closed manifold
  const botCenterIdx = positions.length / 3;
  const c0 = sampleCtrl(0);
  positions.push(c0.cx, c0.y, c0.cz);
  normals.push(0, -1, 0);
  uvs.push(0.5, 0.0);
  for (let s = 0; s < radialSegs; s++) {
    indices.push(botCenterIdx, s, s + 1);
  }

  const topCenterIdx = positions.length / 3;
  const c1 = sampleCtrl(1);
  positions.push(c1.cx, c1.y, c1.cz);
  normals.push(0, 1, 0);
  uvs.push(0.5, 9.2);
  const topRow = heightRings * stride;
  for (let s = 0; s < radialSegs; s++) {
    indices.push(topCenterIdx, topRow + s + 1, topRow + s);
  }

  // Recompute smooth vertex normals across the tube body for realistic shading
  const accNx = new Float32Array(positions.length / 3);
  const accNy = new Float32Array(positions.length / 3);
  const accNz = new Float32Array(positions.length / 3);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i];
    const ib = indices[i + 1];
    const ic = indices[i + 2];
    const ax = positions[ia * 3],
      ay = positions[ia * 3 + 1],
      az = positions[ia * 3 + 2];
    const bx = positions[ib * 3],
      by = positions[ib * 3 + 1],
      bz = positions[ib * 3 + 2];
    const cx = positions[ic * 3],
      cy = positions[ic * 3 + 1],
      cz = positions[ic * 3 + 2];
    const e1x = bx - ax,
      e1y = by - ay,
      e1z = bz - az;
    const e2x = cx - ax,
      e2y = cy - ay,
      e2z = cz - az;
    const fx = e1y * e2z - e1z * e2y;
    const fy = e1z * e2x - e1x * e2z;
    const fz = e1x * e2y - e1y * e2x;
    accNx[ia] += fx;
    accNy[ia] += fy;
    accNz[ia] += fz;
    accNx[ib] += fx;
    accNy[ib] += fy;
    accNz[ib] += fz;
    accNx[ic] += fx;
    accNy[ic] += fy;
    accNz[ic] += fz;
  }
  // Stitch seam normals (s=0 and s=radialSegs)
  for (let iy = 0; iy <= heightRings; iy++) {
    const i0 = iy * stride;
    const i1 = iy * stride + radialSegs;
    const sx = accNx[i0] + accNx[i1];
    const sy = accNy[i0] + accNy[i1];
    const sz = accNz[i0] + accNz[i1];
    accNx[i0] = accNx[i1] = sx;
    accNy[i0] = accNy[i1] = sy;
    accNz[i0] = accNz[i1] = sz;
  }
  for (let i = 0; i < accNx.length; i++) {
    const len = Math.hypot(accNx[i], accNy[i], accNz[i]) || 1;
    normals[i * 3] = accNx[i] / len;
    normals[i * 3 + 1] = accNy[i] / len;
    normals[i * 3 + 2] = accNz[i] / len;
  }

  const buffer = target.getRoot().listBuffers()[0];
  const newPos = target
    .createAccessor(`${meshName}_trunk_pos`)
    .setType("VEC3")
    .setArray(new Float32Array(positions))
    .setBuffer(buffer);
  const newNorm = target
    .createAccessor(`${meshName}_trunk_norm`)
    .setType("VEC3")
    .setArray(new Float32Array(normals))
    .setBuffer(buffer);
  const newUv = target
    .createAccessor(`${meshName}_trunk_uv`)
    .setType("VEC2")
    .setArray(new Float32Array(uvs))
    .setBuffer(buffer);
  const newIdx = target
    .createAccessor(`${meshName}_trunk_idx`)
    .setType("SCALAR")
    .setArray(new Uint16Array(indices))
    .setBuffer(buffer);

  // Strip old attributes that don't match vertex count (e.g. TANGENT/COLOR_0) before setting new ones
  for (const sem of trunkPrim.listSemantics()) {
    trunkPrim.setAttribute(sem, null);
  }
  trunkPrim.setAttribute("POSITION", newPos);
  trunkPrim.setAttribute("NORMAL", newNorm);
  trunkPrim.setAttribute("TEXCOORD_0", newUv);
  trunkPrim.setIndices(newIdx);
  return true;
}

// =========================================================================
// Image 5 (round 2): Lift hanging bathroom towels (`bath_krama_0_krama` &
// `bath_krama_1_krama`) cleanly over the clothesline cord (`bath_cord_hr_cord`,
// top y=4.123) so the cord never cuts through the middle of the towel fold!
// =========================================================================
let liftedTowels = 0;
for (const towelName of ["bath_krama_0_krama", "bath_krama_1_krama"]) {
  const node = target
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === towelName);
  if (!node) continue;
  const t = node.getTranslation();
  node.setTranslation([t[0], t[1] + 0.014, t[2]]);
  liftedTowels++;
}

// Also nudge `bath_cord_hr_cord` down by 4mm inside the draped towel fold for extra clearance
const bathCord = target
  .getRoot()
  .listNodes()
  .find((n) => n.getName() === "bath_cord_hr_cord");
if (bathCord) {
  const t = bathCord.getTranslation();
  bathCord.setTranslation([t[0], t[1] - 0.004, t[2]]);
}

const palmsRepaired = [
  repairPalmTrunk("sugar_palm", 14, 28),
  repairPalmTrunk("sugar_palm_lod1", 12, 22),
  repairPalmTrunk("sugar_palm_lod2", 10, 16),
].filter(Boolean).length;

await target.transform(prune({ keepLeaves: true }), unpartition());

const tmpOut = villagePath + ".tmp.glb";
await io.write(tmpOut, target);
if (statSync(villagePath).mtimeMs !== previousStamp) {
  throw new Error("Village GLB changed concurrently; aborting overwrite.");
}
renameSync(tmpOut, villagePath);
console.log(
  `Village bugfix patch applied: removed ${removedCount} nodes, inserted ${sourceNodes.length} nodes (${rebound} primitives bound), repaired ${palmsRepaired}/3 sugar_palm trunk meshes, fixed ${liftedTowels} hanging towels.`,
);
