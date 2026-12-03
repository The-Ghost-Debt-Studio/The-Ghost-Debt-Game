#!/usr/bin/env node
/**
 * Surgically merges the focused Blender polish patch (`/tmp/village_polish_patch.glb`)
 * into `public/assets/ep1/ep1_area_village.glb` WITHOUT touching or recompressing any
 * unrelated meshes/textures:
 *
 *  1. Replaces all 8 roadside shops' procedural `vroad_goods_{0..7}_*` meshes (fixed lathe/torus
 *     normals, Barber fan hub & spacing, Barber white wall box removed, Moto calendar moved clear
 *     of inner tubes) — binding every primitive onto the existing village materials by name.
 *  2. Replaces `fu_monks_table`, `fu_monks_cloth_*`, `fu_monks_fringe*`, and `fu_wreath_bow_l`
 *     with the grounded 4-legged draped table & single wreath-mounted mourning bow, and removes
 *     `fu_wreath_bow_r`, `fu_dread_rag_0..6`, and `col_fu_dread_rag_0..6`.
 *  3. Removes all 27 road/farm-path bark & dry-branch debris nodes (`vroad_bark_debris_*`,
 *     `vroad_dry_branches_*`, `bark_debris_*`, `dry_branches_*`, `prop_dry_branches_*`).
 *  4. Translates `vroad_shop_2_broom` clear of the red drum (+0.95 m in X) and translates
 *     `dress_store_basket_1` clear of `store_shelving` (+0.38 m in Z).
 */
import { renameSync, statSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { copyToDocument, prune, unpartition } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const [villagePath, patchPath] = process.argv.slice(2);
if (!villagePath || !patchPath) {
  throw new Error(
    "Usage: node tools/areas/apply-village-polish-patch.mjs <village.glb> <patch.glb>",
  );
}

const previousStamp = statSync(villagePath).mtimeMs;
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder": MeshoptDecoder,
  "meshopt.encoder": MeshoptEncoder,
});

const [target, source] = await Promise.all([io.read(villagePath), io.read(patchPath)]);
const canonical = (name) => name.replace(/\.\d+$/, "");
const materials = new Map(
  target
    .getRoot()
    .listMaterials()
    .map((m) => [canonical(m.getName()), m]),
);

const patchNodeNames = new Set(
  source
    .getRoot()
    .listNodes()
    .map((n) => n.getName()),
);

// Exact removal patterns:
// - Replaced procedural shop goods, uncluttered shop posters, & funeral table/bow nodes (re-imported from patch)
// - Floating funeral white dread rags + their colliders + right floating bow
// - Road & farm-path sticks / bark debris
// - 5 of the 7 cluttered roadside poster boards (keep only outer boards #3 and #5!)
const shouldRemove = (name) =>
  patchNodeNames.has(name) ||
  /^vroad_goods_\d+_(?!rice_sack|basket|food_|yellow_onion)/.test(name) ||
  /^vroad_khmer_posters$/.test(name) ||
  /^vroad_shop_1_news$/.test(name) ||
  /^(vroad_poster_board_|light_flame_vroad_board_)[01246]($|_)/.test(name) ||
  /^fu_monks_(table|cloth|fringe|leg)/.test(name) ||
  /^fu_wreath_bow_/.test(name) ||
  /^(col_)?fu_dread_rag_\d+$/.test(name) ||
  /^(vroad_)?(bark_debris|dry_branches|prop_dry_branches)/.test(name);

let removedCount = 0;
for (const node of [...target.getRoot().listNodes()]) {
  if (shouldRemove(node.getName())) {
    node.dispose();
    removedCount++;
  }
}

// Helper: filter triangles in a mesh node using a predicate on its 3 glTF world-space vertices
function filterNodeTriangles(node, shouldDropTri) {
  const mesh = node.getMesh();
  if (!mesh) return 0;
  const m = node.getWorldMatrix(); // column-major 4x4
  const toWorld = (v) => [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14],
  ];
  let dropped = 0;
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    const idxAcc = prim.getIndices();
    if (!pos || !idxAcc) continue;
    const oldArr = idxAcc.getArray();
    const kept = [];
    const v0 = [0, 0, 0];
    const v1 = [0, 0, 0];
    const v2 = [0, 0, 0];
    for (let i = 0; i < oldArr.length; i += 3) {
      const a = oldArr[i];
      const b = oldArr[i + 1];
      const c = oldArr[i + 2];
      pos.getElement(a, v0);
      pos.getElement(b, v1);
      pos.getElement(c, v2);
      if (shouldDropTri(toWorld(v0), toWorld(v1), toWorld(v2))) {
        dropped++;
      } else {
        kept.push(a, b, c);
      }
    }
    if (kept.length !== oldArr.length) {
      const TypedArray = oldArr.constructor;
      idxAcc.setArray(new TypedArray(kept));
    }
  }
  return dropped;
}

