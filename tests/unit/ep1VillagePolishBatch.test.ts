import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AssetContainer } from "@babylonjs/core/assetContainer";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import en from "@/data/strings/en.json";
import km from "@/data/strings/km.json";
import { isUpstairsForPhone } from "@/episodes/ep1/act1/ActOneBeats";
import { ESCAPE_INSPECT_SECONDS, inEscapeSanctuary } from "@/episodes/ep1/act3/EscapeBrain";
import { layoutShopForestBackdrop, SHOP_FOOTPRINTS } from "@/episodes/ep1/data/shopForestBackdrop";
import { VILLAGE_DIALOGUE } from "@/episodes/ep1/data/villageDialogue";
import { safeHorizontalForward } from "@/episodes/ep1/entities/seize";
import { captureVillageColliderBoxes } from "@/episodes/ep1/village/VillageColliders";
import { WellShaftDread } from "@/episodes/ep1/village/WellAbyss";
import {
  computeFoliageClearanceShift,
  findUncoveredFenceSpans,
  HOUSE_YARD_FENCE_RUNS,
} from "@/episodes/ep1/village/YardFenceCleanup";
import { applySkyShelter } from "@/render/skyShelter";
import { HOUSE_SHELTER } from "@/episodes/ep1/data/shelter";
import { assetByteSize } from "./lfsAsset";

