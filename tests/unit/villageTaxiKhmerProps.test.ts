import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { AssetContainer } from "@babylonjs/core/assetContainer";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import {
  Ep1BrandLibrary,
  VILLAGE_BRAND_IDS,
  VILLAGE_SHOP_GOODS_ATLAS_URL,
  villageBrandTextureUrl,
} from "@/episodes/ep1/village/VillageBrandLibrary";
import { buildTaxiKhmerProps } from "@/episodes/ep1/travel/TaxiKhmerProps";
import { buildTaxiRoadside } from "@/episodes/ep1/travel/taxiRoadside";
import { buildVillageKhmerProps } from "@/episodes/ep1/village/VillageKhmerProps";
import { applyVillageRealisticUpgrades } from "@/episodes/ep1/village/VillageRealisticUpgrades";
import { applyPagodaRealisticUpgrades } from "@/episodes/ep2/PagodaRealisticUpgrades";
import { applyDrownedVillageRealisticUpgrades } from "@/episodes/ep3/DrownedVillageRealisticUpgrades";
import { RealisticPropLibrary } from "@/shared/RealisticKhmerProps";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const FORBIDDEN_THAI =
  /thai|mama|chang|singha|leo|redbull|krating|bento|siang|hongthai|poysian|snake_brand|lactasoy|tiparos|mae_?pranom|chaokoh|chiang_?mai|bangkok|beger|oishi/i;

