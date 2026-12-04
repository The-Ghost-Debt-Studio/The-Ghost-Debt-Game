#!/usr/bin/env node
/**
 * Surgically fixes Image 2 (Driving Scene car interior wall near Sora's right leg) in
 * `public/assets/ep1/ep1_taxi_cabin.glb`:
 *
 * The original Citroën Rosalie body shell (`taxi_car_taxi_painted_steel`,
 * `taxi_car_taxi_dashboard_walnut`, `taxi_car_taxi_body_lacquer_external`, `taxi_car_door`)
 * tapers inward forward of the A-pillar (z = 0.45..0.82), causing grey stamped-steel panels
 * and dark reddish walnut/body triangles to slice diagonally straight through the tailored
 * brown leatherette footwell kickplate wall (`taxi_footwell_kickplates`, inner face |x|=0.472)
 * right beside Sora's right leg and shoe.
 *
 * This patch cleanly tucks those intrusive side-wall vertices outward behind the kickplate
 * inner face (|x| >= 0.492) while preserving the rest of the cabin, dashboard, firewall, and
 * pedals untouched.
 */
import { renameSync, statSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const cabinPath = process.argv[2] || "public/assets/ep1/ep1_taxi_cabin.glb";
const previousStamp = statSync(cabinPath).mtimeMs;

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder": MeshoptDecoder,
  "meshopt.encoder": MeshoptEncoder,
});

const doc = await io.read(cabinPath);

// Helper: invert a 4x4 affine matrix (column-major)
function invert4(m) {
  const a00 = m[0],
    a01 = m[1],
    a02 = m[2],
    a03 = m[3];
  const a10 = m[4],
    a11 = m[5],
    a12 = m[6],
    a13 = m[7];
  const a20 = m[8],
    a21 = m[9],
    a22 = m[10],
    a23 = m[11];
  const a30 = m[12],
    a31 = m[13],
    a32 = m[14],
    a33 = m[15];
  const b00 = a00 * a11 - a01 * a10,
    b01 = a00 * a12 - a02 * a10,
    b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11,
    b04 = a01 * a13 - a03 * a11,
    b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30,
    b07 = a20 * a32 - a22 * a30,
    b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31,
    b10 = a21 * a33 - a23 * a31,
    b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) throw new Error("Singular node matrix");
  det = 1 / det;
  return [
    (a11 * b11 - a12 * b10 + a13 * b09) * det,
    (a02 * b10 - a01 * b11 - a03 * b09) * det,
    (a31 * b05 - a32 * b04 + a33 * b03) * det,
    (a22 * b04 - a21 * b05 - a23 * b03) * det,
    (a12 * b08 - a10 * b11 - a13 * b07) * det,
    (a00 * b11 - a02 * b08 + a03 * b07) * det,
    (a32 * b02 - a30 * b05 - a33 * b01) * det,
    (a20 * b05 - a22 * b02 + a23 * b01) * det,
    (a10 * b10 - a11 * b08 + a13 * b06) * det,
    (a01 * b08 - a00 * b10 - a03 * b06) * det,
    (a30 * b04 - a31 * b02 + a33 * b00) * det,
    (a21 * b02 - a20 * b04 - a23 * b00) * det,
    (a11 * b07 - a10 * b09 - a12 * b06) * det,
    (a00 * b09 - a01 * b07 + a02 * b06) * det,
    (a31 * b01 - a30 * b03 - a32 * b00) * det,
    (a20 * b03 - a21 * b01 + a22 * b00) * det,
  ];
}

function mulPt(m, v) {
  return [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14],
  ];
}

const TARGET_NODES = [
  "taxi_car_taxi_painted_steel",
  "taxi_car_taxi_dashboard_walnut",
  "taxi_car_taxi_body_lacquer_external",
  "taxi_car_door",
];

let totalMoved = 0;
let totalDroppedTris = 0;

for (const name of TARGET_NODES) {
  const node = doc
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === name);
  if (!node || !node.getMesh()) continue;
  const world = node.getWorldMatrix();
  const inv = invert4(world);
  let moved = 0;
  let dropped = 0;

  for (const prim of node.getMesh().listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    if (!pos) continue;
    const v = [0, 0, 0];

    // Step 1: Tuck side-wall vertices in the footwell zone cleanly outside the kickplate inner wall (|x| >= 0.494)
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, v);
      const w = mulPt(world, v);
      const ax = Math.abs(w[0]);
      // Side wall zone in passenger (-X) & driver (+X) footwells, from floor sill (-0.10) up to underdash shelf (0.505)
      if (ax > 0.365 && ax < 0.494 && w[1] > -0.1 && w[1] < 0.505 && w[2] > 0.35 && w[2] < 0.88) {
        const sign = w[0] < 0 ? -1 : 1;
        // Push cleanly behind leatherette kickplate inner face (0.472) while staying inside outer body (0.544)
        w[0] = sign * 0.494;
        const local = mulPt(inv, w);
        pos.setElement(i, local);
        moved++;
      }
    }

    // Step 2: Drop any residual stray triangle of `painted_steel` / `dashboard_walnut` that STILL spans
    // inside the passenger/driver footwell cavity in front of the firewall bulkhead (z < 0.684, |x| < 0.470, y < 0.50)
    const idx = prim.getIndices();
    if (
      idx &&
      (name === "taxi_car_taxi_painted_steel" || name === "taxi_car_taxi_dashboard_walnut")
    ) {
      const oldArr = idx.getArray();
      const kept = [];
      const va = [0, 0, 0],
        vb = [0, 0, 0],
        vc = [0, 0, 0];
      for (let i = 0; i < oldArr.length; i += 3) {
        const ia = oldArr[i],
          ib = oldArr[i + 1],
          ic = oldArr[i + 2];
        pos.getElement(ia, va);
        pos.getElement(ib, vb);
        pos.getElement(ic, vc);
        const wa = mulPt(world, va),
          wb = mulPt(world, vb),
          wc = mulPt(world, vc);
        const cx = (wa[0] + wb[0] + wc[0]) / 3;
        const cy = (wa[1] + wb[1] + wc[1]) / 3;
        const cz = (wa[2] + wb[2] + wc[2]) / 3;
        // If triangle centroid pokes into the side-footwell cavity near Sora's right leg (or mirrored driver side)
        const intrudes =
          Math.abs(cx) > 0.36 &&
          Math.abs(cx) < 0.47 &&
          cy > 0.03 &&
          cy < 0.495 &&
          cz > 0.42 &&
          cz < 0.695;
        if (intrudes) {
          dropped++;
        } else {
          kept.push(ia, ib, ic);
        }
      }
      if (kept.length !== oldArr.length) {
        const Typed = oldArr.constructor;
        idx.setArray(new Typed(kept));
      }
    }
  }
  console.log(
    `  ${name}: tucked ${moved} verts behind kickplate, dropped ${dropped} intrusive tris`,
  );
  totalMoved += moved;
  totalDroppedTris += dropped;
}

