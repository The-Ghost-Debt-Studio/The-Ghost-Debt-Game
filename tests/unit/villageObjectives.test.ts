import { describe, expect, it } from "vitest";
import { Flags } from "@/core/Flags";
import { Inventory } from "@/systems/inventory/Inventory";
import { villageObjectives } from "@/episodes/ep1/act1/villageObjectives";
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

    // Three compound wards
    flags.set("ep1.puzzle.well.complete", true);
    flags.set("ep1.puzzle.ward.neakta", true);
    const wards = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 0,
    });
    expect(wards[1].done).toBe(true);
    expect(wards[2].done).toBe(false);
    expect(wards[3].done).toBe(false);

    // Stopped hall clock
    flags.set("ep1.puzzle.ward.stupas", true);
    flags.set("ep1.puzzle.ward.ruin", true);
    const clock = villageObjectives(flags, inventory, {
      lampBurning: true,
      lampOil: 0.8,
      incenseWarning: 0,
    });
    expect(clock[0].text).toContain("clock");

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

    it("sends her back to the coffin after the final notes, then to a burner", () => {
      const read = { "ep1.walker.complete": true, "ep1.journalB.read": true };
      expect(at(read).hint).toBe("guide.ep1.coffin");
      expect(at(read).lines).toHaveLength(2);
      const ash = { ...read, "ep1.portrait.awake": true };
      expect(at(ash, [], { incenseWarning: 3 }).lines).toHaveLength(3);
      expect(at(ash, [], { incenseWarning: 3 }).hint).toBe("guide.ep1.urgentIncense");
      expect(at(ash, ["incense"], { incenseWarning: 3 }).hint).toBe("guide.ep1.urgentIncenseHeld");
    });

    it("stays at the chest once its key is spent, until all three things are taken", () => {
      const open = {
        "ep1.thread.broken": true,
        "ep1.brassKey.assembled": true,
      };
      expect(at(open).hint).toBe("guide.ep1.chest");
      expect(at(open, ["bronze_token"]).hint).toBe("guide.ep1.chestRest");
      expect(at({ ...open, "ep1.ritual.ready": true }, ["bronze_token"]).hint).toBe(
        "guide.ep1.ritualPlace",
      );
    });
  });
});
