import { describe, expect, it } from "vitest";
import {
  BEHIND_BACK_DISTANCE,
  computeBehindBackSpot,
  EXTRA,
  SHRINE_SCARE,
  ShrineScare,
  stepWatcherHeadAngle,
  VOTIVES,
  WATCHERS,
  watcherHeadTargetYaw,
  yawTo,
  type ShrineCue,
  type ShrineSense,
} from "@/episodes/ep1/data/oldShrine";
import { ALTAR } from "@/episodes/ep1/data/shrineRite";
import { CLEARING, TRAIL_LENGTH, trailAt } from "@/episodes/ep1/data/oldForestPath";
import { OLD_SHRINE } from "@/episodes/ep1/data/oldForest";
import { sliceMonoPcm } from "@/episodes/ep1/audio/shrineFolkloreAudio";
import { seededRandom } from "@/audio/synth";

const DT = 1 / 60;
type Over = Partial<Omit<ShrineSense, "extra">> & { extra?: Partial<ShrineSense["extra"]> };
/** Before the doors, the ring's gap behind Sora's back, unless told otherwise. */
const at = (over: Over): ShrineSense => ({
  distance: 2.2,
  facing: 1,
  speed: 0,
  blocked: false,
  ...over,
  extra: { distance: 2.4, facing: -(over.facing ?? 1), ...over.extra },
});

function run(scare: ShrineScare, seconds: number, sense: Over): ShrineCue[] {
  const cues: ShrineCue[] = [];
  for (let t = 0; t < seconds; t += DT) cues.push(...scare.update(DT, at(sense)));
  return cues;
}
const made = () => new ShrineScare(seededRandom(7));
/** Up to the moment the doors stand open. */
function opened(): ShrineScare {
  const scare = made();
  run(scare, 1.2, {});
  run(scare, 2, { facing: -0.5 });
  return scare;
}
/** Up to where they walk away from it, with everything seen. */
function leaving(): ShrineScare {
  const scare = opened();
  run(scare, 1, { facing: 0.95 });
  run(scare, 0.1, { facing: 0 });
  run(scare, 0.5, { facing: -0.95, extra: { distance: 4, facing: 0.95 } });
  run(scare, 0.1, { facing: -0.95, extra: { distance: SHRINE_SCARE.shy - 0.1, facing: 0.95 } });
  return scare;
}