// 3b. Filter `vroad_board_posters` to keep ONLY triangles belonging to outer boards #3 & #5
const boardPostersNode = target
  .getRoot()
  .listNodes()
  .find((n) => n.getName() === "vroad_board_posters");
if (boardPostersNode) {
  const keepCenters = [
    [-19.097, 57.665], // board #3
    [18.371, 45.888], // board #5
  ];
  const boardDropped = filterNodeTriangles(boardPostersNode, (a, b, c) => {
    const cx = (a[0] + b[0] + c[0]) / 3;
    const cz = (a[2] + b[2] + c[2]) / 3;
    return !keepCenters.some(([kx, kz]) => Math.hypot(cx - kx, cz - kz) < 2.6);
  });
  console.log(`Trimmed vroad_board_posters: dropped ${boardDropped} tris (kept boards #3 & #5)`);
}

// 3c. Strip orphan wooden frames, side-wall backing boards, opposite corner boards, and corner iron
//     straps for the removed village shop posters from `vroad_shop_{0..7}_posts` & `_iron`!
const SHOP_FRAMES = [
  {
    idx: 0,
    trade: "noodle",
    ox: 0.38179,
    oy: -58.909756,
    oz: 0.5438,
    yaw: 1.664444,
    hw: 2.75,
    doorW: 2.05,
  },
  {
    idx: 1,
    trade: "tv_coffee",
    ox: 12.693882,
    oy: -58.399912,
    oz: 0.2921,
    yaw: 1.513982,
    hw: 2.6,
    doorW: 1.65,
  },
  {
    idx: 2,
    trade: "moto",
    ox: -12.733407,
    oy: -59.370196,
    oz: 0.2818,
    yaw: 1.670149,
    hw: 2.85,
    doorW: 2.05,
  },
  {
    idx: 3,
    trade: "grocery",
    ox: 24.811094,
    oy: -58.703348,
    oz: 0.3104,
    yaw: 1.576148,
    hw: 2.95,
    doorW: 2.05,
  },
  {
    idx: 4,
    trade: "outpost",
    ox: -25.449337,
    oy: -59.299044,
    oz: 0.3127,
    yaw: 1.513867,
    hw: 2.6,
    doorW: 1.65,
  },
  {
    idx: 5,
    trade: "barber",
    ox: -11.702848,
    oy: -45.116998,
    oz: 0.2799,
    yaw: -1.616351,
    hw: 2.75,
    doorW: 2.05,
  },
  {
    idx: 6,
    trade: "dentist_salon",
    ox: 11.670911,
    oy: -44.174241,
    oz: 0.3037,
    yaw: -1.502665,
    hw: 3.15,
    doorW: 2.05,
  },
  {
    idx: 7,
    trade: "salon",
    ox: -24.742383,
    oy: -45.063964,
    oz: 0.3283,
    yaw: -1.498889,
    hw: 2.65,
    doorW: 2.05,
  },
];

