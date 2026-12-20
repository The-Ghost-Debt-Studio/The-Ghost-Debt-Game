import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { AssetContainer } from "@babylonjs/core/assetContainer";
import { Scene } from "@babylonjs/core/scene";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Flags } from "@/core/Flags";
import type { Area } from "@/core/areaLoader";
import { Inventory } from "@/systems/inventory/Inventory";
import { FuneralFirePot } from "@/episodes/ep1/act1/FuneralFirePot";
import { resolveVillageHint } from "@/episodes/ep1/act1/VillageHintGuide";
import { DeskModels } from "@/episodes/ep1/act2/DeskModels";
import { applyVillageRealisticUpgrades } from "@/episodes/ep1/village/VillageRealisticUpgrades";
import { assetByteSize } from "./lfsAsset";

describe("Episode 1 village visual fixes & hint guide", () => {
  it("rebuilds the funeral offering table symmetrically on all 4 sides with valid normals, hides legacy fire pot, and spaces noodle bowls & veranda jars cleanly", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const container = new AssetContainer(scene);

    // Mock funeral offering table at real Babylon world bounds (-1.5, 0.548, -15.0)
    const tableTop = CreateBox("fu_table_top", { width: 1.2, height: 0.03, depth: 0.7 }, scene);
    tableTop.position.set(-1.5, 0.548, -15.0);
    const tableCloth = CreateBox(
      "fu_table_cloth",
      { width: 1.24, height: 0.52, depth: 0.74 },
      scene,
    );
    tableCloth.position.set(-1.5, 0.3, -15.0);
    const tableLeg = CreateBox(
      "fu_table_leg_0.55_0.3",
      { width: 0.04, height: 0.54, depth: 0.04 },
      scene,
    );
    tableLeg.position.set(-2.05, 0.27, -14.7);

    // Mock funeral fire pot & cartoon flame meshes at real Babylon world bounds
    const firePot = CreateBox(
      "fu_fire_pot_fu_terracotta",
      { width: 0.48, height: 0.39, depth: 0.48 },
      scene,
    );
    firePot.position.set(-4.4, 0.175, -14.9);
    const fireFlames = CreateBox("fu_fire_flames", { width: 0.2, height: 0.2, depth: 0.2 }, scene);
    fireFlames.position.set(-4.405, 0.415, -14.891);

    // Mock noodle cart stoneware bowl mesh
    const oldBowls = CreateBox(
      "r6_noodle_cart_M_r7_stoneware_bowl",
      { width: 0.88, height: 0.16, depth: 0.37 },
      scene,
    );
    oldBowls.position.set(-0.107, 1.659, 57.758);

    // Mock Shop 0 left veranda jars, crate, and basket at real Babylon world bounds
    const rainJar = CreateBox(
      "r6_shop_0_rain_jar",
      { width: 0.688, height: 0.68, depth: 0.688 },
      scene,
    );
    rainJar.position.set(2.065, 1.062, 57.774);
    const jarHandles = CreateBox(
      "vroad_shop_0_jar_handles",
      { width: 0.44, height: 0.4, depth: 0.358 },
      scene,
    );
    jarHandles.position.set(2.101, 0.925, 58.36);
    const wickerBasket = CreateBox(
      "vroad_shop_0_ph_wicker_basket_01",
      { width: 0.442, height: 0.136, depth: 0.338 },
      scene,
    );
    wickerBasket.position.set(1.695, 0.787, 57.98);
    const woodCrate = CreateBox(
      "vroad_shop_0_ph_wooden_crate_01",
      { width: 0.674, height: 0.286, depth: 0.334 },
      scene,
    );
    woodCrate.position.set(1.24, 0.862, 57.817);

    container.meshes.push(
      tableTop,
      tableCloth,
      tableLeg,
      firePot,
      fireFlames,
      oldBowls,
      rainJar,
      jarHandles,
      wickerBasket,
      woodCrate,
    );

    const result = applyVillageRealisticUpgrades(scene, container);

    // 1. Legacy meshes hidden
    expect(tableTop.isEnabled()).toBe(false);
    expect(tableCloth.isEnabled()).toBe(false);
    expect(tableLeg.isEnabled()).toBe(false);
    expect(firePot.isEnabled()).toBe(false);
    expect(fireFlames.isEnabled()).toBe(false);
    expect(oldBowls.isEnabled()).toBe(false);

    // 2. Rebuilt tablecloth spans all 4 sides cleanly around (-1.5, -15.0)
    const newCloth = container.meshes.find(
      (m): m is Mesh => m instanceof Mesh && m.name === "vreal_fu_table_cloth",
    );
    expect(newCloth).toBeDefined();
    newCloth!.computeWorldMatrix(true);
    const cb = newCloth!.getBoundingInfo().boundingBox;
    expect(cb.minimumWorld.x).toBeLessThan(-2.11);
    expect(cb.maximumWorld.x).toBeGreaterThan(-0.89);
    expect(cb.minimumWorld.z).toBeLessThan(-15.36);
    expect(cb.maximumWorld.z).toBeGreaterThan(-14.64);
    expect(Math.abs(cb.centerWorld.x - -1.5)).toBeLessThan(0.02);
    expect(Math.abs(cb.centerWorld.z - -15.0)).toBeLessThan(0.02);
    const norms = newCloth!.getVerticesData(VertexBuffer.NormalKind);
    expect(norms).not.toBeNull();
    // Center tabletop vertex 0 normal must point straight UP (+Y)
    expect(norms![1]).toBeGreaterThan(0.95);
    // Every mid-skirt vertex near the middle of the front (+Z) edge must point outward (+Z)
    const spots = newCloth!.getVerticesData(VertexBuffer.PositionKind)!;
    const local = newCloth!.getWorldMatrix().clone().invert();
    const middle = Vector3.TransformCoordinates(new Vector3(-1.5, cb.centerWorld.y, 0), local);
    const front = Math.max(...spots.filter((_, n) => n % 3 === 2));
    const outward: number[] = [];
    for (let i = 0; i < spots.length; i += 3)
      if (
        Math.abs(spots[i] - middle.x) < 0.4 &&
        Math.abs(spots[i + 1] - middle.y) < 0.1 &&
        front - spots[i + 2] < 0.04
      )
        outward.push(norms![i + 2]);
    expect(outward.length).toBeGreaterThan(5);
    expect(Math.min(...outward)).toBeGreaterThan(0.8);
    // Silk runner center tabletop vertex must point straight UP (+Y)
    const runner = container.meshes.find(
      (m): m is Mesh => m instanceof Mesh && m.name === "vreal_fu_table_silk_runner",
    );
    expect(runner).toBeDefined();
    const runNorms = runner!.getVerticesData(VertexBuffer.NormalKind);
    expect(runNorms).not.toBeNull();
    expect(runNorms![(5 * 7 + 3) * 3 + 1]).toBeGreaterThan(0.95);

    // 3. Fire pot base captured accurately
    expect(result.firePotBase).not.toBeNull();
    expect(result.firePotBase!.x).toBeCloseTo(-4.4, 2);
    expect(result.firePotBase!.z).toBeCloseTo(-14.9, 2);

    // 4. Noodle bowls sit cleanly clear of the soup pot at (+0.398, 57.878), rPot=0.214, rBowl=0.062
    const bowls = container.meshes.filter(
      (m): m is Mesh => m instanceof Mesh && m.name.startsWith("vreal_noodle_bowl_"),
    );
    expect(bowls.length).toBe(9);
    for (const b of bowls) {
      const distToPot = Math.hypot(b.position.x - 0.398, b.position.z - 57.878);
      expect(distToPot).toBeGreaterThan(0.214 + 0.062 + 0.04);
    }

    // 5. Shop 0 veranda jars & baskets separated cleanly (no clipping)
    rainJar.computeWorldMatrix(true);
    jarHandles.computeWorldMatrix(true);
    wickerBasket.computeWorldMatrix(true);
    woodCrate.computeWorldMatrix(true);
    const rjC = rainJar.getBoundingInfo().boundingBox.centerWorld;
    const jhC = jarHandles.getBoundingInfo().boundingBox.centerWorld;
    const jarDist = Math.hypot(rjC.x - jhC.x, rjC.z - jhC.z);
    expect(jarDist).toBeGreaterThan(0.344 + 0.22 + 0.2);

    const wbB = wickerBasket.getBoundingInfo().boundingBox;
    const wcB = woodCrate.getBoundingInfo().boundingBox;
    expect(wbB.minimumWorld.z).toBeGreaterThan(wcB.maximumWorld.z + 0.04);

    // 6. Animated realistic FuneralFirePot constructs, updates, and disposes cleanly
    const realisticPot = new FuneralFirePot(
      scene,
      null as unknown as DynamicTexture,
      result.firePotBase,
      false,
    );
    realisticPot.update(0.1, 1, 1, null, new Vector3(-4, 1.6, -14));
    realisticPot.update(0.1, 1, 0, null, new Vector3(-4, 1.6, -14));
    realisticPot.dispose();

    result.dispose();
    scene.dispose();
    engine.dispose();
  });

  it("resolves clear stage-aware guidance and names exact missing betel items", () => {
    const flags = new Flags();
    const inv = new Inventory();
    inv.add("matches", 6);
    flags.set("ep1.village.puzzlesActive", true);

    // Arrival: lamp not lit yet
    expect(
      resolveVillageHint(flags, inv, { lampBurning: false, lampOil: 1, incenseWarning: 0 }).key,
    ).toBe("guide.ep1.lightLamp");

    // Arrival: lamp lit, gate locked -> guide toward noodle shop clue first
    expect(
      resolveVillageHint(flags, inv, { lampBurning: true, lampOil: 1, incenseWarning: 0 }).key,
    ).toBe("guide.ep1.clueNoodle");

    // Betel stage with 2 items collected -> dynamically names missing items
    flags.set("ep1.puzzle.gate.open", true);
    flags.set("ep1.arrival.road", true);
    flags.set("ep1.arrival.noteRead", true);
    flags.set("ep1.arrival.callComplete", true);
    flags.set("ep1.betel.asked", true);
    flags.set("ep1.betel.drawingSeen", true);
    inv.add("betel_tray");
    inv.add("betel");
    const betelHint = resolveVillageHint(flags, inv, {
      lampBurning: true,
      lampOil: 1,
      incenseWarning: 0,
    });
    expect(betelHint.key).toBe("guide.ep1.betelMissing");
    expect(String(betelHint.params?.items)).toContain("areca nut");
    expect(String(betelHint.params?.items)).toContain("lime pot");
    expect(String(betelHint.params?.items)).not.toContain("betel leaves");
  });

  it("ships Uncle Sok vintage open/closed/altar portraits and crossfades his eyes open smoothly on wake", () => {
    for (const rel of [
      "public/assets/ep1/T_ep1_photo_sok_BC.webp",
      "public/assets/ep1/T_ep1_photo_sok_closed_BC.webp",
      "public/assets/ep1/village-brands/al_photo_bc.webp",
    ]) {
      const full = resolve(process.cwd(), rel);
      expect(existsSync(full), `Missing ${rel}`).toBe(true);
      expect(assetByteSize(full), `Too small ${rel}`).toBeGreaterThan(20_000);
    }

    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const makeNode = (name: string, pos: Vector3) => {
        const node = new TransformNode(name, scene);
        node.position.copyFrom(pos);
        return { name, position: pos, node };
      };
      const area = {
        container: { meshes: [] },
        level: {
          interactables: [
            makeNode("interact_desk", new Vector3(1.2, 2.5, -24.0)),
            makeNode("interact_portrait", new Vector3(-1.5, 1.4, -16.05)),
          ],
        },
      } as unknown as Area;
      const models = new DeskModels(scene, area);
      const awakeMesh = scene.getMeshByName("sok_portrait_photograph_awake");
      expect(awakeMesh).not.toBeNull();
      expect(awakeMesh?.isVisible).toBe(false);

      for (let i = 0; i < 40; i++) models.update(0.1, false, false, true);
      expect(awakeMesh?.isVisible).toBe(true);
      expect((awakeMesh?.material as PBRMaterial).alpha).toBeGreaterThan(0.95);

      models.restore(false, false, false, false);
      expect(awakeMesh?.isVisible).toBe(false);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
