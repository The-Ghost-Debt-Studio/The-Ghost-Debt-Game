import { describe, expect, it } from "vitest";
import { statSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  DREAD_BREAK,
  SEAT,
  SEAT_TIMES,
  SHOUT_SPOT,
  SHOUT_TIMES,
  STANDOFFS,
  STANDOFF_SCALE,
  STANDOFF_TIMES,
  WALK_CLIP,
  footprints,
  ritualShadow,
  routeLength,
  seatMoment,
  seatTurned,
  seesSeat,
  stepAt,
  stepShiver,
  STOPS,
  shoutDue,
  shoutMoment,
  standoffFor,
  standoffMoment,
  stride,
  wrap,
} from "@/episodes/ep1/data/neakTa";
import { pathDistance } from "@/episodes/ep1/data/forestBorder";
import { groundClear } from "@/episodes/ep1/data/houseNavigation";
import { inEscapeSanctuary } from "@/episodes/ep1/act3/EscapeBrain";
import { isLfsPointer } from "./lfsAsset";

const heading = (from: { x: number; z: number }, to: { x: number; z: number }) =>
  Math.atan2(to.x - from.x, to.z - from.z);
const apart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const distance = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

describe("the Neak Ta claiming his debt", () => {
  const toHim = (from: { x: number; z: number }) => heading(from, SHOUT_SPOT);
  const frames = Array.from({ length: Math.ceil(SHOUT_TIMES.end * 60) + 1 }, (_, i) => i / 60);

  it("is a glimpse of him: under a second, his words with it", () => {
    const seen = frames.filter((t) => shoutMoment(t).storm > 0.5);
    const seconds = seen[seen.length - 1] - seen[0];
    expect(seconds).toBeGreaterThan(0.5);
    expect(seconds).toBeLessThan(1);
    expect(SHOUT_TIMES.voice).toBeGreaterThan(seen[0]);
    expect(SHOUT_TIMES.voice).toBeLessThan(SHOUT_TIMES.ebb);
  });

  it("lets its sound rise in the dark and break as he is seen", () => {
    expect(SHOUT_TIMES.hit - DREAD_BREAK).toBeGreaterThan(0);
    expect(shoutMoment(SHOUT_TIMES.hit - 0.2).storm).toBe(0);
    expect(shoutMoment(SHOUT_TIMES.hit + 0.15).storm).toBeGreaterThan(0.3);
  });

  it("switches nothing on or off: every light and his own shape move smoothly", () => {
    for (let i = 1; i < frames.length; i++) {
      const a = shoutMoment(frames[i - 1]);
      const b = shoutMoment(frames[i]);
      for (const key of ["storm", "there", "wick"] as const)
        expect(Math.abs(b[key] - a[key])).toBeLessThan(0.06);
    }
  });

  it("comes and goes in the dark, and gives her flame back", () => {
    for (const t of frames) {
      const { storm, there, wick } = shoutMoment(t);
      if (there > 0 && there < 0.5) expect(storm).toBeLessThan(0.1);
      if (there > 0) expect(wick).toBeLessThan(0.3);
      expect(wick).toBeGreaterThan(0.08);
    }
    expect(shoutMoment(0)).toEqual({ storm: 0, there: 0, wick: 1 });
    expect(shoutMoment(SHOUT_TIMES.end).wick).toBeCloseTo(1);
    expect(shoutMoment(SHOUT_TIMES.gone).there).toBe(0);
  });

  it("leaves her alone with her flame before she answers him", () => {
    expect(SHOUT_TIMES.narrate).toBeGreaterThan(SHOUT_TIMES.voice + 2);
    expect(SHOUT_TIMES.narrate).toBeLessThan(SHOUT_TIMES.end);
    expect(shoutMoment(SHOUT_TIMES.narrate).wick).toBeGreaterThan(0.7);
    expect(shoutMoment(SHOUT_TIMES.narrate).there).toBe(0);
  });

  it("stands clear of the track, beside his own shrine", () => {
    expect(pathDistance(SHOUT_SPOT.x, SHOUT_SPOT.z)).toBeGreaterThan(2);
    expect(distance(SHOUT_SPOT, { x: 3.9, z: 34.9 })).toBeLessThan(3.2);
  });

  it("waits until she looks at the shrine, with him clear of her lamp", () => {
    const track = { x: -1.2, z: 36.2 };
    expect(shoutDue(track, toHim(track))).toBe(true);
    expect(shoutDue(track, heading(track, { x: 3.9, z: 34.9 }))).toBe(true);
    // Past her lamp arm, behind her, or too far off.
    expect(shoutDue(track, toHim(track) + 0.6)).toBe(false);
    expect(shoutDue(track, toHim(track) + Math.PI)).toBe(false);
    expect(shoutDue({ x: 0, z: 42 }, toHim({ x: 0, z: 42 }))).toBe(false);
    // Where she kneels to make the offering, looking at the statue.
    const ward = { x: 1.3, z: 33.7 };
    expect(distance(ward, SHOUT_SPOT)).toBeLessThan(3);
    expect(shoutDue(ward, toHim(ward))).toBe(false);
  });
});