// Step 3 (Image 4 round 2): Convert the lower dashboard-height corner panels of
// `taxi_interior_apillar_trim` (y = 0.608..0.869 directly behind the taximeter & mirrored
// driver corner) from pitch-black `M_cab_pillar_leatherette` to `M_taxi_dashboard_walnut`
// so the entire wall behind the taximeter is continuous walnut wood all the way to the A-pillar.
const apillarNode = doc
  .getRoot()
  .listNodes()
  .find((n) => n.getName() === "taxi_interior_apillar_trim");
const walnutMat = doc
  .getRoot()
  .listMaterials()
  .find((m) => m.getName() === "M_taxi_dashboard_walnut");

let walnutPanelTris = 0;
if (apillarNode && apillarNode.getMesh() && walnutMat) {
  const mesh = apillarNode.getMesh();
  const origPrim = mesh.listPrimitives()[0];
  const wm = apillarNode.getWorldMatrix();
  const pos = origPrim.getAttribute("POSITION");
  const idx = origPrim.getIndices();
  if (pos && idx) {
    const oldArr = idx.getArray();
    const upperIdx = [];
    const lowerIdx = [];
    const va = [0, 0, 0],
      vb = [0, 0, 0],
      vc = [0, 0, 0];
    for (let i = 0; i < oldArr.length; i += 3) {
      const ia = oldArr[i],
        ib = oldArr[i + 1],
        ic = oldArr[i + 2];
      pos.getElement(ia, va);
      pos.getElement(ib, vb);
      pos.getElement(ic, vc);
      const wa = mulPt(wm, va),
        wb = mulPt(wm, vb),
        wc = mulPt(wm, vc);
      const cy = (wa[1] + wb[1] + wc[1]) / 3;
      if (cy < 0.9) {
        lowerIdx.push(ia, ib, ic);
        walnutPanelTris++;
      } else {
        upperIdx.push(ia, ib, ic);
      }
    }
    if (lowerIdx.length > 0) {
      const Typed = oldArr.constructor;
      idx.setArray(new Typed(upperIdx));

      // Build clean walnut primitive with matching horizontal wood-grain UV projection
      const buf = doc.getRoot().listBuffers()[0];
      const norm = origPrim.getAttribute("NORMAL");
      const vCount = pos.getCount();
      const uvArr = new Float32Array(vCount * 2);
      const vTmp = [0, 0, 0];
      for (let i = 0; i < vCount; i++) {
        pos.getElement(i, vTmp);
        const w = mulPt(wm, vTmp);
        // Horizontal walnut grain flowing cleanly along dashboard width/depth
        uvArr[i * 2] = (w[0] + w[2] * 0.65) * 1.45;
        uvArr[i * 2 + 1] = w[1] * 1.45;
      }
      const uvAcc = doc
        .createAccessor("taxi_dash_corner_uv")
        .setType("VEC2")
        .setArray(uvArr)
        .setBuffer(buf);
      const lowerIdxAcc = doc
        .createAccessor("taxi_dash_corner_idx")
        .setType("SCALAR")
        .setArray(new Uint16Array(lowerIdx))
        .setBuffer(buf);
      const walnutPrim = doc
        .createPrimitive()
        .setAttribute("POSITION", pos)
        .setAttribute("TEXCOORD_0", uvAcc)
        .setIndices(lowerIdxAcc)
        .setMaterial(walnutMat);
      if (norm) walnutPrim.setAttribute("NORMAL", norm);
      mesh.addPrimitive(walnutPrim);
    }
  }
}

const tmpOut = cabinPath + ".tmp.glb";
await io.write(tmpOut, doc);
if (statSync(cabinPath).mtimeMs !== previousStamp) {
  throw new Error("Cabin GLB changed concurrently; aborting overwrite.");
}
renameSync(tmpOut, cabinPath);
console.log(
  `Taxi cabin fixes applied cleanly: tucked ${totalMoved} verts, dropped ${totalDroppedTris} intrusive tris, converted ${walnutPanelTris} dashboard corner tris behind taximeter to walnut.`,
);