for (const sf of SHOP_FRAMES) {
  const c = Math.cos(-sf.yaw);
  const s = Math.sin(-sf.yaw);
  const toShopLocal = (gw) => {
    // glTF (gx, gy, gz) -> Blender (bx=gx, by=-gz, bz=gy)
    const dx = gw[0] - sf.ox;
    const dy = -gw[2] - sf.oy;
    const dz = gw[1] - sf.oz;
    return [c * dx - s * dy, s * dx + c * dy, dz];
  };
  // Removed front flank poster sits on the spirit-shrine side (opposite the kept poster)
  const rmFrontSign = sf.trade === "barber" ? 1 : -1;

  const inRemovedPostBox = (p) => {
    const [lx, ly, lz] = p;
    // 1. 4 removed side-wall poster frames & backing boards (strictly clear of side window at x=-2.72 and wall rails)
    if (
      Math.abs(ly) >= sf.hw + 0.042 &&
      Math.abs(ly) <= sf.hw + 0.16 &&
      lx >= -2.25 &&
      lx <= 0.05 &&
      lz >= 1.15 &&
      lz <= 2.68
    ) {
      return true;
    }
    // 2. Removed opposite corner post board (clear of vertical corner post at x=1.75)
    if (
      lx >= 1.815 &&
      lx <= 1.96 &&
      ly >= -sf.hw - 0.65 &&
      ly <= -sf.hw + 0.72 &&
      lz >= 1.6 &&
      lz <= 2.56
    ) {
      return true;
    }
    // 3. Removed 1 front flank poster frame (strictly clear of wall planks at x<=0.046 & doors at x>=0.20)
    if (
      lx >= 0.048 &&
      lx <= 0.12 &&
      rmFrontSign * ly >= sf.doorW * 0.5 + 0.02 &&
      rmFrontSign * ly <= sf.hw - 0.02 &&
      lz >= 1.2 &&
      lz <= 2.64
    ) {
      return true;
    }
    // 4. Old crude boxy veranda railings & oversized diagonal X-braces on Shop 6 (dentist) &
    //    Shop 7 (salon) — replaced by detailed colonial Khmer balustrades in vroad_goods_{idx}_shop_dark_wood!
    //    (X-brace bottom corners reach z=0.09, while under-deck floor beams stay at z<=0.13 with x<=1.70
    //    or run along y=-hw..hw; vertical corner posts extend to z>2.5 and fail the per-triangle check.)
    if ((sf.idx === 6 || sf.idx === 7) && lx >= 1.65 && lx <= 1.85 && lz >= 0.06 && lz <= 1.25) {
      return true;
    }
    // 5. Old crude veranda bench leg blocks in Shop 5 (barber) & Shop 7 (salon) posts mesh —
    //    replaced by detailed bevelled waiting benches in vroad_goods_{5,7}_shop_dark_wood!
    if ((sf.idx === 5 || sf.idx === 7) && lx >= 0.8 && lx <= 1.28 && lz >= 0.12 && lz <= 0.58) {
      return true;
    }
    return false;
  };

  const postsNode = target
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === `vroad_shop_${sf.idx}_posts`);
  if (postsNode) {
    const dp = filterNodeTriangles(postsNode, (a, b, c) => {
      const la = toShopLocal(a);
      const lb = toShopLocal(b);
      const lc = toShopLocal(c);
      // Protect under-deck floor beams/joists (all vertices at or below deck top z=0.18)
      if (Math.max(la[2], lb[2], lc[2]) <= 0.185) return false;
      return inRemovedPostBox(la) && inRemovedPostBox(lb) && inRemovedPostBox(lc);
    });
    if (dp > 0)
      console.log(
        `Stripped ${dp} orphan poster-frame/railing/bench tris from vroad_shop_${sf.idx}_posts`,
      );
  }

  const ironNode = target
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === `vroad_shop_${sf.idx}_iron`);
  if (ironNode) {
    const inRemovedIron = (p) => {
      const [lx, ly, lz] = p;
      // 1. Removed corner-board iron straps
      if (
        lx >= 1.64 &&
        lx <= 1.86 &&
        ly >= -sf.hw - 0.11 &&
        ly <= -sf.hw + 0.11 &&
        ((lz >= 1.79 && lz <= 1.85) || (lz >= 2.31 && lz <= 2.37))
      ) {
        return true;
      }
      // 2. ALL static folded metal accordion/scissor door bars & links across ALL shops!
      if (
        lx >= 0.04 &&
        lx <= 0.13 &&
        Math.abs(ly) >= 0.48 &&
        Math.abs(ly) <= 1.08 &&
        lz >= 0.17 &&
        lz <= 2.55
      ) {
        return true;
      }
      // 3. Shop 1 orphan iron snack-case lid slab left from taxi builder at z=1.37
      if (
        sf.idx === 1 &&
        lx >= -0.09 &&
        lx <= 0.37 &&
        ly >= 0.14 &&
        ly <= 0.9 &&
        lz >= 1.34 &&
        lz <= 1.4
      ) {
        return true;
      }
      return false;
    };
    const di = filterNodeTriangles(
      ironNode,
      (a, b, c) =>
        inRemovedIron(toShopLocal(a)) &&
        inRemovedIron(toShopLocal(b)) &&
        inRemovedIron(toShopLocal(c)),
    );
    if (di > 0)
      console.log(`Stripped ${di} metal-door/strap/orphan tris from vroad_shop_${sf.idx}_iron`);
  }
}

