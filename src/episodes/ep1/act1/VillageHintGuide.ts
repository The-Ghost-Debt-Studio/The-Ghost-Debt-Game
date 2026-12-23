import type { Flags } from "@/core/Flags";
import type { Game } from "@/core/Game";
import { t, type StringKey } from "@/data/strings";
import type { Inventory } from "@/systems/inventory/Inventory";
import { SLOTS } from "../data/betel";
import { CHANTHOU_FLAGS } from "../data/chanthouPuzzle";
import { WARD_STATIONS, solvedWardCount } from "../data/villagePuzzles";
import { OLD_SHRINE_OPENED } from "../data/oldShrine";
import { SHRINE_GATE_OPENED, SHRINE_PAGE_TAKEN, SHRINE_SQUARE_SOLVED } from "../data/shrineRite";
import type { VillageLights } from "./VillageLights";
import {
  chestStage,
  chestUnfinished,
  formatIncenseCountdown,
  type VillageUpkeepSnapshot,
} from "./villageObjectives";

export interface ResolvedVillageHint {
  key: StringKey;
  params?: Record<string, string | number>;
}
/** Interval (s) between eerie atmospheric surges when corner incense is neglected and dead. */
export const NEGLECT_SURGE_INTERVAL = 45;

const BETEL_LOCATIONS: readonly {
  id: string;
  labelKey: StringKey;
}[] = [
  { id: "betel_tray", labelKey: "guide.ep1.item.betelTray" },
  { id: "betel", labelKey: "guide.ep1.item.betelLeaves" },
  { id: "areca", labelKey: "guide.ep1.item.arecaNut" },
  { id: "lime", labelKey: "guide.ep1.item.limePot" },
  { id: "candle", labelKey: "guide.ep1.item.altarCandle" },
  { id: "incense", labelKey: "guide.ep1.item.incenseBundle" },
];

/**
 * Pure stage-aware hint resolver for Episode 1 Village: returns a clear, actionable,
 * localized hint naming the exact room/landmark and next step for the player's current state.
 */
