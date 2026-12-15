import { describe, expect, it } from "vitest";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  ESCAPE_INSPECT_SECONDS,
  ESCAPE_RISE,
  EscapeBrain,
  escapePace,
  inEscapeSanctuary,
} from "@/episodes/ep1/act3/EscapeBrain";
import { RoamerBrain } from "@/episodes/ep1/act3/RoamerBrain";
import { groundClear, housePath, levelOf, stairAt } from "@/episodes/ep1/data/houseNavigation";
import { throughDoorways, WARDROBES } from "@/episodes/ep1/data/walker";

const DT = 1 / 60;
const RUN = 4.25;

/** Sora going along the real way round the house at `speed`, stop by stop. */
function runner(from: Vector3, stops: Vector3[], speed: number) {
  const at = from.clone();
  let path: Vector3[] = [];
  return {
    at,
    step(dt: number) {
      if (!path.length && stops.length) path = housePath(at, stops.shift()!, ["trapdoor"]);
      let travel = dt * speed;
      while (path.length && travel > 0) {
        const to = path[0].subtract(at);
        const d = to.length();
        at.addInPlace(to.scale(Math.min(1, travel / Math.max(d, 1e-6))));
        if (d > travel) break;
        travel -= d;
        path.shift();
      }
    },
  };
}

const STUDY = new Vector3(1.2, 2.5, -25.05);
const ALTAR = new Vector3(0, 0, -14.5);
/** The front way: the nearer back stair is behind her. */
const PORCH = new Vector3(0, 2.5, -10.75);

