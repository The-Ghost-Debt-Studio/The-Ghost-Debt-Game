import { describe, expect, it } from "vitest";
import { Flags } from "@/core/Flags";
import {
  CLOTH,
  FIELD_SPOTS,
  HOUSE_FLOOR,
  HUT_SPOT,
  MONKS,
  PACE,
  POWER,
  ROAD_GAP,
  SHOP_CLOSINGS,
  bulbSag,
  clothDue,
  cushionRise,
  facing,
  fieldSpot,
  gateTravel,
  hauntFlag,
  houseDoorwayDue,
  housePassDue,
  housePassRoute,
  hutDue,
  monksDue,
  onRoad,
  onTrack,
  shopCloseDue,
  threadDue,
  threadPull,
  walkwayDue,
  wellHeardDue,
} from "@/episodes/ep1/data/villageHaunts";
import { CURSED_CLOCK_TIME, EpisodeClockState } from "@/episodes/ep1/clock/EpisodeClock";

const at = (x: number, y: number, z: number) => ({ x, y, z });
const towards = (from: { x: number; z: number }, to: { x: number; z: number }) => ({
  x: to.x - from.x,
  z: to.z - from.z,
});

describe("the village's night", () => {
  it("saves every beat under its own flag", () => {
    expect(hauntFlag("field")).toBe("ep1.haunt.field");
    expect(hauntFlag("jar")).toBe("ep1.haunt.jar");
  });

  it("measures facing on the ground", () => {
    expect(facing({ x: 0, z: 1 }, { x: 0, z: 0 }, { x: 0, z: 5 })).toBeCloseTo(1);
    expect(facing({ x: 0, z: 1 }, { x: 0, z: 0 }, { x: 0, z: -5 })).toBeCloseTo(-1);
    expect(facing({ x: 0, z: 1 }, { x: 0, z: 0 }, { x: 5, z: 0 })).toBeCloseTo(0);
  });

  it("closes a shop only when Sora is out on the road, a way off, looking at it", () => {
    const dentist = SHOP_CLOSINGS.find((c) => c.shop === 6)!.door;
    const feet = at(-11.4, 0.1, 54.5);
    const look = towards(feet, dentist);
    expect(onRoad(feet)).toBe(true);
    expect(shopCloseDue(feet, look, dentist, PACE.opening + 1, ROAD_GAP + 1)).toBe(true);
    // Not in the first moments, nor straight after another closed.
    expect(shopCloseDue(feet, look, dentist, PACE.opening - 1, ROAD_GAP + 1)).toBe(false);
    expect(shopCloseDue(feet, look, dentist, PACE.opening + 1, ROAD_GAP - 1)).toBe(false);
    // Not behind her, not right at its door, not from inside the farmstead.
    expect(shopCloseDue(feet, { x: -look.x, z: -look.z }, dentist, 99, 99)).toBe(false);
    expect(shopCloseDue(at(-11.4, 0.1, 48.2), look, dentist, 99, 99)).toBe(false);
    expect(shopCloseDue(at(0, 0, 30), look, dentist, 99, 99)).toBe(false);
  });

  it("keeps the shops holding the gate's clues open", () => {
    for (const clueShop of [0, 2, 5])
      expect(SHOP_CLOSINGS.some((c) => c.shop === clueShop)).toBe(false);
  });

  it("hauls a gate shut in pulls, never back, ending across the doorway", () => {
    let last = 0;
    for (let t = 0; t <= 5; t += 0.05) {
      const v = gateTravel(t);
      expect(v).toBeGreaterThanOrEqual(last - 1e-9);
      last = v;
    }
    expect(gateTravel(0)).toBe(0);
    expect(gateTravel(5)).toBe(1);
    // A catch between pulls: it stops a moment at the first pull's end.
    expect(gateTravel(1.4)).toBeCloseTo(gateTravel(1.55), 5);
  });

  it("puts the woman in the paddies at the edge of Sora's sight, not dead ahead", () => {
    const feet = at(-2.6, 0, 29);
    const north = { x: 0, z: -1 };
    const spot = fieldSpot(feet, north);
    expect(spot).not.toBeNull();
    const c = facing(north, feet, spot!);
    expect(c).toBeGreaterThan(0.47);
    expect(c).toBeLessThan(0.98);
    // Looking straight at a spot, or straight away from both, puts no one there.
    expect(fieldSpot(feet, towards(feet, FIELD_SPOTS[0]))).not.toEqual(FIELD_SPOTS[0]);
    expect(fieldSpot(feet, { x: 0, z: 1 })).toBeNull();
    expect(onTrack(feet)).toBe(true);
    expect(onTrack(at(20, 0, 24))).toBe(false);
    // Facing back down the track to the gate: nobody.
    expect(fieldSpot(feet, { x: 0, z: 1 })).toBeNull();
  });

  it("brings her nearer after a mistake, never at Sora", () => {
    const feet = at(-2.6, 0, 29);
    const north = { x: 0, z: -1 };
    const far = fieldSpot(feet, north)!;
    const near = fieldSpot(feet, north, 8)!;
    const d = (p: { x: number; z: number }) => Math.hypot(p.x - feet.x, p.z - feet.z);
    expect(d(near)).toBeLessThan(d(far));
    expect(d(near)).toBeGreaterThan(4.9);
  });

  it("lets the well be heard from the track, before it is reached", () => {
    expect(wellHeardDue(at(0, 0, 40))).toBe(true);
    expect(wellHeardDue(at(-9, 0, 35))).toBe(false);
    expect(wellHeardDue(at(0, 0, 0))).toBe(false);
  });

  it("shows the woman at the hut from behind, from the path", () => {
    const feet = at(38, 0, -24);
    expect(hutDue(feet, towards(feet, HUT_SPOT))).toBe(true);
    expect(hutDue(feet, { x: 0, z: 1 })).toBe(false);
    expect(hutDue(at(39.5, 0, -32), { x: 0, z: -1 })).toBe(false);
  });

  it("sees the walkway from the yard, not from the walkway", () => {
    const feet = at(14, 0, -10);
    expect(walkwayDue(feet, { x: 0, z: -1 })).toBe(true);
    expect(walkwayDue(at(14, 2.5, -19.15), { x: -1, z: 0 })).toBe(false);
  });

  it("pulls the thread before the coffin while Sora looks at it", () => {
    const feet = at(-1.5, 0, -14.5);
    expect(threadDue(feet, { x: 0, z: -1 })).toBe(true);
    expect(threadDue(feet, { x: 0, z: 1 })).toBe(false);
    expect(threadPull(0)).toBe(0);
    expect(threadPull(1)).toBe(1);
    expect(threadPull(3.1)).toBe(0);
  });

  it("raises the monks' cushion slowly, once seen", () => {
    const feet = at(0, 0, -14);
    expect(monksDue(feet, towards(feet, MONKS.cushion))).toBe(true);
    expect(cushionRise(0)).toBe(0);
    expect(cushionRise(2)).toBeGreaterThan(0.3);
    expect(cushionRise(2)).toBeLessThan(0.8);
    expect(cushionRise(20)).toBeGreaterThan(0.99);
  });

  it("shows her shadow on the cloth only from inside the funeral", () => {
    const mid = { x: CLOTH.x, z: (CLOTH.z0 + CLOTH.z1) / 2 };
    const inside = at(1.2, 0, -15);
    expect(clothDue(inside, towards(inside, mid))).toBe(true);
    const outside = at(8, 0, -15.2);
    expect(clothDue(outside, towards(outside, mid))).toBe(false);
  });

  it("lets the bulb sag and stay weak when the power goes", () => {
    expect(bulbSag(0)).toBe(1);
    expect(bulbSag(POWER.sag * 0.6)).toBeLessThan(1);
    expect(bulbSag(POWER.sag + 1)).toBe(POWER.level);
    expect(bulbSag(1000)).toBe(POWER.level);
  });

  it("triggers the fast indoor float-by only upstairs along a wall-free corridor or hall sightline", () => {
    const corridor = at(0, HOUSE_FLOOR, -24.2);
    const north = { x: 0, z: -1 };
    expect(housePassDue(corridor, north)).toBe(true);
    const route = housePassRoute(corridor, north)!;
    expect(route.from.z).toBeLessThan(corridor.z - 5);
    expect(route.to.z).toBeGreaterThan(corridor.z + 0.5);
    expect(Math.abs(route.from.x)).toBeLessThanOrEqual(0.45);
    // Also supports lateral fast crossing in the wide main front hall.
    const hall = at(0, HOUSE_FLOOR, -13.4);
    expect(housePassDue(hall, north)).toBe(true);
    const hallRoute = housePassRoute(hall, north)!;
    expect(Math.abs(hallRoute.from.x - hallRoute.to.x)).toBeGreaterThan(4);
    // Never outdoors on the ground or looking sideways into a wall.
    expect(housePassDue(at(0, 0, -24.2), north)).toBe(false);
    expect(housePassDue(corridor, { x: 1, z: 0 })).toBe(false);
    // Studio-style doorway apparition triggers when looking down the upstairs corridor.
    expect(houseDoorwayDue(at(0, HOUSE_FLOOR, -24.5), north)).toBe(true);
    expect(houseDoorwayDue(at(0, HOUSE_FLOOR, -24.5), { x: 0, z: 1 })).toBe(false);
  });
});

describe("EpisodeClockState", () => {
  it("tracks story time, polls milestones once, and glitches to 20:12 cleanly", () => {
    const flags = new Flags();
    flags.set("ep1.clock", "23:30");
    const clock = new EpisodeClockState(flags);
    expect(clock.rawTime).toBe("23:30");
    expect(clock.displayTime).toBe("23:30");
    expect(clock.pollMilestone()).toBeNull();

    flags.set("ep1.clock", "01:00");
    const m = clock.pollMilestone();
    expect(m).toEqual({ time: "01:00", label: "The First Watch" });
    expect(clock.pollMilestone()).toBeNull();

    expect(clock.advance("02:00")).toEqual({ time: "02:00", label: "Beneath the Stilts" });
    expect(clock.advance("02:00")).toBeNull();

    clock.triggerGlitch(5);
    expect(clock.glitched).toBe(true);
    expect(clock.displayTime).toBe(CURSED_CLOCK_TIME);
    clock.update(3);
    expect(clock.glitched).toBe(true);
    clock.update(3);
    expect(clock.glitched).toBe(false);
    expect(clock.displayTime).toBe("02:00");
  });
});
