import type { Flags } from "@/core/Flags";
import type { Inventory } from "@/systems/inventory/Inventory";
import { EP1_SKETCHBOOK } from "./sketchbook";
import { SLOTS, KANHA_LAYOUT } from "./betel";
import { ITEMS } from "./items";
import { t } from "@/data/strings";
import { resolveVillageHint } from "../act1/VillageHintGuide";
import { villageObjectives, type VillageUpkeepSnapshot } from "../act1/villageObjectives";

export interface Objective {
  title: string;
  detail: string;
  tasks: { text: string; done: boolean }[];
}
/** Derived from durable gameplay state; a checkpoint reload cannot retain a stale task. */
export function currentObjective(f: Flags, items: Inventory): Objective {
  const yes = (key: string) => f.get(key, false);
  const objective = (title: string, detail: string, tasks: Objective["tasks"] = []) => ({
    title,
    detail,
    tasks,
  });
  if (yes("ep1.complete"))
    return objective(
      "The first seal is broken",
      "Episode 1 is complete. Your journal choice and discoveries are saved for Episode 2.",
    );
  if (yes("ep1.travel.pending"))
    return objective(
      "Return to the village",
      "Stay in the taxi. Listen to the driver and watch the flooded road.",
    );
  if (f.get("ep1.checkpoint", "CP0") === "CP0") {
    if (!yes("ep1.illustration.inked"))
      return objective(
        "Finish the illustration",
        "Look down at the drawing on the sloping table by the window. Press E to ink the line.",
      );
    const tasks = [
      { text: "Satchel — shelf beside the candle", done: items.has("satchel") },
      { text: "Sketchbook — writing-desk top", done: items.has("sketchbook") },
      { text: "Matchbox — pull open the writing-desk drawer", done: items.has("matches") },
      { text: "Hurricane lamp — hook beside the door", done: items.has("lamp") },
    ];
    if (tasks.some((t) => !t.done))
      return objective(
        "Pack for the journey",
        "Collect all four items. The matchbox and tied letters are separate pickups.",
        tasks,
      );
    if (!yes("ep1.phone.answered"))
      return objective(
        "Answer the telephone",
        "The wall telephone is beside the door. Put away the notebook with Q, look at the phone and press E.",
        tasks,
      );
    return objective(
      "Leave for home",
      "The call has ended. Your progress is saved. Use the studio door to take the taxi.",
      tasks,
    );
  }
  // In the village the book says what the screen and the H hint say, so they never disagree.
  // Upkeep has its own warnings on screen; the book leaves the lamp and the incense out.
  const [head, ...tasks] = villageObjectives(f, items, CALM);
  const hint = resolveVillageHint(f, items, CALM);
  return objective(
    head.text,
    t(hint.key, hint.params).replace(/^[^:៖]+[:៖]\s*/, ""),
    tasks.map((task) => ({ text: task.text, done: task.done ?? false })),
  );
}

/** The lamp lit and full, the incense burning. */
const CALM: VillageUpkeepSnapshot = { lampBurning: true, lampOil: 1, incenseWarning: 0 };

export function notebookClues(written: ReadonlySet<string>) {
  return EP1_SKETCHBOOK.entries
    .filter((entry) => written.has(entry.id) && entry.text && entry.section !== "people")
    .map((entry) => ({
      id: entry.id,
      title: entry.section === "lore" ? "Found document" : "Sora’s notes",
      text:
        entry.id === "SB-03b"
          ? `Mother’s offering arrangement: ${SLOTS.map((s) => `${s}: ${ITEMS[KANHA_LAYOUT[s]].name.toLowerCase()}`).join("; ")}.`
          : entry.text!,
    }));
}
