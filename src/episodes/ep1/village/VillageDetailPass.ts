import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { boxUvs, type Surface } from "./FuneralTextures";
import { LevelParts } from "./LevelParts";
import { buildRicePounderShed } from "./RicePounderShed";
import { buildTransformerPole } from "./TransformerPole";

/**
 * The village's second detail pass, run on the level before its statics are merged (and before
 * the incense is lit, so the smoke rises from where the sticks now stand):
 * - the grocery's crates of soft drinks stand clear of the shelf they were pushed into;
 * - the Neak Ta's big censer keeps its sticks and ash when it moves off the banana-trunk candle;
 * - the funeral table is laid out the way a family lays one: incense in the middle at the back,
 *   a candle either side of it, the fruit stacked on its footed tray in front, bananas beside it;
 * - no banana leaf grows through a power pole;
 * - the poles, their iron, transformer, insulators and lamp shade, the culvert and its marker
 *   posts, and every box, tin and bottle on the shop shelves wear painted detail maps
 *   (tools/build-village-detail-textures.mjs);
 * - the rice pounder in the front yard and its shed are built again (RicePounderShed.ts);
 * - so is the road's transformer pole with its street lamp (TransformerPole.ts).
 */
export function applyVillageDetailPass(scene: Scene, container: AssetContainer): void {
  const parts = new LevelParts(scene, container);
  spaceShopGoods(container);
  spaceNeakTaCenser(container);
  arrangeFuneralTable(container);
  clearBarnWindowToolRack(container);
  clearMonksTableThreadCoil(container);
  clearWellMemorialFoliage(container);
  clearPolesOfBananaLeaves(container);
  dressRoadFurniture(parts, container);
  dressShopGoods(parts, container);
  buildRicePounderShed(parts, container);
  buildTransformerPole(parts, container);
  parts.surfacer.sweep(container);
}

/**
 * The step ladder under the house was set down tipped onto two legs. Stood up on all four, it
 * keeps only the way it faces. Runs before the level's props are set down on the ground.
 */
const LADDER_SHIFT = new Vector3(0.5, 0, 0);

export function uprightLadders(container: AssetContainer): void {
  for (const node of container.transformNodes) {
    if (node.name !== "prop_wooden_ladder_02") continue;
    const q = node.rotationQuaternion;
    if (!q) continue;
    // Its turn is a yaw times a tip about its own x: dropping x and z keeps the yaw alone.
    const upright = new Quaternion(0, q.y, 0, q.w);
    upright.normalize();
    node.rotationQuaternion = upright;
    node.computeWorldMatrix(true);
    // Stood clear of the pillar's stone plinth beside it (x -6.23 to -5.77), not against it.
    node.setAbsolutePosition(node.getAbsolutePosition().add(LADDER_SHIFT));
    node.computeWorldMatrix(true);
    for (const mesh of node.getChildMeshes(false)) mesh.computeWorldMatrix(true);
  }
}

/* -------------------------------------------------------------------------- the geometry */

type Island = { vertices: number[]; centre: Vector3; low: Vector3; high: Vector3 };