export function resolveVillageHint(
  f: Flags,
  items: Inventory,
  upkeep: VillageUpkeepSnapshot,
): ResolvedVillageHint {
  const yes = (key: string) => f.get(key, false);

  // She is in the house: nothing else matters now.
  if (upkeep.walkerActive) return { key: "guide.ep1.walker" };

  // Urgent survival upkeep overrides first
  if (
    yes("ep1.vigil.started") &&
    !yes("ep1.ritual.coffinRefused") &&
    !yes("ep1.ritual.tokenPlaced") &&
    !yes("ep1.seal1.broken") &&
    upkeep.vigilGhostActive
  ) {
    return {
      key: items.has("incense") ? "guide.ep1.vigilGhostHeld" : "guide.ep1.vigilGhost",
    };
  }
  if (
    yes("ep1.vigil.started") &&
    !yes("ep1.ritual.coffinRefused") &&
    !yes("ep1.ritual.tokenPlaced") &&
    !yes("ep1.seal1.broken") &&
    upkeep.incenseWarning >= 2
  ) {
    if (upkeep.incenseSecondsLeft !== undefined && upkeep.incenseSecondsLeft > 0) {
      return {
        key: items.has("incense")
          ? "guide.ep1.urgentIncenseHeldTimer"
          : "guide.ep1.urgentIncenseTimer",
        params: { time: formatIncenseCountdown(upkeep.incenseSecondsLeft) },
      };
    }
    return {
      key: items.has("incense") ? "guide.ep1.urgentIncenseHeld" : "guide.ep1.urgentIncense",
    };
  }
  if (!yes("ep1.seal1.broken") && upkeep.lampOil <= 0.15) {
    return { key: "guide.ep1.urgentOil" };
  }
  if (
    yes("ep1.arrival.road") &&
    !yes("ep1.seal1.broken") &&
    !upkeep.lampBurning &&
    items.count("matches") === 0
  ) {
    return { key: "guide.ep1.urgentMatches" };
  }

  if (yes("ep1.complete")) return { key: "guide.ep1.dawn" };
  if (yes("ep1.seal1.broken")) {
    if (
      yes("ep1.village.puzzlesActive") &&
      !yes(CHANTHOU_FLAGS.appeased) &&
      !yes("ep1.resolution.started")
    ) {
      if (!items.has("white_silk_sash") && !yes(CHANTHOU_FLAGS.washSashTaken)) {
        return { key: "guide.ep1.washSash" };
      }
      if (!items.has("servant_hairpin")) {
        if (!yes(CHANTHOU_FLAGS.loomShuttleSeen)) return { key: "guide.ep1.loomShuttle" };
        if (!yes(CHANTHOU_FLAGS.loomWebCleared)) return { key: "guide.ep1.loomWeb" };
        if (!yes(CHANTHOU_FLAGS.atticDummyTaken)) return { key: "guide.ep1.atticDummy" };
      }
      if (!items.has("wooden_comb") && !yes(CHANTHOU_FLAGS.atticComb)) {
        return { key: "guide.ep1.atticTrunk" };
      }
      return { key: "guide.ep1.wellMemorial" };
    }
    return { key: "guide.ep1.dawn" };
  }

  // Stage 1: Roadside village & chained farm gate
  if (
    yes("ep1.village.puzzlesActive") &&
    !yes("ep1.puzzle.gate.open") &&
    !yes("ep1.act2.started")
  ) {
    if (!upkeep.lampBurning) return { key: "guide.ep1.lightLamp" };
    if (!yes("ep1.clue.noodleCalendar")) return { key: "guide.ep1.clueNoodle" };
    if (!yes("ep1.clue.barberKnocks")) return { key: "guide.ep1.clueBarber" };
    if (!yes("ep1.clue.motoLedger")) return { key: "guide.ep1.clueMoto" };
    return { key: "guide.ep1.unlockGate" };
  }

  // Stage 9: Final ritual with Bronze Token
  if (chestUnfinished(f, items)) return { key: "guide.ep1.chestRest" };
  if (items.has("bronze_token") || yes("ep1.ritual.tokenPlaced")) {
    if (!yes("ep1.ritual.tokenPlaced")) {
      return {
        key: yes("ep1.ritual.coffinRefused") ? "guide.ep1.ritualPlace" : "guide.ep1.ritualCoffin",
      };
    }
    if (!items.has("blessed_matches")) return { key: "guide.ep1.ritualSpare" };
    return { key: "guide.ep1.ritualLight" };
  }

  // Stage 8: Sok's hidden chest
  if (chestStage(f, items)) {
    return { key: yes("ep1.chest.unlocked") ? "guide.ep1.chestOpen" : "guide.ep1.chest" };
  }

  // Stage 7: Act III water jars
  if (yes("ep1.thread.broken") || yes("ep1.hunt.started")) {
    // Two pieces lie under the house and the bit in the barn, whose gate key is under the house.
    const n = ["brass_key_bow", "brass_key_shaft"].filter((id) => !items.has(id)).length;
    const barnLeft = !items.has("brass_key_bit");
    const needsGateKey = barnLeft && !items.has("barn_gate_key") && !yes("ep1.barnGate.open");
    if (n && needsGateKey) return { key: "guide.ep1.jars", params: { n } };
    if (n) return { key: "guide.ep1.jarsHouse", params: { n } };
    if (needsGateKey) return { key: "guide.ep1.jarsGateKey" };
    return { key: barnLeft ? "guide.ep1.jarsBarn" : "guide.ep1.assembleKey" };
  }

  // Stage 6b: his notes send her back to the coffin, where she leaves her bundle on the mat
  // and leads Sora to her things.
  if (yes("ep1.journalB.read")) {
    if (
      yes("ep1.portrait.awake") &&
      yes("ep1.village.puzzlesActive") &&
      !yes(CHANTHOU_FLAGS.nameDiscovered)
    ) {
      if (!yes(CHANTHOU_FLAGS.washSashTaken)) return { key: "guide.ep1.washSash" };
      if (!yes(CHANTHOU_FLAGS.yaymeyBoxOpened)) return { key: "guide.ep1.yaymeyBox" };
      if (!yes(CHANTHOU_FLAGS.loomShuttleSeen)) return { key: "guide.ep1.loomShuttle" };
      if (!yes(CHANTHOU_FLAGS.loomWebCleared)) return { key: "guide.ep1.loomWeb" };
      if (!yes(CHANTHOU_FLAGS.atticDummyTaken)) return { key: "guide.ep1.atticDummy" };
      return { key: "guide.ep1.atticTrunk" };
    }
    return { key: "guide.ep1.coffin" };
  }

  // Stage 5-6: Sok's locked desk. The hallway walker comes on the way to the altar key.
  if (yes("ep1.gramophone.heard")) {
    if (!items.has("drawer_key") && !yes("ep1.desk.keyTaken") && !yes("ep1.desk.open")) {
      return { key: "guide.ep1.deskKey" };
    }
    return { key: "guide.ep1.deskRead" };
  }

  // Stage 4: Act II Sok's room
  if (yes("ep1.act2.started")) {
    if (!yes("ep1.journal.found"))
      return {
        key: yes("ep1.journal.plankOpen") ? "guide.ep1.sokJournalOpen" : "guide.ep1.sokJournal",
      };
    return { key: "guide.ep1.gramophone" };
  }

  // Stage 2: Arrival note & telephone
  if (!yes("ep1.arrival.callComplete") && !yes("ep1.vigil.started")) {
    if (!yes("ep1.arrival.noteRead")) return { key: "guide.ep1.arrivalNote" };
    return { key: "guide.ep1.arrivalPhone" };
  }

  if (!yes("ep1.arrival.matchesTaken") && yes("ep1.arrival.phoneFlow")) {
    return { key: "guide.ep1.blessedMatches" };
  }

  // Stage 3: Mother's betel offering (lists the exact remaining items & where each sits!)
  if (!yes("ep1.betel.done")) {
    if (!yes("ep1.betel.drawingSeen")) return { key: "guide.ep1.betelDrawing" };
    const missing = BETEL_LOCATIONS.filter(({ id }) => {
      const owned =
        items.has(id) ||
        (id === "betel_tray"
          ? yes("ep1.betel.trayPlaced")
          : SLOTS.some((s) => f.get<string>(`ep1.betel.slot.${s}`, "") === id));
      return !owned;
    });
    if (missing.length > 0) {
      const nextList = missing
        .slice(0, 2)
        .map((m) => t(m.labelKey))
        .join(" · ");
      return { key: "guide.ep1.betelMissing", params: { items: nextList } };
    }
    return { key: "guide.ep1.betelArrange" };
  }

  // Stage 3b: Village puzzles (Well -> 3 Wards -> Hall Clock)
  if (yes("ep1.village.puzzlesActive") && !yes("ep1.puzzle.clock.solved")) {
    if (!yes("ep1.puzzle.well.complete")) {
      if (yes("ep1.puzzle.well.hauled")) {
        return { key: "guide.ep1.wellCollect" };
      }
      if (!items.has("well_weight") && !yes("ep1.puzzle.well.weightAttached")) {
        return { key: "guide.ep1.wellWeight" };
      }
      if (!items.has("well_hook") && !yes("ep1.puzzle.well.hookAttached")) {
        return { key: "guide.ep1.wellHook" };
      }
      return { key: "guide.ep1.wellHaul" };
    }
    if (solvedWardCount(f) < WARD_STATIONS.length) {
      if (!yes("ep1.clue.wardGuideRead")) return { key: "guide.ep1.wardNote" };
      if (!yes("ep1.puzzle.ward.neakta")) return { key: "guide.ep1.wardNeakta" };
      if (!yes("ep1.puzzle.ward.stupas"))
        return {
          key: items.has("sacred_thread") ? "guide.ep1.wardStupasReady" : "guide.ep1.wardStupas",
        };
      return { key: items.has("ward_marigold") ? "guide.ep1.wardRuinReady" : "guide.ep1.wardRuin" };
    }
    if (!yes(SHRINE_PAGE_TAKEN)) {
      if (!yes(SHRINE_GATE_OPENED)) return { key: "guide.ep1.forestGate" };
      if (!yes(OLD_SHRINE_OPENED)) return { key: "guide.ep1.forestDoors" };
      if (!yes(SHRINE_SQUARE_SOLVED)) return { key: "guide.ep1.forestCandles" };
      return { key: "guide.ep1.forestPage" };
    }
    return { key: "guide.ep1.clock" };
  }

  if (yes("ep1.village.puzzlesActive") && !yes(SHRINE_PAGE_TAKEN)) {
    if (!yes(SHRINE_GATE_OPENED)) return { key: "guide.ep1.forestGate" };
    if (!yes(OLD_SHRINE_OPENED)) return { key: "guide.ep1.forestDoors" };
    if (!yes(SHRINE_SQUARE_SOLVED)) return { key: "guide.ep1.forestCandles" };
    return { key: "guide.ep1.forestPage" };
  }

  return { key: "guide.ep1.vigil" };
}

