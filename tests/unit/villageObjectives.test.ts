import { describe, expect, it } from "vitest";
import { Flags } from "@/core/Flags";
import { Inventory } from "@/systems/inventory/Inventory";
import { villageObjectives, villageQuestObjectives } from "@/episodes/ep1/act1/villageObjectives";
import { resolveVillageHint } from "@/episodes/ep1/act1/VillageHintGuide";

function makeState() {
  return { flags: new Flags(), inventory: new Inventory() };
}

describe("villageObjectives", () => {
  it("starts at the sealed roadside farm gate and ticks off lamp + shop clues", () => {
    const { flags, inventory } = makeState();
    flags.set("ep1.village.puzzlesActive", true);

    const initial = villageObjectives(flags, inventory, {
      lampBurning: false,
      lampOil: 1,
      incenseWarning: 0,
    });
    expect(initial[0].text).toContain("gate");
    expect(initial[1].done).toBe(false); // light lamp
    expect(initial[2].done).toBe(false); // noodle clue

    flags.set("ep1.clue.noodleCalendar", true);
    flags.set("ep1.clue.barberKnocks", true);
    const partial = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.9,
      incenseWarning: 0,
    });
    expect(partial[1].done).toBe(true);
    expect(partial[2].done).toBe(true);
    expect(partial[3].done).toBe(true);
    expect(partial[4].done).toBe(false);
  });

  it("advances cleanly through arrival, betel offering, well, wards, clock, Act II, and Act III", () => {
    const { flags, inventory } = makeState();
    flags.set("ep1.village.puzzlesActive", true);
    flags.set("ep1.puzzle.gate.open", true);

    // Arrival note & phone
    const arrival = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 0,
    });
    expect(arrival[0].text).toContain("instructions");
    expect(arrival[1].done).toBe(false);

    // Betel offering
    flags.set("ep1.arrival.callComplete", true);
    flags.set("ep1.arrival.matchesTaken", true);
    flags.set("ep1.betel.drawingSeen", true);
    inventory.add("betel_tray");
    inventory.add("betel");
    const betel = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 0,
    });
    expect(betel[1].done).toBe(true); // drawing seen
    expect(betel[2].text).toContain("2 / 6");

    // Brick well
    flags.set("ep1.betel.done", true);
    inventory.add("well_weight");
    const well = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 0,
    });
    expect(well[0].text).toContain("well");
    expect(well[1].done).toBe(true);
    expect(well[2].done).toBe(false);

    // Hauled well -> physical pendulum & bowl of well water appear on the rim to collect
    flags.set("ep1.puzzle.well.weightAttached", true);
    flags.set("ep1.puzzle.well.hookAttached", true);
    flags.set("ep1.puzzle.well.hauled", true);
    const wellHauled = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 0,
    });
    expect(wellHauled[3].done).toBe(true); // haul done
    expect(wellHauled[4].done).toBe(false); // pendulum not taken yet
    expect(wellHauled[5].done).toBe(false); // water bowl not taken yet
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: true, lampOil: 0.8, incenseWarning: 0 })
        .key,
    ).toBe("guide.ep1.wellCollect");
    inventory.add("clock_pendulum");
    const wellPartialCollect = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 0,
    });
    expect(wellPartialCollect[4].done).toBe(true);
    expect(wellPartialCollect[5].done).toBe(false);

    // Three compound wards (starts with monks' ward offering note, without spoiling H-key hints)
    flags.set("ep1.puzzle.well.complete", true);
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: true, lampOil: 0.8, incenseWarning: 0 })
        .key,
    ).toBe("guide.ep1.wardNote");
    flags.set("ep1.clue.wardGuideRead", true);
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: true, lampOil: 0.8, incenseWarning: 0 })
        .key,
    ).toBe("guide.ep1.wardNeakta");
    flags.set("ep1.puzzle.ward.neakta", true);
    const wards = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 0,
    });
    expect(wards[1].done).toBe(true); // monks' ward note read
    expect(wards[2].done).toBe(true); // neak ta ward
    expect(wards[3].done).toBe(false); // stupas ward
    expect(wards[4].done).toBe(false); // ruin ward
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: true, lampOil: 0.8, incenseWarning: 0 })
        .key,
    ).toBe("guide.ep1.wardStupas");

    // After the three yard shrines, objectives advance directly to the hall clock.
    flags.set("ep1.puzzle.ward.stupas", true);
    flags.set("ep1.puzzle.ward.ruin", true);
    const clock = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 0,
    });
    expect(clock[0].text).toContain("clock");
    expect(clock.map((o) => o.text).join(" ")).not.toContain("Yay Mey");
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: true, lampOil: 0.8, incenseWarning: 0 })
        .key,
    ).toBe("guide.ep1.clock");

    // Solving the hall clock advances cleanly to keeping the midnight vigil (forest shrine waits for Act III).
    flags.set("ep1.puzzle.clock.solved", true);
    expect(
      villageObjectives(flags, inventory, { lampBurning: true, lampOil: 0.8, incenseWarning: 0 })[0]
        .text,
    ).toContain("watch");
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: true, lampOil: 0.8, incenseWarning: 0 })
        .key,
    ).toBe("guide.ep1.vigil");

    // Act III water jars -> assemble key
    flags.set("ep1.puzzle.clock.solved", true);
    flags.set("ep1.act2.started", true);
    flags.set("ep1.thread.broken", true);
    inventory.add("brass_key_bow");
    inventory.add("brass_key_shaft");
    inventory.add("brass_key_bit");
    const jars = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 0,
    });
    expect(jars[1].text).toContain("3 / 3");
    expect(jars[1].done).toBe(true);

    // Pre-dawn needs only the well: her sash, her comb and hairpin, one stick, her name.
    flags.set("ep1.seal1.broken", true);
    const preDawn = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 0,
    });
    expect(preDawn.map((o) => o.text)).toEqual([
      "Before dawn · Go to the brick well",
      "Her silk sash",
      "Her comb and hairpin",
      "One incense stick at the well",
      "Say her name",
    ]);
    expect(preDawn.slice(1).every((o) => o.sub && !o.done)).toBe(true);
    // A save from before the trail still points to what is missing, in order.
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: true, lampOil: 0.8, incenseWarning: 0 })
        .key,
    ).toBe("guide.ep1.washSash");

    flags.set("ep1.chanthou.washSash", true);
    inventory.add("white_silk_sash");
    flags.set("ep1.chanthou.loomShuttle", true);
    flags.set("ep1.chanthou.loomWebCleared", true);
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: true, lampOil: 0.8, incenseWarning: 0 })
        .key,
    ).toBe("guide.ep1.atticDummy");

    flags.set("ep1.chanthou.atticDummy", true);
    inventory.add("servant_hairpin");
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: true, lampOil: 0.8, incenseWarning: 0 })
        .key,
    ).toBe("guide.ep1.atticTrunk");

    flags.set("ep1.clue.comb", true);
    inventory.add("wooden_comb");
    const preDawnReady = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 0,
    });
    expect(preDawnReady[1].done).toBe(true);
    expect(preDawnReady[2].done).toBe(true);
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: true, lampOil: 0.8, incenseWarning: 0 })
        .key,
    ).toBe("guide.ep1.wellMemorial");

    // Once honored at the well, objective advances cleanly to Dawn
    flags.set("ep1.chanthou.appeased", true);
    const dawnObj = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 0,
    });
    expect(dawnObj[0].text.toLowerCase()).toContain("dawn");
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: true, lampOil: 0.8, incenseWarning: 0 })
        .key,
    ).toBe("guide.ep1.dawn");
  });

  it("appends urgent upkeep warnings when corner incense is dying or lamp oil is low", () => {
    const { flags, inventory } = makeState();
    flags.set("ep1.puzzle.gate.open", true);
    flags.set("ep1.vigil.started", true);
    flags.set("ep1.betel.done", true);

    const lowIncense = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 2,
    });
    expect(lowIncense.at(-1)?.urgent).toBe(true);
    expect(lowIncense.at(-1)?.text.toLowerCase()).toContain("incense");

    const lowOil = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.15,
      incenseWarning: 0,
    });
    expect(lowOil.at(-1)?.urgent).toBe(true);
    expect(lowOil.at(-1)?.text.toLowerCase()).toContain("oil");
  });

  it("resolves specific actionable hints for every stage including missing betel items and urgent upkeep", () => {
    const { flags, inventory } = makeState();
    flags.set("ep1.village.puzzlesActive", true);

    // Unlit lamp with matches -> prompts F
    inventory.add("matches", 5);
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: false, lampOil: 1, incenseWarning: 0 })
        .key,
    ).toBe("guide.ep1.lightLamp");

    // Zero matches after reaching the farmstead -> points to upstairs kitchen drawer
    flags.set("ep1.puzzle.gate.open", true);
    flags.set("ep1.arrival.road", true);
    inventory.remove("matches", 5);
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: false, lampOil: 1, incenseWarning: 0 })
        .key,
    ).toBe("guide.ep1.urgentMatches");

    // Betel offering stage -> names exact missing items & rooms
    inventory.add("matches", 5);
    flags.set("ep1.arrival.callComplete", true);
    flags.set("ep1.arrival.matchesTaken", true);
    flags.set("ep1.betel.drawingSeen", true);
    inventory.add("betel_tray");
    const betelHint = resolveVillageHint(flags, inventory, {
      lampBurning: true,
      lampOil: 0.9,
      incenseWarning: 0,
    });
    expect(betelHint.key).toBe("guide.ep1.betelMissing");
    expect(String(betelHint.params?.items)).toContain("kitchen");

    // Urgent dying corner incense overrides normal stage hint
    flags.set("ep1.vigil.started", true);
    expect(
      resolveVillageHint(flags, inventory, { lampBurning: true, lampOil: 0.9, incenseWarning: 2 })
        .key,
    ).toBe("guide.ep1.urgentIncense");
  });

  describe("steps that used to point at the wrong thing", () => {
    const calm = { lampBurning: true, lampOil: 0.9, incenseWarning: 0 };
    const act2 = {
      "ep1.village.puzzlesActive": true,
      "ep1.puzzle.gate.open": true,
      "ep1.vigil.started": true,
      "ep1.act2.started": true,
      "ep1.gramophone.heard": true,
    };
    const at = (flagsOn: Record<string, boolean>, ids: string[] = [], upkeep = {}) => {
      const flags = new Flags();
      const items = new Inventory();
      flags.load({ ...act2, ...flagsOn });
      for (const id of ids) items.add(id);
      const now = { ...calm, ...upkeep };
      return {
        lines: villageObjectives(flags, items, now).map((o) => o.text),
        hint: resolveVillageHint(flags, items, now).key,
      };
    };

    it("sends Sora to the altar after the recording, and to a wardrobe once she is hunted", () => {
      expect(at({}).hint).toBe("guide.ep1.deskKey");
      const hunted = at({}, [], { walkerActive: true, incenseWarning: 3 });
      expect(hunted.hint).toBe("guide.ep1.walker");
      expect(hunted.lines.join()).toContain("Space");
    });

    it("points to the circled girl in Sok's photo, then the empty hanger, until both are seen", () => {
      const photo = "Photo on Sok’s desk: who is circled in red?";
      const hanger = "Look inside Mother’s wardrobe";
      expect(at({ "ep1.gramophone.heard": false }).lines).toContain(photo);
      expect(at({}).lines).toContain(photo);
      expect(at({}).lines).not.toContain(hanger);
      expect(at({ "ep1.clue.photo": true }).lines).toContain(hanger);
      // Walked past: still listed once the story has moved on to her things.
      const later = {
        "ep1.walker.complete": true,
        "ep1.journalB.read": true,
        "ep1.portrait.awake": true,
      };
      expect(at(later).lines.at(-1)).toBe(photo);
      const seen = { ...later, "ep1.clue.photo": true, "ep1.clue.hanger": true };
      expect(at(seen).lines).not.toContain(photo);
    });

    it("sends her back to the coffin after the final notes, then to a burner", () => {
      const read = { "ep1.walker.complete": true, "ep1.journalB.read": true };
      expect(at(read).hint).toBe("guide.ep1.coffin");
      expect(at(read).lines).toHaveLength(2);
      const ash = { ...read, "ep1.portrait.awake": true, "ep1.incense.scripted": true };
      expect(at(ash, [], { incenseWarning: 3 }).hint).toBe("guide.ep1.urgentIncense");
      expect(at(ash, ["incense"], { incenseWarning: 3 }).hint).toBe("guide.ep1.urgentIncenseHeld");

      // Even under a CALM notebook snapshot (incenseWarning: 0), scripted ash must NOT tick done early!
      const scriptedFlags = new Flags();
      scriptedFlags.load({ ...act2, ...ash });
      const scriptedTasks = villageObjectives(scriptedFlags, new Inventory(), calm);
      expect(scriptedTasks[0].text).toBe("Follow what she left for you");
      expect(scriptedTasks[1].done).toBe(false);
      expect(scriptedTasks[1].urgent).toBe(true);
      // Outside the village the portrait beat is still just the coffin and a burner.
      const plain = new Flags();
      plain.load({ ...act2, ...ash, "ep1.village.puzzlesActive": false });
      expect(villageObjectives(plain, new Inventory(), calm)).toHaveLength(3);
    });

    it("lets her lead Sora to her things at the portrait beat, one at a time", () => {
      const beat = {
        "ep1.walker.complete": true,
        "ep1.journalB.read": true,
        "ep1.portrait.awake": true,
        "ep1.clue.photo": true,
        "ep1.clue.hanger": true,
      };
      expect(at(beat).lines).toEqual([
        "Follow what she left for you",
        "The white bundle beside Uncle Sok’s coffin",
      ]);
      expect(at(beat).hint).toBe("guide.ep1.washSash");
      const sash = { ...beat, "ep1.chanthou.washSash": true };
      expect(at(sash).lines).toHaveLength(3);
      expect(at(sash).hint).toBe("guide.ep1.yaymeyBox");
      const box = { ...sash, "ep1.chanthou.yaymeyBox": true };
      expect(at(box).hint).toBe("guide.ep1.loomShuttle");
      const stairs = {
        ...box,
        "ep1.chanthou.loomShuttle": true,
        "ep1.chanthou.loomWebCleared": true,
      };
      expect(at(stairs).lines).toContain("Find her comb and hairpin in the attic");
      expect(at(stairs).hint).toBe("guide.ep1.atticDummy");
      expect(at({ ...stairs, "ep1.chanthou.atticDummy": true }).hint).toBe("guide.ep1.atticTrunk");
      // Once Sora remembers her, the coffin waits for the thread to snap.
      const named = {
        ...stairs,
        "ep1.chanthou.atticDummy": true,
        "ep1.clue.comb": true,
        "ep1.chanthou.nameDiscovered": true,
      };
      expect(at(named).hint).toBe("guide.ep1.coffin");
      expect(at(named).lines[0]).toBe("Go back to the coffin");
      // The walk back is still to do: the thread only snaps under the tent.
      const flags = new Flags();
      flags.load({ ...act2, ...named });
      const back = villageObjectives(flags, new Inventory(), calm);
      expect(back[1]).toMatchObject({ text: "Go back to the coffin downstairs", done: false });
    });

    it("stays at the chest once its key is spent, until all three things are taken", () => {
      const open = {
        "ep1.thread.broken": true,
        "ep1.brassKey.assembled": true,
      };
      expect(at(open).hint).toBe("guide.ep1.chest");
      expect(at(open, ["bronze_token"]).hint).toBe("guide.ep1.chestRest");
      expect(at({ ...open, "ep1.ritual.ready": true }, ["bronze_token"]).hint).toBe(
        "guide.ep1.ritualCoffin",
      );
      expect(
        at({ ...open, "ep1.ritual.ready": true, "ep1.ritual.coffinRefused": true }, [
          "bronze_token",
        ]).lines[0],
      ).toContain("forest shrine");
      expect(
        at({ ...open, "ep1.ritual.ready": true, "ep1.ritual.coffinRefused": true }, [
          "bronze_token",
        ]).hint,
      ).toBe("guide.ep1.forestGate");
      expect(
        at(
          {
            ...open,
            "ep1.ritual.ready": true,
            "ep1.ritual.coffinRefused": true,
            "ep1.shrineGate.opened": true,
          },
          ["bronze_token"],
        ).hint,
      ).toBe("guide.ep1.forestDoors");
      expect(
        at(
          {
            ...open,
            "ep1.ritual.ready": true,
            "ep1.ritual.coffinRefused": true,
            "ep1.shrineGate.opened": true,
            "ep1.oldShrine.opened": true,
          },
          ["bronze_token"],
        ).hint,
      ).toBe("guide.ep1.forestCandles");
      expect(
        at(
          {
            ...open,
            "ep1.ritual.ready": true,
            "ep1.ritual.coffinRefused": true,
            "ep1.shrineGate.opened": true,
            "ep1.oldShrine.opened": true,
            "ep1.shrineRite.solved": true,
          },
          ["bronze_token"],
        ).hint,
      ).toBe("guide.ep1.forestPage");
      expect(
        at(
          {
            ...open,
            "ep1.ritual.ready": true,
            "ep1.ritual.coffinRefused": true,
            "ep1.shrineRite.page": true,
          },
          ["bronze_token"],
        ).hint,
      ).toBe("guide.ep1.ritualPlace");
      // Once the coffin burner refuses, incense upkeep stops interrupting the forest climax walk.
      expect(
        at(
          {
            ...open,
            "ep1.ritual.ready": true,
            "ep1.ritual.coffinRefused": true,
            "ep1.shrineRite.page": true,
          },
          ["bronze_token"],
          { incenseWarning: 3 },
        ).hint,
      ).toBe("guide.ep1.ritualPlace");
      expect(
        at({ ...open, "ep1.ritual.ready": true, "ep1.ritual.tokenPlaced": true }, [
          "bronze_token",
          "blessed_matches",
        ]).hint,
      ).toBe("guide.ep1.ritualLight");
      expect(
        at({ ...open, "ep1.ritual.ready": true, "ep1.ritual.tokenPlaced": true }, ["bronze_token"])
          .hint,
      ).toBe("guide.ep1.ritualSpare");
    });
  });
});

