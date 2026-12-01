import { describe, expect, it } from "vitest";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  BROWNOUT,
  HAUNT_TIMING,
  JUMPSCARE_TRIGGER,
  MAINS_RETURN,
  STUDIO_DOORS,
  STUDIO_HAUNT_SPOTS,
  angleTo,
  apparitionInFront,
  brownoutAt,
  inBackRoom,
  inBathroom,
  inFrontStudio,
  isDoorWalkablyOpen,
  jumpscareActionTriggered,
  mainsReturnAt,
  runtime,
  studioScareFlag,
  studioSpaceAt,
  tungstenAt,
  yawDeltaDegrees,
} from "@/episodes/ep1/data/studioScares";
import { Lightning } from "@/render/weather/Lightning";

const eyeAt = (x: number, y: number) => runtime(x, y, 1.58);
const looking = (dx: number, dy: number) => new Vector3(-dx, 0, -dy).normalize();
const NORTH = looking(0, 1);
const SOUTH = looking(0, -1);
const EAST = looking(1, 0);

describe("action-synced studio haunting", () => {
  it("defines distinct floor-anchored spots inside each studio room", () => {
    const drawer = runtime(STUDIO_HAUNT_SPOTS.drawer.x, STUDIO_HAUNT_SPOTS.drawer.y, 0);
    const bedroom = runtime(STUDIO_HAUNT_SPOTS.bedroomDoor.x, STUDIO_HAUNT_SPOTS.bedroomDoor.y, 0);
    const bath = runtime(STUDIO_HAUNT_SPOTS.bathDoor.x, STUDIO_HAUNT_SPOTS.bathDoor.y, 0);
    const satchel = runtime(STUDIO_HAUNT_SPOTS.satchel.x, STUDIO_HAUNT_SPOTS.satchel.y, 0);
    expect(inFrontStudio(drawer)).toBe(true);
    expect(inBackRoom(bedroom)).toBe(true);
    expect(inBathroom(bedroom)).toBe(false);
    expect(inBathroom(bath)).toBe(true);
    expect(inBackRoom(satchel)).toBe(true);
  });

  it("triggers the post-call jumpscare strictly on player turn or movement, never while idle", () => {
    const start = runtime(3.2, 6.8, 0);
    const startYaw = 0.5;
    // Standing completely still: never triggers.
    expect(jumpscareActionTriggered(startYaw, startYaw, start, start)).toBe(false);
    // Small glance (< threshold): does not trigger.
    expect(
      jumpscareActionTriggered(
        startYaw,
        startYaw + ((JUMPSCARE_TRIGGER.turnDeg - 10) * Math.PI) / 180,
        start,
        start,
      ),
    ).toBe(false);
    // Deliberate turn away (>= threshold): triggers immediately.
    expect(
      jumpscareActionTriggered(
        startYaw,
        startYaw + ((JUMPSCARE_TRIGGER.turnDeg + 5) * Math.PI) / 180,
        start,
        start,
      ),
    ).toBe(true);
    // Handles ±π wrap-around cleanly.
    expect(yawDeltaDegrees(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo((0.2 * 180) / Math.PI, 2);
    // Stepping away without turning also triggers.
    expect(
      jumpscareActionTriggered(
        startYaw,
        startYaw,
        start,
        runtime(3.2, 6.8 + JUMPSCARE_TRIGGER.moveMeters + 0.1, 0),
      ),
    ).toBe(true);
  });

  it("places close-up and flare apparitions ahead of Sora clamped inside her current room", () => {
    const frontEye = eyeAt(2.2, 3.0);
    const frontSpot = apparitionInFront(frontEye, NORTH, JUMPSCARE_TRIGGER.distance);
    expect(frontSpot.y).toBe(0);
    expect(inFrontStudio(frontSpot)).toBe(true);

    // Even standing right next to a bathroom wall, clamps inside the bathroom floor.
    const bathEye = eyeAt(2.9, 16.2);
    const bathSpot = apparitionInFront(bathEye, NORTH, 2.5);
    expect(inBathroom(bathSpot)).toBe(true);
  });

  it("uses brief flash-and-vanish durations for still apparitions and jumpscare", () => {
    expect(HAUNT_TIMING.apparitionHold).toBeGreaterThan(0.3);
    expect(HAUNT_TIMING.apparitionCut).toBeGreaterThan(0);
    expect(HAUNT_TIMING.jumpscareHold).toBeGreaterThan(0.2);
    expect(HAUNT_TIMING.jumpscareHold).toBeLessThan(HAUNT_TIMING.apparitionHold);
    expect(studioScareFlag("jumpscare")).toBe("ep1.scare.studio.jumpscare");
    expect(studioScareFlag("satchel")).toBe("ep1.scare.studio.satchel");
  });
});

describe("brownout and mains return lighting curves", () => {
  it("sags, flickers, reddens and dies, and comes back weak after the call", () => {
    expect(HAUNT_TIMING.satchelDone).toBeGreaterThan(BROWNOUT.length);
    expect(brownoutAt(0)).toBe(1);
    expect(brownoutAt(BROWNOUT.length)).toBe(0);
    expect(brownoutAt(1.05)).toBeLessThan(0.6);
    expect(brownoutAt(1.05)).toBeGreaterThan(0.2);
    for (let t = 0; t < BROWNOUT.length; t += 0.01) {
      expect(brownoutAt(t)).toBeGreaterThanOrEqual(0);
      expect(brownoutAt(t)).toBeLessThanOrEqual(1);
    }
    expect(mainsReturnAt(0)).toBe(0);
    expect(mainsReturnAt(0.4)).toBeLessThan(0.1);
    expect(mainsReturnAt(MAINS_RETURN.rise + 1)).toBe(MAINS_RETURN.level);
    expect(tungstenAt(1)).toEqual([1, 1, 1]);
    const [r, g, b] = tungstenAt(0.2);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });
});

describe("the studio's doors, rooms and lightning", () => {
  it("maps Sora's floor position to studio, back bedroom, and tiled bathroom acoustics", () => {
    expect(studioSpaceAt(eyeAt(2.3, 2.5))).toBe("studio");
    expect(studioSpaceAt(eyeAt(1.8, 11.5))).toBe("studioBack");
    expect(studioSpaceAt(eyeAt(1.7, 15.2))).toBe("bathroom");
    expect(inBathroom(eyeAt(1.7, 15.2))).toBe(true);
  });

  it("measures how far round from her view something is, along the floor", () => {
    const eye = eyeAt(2, 2);
    expect(angleTo(eye, NORTH, eyeAt(2, 5))).toBeCloseTo(0);
    expect(angleTo(eye, NORTH, eyeAt(2, 0))).toBeCloseTo(180);
    expect(angleTo(eye, NORTH, eyeAt(4, 2))).toBeCloseTo(90);
    expect(angleTo(eye, EAST, eyeAt(4, 2))).toBeCloseTo(0);
    expect(angleTo(eye, SOUTH, eyeAt(2, 5))).toBeCloseTo(180);
  });

  it("configures all four interactive studio doors with valid open, closed, and ajar poses", () => {
    expect(Object.keys(STUDIO_DOORS).sort()).toEqual([
      "haunt_balcony_door",
      "haunt_bath_door",
      "haunt_bedroom_door",
      "haunt_partition_door",
    ]);
    expect(STUDIO_DOORS.haunt_bedroom_door.initialDeg).toBe(0);
    expect(STUDIO_DOORS.haunt_bath_door.initialDeg).toBe(0);
    const deg = Math.PI / 180;
    expect(isDoorWalkablyOpen(0, 88 * deg, 0)).toBe(false);
    expect(isDoorWalkablyOpen(26 * deg, 88 * deg, 0)).toBe(false);
    expect(isDoorWalkablyOpen(88 * deg, 88 * deg, 0)).toBe(true);
    expect(isDoorWalkablyOpen(-42 * deg, -42 * deg, 0)).toBe(true);
  });

  it("lets a scare shape the next lightning flash", () => {
    const storm = new Lightning(() => 0.5);
    storm.update(0.016);
    storm.strike({ pulses: [0, 0.2], decay: 0.1 });
    const levels: number[] = [];
    for (let t = 0; t < 1.5; t += 0.01) levels.push(storm.update(0.01));
    expect(levels[0]).toBeCloseTo(1, 1);
    expect(levels[15]).toBeLessThan(0.3);
    expect(levels[20]).toBeGreaterThan(0.8);
    expect(storm.flashing).toBe(false);
  });
});
