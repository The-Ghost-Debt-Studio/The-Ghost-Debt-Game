import type { Flags } from "@/core/Flags";
import type { Inventory } from "@/systems/inventory/Inventory";
import { t, type StringKey } from "@/data/strings";
import type { Objective } from "@/ui/html/StoryUi";
import { SLOTS } from "../data/betel";
import { CHANTHOU_FLAGS, chanthouStoryThreads } from "../data/chanthouPuzzle";
import { clueFlag } from "../data/chanthouClues";
import { WARD_STATIONS, solvedWardCount, type WardStationId } from "../data/villagePuzzles";
import { OLD_SHRINE_OPENED } from "../data/oldShrine";
import { SHRINE_GATE_OPENED, SHRINE_PAGE_TAKEN, SHRINE_SQUARE_SOLVED } from "../data/shrineRite";

export interface VillageUpkeepSnapshot {
  lampBurning: boolean;
  lampOil: number;
  incenseWarning: number;
  /** Seconds left before the corner incense burns out (when burning). */
  incenseSecondsLeft?: number;
  /** Seconds left in the 60 s grace window before vigil neglect sets in (when out). */
  incenseGraceLeft?: number;
  /** True while the Woman in White is actively watching the unguarded darkened coffin. */
  vigilGhostActive?: boolean;
  /** She is in the house now (the hallway walker). */
  walkerActive?: boolean;
}

