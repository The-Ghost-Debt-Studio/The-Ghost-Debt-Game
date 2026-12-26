import { describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Scene } from "@babylonjs/core/scene";
import {
  enhanceTaxiMaterials,
  enhanceVillageMaterials,
} from "@/episodes/ep1/shared/NightLookCraft";

describe("NightLookCraft", () => {
  it("crafts Village metals, porcelain, wood, fabric and labels while keeping plaster matte and ghosts/plants untouched", () => {
    const scene = new Scene(new NullEngine());
    const brass = new PBRMaterial("M_r7_antique_brass", scene);
    brass.roughness = 0.6;
    const porcelain = new PBRMaterial("M_vroad_goods_porcelain", scene);
    const krama = new PBRMaterial("M_r7_krama_real", scene);
    const kantelMat = new PBRMaterial("M_fu_kantel_mat", scene);
    const teak = new PBRMaterial("M_teak_table", scene);
    const plaster = new PBRMaterial("M_house_limewash", scene);
    plaster.roughness = 0.5;
    plaster.specularIntensity = 0.8;
    const leaf = new PBRMaterial("M_flora_banana_leaf", scene);
    leaf.roughness = 0.7;
    const ghost = new PBRMaterial("M_white_ghost_cloth", scene);
    ghost.roughness = 0.96;

    const count = enhanceVillageMaterials(scene, 8);
    expect(count).toBeGreaterThanOrEqual(4);
    expect(brass.metallic).toBeGreaterThanOrEqual(0.75);
    expect(brass.roughness).toBeLessThanOrEqual(0.4);
    expect(porcelain.clearCoat.isEnabled).toBe(true);
    // Never inherit Babylon's disabled-state default intensity of 1.0!
    expect(porcelain.clearCoat.intensity).toBeLessThan(0.6);
    expect(teak.clearCoat.isEnabled).toBe(true);
    expect(teak.clearCoat.intensity).toBeLessThan(0.3);
    expect(krama.sheen.isEnabled).toBe(true);
    expect(krama.sheen.intensity).toBeLessThan(0.25);
    expect(krama.sheen.linkSheenWithAlbedo).toBe(true);
    // Woven straw/reed mats must NOT get chalky white velvet sheen!
    expect(kantelMat.sheen.isEnabled).toBe(false);
    expect(plaster.roughness).toBeGreaterThanOrEqual(0.88);
    expect(plaster.specularIntensity).toBeLessThanOrEqual(0.26);
    expect(leaf.clearCoat.isEnabled).toBe(false);
    expect(ghost.clearCoat.isEnabled).toBe(false);

    scene.getEngine().dispose();
  });

  it("crafts Taxi cabin walnut, nickel, leather and cloth without touching rain glass or spirits", () => {
    const scene = new Scene(new NullEngine());
    const nickel = new PBRMaterial("M_taxi_aged_nickel", scene);
    nickel.roughness = 0.55;
    const walnut = new PBRMaterial("M_taxi_dashboard_walnut", scene);
    const seat = new PBRMaterial("M_internal", scene);
    const shirt = new PBRMaterial("M_taxi_driver_shirt", scene);
    const heroSkin = new PBRMaterial("M_taxi_driver_skin", scene);
    heroSkin.environmentIntensity = 0.34;
    const heroLeather = new PBRMaterial("M_taxi_driver_leather", scene);
    heroLeather.environmentIntensity = 0.42;
    const winGlass = new PBRMaterial("M_taxi_window_glass", scene);

    const count = enhanceTaxiMaterials(scene, 8);
    expect(count).toBe(4);
    expect(nickel.metallic).toBeGreaterThanOrEqual(0.8);
    expect(walnut.clearCoat.isEnabled).toBe(true);
    expect(seat.clearCoat.isEnabled).toBe(true);
    expect(shirt.sheen.isEnabled).toBe(true);
    expect(heroSkin.environmentIntensity).toBeCloseTo(0.34, 3);
    expect(heroLeather.clearCoat.isEnabled).toBe(false);
    expect(heroLeather.environmentIntensity).toBeCloseTo(0.42, 3);
    expect(winGlass.clearCoat.isEnabled).toBe(false);

    scene.getEngine().dispose();
  });
});
