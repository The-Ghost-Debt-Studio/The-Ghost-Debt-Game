import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import type { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import {
  GRAM_LEVER_X,
  GRAM_WHEEL_PITCH,
  buildGramophoneLock,
  createGramophoneLockMaterials,
  gramWheelX,
  showGramophoneCode,
} from "@/episodes/ep1/act2/GramophoneLock";
import {
  GRAMOPHONE_PASSWORD,
  SOK_WALL_CLUES,
  checkGramophonePassword,
} from "@/episodes/ep1/data/investigation";
import { LockWheel, WHEEL_STEP } from "@/episodes/ep1/village/lockWheel";
import { VILLAGE_BRAND_IDS } from "@/shared/brandTextures";

const BRAND_DIR = join(process.cwd(), "public/assets/ep1/village-brands");

describe("Gramophone 3D cipher lock & baked wood-wall clue PBR assets", () => {
  it("registers and ships baked _bc/_n/_orm WebP maps for all 4 wood-wall clues and the brass cipher plate", () => {
    const brandSet = new Set<string>(VILLAGE_BRAND_IDS);
    const expectedIds = [
      "gramophone_cipher_plate_bc",
      "gramophone_cipher_plate_n",
      "gramophone_cipher_plate_orm",
      ...SOK_WALL_CLUES.flatMap((c) => [
        `sok_wall_clue_${c.index}_bc`,
        `sok_wall_clue_${c.index}_n`,
        `sok_wall_clue_${c.index}_orm`,
      ]),
    ];

    for (const id of expectedIds) {
      expect(brandSet.has(id), `${id} missing from VILLAGE_BRAND_IDS`).toBe(true);
      const file = join(BRAND_DIR, `${id}.webp`);
      expect(existsSync(file), `${file} missing on disk`).toBe(true);
      expect(statSync(file).size, `${file} should be non-empty`).toBeGreaterThan(2048);
    }
  });

  it("spaces the four brass wheels symmetrically and leaves room for the right-hand lever", () => {
    const xs = [0, 1, 2, 3].map(gramWheelX);
    expect(xs[0]).toBeCloseTo(-xs[3], 6);
    expect(xs[1]).toBeCloseTo(-xs[2], 6);
    expect(xs[1] - xs[0]).toBeCloseTo(GRAM_WHEEL_PITCH, 6);
    expect(GRAM_LEVER_X).toBeGreaterThan(xs[3] + 0.6);
  });

  it("builds both world and close-up 3D gramophone locks cleanly in NullEngine", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      // NullEngine has no WebGL HALF_FLOAT_OES extension; pass null reflection for geometry tests.
      const refl = null as unknown as RawCubeTexture;

      const worldMats = createGramophoneLockMaterials(scene, "world", refl);
      expect(worldMats.wheels).toHaveLength(1);
      const worldLock = buildGramophoneLock(scene, null, worldMats, "world");
      expect(worldLock.wheels).toHaveLength(4);
      expect(worldLock.leverMeshes.length).toBeGreaterThanOrEqual(4);
      expect(worldLock.platter).toBeNull();
      expect(worldLock.tonearm).toBeNull();

      showGramophoneCode(worldLock, [4, 7, 1, 5]);
      expect(worldLock.wheels[0].rotation.x).toBeCloseTo(4 * WHEEL_STEP, 5);
      expect(worldLock.wheels[1].rotation.x).toBeCloseTo(7 * WHEEL_STEP, 5);
      expect(worldLock.wheels[2].rotation.x).toBeCloseTo(1 * WHEEL_STEP, 5);
      expect(worldLock.wheels[3].rotation.x).toBeCloseTo(5 * WHEEL_STEP, 5);

      const closeMats = createGramophoneLockMaterials(scene, "close", refl);
      expect(closeMats.wheels).toHaveLength(4);
      const closeLock = buildGramophoneLock(scene, null, closeMats, "close");
      expect(closeLock.wheels).toHaveLength(4);
      expect(closeLock.platter).not.toBeNull();
      expect(closeLock.tonearm).not.toBeNull();
      for (let i = 0; i < 4; i++) {
        expect(closeLock.wheels[i].position.x).toBeCloseTo(gramWheelX(i), 5);
      }
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it("unlocks when four LockWheels are dialed to Uncle Sok’s wall-carved digits (4-7-1-5)", () => {
    const wheels = [0, 0, 0, 0].map((d) => new LockWheel(d));
    const target = [...GRAMOPHONE_PASSWORD].map(Number);
    wheels.forEach((w, i) => w.setDigit(target[i]));
    for (let step = 0; step < 180; step++) {
      for (const w of wheels) w.step(1 / 60);
    }
    const dialed = wheels.map((w) => w.digit).join("");
    expect(dialed).toBe(GRAMOPHONE_PASSWORD);
    expect(checkGramophonePassword(dialed)).toEqual({ solved: true, matchedCount: 4 });
  });
});
