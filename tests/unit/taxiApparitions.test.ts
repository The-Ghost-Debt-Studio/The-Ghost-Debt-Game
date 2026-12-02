import { describe, expect, it } from "vitest";
import {
  SPIRIT_FLOAT,
  SPIRIT_GLIDE_SPEED,
  TAXI_GARDEN_FLASHES,
  TAXI_MIRROR,
  TAXI_PASSES,
  TAXI_SORA_TURN,
  TAXI_WINDOW,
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

describe("the white-dress woman's two passes", () => {
  it("runs two passes that never overlap", () => {
    expect(TAXI_PASSES.map((p) => p.kind)).toEqual(["crossing", "overtake"]);
    for (const [a, b] of TAXI_PASSES.slice(0, -1).map((p, i) => [p, TAXI_PASSES[i + 1]] as const))
      expect(a.start + a.seconds).toBeLessThan(b.start);
    for (const pass of TAXI_PASSES) {
      // Every pass finishes before the car starts to brake at the drop-off.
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

  it("is caught by four flickers in the trees on Sora's side, nearer each time, then at her glass", () => {
    const pass = taxiPass("overtake"),
      beat = taxiPassBeat(pass);
    const seen: { t: number; lateral: number; ahead: number }[] = [];
    for (let t = pass.start - 0.1; t <= pass.start + pass.seconds; t += 0.005) {
      const pose = taxiSpiritAt(t);
      if (!pose?.visible) continue;
      expect(taxiLightning(t)).toBeGreaterThan(0);
      const last = seen.at(-1);
      if (!last || t - last.t > 0.05)
        seen.push({ t, lateral: lateral(pose.x, pose.z), ahead: pose.z - taxiDistance(t) });
      else last.t = t;
    }
    expect(seen.length).toBe(4);
    for (let i = 1; i < 4; i++) expect(seen[i].lateral).toBeLessThan(seen[i - 1].lateral);
    expect(seen[0].lateral).toBeGreaterThan(5.5);
    // The last flicker is the slap: at the glass, level with her window, bent to it.
    const slap = taxiSpiritAt(beat)!;
    expect(slap.visible).toBe(true);
    expect(slap.clip).toBe("stand");
    expect(slap.hunch).toBeGreaterThan(0.3);
    expect(Math.abs(slap.z - taxiDistance(beat))).toBeLessThan(1);
    expect(lateral(slap.x, slap.z)).toBeGreaterThan(1.1);
    expect(lateral(slap.x, slap.z)).toBeLessThan(1.9);
    // Never seen between the flickers.
    expect(taxiSpiritAt(seen[0].t + 0.03)!.visible).toBe(false);
    expect(taxiSpiritAt(pass.start + pass.seconds + 0.01)).toBeNull();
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

describe("what the road shows besides the passes", () => {
  it("shows nothing in the first 20 seconds, nor as the car brakes for the village", () => {
    for (let t = 0; t <= 20; t += 0.05) expect(taxiSpiritAt(t)).toBeNull();
    for (let t = 61.5; t <= 72; t += 0.05) expect(taxiSpiritAt(t)).toBeNull();
    for (let t = 0; t <= 72; t += 0.05) {
      expect(taxiElectrics(t < 30 || t > 62 ? t : 0)).toBe(1);
      expect(taxiFlinch(t < 30 || t > 63.5 ? t : 0)).toBe(0);
    }
  });

  it("lights the stupa garden with two strokes, with nobody in the road", () => {
    for (const flash of TAXI_GARDEN_FLASHES) {
      expect(taxiLightning(flash)).toBeGreaterThan(0.5);
      expect(taxiSpiritAt(flash)).toBeNull();
      expect(taxiElectrics(flash)).toBe(1);
    }
  });

  it("runs level with Sora's window in the dark after the slap, before the car brakes", () => {
    const slap = taxiPassBeat(taxiPass("overtake"));
    expect(TAXI_WINDOW.start).toBeGreaterThan(slap + 1.5);
    expect(TAXI_WINDOW.end).toBeLessThan(62);
    for (const t of [TAXI_WINDOW.start + 0.01, TAXI_WINDOW.beat, TAXI_WINDOW.end - 0.01]) {
      const pose = taxiSpiritAt(t)!;
      expect(pose.kind).toBe("window");
      expect(Math.abs(pose.z - taxiDistance(t))).toBeLessThan(0.6);
      // Outside the door (the body is about 0.85 m from the centreline), within reach of the glass.
      expect(lateral(pose.x, pose.z)).toBeGreaterThan(1.1);
      expect(lateral(pose.x, pose.z)).toBeLessThan(1.9);
    }
    expect(taxiSpiritAt(TAXI_WINDOW.end + 0.05)).toBeNull();
    for (const line of TAXI_CONVERSATION)
      expect(TAXI_WINDOW.beat < line.at || TAXI_WINDOW.beat > line.at + 1).toBe(true);
  });

  it("kills the lamps just before the crossing and the face at the window", () => {
    const cross = taxiPassBeat(taxiPass("crossing"));
    for (const t of [5, 20, 30, 45, 57.9, 64, 71]) expect(taxiElectrics(t)).toBe(1);
    expect(taxiElectrics(cross - 0.3)).toBe(0);
    // Back on as the lightning shows it in the road.
    expect(taxiElectrics(cross)).toBe(1);
    expect(taxiElectrics(TAXI_WINDOW.beat)).toBe(0);
    expect(taxiElectrics(TAXI_WINDOW.beat + 1.05)).toBe(1);
  });

  it("ducks ambient sound into a silence vacuum right before major scares and spikes anxiety", () => {
    const cross = taxiPassBeat(taxiPass("crossing"));
    expect(taxiVacuumDuck(10)).toBe(0);
    expect(taxiVacuumDuck(cross - 0.15)).toBeGreaterThan(0.65);
    expect(taxiVacuumDuck(TAXI_MIRROR.seated.from + 0.3)).toBeGreaterThan(0.3);
    expect(taxiVacuumDuck(TAXI_WINDOW.beat - 0.12)).toBeGreaterThan(0.75);
    expect(taxiAnxietyLevel(5)).toBe(0);
    expect(taxiAnxietyLevel(TAXI_WINDOW.beat - 0.1)).toBeGreaterThan(0.8);
  });

  it("thickens the haze only a little round each of them, never into a wall", () => {
    expect(taxiMistLevel(5)).toBeCloseTo(1, 1);
    expect(taxiMistLevel(36)).toBeGreaterThan(1.15);
    expect(taxiMistLevel(59.5)).toBeGreaterThan(1.1);
    for (let t = 0; t <= 72; t += 0.5) expect(taxiMistLevel(t)).toBeLessThan(1.3);
  });
});

describe("the back seat in the rear-view mirror", () => {
  it("shows only her face in the mirror, behind Sora, never leaning into the cabin", () => {
    expect(taxiMirrorRiderAt(TAXI_MIRROR.seated.from - 0.05)).toBeNull();
    const nobody = TAXI_CONVERSATION.find((line) => line.text.includes("nobody behind us"))!;
    // Still there in the glass while Sora says nobody is behind them.
    expect(TAXI_MIRROR.seated.from).toBeLessThan(nobody.at);
    expect(TAXI_MIRROR.seated.to).toBeGreaterThan(nobody.at + nobody.seconds);
    let first: ReturnType<typeof taxiMirrorRiderAt> = null;
    for (let t = TAXI_MIRROR.seated.from; t <= TAXI_MIRROR.seated.to; t += 0.05) {
      const pose = taxiMirrorRiderAt(t)!;
      first ??= pose;
      // On the rear bench behind Sora's seat, and never coming forward.
      expect(pose.x).toBeGreaterThan(0.1);
      expect(pose.z).toBe(first.z);
      expect(pose.z).toBeLessThan(-1);
      expect(pose.hunch).toBeLessThan(0.2);
    }
    expect(taxiMirrorRiderAt(TAXI_MIRROR.seated.to + 0.05)).toBeNull();
    expect(TAXI_MIRROR.seated.to).toBeLessThan(TAXI_SORA_TURN.from);
  });

  it("stays clear of the runners and the face at the window", () => {
    for (const pass of TAXI_PASSES)
      expect(Math.abs(TAXI_MIRROR.seated.from - taxiPassBeat(pass))).toBeGreaterThan(3);
    expect(Math.abs(TAXI_MIRROR.seated.from - TAXI_WINDOW.beat)).toBeGreaterThan(3);
  });
});

describe("Sora turned to her window", () => {
  it("turns her just before the first strobe, holds through the face at the glass, then lets go", () => {
    const overtake = taxiPass("overtake");
    expect(TAXI_SORA_TURN.from).toBeLessThan(overtake.start - 0.3);
    expect(TAXI_SORA_TURN.to).toBeGreaterThan(TAXI_WINDOW.end);
    expect(TAXI_SORA_TURN.back).toBeGreaterThan(TAXI_SORA_TURN.to);
    expect(TAXI_SORA_TURN.back).toBeLessThan(64);
  });
});

describe("the ride's night and radio", () => {
  it("silences the forest through the middle of the ride, and again before the overtake", () => {
    expect(taxiNightLevels(10).forest).toBe(1);
    for (const t of [28, 37.8, 47]) expect(taxiNightLevels(t).forest).toBe(0);
    expect(taxiNightLevels(55).forest).toBeGreaterThan(0.8);
    expect(taxiNightLevels(58).forest).toBe(0);
    expect(taxiNightLevels(70).forest).toBe(1);
  });

  it("surges the radio static only when something is near", () => {
    const quiet = taxiNightLevels(12).radio;
    expect(quiet).toBeLessThan(0.15);
    for (const pass of TAXI_PASSES.slice(1))
      expect(taxiNightLevels(taxiPassBeat(pass)).radio).toBeGreaterThan(0.7);
    expect(taxiNightLevels(37.8).radio).toBeGreaterThan(0.5);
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
