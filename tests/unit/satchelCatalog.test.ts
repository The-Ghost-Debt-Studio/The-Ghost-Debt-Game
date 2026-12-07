import { describe, expect, it } from "vitest";
import { ITEMS } from "@/episodes/ep1/data/items";
import { EP2_ITEMS } from "@/episodes/ep2/data/pagoda";
import { EP3_ITEMS } from "@/episodes/ep3/data/village";
import { SATCHEL_CATALOG, itemMeta, renderItemSvg } from "@/ui/html/satchelCatalog";

describe("satchelCatalog", () => {
  it("provides a custom icon, category, and usage hint for every item across Episodes 1–3", () => {
    const allIds = [...Object.keys(ITEMS), ...Object.keys(EP2_ITEMS), ...Object.keys(EP3_ITEMS)];
    const validCategories = new Set(["supplies", "keys", "offerings", "notes"]);
    for (const id of allIds) {
      const meta = SATCHEL_CATALOG[id];
      expect(meta, `missing satchel catalog metadata for item "${id}"`).toBeDefined();
      expect(validCategories.has(meta.category)).toBe(true);
      expect(meta.icon.length).toBeGreaterThan(10);
      expect(meta.usage.length).toBeGreaterThan(12);
      const svg = renderItemSvg(meta.icon);
      expect(svg.startsWith("<svg ")).toBe(true);
      expect(svg.endsWith("</svg>")).toBe(true);
    }
  });

  it("falls back gracefully for unknown or ad-hoc test items", () => {
    const fallback = itemMeta("unknown_item");
    expect(fallback.category).toBe("supplies");
    expect(fallback.icon.length).toBeGreaterThan(10);
  });
});
