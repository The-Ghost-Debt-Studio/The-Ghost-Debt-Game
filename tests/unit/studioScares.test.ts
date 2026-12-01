import { describe, expect, it } from "vitest";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  ALTAR,
  BED,
  BED_FIGURE,
  BROWNOUT,
  DRYING,
  FOOTPRINTS,
  FOOTFALL_TIMES,
  OMEN,
  MAINS_RETURN,
  PICTURE,
  SIGHTING,
  SILHOUETTE,
  STREET,
  STUDIO_DOORS,
  UNDER_BED,
  UPSTAIRS,
  altarDue,
  angleTo,
  bedBreathDue,
  bedFigureDue,
  brownoutAt,
  decodePoses,
  encodePoses,
  footprintHeading,
  footprintWetness,
  footprintsDue,
  inBathroom,
  isDoorWalkablyOpen,
  mainsReturnAt,
  pictureFallDue,
  pictureTiltDue,
  runtime,
  sightingDue,
  silenceDue,
  silhouettePlaceDue,
  silhouetteSeen,
  sketchStage,
  sketchUnseen,
  stepAbove,
  studioScareFlag,
  studioSpaceAt,
  tungstenAt,
} from "@/episodes/ep1/data/studioScares";
import { Lightning } from "@/render/weather/Lightning";

/** Sora's eye at Blender (x, y), looking along Blender (dx, dy). */
const eyeAt = (x: number, y: number) => runtime(x, y, 1.58);
const looking = (dx: number, dy: number) => new Vector3(-dx, 0, -dy).normalize();
const NORTH = looking(0, 1);
const SOUTH = looking(0, -1);
const EAST = looking(1, 0);
const WEST = looking(-1, 0);
/** The picture by the balcony doors on the east wall (Blender (4.58, 1.15, 1.75)). */
const PICTURE_AT = runtime(4.58, 1.15, 1.75);
/** The bathroom door, closed, from the back room. */
const BATH_DOOR = runtime(2.42, 14.05, 1.1);

describe("beat 1–2: the street, and its silence", () => {
  it("leaves the house ordinary for a while, then quiets it once Sora has started", () => {
    expect(silenceDue(STREET.calm - 1, 3, true)).toBe(false);
    expect(silenceDue(STREET.calm + 1, 0, false)).toBe(false);
    expect(silenceDue(STREET.calm + 1, 1, false)).toBe(true);
    expect(silenceDue(STREET.calm + 1, 0, true)).toBe(true);
    expect(silenceDue(STREET.latest, 0, false)).toBe(true);
  });

  it("cuts the gecko off after the third 'tok', before its 'kay'", () => {
    // sfx_ep2_gecko_2: calls at 0.3/0.75, 2.7/3.15, 5.1/5.55 s.
    expect(STREET.geckoCut).toBeGreaterThan(5.1);
    expect(STREET.geckoCut).toBeLessThan(5.5);
    expect(STREET.gecko).toBeLessThan(STREET.dogs);
  });
});

describe("beat 2: the picture and the drawing", () => {
  it("lets the picture slip under a sustained gaze or sooner when Sora turns", () => {
    const eye = eyeAt(0.9, 2.5);
    expect(pictureTiltDue(PICTURE.after - 1, eye, WEST, PICTURE_AT)).toBe(false);
    expect(pictureTiltDue(PICTURE.after + 1, eye, WEST, PICTURE_AT)).toBe(true);
    expect(pictureTiltDue(PICTURE.after + 1, eye, EAST, PICTURE_AT)).toBe(false);
    expect(pictureTiltDue(PICTURE.visibleSlip, eye, EAST, PICTURE_AT)).toBe(true);
    // From the back room it can be crooked whichever way she looks.
    expect(pictureTiltDue(PICTURE.after + 1, eyeAt(2, 11), SOUTH, PICTURE_AT)).toBe(true);
  });

  it("lets a lingering player see the picture fall up close", () => {
    expect(pictureFallDue(PICTURE.fall + 1, eyeAt(3.5, 2), PICTURE_AT)).toBe(false);
    expect(pictureFallDue(PICTURE.nearFall, eyeAt(3.5, 2), PICTURE_AT)).toBe(true);
    expect(pictureFallDue(PICTURE.fall - 1, eyeAt(2, 11), PICTURE_AT)).toBe(false);
    expect(pictureFallDue(PICTURE.fall + 1, eyeAt(2, 11), PICTURE_AT)).toBe(true);
  });

  it("brings the woman in the drawing nearer by the story, only while it is unseen", () => {
    expect(sketchStage(false, false, false)).toBe(0);
    expect(sketchStage(true, false, false)).toBe(1);
    expect(sketchStage(true, true, false)).toBe(2);
    expect(sketchStage(true, true, true)).toBe(3);
    const sheet = runtime(2.3, 0.7, 0.92);
    expect(sketchUnseen(eyeAt(2.3, 1.6), SOUTH, sheet)).toBe(false);
    expect(sketchUnseen(eyeAt(2.3, 1.6), NORTH, sheet)).toBe(true);
    expect(sketchUnseen(eyeAt(2.3, 5.5), SOUTH, sheet)).toBe(false);
  });
});

