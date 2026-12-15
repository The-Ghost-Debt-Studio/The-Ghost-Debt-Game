import { describe, expect, it } from "vitest";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { WalkerBrain, type WalkerTarget } from "@/episodes/ep1/act2/WalkerBrain";
import { housePath } from "@/episodes/ep1/data/houseNavigation";
import {
  doorwayPath,
  hearingRadius,
  sightRange,
  throughDoorways,
  WALKER_ROUTE,
  WALKER_SPEED,
  WARDROBES,
} from "@/episodes/ep1/data/walker";

const at = (x: number, y: number, z: number) => new Vector3(x, y, z);
const wardrobe = (index: number) => {
  const { at: place, yaw } = WARDROBES[index];
  return { at: place, front: place.add(at(Math.sin(yaw) * 1.1, 0, Math.cos(yaw) * 1.1)) };
};
/** Still and quiet in Kanha's wardrobe, out of everything's way. */
const hidden: WalkerTarget = { feet: at(40, 2.5, 25), concealed: true, quiet: true };
const run = (walker: WalkerBrain, sora: WalkerTarget, seconds: number, until?: () => boolean) => {
  for (let t = 0; t < seconds && walker.active && !until?.(); t += 0.05) walker.update(0.05, sora);
};

describe("hallway walker", () => {
  it("walks the actual stair route and pauses four seconds at Sok’s door", () => {
    const walker = new WalkerBrain();
    walker.start();
    let travel = 0;
    for (let k = 1; k <= 5; k++)
      travel += Vector3.Distance(WALKER_ROUTE[k - 1].at, WALKER_ROUTE[k].at);
    walker.update(travel / WALKER_SPEED + 0.15, hidden);
    expect(walker.position.equalsWithEpsilon(WALKER_ROUTE[5].at, 0.02)).toBe(true);
    expect(walker.waiting).toBe(true);
    walker.update(3.5, hidden);
    expect(walker.position.equalsWithEpsilon(WALKER_ROUTE[5].at, 0.02)).toBe(true);
    walker.update(2, hidden);
    // Into his room, towards the desk.
    expect(walker.position.x).toBeGreaterThan(0.5);
    run(walker, hidden, 120);
    expect(walker.state).toBe("complete");
  });

  it("stands over Sok's desk, at the foot of Kanha's bed, then pours water", () => {
    const walker = new WalkerBrain();
    walker.start();
    const seen = new Set<string>();
    for (let t = 0; t < 160 && walker.active; t += 0.1) {
      walker.update(0.1, hidden);
      if (walker.act) seen.add(walker.act);
      if (walker.act === "kanha") expect(walker.position.x).toBeLessThan(-5);
      if (walker.act === "desk") expect(walker.position.x).toBeGreaterThan(2);
    }
    expect([...seen]).toEqual(["desk", "kanha", "washing"]);
    expect(walker.state).toBe("complete");
  });

  it("catches an exposed Sora and resets to a fresh approach", () => {
    const walker = new WalkerBrain();
    walker.start();
    walker.update(0.1, { feet: walker.position.clone() });
    expect(walker.state).toBe("caught");
    walker.reset();
    expect(walker.active).toBe(false);
    walker.start();
    expect(walker.elapsed).toBe(0);
    expect(walker.state).toBe("walking");
  });

  it("protects a closed, dark wardrobe unless the walker physically touches it", () => {
    const walker = new WalkerBrain();
    walker.start();
    walker.update(0.1, { feet: walker.position.add(at(0.8, 0, 0)), concealed: true });
    expect(walker.active).toBe(true);
    walker.update(0.1, { feet: walker.position.clone(), concealed: true });
    expect(walker.state).toBe("caught");
  });

  it("hears normal and crouched steps at different ranges, but never a concealed player", () => {
    expect(hearingRadius(0.12)).toBe(2);
    expect(hearingRadius(0.35)).toBe(6);
    expect(hearingRadius(1)).toBe(10);
    const walker = new WalkerBrain();
    walker.start();
    walker.position.set(0, 2.5, -13.45);
    expect(walker.hear(at(2.5, 2.5, -13.45), 0.12, false)).toBe(false);
    expect(walker.hear(at(2.5, 2.5, -13.45), 0.35, true)).toBe(false);
    expect(walker.hear(at(2.5, 0, -13.45), 0.35, false)).toBe(false);
    expect(walker.hear(at(2.5, 2.5, -13.45), 0.35, false)).toBe(true);
    expect(walker.state).toBe("investigating");
  });

  it("investigates side-room sounds through the doorway, then rejoins its route", () => {
    const walker = new WalkerBrain();
    walker.start();
    // In the hall; a sound in the parlour, east of it, behind the partition.
    walker.position.set(-1, 2.5, -13.45);
    expect(walker.hear(at(-4.5, 2.5, -12.4), 0.35, false)).toBe(true);
    // Through the parlour's door (z -15.5 .. -14.6), not the wall.
    const into = doorwayPath(at(-1, 2.5, -13.45), at(-4.5, 2.5, -12.4));
    expect(into[0].z).toBeCloseTo(-15.05);
    expect(into[into.length - 1].equalsWithEpsilon(at(-4.5, 2.5, -12.4), 1e-6)).toBe(true);
    walker.update(0.5, hidden);
    expect(walker.position.z).toBeLessThan(-13.45);
    run(walker, hidden, 200);
    expect(walker.state).toBe("complete");
  });

  it("does not catch through a solid partition", () => {
    // The hall-parlour partition (x = -2.97): solid but for its door at z -15.5 .. -14.6.
    expect(throughDoorways(at(-2.7, 2.5, -13), at(-3.5, 2.5, -13))).toBe(false);
    expect(throughDoorways(at(-2.7, 2.5, -15.05), at(-3.5, 2.5, -15.05))).toBe(true);
    // The long corridor and Sok's study through its door; his bedroom through the wall.
    expect(throughDoorways(at(0, 2.5, -25.05), at(2.5, 2.5, -25.05))).toBe(true);
    expect(throughDoorways(at(0, 2.5, -27), at(2.5, 2.5, -27))).toBe(false);
    // The nailed back door and the padlocked logs room are walls.
    expect(throughDoorways(at(0, 2.5, -33.5), at(0, 2.5, -34.5))).toBe(false);
    expect(throughDoorways(at(0, 2.5, -32.25), at(2.5, 2.5, -32.25))).toBe(false);
    // Floors don't see each other.
    expect(throughDoorways(at(0, 2.5, -15), at(0, 0, -15))).toBe(false);
  });

  it("reaches Kanha's room from Sok's study by the long corridor", () => {
    const across = doorwayPath(at(4, 2.5, -25.5), at(-4, 2.5, -25.5));
    expect(across.length).toBeGreaterThanOrEqual(2);
    for (let k = 1; k < across.length; k++)
      expect(throughDoorways(across[k - 1], across[k])).toBe(true);
    // By the corridor's doorways (its walls at x = +-0.7).
    expect(across.some((p) => Math.abs(p.x) < 1.2)).toBe(true);
    expect(throughDoorways(at(4, 2.5, -25.5), at(-4, 2.5, -25.5))).toBe(false);
  });
});

