import { describe, expect, it } from "vitest";
import { Flags } from "@/core/Flags";
import { Inventory } from "@/systems/inventory/Inventory";
import { ChestProgress, CHEST_ITEMS } from "@/episodes/ep1/act3/ChestProgress";
import {
  RitualProgress,
  RITUAL_SECONDS,
  SHRINE_RITUAL_SECONDS,
  RITUAL_TURN_LIMIT,
} from "@/episodes/ep1/act3/RitualProgress";
import {
  CP6_FEET,
  CP6_LOCAL,
  RITUAL_BURNER,
  RITUAL_BURNER_LOCAL,
  RITUAL_SPARE_AT,
  RITUAL_SPARE_LOCAL,
} from "@/episodes/ep1/data/ritual";
import { CLEARING } from "@/episodes/ep1/data/oldForestPath";
import { EXTRA, WATCHERS } from "@/episodes/ep1/data/oldShrine";
import { ALTAR } from "@/episodes/ep1/data/shrineRite";
import { newGameSave } from "@/systems/saves/SaveData";
import { encodeSaveCode, decodeSaveCode } from "@/systems/saves/saveCode";
function setup() {
  const flags = new Flags(),
    inventory = new Inventory();
  const chest = new ChestProgress(flags, inventory);
  const ritual = new RitualProgress(flags, inventory);
  const discover = () => {
    flags.set("ep1.act3.started", true);
    inventory.add("brass_key");
    inventory.add("blessed_matches", 3);
    chest.liftPlanks();
    chest.unlock();
    for (const item of CHEST_ITEMS) chest.take(item);
  };
  return { flags, inventory, ritual, discover };
}
describe("chest through CP6 and first seal", () => {
  it("requires all chest discoveries, places once and preserves the unread slip", () => {
    const { ritual: p, inventory, flags, discover } = setup();
    inventory.add("bronze_token");
    expect(p.place()).toBe(false);
    expect(p.start()).toBe(false);
    expect(p.spare()).toBe(false);
    discover();
    expect(p.place()).toBe(true);
    expect(p.place()).toBe(false);
    expect(flags.get("ep1.checkpoint", "")).toBe("CP6");
    expect(flags.get("ep1.clock", "")).toBe("02:50");
    expect(flags.get("ep1.slip.unread", false)).toBe(true);
  });
  it("fails beyond 100 degrees before awarding success, consumes one match per attempt and retries", () => {
    const { ritual: p, inventory, discover } = setup();
    discover();
    p.place();
    expect(p.start()).toBe(true);
    expect(p.start()).toBe(false);
    expect(inventory.count("blessed_matches")).toBe(2);
    expect(p.update(24, 0)).toBe(null);
    expect(p.update(1, RITUAL_TURN_LIMIT + 0.01)).toBe("failed");
    expect(p.broken).toBe(false);
    expect(inventory.has("bronze_token")).toBe(true);
    expect(p.start()).toBe(true);
    expect(p.update(25, RITUAL_TURN_LIMIT)).toBe("broken");
    expect(inventory.count("blessed_matches")).toBe(1);
    expect(inventory.has("bronze_token")).toBe(false);
    expect(p.start()).toBe(false);
    expect(p.update(25, 0)).toBe(null);
  });
  it("offers one spare only when empty, including repeated exhaustion", () => {
    const { ritual: p, inventory, discover } = setup();
    discover();
    p.place();
    expect(p.spare()).toBe(false);
    for (let i = 0; i < 3; i++) {
      p.start();
      p.update(0.1, Math.PI);
    }
    expect(inventory.count("blessed_matches")).toBe(0);
    expect(p.start()).toBe(false);
    expect(p.spare()).toBe(true);
    expect(p.spare()).toBe(false);
    p.start();
    expect(p.spare()).toBe(false);
    p.update(0.1, -Math.PI);
    expect(p.spare()).toBe(true);
    p.start();
    p.update(25, 0);
    expect(p.spare()).toBe(false);
  });
  it("pauses without progress or failure and rejects negative elapsed time", () => {
    const { ritual: p, discover } = setup();
    discover();
    p.place();
    p.start();
    p.update(30, Math.PI, true);
    expect(p.elapsed).toBe(0);
    p.update(-10, 0);
    expect(p.elapsed).toBe(0);
    expect(p.update(RITUAL_SECONDS - 0.1, 0)).toBe(null);
    expect(p.update(0.1, 0)).toBe("broken");
  });
  it("round-trips an interrupted CP6 with spent matches and zero hold progress, then saves success", async () => {
    const { ritual: p, flags, inventory, discover } = setup();
    discover();
    p.place();
    p.start();
    p.update(12, 0);
    const save = {
      ...newGameSave(),
      checkpoint: "CP6",
      clock: "02:50",
      flags: flags.toJSON(),
      inventory: inventory.toJSON(),
    };
    const restored = await decodeSaveCode(await encodeSaveCode(save));
    const nextFlags = new Flags(),
      nextInventory = new Inventory();
    nextFlags.load(restored.flags);
    nextInventory.load(restored.inventory);
    const next = new RitualProgress(nextFlags, nextInventory);
    expect(next.placed).toBe(true);
    expect(next.active).toBe(false);
    expect(next.elapsed).toBe(0);
    expect(nextInventory.count("blessed_matches")).toBe(2);
    expect(nextInventory.has("bronze_token")).toBe(true);
    next.start();
    expect(next.update(25, 0)).toBe("broken");
    const final = await decodeSaveCode(
      await encodeSaveCode({
        ...restored,
        flags: nextFlags.toJSON(),
        inventory: nextInventory.toJSON(),
        clock: "03:00",
      }),
    );
    nextFlags.load(final.flags);
    nextInventory.load(final.inventory);
    const finished = new RitualProgress(nextFlags, nextInventory);
    expect(finished.broken).toBe(true);
    expect(finished.start()).toBe(false);
    expect(final.inventory.bronze_token).toBeUndefined();
    expect(final.flags["ep1.slip.unread"]).toBe(true);
  });

  it("burns through faster when the forest shrine's nine-candle ward is active", () => {
    const { ritual: p, flags, discover } = setup();
    discover();
    flags.set("ep1.shrineRite.page", true);
    expect(p.warded).toBe(true);
    expect(p.duration).toBe(SHRINE_RITUAL_SECONDS);
    expect(SHRINE_RITUAL_SECONDS).toBeLessThan(RITUAL_SECONDS);
    p.place();
    p.start();
    expect(p.update(SHRINE_RITUAL_SECONDS - 1, 0)).toBe(null);
    expect(p.update(1, 0)).toBe("broken");
  });

  it("requires answering the forest shrine's nine-candle altar before placing the token in village mode", () => {
    const { ritual: p, flags, discover } = setup();
    discover();
    flags.set("ep1.village.puzzlesActive", true);
    expect(p.needsShrine).toBe(true);
    expect(p.place()).toBe(false);
    expect(p.placed).toBe(false);
    flags.set("ep1.shrineRite.page", true);
    expect(p.needsShrine).toBe(false);
    expect(p.place()).toBe(true);
    expect(p.placed).toBe(true);
  });

  it("refuses the coffin burner once without spending matches and sends Sora to the forest shrine", () => {
    const { ritual: p, flags, inventory, discover } = setup();
    expect(p.refuseCoffin()).toBe(false);
    discover();
    expect(p.coffinRefused).toBe(false);
    expect(p.refuseCoffin()).toBe(true);
    expect(p.coffinRefused).toBe(true);
    expect(p.refuseCoffin()).toBe(false);
    expect(flags.get("ep1.ritual.coffinRefused", false)).toBe(true);
    expect(inventory.count("blessed_matches")).toBe(3);
    expect(inventory.has("bronze_token")).toBe(true);
    expect(p.placed).toBe(false);
    expect(p.place()).toBe(true);
  });

  it("places the forest shrine hearth, kneel spot, and spare match clear of steps, altar, and watchers", () => {
    for (const spot of [RITUAL_BURNER, CP6_FEET, RITUAL_SPARE_AT]) {
      expect(Math.hypot(spot.x - CLEARING.x, spot.z - CLEARING.z)).toBeLessThan(CLEARING.r);
    }
    // Brazier stands clear in front of the clay votive rows (z <= 2.27) and the nine-candle altar.
    expect(RITUAL_BURNER_LOCAL.z).toBeGreaterThan(2.3);
    expect(
      Math.hypot(RITUAL_BURNER_LOCAL.x - ALTAR.x, RITUAL_BURNER_LOCAL.z - ALTAR.z),
    ).toBeGreaterThan(1.2);
    // Kneeling spot stands squarely in front of the brazier and clear of every straw watcher.
    expect(
      Math.hypot(CP6_LOCAL.x - RITUAL_BURNER_LOCAL.x, CP6_LOCAL.z - RITUAL_BURNER_LOCAL.z),
    ).toBeGreaterThan(0.8);
    for (const w of [...WATCHERS, EXTRA]) {
      expect(Math.hypot(w.x - CP6_LOCAL.x, w.z - CP6_LOCAL.z)).toBeGreaterThan(1.4);
      expect(Math.hypot(w.x - RITUAL_SPARE_LOCAL.x, w.z - RITUAL_SPARE_LOCAL.z)).toBeGreaterThan(
        1.0,
      );
    }
    // Spare match stone sits beside the nine-candle altar without overlapping it.
    expect(
      Math.hypot(RITUAL_SPARE_LOCAL.x - ALTAR.x, RITUAL_SPARE_LOCAL.z - ALTAR.z),
    ).toBeGreaterThan(0.5);
  });
});