/** The pieces of a mesh that touch nowhere else: by shared corners, and by corners in one place. */
function islands(mesh: Mesh, weld = true): Island[] {
  const indices = mesh.getIndices();
  const points = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!indices || !points) return [];
  const count = points.length / 3;
  const parent = new Int32Array(count);
  for (let i = 0; i < count; i++) parent[i] = i;
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const join = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  for (let i = 0; i < indices.length; i += 3) {
    join(indices[i], indices[i + 1]);
    join(indices[i], indices[i + 2]);
  }
  if (weld) {
    const seen = new Map<string, number>();
    for (let i = 0; i < count; i++) {
      const key = `${Math.round(points[i * 3] * 2000)},${Math.round(points[i * 3 + 1] * 2000)},${Math.round(points[i * 3 + 2] * 2000)}`;
      const other = seen.get(key);
      if (other === undefined) seen.set(key, i);
      else join(i, other);
    }
  }
  const world = mesh.computeWorldMatrix(true);
  const groups = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    const root = find(i);
    let list = groups.get(root);
    if (!list) groups.set(root, (list = []));
    list.push(i);
  }
  const out: Island[] = [];
  const p = new Vector3();
  for (const vertices of groups.values()) {
    const low = new Vector3(Infinity, Infinity, Infinity);
    const high = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const v of vertices) {
      Vector3.TransformCoordinatesFromFloatsToRef(
        points[v * 3],
        points[v * 3 + 1],
        points[v * 3 + 2],
        world,
        p,
      );
      low.minimizeInPlace(p);
      high.maximizeInPlace(p);
    }
    out.push({ vertices, centre: low.add(high).scaleInPlace(0.5), low, high });
  }
  return out;
}

/** Moves the chosen islands of a mesh through the world by `by(island)` (null: leave it). */
function moveIslands(mesh: Mesh, by: (island: Island) => Vector3 | null, weld = true): number {
  const found = islands(mesh, weld);
  const moves = found.map((island) => ({ island, delta: by(island) })).filter((m) => m.delta);
  if (!moves.length) return 0;
  if (mesh.geometry && mesh.geometry.meshes.length > 1) mesh.makeGeometryUnique();
  const points = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!points) return 0;
  const inverse = Matrix.Invert(mesh.computeWorldMatrix(true));
  for (const { island, delta } of moves) {
    const local = Vector3.TransformNormal(delta as Vector3, inverse);
    for (const v of island.vertices) {
      points[v * 3] += local.x;
      points[v * 3 + 1] += local.y;
      points[v * 3 + 2] += local.z;
    }
  }
  mesh.setVerticesData(VertexBuffer.PositionKind, points, false);
  mesh.refreshBoundingInfo();
  return moves.length;
}

const meshNamed = (container: AssetContainer, name: string | RegExp): Mesh[] =>
  container.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh &&
      m.getTotalVertices() > 0 &&
      (typeof name === "string" ? m.name === name : name.test(m.name)),
  );

const inside = (p: Vector3, low: readonly number[], high: readonly number[]): boolean =>
  p.x >= low[0] &&
  p.y >= low[1] &&
  p.z >= low[2] &&
  p.x <= high[0] &&
  p.y <= high[1] &&
  p.z <= high[2];

/** Goods that had been pushed into the furniture, moved clear (also the taxi ride's shops'). */
export function spaceShopGoods(container: AssetContainer): void {
  spaceGroceryCrates(container);
  spaceTailorNeedlePacket(container);
}

/**
 * Shop 3, the grocery: its stack of soft-drink crates had been pushed into the end of the back
 * shelf. It comes out a hand's width, clear of the shelf post, the side wall and the eggs.
 */
function spaceGroceryCrates(container: AssetContainer): void {
  const by = new Vector3(0.1, 0, 0.15);
  for (const mesh of meshNamed(container, /^vroad_goods_3_(matte|gloss|glass|label)$/))
    moveIslands(mesh, ({ centre }) =>
      inside(centre, [-27.55, 0.48, 61.12], [-27.1, 1.1, 61.7]) ? by : null,
    );
}

/**
 * Shop 7, the tailor / salon: the flat printed needle packet on the sewing table sat right
 * beneath the Singer's leather drive belt and bedplate edge. Slide it onto the open right
 * side of the dark-teak tabletop so the paper and sewing machine stand cleanly apart.
 */
function spaceTailorNeedlePacket(container: AssetContainer): void {
  const by = new Vector3(-0.18, 0, 0.125);
  for (const mesh of meshNamed(container, /^vroad_goods_7_(matte|label)$/))
    moveIslands(mesh, ({ centre, low, high }) => {
      if (high.y - low.y > 0.04) return null;
      return inside(centre, [26.2, 1.25, 43.86], [26.48, 1.33, 44.1]) ? by : null;
    });
}

