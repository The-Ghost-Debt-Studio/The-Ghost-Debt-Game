import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { describe, expect, it } from "vitest";
import { Flags } from "@/core/Flags";
import { Inventory } from "@/systems/inventory/Inventory";
import { Upkeep } from "@/systems/upkeep/Upkeep";
import { formatIncenseCountdown, villageObjectives } from "@/episodes/ep1/act1/villageObjectives";
import { resolveVillageHint } from "@/episodes/ep1/act1/VillageHintGuide";
import {
  VIGIL_GHOST_HOME,
  VIGIL_GHOST_VANISH_BACK,
  VigilGhostBrain,
} from "@/episodes/ep1/village/VigilGhostBrain";

function step(
  brain: VigilGhostBrain,
  seconds: number,
  input: Parameters<VigilGhostBrain["update"]>[1],
  dt = 1 / 30,
): void {
  for (let elapsed = 0; elapsed < seconds; elapsed += dt) {
    brain.update(Math.min(dt, seconds - elapsed), input);
  }
}

describe("VigilGhostBrain (Version B dying-incense stealth & smooth scary vanish)", () => {
  const nearLit = {
    feet: new Vector3(-2.4, 0, -13.5),
    speed: 1.5,
    lampLit: true,
    crouched: false,
    hiding: false,
    hasSight: true,
  };
  const nearDarkStill = {
    feet: new Vector3(-2.4, 0, -13.5),
    speed: 0,
    lampLit: false,
    crouched: true,
    hiding: false,
    hasSight: true,
  };

  it("condenses smoothly into watching, warns on a lit lamp, and drifts aside when Sora douses F in time", () => {
    const brain = new VigilGhostBrain();
    expect(brain.state).toBe("idle");
    expect(brain.summon()).toBe(true);
    expect(brain.state).toBe("appearing");

    step(brain, 0.9, nearDarkStill);
    expect(brain.presence).toBeGreaterThan(0.2);
    expect(brain.presence).toBeLessThan(0.8);

    step(brain, 1.2, nearDarkStill);
    expect(brain.state).toBe("watching");
    expect(brain.presence).toBeCloseTo(1, 2);

    // Lamp OFF and crouched outside arm's reach stays undetected
    step(brain, 1.5, nearDarkStill);
    expect(brain.state).toBe("watching");

    // Turning lamp ON inside sight draws her slow head-turn warning
    brain.update(0.05, nearLit);
    expect(brain.state).toBe("turning");
    expect(brain.staringAtPlayer).toBe(true);

    // Killing the lamp (F) during the warning calms her into a translucent drifting window
    step(brain, 0.5, nearDarkStill);
    expect(brain.state).toBe("drifting");

    step(brain, 1.5, nearDarkStill);
    expect(brain.presence).toBeLessThan(0.4);
  });

  it("advances and catches Sora if she keeps her lamp burning past the warning, then recovers cleanly", () => {
    const brain = new VigilGhostBrain();
    brain.summon();
    step(brain, 2.0, nearDarkStill);
    expect(brain.state).toBe("watching");

    brain.update(0.05, nearLit);
    expect(brain.state).toBe("turning");

    // Ignore warning with bright lamp on -> enters advancing pursuit
    step(brain, 2.4, nearLit);
    expect(brain.state).toBe("advancing");
    expect(brain.danger).toBeGreaterThan(0.75);

    // Standing right in front of her lets her glide in and catch Sora
    step(brain, 2.5, { ...nearLit, feet: new Vector3(-2.6, 0, -16.5) });
    expect(brain.state).toBe("caught");

    // Recovery puts her back in a drifting stealth breather (no spawn trap)
    brain.afterCatch();
    expect(brain.state).toBe("drifting");
  });

  it("glides backward while staring at Sora and smoothly dissolves to zero when banished by fresh incense", () => {
    const brain = new VigilGhostBrain();
    brain.summon();
    step(brain, 2.0, nearDarkStill);
    expect(brain.state).toBe("watching");

    expect(brain.banish()).toBe(true);
    expect(brain.state).toBe("vanishing");
    expect(brain.staringAtPlayer).toBe(true);
    expect(brain.shudder).toBeGreaterThan(0.8);

    // Mid-vanish: partially translucent, gliding backward toward the stilt shadows
    step(brain, 1.35, nearDarkStill);
    expect(brain.state).toBe("vanishing");
    expect(brain.presence).toBeGreaterThan(0.1);
    expect(brain.presence).toBeLessThan(0.7);
    expect(brain.position.z).toBeLessThan(VIGIL_GHOST_HOME.z - 0.5);

    // Vanish completes cleanly to idle (0 presence, 0 light) near the dark stilt shadow
    step(brain, 1.4, nearDarkStill);
    expect(brain.state).toBe("idle");
    expect(brain.presence).toBe(0);
    expect(brain.lightLevel).toBe(0);
    expect(VIGIL_GHOST_VANISH_BACK.z).toBeLessThan(VIGIL_GHOST_HOME.z);
  });

  it("grants brief match-strike grace so lighting a corner pot isn't interrupted mid-strike", () => {
    const brain = new VigilGhostBrain();
    brain.summon();
    step(brain, 2.0, nearDarkStill);
    brain.noteMatchStrike();
    step(brain, 0.5, nearLit);
    expect(brain.state).toBe("watching");
  });
});