// 4. Surgical translations for clipping standalone props:
//    - vroad_shop_2_broom: move +0.95m along X so it rests neatly along front wall clear of red drum
const broom = target
  .getRoot()
  .listNodes()
  .find((n) => n.getName() === "vroad_shop_2_broom");
if (broom) {
  const t = broom.getTranslation();
  // Idempotent guard: only shift if still in its original clipping zone (x < -14.7)
  if (t[0] < -14.7) {
    broom.setTranslation([t[0] + 0.95, t[1], t[2]]);
    console.log(
      "Shifted vroad_shop_2_broom ->",
      broom.getTranslation().map((v) => +v.toFixed(3)),
    );
  }
}

//    - dress_store_basket_1 (parent of wicker_basket_01.007): shift Z from -30.1 to -29.72 clear of store_shelving
const basketParent = target
  .getRoot()
  .listNodes()
  .find((n) => n.getName() === "dress_store_basket_1");
if (basketParent) {
  const t = basketParent.getTranslation();
  if (t[2] < -29.9) {
    basketParent.setTranslation([t[0], t[1], -29.72]);
    console.log(
      "Shifted dress_store_basket_1 ->",
      basketParent.getTranslation().map((v) => +v.toFixed(3)),
    );
  }
}

//    - house_brass_pot_02_15 & store_shelf_things_hp_tin: separate cleanly on store_shelving bay 1!
const brassPot = target
  .getRoot()
  .listNodes()
  .find((n) => n.getName() === "house_brass_pot_02_15");
if (brassPot) {
  const t = brassPot.getTranslation();
  if (t[0] > 2.7) {
    brassPot.setTranslation([2.57, t[1], t[2]]);
    console.log(
      "Shifted house_brass_pot_02_15 ->",
      brassPot.getTranslation().map((v) => +v.toFixed(3)),
    );
  }
}
const storeTin = target
  .getRoot()
  .listNodes()
  .find((n) => n.getName() === "store_shelf_things_hp_tin");
if (storeTin) {
  const t = storeTin.getTranslation();
  if (t[0] < 3.15) {
    storeTin.setTranslation([3.24, t[1], t[2]]);
    console.log(
      "Shifted store_shelf_things_hp_tin ->",
      storeTin.getTranslation().map((v) => +v.toFixed(3)),
    );
  }
}

// 4b. Relocate ALL overlapping / door-clipping / bench-clipping veranda props across Shops 0–7
//     using exact idempotent shop-local bounding-box centers `(cx, cy)` and optional floor `z0`!
function nodeShopLocalBox(node, sf) {
  const mesh = node.getMesh();
  if (!mesh) return null;
  const m = node.getWorldMatrix();
  const c = Math.cos(-sf.yaw);
  const s = Math.sin(-sf.yaw);
  const mn = [Infinity, Infinity, Infinity];
  const mx = [-Infinity, -Infinity, -Infinity];
  const v = [0, 0, 0];
  for (const p of mesh.listPrimitives()) {
    const pos = p.getAttribute("POSITION");
    if (!pos) continue;
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, v);
      const gx = m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12];
      const gy = m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13];
      const gz = m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14];
      const dx = gx - sf.ox;
      const dy = -gz - sf.oy;
      const dz = gy - sf.oz;
      const lx = c * dx - s * dy;
      const ly = s * dx + c * dy;
      if (lx < mn[0]) mn[0] = lx;
      if (lx > mx[0]) mx[0] = lx;
      if (ly < mn[1]) mn[1] = ly;
      if (ly > mx[1]) mx[1] = ly;
      if (dz < mn[2]) mn[2] = dz;
      if (dz > mx[2]) mx[2] = dz;
    }
  }
  return { mn, mx };
}