/** The Neak Ta's big censer stands where it no longer crowds the banana-trunk candle. */
export const NEAKTA_CENSER_SHIFT = { x: 0.14, z: -0.03 } as const;

/** The sticks, ash and charred ends that stood in the censer go with it (ShrineOfferings.ts). */
function spaceNeakTaCenser(container: AssetContainer): void {
  const by = new Vector3(NEAKTA_CENSER_SHIFT.x, 0, NEAKTA_CENSER_SHIFT.z);
  for (const mesh of meshNamed(container, /^neakta_shrine_offering_(joss_stick|ash|char)$/))
    moveIslands(mesh, ({ centre }) =>
      Math.hypot(centre.x - 3.4, centre.z - 34.4) < 0.12 && centre.y > 0.34 ? by : null,
    );
}

/**
 * The funeral's offering table (1.2 m by 0.7 m, its top at 0.56 m), laid out as a family lays
 * one: the pot of incense in the middle at the back, the two candles in their red glasses either
 * side of it, the fruit stacked on its footed tray in front of the pot, bananas on the left.
 * The water bottles stand at the back corners (VillageRealisticUpgrades.ts).
 */
function arrangeFuneralTable(container: AssetContainer): void {
  const top = meshNamed(container, "fu_table_top")[0];
  if (!top) return;
  top.computeWorldMatrix(true);
  const box = top.getBoundingInfo().boundingBox;
  const cx = box.centerWorld.x;
  const back = box.minimumWorld.z;
  const front = box.maximumWorld.z;
  const tableTop = box.maximumWorld.y;
  const onTable = (low: Vector3, high: Vector3): boolean =>
    low.y > tableTop - 0.02 &&
    high.x > box.minimumWorld.x &&
    low.x < box.maximumWorld.x &&
    high.z > back &&
    low.z < front;

  // The pot of incense, with its sand, ash, sticks and their charred ends.
  const potWhere = new Vector3(cx, 0, back + 0.17);
  const pot = meshNamed(container, "fu_table_things_phra_phum_offering_clay")[0];
  if (pot) {
    pot.computeWorldMatrix(true);
    const was = pot.getBoundingInfo().boundingBox.centerWorld.clone();
    const delta = new Vector3(potWhere.x - was.x, 0, potWhere.z - was.z);
    const near = (centre: Vector3): boolean =>
      Math.hypot(centre.x - was.x, centre.z - was.z) < 0.11 && centre.y > tableTop - 0.01;
    for (const mesh of meshNamed(
      container,
      /^fu_table_things_(phra_phum_offering_clay|phra_phum_incense_sand|offering_ash|offering_char|offering_joss_stick)$/,
    ))
      moveIslands(mesh, ({ centre }) => (near(centre) ? delta : null));
  }

  // The two candles: each glass, its candle and its flame move as one, to either side of the pot.
  const glass = meshNamed(container, "fu_table_things_fu_red_glass")[0];
  if (glass) {
    const pieces = islands(glass).filter(({ low, high }) => onTable(low, high));
    if (pieces.length >= 2) {
      const xs = pieces.map((p) => p.centre.x);
      const split = (Math.min(...xs) + Math.max(...xs)) / 2;
      const flames = meshNamed(container, /^fu_flame_\d+$/);
      [pieces.filter((p) => p.centre.x < split), pieces.filter((p) => p.centre.x >= split)].forEach(
        (cup, k) => {
          const low = cup.reduce((a, p) => a.minimizeInPlace(p.low), cup[0].low.clone());
          const high = cup.reduce((a, p) => a.maximizeInPlace(p.high), cup[0].high.clone());
          const was = low.add(high).scaleInPlace(0.5);
          const delta = new Vector3(cx + (k ? 0.28 : -0.28) - was.x, 0, back + 0.15 - was.z);
          const mine = (centre: Vector3): boolean =>
            Math.hypot(centre.x - was.x, centre.z - was.z) < 0.065;
          moveIslands(glass, ({ centre }) => (mine(centre) ? delta : null));
          for (const mesh of meshNamed(
            container,
            /^fu_table_things_(phra_phum_beeswax|offering_char)$/,
          ))
            moveIslands(mesh, ({ centre, low: l, high: h }) =>
              mine(centre) && onTable(l, h) ? delta : null,
            );
          for (const flame of flames) {
            flame.computeWorldMatrix(true);
            if (!mine(flame.getBoundingInfo().boundingBox.centerWorld)) continue;
            flame.setAbsolutePosition(flame.getAbsolutePosition().add(delta));
            flame.computeWorldMatrix(true);
          }
        },
      );
    }
  }

  // The fruit: six round the tray and one on top, the tray in front of the pot.
  const tray = meshNamed(container, "fu_table_things_fu_gilt_tray")[0];
  const fruit = meshNamed(container, /^fu_table_fruit_(\d+|top)$/);
  if (tray) {
    tray.computeWorldMatrix(true);
    const trayBox = tray.getBoundingInfo().boundingBox;
    const trayAt = new Vector3(cx, 0, front - 0.22);
    const trayMove = new Vector3(
      trayAt.x - trayBox.centerWorld.x,
      0,
      trayAt.z - trayBox.centerWorld.z,
    );
    tray.setAbsolutePosition(tray.getAbsolutePosition().add(trayMove));
    tray.computeWorldMatrix(true);
    const ring = fruit.filter((f) => f.name !== "fu_table_fruit_top");
    const crown = fruit.find((f) => f.name === "fu_table_fruit_top");
    const seat = (mesh: Mesh, x: number, z: number, lift: number): void => {
      mesh.computeWorldMatrix(true);
      const b = mesh.getBoundingInfo().boundingBox;
      const shift = new Vector3(x - b.centerWorld.x, lift, z - b.centerWorld.z);
      mesh.setAbsolutePosition(mesh.getAbsolutePosition().add(shift));
      mesh.computeWorldMatrix(true);
    };
    ring.forEach((mesh, k) => {
      const a = (k / ring.length) * Math.PI * 2 + 0.3;
      seat(mesh, trayAt.x + Math.cos(a) * 0.068, trayAt.z + Math.sin(a) * 0.068, 0);
    });
    if (crown) {
      crown.computeWorldMatrix(true);
      const low = crown.getBoundingInfo().boundingBox.minimumWorld.y;
      const ringTop = Math.min(...ring.map((m) => m.getBoundingInfo().boundingBox.minimumWorld.y));
      seat(crown, trayAt.x, trayAt.z, ringTop + 0.034 - low);
    }
  }

  // The bananas, a hand of them, on the left at the front, clear of the tray.
  const bananas = meshNamed(container, "fu_table_bananas")[0];
  if (bananas) {
    bananas.computeWorldMatrix(true);
    const b = bananas.getBoundingInfo().boundingBox;
    const to = new Vector3(cx - 0.4, 0, front - 0.16);
    bananas.setAbsolutePosition(
      bananas
        .getAbsolutePosition()
        .add(new Vector3(to.x - b.centerWorld.x, 0, to.z - b.centerWorld.z)),
    );
    bananas.computeWorldMatrix(true);
  }
}