describe("Dying corner incense countdown in objectives & hint list", () => {
  it("formats M:SS countdown cleanly and tracks Upkeep.remainingSeconds", () => {
    expect(formatIncenseCountdown(165)).toBe("2:45");
    expect(formatIncenseCountdown(61)).toBe("1:01");
    expect(formatIncenseCountdown(8.2)).toBe("0:09");
    expect(formatIncenseCountdown(0)).toBe("0:00");

    const upkeep = new Upkeep("incense", { duration: 660, warnings: [0.25, 0.1] });
    upkeep.update(600);
    expect(upkeep.remainingSeconds).toBe(60);
    expect(upkeep.warning).toBe(2);
  });

  it("shows live countdowns in villageObjectives and vigil-ghost stealth hints in resolveVillageHint", () => {
    const flags = new Flags();
    const items = new Inventory();
    flags.set("ep1.puzzle.gate.open", true);
    flags.set("ep1.vigil.started", true);
    flags.set("ep1.betel.done", true);

    // Stage 1: calm low-incense countdown
    const low = villageObjectives(flags, items, {
      lampBurning: true,
      lampOil: 0.9,
      incenseWarning: 1,
      incenseSecondsLeft: 142,
    });
    expect(low.at(-1)?.text).toContain("2:22");
    expect(low.at(-1)?.urgent).toBeFalsy();

    // Stage 2: urgent dying countdown in both objective list and H-key hint guide
    const dying = villageObjectives(flags, items, {
      lampBurning: true,
      lampOil: 0.9,
      incenseWarning: 2,
      incenseSecondsLeft: 47,
    });
    expect(dying.at(-1)?.text).toContain("0:47");
    expect(dying.at(-1)?.urgent).toBe(true);

    const dyingHint = resolveVillageHint(flags, items, {
      lampBurning: true,
      lampOil: 0.9,
      incenseWarning: 2,
      incenseSecondsLeft: 47,
    });
    expect(dyingHint.key).toBe("guide.ep1.urgentIncenseTimer");
    expect(dyingHint.params?.time).toBe("0:47");

    // Stage 3 + active Vigil Ghost: F-lamp warning + grace countdown in objective & stealth H-hint
    const ghostObj = villageObjectives(flags, items, {
      lampBurning: true,
      lampOil: 0.9,
      incenseWarning: 3,
      incenseSecondsLeft: 0,
      incenseGraceLeft: 38,
      vigilGhostActive: true,
    });
    expect(ghostObj.at(-1)?.text).toContain("0:38");
    expect(ghostObj.at(-1)?.text).toContain("F");
    expect(ghostObj.at(-1)?.urgent).toBe(true);

    const ghostHint = resolveVillageHint(flags, items, {
      lampBurning: true,
      lampOil: 0.9,
      incenseWarning: 3,
      incenseGraceLeft: 38,
      vigilGhostActive: true,
    });
    expect(ghostHint.key).toBe("guide.ep1.vigilGhost");

    items.add("incense");
    const ghostHeldHint = resolveVillageHint(flags, items, {
      lampBurning: true,
      lampOil: 0.9,
      incenseWarning: 3,
      incenseGraceLeft: 38,
      vigilGhostActive: true,
    });
    expect(ghostHeldHint.key).toBe("guide.ep1.vigilGhostHeld");
  });
});
