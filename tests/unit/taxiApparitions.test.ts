import { describe, expect, it } from "vitest";
import {
  SPIRIT_FLOAT,
  SPIRIT_GLIDE_SPEED,
  TAXI_GARDEN_FLASHES,
  TAXI_MIRROR,
  TAXI_PASSES,
  TAXI_STANDERS,
  taxiElectrics,
  taxiFlinch,
  taxiLightning,
  taxiMirrorRiderAt,
  taxiMistLevel,
  taxiPass,
  taxiPassBeat,
  taxiSpiritAt,
  taxiSwerve,
  taxiVacuumDuck,
} from "@/episodes/ep1/travel/taxiApparitions";
import {
  taxiAnxietyLevel,
  taxiNightLevels,
  taxiThrottle,
} from "@/episodes/ep1/travel/TaxiSoundscape";
import { TAXI_GROUND_DROP, taxiDistance, taxiRoadX } from "@/episodes/ep1/travel/taxiMotion";
import { TAXI_CONVERSATION } from "@/episodes/ep1/travel/taxiConversation";

/** Signed metres right of the centreline, the inverse of taxiRoadPoint near `along`. */
function lateral(x: number, z: number): number {
  let best = Infinity,
    side = 0;
  for (let along = z - 8; along <= z + 8; along += 0.01) {
    const d = Math.hypot(x - taxiRoadX(along), z - along);
    if (d < best) {
      best = d;
      side = Math.sign(x - taxiRoadX(along));
    }
  }
  return best * side;
}

describe("the white-dress woman's road crossing", () => {
  it("runs a single crossing pass cleanly before the stupa field and village arrival", () => {
    expect(TAXI_PASSES.map((p) => p.kind)).toEqual(["crossing"]);
    for (const pass of TAXI_PASSES) {
      expect(pass.start + pass.seconds).toBeLessThan(62);
    }
  });

  it("floats across the road ahead, still, faster than anyone runs, gone when the lamps come back", () => {
    const pass = taxiPass("crossing"),
      beat = taxiPassBeat(pass);
    const start = taxiSpiritAt(pass.start + 0.001)!,
      level = taxiSpiritAt(beat)!,
      end = taxiSpiritAt(pass.start + pass.seconds - 0.001)!;
    expect(start.kind).toBe("crossing");
    // Never running: one held frame of her standing, dead still, her feet off the road.
    for (const pose of [start, level, end]) {
      expect(pose.clip).toBe("stand");
      expect(pose.alive).toBeNull();
      expect(pose.y).toBeGreaterThan(TAXI_GROUND_DROP);
    }
    expect(level.clipTime).toBe(start.clipTime);
    expect(SPIRIT_FLOAT).toBeGreaterThan(0.05);
    // From the left verge to Sora's side, faster than a person sprints, mid-road at the flash.
    expect(lateral(start.x, start.z)).toBeLessThan(-3.5);
    expect(lateral(end.x, end.z)).toBeGreaterThan(3.5);
    expect(Math.abs(lateral(level.x, level.z))).toBeLessThan(0.5);
    const covered = Math.hypot(end.x - start.x, end.z - start.z);
    expect(covered / pass.seconds).toBeGreaterThanOrEqual(SPIRIT_GLIDE_SPEED - 0.5);
    expect(SPIRIT_GLIDE_SPEED).toBeGreaterThan(8);
    // In the lamps, eight metres off the bonnet, when the lightning shows it.
    const ahead = level.z - taxiDistance(beat);
    expect(ahead).toBeGreaterThan(5);
    expect(ahead).toBeLessThan(12);
    expect(taxiLightning(beat)).toBeCloseTo(1, 5);
    // The lamps blink as he brakes; when they come back, nothing.
    expect(taxiElectrics(beat + 0.45)).toBe(0);
    expect(taxiSpiritAt(beat + 0.7)).toBeNull();
  });

  it("swerves and flinches briefly after the crossing, then settles", () => {
    const beat = taxiPassBeat(taxiPass("crossing"));
    expect(taxiSwerve(beat - 0.1)).toBe(0);
    let peak = 0;
    for (let t = beat; t < beat + 3; t += 0.01) peak = Math.max(peak, Math.abs(taxiSwerve(t)));
    expect(peak).toBeGreaterThan(0.05);
    expect(peak).toBeLessThan(0.14);
    expect(taxiSwerve(beat + 3)).toBe(0);
    expect(taxiFlinch(beat + 0.15)).toBeGreaterThan(0.5);
    expect(taxiFlinch(20)).toBe(0);
  });
});

