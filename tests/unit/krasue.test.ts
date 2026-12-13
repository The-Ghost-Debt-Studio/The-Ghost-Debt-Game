import { describe, expect, it } from "vitest";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  KRASUE_FIRST_WAIT,
  KRASUE_HUNT_HIDE_SECONDS,
  KRASUE_PASS_RANGE,
  KrasueBrain,
} from "@/episodes/ep1/entities/KrasueBrain";
import {
  KRASUE_BARN_AMBUSH,
  KRASUE_PADDY_PATHS,
  KRASUE_PATH_BLOCKADE,
  exposedToPaddies,
  inBarnAmbushZone,
  inKrasueTerritory,
  inPathBlockadeZone,
} from "@/episodes/ep1/data/krasue";
import {
  MAW,
  krasueBurst,
  krasueDriven,
  krasueFeeding,
  krasueLament,
  krasueMaw,
  krasueShriek,
  krasueSnarl,
  krasueSniff,
  krasueSting,
} from "@/audio/sounds/krasueSounds";
import { rms, seededRandom } from "@/audio/synth";

function tick(
  brain: KrasueBrain,
  seconds: number,
  eye: Vector3,
  looking = false,
  lampOpen = false,
  exposed = true,
  hiddenInDark = false,
): void {
  for (let i = 0; i < Math.ceil(seconds * 60); i++) {
    brain.update(1 / 60, eye, looking, lampOpen, exposed, hiddenInDark);
  }
}

describe("Krasue rice-field exposure", () => {
  it("treats the road, paddies, and open yard as exposed while sheltering indoors", () => {
    expect(exposedToPaddies({ x: 0, y: 0, z: 32 })).toBe(true);
    expect(exposedToPaddies({ x: 18, y: 0, z: 22 })).toBe(true);
    expect(exposedToPaddies({ x: 0, y: 2.5, z: -15 })).toBe(false);
    expect(exposedToPaddies({ x: 24, y: 0, z: -18 })).toBe(false);
    expect(exposedToPaddies({ x: -24, y: 0, z: -22 })).toBe(false);
    // Right-time territory gating: stays away while Sora is on the village road before the gate opens.
    expect(inKrasueTerritory({ x: 0, y: 0, z: 50 }, false)).toBe(false);
    expect(inKrasueTerritory({ x: 0, y: 0, z: 32 }, false)).toBe(false);
    expect(inKrasueTerritory({ x: 0, y: 0, z: 32 }, true)).toBe(true);
    expect(inKrasueTerritory({ x: 0, y: 2.5, z: -15 }, true)).toBe(false);
    // Every calm paddy flight route starts emerald-green (no attack until disturbed).
    for (const path of KRASUE_PADDY_PATHS) expect(path.baseRedness).toBe(0);
  });
});