function placeShopProp(shopIdx, nodeName, targetCx, targetCy, targetZ0 = null) {
  const sf = SHOP_FRAMES[shopIdx];
  const node = target
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === nodeName);
  if (!node) return;
  const b = nodeShopLocalBox(node, sf);
  if (!b) return;
  const curCx = (b.mn[0] + b.mx[0]) * 0.5;
  const curCy = (b.mn[1] + b.mx[1]) * 0.5;
  const dlx = targetCx - curCx;
  const dly = targetCy - curCy;
  const dlz = targetZ0 !== null ? targetZ0 - b.mn[2] : 0;
  if (Math.abs(dlx) < 0.005 && Math.abs(dly) < 0.005 && Math.abs(dlz) < 0.005) return;
  const cos = Math.cos(sf.yaw);
  const sin = Math.sin(sf.yaw);
  const dbx = cos * dlx - sin * dly;
  const dby = sin * dlx + cos * dly;
  const t = node.getTranslation();
  node.setTranslation([t[0] + dbx, t[1] + dlz, t[2] - dby]);
}

// Shop 0 (Noodle): move dining table & stools clear of folded doors, stove, cart & balustrades
placeShopProp(0, "vroad_shop_0_ph_wooden_table_02", 1.08, -1.98);
placeShopProp(0, "vroad_shop_0_ph_tea_set_01", 1.0, -2.14, 0.914);
placeShopProp(0, "vroad_shop_0_ph_vintage_oil_lamp", 1.26, -2.38, 0.912);
placeShopProp(0, "vroad_shop_0_ph_wooden_stool_01", 0.38, -1.64);
placeShopProp(0, "vroad_shop_0_ph_wooden_stool_01.001", 0.38, -2.28);
placeShopProp(0, "vroad_shop_0_ph_folding_wooden_stool", 1.24, -1.04);
placeShopProp(0, "vroad_shop_0_clay_stove", 0.48, 1.54);
placeShopProp(0, "vroad_shop_0_cooking_pot", 0.48, 1.54, 0.36);
placeShopProp(0, "vroad_shop_0_ph_wooden_crate_01", 1.24, 1.52);
placeShopProp(0, "vroad_shop_0_basket_round", 0.58, 1.98);
placeShopProp(0, "vroad_shop_0_ph_wicker_basket_01", 1.12, 1.98);
placeShopProp(0, "vroad_shop_0_jar_handles", 0.78, 2.42);
placeShopProp(0, "vroad_shop_0_winnowing_tray", 0.24, 2.38);

// Shop 1 (TV / Coffee): separate counter tea set & jug cleanly from tins/jar, separate veranda stove/stools/crate/sack/basket
placeShopProp(1, "vroad_shop_1_ph_tea_set_01", 0.16, -0.72, 1.076);
placeShopProp(1, "vroad_shop_1_ph_jug_01", 0.16, -0.26, 1.076);
placeShopProp(1, "vroad_shop_1_clay_stove", 0.48, -1.62);
placeShopProp(1, "vroad_shop_1_cooking_pot", 0.48, -1.62, 0.37);
placeShopProp(1, "vroad_shop_1_basket_round", 0.52, -2.18);
placeShopProp(1, "vroad_shop_1_ph_wooden_stool_01", 1.06, -0.72);
placeShopProp(1, "vroad_shop_1_ph_folding_wooden_stool", 0.92, 0.02);
placeShopProp(1, "vroad_shop_1_ph_wooden_stool_01.001", 1.06, 0.74);
placeShopProp(1, "vroad_shop_1_rice_sack", 0.46, 1.9);
placeShopProp(1, "vroad_shop_1_ph_wooden_crate_01", 1.12, 1.52);
placeShopProp(1, "vroad_shop_1_kettle", 1.12, 1.52, 0.47);

// Shop 3 (Grocery): untangle veranda dining table, stools, stove, crate, baskets, buckets & interior rice sack
placeShopProp(3, "vroad_shop_3_ph_wooden_table_02", 1.11, 1.62);
placeShopProp(3, "vroad_shop_3_ph_tea_set_01", 1.12, 1.62, 0.892);
placeShopProp(3, "vroad_shop_3_ph_jug_01", 1.08, 1.92, 0.892);
placeShopProp(3, "vroad_shop_3_ph_wooden_stool_01", 0.38, 1.68);
placeShopProp(3, "vroad_shop_3_ph_folding_wooden_stool", 1.14, 0.72);
placeShopProp(3, "vroad_shop_3_rice_sack", 0.46, 2.4);
placeShopProp(3, "vroad_shop_3_ph_wooden_bucket_01", 0.9, 2.54);
placeShopProp(3, "vroad_shop_3_clay_stove", 0.48, -1.6);
placeShopProp(3, "vroad_shop_3_cooking_pot", 0.48, -1.6, 0.37);
placeShopProp(3, "vroad_shop_3_ph_wooden_crate_01", 1.14, -1.52);
placeShopProp(3, "vroad_shop_3_basket_deep", 0.48, -2.04);
placeShopProp(3, "vroad_shop_3_ph_wicker_basket_01", 1.08, -2.06);
placeShopProp(3, "vroad_shop_3_basket_round", 0.56, -2.52);
placeShopProp(3, "vroad_shop_3_jar_handles", 1.04, -2.58);
placeShopProp(3, "vroad_shop_3_winnowing_tray", 0.22, -2.56);
placeShopProp(3, "vroad_goods_3_rice_sack.002", -1.72, 2.38, 0.185);

