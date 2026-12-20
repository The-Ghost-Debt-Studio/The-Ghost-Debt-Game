import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Matrix } from "@babylonjs/core/Maths/math.vector";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { mergeStaticMeshes } from "@/render/staticBatcher";
import { dressVillageRoad } from "../act1/villageRoadLook";
import { LevelParts } from "../village/LevelParts";
import { placeMotoCub } from "../village/MotoCub";
import { applyShopDetailPass } from "../village/ShopDetailPass";
import { Ep1BrandLibrary } from "../village/VillageBrandLibrary";
import { dressRoadSurfaces, dressShopGoods, spaceShopGoods } from "../village/VillageDetailPass";
import { applyRoadShopProps } from "../village/VillagePropsPass";
import { addShopTableProps, swapShopLabels } from "../village/VillageShopBrands";
import { refineNoodleShop, refineShopMaterials } from "../village/VillageShopUpgrades";

/**
 * Which of the village road's eight shops stands at each of the ride's eight places. Both roads
 * were laid out by one builder with the same eight trades, each on a deck of its own size.
 */
export const VILLAGE_SHOP_AT: readonly number[] = [0, 5, 6, 1, 2, 3, 7, 4];
/** The motorbike repair shop, by its village number. */
const MOTO_SHOP = 2;

/** The shops' nodes in the village file: not their colliders, lamps, puzzles or haunts. */
const SHOP_NODE =
  /^(vroad_(shop|goods)_\d_|vroad_khmer_posters$|r6_shop_?\d_|r6_(noodle|moto|grocery|barber|salon)_)/;
export const isVillageShopNode = (name: string): boolean => SHOP_NODE.test(name);

/** How far off a piece of the roadside is still worth drawing (read by TaxiVisuals). */
export type RoadsideReach = "goods" | "building" | "undergrowth" | "rice";
export function roadsideReach(mesh: AbstractMesh): RoadsideReach | undefined {
  return (mesh.metadata as { roadsideReach?: RoadsideReach } | null)?.roadsideReach;
}

/**
 * The carcass and the signs are seen from far down the road; the goods and furniture, thousands
 * of bottles and tins a few pixels across, only from near by.
 */
export function shopReach(meshName: string, materialName: string): RoadsideReach {
  const carcass =
    /^(vroad_shop_\d_|vroad_khmer_posters|r6_shop_\d_brand_signs)/.test(meshName) &&
    /^M_(vroad_|r7_(sign_|forged_iron))/.test(materialName);
  return carcass ? "building" : "goods";
}

/** The index of the point nearest to (x, z). */
export function nearestShop(
  centres: readonly { x: number; z: number }[],
  x: number,
  z: number,
): number {
  let best = 0,
    least = Infinity;
  centres.forEach((c, i) => {
    const d = (c.x - x) ** 2 + (c.z - z) ** 2;
    if (d < least) [best, least] = [i, d];
  });
  return best;
}

/** The faces of `mesh` listed in `corners` as a mesh of their own, in world space. */
function takeFaces(mesh: Mesh, corners: readonly number[], name: string): Mesh {
  const part = new Mesh(name, mesh.getScene());
  const slot = new Map<number, number>();
  const from: number[] = [];
  const indices = corners.map((i) => {
    let at = slot.get(i);
    if (at === undefined) {
      slot.set(i, (at = from.length));
      from.push(i);
    }
    return at;
  });
  for (const kind of mesh.getVerticesDataKinds()) {
    const data = mesh.getVerticesData(kind);
    if (!data) continue;
    const stride = data.length / mesh.getTotalVertices();
    const out = new Float32Array(from.length * stride);
    from.forEach((i, k) => {
      for (let s = 0; s < stride; s++) out[k * stride + s] = data[i * stride + s];
    });
    part.setVerticesData(kind, out, false, stride);
  }
  part.setIndices(indices);
  part.material = mesh.material;
  part.receiveShadows = mesh.receiveShadows;
  part.sideOrientation = mesh.sideOrientation;
  part.bakeTransformIntoVertices(mesh.computeWorldMatrix(true));
  return part;
}

/**
 * Sorts meshes by the shop they stand in. What the village batched across several shops (the
 * posters, the water bowls) is cut up between them.
 */
export function sortByShop(
  meshes: readonly Mesh[],
  centres: readonly { x: number; z: number }[],
): Mesh[][] {
  const shops: Mesh[][] = centres.map(() => []);
  for (const mesh of meshes) {
    const world = mesh.computeWorldMatrix(true);
    const { minimumWorld: lo, maximumWorld: hi } = mesh.getBoundingInfo().boundingBox;
    const ends = [lo.x, hi.x].flatMap((x) => [lo.z, hi.z].map((z) => nearestShop(centres, x, z)));
    const points = mesh.getVerticesData(VertexBuffer.PositionKind);
    const indices = mesh.getIndices();
    if (ends.every((shop) => shop === ends[0]) || !points || !indices) {
      shops[nearestShop(centres, (lo.x + hi.x) / 2, (lo.z + hi.z) / 2)].push(mesh);
      continue;
    }
    const faces: number[][] = centres.map(() => []);
    const middle = new Vector3();
    for (let i = 0; i < indices.length; i += 3) {
      middle.setAll(0);
      for (let c = 0; c < 3; c++) {
        const p = indices[i + c] * 3;
        middle.addInPlaceFromFloats(points[p] / 3, points[p + 1] / 3, points[p + 2] / 3);
      }
      const at = Vector3.TransformCoordinates(middle, world);
      faces[nearestShop(centres, at.x, at.z)].push(indices[i], indices[i + 1], indices[i + 2]);
    }
    const used = faces.flatMap((list, shop) => (list.length ? [shop] : []));
    if (used.length === 1) {
      shops[used[0]].push(mesh);
      continue;
    }
    for (const shop of used)
      shops[shop].push(takeFaces(mesh, faces[shop], `${mesh.name}_at_${shop}`));
    mesh.dispose();
  }
  return shops;
}

