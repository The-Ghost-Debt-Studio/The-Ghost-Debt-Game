import { expect, it } from "vitest";
import { currentObjective, notebookClues } from "@/episodes/ep1/data/notebook";
import { Flags } from "@/core/Flags";
import { Inventory } from "@/systems/inventory/Inventory";
import { EventBus } from "@/core/EventBus";
import type { GameEvents } from "@/core/events";
const setup = () => ({ flags: new Flags(), items: new Inventory(new EventBus<GameEvents>()) });
it("names the actual missing studio item without asking for the cut drawing beat", () => {
  const { flags, items } = setup();
  expect(currentObjective(flags, items).title).toBe("Pack for home");
  for (const id of ["satchel", "sketchbook", "lamp"]) items.add(id);
  const o = currentObjective(flags, items);
  expect(o.tasks.find((t) => t.text.includes("Matchbox"))?.done).toBe(false);
  items.add("matches", 10);
  expect(currentObjective(flags, items).title).toBe("Answer the phone");
  flags.set("ep1.phone.answered", true);
  expect(currentObjective(flags, items).title).toBe("Leave for home");
});
it("does not confuse placed tray with collected ingredients and transcribes the discovered arrangement", () => {
  const { flags, items } = setup();
  flags.load({
    "ep1.checkpoint": "CP1",
    "ep1.vigil.started": true,
    "ep1.betel.trayPlaced": true,
    "ep1.betel.drawingSeen": true,
  });
  const o = currentObjective(flags, items);
  expect(o.tasks[0].done).toBe(true);
  expect(o.tasks.slice(1).every((t) => !t.done)).toBe(true);
  for (const id of ["betel", "areca", "lime", "candle", "incense"]) items.add(id);
  expect(currentObjective(flags, items).detail).toContain("all 6 items");
  const notes = notebookClues(new Set(["SB-03b"]));
  expect(notes[0].text).toContain("back: candle");
});
it("tracks the new village puzzle chain from sealed gate through well, wards, and stopped clock", () => {
  const { flags, items } = setup();
  flags.load({ "ep1.checkpoint": "CP1", "ep1.village.puzzlesActive": true });
  expect(currentObjective(flags, items).title).toBe("Open the chained farm gate");
  flags.set("ep1.puzzle.gate.open", true);
  expect(currentObjective(flags, items).title).toBe("Follow Yay Mey’s instructions");
  flags.set("ep1.vigil.started", true);
  flags.set("ep1.betel.done", true);
  expect(currentObjective(flags, items).title).toBe("Pull up the village well");
  flags.set("ep1.puzzle.well.complete", true);
  expect(currentObjective(flags, items).title).toBe("Fix the three yard shrines");
  flags.set("ep1.puzzle.ward.neakta", true);
  flags.set("ep1.puzzle.ward.stupas", true);
  flags.set("ep1.puzzle.ward.ruin", true);
  expect(currentObjective(flags, items).title).toBe("Set the stopped clock");
  flags.set("ep1.puzzle.clock.solved", true);
  expect(currentObjective(flags, items).title).toBe("Keep the midnight watch");
  items.add("bronze_token");
  flags.set("ep1.ritual.ready", true);
  flags.set("ep1.ritual.coffinRefused", true);
  expect(currentObjective(flags, items).title).toBe("Answer the forest shrine");
  flags.set("ep1.shrineRite.page", true);
  expect(currentObjective(flags, items).title).toBe("Break the first seal");
  flags.set("ep1.seal1.broken", true);
  expect(currentObjective(flags, items).title).toBe("Before dawn · Go to the brick well");
  flags.set("ep1.chanthou.appeased", true);
  expect(currentObjective(flags, items).title).toBe("Wait for dawn by the coffin");
});