describe("the run from the study to the altar", () => {
  it("lets a Sora who runs reach the altar, with her close behind", () => {
    const brain = new EscapeBrain();
    brain.start();
    const sora = runner(STUDY, [PORCH.clone(), ALTAR.clone()], RUN);
    let closest = Infinity;
    for (let t = 0; t < 30 && brain.active; t += DT) {
      sora.step(DT);
      brain.update(DT, sora.at);
      closest = Math.min(closest, Vector3.Distance(sora.at, brain.position));
    }
    expect(brain.state).toBe("escaped");
    expect(closest).toBeGreaterThan(1.05);
    expect(Vector3.Distance(sora.at, brain.position)).toBeLessThan(13);
  });

  it("catches a Sora who only walks", () => {
    const brain = new EscapeBrain();
    brain.start();
    const sora = runner(STUDY, [PORCH.clone(), ALTAR.clone()], 2.45);
    for (let t = 0; t < 30 && brain.active; t += DT) {
      sora.step(DT);
      brain.update(DT, sora.at);
    }
    expect(brain.state).toBe("caught");
  });

  it("stands a moment before she comes, and comes a little slower after each catch", () => {
    const brain = new EscapeBrain();
    brain.start();
    const spawn = brain.position.clone();
    brain.update(ESCAPE_RISE - 0.1, STUDY);
    expect(brain.position.equalsWithEpsilon(spawn)).toBe(true);
    const took = () => {
      brain.start();
      let t = 0;
      for (; t < 20 && brain.active; t += DT) brain.update(DT, new Vector3(0, 2.5, -14));
      brain.reset();
      return t;
    };
    const first = took();
    expect(brain.retries).toBe(1);
    expect(took()).toBeGreaterThan(first);
  });

  it("never goes through a wall, a floor or a post, even when Sora doubles back upstairs", () => {
    const brain = new EscapeBrain();
    brain.start();
    const yard = new Vector3(8.6, 0, -8);
    const back = new Vector3(0, 0, -30);
    const hall = new Vector3(0, 2.5, -14);
    const sora = runner(STUDY, [yard, hall, yard.clone(), back, hall.clone()], RUN);
    const was = brain.position.clone();
    for (let t = 0; t < 45 && brain.active; t += DT) {
      sora.step(DT);
      if (inEscapeSanctuary(sora.at)) continue;
      brain.update(DT, sora.at);
      const now = brain.position;
      expect(Vector3.Distance(was, now)).toBeLessThan(0.12);
      if (!stairAt(was) && !stairAt(now)) {
        expect(levelOf(was)).toBe(levelOf(now));
        const open = levelOf(now) === "ground" ? groundClear(was, now) : throughDoorways(was, now);
        expect(open, `${was.toString()} -> ${now.toString()}`).toBe(true);
      }
      was.copyFrom(now);
    }
  });

  it("runs faster the further she has fallen behind", () => {
    expect(escapePace(1)).toBeLessThan(RUN);
    expect(escapePace(12)).toBeGreaterThan(RUN);
    expect(escapePace(5)).toBeGreaterThan(escapePace(3));
  });

  it("lets a quiet concealed Sora survive wardrobe inspection and retreat so she can escape", () => {
    const brain = new EscapeBrain();
    brain.start();
    const h1 = WARDROBES[0];
    const front = h1.at.add(new Vector3(Math.sin(h1.yaw) * 1.1, 0, Math.cos(h1.yaw) * 1.1));
    const hiding = {
      concealed: true,
      wardrobe: { front, at: h1.at.clone() },
      entering: false,
      quiet: true,
      lampOpen: false,
    };
    let sawInspect = false;
    let sawRetreat = false;
    for (let t = 0; t < 20 && brain.active; t += DT) {
      brain.update(DT, h1.at, hiding);
      if (brain.inspectingWardrobe) sawInspect = true;
      if (brain.retreatingFromWardrobe) {
        sawRetreat = true;
        break;
      }
    }
    expect(brain.state).toBe("chasing");
    expect(sawInspect).toBe(true);
    expect(sawRetreat).toBe(true);
    // Ghost backs away north so Sora can step out and sprint downstairs
    const distAtRetreat = Vector3.Distance(brain.position, front);
    for (let t = 0; t < 2.0 && brain.active; t += DT) {
      brain.update(DT, h1.at, hiding);
    }
    expect(Vector3.Distance(brain.position, front)).toBeGreaterThan(distAtRetreat + 2.5);
  });

  it("catches Sora inside the wardrobe if her lamp is open or she gasps while inspected", () => {
    const h1 = WARDROBES[0];
    const front = h1.at.add(new Vector3(Math.sin(h1.yaw) * 1.1, 0, Math.cos(h1.yaw) * 1.1));
    // Open lamp case
    const lampBrain = new EscapeBrain();
    lampBrain.start();
    for (let t = 0; t < 15 && lampBrain.active; t += DT) {
      lampBrain.update(DT, h1.at, {
        concealed: false,
        wardrobe: { front, at: h1.at.clone() },
        entering: false,
        quiet: true,
        lampOpen: true,
      });
    }
    expect(lampBrain.state).toBe("caught");

    // Failed breath-hold (gasp) during inspection
    const gaspBrain = new EscapeBrain();
    gaspBrain.start();
    let inspectedFor = 0;
    for (let t = 0; t < 15 && gaspBrain.active; t += DT) {
      if (gaspBrain.inspectingWardrobe) inspectedFor += DT;
      const quiet = inspectedFor < ESCAPE_INSPECT_SECONDS * 0.4;
      gaspBrain.update(DT, h1.at, {
        concealed: quiet,
        wardrobe: { front, at: h1.at.clone() },
        entering: false,
        quiet,
        lampOpen: false,
      });
    }
    expect(gaspBrain.state).toBe("caught");
  });
});

describe("the roamer losing Sora", () => {
  it("looks round the place instead of standing on it, then goes back to her round", () => {
    const roamer = new RoamerBrain();
    roamer.start();
    const noise = new Vector3(-2, 0, -26);
    roamer.position.set(-2.1, 0, -26.5);
    expect(roamer.hear(noise, 0.6, true)).toBe(true);
    const far = new Vector3(40, 0, 0);
    let widest = 0;
    let seconds = 0;
    for (; seconds < 40 && roamer.state === "investigating"; seconds += DT) {
      roamer.update(DT, far, false, false);
      widest = Math.max(widest, Vector3.Distance(roamer.position, noise));
    }
    expect(roamer.state).toBe("patrol");
    expect(widest).toBeGreaterThan(1.2);
    expect(seconds).toBeGreaterThan(5);
    expect(seconds).toBeLessThan(20);
  });
});
