import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { STUDIO_BRAND_IDS, studioBrandTextureUrl } from "@/episodes/ep1/prologue/StudioKhmerLabels";
import { createLabelSleeve, StudioKhmerProps } from "@/episodes/ep1/prologue/StudioKhmerProps";
import { mergeStaticMeshes } from "@/render/staticBatcher";

const originalOffscreenCanvas = globalThis.OffscreenCanvas;

function installStubOffscreenCanvas(): void {
  const noopCtx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    fillRect: () => undefined,
    strokeRect: () => undefined,
    clearRect: () => undefined,
    beginPath: () => undefined,
    closePath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    arc: () => undefined,
    fill: () => undefined,
    stroke: () => undefined,
    fillText: () => undefined,
    save: () => undefined,
    restore: () => undefined,
  };
  class StubOffscreenCanvas {
    width: number;
    height: number;
    constructor(w: number, h: number) {
      this.width = w;
      this.height = h;
    }
    getContext() {
      return noopCtx;
    }
  }
  (globalThis as unknown as { OffscreenCanvas: unknown }).OffscreenCanvas = StubOffscreenCanvas;
}

afterEach(() => {
  (globalThis as unknown as { OffscreenCanvas: unknown }).OffscreenCanvas = originalOffscreenCanvas;
});

describe("StudioKhmerProps & real 1990s-2000s brand catalog", () => {
  it("ships every referenced real-brand WebP texture on disk with zero Thai products", () => {
    const forbidden =
      /(snake_brand|parrot_soap|siang_pure|mama_noodles|three_lady_cooks|mali_milk|squid|golden_mountain|rejoice)/i;
    for (const id of STUDIO_BRAND_IDS) {
      expect(id).not.toMatch(forbidden);
      expect(studioBrandTextureUrl(id)).toMatch(/assets\/ep1\/studio-brands\/.+\.webp$/);
      const file = resolve("public/assets/ep1/studio-brands", `${id}.webp`);
      expect(existsSync(file), `missing ${file}`).toBe(true);
      expect(statSync(file).size, `too small ${file}`).toBeGreaterThan(4000);
    }
  });

  it("createLabelSleeve produces outward normals and upright non-mirrored UVs", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const sleeve = createLabelSleeve("test_sleeve", 0.05, 0.05, 0.1, 24, scene);
      const pos = sleeve.getVerticesData("position")!;
      const norm = sleeve.getVerticesData("normal")!;
      const uv = sleeve.getVerticesData("uv")!;

      // Center front (u = 0.5) is at +Z with outward normal (+Z)
      const mid = 12 * 2;
      expect(pos[mid * 3]).toBeCloseTo(0, 4);
      expect(pos[mid * 3 + 2]).toBeCloseTo(0.05, 4);
      expect(norm[mid * 3 + 2]).toBeGreaterThan(0.95);
      expect(uv[mid * 2]).toBeCloseTo(0.5, 4);
      expect(uv[mid * 2 + 1]).toBeCloseTo(0, 4);
      // Top ring above mid has v = 1 and positive Y
      expect(pos[(mid + 1) * 3 + 1]).toBeCloseTo(0.05, 4);
      expect(uv[(mid + 1) * 2 + 1]).toBeCloseTo(1, 4);

      // Left of front when viewing from +Z (u = 0.25) is at +X; right (u = 0.75) is at -X
      const qLeft = 6 * 2;
      const qRight = 18 * 2;
      expect(pos[qLeft * 3]).toBeCloseTo(0.05, 4);
      expect(pos[qRight * 3]).toBeCloseTo(-0.05, 4);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it("hides placeholder meshes, builds all studio props, and batches cleanly", () => {
    installStubOffscreenCanvas();
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const placeholders = [
        "desk_ink_bottle",
        "desk_ink_bottle_cap",
        "desk_brush_cup",
        "desk_dip_pen_0",
        "paper_roll_0",
        "ink_jar",
        "water_jar_for_brushes",
        "newspaper_0",
        "tea_cup_tea",
        "bath_soap_dish",
        "bath_soap_bar",
        "bath_tumbler",
        "bath_amber_bottle",
        "bath_green_bottle",
        "bath_comb",
        "bath_razor",
        "bath_tin_powder",
        "bath_spare_soap",
        "bath_tp_roll",
        "bath_scrub_wood",
      ];
      const mocks = placeholders.map((name) => CreateBox(name, { size: 0.05 }, scene));
      const untouched = CreateBox("desk_top", { size: 0.5 }, scene);

      const props = new StudioKhmerProps(scene);

      expect(props.replacedCount).toBe(placeholders.length);
      for (const m of mocks) {
        expect(m.isVisible).toBe(false);
        expect(m.isEnabled()).toBe(false);
      }
      expect(untouched.isVisible).toBe(true);
      expect(props.staticMeshes.length).toBeGreaterThan(150);

      for (const m of props.staticMeshes) {
        expect(m.getTotalVertices()).toBeGreaterThan(0);
        expect(m.material).not.toBeNull();
      }

      // Spatial batching should merge cleanly without throwing
      expect(() => mergeStaticMeshes(props.staticMeshes, { cellSize: 3 })).not.toThrow();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
