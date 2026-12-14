import { describe, expect, it } from "vitest";
import {
  BARBER,
  BARBER_TIMES,
  BROWNOUT_DURATION,
  type Doing,
  EchoWalk,
  LAMPS,
  SHOPS,
  STEPS,
  SURGE_DIES,
  Stalk,
  TAILOR,
  barberInside,
  barberNear,
  blackoutShopAt,
  brownoutLevel,
  darkAt,
  darkOrder,
  dyingLamp,
  junctionLamp,
  shopAt,
  snipsBetween,
  surgingLamp,
  tailorNear,
  turnedRound,
} from "@/episodes/ep1/data/shopHaunts";
import { flatDistance } from "@/episodes/ep1/data/villageHaunts";

/** Sora walks `steps` steps of `gap` seconds, then stands for `rest`; what is heard, and when. */
function walk(echo: EchoWalk, steps: number, rest = 2, gap = 0.6, free = true) {
  const heard: [string, number][] = [];
  let t = 0;
  const run = (seconds: number) => {
    for (let left = seconds; left > 1e-6; left -= 0.02) {
      t += 0.02;
      const fell = echo.update(0.02);
      if (fell) heard.push([fell, t]);
    }
  };
  for (let i = 0; i < steps; i++) {
    echo.step(free);
    run(i < steps - 1 ? gap : 0);
  }
  run(rest);
  return heard;
}

describe("the steps behind her on the veranda", () => {
  it("fall in with hers after a few, and one more when she stops", () => {
    const heard = walk(new EchoWalk(), 8);
    expect(heard.filter(([k]) => k === "with")).toHaveLength(8 - STEPS.before);
    expect(heard.at(-1)![0]).toBe("extra");
    expect(heard.filter(([k]) => k === "extra")).toHaveLength(1);
  });

  it("are late, never on top of hers", () => {
    const heard = walk(new EchoWalk(), 6);
    const first = STEPS.before * 0.6;
    expect(heard[0][1] - first).toBeCloseTo(STEPS.late, 1);
  });

  it("do not begin while something else goes on, nor for a step or two", () => {
    expect(walk(new EchoWalk(), 10, 2, 0.6, false)).toHaveLength(0);
    expect(walk(new EchoWalk(), STEPS.before)).toHaveLength(0);
  });

  it("give up in the end", () => {
    const echo = new EchoWalk();
    for (let i = 0; i < 12; i++) walk(echo, 6);
    expect(echo.done).toBe(true);
    expect(echo.extras).toBeLessThanOrEqual(STEPS.stops);
  });

  it("are gone once she has been off the boards for a while", () => {
    const echo = new EchoWalk();
    walk(echo, 6, 2);
    expect(echo.left).toBe(false);
    for (let t = 0; t < STEPS.gone; t += 0.1) echo.update(0.1);
    expect(echo.left).toBe(true);
    expect(new EchoWalk().left).toBe(false);
  });

  it("know when she has turned round", () => {
    const east = { x: 1, z: 0 };
    expect(turnedRound(east, east)).toBe(false);
    expect(turnedRound({ x: 0, z: 1 }, east)).toBe(false);
    expect(turnedRound({ x: -1, z: 0.2 }, east)).toBe(true);
    expect(turnedRound({ x: 0, z: 0 }, east)).toBe(false);
  });
});

describe("the barber's", () => {
  it("hears every snip once, over the end of the loop too", () => {
    let n = 0;
    for (let t = 0; t < 12; t += 0.016) n += snipsBetween(t, Math.min(12, t + 0.016));
    expect(n).toBe(6);
    expect(snipsBetween(5.9, 7.31)).toBe(1);
  });

  it("is at work before she gets there, and knows when she has stepped off its boards", () => {
    expect(barberNear({ x: 10, y: 0, z: 51 })).toBe(true);
    expect(barberInside({ x: 10, y: 0, z: 51 })).toBe(false);
    expect(barberInside({ x: 13.3, y: 0.46, z: 46.4 })).toBe(true);
    expect(barberInside({ x: 11.6, y: 0.46, z: 47.1 })).toBe(false);
    expect(barberNear({ x: 12.5, y: 0, z: 58 })).toBe(false);
  });

  it("has the lamp, her and the wall in one line", () => {
    expect(BARBER.lamp.x).toBeLessThan(BARBER.seat.x);
    expect(BARBER.seat.x).toBeLessThan(BARBER.wall.x);
    expect(Math.abs(BARBER.lamp.z - BARBER.wall.z)).toBeLessThan(0.3);
  });
});

/** What whoever is in the chair does, and when, if Sora does `doing(t)`. */
function stalked(doing: (t: number) => Partial<Doing>): [string | null, number] {
  const stalk = new Stalk();
  for (let t = 0.02; t < 20; t += 0.02) {
    const does = stalk.step(0.02, {
      looking: true,
      inside: true,
      close: false,
      held: false,
      ...doing(t),
    });
    if (does) return [does, t];
  }
  return [null, 20];
}