/**
 * The power poles along the road stand among banana clumps: any leaf that would pass through a
 * pole, or brush its transformer and lamp, is cut away. Only the leaves: the stems stay.
 */
function clearPolesOfBananaLeaves(container: AssetContainer): void {
  const poles = meshNamed(container, "vroad_poles")[0];
  if (!poles) return;
  const axes = islands(poles)
    .filter(({ low, high }) => high.y - low.y > 3)
    .map(({ low, high }) => ({
      x: (low.x + high.x) / 2,
      z: (low.z + high.z) / 2,
      reach: Math.max(high.x - low.x, high.z - low.z) / 2 + 0.45,
      from: low.y + 0.6,
      to: high.y + 0.4,
    }));
  if (!axes.length) return;
  const p = new Vector3();
  for (const mesh of meshNamed(container, /banana/i)) {
    const indices = mesh.getIndices();
    const points = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (!indices || !points) continue;
    const world = mesh.computeWorldMatrix(true);
    mesh.refreshBoundingInfo();
    const bounds = mesh.getBoundingInfo().boundingBox;
    const nearby = axes.filter(
      (a) =>
        a.x > bounds.minimumWorld.x - a.reach &&
        a.x < bounds.maximumWorld.x + a.reach &&
        a.z > bounds.minimumWorld.z - a.reach &&
        a.z < bounds.maximumWorld.z + a.reach,
    );
    if (!nearby.length) continue;
    // The leaf triangles: those of a submesh whose material is the leaf's.
    const material = mesh.material;
    const leafy = (materialIndex: number): boolean => {
      const named =
        material instanceof MultiMaterial
          ? material.subMaterials[materialIndex]?.name
          : material?.name;
      return /leaf/i.test(named ?? "");
    };
    const leafTriangle = new Uint8Array(indices.length / 3);
    for (const sub of mesh.subMeshes ?? []) {
      if (!leafy(sub.materialIndex)) continue;
      for (let i = sub.indexStart; i < sub.indexStart + sub.indexCount; i += 3)
        leafTriangle[i / 3] = 1;
    }
    const hits = new Uint8Array(points.length / 3);
    let any = false;
    for (let v = 0; v < hits.length; v++) {
      Vector3.TransformCoordinatesFromFloatsToRef(
        points[v * 3],
        points[v * 3 + 1],
        points[v * 3 + 2],
        world,
        p,
      );
      for (const a of nearby)
        if (p.y > a.from && p.y < a.to && Math.hypot(p.x - a.x, p.z - a.z) < a.reach) {
          hits[v] = 1;
          any = true;
          break;
        }
    }
    if (!any) continue;
    // Whole leaves go: a leaf is the leaf triangles joined by their corners.
    const cut = new Set<number>();
    for (const island of islands(mesh, false))
      if (island.vertices.some((v) => hits[v])) for (const v of island.vertices) cut.add(v);
    if (!cut.size) continue;
    if (mesh.geometry && mesh.geometry.meshes.length > 1) mesh.makeGeometryUnique();
    const out = Array.from(indices);
    let removed = 0;
    for (let t = 0; t < out.length / 3; t++) {
      if (!leafTriangle[t] || !cut.has(out[t * 3])) continue;
      out[t * 3 + 1] = out[t * 3];
      out[t * 3 + 2] = out[t * 3];
      removed++;
    }
    if (removed) mesh.setIndices(out, points.length / 3);
  }
}

