import { describe, expect, it } from "vitest";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Stamina } from "@/player/Stamina";
import {
  KRASUE_CATCH_RANGE,
  KRASUE_HUNT_HIDE_SECONDS,
  KrasueBrain,
} from "@/episodes/ep1/entities/KrasueBrain";
import { WardrobeBreath } from "@/episodes/ep1/act2/WardrobeBreath";
import { WalkerBrain } from "@/episodes/ep1/act2/WalkerBrain";
import { WARDROBES } from "@/episodes/ep1/data/walker";
import { RoamerBrain } from "@/episodes/ep1/act3/RoamerBrain";
import {
  ESCAPE_GHOST_SPAWN,
  EscapeBrain,
  inEscapeSanctuary,
  shouldStartEscape,
} from "@/episodes/ep1/act3/EscapeBrain";
import { heartbeatPulse, heavyPant } from "@/episodes/ep1/audio/SurvivalAudio";
import { rms, seededRandom } from "@/audio/synth";

describe("Episode 1 Sprint Stamina", () => {
  it("drains during continuous sprinting, enforces exhaustion recovery, and resets cleanly", () => {
    const s = new Stamina();
    let exhaustedFired = 0;
    const drainSeconds = Math.ceil(1 / s.config.drainPerSec) + 2;
    for (let i = 0; i < 60 * drainSeconds; i++) {
      const r = s.update(1 / 60, true, true, 0);
      if (r.justExhausted) {
        exhaustedFired++;
        break;
      }
    }
    expect(exhaustedFired).toBe(1);
    expect(s.exhausted).toBe(true);
    expect(s.level).toBeLessThan(s.config.recoverAt);
    // Cannot sprint again while exhausted
    expect(s.update(0.05, true, true, 0).sprinting).toBe(false);

    // Standing still catches breath and clears exhaustion
    let recovered = false;
    for (let i = 0; i < 60 * 4; i++) {
      if (s.update(1 / 60, false, false, 0).justRecovered) recovered = true;
    }
    expect(recovered).toBe(true);
    expect(s.exhausted).toBe(false);
    expect(s.update(0.05, true, true, 0).sprinting).toBe(true);

    s.reset();
    expect(s.level).toBe(1);
    expect(s.exhausted).toBe(false);
  });

  it("eases drain slightly under chase adrenaline", () => {
    const calm = new Stamina();
    const chased = new Stamina();
    for (let i = 0; i < 180; i++) {
      calm.update(1 / 60, true, true, 0);
      chased.update(1 / 60, true, true, 1);
    }
    expect(chased.level).toBeGreaterThan(calm.level);
  });
});

describe("Episode 1 Deadly Krasue Red-Light Pursuit", () => {
  it("hunts and catches an exposed player who refuses to shelter or douse the lamp", () => {
    const brain = new KrasueBrain();
    const eye = new Vector3(14, 1.58, 28);
    brain.startHunt(new Vector3(24, 2.5, 28));
    expect(brain.state).toBe("hunting");
    expect(brain.redness).toBe(1);
    expect(brain.hunts).toBe(1);

    for (let i = 0; i < 60 * 6 && brain.state === "hunting"; i++) {
      brain.update(1 / 60, eye, true, true, true, false);
    }
    expect(brain.state).toBe("caught");
    expect(brain.catches).toBe(1);
    expect(Vector3.Distance(brain.position, eye)).toBeLessThanOrEqual(KRASUE_CATCH_RANGE + 0.2);
  });

  it("breaks off a red hunt when Sora reaches roof shelter or crouches dark and still", () => {
    // 1. Roof shelter escape
    const roofBrain = new KrasueBrain();
    const eye = new Vector3(14, 1.58, 28);
    roofBrain.startHunt(new Vector3(24, 2.5, 28));
    roofBrain.update(0.05, eye, false, true, false, false);
    expect(roofBrain.state).toBe("retreating");
    expect(roofBrain.escapes).toBe(1);

    // 2. Kill lamp + look away + crouch still in the rain for sustained hide duration
    const darkBrain = new KrasueBrain();
    darkBrain.startHunt(new Vector3(28, 2.5, 28));
    for (
      let i = 0;
      i < Math.ceil(60 * (KRASUE_HUNT_HIDE_SECONDS + 0.5)) && darkBrain.state === "hunting";
      i++
    ) {
      darkBrain.update(1 / 60, eye, false, false, true, true);
    }
    expect(darkBrain.state).toBe("retreating");
    expect(darkBrain.escapes).toBe(1);
  });
});