describe("the old shrine's scare", () => {
  it("taps only while somebody is near enough to hear it", () => {
    expect(run(made(), 30, { distance: 14, facing: 0.2 })).toEqual([]);
    const cues = run(made(), 12, { distance: 7, facing: 0.2 });
    expect(new Set(cues)).toEqual(new Set(["tap"]));
    expect(cues.length).toBeGreaterThan(5);
    expect(cues.length).toBeLessThan(24);
  });

  it("stops dead when they stand before the doors, and waits for as long as they look", () => {
    const scare = made();
    run(scare, 5, { distance: 6, facing: 0.9 });
    expect(run(scare, 60, {})).toEqual(["hush"]);
    expect(scare.stage).toBe("listening");
    expect(scare.opened).toBe(false);
  });

  it("does nothing for a glance in passing, and taps again when they back away", () => {
    const scare = made();
    run(scare, 0.3, {});
    expect(run(scare, 5, { facing: -0.6 })).toEqual([]);
    expect(run(scare, 6, { distance: 6, facing: 0.9 })).toContain("tap");
  });

  it("opens behind their back: the cotton, the doors, then the lamp", () => {
    const scare = made();
    run(scare, 1.2, {});
    expect(run(scare, 3, { facing: 0 })).toEqual(["snap", "open", "lampOut"]);
    expect(scare.opened).toBe(true);
    expect(scare.active).toBe(true);
  });

  it("breathes once, when they look round, and somebody sits there for as long as they look", () => {
    const scare = opened();
    expect(run(scare, 10, { facing: 0.1 })).toEqual([]);
    expect(run(scare, 30, { facing: 0.95 })).toEqual(["breath"]);
    expect(scare.stage).toBe("seated");
  });

  it("is one more in the ring once they look away, and never while either could be seen", () => {
    const scare = opened();
    run(scare, 1, { facing: 0.95 });
    expect(run(scare, 5, { facing: 0.5 })).toEqual([]);
    expect(run(scare, 5, { facing: 0.1, extra: { facing: 0.7 } })).toEqual([]);
    expect(run(scare, 5, { facing: 0.1, extra: { facing: 0.3 } })).toEqual(["rise"]);
  });

  it("is gone from the ring in a blink when they come near it, or stare", () => {
    for (const [seconds, extra] of [
      [0.2, { distance: SHRINE_SCARE.shy - 0.1, facing: 0.95 }],
      [1.2, { distance: 4.5, facing: 0.95 }],
    ] as const) {
      const scare = opened();
      run(scare, 1, { facing: 0.95 });
      run(scare, 0.1, { facing: 0 });
      expect(run(scare, 0.35, { facing: -0.95, extra: { distance: 4.5, facing: 0.95 } })).toEqual([
        "meet",
      ]);
      expect(run(scare, seconds, { facing: -0.95, extra })).toEqual(["vanish"]);
      expect(scare.stage).toBe("following");
    }
  });

  it("can be seen from wherever they stand before the steps", () => {
    // The rows of clay people stop them at 2.54 m from the middle of the house.
    for (let x = -1; x <= 1; x += 0.25)
      for (let z = 2.54; z <= SHRINE_SCARE.near + 0.4; z += 0.1)
        expect(Math.hypot(EXTRA.x - x, EXTRA.z - z)).toBeGreaterThan(SHRINE_SCARE.shy + 0.1);
  });

  it("slips away unseen when they look elsewhere, or never noticed it", () => {
    const met = opened();
    run(met, 1, { facing: 0.95 });
    run(met, 0.1, { facing: 0 });
    run(met, 0.35, { facing: -0.95, extra: { distance: 4, facing: 0.95 } });
    expect(run(met, 2, { facing: 0.95, extra: { distance: 4, facing: -0.95 } })).toEqual(["slip"]);
    const missed = opened();
    run(missed, 1, { facing: 0.95 });
    run(missed, 0.1, { facing: 0 });
    expect(run(missed, 2, { facing: -0.9, extra: { distance: 3, facing: 0.5 } })).toEqual([]);
    expect(
      run(missed, 2, { distance: 9.5, facing: -0.9, extra: { distance: 4, facing: -0.9 } }),
    ).toEqual(["slip"]);
  });

  it("is never left sitting in there when they walk out without looking away", () => {
    const scare = opened();
    run(scare, 1, { facing: 0.95 });
    expect(run(scare, 1, { distance: 9.4, facing: 0.9 })).toEqual(["slip"]);
  });

  it("follows only while they walk away, and takes one step too many when they stop", () => {
    const scare = leaving();
    const going = run(scare, 4, { distance: 6, facing: -0.9, speed: 1.6 });
    expect(going.length).toBeGreaterThan(2);
    expect(new Set(going)).toEqual(new Set(["step"]));
    expect(run(scare, 5, { distance: 8, facing: -0.9 })).toEqual(["lastStep"]);
    expect(scare.stage).toBe("spent");
    expect(run(scare, 60, { distance: 8, facing: -0.9, speed: 1.6 })).toEqual([]);
  });

  it("never sends more steps than it has, and ends for good when they turn round", () => {
    const scare = leaving();
    expect(run(scare, 60, { distance: 8, facing: -0.9, speed: 1.6 })).toHaveLength(
      SHRINE_SCARE.steps,
    );
    expect(run(scare, 1, { distance: 12, facing: 0.9 })).toEqual([]);
    expect(scare.stage).toBe("spent");
    expect(scare.active).toBe(false);
  });

  it("holds back while something else has the night, but never leaves the doors half open", () => {
    const scare = made();
    expect(run(scare, 10, { blocked: true })).toEqual([]);
    expect(scare.stage).toBe("tapping");
    run(scare, 1.2, {});
    expect(run(scare, 3, { facing: 0, blocked: true })).toEqual([]);
    scare.update(DT, at({ facing: 0 }));
    expect(run(scare, 3, { facing: 0, blocked: true })).toEqual(["open", "lampOut"]);
  });

  it("is over in a game that was saved after it", () => {
    const scare = made();
    scare.spend();
    expect(scare.opened).toBe(true);
    expect(run(scare, 20, {})).toEqual([]);
  });

  it("can be parted directly to swing open and extinguish the step candles", () => {
    const scare = made();
    expect(scare.part()).toEqual(["snap"]);
    expect(scare.stage).toBe("parting");
    expect(scare.part()).toEqual([]);
    expect(run(scare, 3, { facing: 0 })).toEqual(["open", "lampOut"]);
    expect(scare.opened).toBe(true);
  });

  it("keeps the bound doors shut while doorsLocked is true until all nine candles part them", () => {
    const scare = made();
    expect(run(scare, 1.2, { doorsLocked: true })).toEqual(["hush"]);
    expect(scare.stage).toBe("listening");
    // Turning away does not open the doors before the 9 candles are lit.
    expect(run(scare, 4, { facing: -0.6, doorsLocked: true })).toEqual([]);
    expect(scare.opened).toBe(false);
    // Backing away restores the muffled tapping inside.
    expect(run(scare, 5, { distance: 6.2, facing: 0.9, doorsLocked: true })).toContain("tap");
    expect(scare.stage).toBe("tapping");
    // Solving the 9th candle parts the cords and opens the doors cleanly.
    expect(scare.part()).toEqual(["snap"]);
    expect(run(scare, 3, { facing: 0, doorsLocked: false })).toEqual(["open", "lampOut"]);
    expect(scare.opened).toBe(true);
  });
});