/**
 * On-demand hint guide & vigil neglect controller for Episode 1 Village:
 * - Press `H` at any time to toggle a concise, location-specific hint for the current objective
 *   (no unsolicited auto-popup hint spam interrupting exploration).
 * - If a player ignores the dying corner incense during the midnight vigil, drives an eerie
 *   atmospheric reminder (flickering funeral lights) so doing nothing has felt weight.
 */
export class VillageHintGuide {
  private neglectSurgeTimer = 20;
  private readonly abort = new AbortController();

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
    private readonly getUpkeep: () => VillageUpkeepSnapshot,
    /** May a hint be shown: when she asks with H, or (`idle`) unasked. */
    private readonly canTrigger: (idle: boolean) => boolean,
  ) {
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.repeat || e.code !== "KeyH" || !this.canTrigger(false)) return;
        if (this.game.hints.showingGuide) {
          this.game.hints.hide();
          return;
        }
        this.showCurrentHint(8);
      },
      { signal: this.abort.signal },
    );
  }

  showCurrentHint(seconds = 8): void {
    const resolved = resolveVillageHint(this.game.flags, this.game.inventory, this.getUpkeep());
    this.game.hints.show(resolved.key, seconds, resolved.params);
  }

  update(dt: number, active: boolean): void {
    if (!active || !this.canTrigger(true)) return;

    const upkeep = this.getUpkeep();

    // Atmospheric escalation if the user ignores the burnt-out corner incense during vigil
    const neglected =
      this.game.flags.get("ep1.vigil.started", false) &&
      !this.game.flags.get("ep1.ritual.coffinRefused", false) &&
      !this.game.flags.get("ep1.ritual.tokenPlaced", false) &&
      !this.game.flags.get("ep1.seal1.broken", false) &&
      !upkeep.vigilGhostActive &&
      upkeep.incenseWarning >= 3;
    if (neglected) {
      this.neglectSurgeTimer -= dt;
      if (this.neglectSurgeTimer <= 0) {
        this.neglectSurgeTimer = NEGLECT_SURGE_INTERVAL;
        this.lights.flickerBurst(0.85);
        this.game.hints.show(
          this.game.inventory.has("incense") ? "note.vigilNeglectHeld" : "note.vigilNeglectSurge",
          8,
        );
      }
    } else {
      this.neglectSurgeTimer = 20;
    }
  }

  dispose(): void {
    this.abort.abort();
  }
}