describe("Episode 1 Wardrobe Breath-Hold & Walker Door-Check", () => {
  it("survives an inspection when holding breath, and exposes Sora on unheld breath or gasp", () => {
    const breath = new WardrobeBreath();
    let survived = false;
    // Hold breath for 3.9s while walker inspects slats -> safe
    for (let i = 0; i < 60 * 4; i++) {
      const r = breath.update(1 / 60, true, true, false);
      expect(r.discovered).toBe(false);
    }
    // Inspection ends -> relieved exhale
    if (breath.update(1 / 60, false, false, false).justSurvived) survived = true;
    expect(survived).toBe(true);

    // Failing to hold breath while ghost listens at slats -> discovered
    const loud = new WardrobeBreath();
    let found = false;
    for (let i = 0; i < 60 * 3; i++) {
      if (loud.update(1 / 60, false, true, false).discovered) found = true;
    }
    expect(found).toBe(true);

    // Holding past lung capacity -> involuntary gasp exposes Sora
    const overhold = new WardrobeBreath();
    let gasped = false;
    let gaspCaught = false;
    for (let i = 0; i < 60 * 8; i++) {
      const r = overhold.update(1 / 60, true, true, false);
      if (r.justGasped) gasped = true;
      if (r.discovered) gaspCaught = true;
    }
    expect(gasped).toBe(true);
    expect(gaspCaught).toBe(true);
  });

  it("inspects a nearby occupied wardrobe, resumes route when quiet, and catches when loud", () => {
    const h2 = WARDROBES[1]; // Kanha's room wardrobe
    const h2Front = h2.at.add(new Vector3(Math.sin(h2.yaw) * 1.1, 0, Math.cos(h2.yaw) * 1.1));
    const quiet = {
      feet: h2.at,
      concealed: true,
      quiet: true,
      wardrobe: { at: h2.at, front: h2Front },
    };
    const walker = new WalkerBrain();
    walker.start();
    // Place walker inside Kanha's room near H2
    walker.position.set(-5.3, 2.5, -25.15);
    walker.update(0.1, quiet);
    expect(walker.state).toBe("checking");

    // Advance until she reaches the slats and inspects
    for (let i = 0; i < 80 && !walker.inspectingWardrobe; i++) {
      walker.update(0.05, quiet);
    }
    expect(walker.inspectingWardrobe).toBe(true);

    // Quiet breath-hold -> survives and leaves inspection
    for (let i = 0; i < 120 && walker.state === "checking"; i++) {
      walker.update(0.05, quiet);
    }
    expect(walker.state).not.toBe("caught");
    expect(walker.state).not.toBe("checking");

    // Loud breath during inspection -> caught immediately!
    const loudWalker = new WalkerBrain();
    loudWalker.start();
    loudWalker.position.copyFrom(h2Front);
    loudWalker.beginWardrobeCheck(h2Front);
    loudWalker.update(0.1, quiet);
    expect(loudWalker.inspectingWardrobe).toBe(true);
    loudWalker.update(0.05, { ...quiet, quiet: false });
    expect(loudWalker.state).toBe("caught");
  });
});

describe("Episode 1 Under-House Roamer Surge & Act III Escape Run", () => {
  it("burst-floats in a surge when locking onto Sora's open lamp", () => {
    const roamer = new RoamerBrain();
    roamer.start();
    roamer.position.set(-2.5, 0, -28);
    roamer.update(0.1, new Vector3(2.5, 0, -28), true, true);
    expect(roamer.state).toBe("chasing");
    expect(roamer.chases).toBe(1);
    expect(roamer.surging).toBe(true);
  });

  it("pursues Sora from Sok's study downstairs and ends safely at the funeral altar", () => {
    expect(shouldStartEscape({ x: 0.4, y: 2.5, z: -25.0 })).toBe(true);
    expect(shouldStartEscape({ x: 4.0, y: 2.5, z: -27.0 })).toBe(false);
    expect(inEscapeSanctuary({ x: 0, y: 0, z: -14.5 })).toBe(true);
    expect(inEscapeSanctuary({ x: 0, y: 2.5, z: -14.5 })).toBe(false);

    // Stationary Sora in corridor gets caught
    const catchBrain = new EscapeBrain();
    catchBrain.start(ESCAPE_GHOST_SPAWN);
    const corridorSora = new Vector3(0, 2.5, -25.05);
    for (let i = 0; i < 60 * 5 && catchBrain.active; i++) {
      catchBrain.update(1 / 60, corridorSora);
    }
    expect(catchBrain.state).toBe("caught");

    // Reaching the funeral altar sanctuary downstairs wins the escape cleanly
    const winBrain = new EscapeBrain();
    winBrain.start(ESCAPE_GHOST_SPAWN);
    winBrain.update(0.5, new Vector3(0, 2.5, -18.0));
    expect(winBrain.active).toBe(true);
    winBrain.update(0.1, new Vector3(0, 0, -14.5));
    expect(winBrain.state).toBe("escaped");
  });
});

describe("Episode 1 Survival Physiology Audio DSP", () => {
  it("synthesizes finite, deterministic, peak-limited heartbeat and panting buffers", () => {
    const rate = 16000;
    const beat = heartbeatPulse(rate, seededRandom(4101));
    const pantIn = heavyPant(rate, seededRandom(4102), true);
    const pantOut = heavyPant(rate, seededRandom(4103), false);
    for (const buf of [beat, pantIn, pantOut]) {
      expect(buf.every(Number.isFinite)).toBe(true);
      expect(buf.every((s) => Math.abs(s) <= 0.9001)).toBe(true);
      expect(rms(buf)).toBeGreaterThan(0.01);
    }
    expect(beat).toEqual(heartbeatPulse(rate, seededRandom(4101)));
  });
});