describe("Episode 1 Village polish batch", () => {
  it("detects bare fence bays and pushes clipping foliage cleanly away from house yard fences", () => {
    // 1. Bare 2 m left bay next to boarded right bay
    const covered: number[] = [];
    for (let x = 4.0; x <= 12.4; x += 0.14) covered.push(x);
    const spans = findUncoveredFenceSpans(1.9, 12.5, covered);
    expect(spans).toHaveLength(1);
    expect(spans[0].start).toBeLessThan(2.05);
    expect(spans[0].end).toBeGreaterThan(3.85);

    // 2. Banana leaf poking through west yard fence (x = 12.5) gets shifted outward (+X)
    const shift = computeFoliageClearanceShift(
      { minX: 11.4, maxX: 16.2, minZ: -15.0, maxZ: -11.0, centerX: 13.8, centerZ: -13.0 },
      HOUSE_YARD_FENCE_RUNS,
      0.38,
    );
    expect(shift.dx).toBeGreaterThan(1.4);
    expect(11.4 + shift.dx).toBeGreaterThanOrEqual(12.5 + 0.48);

    // 3. Corner banana touching BOTH south (z = -3) and west (x = 12.5) yard fences resolves cleanly
    const cornerBox = {
      minX: 11.6,
      maxX: 16.5,
      minZ: -5.2,
      maxZ: -1.8,
      centerX: 14.0,
      centerZ: -3.5,
    };
    const corner = computeFoliageClearanceShift(cornerBox, HOUSE_YARD_FENCE_RUNS, 0.38);
    expect(Math.hypot(corner.dx, corner.dz)).toBeGreaterThan(0.5);
    const shifted = {
      minX: cornerBox.minX + corner.dx,
      maxX: cornerBox.maxX + corner.dx,
      minZ: cornerBox.minZ + corner.dz,
      maxZ: cornerBox.maxZ + corner.dz,
      centerX: cornerBox.centerX + corner.dx,
      centerZ: cornerBox.centerZ + corner.dz,
    };
    const stillClipping = computeFoliageClearanceShift(shifted, HOUSE_YARD_FENCE_RUNS, 0.35);
    expect(stillClipping.dx).toBe(0);
    expect(stillClipping.dz).toBe(0);
  });

  it("grows a thick endless forest behind ALL south & north shops without intruding into any shop", () => {
    const layout = layoutShopForestBackdrop({ density: 1 });
    const southCanopy = layout.plants.filter((p) => p.layer === "canopy" && p.z >= 62);
    const northFlank = layout.plants.filter((p) => p.z >= 35.5 && p.z <= 46.5);
    expect(southCanopy.length).toBeGreaterThan(90);
    expect(northFlank.length).toBeGreaterThan(60);
    expect(layout.cards.length).toBeGreaterThan(180);

    // Verify ZERO plants intrude inside any roadside shop footprint
    for (const plant of layout.plants) {
      for (const shop of SHOP_FOOTPRINTS) {
        const inside =
          plant.x > shop.minX && plant.x < shop.maxX && plant.z > shop.minZ && plant.z < shop.maxZ;
        expect(inside).toBe(false);
      }
    }
  });

  it("builds solid colliders for Uncle Sok's unnamed chinese_cabinet body and study shelves", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const container = new AssetContainer(scene);

    const cabParent = new TransformNode("chinese_cabinet", scene);
    cabParent.position.set(6.6, 2.5, -23.74);
    const cabBody = CreateBox("", { width: 1.26, height: 2.8, depth: 0.5 }, scene);
    cabBody.parent = cabParent;
    cabBody.position.set(0, 1.4, 0);

    const shelfParent = new TransformNode("study_shelves", scene);
    shelfParent.position.set(5.3, 2.5, -23.46);
    const shelfMesh = CreateBox(
      "painted_wooden_shelves_01",
      { width: 1.1, height: 1.9, depth: 0.42 },
      scene,
    );
    shelfMesh.parent = shelfParent;
    shelfMesh.position.set(0, 0.95, 0);

    const drawerMesh = CreateBox(
      "vintage_wooden_drawer_01_body",
      { width: 1.6, height: 1.1, depth: 0.85 },
      scene,
    );
    drawerMesh.position.set(2.5, 3.05, -27.9);

    container.meshes.push(cabBody, shelfMesh, drawerMesh);
    const boxes = captureVillageColliderBoxes(container);

    expect(boxes.some((b) => b.name === "village_solid_study_chinese_cabinet")).toBe(true);
    expect(boxes.some((b) => b.name === "village_solid_study_shelves")).toBe(true);
    expect(boxes.some((b) => b.name === "village_solid_vintage_wooden_drawer_01_body")).toBe(true);

    scene.dispose();
    engine.dispose();
  });

  it("enables collectable E contours on weaving shuttle & well stone, shows offering first, and removes attic white ghost", () => {
    const src = readFileSync("src/episodes/ep1/village/ChanthouPuzzle.ts", "utf8");
    expect(src).toContain(
      'this.game.interaction.add("interact_loom_shuttle", shuttleMeshes, shuttleMeshes, 0.92)',
    );
    expect(src).toContain(
      'this.game.interaction.add("interact_well_memorial", [slab], [slab], 0.95)',
    );
    expect(src).not.toContain("this.markGlowOnly([slab])");
    expect(src).not.toContain("this.markGlowOnly(shuttleMeshes)");
    expect(src).toContain('g.hints.show("note.wellOfferingLaid"');
    expect(src).not.toContain("beginAtticRafterHaunt");
    expect(src).not.toContain("atticHauntActive");
    expect(en["note.wellOfferingLaid"].length).toBeGreaterThan(10);
    expect(km["note.wellOfferingLaid"].length).toBeGreaterThan(10);
  });

  it("seats hall telephone flush on the wall and rings ONLY when Sora arrives upstairs", () => {
    const phoneSrc = readFileSync("src/episodes/ep1/act1/WallTelephone.ts", "utf8");
    expect(phoneSrc).toContain("position: [2.768, 3.7, -17.2]");

    expect(isUpstairsForPhone({ x: 0, y: 0, z: 45 })).toBe(false); // outside gate
    expect(isUpstairsForPhone({ x: 0, y: 0, z: -15 })).toBe(false); // downstairs coffin
    expect(isUpstairsForPhone({ x: 24, y: 2.5, z: -19 })).toBe(false); // separate kitchen house
    expect(isUpstairsForPhone({ x: 0, y: 2.5, z: -11.2 })).toBe(true); // upstairs veranda
    expect(isUpstairsForPhone({ x: 1.5, y: 2.5, z: -16.5 })).toBe(true); // upstairs hall
  });

  it("prevents invisible ghosts: excludes ghost materials from SkyShelter, prioritizes ghost key lights, and guards seize()", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const wallMat = new PBRMaterial("M_house_wall", scene);
    const ghostMat = new PBRMaterial("walker_white_ghost_dress_village", scene);
    const sheltered = applySkyShelter([wallMat, ghostMat], HOUSE_SHELTER);
    expect(sheltered).toBe(1);
    expect(wallMat.pluginManager?.getPlugin("SkyShelter")).toBeTruthy();
    expect(ghostMat.pluginManager?.getPlugin("SkyShelter")).toBeFalsy();
    scene.dispose();
    engine.dispose();

    // Vertical look vector never produces NaN or zero offset during seize
    const down = safeHorizontalForward(new Vector3(0, -1, 0), 0);
    expect(Number.isFinite(down.x)).toBe(true);
    expect(Math.hypot(down.x, down.z)).toBeCloseTo(1, 4);

    // Every ghost controller prioritizes its key light above practicals/local lights
    for (const path of [
      "src/episodes/ep1/act2/WalkerModels.ts",
      "src/episodes/ep1/act3/HuntModels.ts",
      "src/episodes/ep1/act3/ActThreeEscape.ts",
      "src/episodes/ep1/village/ChanthouPuzzle.ts",
    ]) {
      const code = readFileSync(path, "utf8");
      expect(code).toContain(".renderPriority = 10");
    }
  });

  it("wires coffin burner & funeral fire pot cleanly and uses KeyR (never left-click) to refill the lamp", () => {
    expect(inEscapeSanctuary({ x: 0, y: 0, z: -14.8 })).toBe(true);
    expect(inEscapeSanctuary({ x: -3.2, y: 0, z: -11.2 })).toBe(true);

    const vigilSrc = readFileSync("src/episodes/ep1/act1/Vigil.ts", "utf8");
    expect(vigilSrc).toContain('e.code === "KeyR"');
    expect(vigilSrc).not.toContain("e.button === 0");
    expect(en["hint.refill"]).toContain("R");
    expect(km["hint.refill"]).toContain("R");
  });

  it("shortens wardrobe hide waits, restores the old angry voice, and makes well reflection geometrically visible", () => {
    expect(ESCAPE_INSPECT_SECONDS).toBeLessThanOrEqual(2.8);

    const line = VILLAGE_DIALOGUE["E1-G08-WHY-KILL"];
    expect(line.clip).toBeCloseTo(3.64, 2);
    expect(line.text).toBe("Why did your family kill me — why…");
    expect(line.km).toBe("ហេតុអីគ្រួសារឯងសម្លាប់យើង — ហេតុអី…");
    expect(
      assetByteSize("public/assets/ep1/audio/vo_village_km_E1-G08-WHY-KILL.ogg"),
    ).toBeGreaterThan(20_000);
    expect(
      assetByteSize("public/assets/ep1/audio/vo_village_km_E1-G08-WHY-KILL.m4a"),
    ).toBeGreaterThan(20_000);

    const wellSrc = readFileSync("src/episodes/ep1/village/WellAbyss.ts", "utf8");
    expect(wellSrc).toContain("let waterDepth = 0.78;");
    expect(wellSrc).toContain("float waterDepth = 0.78;");

    // Realistic standing angle looking down over the well rim activates peering immediately
    const well = new WellShaftDread();
    const cue = well.update(0.05, {
      active: true,
      distance: 2.1,
      lookingDown: 0.35,
      facingWell: 0.55,
      lampOpen: true,
    });
    expect(cue).toBe("hush");
    expect(well.peering).toBe(true);
  });
});