function stripScriptComments(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === "/" && next === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end === -1 ? src.length : end + 2;
    } else if (
      ch === "/" &&
      next === "/" &&
      (i === 0 || (src[i - 1] !== ":" && src[i - 1] !== "\\"))
    ) {
      const end = src.indexOf("\n", i + 2);
      i = end === -1 ? src.length : end;
    } else if (ch === "<" && src.startsWith("<!--", i)) {
      const end = src.indexOf("-->", i + 4);
      i = end === -1 ? src.length : end + 3;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

function makeGltfPbrMat(scene: Scene, name: string, backlit = false): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  // glTF-imported textures carry invertY = false
  mat.albedoTexture = new Texture("data:image/png;base64,", scene, false, false);
  if (backlit) {
    mat.emissiveTexture = new Texture("data:image/png;base64,", scene, false, false);
  }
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

  it("strictly excludes Thailand products across all village/taxi brand assets and build scripts", () => {
    for (const id of VILLAGE_BRAND_IDS) {
      expect(FORBIDDEN_THAI.test(id), `Forbidden Thai brand id: ${id}`).toBe(false);
    }
    const dir = path.join(PUBLIC_DIR, "assets/ep1/village-brands");
    for (const file of fs.readdirSync(dir)) {
      expect(FORBIDDEN_THAI.test(file), `Forbidden Thai asset file: ${file}`).toBe(false);
    }
    const buildScripts = [
      "tools/build-village-taxi-brands.mjs",
      "tools/build-round6-textures.mjs",
      "tools/build-round7-textures.mjs",
      "tools/build-puzzle-props-textures.mjs",
      "tools/build-realistic-props-textures.mjs",
    ];
    for (const script of buildScripts) {
      const cleaned = stripScriptComments(
        fs.readFileSync(path.resolve(process.cwd(), script), "utf8"),
      );
      expect(cleaned, `Thailand leak in ${script}`).not.toMatch(
        /chiang_?mai|bangkok|beger|oishi|[\u0E00-\u0E7F]/i,
      );
    }
  });

  it("assigns calibrated physical PBR substrates, bump maps, and clean disposal in Ep1BrandLibrary & RealisticPropLibrary", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const lib = new Ep1BrandLibrary(scene, "sub_test", 8);
      const matte = lib.labelMaterial("panadol_box");
      expect(matte.roughness).toBeCloseTo(0.85, 2);
      expect(matte.metallic).toBe(0);
      expect(matte.clearCoat.isEnabled).toBe(false);
      expect((matte.bumpTexture as Texture).url).toContain("paper_fiber_n.webp");
      expect(matte.bumpTexture?.level).toBeCloseTo(0.4, 2);

      const semiGloss = lib.labelMaterial("angkor_beer_label");
      expect(semiGloss.roughness).toBeCloseTo(0.48, 2);
      expect(semiGloss.metallic).toBeCloseTo(0.04, 2);
      expect(semiGloss.clearCoat.isEnabled).toBe(true);
      expect(semiGloss.clearCoat.intensity).toBeCloseTo(0.22, 2);
      expect((semiGloss.bumpTexture as Texture).url).toContain("paper_fiber_n.webp");
      expect(semiGloss.bumpTexture?.level).toBeCloseTo(0.28, 2);

      const foil = lib.labelMaterial("indomie_pack");
      expect(foil.roughness).toBeCloseTo(0.38, 2);
      expect(foil.metallic).toBeCloseTo(0.16, 2);
      expect(foil.clearCoat.intensity).toBeCloseTo(0.42, 2);
      expect((foil.bumpTexture as Texture).url).toContain("noodle_pack_n.webp");
      expect(foil.bumpTexture?.level).toBeCloseTo(0.38, 2);

      const tin = lib.labelMaterial("eveready_battery");
      expect(tin.roughness).toBeCloseTo(0.4, 2);
      expect(tin.metallic).toBeCloseTo(0.32, 2);
      expect(tin.clearCoat.intensity).toBeCloseTo(0.28, 2);
      expect((tin.bumpTexture as Texture).url).toContain("vd_tin_n.webp");
      expect(tin.bumpTexture?.level).toBeCloseTo(0.35, 2);

      const waxed = lib.labelMaterial("yeos_chrysanthemum");
      expect(waxed.roughness).toBeCloseTo(0.56, 2);
      expect(waxed.metallic).toBe(0);
      expect(waxed.clearCoat.intensity).toBeCloseTo(0.18, 2);
      expect((waxed.bumpTexture as Texture).url).toContain("paper_fiber_n.webp");
      expect(waxed.bumpTexture?.level).toBeCloseTo(0.26, 2);

      const ceramic = lib.labelMaterial("rooster_mug");
      expect(ceramic.roughness).toBeCloseTo(0.26, 2);
      expect(ceramic.metallic).toBe(0);
      expect(ceramic.clearCoat.intensity).toBeCloseTo(0.55, 2);
      expect((ceramic.bumpTexture as Texture).url).toContain("al_porcelain_n.webp");
      expect(ceramic.bumpTexture?.level).toBeCloseTo(0.22, 2);

      const realLib = new RealisticPropLibrary(scene, "real_sub_test", 8);
      const bottleLbl = realLib.bottleLabelMat("angkor_beer_label");
      expect(bottleLbl.roughness).toBeCloseTo(0.48, 2);
      expect(bottleLbl.clearCoat.intensity).toBeCloseTo(0.22, 2);
      expect((bottleLbl.bumpTexture as Texture).url).toContain("paper_fiber_n.webp");
      expect(bottleLbl.bumpTexture?.level).toBeCloseTo(0.3, 2);

      const apothecaryLbl = realLib.bottleLabelMat("clinic_apothecary_a");
      expect(apothecaryLbl.roughness).toBeCloseTo(0.85, 2);
      expect(apothecaryLbl.clearCoat.isEnabled).toBe(false);
      expect((apothecaryLbl.bumpTexture as Texture).url).toContain("paper_fiber_n.webp");
      expect(apothecaryLbl.bumpTexture?.level).toBeCloseTo(0.4, 2);

      const bumpCountBefore = scene.textures.length;
      lib.dispose();
      realLib.dispose();
      expect(scene.textures.length).toBeLessThan(bumpCountBefore);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});

