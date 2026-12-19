import { describe, expect, it } from "vitest";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { DARK_VISION } from "@/render/DarkVision";

const luminance = ([r, g, b]: readonly number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

describe("dark vision", () => {
  it("registers its WGSL pass", () => {
    expect(ShaderStore.ShadersStoreWGSL["darkVisionPixelShader"]).toContain("SCOTOPIC");
  });

  it("hands over from cones to rods across a real low-light range", () => {
    const [lo, hi] = DARK_VISION.mesopic;
    expect(lo).toBeGreaterThan(0);
    expect(hi).toBeGreaterThan(lo * 8);
    // Mid grey (0.18 shown) and anything brighter keeps its full colour.
    expect(hi).toBeLessThanOrEqual(0.18);
  });

  it("casts the rod image cold without changing its brightness much", () => {
    const [r, g, b] = DARK_VISION.rodTint;
    expect(b).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(r);
    expect(luminance(DARK_VISION.rodTint)).toBeGreaterThan(0.9);
    expect(luminance(DARK_VISION.rodTint)).toBeLessThan(1.05);
    expect(DARK_VISION.gain).toBeGreaterThanOrEqual(1);
    expect(DARK_VISION.gain).toBeLessThan(1.4);
  });

  it("keeps the softening and the grain subtle", () => {
    expect(DARK_VISION.blur).toBeLessThan(2);
    expect(DARK_VISION.noise).toBeLessThan(0.4);
  });
});