describe("behind-the-back apparition placement", () => {
  const toWorld = ({ x, z }: { x: number; z: number }) => {
    const [c, s] = [Math.cos(OLD_SHRINE.yaw), Math.sin(OLD_SHRINE.yaw)];
    return { x: OLD_SHRINE.x + x * c + z * s, z: OLD_SHRINE.z + z * c - x * s };
  };
  const toLocal = ({ x, z }: { x: number; z: number }) => {
    const [c, s] = [Math.cos(OLD_SHRINE.yaw), Math.sin(OLD_SHRINE.yaw)];
    const [dx, dz] = [x - OLD_SHRINE.x, z - OLD_SHRINE.z];
    return { x: dx * c - dz * s, z: dx * s + dz * c };
  };

  it("places her squarely behind Sora's back outside shy range and clear of shrine obstacles", () => {
    const cases = [
      { local: { x: 0, z: 4.9 }, yaw: OLD_SHRINE.yaw }, // facing out toward trail
      { local: { x: 0, z: 3.6 }, yaw: OLD_SHRINE.yaw }, // close to steps facing away
      { local: { x: 1.2, z: 3.4 }, yaw: OLD_SHRINE.yaw + 0.5 }, // turning away from altar
      { local: { x: -0.8, z: 3.9 }, yaw: OLD_SHRINE.yaw - 1.3 }, // looking sideways across clearing
    ];
    for (const c of cases) {
      const feet = toWorld(c.local);
      const spot = computeBehindBackSpot(feet, c.yaw, OLD_SHRINE, ALTAR, CLEARING);
      const dx = spot.x - feet.x;
      const dz = spot.z - feet.z;
      const dist = Math.hypot(dx, dz);
      const facing = (dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)) / dist;
      // Always strictly behind Sora (completely outside her view) and safely beyond shy range.
      expect(facing).toBeLessThan(-0.45);
      expect(dist).toBeGreaterThanOrEqual(SHRINE_SCARE.shy + 0.15);
      expect(dist).toBeLessThanOrEqual(BEHIND_BACK_DISTANCE + 0.35);
      // Never clips into the shrine house, votive rows, altar, or straw watchers.
      const local = toLocal(spot);
      expect(Math.hypot(local.x - ALTAR.x, local.z - ALTAR.z)).toBeGreaterThanOrEqual(0.74);
      for (const w of WATCHERS) {
        expect(Math.hypot(local.x - w.x, local.z - w.z)).toBeGreaterThanOrEqual(0.71);
      }
      expect(Math.hypot(spot.x - CLEARING.x, spot.z - CLEARING.z)).toBeLessThanOrEqual(
        CLEARING.r - 0.69,
      );
    }
  });
});