describe("beat 3: the bathroom", () => {
  it("puts the woman behind the glass while Sora's back is turned, to be found", () => {
    const eye = eyeAt(2.4, 11.6);
    expect(silhouettePlaceDue(SILHOUETTE.after - 1, eye, SOUTH, BATH_DOOR, true, false)).toBe(
      false,
    );
    expect(silhouettePlaceDue(SILHOUETTE.after + 1, eye, SOUTH, BATH_DOOR, true, false)).toBe(true);
    // A straight approach can discover her as the solid bedroom door opens.
    expect(silhouettePlaceDue(SILHOUETTE.after, eyeAt(0.6, 8), NORTH, BATH_DOOR, true, true)).toBe(
      true,
    );
    // Both routes keep placement out of sight.
    expect(silhouettePlaceDue(SILHOUETTE.after + 1, eye, NORTH, BATH_DOOR, true, false)).toBe(
      false,
    );
    expect(silhouettePlaceDue(SILHOUETTE.after + 1, eye, SOUTH, BATH_DOOR, false, false)).toBe(
      false,
    );
    expect(
      silhouettePlaceDue(SILHOUETTE.after + 1, eyeAt(2.4, 4), SOUTH, BATH_DOOR, true, false),
    ).toBe(false);
    expect(silhouetteSeen(eye, NORTH, BATH_DOOR)).toBe(true);
    expect(silhouetteSeen(eye, Vector3.Down(), BATH_DOOR)).toBe(false);
    expect(silhouetteSeen(eye, EAST, BATH_DOOR)).toBe(false);
  });

  it("lays the footprints behind her, from the bathroom door to the bed, and dries them", () => {
    expect(footprintsDue(eyeAt(1.7, 15.4), NORTH, BATH_DOOR)).toBe(true);
    expect(footprintsDue(eyeAt(1.7, 15.4), SOUTH, BATH_DOOR)).toBe(false);
    expect(footprintsDue(eyeAt(2.4, 12), NORTH, BATH_DOOR)).toBe(false);
    // They start at the door and end by the bed (west of the mattress, x 3.42..4.28).
    const [x0, y0] = FOOTPRINTS[0];
    const [xn, yn] = FOOTPRINTS[FOOTPRINTS.length - 1];
    expect(y0).toBeGreaterThan(13.8);
    expect(xn).toBeLessThan(3.42);
    expect(yn).toBeGreaterThan(12.02);
    expect(x0).toBeLessThan(xn);
    // Feet alternate; the last pair stands side by side facing the bed (east).
    for (let i = 1; i < FOOTPRINTS.length; i++)
      expect(FOOTPRINTS[i][2]).not.toBe(FOOTPRINTS[i - 1][2]);
    expect(footprintHeading(FOOTPRINTS.length - 1)).toBe(0);
    expect(Math.sin(footprintHeading(0))).toBeLessThan(0);
    expect(FOOTFALL_TIMES).toHaveLength(FOOTPRINTS.length);
    expect([...FOOTFALL_TIMES].sort((a, b) => a - b)).toEqual(FOOTFALL_TIMES);
    // Wet for a while; the first dries first; all gone in the end.
    expect(footprintWetness(DRYING.after - 1, 0, 7)).toBe(1);
    const mid = DRYING.after + DRYING.takes * 0.5;
    expect(footprintWetness(mid, 0, 7)).toBeLessThan(footprintWetness(mid, 6, 7));
    expect(footprintWetness(DRYING.after + DRYING.takes * 1.2, 6, 7)).toBe(0);
  });
});

