import { describe, expect, it } from "vitest";
import { layoutTaxiForest } from "@/episodes/ep1/travel/taxiForest";
import { taxiHorizonFlicker, taxiOpenCountry } from "@/episodes/ep1/travel/taxiHorizon";
import { layoutTaxiRice, onTaxiBank } from "@/episodes/ep1/travel/taxiPaddies";
import {
  scarecrowFacesCar,
  TAXI_SCARECROWS,
  taxiScarecrowRoom,
} from "@/episodes/ep1/travel/taxiScarecrows";
import { TAXI_PADDY_END, taxiRoadPoint } from "@/episodes/ep1/travel/taxiMotion";

/** The stretches of road between one shop and the next on each side: [side, from, to]. */
const GAPS: readonly [number, number, number][] = [
  [-1, 16, 40],
  [-1, 48, 78],
  [-1, 86, 114],
  [-1, 122, TAXI_PADDY_END],
  [1, 0, 22],
  [1, 30, 60],
  [1, 68, 96],
  [1, 104, 132],
];

describe("the rice fields beside the taxi road", () => {
  const rice = layoutTaxiRice([]);

  it("fill every gap between the shops, close by and behind", () => {
    for (const [side, from, to] of GAPS)
      for (const [near, far] of [
        [6, 13],
        [13, 33],
      ])
        for (let z = from; z < to - 5; z += 6) {
          const here = rice.filter(
            (p) =>
              Math.sign(p.lateral) === side &&
              Math.abs(p.lateral) > near &&
              Math.abs(p.lateral) < far &&
              p.along > z &&
              p.along < z + 6,
          );
          expect(here.length, `side ${side}, ${z} m, ${near}-${far} m out`).toBeGreaterThan(20);
        }
  });

  it("have sugar palms in every gap between the shops", () => {
    const palms = layoutTaxiForest([]).filter((p) => p.kind === "palm" || p.kind === "palmFar");
    for (const [side, from, to] of GAPS)
      expect(
        palms.filter(
          (p) =>
            Math.sign(p.lateral) === side &&
            Math.abs(p.lateral) < 24 &&
            p.along >= from &&
            p.along <= to,
        ).length,
        `side ${side}, ${from}-${to} m`,
      ).toBeGreaterThanOrEqual(2);
  });

  it("stay off the road, the banks and whatever stands there", () => {
    const shop = { ...taxiRoadPoint(7, 25), r: 4 };
    for (const p of layoutTaxiRice([shop])) {
      expect(Math.abs(p.lateral)).toBeGreaterThan(5.8);
      expect(onTaxiBank(p.lateral, p.along)).toBe(false);
      expect(Math.hypot(p.x - shop.x, p.z - shop.z)).toBeGreaterThanOrEqual(shop.r);
    }
  });

  it("are the same every ride, and thinner where the machine is slower", () => {
    expect(layoutTaxiRice([])).toEqual(rice);
    expect(layoutTaxiRice([], 0.4).length).toBeLessThan(rice.length * 0.5);
  });
});

describe("the country beyond the fields", () => {
  it("is open over the paddies and gone in the forest", () => {
    expect(taxiOpenCountry(60)).toBe(1);
    expect(taxiOpenCountry(200)).toBe(0);
  });

  it("is lit by swells, never strobed", () => {
    for (const side of [-1, 1])
      for (let t = 0; t < 30; t += 1 / 60)
        expect(
          Math.abs(taxiHorizonFlicker(t + 1 / 60, side) - taxiHorizonFlicker(t, side)),
        ).toBeLessThan(0.1);
  });
});

describe("the scarecrows in the rice", () => {
  it("stand in the fields, clear of rice", () => {
    const rice = layoutTaxiRice(taxiScarecrowRoom());
    for (const [lateral, along] of TAXI_SCARECROWS) {
      expect(Math.abs(lateral)).toBeGreaterThan(5.8);
      const { x, z } = taxiRoadPoint(lateral, along);
      for (const p of rice) expect(Math.hypot(p.x - x, p.z - z)).toBeGreaterThan(0.5);
    }
  });

  it("turn only once seen, and only while nobody is looking", () => {
    expect(scarecrowFacesCar(0, false)).toBe(false);
    expect(scarecrowFacesCar(2, true)).toBe(false);
    expect(scarecrowFacesCar(2, false)).toBe(true);
  });
});
