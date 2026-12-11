import { AssetContainer } from "@babylonjs/core/assetContainer";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import { refineShrines, SHRINE_SURFACES } from "@/episodes/ep1/village/ShrineOfferings";
import { VILLAGE_BRAND_IDS } from "@/episodes/ep1/village/VillageBrandLibrary";

/** The level's two shrines, as far as the offerings care: a platform, an old pot, a post. */
function village() {
  const scene = new Scene(new NullEngine());
  const container = new AssetContainer(scene);
  const put = (
    name: string,
    material: string,
    [x, y, z]: readonly number[],
    [width, height, depth]: readonly number[],
  ) => {
    let made = container.materials.find((m) => m.name === material);
    if (!made) {
      made = new PBRMaterial(material, scene);
      container.materials.push(made);
    }
    const mesh = CreateBox(name, { width, height, depth }, scene);
    mesh.position.set(x, y, z);
    mesh.material = made;
    container.meshes.push(mesh);
    return mesh;
  };
  put("neakta_shrine_neakta_brick", "M_neakta_brick", [3.9, 0.17, 34.9], [1.6, 0.34, 2.2]);
  const old = put(
    "neakta_shrine_phra_phum_offering_clay",
    "M_phra_phum_offering_clay",
    [3.4, 0.4, 34.4],
    [0.1, 0.1, 0.1],
  );
  const ward = put("ward_altar_neakta_props", "M_ward", [2.55, 0.2, 34.9], [0.2, 0.2, 0.2]);
  put("spirit_house_sp_post", "M_sp_post", [3.97, 0.6, 36.48], [0.1, 1.2, 0.1]);
  refineShrines(scene, container);
  return { container, old, ward };
}

describe("the two shrines by the road", () => {
  it("only wear map sets that are there", () => {
    const ids = new Set<string>(VILLAGE_BRAND_IDS);
    for (const { map, worn } of Object.values(SHRINE_SURFACES)) {
      expect(ids).toContain(`${map}_bc`);
      if (map.startsWith("sh_")) expect(ids).toContain(`${map}_n`);
      if (worn) expect(ids).toContain(`${map}_r`);
    }
  });

  it("puts new offerings where the old stood, and leaves the ward's own things be", () => {
    const { container, old, ward } = village();
    expect(old.isDisposed()).toBe(true);
    expect(container.meshes).toContain(ward);
    expect(container.meshes.every((m) => !m.isDisposed())).toBe(true);
    for (const name of ["shrine_clay", "shrine_ash", "shrine_candles", "shrine_wax", "neakta_rice"])
      expect(container.meshes.filter((m) => m.name === name)).toHaveLength(1);
  });

  it("gives every incense pot a bed of ash", () => {
    const { container } = village();
    const points = container.meshes
      .find((m) => m.name === "shrine_ash")!
      .getVerticesData("position")!;
    for (const [x, z, low, high] of [
      [3.45, 34.9, 0.37, 0.4],
      [3.54, 34.37, 0.41, 0.45],
      [3.98, 34.9, 0.57, 0.59],
      [3.76, 36.48, 1.27, 1.29],
    ]) {
      const bed: number[] = [];
      for (let i = 0; i < points.length; i += 3)
        if (Math.hypot(points[i] - x, points[i + 2] - z) < 0.04) bed.push(points[i + 1]);
      expect(bed.length).toBeGreaterThan(50);
      expect(Math.min(...bed)).toBeGreaterThan(low);
      expect(Math.max(...bed)).toBeLessThan(high);
    }
  });

  it("is made of real numbers throughout", () => {
    const { container } = village();
    for (const mesh of container.meshes)
      for (const kind of ["position", "normal", "uv"])
        expect(
          Array.from(mesh.getVerticesData(kind) ?? []).every(Number.isFinite),
          `${mesh.name} ${kind}`,
        ).toBe(true);
  });
});
