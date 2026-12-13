import { describe, expect, it } from "vitest";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  KRASUE_HUNT_HIDE_SECONDS,
  KrasueHunt,
  type HuntPhase,
  type HuntSense,
} from "@/episodes/ep1/entities/KrasueHunt";

const DT = 1 / 60;

/** Sora on open ground, and the Krasue behind her. */
function chase(gap = 8) {
  const hunt = new KrasueHunt();
  hunt.begin();
  const at = new Vector3(0, 2, -gap);
  const towards = new Vector3(0, 0, 1);
  const sora: HuntSense = {
    eye: new Vector3(0, 1.58, 0),
    speed: 0,
    facing: { x: 0, z: 1 },
    looking: false,
    lampOpen: false,
    low: false,
    clear: () => true,
  };
  let end: "on" | "lost" | "caught" = "on";
  const seen: HuntPhase[] = [];
  const run = (seconds: number, each?: () => boolean | void) => {
    for (let t = 0; t < seconds && end === "on"; t += DT) {
      sora.eye.z += sora.speed * DT;
      end = hunt.step(DT, sora, at, towards);
      if (seen.at(-1) !== hunt.phase) seen.push(hunt.phase);
      if (each?.()) break;
    }
    return end;
  };
  const hide = () => {
    sora.speed = 0;
    sora.low = true;
    sora.eye.y = 1;
  };
  return { hunt, at, towards, sora, seen, run, hide };
}

describe("the Krasue's chase", () => {
  it("nearly has a runner, falls back, goes dark, and bursts out ahead, but never takes one who keeps running", () => {
    const c = chase();
    c.sora.speed = 4.25;
    let nearest = Infinity;
    let passed = Infinity;
    expect(
      c.run(30, () => {
        const d = Vector3.Distance(c.at, c.sora.eye);
        if (c.hunt.phase === "surge") nearest = Math.min(nearest, d);
        if (c.hunt.phase === "burst") passed = Math.min(passed, d);
      }),
    ).toBe("on");
    expect(c.hunt.surges).toBeGreaterThanOrEqual(2);
    expect(c.hunt.bursts).toBeGreaterThanOrEqual(1);
    expect(nearest).toBeLessThan(2.6);
    expect(nearest).toBeGreaterThan(1.45);
    // By her face, not through it.
    expect(passed).toBeLessThan(1.3);
    expect(passed).toBeGreaterThan(0.6);
  });

  it("leaves one who is out of breath the time to hide after the first surge", () => {
    const c = chase();
    c.sora.speed = 2.45;
    c.run(10, () => c.hunt.surges === 1 && c.hunt.phase === "press");
    expect(c.hunt.phase).toBe("press");
    expect(c.run(1)).toBe("on");
    // Walking on is not enough.
    expect(c.run(8)).toBe("caught");
  });

  it("can be hidden from right after a surge, at arm's length", () => {
    const c = chase();
    c.sora.speed = 2.45;
    c.run(10, () => c.hunt.surges === 1 && c.hunt.phase === "press");
    c.hide();
    expect(c.run(1)).toBe("on");
    expect(c.hunt.phase).toBe("search");
  });

  it("vanishes only behind Sora's back, in silence, and comes out where she is facing", () => {
    const c = chase();
    c.sora.speed = 4.25;
    c.sora.looking = true;
    c.run(12);
    expect(c.hunt.vanishes).toBe(0);
    c.sora.looking = false;
    let dark = 0;
    c.run(8, () => {
      if (c.hunt.unseen) dark += DT;
      return c.hunt.phase === "burst";
    });
    expect(dark).toBeGreaterThan(1.1);
    expect(dark).toBeLessThan(2.6);
    const out = c.at.subtract(c.sora.eye);
    expect(out.z / out.length()).toBeGreaterThan(0.7);
    expect(out.length()).toBeGreaterThan(6);
  });

  it("never comes out of a wall: with nothing open ahead she is behind again", () => {
    const c = chase();
    c.sora.speed = 4.25;
    c.sora.clear = (_x, z) => z < c.sora.eye.z + 1;
    c.run(20);
    expect(c.hunt.vanishes).toBeGreaterThan(0);
    expect(c.hunt.bursts).toBe(0);
  });

  it("hangs over Sora as she hides, comes down to her face, and leaves if she keeps still", () => {
    const c = chase();
    c.sora.speed = 4.25;
    c.run(4);
    c.hide();
    let nearest = Infinity;
    let seconds = 0;
    let seen = 0;
    const end = c.run(12, () => {
      seconds += DT;
      const to = c.at.subtract(c.sora.eye);
      if (c.hunt.leaning && to.length() < 1.25 && to.z / to.length() > 0.85) seen += DT;
      nearest = Math.min(nearest, Vector3.Distance(c.at, c.sora.eye));
    });
    expect(end).toBe("lost");
    expect(c.seen.at(-1)).toBe("search");
    expect(nearest).toBeLessThan(1.25);
    // In front of her eyes, not at the edge of them.
    expect(seen).toBeGreaterThan(0.8);
    expect(seconds).toBeCloseTo(KRASUE_HUNT_HIDE_SECONDS, 0);
  });

  it("finds her if she moves or lights the lamp, and not for a twitch", () => {
    for (const give of ["move", "lamp", "twitch"] as const) {
      const c = chase(4);
      c.hide();
      c.run(3);
      expect(c.hunt.phase).toBe("search");
      if (give === "lamp") c.sora.lampOpen = true;
      else c.sora.speed = 1.35;
      c.run(give === "twitch" ? 0.1 : 0.4);
      c.sora.speed = 0;
      c.run(0.05);
      expect(c.hunt.found).toBe(give === "twitch" ? 0 : 1);
      if (give !== "twitch") expect(c.hunt.phase).toBe("press");
    }
  });
});