describe("who stands round the old shrine", () => {
  const world = ({ x, z }: { x: number; z: number }) => {
    const [c, s] = [Math.cos(OLD_SHRINE.yaw), Math.sin(OLD_SHRINE.yaw)];
    return { x: OLD_SHRINE.x + x * c + z * s, z: OLD_SHRINE.z + z * c - x * s };
  };

  it("leaves Sora room to walk in, round the ring and up to the doors", () => {
    const end = trailAt(TRAIL_LENGTH);
    const doors = world({ x: 0, z: 2.9 });
    for (const one of [...WATCHERS, EXTRA]) {
      const p = world(one);
      expect(Math.hypot(p.x - CLEARING.x, p.z - CLEARING.z)).toBeLessThan(CLEARING.r - 0.6);
      // Off the straight way in, by a body and a half.
      const [dx, dz] = [doors.x - end.x, doors.z - end.z];
      const l = Math.hypot(dx, dz);
      const off = Math.abs((p.x - end.x) * dz - (p.z - end.z) * dx) / l;
      expect(off).toBeGreaterThan(0.75);
    }
    for (const [i, a] of WATCHERS.entries())
      for (const b of WATCHERS.slice(i + 1))
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.8);
  });

  it("has the clay people in tidy rows, none sitting in another", () => {
    expect(VOTIVES.length).toBeGreaterThan(50);
    for (const [i, a] of VOTIVES.entries())
      for (const b of VOTIVES.slice(i + 1))
        if (a.y === b.y) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.09);
  });

  it("looks from one place to another", () => {
    expect(yawTo({ x: 0, z: 0 }, { x: 0, z: 2 })).toBeCloseTo(0);
    expect(yawTo({ x: 0, z: 0 }, { x: 3, z: 0 })).toBeCloseTo(Math.PI / 2);
  });
});

describe("shrine folklore audio phrase slicing", () => {
  it("extracts a zero-latency normalized phrase with click-free fade-in and fade-out", () => {
    const rate = 16000;
    const src = new Float32Array(rate * 5);
    // Simulate leading silence up to 3.26 s, then an active tone burst.
    for (let i = Math.floor(3.26 * rate); i < Math.floor(4.82 * rate); i++) {
      src[i] = 0.25 * Math.sin((2 * Math.PI * 440 * i) / rate);
    }
    const sliced = sliceMonoPcm(src, rate, 3.26, 4.82, 0.02, 0.25, 0.9);
    expect(sliced.length).toBe(Math.floor(4.82 * rate) - Math.floor(3.26 * rate));
    expect(Math.abs(sliced[0])).toBeLessThan(0.01);
    expect(Math.abs(sliced[sliced.length - 1])).toBeLessThan(0.01);
    let peak = 0;
    for (const v of sliced) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeGreaterThan(0.85);
    expect(peak).toBeLessThanOrEqual(0.901);
  });

  it("rotates scarecrow heads directly onto Sora along the shortest arc without ±π wrap flips", () => {
    // Watcher facing +z (yaw 0) at (0, 0), Sora stands directly behind at (0, -3).
    const behindYaw = watcherHeadTargetYaw({ x: 0, z: 0 }, 0, { x: 0, z: -3 });
    expect(Math.abs(behindYaw)).toBeCloseTo(Math.PI, 4);

    // Stepping across the ±π seam from +3.0 rad toward -3.0 rad turns by +0.283 rad (not -6.0 rad).
    const step = stepWatcherHeadAngle(3.0, -3.0, 0.2);
    expect(step.turned).toBeCloseTo(0.2, 5);
    expect(step.yaw).toBeLessThan(-2.9);

    // Stepping straight toward a close target settles cleanly without overshoot.
    const settled = stepWatcherHeadAngle(0.4, 0.5, 0.5);
    expect(settled.yaw).toBeCloseTo(0.5, 5);
    expect(settled.turned).toBeCloseTo(0.1, 5);
  });
});
