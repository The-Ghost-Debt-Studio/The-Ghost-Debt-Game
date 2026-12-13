import { describe, expect, it } from "vitest";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { KrasueBrain } from "@/episodes/ep1/entities/KrasueBrain";
import {
  KrasueFeast,
  STUPA_FEAST,
  TURNS,
  type FeastPhase,
  type FeastSense,
} from "@/episodes/ep1/entities/KrasueFeast";

const DT = 1 / 60;

function night() {
  const feast = new KrasueFeast();
  const at = new Vector3();
  const towards = new Vector3();
  feast.begin(at, towards);
  const sora: FeastSense = {
    eye: new Vector3(25.2, 1.58, -34),
    speed: 0,
    looking: true,
    lampOpen: true,
    crouched: false,
  };
  const run = (seconds: number, until?: () => boolean) => {
    for (let t = 0; t < seconds; t += DT) {
      const end = feast.step(DT, sora, at, towards);
      if (end !== "on") return end;
      if (until?.()) break;
    }
    return "on" as const;
  };
  const reach = (phase: FeastPhase) => run(20, () => feast.phase === phase);
  const comeUp = () => {
    sora.eye.z = -42.4;
    return reach("listening");
  };
  return { feast, at, towards, sora, run, reach, comeUp };
}

/** 1: looking straight at Sora; -1: her back to her. */
function facing(n: ReturnType<typeof night>): number {
  const to = n.sora.eye.subtract(n.at);
  to.y = 0;
  return Vector3.Dot(to.normalize(), n.towards);
}

describe("the Krasue at the stupas", () => {
  it("feeds behind the middle stupa for as long as Sora keeps away, and is left to it", () => {
    const n = night();
    expect(n.run(60)).toBe("on");
    expect(n.feast.phase).toBe("feeding");
    expect(n.feast.secret).toBe(true);
    expect(Vector3.Distance(n.at, STUPA_FEAST.feeds)).toBeLessThan(0.7);
    n.sora.eye.z = -20;
    expect(n.run(1)).toBe("left");
  });

  it("stops when Sora is near, and rises with her back to her", () => {
    const n = night();
    expect(n.comeUp()).toBe("on");
    expect(n.at.y).toBeGreaterThan(1.9);
    expect(facing(n)).toBeLessThan(-0.95);
  });

  it("turns, slowly, to a lit lamp, more slowly in the dark, and sees whoever is still standing", () => {
    for (const [lit, seconds] of [
      [true, TURNS.lit],
      [false, TURNS.dark],
    ] as const) {
      const n = night();
      n.comeUp();
      n.sora.lampOpen = lit;
      expect(n.run(seconds - 0.2)).toBe("on");
      expect(n.run(0.5)).toBe("spotted");
      expect(facing(n)).toBeGreaterThan(0.98);
    }
  });

  it("drifts by a hand's breadth from Sora, low and dark, and is gone", () => {
    const n = night();
    n.comeUp();
    n.sora.lampOpen = false;
    n.sora.crouched = true;
    n.sora.eye.y = 1;
    let nearest = Infinity;
    let seconds = 0;
    const end = n.run(30, () => {
      nearest = Math.min(nearest, Vector3.Distance(n.at, n.sora.eye));
      seconds += DT;
      return false;
    });
    expect(end).toBe("passed");
    expect(nearest).toBeLessThan(0.9);
    expect(nearest).toBeGreaterThan(0.55);
    expect(seconds).toBeLessThan(13);
  });

  it("is on Sora if she lights the lamp as she passes, or runs", () => {
    for (const [change, end] of [
      [{ lampOpen: true }, "spotted"],
      [{ crouched: false, speed: 4.25 }, "chased"],
    ] as const) {
      const n = night();
      n.comeUp();
      Object.assign(n.sora, { lampOpen: false, crouched: true });
      n.reach("passing");
      n.run(1.5);
      Object.assign(n.sora, change);
      expect(n.run(0.2)).toBe(end);
    }
  });

  it("waits as Sora bends over her offering, and rises when she looks up", () => {
    const n = night();
    n.sora.eye.z = -42.6;
    n.feast.hush();
    expect(n.feast.phase).toBe("hushed");
    n.reach("rising");
    expect(n.feast.phase).toBe("rising");
  });

  it("becomes a hunt, an alarm, or nothing at all, in the brain", () => {
    const go = (lamp: boolean, crouched: boolean, pace: number) => {
      const brain = new KrasueBrain();
      brain.summonFeast();
      expect(brain.feasting).toBe(true);
      expect(brain.engaged).toBe(true);
      const eye = new Vector3(25.2, crouched ? 1 : 1.58, -42.4);
      for (let t = 0; t < 30 && brain.feasting; t += DT) {
        if (brain.feast.phase === "listening") eye.z += pace * DT;
        brain.update(DT, eye, true, lamp, true, crouched);
      }
      return brain;
    };
    expect(go(true, false, 0).state).toBe("alert");
    expect(go(true, false, 4.25).state).toBe("hunting");
    const passed = go(false, true, 0);
    expect(passed.state).toBe("retreating");
    expect(passed.escapes).toBe(1);
  });
});