/** The village's own dressing of its shops, in the order the village does it. */
async function dressShops(
  scene: Scene,
  container: AssetContainer,
  maxLights: number,
): Promise<{ loose: Mesh[]; moto: TransformNode | null }> {
  const root = new TransformNode("taxi_village_shop_props", scene);
  refineShopMaterials(scene, container);
  refineNoodleShop(scene, container, root, maxLights);
  const parts = new LevelParts(scene, container);
  spaceShopGoods(container);
  dressRoadSurfaces(parts, container);
  dressShopGoods(parts, container);
  applyRoadShopProps(scene, container, parts);
  parts.surfacer.sweep(container);
  applyShopDetailPass(scene, container);
  dressVillageRoad(container.materials);
  swapShopLabels(scene);
  const lib = new Ep1BrandLibrary(scene, "taxi_shop", maxLights);
  addShopTableProps({ scene, lib, parent: root, meshes: [] });
  // The bike last: it stands on the dressed shop's floor, wherever that is found to be.
  const moto = await placeMotoCub(scene, { passing: true });
  return {
    loose: root.getChildMeshes(false).filter((m): m is Mesh => m instanceof Mesh),
    moto,
  };
}

/** How a shop gets from the village to the ride: the move that takes one deck to the other. */
export function shopMove(from: Matrix, to: Matrix): { turn: Quaternion; shift: Vector3 } {
  const turn = new Quaternion(),
    shift = new Vector3();
  from.clone().invert().multiply(to).decompose(undefined, turn, shift);
  return { turn, shift };
}

/**
 * The village road's eight shops, carried whole to the places of the ride's eight. `container`
 * holds them as the village file has them; `decks` are the ride's own old decks, whose places
 * they take (world matrices with the route at rest). They are dressed where they stand in the
 * village by the village's own passes, and only then moved, so the two never drift apart.
 */
export async function buildTaxiVillageShops(
  scene: Scene,
  container: AssetContainer,
  decks: readonly Matrix[],
  route: TransformNode,
  maxLights: number,
): Promise<Mesh[]> {
  const deckOf = VILLAGE_SHOP_AT.map((shop) => {
    const deck = container.meshes.find((m) => m.name === `vroad_shop_${shop}_deck`);
    if (!deck) throw new Error(`The village file has no deck for shop ${shop}`);
    return deck.computeWorldMatrix(true).clone();
  });
  const centres = deckOf.map((m) => {
    const at = m.getTranslation();
    return { x: at.x, z: at.z };
  });
  const { loose, moto } = await dressShops(scene, container, maxLights);
  if (scene.isDisposed) return [];

  const bike = new Set<AbstractMesh>(moto?.getChildMeshes(false) ?? []);
  const standing = [...container.meshes, ...loose].filter(
    (m): m is Mesh =>
      m instanceof Mesh &&
      !m.isDisposed() &&
      m.isEnabled() &&
      m.isVisible &&
      m.getTotalVertices() > 0 &&
      m.material !== null,
  );
  const out: Mesh[] = [];
  sortByShop(standing, centres).forEach((meshes, place) => {
    const holder = new TransformNode(`taxi_village_shop_${place}`, scene);
    const merged = mergeStaticMeshes(meshes, {
      cellKeyFor: () => "shop",
      group: (mesh) => shopReach(mesh.name, mesh.material?.name ?? ""),
    });
    for (const mesh of merged) {
      mesh.unfreezeWorldMatrix();
      mesh.doNotSyncBoundingInfo = false;
      mesh.setParent(holder);
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      const { batchGroup } = mesh.metadata as { batchGroup: RoadsideReach };
      mesh.metadata = { roadsideReach: batchGroup };
      out.push(mesh);
    }
    if (moto && VILLAGE_SHOP_AT[place] === MOTO_SHOP) {
      moto.setParent(holder);
      for (const mesh of bike)
        if (mesh instanceof Mesh && mesh.getTotalVertices() > 0) {
          mesh.metadata = { roadsideReach: "goods" };
          out.push(mesh);
        }
    }
    const { turn, shift } = shopMove(deckOf[place], decks[place]);
    holder.parent = route;
    holder.position.copyFrom(shift);
    holder.rotationQuaternion = turn;
  });
  for (const mesh of out)
    if (mesh.material instanceof PBRMaterial) mesh.material.maxSimultaneousLights = maxLights;
  return out;
}
