import { describe, expect, it } from "vitest";
import { rms, seededRandom } from "@/audio/synth";
import { SCARES, dueScare, type ScareId, type ScareState } from "@/episodes/ep3/VillageScares";
import {
  roofDrips,
  salaGong,
  shriek,
  thunderRoll,
  waterBurst,
  windGust,
} from "@/episodes/ep3/audio/stormSounds";

const base = (over: Partial<ScareState> = {}): ScareState => ({
  stage: "clinic",
  feet: { x: 0, y: -0.5, z: 0 },
  facing: { x: 0, z: 1 },
  crossing: 0,
  fuses: 0,
  metLok: false,
  vaultSeconds: 0,
  seen: () => false,
  ...over,
});

describe("the drowned woman's scares", () => {
  it("are six, each with its own moment", () => {
    expect(SCARES).toHaveLength(6);
    const moments: [ScareId, Partial<ScareState>][] = [
      [
        "market_flash",
        {
          stage: "market",
          metLok: true,
          feet: { x: -80, y: 0.7, z: -3.2 },
          facing: { x: -1, z: 0 },
        },
      ],
      ["oar_hair", { stage: "crossing", crossing: 0.55 }],
      ["delivery_net", { feet: { x: -20, y: -0.5, z: -1 } }],
      ["corridor_sheets", { fuses: 2, feet: { x: 0, y: -0.5, z: -10.5 } }],
      ["vault_behind", { stage: "vault", feet: { x: 0, y: -1.6, z: -25 }, vaultSeconds: 5 }],
      ["roof_ankle", { stage: "escape", feet: { x: -18, y: 5, z: -11.5 } }],
    ];
    for (const [id, over] of moments) expect(dueScare(base(over)), id).toBe(id);
  });

  it("wait for their conditions", () => {
    // The market flash needs Pa Lok met and Sora looking out over the lake.
    expect(
      dueScare(
        base({ stage: "market", feet: { x: -80, y: 0.7, z: -3.2 }, facing: { x: -1, z: 0 } }),
      ),
    ).toBeNull();
    expect(
      dueScare(
        base({
          stage: "market",
          metLok: true,
          feet: { x: -80, y: 0.7, z: -3.2 },
          facing: { x: 1, z: 0 },
        }),
      ),
    ).toBeNull();
    expect(dueScare(base({ stage: "crossing", crossing: 0.3 }))).toBeNull();
    expect(dueScare(base({ fuses: 1, feet: { x: 0, y: -0.5, z: -10.5 } }))).toBeNull();
    // Upstairs, over the delivery room's footprint, is not the delivery room.
    expect(dueScare(base({ feet: { x: -20, y: 3.4, z: -1 } }))).toBeNull();
    expect(
      dueScare(base({ stage: "vault", feet: { x: 0, y: -1.6, z: -25 }, vaultSeconds: 2 })),
    ).toBeNull();
  });

  it("play once: a scare already seen never comes again", () => {
    const state = base({ feet: { x: -20, y: -0.5, z: -1 }, seen: (id) => id === "delivery_net" });
    expect(dueScare(state)).toBeNull();
  });

  it("have audible, finite sounds of the planned lengths", () => {
    const rate = 22050;
    const cases: [Float32Array, number][] = [
      [thunderRoll(rate, seededRandom(1), 0.1), 5.5],
      [thunderRoll(rate, seededRandom(2), 1), 5.5],
      [windGust(rate, seededRandom(3)), 6],
      [roofDrips(rate, seededRandom(4)), 2.4],
      [salaGong(rate, seededRandom(5)), 6],
      [waterBurst(rate, seededRandom(6)), 1.4],
      [shriek(rate, seededRandom(7)), 1.1],
    ];
    for (const [s, seconds] of cases) {
      expect(s.length).toBe(Math.round(seconds * rate));
      expect(s.every(Number.isFinite)).toBe(true);
      expect(rms(s)).toBeGreaterThan(0.005);
    }
  });

  it("make near thunder crack harder than far thunder", () => {
    const rate = 22050;
    const near = thunderRoll(rate, seededRandom(9), 1),
      far = thunderRoll(rate, seededRandom(9), 0.1);
    const crack = (s: Float32Array) => rms(s, 0, Math.round(0.3 * rate)) / rms(s);
    expect(crack(near)).toBeGreaterThan(crack(far));
  });
});