describe("Rice-Field Krasue brain", () => {
  it("stays dormant until the sighting wait expires, then drifts over the rice paddies", () => {
    const brain = new KrasueBrain();
    const roadEye = new Vector3(0, 1.58, 32);
    expect(brain.state).toBe("dormant");
    expect(brain.hidden).toBe(true);

    tick(brain, KRASUE_FIRST_WAIT - 1, roadEye, false, false, true);
    expect(brain.state).toBe("dormant");

    tick(brain, 2, roadEye, false, false, true);
    expect(brain.state).toBe("drifting");
    expect(brain.hidden).toBe(false);
    expect(brain.sightings).toBe(1);
    expect(brain.redness).toBeCloseTo(KRASUE_PADDY_PATHS[0].baseRedness, 1);
  });

  it("shifts emerald-green to blood-red when Sora holds an open lamp nearby, and calms when doused", () => {
    const brain = new KrasueBrain();
    brain.summon(0); // west_paddies_green (baseRedness 0)
    // Stand near the first waypoint with an open lamp and watch it
    const nearEye = brain.position.add(new Vector3(-12, -1, 0));
    expect(brain.redness).toBeLessThan(0.1);

    tick(brain, 2.2, nearEye, true, true, true);
    expect(brain.state).toBe("alert");
    expect(brain.alerts).toBe(1);
    expect(brain.redness).toBeGreaterThan(0.6);

    // Dousing the lamp and looking away calms it into retreating
    tick(brain, 1.8, nearEye, false, false, true);
    expect(brain.state).toBe("retreating");
  });

  it("approaches and makes a close pass if Sora keeps the lamp open after turning red", () => {
    const brain = new KrasueBrain();
    brain.summon(0);
    // Stand ~18m away in the open fields so alert -> approaching -> pass steps are clearly observable
    const nearEye = brain.position.add(new Vector3(0, -1, 18));

    // Agitate to alert
    tick(brain, 2.0, nearEye, true, true, true);
    expect(brain.state).toBe("alert");

    // Continue shining lamp past the 1.9s alert warning into approaching
    tick(brain, 2.2, nearEye, true, true, true);
    expect(brain.state).toBe("approaching");

    for (let i = 0; i < 60 * 10 && brain.state === "approaching"; i++) {
      brain.update(1 / 60, nearEye, true, true, true);
    }
    expect(brain.passes).toBe(1);
    expect(brain.state).toBe("pass");
    expect(Vector3.Distance(brain.position, nearEye)).toBeLessThanOrEqual(KRASUE_PASS_RANGE + 0.5);

    // After pass it retreats and eventually returns to dormant
    tick(brain, 10, nearEye, false, false, true);
    expect(brain.state).toBe("dormant");
  });

  it("breaks off an approach immediately when Sora steps under shelter and resets cleanly", () => {
    const brain = new KrasueBrain();
    brain.summon(1);
    const nearEye = brain.position.add(new Vector3(0, -1, 18));
    tick(brain, 4.1, nearEye, true, true, true);
    expect(brain.state).toBe("approaching");

    // Step indoors (playerExposed = false)
    tick(brain, 0.2, nearEye, false, true, false);
    expect(brain.state).toBe("retreating");

    brain.reset();
    expect(brain.state).toBe("dormant");
    expect(brain.hidden).toBe(true);
    expect(brain.agitation).toBe(0);
    expect(brain.redness).toBe(0);
  });

  it("blocks the narrow west crossing low to the ground, lets crouched dark players slip past, and recoils from thorny bamboo", () => {
    const brain = new KrasueBrain();
    expect(inPathBlockadeZone({ x: -14.2, y: 0, z: -15.0 })).toBe(true);
    expect(inPathBlockadeZone({ x: 0, y: 0, z: 32 })).toBe(false);

    brain.summonPathBlockade();
    expect(brain.obstacleMode).toBe("pathBlockade");
    expect(brain.state).toBe("drifting");
    expect(brain.position.y).toBeLessThan(2.6);

    // Creeping past crouched with lamp closed keeps her calm emerald-green (no alert/attack)
    const crossingEye = new Vector3(-14.0, 1.0, -14.5);
    tick(brain, 3.0, crossingEye, true, false, true, true);
    expect(brain.state).toBe("drifting");
    expect(brain.redness).toBeLessThan(0.15);

    // Standing with an open lamp right on the crossing turns her blood-red & triggers alert
    tick(brain, 1.8, crossingEye, true, true, true, false);
    expect(brain.state).toBe("alert");
    expect(brain.redness).toBeGreaterThan(0.6);

    // Planting thorny bamboo immediately repels her in a crimson recoil retreat
    expect(brain.repelWithThorns()).toBe(true);
    expect(brain.repels).toBe(1);
    expect(brain.state).toBe("retreating");
    tick(brain, 6.8, crossingEye, false, false, true, true);
    expect(brain.state).toBe("dormant");
    expect(brain.obstacleMode).toBe("none");
    expect(KRASUE_PATH_BLOCKADE.retreatExit.y).toBeGreaterThan(8);
  });

  it("ambushes the West Barn doorway and drifts away once Sora douses her lamp and crouches in barn shadow", () => {
    const brain = new KrasueBrain();
    expect(inBarnAmbushZone({ x: -24.0, y: 1.2, z: -22.5 })).toBe(true);
    expect(inBarnAmbushZone({ x: 0, y: 0, z: -15 })).toBe(false);

    brain.summonBarnAmbush();
    expect(brain.obstacleMode).toBe("barnAmbush");
    expect(brain.state).toBe("drifting");
    expect(Vector3.Distance(brain.position, KRASUE_BARN_AMBUSH.doorAnchor)).toBeLessThan(0.1);

    const barnEye = new Vector3(-24.2, 2.75, -22.5);
    // Keeping lamp open inside the barn agitates her at the doorway into alert
    tick(brain, 1.4, barnEye, true, true, true, false);
    expect(brain.state).toBe("alert");
    expect(brain.redness).toBeGreaterThan(0.6);

    // Dousing lamp and crouching in shadow calms her and makes her drift away cleanly
    tick(brain, 2.4, barnEye, false, false, true, true);
    expect(brain.escapes).toBe(1);
    expect(brain.state).toBe("retreating");
  });

  it("chases a fleeing outdoor player relentlessly until they stay hidden dark long enough or hold shelter", () => {
    const brain = new KrasueBrain();
    brain.summon(0);
    const runner = brain.position.add(new Vector3(0, -1, 14));
    // Provoke into alert -> approaching
    tick(brain, 4.1, runner, true, true, true);
    expect(brain.state).toBe("approaching");

    // Start sprinting away outdoors -> locks straight into a sustained blood-red hunt!
    for (let i = 0; i < 60 * 3 && brain.state !== "hunting"; i++) {
      runner.z += 4.2 / 60;
      brain.update(1 / 60, runner, false, false, true, false);
    }
    expect(brain.state).toBe("hunting");
    expect(brain.hunts).toBe(1);

    // Keeps actively chasing for 12+ seconds while Sora runs away outdoors
    for (let i = 0; i < 60 * 12; i++) {
      runner.z += 4.1 / 60;
      brain.update(1 / 60, runner, false, false, true, false);
    }
    expect(brain.state).toBe("hunting");

    // Stopping dark for only 2.5s is NOT enough anymore (needs KRASUE_HUNT_HIDE_SECONDS)
    const hideEye = runner.clone();
    tick(brain, 2.5, hideEye, false, false, true, true);
    expect(brain.state).toBe("hunting");

    // Reaching indoor shelter immediately breaks the outdoor hunt
    tick(brain, 0.1, hideEye, false, false, false, true);
    expect(brain.state).toBe("retreating");
    expect(brain.escapes).toBe(1);

    // And a fresh hunt breaks after hiding dark & still for full KRASUE_HUNT_HIDE_SECONDS
    brain.startHunt(hideEye.add(new Vector3(0, 1.5, -18)));
    tick(brain, KRASUE_HUNT_HIDE_SECONDS + 0.3, hideEye, false, false, true, true);
    expect(brain.state).toBe("retreating");
  });
});

