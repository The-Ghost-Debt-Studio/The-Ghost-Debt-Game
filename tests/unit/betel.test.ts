import { describe, expect, it } from "vitest";
import {
  checkTray,
  KANHA_LAYOUT,
  nextOffering,
  OFFERINGS,
  SLOT_OFFSETS,
  SLOTS,
  type Offering,
  type Tray,
} from "@/episodes/ep1/data/betel";
import { pickBetelTarget } from "@/episodes/ep1/act1/BetelTrayCloseUp";
import { ITEMS } from "@/episodes/ep1/data/items";
import { EP1_SKETCHBOOK } from "@/episodes/ep1/data/sketchbook";
import strings from "@/data/strings/en.json";

const all = () => true;

describe("betel offering", () => {
  it("takes each offering once, in Kanha's five places", () => {
    expect(new Set(Object.values(KANHA_LAYOUT)).size).toBe(OFFERINGS.length);
    expect(Object.keys(KANHA_LAYOUT).sort()).toEqual([...SLOTS].sort());
  });

  it("judges only a full tray, and names the places that are wrong", () => {
    expect(checkTray({})).toEqual({ complete: false, wrong: [] });
    expect(checkTray({ ...KANHA_LAYOUT })).toEqual({ complete: true, wrong: [] });
    const swapped: Tray = { ...KANHA_LAYOUT, left: "areca", right: "betel" };
    expect(checkTray(swapped)).toEqual({ complete: true, wrong: ["left", "right"] });
    expect(checkTray({ back: "lime" }).wrong).toEqual(["back"]);
  });

  it("cycles a place through what Sora has, then clears it", () => {
    const tray: Tray = {};
    const seen: (Offering | null)[] = [];
    for (let i = 0; i <= OFFERINGS.length; i++) {
      const next = nextOffering(tray, "centre", all);
      seen.push(next);
      if (next) tray.centre = next;
      else delete tray.centre;
    }
    expect(seen).toEqual([...OFFERINGS, null]);
  });

  it("never offers what is on another place or not in the satchel", () => {
    const tray: Tray = { back: "betel" };
    const held = (o: Offering) => o !== "areca";
    expect(nextOffering(tray, "left", held)).toBe("lime");
    expect(nextOffering({}, "left", () => false)).toBeNull();
  });

  it("has an item, a note and a pickup line for every offering", () => {
    for (const o of OFFERINGS) {
      expect(ITEMS[o]).toBeDefined();
      expect(strings).toHaveProperty(`note.${o}`);
    }
    expect(ITEMS.blessed_matches).toBeDefined();
    expect(EP1_SKETCHBOOK.entries.some((e) => e.id === "SB-03b")).toBe(true);
  });

  it("picks every tray slot (including back behind centre) and front mat candle without occlusion", () => {
    // Same elevated 52° close-up camera geometry used in BetelTrayCloseUp.frame(1734/918)
    const cam = { x: 0, y: 10.46, z: -8.43 };
    const trayZ = 0.72;
    const scale = 10;
    const aimAt = (tx: number, ty: number, tz: number) => {
      const dx = tx - cam.x;
      const dy = ty - cam.y;
      const dz = tz - cam.z;
      const len = Math.hypot(dx, dy, dz);
      return { x: dx / len, y: dy / len, z: dz / len };
    };

    // Only the 5th offering (candle) remains on the front mat; the other 4 are placed on the tray
    const unplaced = new Set<Offering>(["candle"]);
    for (const slot of SLOTS) {
      const [ox, oy] = SLOT_OFFSETS[slot];
      const dir = aimAt(ox * scale, 0.215, trayZ + oy * scale);
      expect(pickBetelTarget(cam, dir, unplaced)).toEqual({ kind: "slot", slot });
    }

    // Clicking even the lower rim of the back slot (previously blocked by centre lime pot's tall collider) still hits back
    expect(pickBetelTarget(cam, aimAt(0, 0.215, trayZ + 0.8), unplaced)).toEqual({
      kind: "slot",
      slot: "back",
    });

    // Clicking the upright candle's base OR top tip on the front mat reliably picks the candle
    expect(pickBetelTarget(cam, aimAt(1.3, 0.05, -2.18), unplaced)).toEqual({
      kind: "offering",
      offering: "candle",
    });
    expect(pickBetelTarget(cam, aimAt(1.3, 0.85, -2.18), unplaced)).toEqual({
      kind: "offering",
      offering: "candle",
    });

    // Clicking empty space on the front mat returns { kind: "mat" }
    expect(pickBetelTarget(cam, aimAt(-2.6, 0.03, -2.18), unplaced)).toEqual({ kind: "mat" });
  });
});