/**
 * Strips triangles of `mesh` whose world-space vertices touch the given AABB.
 * Used to remove static baked geometry clipping across windows or notes without re-exporting the GLB.
 */
function stripTrianglesInBox(
  mesh: Mesh,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
): void {
  const indices = mesh.getIndices();
  const points = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!indices || !points) return;
  const world = mesh.computeWorldMatrix(true);
  const p = new Vector3();
  const hit = new Uint8Array(points.length / 3);
  let any = false;
  for (let v = 0; v < hit.length; v++) {
    Vector3.TransformCoordinatesFromFloatsToRef(
      points[v * 3],
      points[v * 3 + 1],
      points[v * 3 + 2],
      world,
      p,
    );
    if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY && p.z >= minZ && p.z <= maxZ) {
      hit[v] = 1;
      any = true;
    }
  }
  if (!any) return;
  if (mesh.geometry && mesh.geometry.meshes.length > 1) mesh.makeGeometryUnique();
  const out = Array.from(indices);
  let removed = 0;
  for (let t = 0; t < out.length / 3; t++) {
    const a = out[t * 3];
    const b = out[t * 3 + 1];
    const c = out[t * 3 + 2];
    if (!hit[a] && !hit[b] && !hit[c]) continue;
    out[t * 3 + 1] = a;
    out[t * 3 + 2] = a;
    removed++;
  }
  if (removed) mesh.setIndices(out, points.length / 3);
}