describe("Krasue audio", () => {
  it("krasueSting stabs at once, starts and ends silent, and stays under its peak", () => {
    const rate = 16000;
    const samples = krasueSting(rate, seededRandom(25));
    expect(samples.every(Number.isFinite)).toBe(true);
    expect(samples.every((s) => Math.abs(s) <= 0.850001)).toBe(true);
    expect(rms(samples, 0, rate * 0.5)).toBeGreaterThan(rms(samples, rate * 2.5));
    expect(samples.at(-1)).toBe(0);
    expect(samples).toEqual(krasueSting(rate, seededRandom(25)));
  });
  for (const make of [krasueLament, krasueShriek]) {
    it(`${make.name} is audible, finite, deterministic and peak limited`, () => {
      const samples = make(16000, seededRandom(25));
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(rms(samples)).toBeGreaterThan(0.02);
      expect(samples.every((s) => Math.abs(s) <= 0.600001)).toBe(true);
      expect(samples).toEqual(make(16000, seededRandom(25)));
      if (make === krasueShriek) {
        expect(samples[0]).toBe(0);
        expect(samples.at(-1)).toBe(0);
      }
    });
  }
});

describe("the sounds of her chase", () => {
  const rate = 16000;
  const part = (s: Float32Array, from: number, to: number) => rms(s, from * rate, to * rate);

  for (const make of [krasueFeeding, krasueSniff, krasueSnarl, krasueBurst, krasueDriven])
    it(`${make.name} is audible, finite, the same each time, and under its peak`, () => {
      const s = make(rate, seededRandom(25));
      expect(s.every(Number.isFinite)).toBe(true);
      expect(s.every((x) => Math.abs(x) <= 0.95)).toBe(true);
      expect(rms(s)).toBeGreaterThan(0.02);
      expect(s).toEqual(make(rate, seededRandom(25)));
    });

  it("bursts at once, and is loudest as she passes", () => {
    const s = krasueBurst(rate, seededRandom(3));
    expect(part(s, 0, 0.1)).toBeGreaterThan(0.03);
    expect(part(s, 0.85, 1)).toBeGreaterThan(part(s, 0.1, 0.3));
    expect(part(s, 2, 2.5)).toBeLessThan(0.25 * part(s, 0.85, 1));
  });

  it("surges from a growl to a shriek", () => {
    const s = krasueSnarl(rate, seededRandom(3));
    expect(part(s, 0.8, 1.1)).toBeGreaterThan(1.3 * part(s, 0.05, 0.3));
  });

  it("catches Sora with one blow, cut off with the picture", () => {
    for (const side of krasueMaw(rate, seededRandom(5))) {
      expect(side.every(Number.isFinite)).toBe(true);
      const blow = part(side, MAW.strikes, MAW.strikes + 0.2);
      expect(blow).toBeGreaterThan(0.15);
      expect(part(side, 0, MAW.strikes * 0.8)).toBeLessThan(0.3 * blow);
      // Only something low goes on: next to nothing changes from one sample to the next.
      let step = 0;
      for (let i = Math.round((MAW.cut + 0.1) * rate); i < side.length; i++)
        step = Math.max(step, Math.abs(side[i] - side[i - 1]));
      expect(step).toBeLessThan(0.03);
    }
  });
});

describe("Krasue giving way to another haunting", () => {
  it("flies off from where she is, and is gone only once she is away", () => {
    const brain = new KrasueBrain();
    const eye = new Vector3(8, 1.6, 30);
    brain.summon(0);
    tick(brain, 0.5, eye);
    const from = brain.position.clone();
    brain.leave();
    expect(brain.state).toBe("retreating");
    expect(brain.engaged).toBe(true);
    const last = brain.position.clone();
    let seconds = 0;
    while (!brain.hidden && seconds < 60) {
      tick(brain, 1 / 60, eye);
      seconds += 1 / 60;
      if (!brain.hidden) expect(Vector3.Distance(brain.position, last)).toBeLessThan(0.4);
      last.copyFrom(brain.position);
    }
    expect(brain.hidden).toBe(true);
    expect(brain.engaged).toBe(false);
    expect(Vector3.Distance(last, from)).toBeGreaterThan(3);
  });
});
