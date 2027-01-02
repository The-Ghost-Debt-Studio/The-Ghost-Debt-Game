import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { STUDIO_BRAND_IDS, studioBrandTextureUrl } from "@/episodes/ep1/prologue/StudioKhmerLabels";
import { createLabelSleeve, StudioKhmerProps } from "@/episodes/ep1/prologue/StudioKhmerProps";
import { mergeStaticMeshes } from "@/render/staticBatcher";

const originalOffscreenCanvas = globalThis.OffscreenCanvas;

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

function makeGltfMat(scene: Scene, name: string): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  mat.albedoTexture = new Texture("data:image/png;base64,", scene, false, false);
  return mat;
}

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
      /(snake_brand|parrot_soap|siang_pure|mama_noodles|three_lady_cooks|mali_milk|squid|golden_mountain|rejoice|chiang_?mai|bangkok|beger|oishi)/i;
    for (const id of STUDIO_BRAND_IDS) {
      expect(id).not.toMatch(forbidden);
      expect(studioBrandTextureUrl(id)).toMatch(/assets\/ep1\/studio-brands\/.+\.webp$/);
      const file = resolve("public/assets/ep1/studio-brands", `${id}.webp`);
      expect(existsSync(file), `missing ${file}`).toBe(true);
      expect(statSync(file).size, `too small ${file}`).toBeGreaterThan(4000);
    }
    const studioDir = resolve("public/assets/ep1/studio-brands");
    for (const file of readdirSync(studioDir)) {
      expect(file).not.toMatch(forbidden);
    }
    const studioBuildScript = stripScriptComments(
      readFileSync(resolve("tools/build-studio-brands.mjs"), "utf8"),
    );
    expect(studioBuildScript).not.toMatch(/chiang_?mai|bangkok|beger|oishi|[\u0E00-\u0E7F]/i);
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

  it("hides placeholder meshes, swaps studio print atlases, assigns calibrated PBR substrates, and batches cleanly", () => {
    installStubOffscreenCanvas();
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const mPrint90 = makeGltfMat(scene, "M_studio_print_nineties_l");
      const mPrint90Lm = makeGltfMat(scene, "M_studio_print_nineties_l_LM");
      const mPrintColour = makeGltfMat(scene, "M_studio_print_colour");
      const mPrintColourLm = makeGltfMat(scene, "M_studio_print_colour_LM");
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

      // Runtime GLB poster atlas swaps preserve glTF invertY = false for both 90s and colour prints
      for (const mat of [mPrint90, mPrint90Lm]) {
        const tex = mat.albedoTexture as Texture;
        expect(tex.invertY).toBe(false);
        expect(tex.url).toContain("studio_print_nineties_l.webp");
      }
      for (const mat of [mPrintColour, mPrintColourLm]) {
        const tex = mat.albedoTexture as Texture;
        expect(tex.invertY).toBe(false);
        expect(tex.url).toContain("studio_print_colour.webp");
      }

      // Verify substrate PBR bump & roughness/metallic/clearCoat tiers across built studio brand materials
      const findBrandMat = (prefix: string): PBRMaterial => {
        const found = scene.materials.find(
          (m): m is PBRMaterial => m instanceof PBRMaterial && m.name.startsWith(prefix),
        );
        expect(found, `missing material starting with ${prefix}`).toBeDefined();
        return found!;
      };

      const noodleMat = findBrandMat("M_khbrand_haohao_noodles_");
      expect(noodleMat.roughness).toBeCloseTo(0.38, 2);
      expect(noodleMat.metallic).toBeCloseTo(0.16, 2);
      expect(noodleMat.clearCoat.intensity).toBeCloseTo(0.42, 2);
      expect((noodleMat.bumpTexture as Texture).url).toContain("noodle_pack_n.webp");
      expect(noodleMat.bumpTexture?.level).toBeCloseTo(0.38, 2);

      const msgMat = findBrandMat("M_khbrand_ajinomoto_msg_");
      expect((msgMat.bumpTexture as Texture).url).toContain("noodle_pack_n.webp");

      const roosterMat = findBrandMat("M_khbrand_rooster_mug_");
      expect(roosterMat.roughness).toBeCloseTo(0.26, 2);
      expect(roosterMat.clearCoat.intensity).toBeCloseTo(0.55, 2);
      expect((roosterMat.bumpTexture as Texture).url).toContain("al_porcelain_n.webp");
      expect(roosterMat.bumpTexture?.level).toBeCloseTo(0.22, 2);

      const sardineMat = findBrandMat("M_khbrand_ayam_sardines_");
      expect(sardineMat.roughness).toBeCloseTo(0.4, 2);
      expect(sardineMat.metallic).toBeCloseTo(0.32, 2);
      expect((sardineMat.bumpTexture as Texture).url).toContain("vd_tin_n.webp");
      expect(sardineMat.bumpTexture?.level).toBeCloseTo(0.35, 2);

      const omoMat = findBrandMat("M_khbrand_omo_detergent_");
      expect(omoMat.roughness).toBeCloseTo(0.85, 2);
      expect(omoMat.metallic).toBe(0);
      expect(omoMat.clearCoat.isEnabled).toBe(false);
      expect((omoMat.bumpTexture as Texture).url).toContain("paper_fiber_n.webp");
      expect(omoMat.bumpTexture?.level).toBeCloseTo(0.4, 2);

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