/** Removes the wall tool peg rack, coiled rope, and sickles clipping across the rice barn's south window. */
function clearBarnWindowToolRack(container: AssetContainer): void {
  for (const mesh of container.meshes) {
    if (!(mesh instanceof Mesh)) continue;
    if (mesh.name === "r4_barn_M_hr_dark_teak" || mesh.name === "r4_barn_M_rk_rope") {
      mesh.isVisible = false;
      mesh.isPickable = false;
      mesh.setEnabled(false);
      continue;
    }
    if (mesh.name === "r4_barn_M_rk_hewn" || mesh.name === "r4_barn_M_hr_cast_iron") {
      stripTrianglesInBox(mesh, -24.8, -23.2, 2.2, 2.95, -19.85, -19.4);
    }
  }
}

/** Removes the spiral thread coil resting on top of the monks' offering note on the funeral table. */
function clearMonksTableThreadCoil(container: AssetContainer): void {
  for (const mesh of container.meshes) {
    if (!(mesh instanceof Mesh)) continue;
    if (mesh.name === "coffin_thread_run" || mesh.name.startsWith("coffin_thread_run")) {
      stripTrianglesInBox(mesh, 1.12, 1.4, 0.59, 0.72, -15.88, -15.66);
    }
  }
}

/**
 * Clears overhanging banana/pachira fronds intruding into the brick well farewell viewing corridor
 * so Chanthou and the well offering stay cleanly visible during the pre-dawn farewell ritual.
 */
function clearWellMemorialFoliage(container: AssetContainer): void {
  const foliage = /(banana|pachira|flora|leaf|leaves|fern|shrub|frond)/i;
  for (const mesh of container.meshes) {
    if (!(mesh instanceof Mesh)) continue;
    const matName = mesh.material?.name ?? "";
    if (!foliage.test(mesh.name) && !foliage.test(matName)) continue;
    stripTrianglesInBox(mesh, -11.9, -6.2, 0.35, 3.6, 30.4, 35.6);
  }
}

/* -------------------------------------------------------------------------- the surfaces */

/** The road's own materials, by name, worn as the level lays them (the glTF way up). */
const ROAD_SURFACES: Readonly<Record<string, Surface>> = {
  M_vroad_pole: { map: "vd_pole", worn: true, metres: 0, tint: "#d8cfc4", roughness: 1, relief: 1 },
  M_vroad_shop_iron: {
    map: "vd_hardware",
    worn: true,
    metres: 0,
    tint: "#e8dcd2",
    roughness: 1,
    metallic: 0.55,
    relief: 0.9,
  },
  M_vroad_transformer: {
    map: "vd_tank",
    worn: true,
    metres: 0,
    tint: "#dcdcd4",
    roughness: 1,
    metallic: 0.45,
    relief: 0.8,
  },
  M_vroad_shop_enamel_green: {
    map: "vd_enamel",
    worn: true,
    metres: 0,
    tint: "#ffffff",
    roughness: 1,
    metallic: 0.1,
    relief: 0.6,
  },
};

/** Gives the road's own materials (the poles', the shops' iron and enamel) their pictures. */
export function dressRoadSurfaces(parts: LevelParts, container: AssetContainer): void {
  for (const material of container.materials) {
    const surface = ROAD_SURFACES[material.name];
    if (surface && material instanceof PBRMaterial) parts.surfacer.dress(material, surface, true);
  }
}

