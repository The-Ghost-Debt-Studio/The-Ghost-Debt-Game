import { closeSync, openSync, readFileSync, readSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { Scene } from "@babylonjs/core/scene";
import { isVillagePlantNode } from "@/episodes/ep1/travel/taxiForest";
import {
  isVillageShopNode,
  shopMove,
  shopReach,
  sortByShop,
  VILLAGE_SHOP_AT,
} from "@/episodes/ep1/travel/taxiVillageShops";
import { isLfsPointer } from "./lfsAsset";

const VILLAGE = "public/assets/ep1/ep1_area_village.glb";
const NO_VILLAGE = isLfsPointer(VILLAGE);
/**
 * Every object name in the village's file, sorted: CI doesn't fetch that large model, so it checks
 * this list instead. After re-exporting the village, refresh it and look over what changed:
 * npx vitest run tests/unit/taxiVillageShops.test.ts -u
 */
const VILLAGE_NAMES = "tests/fixtures/ep1-village-nodes.txt";

/** The node names of a GLB, read from its JSON alone. */
function nodeNames(path: string): string[] {
  const file = openSync(path, "r");
  try {
    const head = Buffer.alloc(20);
    readSync(file, head, 0, 20, 0);
    const json = Buffer.alloc(head.readUInt32LE(12));
    readSync(file, json, 0, json.length, 20);
    const gltf = JSON.parse(json.toString("utf8")) as { nodes: { name?: string }[] };
    return gltf.nodes.map((n) => n.name ?? "");
  } finally {
    closeSync(file);
  }
}

describe("the village's shops on the ride", () => {
  const village = NO_VILLAGE
    ? readFileSync(VILLAGE_NAMES, "utf8").trimEnd().split("\n")
    : nodeNames(VILLAGE);
  const roadside = nodeNames("public/assets/ep1/ep1_taxi_roadside.glb");

  it.skipIf(NO_VILLAGE)("lists the names the village's file really has", async () => {
    const names = village.filter(Boolean).sort();
    await expect(`${names.join("\n")}\n`).toMatchFileSnapshot("../fixtures/ep1-village-nodes.txt");
  });

  it("finds every shop, and every plant, in the village's own file", () => {
    expect([...VILLAGE_SHOP_AT].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    for (const shop of VILLAGE_SHOP_AT) {
      expect(village).toContain(`vroad_shop_${shop}_deck`);
      expect(roadside).toContain(`taxi_road_shop_${shop}_deck`);
    }
    expect(village.filter(isVillagePlantNode).length).toBeGreaterThanOrEqual(15);
  });

  it("brings no colliders, puzzles, haunts or triggers along", () => {
    const brought = village.filter(isVillageShopNode);
    expect(brought.length).toBeGreaterThan(100);
    expect(brought.filter((n) => /col_|hide_|trigger|puzzle|clue|spawn|ghost/i.test(n))).toEqual(
      [],
    );
  });

  it("leaves only their decks of the ride's own old shops, and what is told along the road", () => {
    const shops = roadside.filter((n) => /^taxi_road_shop_\d/.test(n)).sort();
    expect(shops).toEqual(VILLAGE_SHOP_AT.map((_, place) => `taxi_road_shop_${place}_deck`));
    for (const want of [/stupa/, /poster_board/, /paddy_rice/, /anchor_shop_lamp/])
      expect(
        roadside.some((n) => want.test(n)),
        String(want),
      ).toBe(true);
  });

  it("draws carcass and signs from afar, goods only near by", () => {
    expect(shopReach("vroad_shop_1_posts", "M_vroad_wood")).toBe("building");
    expect(shopReach("vroad_goods_1_bottles", "M_vroad_wood")).toBe("goods");
  });

  it("carries a point of one deck to the same point of the other", () => {
    const from = Matrix.RotationY(0.4).multiply(Matrix.Translation(30, 1, -12));
    const to = Matrix.RotationY(-1.1).multiply(Matrix.Translation(-7, -0.24, 44));
    const { turn, shift } = shopMove(from, to);
    const move = Matrix.Compose(Vector3.One(), turn, shift);
    const corner = new Vector3(2, 0.5, 1);
    const there = Vector3.TransformCoordinates(Vector3.TransformCoordinates(corner, from), move);
    expect(there.subtract(Vector3.TransformCoordinates(corner, to)).length()).toBeLessThan(1e-4);
  });

  it("cuts a batch that spans two shops between them, losing no face", () => {
    const engine = new NullEngine(),
      scene = new Scene(engine);
    try {
      const a = CreateBox("a", {}, scene),
        b = CreateBox("b", {}, scene),
        own = CreateBox("own", {}, scene);
      b.position.x = 20;
      own.position.x = 19;
      const batch = Mesh.MergeMeshes([a, b], true, true)!;
      batch.sideOrientation = 0;
      const shops = sortByShop(
        [batch, own],
        [
          { x: 0, z: 0 },
          { x: 20, z: 0 },
        ],
      );
      expect(shops.map((list) => list.map((m) => m.getTotalIndices()))).toEqual([[36], [36, 36]]);
      expect(shops[0][0].sideOrientation).toBe(0);
      expect(batch.isDisposed()).toBe(true);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