describe("beat 4: the bed, the altar and the brownout", () => {
  const under = runtime(UNDER_BED.x, UNDER_BED.y, 0);
  it("breathes under the bed only while Sora is near, not yet close", () => {
    const near = eyeAt(UNDER_BED.x - 2, UNDER_BED.y - 0.3);
    expect(Vector3.Distance(near, under)).toBeGreaterThan(BED.noticed);
    expect(bedBreathDue(near, BED.after + 1, false, false)).toBe(true);
    expect(bedBreathDue(near, BED.after - 1, false, false)).toBe(false);
    expect(bedBreathDue(near, 1, true, false)).toBe(true);
    expect(bedBreathDue(near, BED.after + 1, false, true)).toBe(false);
    expect(bedBreathDue(eyeAt(UNDER_BED.x - 0.5, UNDER_BED.y - 0.4), 99, true, false)).toBe(false);
    expect(bedBreathDue(eyeAt(1, 10), 99, true, false)).toBe(false);
  });

  it("shows the bed in the lightning only to Sora in the back room, facing it, in the dark", () => {
    // From the back room's doorway, looking north-east at the bed.
    const eye = eyeAt(1.4, 10.2);
    const atBed = looking(3.85 - 1.4, 12.95 - 10.2);
    expect(bedFigureDue(BED_FIGURE.after + 0.1, eye, atBed)).toBe(true);
    expect(bedFigureDue(BED_FIGURE.after - 0.1, eye, atBed)).toBe(false);
    // Facing away, at the wardrobe.
    expect(bedFigureDue(99, eye, looking(-1, 0))).toBe(false);
    // Right at the bed's side: too near to be shown her.
    expect(bedFigureDue(99, eyeAt(3.2, 12.9), looking(1, 0))).toBe(false);
    // Out in the walkway, or in the bathroom.
    expect(bedFigureDue(99, eyeAt(1.4, 8.0), looking(1, 1))).toBe(false);
    expect(bedFigureDue(99, eyeAt(1.0, 15.6), looking(1, -1))).toBe(false);
  });

  it("starts the omen with the satchel held, the altar in view, or in the end unseen", () => {
    expect(altarDue(ALTAR.settle - 0.1, true, 0)).toBe(false);
    expect(altarDue(ALTAR.settle + 0.1, true, 20)).toBe(true);
    expect(altarDue(ALTAR.settle + 0.1, true, 120)).toBe(false);
    expect(altarDue(ALTAR.patience, true, 120)).toBe(true);
    expect(altarDue(ALTAR.offstage - 1, false, 0)).toBe(false);
    expect(altarDue(ALTAR.offstage, false, 0)).toBe(true);
  });

  it("sags, flickers, reddens and dies, and comes back weak after the call", () => {
    expect(OMEN.done).toBeGreaterThan(OMEN.brownout + BROWNOUT.length);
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
    // A bulb at full voltage is its own colour; starved, it burns red-orange.
    expect(tungstenAt(1)).toEqual([1, 1, 1]);
    const [r, g, b] = tungstenAt(0.2);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });
});

describe("beat 5: after the call", () => {
  it("shows the woman in the doorway only to Sora looking down the walkway at it", () => {
    expect(sightingDue(SIGHTING.after - 0.1, eyeAt(0.6, 4), NORTH)).toBe(false);
    expect(sightingDue(9, eyeAt(0.6, 4), NORTH)).toBe(true);
    expect(sightingDue(9, eyeAt(0.6, 4), Vector3.Down())).toBe(false);
    expect(sightingDue(9, eyeAt(0.6, 4), SOUTH)).toBe(false);
    expect(sightingDue(9, eyeAt(0.6, 8.5), NORTH)).toBe(false);
    expect(sightingDue(9, eyeAt(1.5, 11), SOUTH)).toBe(false);
  });

  it("puts each step above just behind Sora, on the boards of the floor above", () => {
    const feet = runtime(2, 4, 0);
    const above = stepAbove(feet, NORTH);
    expect(above.y).toBeGreaterThan(3.4);
    expect(Math.hypot(above.x - feet.x, above.z - feet.z)).toBeCloseTo(UPSTAIRS.behind);
    // Behind her: south of her when she faces north.
    expect(-above.z).toBeLessThan(-feet.z);
  });
});

describe("the studio's doors, rooms and saves", () => {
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

  it("keeps where things fell as compact JSON and ignores anything broken", () => {
    const text = encodePoses({ picture: [1.23456, 0.01, -2, 0, 0.70710678, 0, 0.70710678] });
    expect(decodePoses(text)).toEqual({ picture: [1.235, 0.01, -2, 0, 0.7071, 0, 0.7071] });
    expect(decodePoses("")).toEqual({});
    expect(decodePoses("{not json")).toEqual({});
    expect(decodePoses(JSON.stringify({ a: [1, 2] }))).toEqual({});
    expect(studioScareFlag("altar")).toBe("ep1.scare.studio.altar");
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