// Shop 4 (Outpost): pull stool out from inside table & bucket out from inside rain jar
placeShopProp(4, "vroad_shop_4_ph_wooden_stool_01", 1.1, 0.44);
placeShopProp(4, "vroad_shop_4_ph_wooden_bucket_01", 1.36, -1.24);

// Shop 5 (Barber): lift oil lamp flush onto waiting bench, move stove/basket/stools out of doorway & overlaps
placeShopProp(5, "vroad_shop_5_ph_vintage_oil_lamp", 1.04, -2.02, 0.628);
placeShopProp(5, "vroad_shop_5_clay_stove", 0.48, -2.38);
placeShopProp(5, "vroad_shop_5_kettle", 0.48, -2.38, 0.37);
placeShopProp(5, "vroad_shop_5_ph_wicker_basket_01", 0.46, -1.48);
placeShopProp(5, "vroad_shop_5_ph_wooden_stool_01", 1.22, 1.12);
placeShopProp(5, "vroad_shop_5_ph_folding_wooden_stool", 1.24, 1.74);

// Shop 6 (Dentist): separate stool from basket_deep and crate from wicker_basket
placeShopProp(6, "vroad_shop_6_ph_folding_wooden_stool", 1.18, -1.58);
placeShopProp(6, "vroad_shop_6_ph_wicker_basket_01", 0.48, 1.62);
placeShopProp(6, "vroad_shop_6_ph_wooden_crate_01", 1.18, 2.12);

// Shop 7 (Salon): pull stool out from inside waiting bench, separate crate from basket_deep & basket_round
placeShopProp(7, "vroad_shop_7_ph_wooden_stool_01", 1.24, -1.16);
placeShopProp(7, "vroad_shop_7_ph_wooden_crate_01", 1.18, -1.94);
placeShopProp(7, "vroad_shop_7_ph_wicker_basket_01", 0.62, 2.08);
placeShopProp(7, "vroad_shop_7_basket_round", 0.48, -2.38);

// Ensure extensions match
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

// Rebind EVERY imported primitive onto the existing compressed village materials!
let rebound = 0;
let missingMats = [];
for (const original of source.getRoot().listMeshes()) {
  const mesh = copied.get(original);
  if (!mesh) continue;
  for (const primitive of mesh.listPrimitives()) {
    const imported = primitive.getMaterial();
    if (!imported) continue;
    const canon = canonical(imported.getName());
    const existing = materials.get(canon);
    if (existing) {
      primitive.setMaterial(existing);
      rebound++;
    } else {
      missingMats.push(imported.getName());
    }
  }
}
if (missingMats.length) {
  console.warn("Unmatched patch materials (kept imported):", [...new Set(missingMats)]);
}

const scene = target.getRoot().getDefaultScene() ?? target.getRoot().listScenes()[0];
for (const sourceScene of source.getRoot().listScenes()) {
  for (const child of sourceScene.listChildren()) {
    scene.addChild(copied.get(child));
  }
}

await target.transform(prune({ keepLeaves: true }), unpartition());

const tmpOut = villagePath + ".tmp.glb";
await io.write(tmpOut, target);
if (statSync(villagePath).mtimeMs !== previousStamp) {
  throw new Error("Village GLB changed concurrently; aborting overwrite.");
}
renameSync(tmpOut, villagePath);
console.log(
  `Village polish patch applied cleanly: removed ${removedCount} buggy/debris nodes, inserted ${sourceNodes.length} fixed nodes (${rebound} primitives bound to existing village materials).`,
);
