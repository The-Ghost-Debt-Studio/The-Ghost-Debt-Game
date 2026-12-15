import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ITEMS } from "@/episodes/ep1/data/items";
import { EP2_ITEMS } from "@/episodes/ep2/data/pagoda";
import { EP3_ITEMS } from "@/episodes/ep3/data/village";
import {
  SATCHEL_CATALOG,
  itemImageUrl,
  itemMeta,
  renderItemSvg,
  renderItemVisual,
} from "@/ui/html/satchelCatalog";

describe("satchelCatalog", () => {
  it("provides a real 3D portrait, fallback icon, category, and usage hint for every item across Episodes 1–3", () => {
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
      expect(itemImageUrl(id)).toContain(`assets/ui/satchel/${id}.webp`);
      expect(
        existsSync(`public/assets/ui/satchel/${id}.webp`),
        `missing baked satchel item portrait public/assets/ui/satchel/${id}.webp`,
      ).toBe(true);
      expect(renderItemVisual(id)).toContain("<img ");
    }
  });

  it("falls back gracefully for unknown or ad-hoc test items", () => {
    const fallback = itemMeta("unknown_item");
    expect(fallback.category).toBe("supplies");
    expect(fallback.icon.length).toBeGreaterThan(10);
    expect(itemImageUrl("unknown_item")).toBeNull();
    expect(renderItemVisual("unknown_item").startsWith("<svg ")).toBe(true);
  });
});