describe("what the road shows besides the crossing", () => {
  it("shows nothing in the first 28 seconds, nor any side-window ghost after the crossing", () => {
    for (let t = 0; t <= 28; t += 0.05) expect(taxiSpiritAt(t)).toBeNull();
    for (let t = 39; t <= 72; t += 0.05) expect(taxiSpiritAt(t)).toBeNull();
    for (let t = 0; t <= 72; t += 0.05) {
      expect(taxiElectrics(t < 30 || t > 40 ? t : 0)).toBe(1);
      expect(taxiFlinch(t < 30 || t > 52 ? t : 0)).toBe(0);
    }
  });

  it("stands motionless once beside the road on Sora's verge when the driver warns nobody living waits there", () => {
    const warning = TAXI_CONVERSATION.find((line) => line.text.includes("Nobody waits"))!;
    expect(warning).toBeDefined();
    expect(TAXI_STANDERS).toHaveLength(1);
    // Earlier roadside stander is removed: nothing stands by the road at 22.3 s.
    expect(taxiSpiritAt(22.3)).toBeNull();
    const stander = TAXI_STANDERS[0];
    expect(stander.from).toBeGreaterThan(25);
    expect(stander.until).toBeLessThan(taxiPass("crossing").start);
    const pose = taxiSpiritAt((stander.from + stander.level) / 2)!;
    expect(pose.kind).toBe("stander");
    expect(pose.visible).toBe(true);
    expect(pose.clip).toBe("stand");
    expect(pose.alive).toBeNull();
    // Right beside the 2.8 m road edge on Sora's side, cleanly in front of the tree trunks.
    const lat = lateral(pose.x, pose.z);
    expect(lat).toBeGreaterThan(2.9);
    expect(lat).toBeLessThan(3.8);
    // Present right during the driver's roadside warning line and illuminated by the 30.4 s lightning stroke.
    const duringWarning = taxiSpiritAt(30.4)!;
    expect(duringWarning.kind).toBe("stander");
    expect(duringWarning.visible).toBe(true);
    expect(30.4).toBeGreaterThanOrEqual(warning.at);
    expect(30.4).toBeLessThan(warning.at + warning.seconds);
    expect(taxiLightning(30.4)).toBeGreaterThan(0.7);
  });

  it("lights the extended stupa field with spaced strokes, with nobody in the road", () => {
    expect(TAXI_GARDEN_FLASHES.length).toBeGreaterThanOrEqual(4);
    expect(TAXI_GARDEN_FLASHES.at(-1)! - TAXI_GARDEN_FLASHES[0]).toBeGreaterThan(8);
    for (const flash of TAXI_GARDEN_FLASHES) {
      expect(taxiLightning(flash)).toBeGreaterThan(0.5);
      expect(taxiSpiritAt(flash)).toBeNull();
      expect(taxiElectrics(flash)).toBe(1);
    }
  });

  it("kills the lamps just before the crossing and keeps them steady afterward", () => {
    const cross = taxiPassBeat(taxiPass("crossing"));
    for (const t of [5, 20, 30, 45, 58, 60.5, 64, 71]) expect(taxiElectrics(t)).toBe(1);
    expect(taxiElectrics(cross - 0.3)).toBe(0);
    // Back on as the lightning shows it in the road.
    expect(taxiElectrics(cross)).toBe(1);
  });

  it("ducks ambient sound into a silence vacuum before the crossing and mirror flash and spikes anxiety", () => {
    const cross = taxiPassBeat(taxiPass("crossing"));
    expect(taxiVacuumDuck(10)).toBe(0);
    expect(taxiVacuumDuck(cross - 0.15)).toBeGreaterThan(0.65);
    expect(taxiVacuumDuck(TAXI_MIRROR.seated.from + 0.1)).toBeGreaterThan(0.4);
    expect(taxiAnxietyLevel(5)).toBe(0);
    expect(taxiAnxietyLevel(cross - 0.1)).toBeGreaterThan(0.8);
    expect(taxiAnxietyLevel(TAXI_MIRROR.seated.from + 0.1)).toBeGreaterThan(0.65);
  });

  it("thickens the haze only a little round the crossing and stupa clearing, never into a wall", () => {
    expect(taxiMistLevel(5)).toBeCloseTo(1, 1);
    expect(taxiMistLevel(36)).toBeGreaterThan(1.15);
    expect(taxiMistLevel(45)).toBeGreaterThan(1.08);
    for (let t = 0; t <= 72; t += 0.5) expect(taxiMistLevel(t)).toBeLessThan(1.3);
  });
});

