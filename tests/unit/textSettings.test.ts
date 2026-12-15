import { describe, expect, it, vi } from "vitest";

vi.mock("@/ui/html/settings.css", () => ({}));
const { DEFAULT_TEXT, parseText, SMOKE_STRENGTHS, TEXT_SIZES } =
  await import("@/ui/html/textSettings");

describe("parseText", () => {
  it("falls back to the defaults for missing or broken data", () => {
    expect(parseText(null)).toEqual(DEFAULT_TEXT);
    expect(parseText("large")).toEqual(DEFAULT_TEXT);
    expect(parseText({ size: "huge", smoke: 1 })).toEqual(DEFAULT_TEXT);
    expect(parseText({ size: "toString" })).toEqual(DEFAULT_TEXT);
  });

  it("keeps valid choices", () => {
    expect(parseText({ size: "large", smoke: "off" })).toEqual({ size: "large", smoke: "off" });
  });

  it("leaves the design as drawn by default", () => {
    expect(TEXT_SIZES[DEFAULT_TEXT.size]).toBe(1);
    expect(SMOKE_STRENGTHS[DEFAULT_TEXT.smoke]).toBe(1);
  });
});