describe("the walker after Sora", () => {
  const facing = (from: Vector3) => {
    const walker = new WalkerBrain();
    walker.start();
    walker.position.copyFrom(from);
    walker.direction = new Vector3(0, 0, -1);
    return walker;
  };

  it("sees a lamp across the house, but a dark, crouched girl only from close by", () => {
    expect(sightRange(true, false, true)).toBeGreaterThan(9);
    expect(sightRange(false, true, true)).toBeLessThan(sightRange(false, false, true));
    const sora = at(0, 2.5, -30);
    const lit = facing(at(0, 2.5, -23.5));
    lit.update(0.1, { feet: sora, lampOpen: true });
    expect(lit.state).toBe("alerted");
    const dark = facing(at(0, 2.5, -23.5));
    dark.update(0.1, { feet: sora });
    expect(dark.state).toBe("walking");
    // Not through a wall, however bright.
    const wall = facing(at(0, 2.5, -27));
    wall.update(0.1, { feet: at(2.5, 2.5, -27), lampOpen: true });
    expect(wall.state).toBe("walking");
  });

  it("stops, then comes faster than a walk and slower than a run", () => {
    const walker = facing(at(0, 2.5, -24));
    const sora = { feet: at(0, 2.5, -30.5), lampOpen: true };
    walker.update(0.05, sora);
    const stood = walker.position.clone();
    walker.update(0.5, sora);
    expect(walker.state).toBe("alerted");
    expect(walker.position.equalsWithEpsilon(stood, 1e-6)).toBe(true);
    run(walker, sora, 1, () => walker.state === "chasing");
    expect(walker.chases).toBe(1);
    const before = walker.position.clone();
    walker.update(1, sora);
    const pace = Vector3.Distance(before, walker.position);
    expect(pace).toBeGreaterThan(2.45);
    expect(pace).toBeLessThan(4.25);
    run(walker, sora, 5);
    expect(walker.state).toBe("caught");
  });

  it("searches where she lost Sora, then goes back to her round and leaves", () => {
    const walker = facing(at(0, 2.5, -24));
    run(walker, { feet: at(0, 2.5, -30), lampOpen: true }, 2, () => walker.state === "chasing");
    run(walker, hidden, 12, () => walker.state === "searching");
    expect(walker.state).toBe("searching");
    run(walker, hidden, 200);
    expect(walker.state).toBe("complete");
  });

  it("tears open the wardrobe she saw Sora get into", () => {
    const spot = wardrobe(0);
    const walker = facing(at(1.5, 2.5, -25.6));
    walker.direction = new Vector3(1, 0, 0);
    const sora = { feet: spot.front, lampOpen: true };
    run(walker, sora, 2, () => walker.state === "chasing");
    run(walker, { feet: spot.at, concealed: true, quiet: true, wardrobe: spot }, 4);
    expect(walker.state).toBe("caught");
  });

  it("stops in front of the doors, not in the wardrobe, while Sora gets in", () => {
    const spot = wardrobe(1);
    const walker = facing(at(0, 2.5, -24.5));
    run(walker, { feet: at(0, 2.5, -30), lampOpen: true }, 2, () => walker.state === "chasing");
    walker.position.set(0, 2.5, -33);
    run(walker, { feet: spot.front }, 1);
    run(walker, { feet: spot.at, wardrobe: spot }, 0.5);
    const sora = { feet: spot.at, concealed: true, quiet: true, wardrobe: spot };
    let nearest = Infinity;
    for (let t = 0; t < 14 && walker.active; t += 0.05) {
      walker.update(0.05, sora);
      nearest = Math.min(nearest, Vector3.Distance(walker.position, spot.at));
    }
    expect(nearest).toBeGreaterThan(1.05);
  });

  it("only listens at it when Sora was out of her sight in time", () => {
    const spot = wardrobe(1);
    const walker = facing(at(0, 2.5, -24.5));
    run(walker, { feet: at(0, 2.5, -30), lampOpen: true }, 2, () => walker.state === "chasing");
    // Out of sight in Kanha's room for a second and a half, then shut in.
    run(walker, { feet: spot.front }, 0.05);
    let listened = false;
    walker.position.set(0, 2.5, -33);
    run(walker, { feet: spot.front }, 1.5);
    for (let t = 0; t < 240 && walker.active; t += 0.05) {
      walker.update(0.05, { feet: spot.at, concealed: true, quiet: true, wardrobe: spot });
      listened ||= walker.inspectingWardrobe;
    }
    expect(listened).toBe(true);
    expect(walker.state).toBe("complete");
  });

  it("comes down the stairs after Sora when she leaves the house, and still ends", () => {
    const walker = facing(at(0, 2.5, -15));
    walker.elapsed = 20;
    const yard = { feet: at(-10, 0, -14) };
    let lowest = Infinity;
    for (let t = 0; t < 40 && walker.active; t += 0.05) {
      walker.update(0.05, yard);
      lowest = Math.min(lowest, walker.position.y);
    }
    expect(lowest).toBe(0);
    const far = { feet: at(60, 0, 60) };
    const again = new WalkerBrain();
    again.start();
    run(again, far, 400);
    expect(again.state).toBe("complete");
    expect(again.elapsed).toBeLessThan(330);
  });

  it("never passes through a wall or a floor on a long chase round the house", () => {
    const walker = facing(at(0, 2.5, -13));
    const round = [
      at(0, 2.5, -16),
      at(-4.5, 2.5, -13),
      at(-4.5, 2.5, -24.5),
      at(4, 2.5, -26),
      at(4.3, 2.5, -29),
      at(0, 2.5, -31),
      at(-5, 0, -28),
      at(0, 0, -20),
      at(-9, 0, -14),
      at(0, 2.5, -12.5),
    ];
    const sora = { feet: round[0].clone(), lampOpen: true };
    let way: Vector3[] = [];
    let goal = 0;
    let last = walker.position.clone();
    for (let t = 0; t < 60 && walker.active; t += 0.05) {
      if (!way.length) way = housePath(sora.feet, round[++goal % round.length]);
      let travel = 4.2 * 0.05;
      while (travel > 0 && way.length) {
        const to = way[0].subtract(sora.feet);
        const d = to.length();
        if (d > travel) sora.feet.addInPlace(to.scale(travel / d));
        else sora.feet.copyFrom(way.shift()!);
        travel -= d;
      }
      walker.update(0.05, sora);
      expect(Vector3.Distance(last, walker.position)).toBeLessThan(0.2);
      if (Math.abs(last.y - 2.5) < 0.01 && Math.abs(walker.position.y - 2.5) < 0.01)
        expect(throughDoorways(last, walker.position)).toBe(true);
      last = walker.position.clone();
    }
    expect(walker.chases).toBeGreaterThan(0);
  });
});