describe("the Neak Ta's empty seat", () => {
  const ward = { x: 1.3, z: 33.7 };
  const prints = footprints();

  it("is left only in the dark, after he has turned to her, and found when the light is back", () => {
    const at = SEAT_TIMES;
    expect(seatMoment(0)).toEqual({ wick: 1, there: 1 });
    // She can see him turn.
    expect(seatMoment(at.turned).wick).toBeCloseTo(0.5, 2);
    expect(seatMoment(at.turned).there).toBe(1);
    expect(seatTurned(at.turned)).toBe(1);
    expect(seatMoment(at.gone).there).toBe(0);
    expect(seatMoment(at.gone).wick).toBeLessThan(0.12);
    expect(seatMoment(at.gone).wick).toBeGreaterThan(0.08);
    expect(seatMoment(at.full).wick).toBe(1);
    // He has stopped, and breathed, before she can see.
    expect(stepAt(STOPS - 1, -1)).toBeLessThan(at.breath);
    expect(at.breath).toBeLessThan(at.relight);
  });

  it("has nothing in it that jumps from one frame to the next", () => {
    const step = 1 / 60;
    for (let t = 0; t < SEAT_TIMES.end; t += step) {
      const [now, then] = [seatMoment(t), seatMoment(t + step)];
      expect(Math.abs(then.wick - now.wick)).toBeLessThan(0.03);
      expect(Math.abs(then.there - now.there)).toBeLessThan(0.05);
      expect(seatTurned(t + step) - seatTurned(t)).toBeGreaterThanOrEqual(0);
      expect(seatTurned(t + step) - seatTurned(t)).toBeLessThan(0.02);
      expect(Math.abs(stepShiver(t + step) - stepShiver(t))).toBeLessThan(0.45);
    }
  });

  it("strikes only when she looks at it", () => {
    const heading = Math.atan2(SEAT.x - ward.x, SEAT.z - ward.z);
    expect(seesSeat(ward, heading)).toBe(true);
    expect(seesSeat(ward, heading + 0.3)).toBe(true);
    expect(seesSeat(ward, heading + 1)).toBe(false);
    expect(seesSeat(ward, heading + Math.PI)).toBe(false);
  });

  it("leads out of the shrine, close by her, and on into the village", () => {
    expect(prints.length).toBeGreaterThan(8);
    expect(distance(prints[0], SEAT)).toBeLessThan(1.2);
    const nearest = Math.min(...prints.map((p) => distance(p, ward)));
    expect(nearest).toBeGreaterThan(0.75);
    expect(nearest).toBeLessThan(1.5);
    const last = prints[prints.length - 1];
    expect(last.z).toBeLessThan(ward.z - 6);
    expect(last.x).toBeLessThan(prints[0].x);
  });

  it("steps left and right, each foot the way he is going", () => {
    for (let i = 1; i < prints.length; i++) {
      expect(prints[i].left).toBe(!prints[i - 1].left);
      expect(distance(prints[i], prints[i - 1])).toBeGreaterThan(0.6);
      expect(distance(prints[i], prints[i - 1])).toBeLessThan(1.25);
      expect(apart(prints[i].heading, prints[i - 1].heading)).toBeLessThan(0.75);
    }
  });
});