describe("villageQuestObjectives", () => {
  const upkeep = { lampBurning: true, lampOil: 0.8, incenseWarning: 0 };
  const quests = (lines: ReturnType<typeof villageQuestObjectives>) =>
    lines.filter((l) => l.quest).map((l) => ({ text: l.text, done: !!l.done }));

  it("frames the steps with Uncle Sok's debt and the woman in white", () => {
    const { flags, inventory } = makeState();
    flags.set("ep1.village.puzzlesActive", true);
    // On the road only her quest is open; the debt opens at the gate.
    expect(quests(villageQuestObjectives(flags, inventory, upkeep))).toEqual([
      { text: "Who is the woman in white? · 0/5", done: false },
    ]);

    flags.set("ep1.puzzle.gate.open", true);
    flags.set("ep1.chanthou.tailor", true);
    const gate = villageQuestObjectives(flags, inventory, upkeep);
    expect(gate[0]).toMatchObject({ text: "Find out what Uncle Sok broke", quest: true });
    expect(gate[gate.length - 1]).toMatchObject({ text: "Who is the woman in white? · 1/5" });

    flags.set("ep1.gramophone.heard", true);
    expect(villageQuestObjectives(flags, inventory, upkeep)[0].text).toBe(
      "Burn the Bronze Token before 3:00",
    );
  });

  it("puts her quest first while she leads Sora to her things", () => {
    const { flags, inventory } = makeState();
    flags.set("ep1.village.puzzlesActive", true);
    flags.set("ep1.puzzle.gate.open", true);
    flags.set("ep1.act2.started", true);
    flags.set("ep1.gramophone.heard", true);
    flags.set("ep1.journalB.read", true);
    flags.set("ep1.portrait.awake", true);
    const trail = villageQuestObjectives(flags, inventory, upkeep);
    expect(trail[0].text).toBe("Burn the Bronze Token before 3:00");
    expect(trail[1]).toMatchObject({ quest: true });
    expect(trail[1].text).toMatch(/woman in white/);
    expect(trail[2].text).toBe("Follow what she left for you");
  });

  it("puts her farewell first before dawn and closes both quests at rest", () => {
    const { flags, inventory } = makeState();
    flags.set("ep1.village.puzzlesActive", true);
    flags.set("ep1.puzzle.gate.open", true);
    flags.set("ep1.seal1.broken", true);
    flags.set("ep1.chanthou.nameDiscovered", true);
    const preDawn = villageQuestObjectives(flags, inventory, upkeep);
    expect(quests(preDawn)).toEqual([
      { text: "Burn the Bronze Token", done: true },
      { text: "Give her back her name", done: false },
    ]);
    expect(preDawn[1].quest).toBe(true);
    expect(preDawn.slice(2).some((l) => l.sub)).toBe(true);

    flags.set("ep1.chanthou.appeased", true);
    expect(quests(villageQuestObjectives(flags, inventory, upkeep))).toEqual([
      { text: "Burn the Bronze Token", done: true },
      { text: "Chanthou is at rest", done: true },
    ]);
  });
});