function dressRoadFurniture(parts: LevelParts, container: AssetContainer): void {
  const { own } = parts;
  dressRoadSurfaces(parts, container);
  // The insulators were never given a picture: they get one laid round them.
  const glaze = own("M_vd_insulator", {
    map: "vd_glaze",
    worn: true,
    metres: 0,
    tint: "#e8d8c8",
    roughness: 1,
    relief: 0.6,
  });
  for (const mesh of meshNamed(container, "vroad_pole_insulators")) {
    boxUvs(mesh, 0.12, 1.4);
    mesh.material = glaze;
  }

  // The culvert under the farm track's mouth, and the posts that mark it for night drivers.
  const concrete = own("M_vd_culvert", {
    map: "vd_concrete",
    worn: true,
    metres: 0,
    tint: "#e6e0d6",
    roughness: 1,
    relief: 0.9,
  });
  // The pipe's round end stood proud of the headwall on both sides like a wheel: it goes,
  // and its dark bore with it; the headwall alone marks the culvert.
  parts.spent([
    ...meshNamed(container, "vroad_culvert_pipe"),
    ...meshNamed(container, "vroad_culvert_bore"),
  ]);
  const whitewash = own("M_vd_marker_white", {
    map: "vd_whitewash",
    worn: true,
    metres: 0,
    tint: "#f2eee6",
    roughness: 1,
    relief: 0.8,
  });
  const band = own("M_vd_marker_red", {
    map: "vd_whitewash",
    worn: true,
    metres: 0,
    tint: "#b4281e",
    roughness: 0.9,
    relief: 0.7,
  });
  const dress: [string, PBRMaterial, number][] = [
    ["vroad_culvert", concrete, 1.4],
    ["vroad_marker_posts", whitewash, 0.9],
    ["vroad_marker_posts_red", band, 0.9],
  ];
  for (const [name, material, metres] of dress)
    for (const mesh of meshNamed(container, name)) {
      boxUvs(mesh, metres, 1.2);
      mesh.material = material;
    }
}

/**
 * The goods on every shop's shelves are coloured by their corners, with no picture of their
 * own: card and paper, moulded plastic and tinplate each get theirs, near white, so the
 * colours stay and the surfaces come alive. The printed labels get the paper's tooth.
 */
export function dressShopGoods(parts: LevelParts, container: AssetContainer): void {
  const { surfacer, stuff } = parts;
  const kinds: [string, Surface, number][] = [
    [
      "M_vroad_goods_matte",
      { map: "vd_card", worn: true, metres: 0, tint: "#ffffff", roughness: 1, relief: 0.7 },
      0.32,
    ],
    [
      "M_vroad_goods_gloss",
      { map: "vd_plastic", worn: true, metres: 0, tint: "#ffffff", roughness: 1, relief: 0.4 },
      0.28,
    ],
    [
      "M_vroad_goods_metal",
      {
        map: "vd_tin",
        worn: true,
        metres: 0,
        tint: "#ffffff",
        roughness: 1,
        metallic: 0.8,
        relief: 0.5,
      },
      0.2,
    ],
  ];
  for (const [name, surface, metres] of kinds) {
    const material = stuff(name);
    if (!material) continue;
    surfacer.dress(material, surface);
    for (const mesh of container.meshes)
      if (mesh instanceof Mesh && mesh.material === material && mesh.getTotalVertices() > 0)
        boxUvs(mesh, metres, 1.1);
  }
  const labels = stuff("M_vroad_goods_labels");
  if (labels && !labels.bumpTexture) {
    const tooth = surfacer.texture("vd_card_n", true);
    const own = tooth.clone();
    own.uScale = 6;
    own.vScale = 6;
    own.level = 0.45;
    own.wrapU = Texture.WRAP_ADDRESSMODE;
    own.wrapV = Texture.WRAP_ADDRESSMODE;
    labels.bumpTexture = own;
    container.textures.push(own);
  }
}
