import { existsSync } from "node:fs";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { AssetContainer } from "@babylonjs/core/assetContainer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { describe, expect, it } from "vitest";
import { buildFuneralCanopy } from "@/episodes/ep1/village/FuneralCanopy";
import { VILLAGE_BRAND_IDS } from "@/episodes/ep1/village/VillageBrandLibrary";

const scene = () => new Scene(new NullEngine());

describe("the funeral canopy", () => {
  it("takes the place of the level's sheet, valance and flags, and leaves the posts", () => {
    const at = scene();
    const container = new AssetContainer(at);
    const names = ["fu_canopy_sheet", "fu_canopy_valance_0", "fu_flag_16.7_0", "fu_canopy_post_0"];
    const old = names.map((name) => new Mesh(name, at));
    container.meshes.push(...old);
    buildFuneralCanopy(at, container);
    expect(old.map((mesh) => mesh.isEnabled())).toEqual([false, false, false, true]);

    const made = container.meshes.filter((mesh) => !names.includes(mesh.name));
    expect(made.length).toBeGreaterThan(40);
    for (const mesh of made) {
      const positions = mesh.getVerticesData("position") ?? [];
      expect(positions.length, mesh.name).toBeGreaterThan(0);
      expect(positions.every(Number.isFinite), mesh.name).toBe(true);
      expect(mesh.getVerticesData("uv")?.length, mesh.name).toBe((positions.length / 3) * 2);
      const { minimumWorld, maximumWorld } = mesh.getBoundingInfo().boundingBox;
      // Nothing over the coffin hangs in front of the eyes of whoever leans over it.
      if (!mesh.name.includes("_tie_")) expect(minimumWorld.y, mesh.name).toBeGreaterThan(1.6);
      expect(maximumWorld.y, mesh.name).toBeLessThan(2.25);
    }
    at.getEngine().dispose();
  });

  it("does nothing in a level with no canopy", () => {
    const at = scene();
    const container = new AssetContainer(at);
    buildFuneralCanopy(at, container);
    expect(container.meshes).toHaveLength(0);
    at.getEngine().dispose();
  });

  it("has every funeral texture on disk", () => {
    const ids = VILLAGE_BRAND_IDS.filter((id) => id.startsWith("fu_"));
    expect(ids).toHaveLength(23);
    for (const id of ids)
      expect(existsSync(`public/assets/ep1/village-brands/${id}.webp`), id).toBe(true);
  });
});
