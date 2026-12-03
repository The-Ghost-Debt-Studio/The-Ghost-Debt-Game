import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import {
  VILLAGE_BRAND_IDS,
  VILLAGE_SHOP_GOODS_ATLAS_URL,
  villageBrandTextureUrl,
} from "@/episodes/ep1/village/VillageBrandLibrary";
import { buildTaxiKhmerProps } from "@/episodes/ep1/travel/TaxiKhmerProps";
import { buildVillageKhmerProps } from "@/episodes/ep1/village/VillageKhmerProps";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const FORBIDDEN_THAI =
  /thai|mama|chang|singha|leo|redbull|krating|bento|siang|hongthai|poysian|snake_brand|lactasoy|tiparos|mae_?pranom|chaokoh/i;

function makeGltfPbrMat(scene: Scene, name: string): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  // glTF-imported textures carry invertY = false
  mat.albedoTexture = new Texture("data:image/png;base64,", scene, false, false);
  return mat;
}

describe("Village & Taxi real 1990s–2000s Khmer & non-Thai brand assets", () => {
  it("ships valid WebP textures for the 2048×2048 shop atlas and every individual brand", () => {
    const atlasPath = path.join(PUBLIC_DIR, VILLAGE_SHOP_GOODS_ATLAS_URL);
    expect(fs.existsSync(atlasPath), atlasPath).toBe(true);
    const atlasBuf = fs.readFileSync(atlasPath);
    expect(atlasBuf.byteLength).toBeGreaterThan(50_000);
    expect(atlasBuf.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(atlasBuf.subarray(8, 12).toString("ascii")).toBe("WEBP");

    for (const id of VILLAGE_BRAND_IDS) {
      const fullPath = path.join(PUBLIC_DIR, villageBrandTextureUrl(id));
      expect(fs.existsSync(fullPath), id).toBe(true);
      const buf = fs.readFileSync(fullPath);
      expect(buf.byteLength, id).toBeGreaterThan(500);
      expect(buf.subarray(0, 4).toString("ascii"), id).toBe("RIFF");
      expect(buf.subarray(8, 12).toString("ascii"), id).toBe("WEBP");
    }
  });

  it("strictly excludes Thailand products across all village/taxi brand assets", () => {
    for (const id of VILLAGE_BRAND_IDS) {
      expect(FORBIDDEN_THAI.test(id), `Forbidden Thai brand id: ${id}`).toBe(false);
    }
    const dir = path.join(PUBLIC_DIR, "assets/ep1/village-brands");
    for (const file of fs.readdirSync(dir)) {
      expect(FORBIDDEN_THAI.test(file), `Forbidden Thai asset file: ${file}`).toBe(false);
    }
  });
});

describe("TaxiKhmerProps", () => {
  it("swaps taxi newspaper/map materials, builds front & rear cabin props, and disposes cleanly", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const mNews = makeGltfPbrMat(scene, "M_cab_aged_newspaper");
      const mMap = makeGltfPbrMat(scene, "M_cab_aged_map");
      const mShopNews = makeGltfPbrMat(scene, "M_taxi_shop_news");

      const res = buildTaxiKhmerProps(scene, 6);
      expect(res.swappedMaterials).toBe(3);
      expect((mNews.albedoTexture as Texture).invertY).toBe(false);
      expect((mMap.albedoTexture as Texture).invertY).toBe(false);
      expect((mShopNews.albedoTexture as Texture).invertY).toBe(false);
      expect(res.frontMeshes.length).toBeGreaterThan(8);
      expect(res.rearMeshes.length).toBeGreaterThan(8);
      expect(res.allMeshes.length).toBe(res.frontMeshes.length + res.rearMeshes.length);
      for (const m of res.allMeshes) {
        expect(m.isPickable).toBe(false);
      }

      res.dispose();
      for (const m of res.allMeshes) {
        expect(m.isDisposed()).toBe(true);
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});

describe("VillageKhmerProps", () => {
  it("replaces shop goods atlas preserving glTF invertY, populates house rooms & Sok desk, and disposes cleanly", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const mGoods = makeGltfPbrMat(scene, "M_vroad_goods_labels");
      const mNews = makeGltfPbrMat(scene, "M_vroad_shop_news");
      const mBottle = makeGltfPbrMat(scene, "M_rv_bottle_label");
      const sokDesk = new TransformNode("sok_investigation_desk", scene);

      const res = buildVillageKhmerProps(scene, sokDesk, 8);
      expect(res.swappedMaterials).toBe(3);
      expect((mGoods.albedoTexture as Texture).invertY).toBe(false);
      expect((mGoods.albedoTexture as Texture).name).toContain("M_vroad_goods_labels");
      expect((mNews.albedoTexture as Texture).invertY).toBe(false);
      expect((mBottle.albedoTexture as Texture).invertY).toBe(false);
      expect(res.propCount).toBeGreaterThanOrEqual(30);
      expect(res.meshes.length).toBeGreaterThan(10);
      for (const m of res.meshes) {
        expect(m.isPickable).toBe(false);
      }

      res.dispose();
      for (const m of res.meshes) {
        expect(m.isDisposed()).toBe(true);
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
