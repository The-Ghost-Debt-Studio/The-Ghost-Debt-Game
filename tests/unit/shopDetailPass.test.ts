import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import {
  packDetail,
  shopMaterialKind,
  uvPerMetre,
} from "../../src/episodes/ep1/village/ShopDetailPass";

describe("shop detail pass", () => {
  it("knows what the shop materials are made of", () => {
    expect(shopMaterialKind("M_vroad_shop_posts")).toBe("wood");
    expect(shopMaterialKind("M_vroad_shop_tin")).toBe("metal");
    expect(shopMaterialKind("M_vroad_shop_thatch")).toBe("weave");
    expect(shopMaterialKind("M_vroad_shop_krama")).toBe("cloth");
    expect(shopMaterialKind("M_vroad_shop_brick")).toBe("stone");
    expect(shopMaterialKind("M_r7_stoneware_bowl")).toBe("glaze");
    expect(shopMaterialKind("M_r7_sign_coca_cola")).toBe("glaze");
    expect(shopMaterialKind("M_vroad_goods_labels")).toBe("paper");
    expect(shopMaterialKind("food_lime_01.001")).toBe("skin");
    expect(shopMaterialKind("Material.012")).toBe("metal");
  });

  it("leaves light, glass and water as they are", () => {
    for (const name of [
      "M_vroad_shop_bulb",
      "M_vroad_shop_mirror",
      "M_vroad_shop_window_glow",
      "M_r7_bowl_water",
      "M_r7_kuyteav_broth",
      "__GLTFLoader._default",
    ])
      expect(shopMaterialKind(name, 1)).toBeNull();
  });

  it("falls back on metal for an unnamed metallic material", () => {
    expect(shopMaterialKind("Material.099", 0.9)).toBe("metal");
    expect(shopMaterialKind("Material.099", 0)).toBeNull();
  });

  it("packs colour, normal and roughness the way Babylon reads a detail map", () => {
    const size = 4;
    const flat = new Uint8ClampedArray(size * size * 4);
    for (let i = 0; i < size * size; i++) flat.set([90, 128, 200, 255], i * 4);
    const packed = packDetail(flat, size);
    expect([...packed.slice(0, 4)]).toEqual([90, 128, 200, 128]);
    // A ramp rising along x tilts the normal toward -x: alpha drops below the middle.
    const ramp = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) ramp.set([128, x * 40, 128, 255], (y * size + x) * 4);
    expect(packDetail(ramp, size)[(1 * size + 1) * 4 + 3]).toBeLessThan(128);
  });

  it("measures how many UV units a metre takes", () => {
    const scene = new Scene(new NullEngine());
    const box = CreateBox("b", { size: 2 }, scene);
    // A box's faces each run 0–1 over its 2 m sides: half a unit a metre.
    expect(uvPerMetre([box])).toBeCloseTo(0.5, 1);
    scene.getEngine().dispose();
  });
});