describe("the end of the last chase", () => {
  const ALTAR = { x: -1.25, z: -14.05 };
  const v = (p: { x: number; z: number }) => new Vector3(p.x, 0, p.z);
  const T = STANDOFF_TIMES;

  for (const [side, stand] of Object.entries(STANDOFFS)) {
    it(`keeps both of them outside the light and in plain view from the altar: ${side}`, () => {
      for (const at of [stand.her, stand.back, stand.him]) {
        expect(inEscapeSanctuary({ ...at, y: 0 })).toBe(false);
        expect(groundClear(v(ALTAR), v(at)), JSON.stringify(at)).toBe(true);
      }
      // Beside her, not over her, and on the side her lamp arm leaves clear.
      const off = wrap(heading(ALTAR, stand.him) - heading(ALTAR, stand.her));
      expect(Math.abs(off)).toBeGreaterThan(0.1);
      expect(Math.abs(off)).toBeLessThan(0.5);
      expect(distance(stand.him, stand.her)).toBeGreaterThan(1.2);
    });

    it(`sends her away from him, and him after her into the dark: ${side}`, () => {
      expect(distance(stand.back, stand.him)).toBeGreaterThan(distance(stand.her, stand.him) + 2);
      expect(distance(stand.back, ALTAR)).toBeGreaterThan(distance(stand.her, ALTAR) + 2);
      expect(stand.leaves[0]).toEqual(stand.him);
      const walked = (T.dark - T.walks) * STANDOFF_SCALE;
      expect(routeLength(stand.leaves)).toBeGreaterThan(walked);
    });
  }

  it("takes the side she came in by", () => {
    expect(standoffFor({ x: -4.5, z: -12.6 })).toBe(STANDOFFS.west);
    expect(standoffFor({ x: 2.35, z: -11.3 })).toBe(STANDOFFS.south);
  });

  it("has her turn to him before she gives way, and go before he does", () => {
    expect(standoffMoment(0)).toMatchObject({ storm: 0, him: 0, her: 1, wick: 1, walk: 0 });
    expect(standoffMoment(T.hit).him).toBe(1);
    expect(T.sees).toBeGreaterThan(T.hit);
    expect(T.backs).toBeGreaterThan(T.sees);
    expect(standoffMoment(T.lost).her).toBe(0);
    expect(T.walks).toBeGreaterThan(T.lost);
    expect(standoffMoment(T.looks + 1).storm).toBeGreaterThan(0.4);
    expect(standoffMoment(T.dark)).toMatchObject({ storm: 0, him: 0, her: 0, wick: 1, walk: 1 });
    for (let t = 0; t < T.dark; t += 1 / 60)
      for (const key of ["storm", "him", "her", "wick"] as const)
        expect(Math.abs(standoffMoment(t + 1 / 60)[key] - standoffMoment(t)[key])).toBeLessThan(
          0.07,
        );
  });

  it("walks with a step for every heel", () => {
    let phase = 0;
    let strikes = 0;
    for (let t = 0; t < WALK_CLIP.seconds * 3; t += 1 / 60) {
      const next = stride(phase, 1 / 60);
      phase = next.phase;
      if (next.strike) strikes++;
    }
    expect(strikes).toBeGreaterThanOrEqual(12);
    expect(strikes).toBeLessThanOrEqual(13);
  });
});

describe("the Neak Ta at the last ritual", () => {
  it("lets his shadow climb, grow and darken, from nothing", () => {
    expect(ritualShadow(0).dark).toBe(0);
    let last = ritualShadow(0);
    for (let k = 0.1; k <= 1.001; k += 0.1) {
      const now = ritualShadow(k);
      expect(now.height).toBeGreaterThan(last.height);
      expect(now.top).toBeGreaterThan(last.top);
      expect(now.dark).toBeGreaterThanOrEqual(last.dark);
      last = now;
    }
    // Under the floor joists, and never quite black.
    expect(last.top).toBeLessThan(2.3);
    expect(last.dark).toBeLessThan(1);
  });
});

const FILE = "public/assets/ep1/neakta_standing.glb";
describe.skipIf(isLfsPointer(FILE))("the Neak Ta's model", () => {
  it("is a skinned man of 2 m with two clips, light enough for the village", async () => {
    await MeshoptDecoder.ready;
    const doc = await new NodeIO()
      .registerExtensions(ALL_EXTENSIONS)
      .registerDependencies({ "meshopt.decoder": MeshoptDecoder })
      .read(FILE);
    const root = doc.getRoot();
    const triangles = root
      .listMeshes()
      .flatMap((mesh) => mesh.listPrimitives())
      .reduce((sum, p) => sum + p.getIndices()!.getCount() / 3, 0);
    expect(triangles).toBeGreaterThan(60_000);
    expect(triangles).toBeLessThan(90_000);
    expect(root.listSkins()).toHaveLength(1);
    const bones = root
      .listSkins()[0]
      .listJoints()
      .map((joint) => joint.getName());
    // What MocapFigure turns: the neck and the head.
    for (const bone of ["spine01", "neck01", "neck02", "neck03", "head"])
      expect(bones, bone).toContain(bone);
    expect(root.listAnimations().map((clip) => clip.getName())).toEqual(["stand", "walk"]);
    const material = root.listMaterials()[0];
    expect(material.getName()).toBe("M_neakta_standing");
    expect(material.getBaseColorTexture()).toBeTruthy();
    expect(material.getNormalTexture()).toBeTruthy();
    expect(statSync(FILE).size).toBeLessThan(12 * 1024 * 1024);
  });
});