/** Formats seconds into a crisp `M:SS` countdown for the HUD objective & hint list. */
export function formatIncenseCountdown(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/** The chest key is spent on the lock, so holding it alone does not mean the jars are done. */
export function chestStage(f: Flags, items: Inventory): boolean {
  return items.has("brass_key") || f.get("ep1.brassKey.assembled", false);
}

/** The token is taken but not the map or the slip: the burner will not have it yet. */
export function chestUnfinished(f: Flags, items: Inventory): boolean {
  return (
    items.has("bronze_token") &&
    !f.get("ep1.ritual.ready", false) &&
    !f.get("ep1.ritual.tokenPlaced", false)
  );
}

const WARD_KEYS: Record<WardStationId, StringKey> = {
  neakta: "objective.ep1.wardNeakta",
  stupas: "objective.ep1.wardStupas",
  ruin: "objective.ep1.wardRuin",
};

const BETEL_IDS = ["betel_tray", "betel", "areca", "lime", "candle", "incense"] as const;

/**
 * Pure Studio-style checkbox objectives derived from Episode 1 Village's durable
 * flags, inventory, and live lamp/incense upkeep state.
 */
export function villageObjectives(
  f: Flags,
  items: Inventory,
  upkeep: VillageUpkeepSnapshot,
): Objective[] {
  const yes = (key: string) => f.get(key, false);

  const withUpkeep = (lines: Objective[]): Objective[] => {
    if (
      yes("ep1.vigil.started") &&
      !yes("ep1.ritual.coffinRefused") &&
      !yes("ep1.ritual.tokenPlaced") &&
      !yes("ep1.seal1.broken") &&
      !yes("ep1.incense.scripted")
    ) {
      if (upkeep.vigilGhostActive) {
        const text =
          upkeep.incenseGraceLeft !== undefined && upkeep.incenseGraceLeft > 0
            ? t("objective.ep1.warnIncenseGhostTimer", {
                time: formatIncenseCountdown(upkeep.incenseGraceLeft),
              })
            : t("objective.ep1.warnIncenseGhost");
        return [...lines, { text, sub: true, urgent: true }];
      }
      if (upkeep.incenseWarning >= 3) {
        const text =
          upkeep.incenseGraceLeft !== undefined && upkeep.incenseGraceLeft > 0
            ? t("objective.ep1.warnIncenseOutTimer", {
                time: formatIncenseCountdown(upkeep.incenseGraceLeft),
              })
            : t("objective.ep1.warnIncense");
        return [...lines, { text, sub: true, urgent: true }];
      }
      if (upkeep.incenseWarning >= 2) {
        const text =
          upkeep.incenseSecondsLeft !== undefined
            ? t("objective.ep1.warnIncenseTimer", {
                time: formatIncenseCountdown(upkeep.incenseSecondsLeft),
              })
            : t("objective.ep1.warnIncense");
        return [...lines, { text, sub: true, urgent: true }];
      }
      if (upkeep.incenseWarning === 1 && upkeep.incenseSecondsLeft !== undefined) {
        return [
          ...lines,
          {
            text: t("objective.ep1.lowIncenseTimer", {
              time: formatIncenseCountdown(upkeep.incenseSecondsLeft),
            }),
            sub: true,
          },
        ];
      }
    }
    if (!yes("ep1.seal1.broken") && upkeep.lampOil > 0 && upkeep.lampOil < 0.25) {
      return [...lines, { text: t("objective.ep1.warnOil"), sub: true, urgent: true }];
    }
    return lines;
  };

  if (yes("ep1.complete")) return [{ text: t("objective.ep1.complete"), done: true }];

  if (
    yes("ep1.village.puzzlesActive") &&
    !yes("ep1.puzzle.gate.open") &&
    !yes("ep1.act2.started")
  ) {
    return withUpkeep([
      { text: t("objective.ep1.gate") },
      { text: t("objective.ep1.lightLamp"), sub: true, done: upkeep.lampBurning },
      { text: t("objective.ep1.clueNoodle"), sub: true, done: yes("ep1.clue.noodleCalendar") },
      { text: t("objective.ep1.clueBarber"), sub: true, done: yes("ep1.clue.barberKnocks") },
      { text: t("objective.ep1.clueMoto"), sub: true, done: yes("ep1.clue.motoLedger") },
      { text: t("objective.ep1.unlockGate"), sub: true, done: false },
      { text: t("objective.ep1.clueTailor"), sub: true, done: yes(CHANTHOU_FLAGS.tailorTaken) },
    ]);
  }

  if (yes("ep1.seal1.broken")) {
    if (
      yes("ep1.village.puzzlesActive") &&
      !yes(CHANTHOU_FLAGS.appeased) &&
      !yes("ep1.resolution.started")
    ) {
      // Before dawn there is only the well: what to lay there, the one stick, and her name.
      const hasSash = items.has("white_silk_sash") || yes(CHANTHOU_FLAGS.washSashTaken);
      const hasComb = items.has("wooden_comb") || yes(CHANTHOU_FLAGS.atticComb);
      const hasPin = items.has("servant_hairpin") || yes(CHANTHOU_FLAGS.atticDummyTaken);
      return [
        { text: t("objective.ep1.preDawn") },
        { text: t("objective.ep1.preDawnSash"), sub: true, done: hasSash },
        { text: t("objective.ep1.preDawnKeepsakes"), sub: true, done: hasComb && hasPin },
        { text: t("objective.ep1.preDawnIncense"), sub: true, done: false },
        { text: t("objective.ep1.preDawnName"), sub: true, done: false },
      ];
    }
    return [{ text: t("objective.ep1.dawn") }];
  }

  if (chestUnfinished(f, items))
    return withUpkeep([
      { text: t("objective.ep1.chest") },
      { text: t("objective.ep1.chestToken"), sub: true, done: true },
      { text: t("objective.ep1.chestRest"), sub: true, done: false },
    ]);

  if (items.has("bronze_token") || yes("ep1.ritual.tokenPlaced")) {
    const escaping =
      yes("ep1.escape.started") && !yes("ep1.escape.complete") && !yes("ep1.ritual.tokenPlaced");
    const refused = yes("ep1.ritual.coffinRefused") || yes("ep1.ritual.tokenPlaced");
    if (!refused) {
      return withUpkeep([
        { text: t("objective.ep1.ritual") },
        ...(escaping ? [{ text: t("objective.ep1.escape"), sub: true, urgent: true }] : []),
        { text: t("objective.ep1.ritualCoffin"), sub: true, done: false },
        { text: t("objective.ep1.ritualLight"), sub: true, done: false },
      ]);
    }
    return withUpkeep([
      { text: t("objective.ep1.ritual") },
      { text: t("objective.ep1.ritualCoffin"), sub: true, done: true },
      { text: t("objective.ep1.ritualPlace"), sub: true, done: yes("ep1.ritual.tokenPlaced") },
      ...(yes("ep1.ritual.tokenPlaced") && !yes("ep1.seal1.broken") && !items.has("blessed_matches")
        ? [{ text: t("objective.ep1.ritualSpare"), sub: true, urgent: true }]
        : []),
      { text: t("objective.ep1.ritualLight"), sub: true, done: yes("ep1.seal1.broken") },
    ]);
  }

  if (chestStage(f, items)) {
    return withUpkeep([
      { text: t("objective.ep1.chest") },
      { text: t("objective.ep1.chestPlanks"), sub: true, done: yes("ep1.chest.planksOpen") },
      {
        text: t("objective.ep1.chestToken"),
        sub: true,
        done: yes("ep1.chest.bronze_token.taken"),
      },
    ]);
  }

  if (yes("ep1.thread.broken") || yes("ep1.hunt.started")) {
    const pieces = ["brass_key_bow", "brass_key_shaft", "brass_key_bit"].filter((id) =>
      items.has(id),
    ).length;
    return withUpkeep([
      { text: t(pieces === 3 ? "objective.ep1.assembleKey" : "objective.ep1.jars") },
      {
        text: t(
          pieces === 2 && !items.has("brass_key_bit")
            ? "objective.ep1.jarPieceBarn"
            : "objective.ep1.jarPieces",
          { n: pieces },
        ),
        sub: true,
        done: pieces === 3,
      },
      {
        text: t("objective.ep1.barnKey"),
        sub: true,
        done: items.has("barn_gate_key") || yes("ep1.barnGate.open") || pieces === 3,
      },
      { text: t("objective.ep1.jarAssemble"), sub: true, done: false },
    ]);
  }

  // The circled girl in Sok's photo, then the hanger her dress came from: together they tell
  // Sora the woman in white is not Mom, so neither may be walked past unseen.
  const photoSeen = yes(clueFlag("photo"));
  const whoIsShe: Objective[] = yes("ep1.village.puzzlesActive")
    ? [
        { text: t("objective.ep1.circledPhoto"), sub: true, done: photoSeen },
        ...(photoSeen
          ? [{ text: t("objective.ep1.emptyHanger"), sub: true, done: yes(clueFlag("hanger")) }]
          : []),
      ]
    : [];

  // His notes send her back to the coffin: the portrait wakes there and the incense goes to ash.
  if (yes("ep1.journalB.read")) {
    const awake = yes("ep1.portrait.awake");
    const needsRelight = yes("ep1.incense.scripted") || upkeep.incenseWarning >= 2;
    const relight: Objective = {
      text: t("objective.ep1.coffinRelight"),
      sub: true,
      urgent: needsRelight,
      done: !needsRelight,
    };
    // In the village the thread holds while she leads Sora to her things, one at a time.
    if (awake && yes("ep1.village.puzzlesActive") && !yes(CHANTHOU_FLAGS.nameDiscovered)) {
      const sash = yes(CHANTHOU_FLAGS.washSashTaken);
      const box = yes(CHANTHOU_FLAGS.yaymeyBoxOpened);
      const stairs = yes(CHANTHOU_FLAGS.loomWebCleared);
      return withUpkeep([
        { text: t("objective.ep1.herThings") },
        ...(needsRelight ? [relight] : []),
        { text: t("objective.ep1.washSash"), sub: true, done: sash },
        ...(sash ? [{ text: t("objective.ep1.yaymeyBox"), sub: true, done: box }] : []),
        ...(box
          ? [
              {
                text: t("objective.ep1.loomShuttle"),
                sub: true,
                done: yes(CHANTHOU_FLAGS.loomShuttleSeen),
              },
              { text: t("objective.ep1.loomWeb"), sub: true, done: stairs },
            ]
          : []),
        ...(stairs
          ? [
              {
                text: t("objective.ep1.atticSearch"),
                sub: true,
                done: yes(CHANTHOU_FLAGS.atticDummyTaken) && yes(CHANTHOU_FLAGS.atticComb),
              },
            ]
          : []),
        ...(whoIsShe.every((step) => step.done) ? [] : whoIsShe),
      ]);
    }
    // After her trail Sora must walk back under the tent for the thread to snap.
    const backFromTrail =
      awake && yes("ep1.village.puzzlesActive") && yes(CHANTHOU_FLAGS.nameDiscovered);
    return [
      { text: t("objective.ep1.coffin") },
      { text: t("objective.ep1.coffinGo"), sub: true, done: awake && !backFromTrail },
      ...(awake ? [relight] : []),
    ];
  }

  if (yes("ep1.gramophone.heard") && !yes("ep1.walker.complete") && upkeep.walkerActive) {
    return withUpkeep([
      { text: t("objective.ep1.walker") },
      { text: t("objective.ep1.walkerHide"), sub: true, done: false },
    ]);
  }

  // She only comes once Sora is at the hall, on her way to the altar for the desk key.
  if (yes("ep1.gramophone.heard")) {
    return withUpkeep([
      { text: t("objective.ep1.desk") },
      {
        text: t("objective.ep1.deskKey"),
        sub: true,
        done: items.has("drawer_key") || yes("ep1.desk.keyTaken") || yes("ep1.desk.open"),
      },
      { text: t("objective.ep1.deskRead"), sub: true, done: yes("ep1.journalB.read") },
      ...whoIsShe,
    ]);
  }

  if (yes("ep1.act2.started")) {
    return withUpkeep([
      { text: t("objective.ep1.sokRoom") },
      { text: t("objective.ep1.sokJournal"), sub: true, done: yes("ep1.journal.found") },
      { text: t("objective.ep1.gramophone"), sub: true, done: yes("ep1.gramophone.heard") },
      ...whoIsShe,
    ]);
  }

  if (!yes("ep1.arrival.callComplete") && !yes("ep1.vigil.started")) {
    return withUpkeep([
      { text: t("objective.ep1.arrival") },
      { text: t("objective.ep1.readNote"), sub: true, done: yes("ep1.arrival.noteRead") },
      { text: t("objective.ep1.answerPhone"), sub: true, done: yes("ep1.arrival.callComplete") },
    ]);
  }

  if (!yes("ep1.arrival.matchesTaken") && yes("ep1.arrival.phoneFlow")) {
    return withUpkeep([
      { text: t("objective.ep1.blessedMatches") },
      {
        text: t("objective.ep1.takeBlessed"),
        sub: true,
        done: yes("ep1.arrival.matchesTaken"),
      },
    ]);
  }

  if (!yes("ep1.betel.done")) {
    const gathered = BETEL_IDS.filter(
      (id) =>
        items.has(id) ||
        (id === "betel_tray"
          ? yes("ep1.betel.trayPlaced")
          : SLOTS.some((s) => f.get<string>(`ep1.betel.slot.${s}`, "") === id)),
    ).length;
    return withUpkeep([
      { text: t("objective.ep1.betel") },
      { text: t("objective.ep1.studyDrawing"), sub: true, done: yes("ep1.betel.drawingSeen") },
      {
        text: t("objective.ep1.gatherBetel", { n: gathered }),
        sub: true,
        done: gathered === BETEL_IDS.length,
      },
      ...(yes("ep1.village.puzzlesActive")
        ? [
            {
              text: t("objective.ep1.tornDrawing"),
              sub: true,
              done: yes("ep1.betel.tornHalfFound"),
            },
          ]
        : []),
      { text: t("objective.ep1.arrangeTray"), sub: true, done: yes("ep1.betel.done") },
    ]);
  }

  if (yes("ep1.village.puzzlesActive") && !yes("ep1.puzzle.clock.solved")) {
    if (!yes("ep1.puzzle.well.complete")) {
      const hauled = yes("ep1.puzzle.well.hauled");
      const gotPendulum =
        items.has("clock_pendulum") ||
        yes("ep1.pickup.interact_well_pendulum") ||
        yes("ep1.puzzle.clock.pendulumFitted");
      const gotWater =
        items.has("well_water") ||
        yes("ep1.pickup.interact_well_water_bowl") ||
        yes("ep1.puzzle.ward.neakta");
      return withUpkeep([
        { text: t("objective.ep1.well") },
        {
          text: t("objective.ep1.wellWeight"),
          sub: true,
          done: items.has("well_weight") || yes("ep1.puzzle.well.weightAttached"),
        },
        {
          text: t("objective.ep1.wellHook"),
          sub: true,
          done: items.has("well_hook") || yes("ep1.puzzle.well.hookAttached"),
        },
        { text: t("objective.ep1.wellHaul"), sub: true, done: hauled },
        ...(hauled
          ? [
              { text: t("objective.ep1.wellPendulum"), sub: true, done: gotPendulum },
              { text: t("objective.ep1.wellWater"), sub: true, done: gotWater },
            ]
          : []),
      ]);
    }
    if (solvedWardCount(f) < WARD_STATIONS.length) {
      return withUpkeep([
        { text: t("objective.ep1.wards") },
        {
          text: t("objective.ep1.wardNote"),
          sub: true,
          done: yes("ep1.clue.wardGuideRead"),
        },
        ...WARD_STATIONS.map((station) => ({
          text: t(WARD_KEYS[station.id]),
          sub: true,
          done: yes(`ep1.puzzle.ward.${station.id}`),
        })),
      ]);
    }
    if (!yes(SHRINE_PAGE_TAKEN)) {
      return withUpkeep([
        { text: t("objective.ep1.forestShrine") },
        { text: t("objective.ep1.forestGate"), sub: true, done: yes(SHRINE_GATE_OPENED) },
        { text: t("objective.ep1.forestDoors"), sub: true, done: yes(OLD_SHRINE_OPENED) },
        { text: t("objective.ep1.forestCandles"), sub: true, done: yes(SHRINE_SQUARE_SOLVED) },
        { text: t("objective.ep1.forestPage"), sub: true, done: false },
      ]);
    }
    return withUpkeep([
      { text: t("objective.ep1.clock") },
      { text: t("objective.ep1.clockDial"), sub: true, done: yes("ep1.puzzle.clock.solved") },
    ]);
  }

  if (yes("ep1.village.puzzlesActive") && !yes(SHRINE_PAGE_TAKEN)) {
    return withUpkeep([
      { text: t("objective.ep1.forestShrine") },
      { text: t("objective.ep1.forestGate"), sub: true, done: yes(SHRINE_GATE_OPENED) },
      { text: t("objective.ep1.forestDoors"), sub: true, done: yes(OLD_SHRINE_OPENED) },
      { text: t("objective.ep1.forestCandles"), sub: true, done: yes(SHRINE_SQUARE_SOLVED) },
      { text: t("objective.ep1.forestPage"), sub: true, done: false },
    ]);
  }

  return withUpkeep([
    { text: t("objective.ep1.vigil") },
    { text: t("objective.ep1.vigilKeep"), sub: true, done: false },
  ]);
}

/**
 * The step checklist framed by Episode 1's two standing quests: Uncle Sok's debt (open from the
 * gate, named once his record is heard) and the woman in white (her five clues, then her name).
 * Quest titles stay visible in the minimal corner checklist so the player always knows why.
 */
export function villageQuestObjectives(
  f: Flags,
  items: Inventory,
  upkeep: VillageUpkeepSnapshot,
): Objective[] {
  const steps = villageObjectives(f, items, upkeep);
  const yes = (key: string) => f.get(key, false);
  if (!yes("ep1.village.puzzlesActive") || yes("ep1.complete")) return steps;

  const sealBroken = yes("ep1.seal1.broken");
  const tokenOpen = yes("ep1.puzzle.gate.open") || yes("ep1.act2.started");
  const main: Objective[] = tokenOpen
    ? [
        {
          text: t(
            sealBroken
              ? "objective.ep1.questTokenDone"
              : yes("ep1.gramophone.heard")
                ? "objective.ep1.questToken"
                : "objective.ep1.questSok",
          ),
          quest: true,
          done: sealBroken,
        },
      ]
    : [];

  const appeased = yes(CHANTHOU_FLAGS.appeased);
  const found = chanthouStoryThreads(f).filter((thread) => thread.found).length;
  const mystery: Objective = {
    text: appeased
      ? t("objective.ep1.questWhiteDone")
      : yes(CHANTHOU_FLAGS.nameDiscovered)
        ? t("objective.ep1.questName")
        : t("objective.ep1.questWhite", { n: found }),
    quest: true,
    done: appeased,
  };

  // Before dawn her farewell is the work left, and after the portrait beat she is leading
  // Sora to her things: either way her quest leads the list.
  const herTurn =
    (sealBroken && !appeased && !yes("ep1.resolution.started")) ||
    (yes("ep1.portrait.awake") &&
      !yes(CHANTHOU_FLAGS.nameDiscovered) &&
      !yes("ep1.thread.broken") &&
      !sealBroken);
  if (herTurn) return [...main, mystery, ...steps];
  return [...main, ...steps, mystery];
}