describe("the barber's scare answers Sora", () => {
  const full = BARBER_TIMES.turned + BARBER_TIMES.stare;

  it("comes within three seconds if she goes on looking, sooner if she goes near", () => {
    const [does, at] = stalked(() => ({}));
    expect(does).toBe("comes");
    expect(at).toBeCloseTo(full, 1);
    expect(at).toBeLessThan(3.1);
    expect(stalked((t) => ({ close: t > 1 }))[1]).toBeLessThan(1.1);
  });

  it("is behind her as soon as she turns her back", () => {
    const [does, at] = stalked((t) => ({ looking: t < 1 }));
    expect(does).toBe("behind");
    expect(at - 1).toBeLessThan(Stalk.turnedAway + 0.1);
  });

  it("does not strike before its strings have climbed, if she has not found it", () => {
    expect(stalked(() => ({ looking: false }))).toEqual(["behind", expect.closeTo(full, 1)]);
  });

  it("strikes as she steps off the boards, never after", () => {
    const [does, at] = stalked((t) => ({ inside: t < 1.5, looking: t < 1.3 }));
    expect(does).toBe("behind");
    expect(at).toBeLessThan(1.55);
  });

  it("lets the radio finish its number, then does not keep her waiting", () => {
    const [does, at] = stalked((t) => ({ held: t < 7.7, looking: false }));
    expect(does).toBe("behind");
    expect(at).toBeGreaterThan(7.7 + Stalk.afterKnocks - 0.05);
    expect(at).toBeLessThan(8.5);
    expect(stalked((t) => ({ held: true, inside: t < 4 }))[0]).toBe("gone");
  });
});

describe("the tailor's blind", () => {
  it("is for someone on the road, near enough to hear it", () => {
    expect(tailorNear({ x: 22, y: 0, z: 56 })).toBe(true);
    expect(tailorNear({ x: 2, y: 0, z: 56 })).toBe(false);
    expect(tailorNear({ x: 24.9, y: 0.5, z: 44 })).toBe(false);
    // It does not cut in and out at the edge of it.
    const edge = { x: TAILOR.blind.x - 17.5, y: 0, z: 55 };
    expect(tailorNear(edge)).toBe(false);
    expect(tailorNear(edge, true)).toBe(true);
    expect(flatDistance(TAILOR.blind, SHOPS[7])).toBeLessThan(5);
  });
});

describe("the lamps going out", () => {
  it("come towards her: the farthest first, the one she stands by last", () => {
    const at = { x: 12, z: 59 };
    const order = darkOrder(at);
    expect(order).toHaveLength(SHOPS.length);
    expect(order.at(-1)).toBe(2);
    for (let i = 1; i < order.length; i++)
      expect(flatDistance(at, SHOPS[order[i]])).toBeLessThanOrEqual(
        flatDistance(at, SHOPS[order[i - 1]]),
      );
  });

  it("quicken, but never flash quicker than twice a second", () => {
    for (let i = 1; i < SHOPS.length; i++) {
      const gap = darkAt(i) - darkAt(i - 1);
      expect(gap).toBeGreaterThanOrEqual(LAMPS.last - 1e-9);
      expect(gap).toBeGreaterThan(0.5);
      if (i > 1) expect(gap).toBeLessThan(darkAt(i - 1) - darkAt(i - 2));
    }
  });

  it("each sink, catch once and go", () => {
    expect(dyingLamp(0)).toBe(1);
    expect(dyingLamp(LAMPS.dies)).toBe(0);
    let rises = 0;
    let up = false;
    for (let t = 0; t < LAMPS.dies; t += 0.01) {
      const rising = dyingLamp(t + 0.01) > dyingLamp(t) + 1e-6;
      if (rising && !up) rises++;
      up = rising;
    }
    expect(rises).toBe(1);
  });

  it("leave the gate's: it sinks, goes out with the blow, and comes back", () => {
    expect(junctionLamp(0)).toBe(1);
    expect(junctionLamp(LAMPS.holds - 0.1)).toBeGreaterThan(0.1);
    expect(junctionLamp(LAMPS.holds + 0.1)).toBe(0);
    expect(junctionLamp(LAMPS.junction)).toBe(1);
  });

  it("belong to the shop they hang in", () => {
    expect(shopAt({ x: 24.56, z: 46.17 })).toBe(7);
    expect(shopAt({ x: 11.64, z: 43.7 })).toBe(5);
    expect(shopAt({ x: -18.24, z: 46.56 })).toBe(6);
  });

  it("stutters in a street-wide brownout then surges and snaps each shop dark sequentially", () => {
    // Brownout warning dips sharply below 0.4 and returns to 1 at the boundary.
    expect(brownoutLevel(0)).toBe(1);
    expect(brownoutLevel(BROWNOUT_DURATION)).toBe(1);
    let minDip = 1;
    for (let t = 0; t <= BROWNOUT_DURATION; t += 0.01) minDip = Math.min(minDip, brownoutLevel(t));
    expect(minDip).toBeLessThan(0.35);

    // Shop blackout cascade starts at BROWNOUT_DURATION and accelerates toward Sora.
    expect(blackoutShopAt(0)).toBeCloseTo(BROWNOUT_DURATION, 4);
    for (let i = 1; i < SHOPS.length; i++) {
      const gap = blackoutShopAt(i) - blackoutShopAt(i - 1);
      expect(gap).toBeGreaterThanOrEqual(0.37);
      if (i > 1) expect(gap).toBeLessThan(blackoutShopAt(i - 1) - blackoutShopAt(i - 2));
    }

    // Surging electrical cut flares above 1.4x before snapping completely dark at SURGE_DIES.
    expect(surgingLamp(0)).toBe(1);
    expect(surgingLamp(SURGE_DIES)).toBe(0);
    let maxSurge = 0;
    for (let t = 0; t <= SURGE_DIES; t += 0.005) maxSurge = Math.max(maxSurge, surgingLamp(t));
    expect(maxSurge).toBeGreaterThan(1.4);
  });
});