describe("TaxiKhmerProps", () => {
  it("swaps taxi newspaper/map and backlit radio/meter materials, cleans roadside posters, hides the rear offering tray, builds cabin props, and disposes cleanly", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const mNews = makeGltfPbrMat(scene, "M_cab_aged_newspaper");
      const mMap = makeGltfPbrMat(scene, "M_cab_aged_map");
      const mRadio = makeGltfPbrMat(scene, "M_cab_radio_dial", true);
      const mMeter = makeGltfPbrMat(scene, "M_cab_meter_face", true);
      const oldOfferingParts = [
        "taxi_rear_offering_tray",
        "taxi_rear_banana_leaf",
        "taxi_rear_lotus_bud",
        "taxi_rear_lotus_calyx",
        "taxi_rear_lotus_stem",
        "taxi_rear_incense_bundle",
        "taxi_rear_incense_wrap",
        "taxi_rear_blessing_skein",
      ].map((name) => CreateBox(name, { size: 0.1 }, scene));

      const res = buildTaxiKhmerProps(scene, 6);
      expect(res.swappedMaterials).toBe(4);
      expect((mNews.albedoTexture as Texture).invertY).toBe(false);
      expect((mMap.albedoTexture as Texture).invertY).toBe(false);
      expect((mRadio.albedoTexture as Texture).invertY).toBe(false);
      expect((mRadio.albedoTexture as Texture).url).toContain("taxi_radio_dial_khmer.webp");
      expect(mRadio.emissiveTexture).toBe(mRadio.albedoTexture);
      expect((mMeter.albedoTexture as Texture).invertY).toBe(false);
      expect((mMeter.albedoTexture as Texture).url).toContain("taxi_meter_face_khmer.webp");
      expect(mMeter.emissiveTexture).toBe(mMeter.albedoTexture);
      expect(res.frontMeshes.length).toBeGreaterThan(8);
      expect(res.rearMeshes.length).toBeGreaterThan(8);
      expect(res.allMeshes.length).toBe(res.frontMeshes.length + res.rearMeshes.length);
      for (const oldPart of oldOfferingParts) {
        expect(oldPart.isVisible, oldPart.name).toBe(false);
        expect(oldPart.isEnabled(), oldPart.name).toBe(false);
      }
      for (const m of res.allMeshes) {
        expect(m.isPickable).toBe(false);
        expect(m.name).not.toMatch(/lotus/i);
      }

      // Roadside poster swap removes Thailand salon leak while preserving glTF invertY
      const roadside = new AssetContainer(scene);
      const mPosters = makeGltfPbrMat(scene, "M_taxi_khmer_posters");
      const board = CreateBox("taxi_road_khmer_posters", { size: 1 }, scene);
      board.material = mPosters;
      roadside.materials.push(mPosters);
      roadside.meshes.push(board);
      roadside.removeAllFromScene();
      buildTaxiRoadside(roadside, scene);
      expect((mPosters.albedoTexture as Texture).invertY).toBe(false);
      expect((mPosters.albedoTexture as Texture).url).toContain("taxi_khmer_posters_clean.webp");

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
  it("replaces shop goods atlas, signs, noodle packs/cartons, oil tin & posters preserving glTF invertY, populates house rooms & Sok desk, and disposes cleanly", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const mGoods = makeGltfPbrMat(scene, "M_vroad_goods_labels");
      const mNews = makeGltfPbrMat(scene, "M_vroad_shop_news");
      const mPosters = makeGltfPbrMat(scene, "M_vroad_khmer_posters");
      const mBottle = makeGltfPbrMat(scene, "M_rv_bottle_label");
      const mOilTin = makeGltfPbrMat(scene, "M_r7_caltex_oil_tin");
      const signMats: readonly [PBRMaterial, string][] = [
        [makeGltfPbrMat(scene, "M_r7_sign_angkor_beer"), "sign_angkor_beer.webp"],
        [makeGltfPbrMat(scene, "M_r7_sign_coca_cola"), "sign_coca_cola.webp"],
        [makeGltfPbrMat(scene, "M_r7_sign_castrol_2t"), "sign_castrol_2t.webp"],
        [makeGltfPbrMat(scene, "M_r7_sign_shell_ngk"), "sign_shell_ngk.webp"],
        [makeGltfPbrMat(scene, "M_r7_sign_indomie_haohao"), "sign_indomie_haohao.webp"],
        [makeGltfPbrMat(scene, "M_r7_sign_colgate_panadol"), "sign_colgate_panadol.webp"],
        [makeGltfPbrMat(scene, "M_r7_sign_tiger_eagle"), "sign_tiger_eagle.webp"],
        [makeGltfPbrMat(scene, "M_r7_sign_milo_nescafe"), "sign_milo_nescafe.webp"],
      ];
      const mNoodleIndomie = makeGltfPbrMat(scene, "M_r7_noodle_indomie");
      const mNoodleHaohao = makeGltfPbrMat(scene, "M_r7_noodle_haohao");
      const mCartonIndomie = makeGltfPbrMat(scene, "M_r7_indomie_carton");
      const mCartonHaohao = makeGltfPbrMat(scene, "M_r7_haohao_carton");
      const sokDesk = new TransformNode("sok_investigation_desk", scene);

      const res = buildVillageKhmerProps(scene, sokDesk, 8);
      expect(res.swappedMaterials).toBe(17);
      expect((mGoods.albedoTexture as Texture).invertY).toBe(false);
      expect((mGoods.albedoTexture as Texture).name).toContain("M_vroad_goods_labels");
      expect((mNews.albedoTexture as Texture).invertY).toBe(false);
      expect((mPosters.albedoTexture as Texture).invertY).toBe(false);
      expect((mPosters.albedoTexture as Texture).url).toContain("taxi_khmer_posters_clean.webp");
      expect((mBottle.albedoTexture as Texture).invertY).toBe(false);
      expect((mOilTin.albedoTexture as Texture).invertY).toBe(false);
      expect((mOilTin.albedoTexture as Texture).url).toContain("r7_khmer_oil_tin_bc.webp");
      for (const [mat, expectedFile] of signMats) {
        expect((mat.albedoTexture as Texture).invertY, mat.name).toBe(false);
        expect((mat.albedoTexture as Texture).url, mat.name).toContain(expectedFile);
      }
      expect((mNoodleIndomie.albedoTexture as Texture).url).toContain(
        "noodle_pack_indomie_bc.webp",
      );
      expect((mNoodleHaohao.albedoTexture as Texture).url).toContain("noodle_pack_haohao_bc.webp");
      expect((mCartonIndomie.albedoTexture as Texture).url).toContain("indomie_carton_box.webp");
      expect((mCartonHaohao.albedoTexture as Texture).url).toContain("haohao_carton_box.webp");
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

describe("Game-wide realistic upgrades (Village, Pagoda, Drowned Village)", () => {
  it("upgrades Village jars, enamel pot, calendar, lotuses, blank bottles, and wash_room bookshelf cleanly", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const container = new AssetContainer(scene);
      const mMahs = makeGltfPbrMat(scene, "MAHS-IDN-COL-028-O-0002.002");
      const mEnamel = makeGltfPbrMat(scene, "pot_enamel_01.002");
      const mPapers = makeGltfPbrMat(scene, "M_house_papers");
      container.materials.push(mMahs, mEnamel, mPapers);

      const jar = CreateBox("bath_jar_0", { width: 0.68, height: 0.85, depth: 0.68 }, scene);
      jar.position.set(-7.5, 3.0, -33.5);
      jar.material = mMahs;
      const cal = CreateBox("hall_calendar", { width: 0.01, height: 0.48, depth: 0.3 }, scene);
      cal.material = mPapers;
      const bottles = CreateBox(
        "store_shelf_things_hp_bottle_glass",
        { width: 0.4, height: 0.28, depth: 0.14 },
        scene,
      );
      bottles.position.set(-2.65, 3.58, -30.35);
      const shelf = CreateBox("wash_room_shelf", { width: 0.58, height: 2.06, depth: 1.37 }, scene);
      shelf.position.set(2.63, 3.53, -19.55);
      const linen = CreateBox("wash_room_rv_folded_linen", { size: 0.2 }, scene);
      const altarStem = CreateBox(
        "hall_altar_review_offering_lotus_stem",
        { width: 1.08, height: 0.3, depth: 0.08 },
        scene,
      );
      altarStem.position.set(0, 4.26, -17.27);
      const kanhaStem = CreateBox(
        "kanha_offering_lotus_stem",
        { width: 0.08, height: 0.18, depth: 0.08 },
        scene,
      );
      kanhaStem.position.set(-2.0, 2.93, -23.75);
      container.meshes.push(jar, cal, bottles, shelf, linen, altarStem, kanhaStem);

      const res = applyVillageRealisticUpgrades(scene, container, 8);
      expect(res.jarsReplaced).toBe(1);
      expect(res.bottlesReplaced).toBe(7);
      expect(res.booksCreated).toBeGreaterThan(40);
      // The altar's own six are dead ones now (AltarYears.ts).
      expect(res.lotusesCreated).toBe(2);
      expect(jar.isEnabled()).toBe(false);
      expect(bottles.isEnabled()).toBe(false);
      expect(linen.isEnabled()).toBe(false);
      expect(kanhaStem.isEnabled()).toBe(false);
      expect((mEnamel.albedoTexture as Texture).name).toContain("pot_enamel_01");
      expect(cal.material?.name).toBe("M_hall_calendar_real_khmer");

      res.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it("upgrades Ep2 Pagoda and Ep3 Drowned Village jars, bottles, lotuses, calendars, and ledgers", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const ep2Container = new AssetContainer(scene);
      const mBot = makeGltfPbrMat(scene, "M_ep2_bottle");
      ep2Container.materials.push(mBot);
      const b0 = CreateBox("oil_bottle_0", { width: 0.06, height: 0.14, depth: 0.06 }, scene);
      b0.material = mBot;
      const lotus = CreateBox("tank_lotus_bud", { width: 0.06, height: 0.13, depth: 0.06 }, scene);
      const kutiJar = CreateBox(
        "kuti_water_jar",
        { width: 0.68, height: 0.74, depth: 0.68 },
        scene,
      );
      ep2Container.meshes.push(b0, lotus, kutiJar);

      const ep2Res = applyPagodaRealisticUpgrades(scene, ep2Container, 8);
      expect(ep2Res.bottlesReplaced).toBe(1);
      expect(ep2Res.jarsReplaced).toBe(1);
      expect(ep2Res.lotusesCreated).toBe(1);
      expect(b0.isEnabled()).toBe(false);
      ep2Res.dispose();

      const ep3Container = new AssetContainer(scene);
      const mMahs3 = makeGltfPbrMat(scene, "MAHS-IDN-COL-028-O-0002");
      const mEnamel3 = makeGltfPbrMat(scene, "pot_enamel_01");
      ep3Container.materials.push(mMahs3, mEnamel3);
      const wj = CreateBox("water_jar.002", { width: 0.6, height: 0.78, depth: 0.6 }, scene);
      wj.material = mMahs3;
      const cal3 = CreateBox("torn_calendar_key", { width: 0.34, height: 0.02, depth: 0.4 }, scene);
      const row = CreateBox("clinic_ledger_row", { width: 1.0, height: 0.28, depth: 0.2 }, scene);
      const cb = CreateBox("herbal_jars_bottle", { width: 0.07, height: 0.17, depth: 0.07 }, scene);
      ep3Container.meshes.push(wj, cal3, row, cb);

      const ep3Res = applyDrownedVillageRealisticUpgrades(scene, ep3Container, 8);
      expect(ep3Res.jarsReplaced).toBe(1);
      expect(ep3Res.bottlesReplaced).toBe(1);
      expect(ep3Res.booksCreated).toBeGreaterThan(10);
      expect(cal3.material?.name).toBe("M_ep3_real_cambodia_calendar");
      ep3Res.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