describe("the big static face in the rear-view mirror", () => {
  it("snaps in at full presence for 1.0–1.5 s with zero animation, then immediately disappears before Sora reacts", () => {
    const { from, to } = TAXI_MIRROR.seated;
    const duration = to - from;
    expect(duration).toBeGreaterThanOrEqual(1.0);
    expect(duration).toBeLessThanOrEqual(1.5);
    expect(taxiMirrorRiderAt(from - 0.01)).toBeNull();
    expect(taxiMirrorRiderAt(to + 0.01)).toBeNull();
    const nobody = TAXI_CONVERSATION.find(
      (line) => line.speaker === "Sora" && line.text.includes("mirror"),
    )!;
    expect(to).toBeLessThan(nobody.at);
    const first = taxiMirrorRiderAt(from)!;
    expect(first).not.toBeNull();
    expect(first.presence).toBe(1);
    // Close enough to the rear-view mirror camera to show a big unmistakable face, completely static.
    expect(first.z).toBeGreaterThan(-0.55);
    expect(first.z).toBeLessThan(-0.15);
    for (let t = from; t <= to; t += 0.05) {
      const pose = taxiMirrorRiderAt(t)!;
      expect(pose).toEqual(first);
    }
  });

  it("stays clear of the road crossing", () => {
    for (const pass of TAXI_PASSES)
      expect(Math.abs(TAXI_MIRROR.seated.from - taxiPassBeat(pass))).toBeGreaterThan(3);
  });
});

describe("the ride's night and radio", () => {
  it("silences the forest through the middle of the ride, then returns toward the village", () => {
    expect(taxiNightLevels(10).forest).toBe(1);
    for (const t of [28, 37.8, 47]) expect(taxiNightLevels(t).forest).toBe(0);
    expect(taxiNightLevels(58).forest).toBe(1);
    expect(taxiNightLevels(70).forest).toBe(1);
  });

  it("surges the radio static only when something is near", () => {
    const quiet = taxiNightLevels(12).radio;
    expect(quiet).toBeLessThan(0.15);
    expect(taxiNightLevels(37.8).radio).toBeGreaterThan(0.5);
    expect(taxiNightLevels(TAXI_MIRROR.seated.from + 0.35).radio).toBeGreaterThan(0.7);
  });

  it("lifts off the throttle on the crossing only", () => {
    const beat = taxiPassBeat(taxiPass("crossing"));
    expect(taxiThrottle(beat - 0.1)).toBe(1);
    expect(taxiThrottle(beat + 0.4)).toBeLessThan(0.7);
    expect(taxiThrottle(beat + 3.1)).toBe(1);
  });

  it("keeps the scares out of the spoken lines' first words", () => {
    // A beat lands mid-line at most, never on a line's opening second.
    for (const pass of TAXI_PASSES) {
      const beat = taxiPassBeat(pass);
      for (const line of TAXI_CONVERSATION) expect(beat < line.at || beat > line.at + 1).toBe(true);
    }
  });
});
