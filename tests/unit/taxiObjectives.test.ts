import { describe, expect, it } from "vitest";
import { taxiObjectives } from "@/episodes/ep1/travel/taxiObjectives";

describe("taxiObjectives", () => {
  it("tracks cabin exploration and each stretch of the monsoon road with progress", () => {
    const start = taxiObjectives({ elapsed: 0, duration: 72, lookedAround: false });
    expect(start.progress).toBe(0);
    expect(start.lines[0].sub).toBeUndefined();
    expect(start.lines.slice(1).every((l) => l.sub && !l.done)).toBe(true);

    const mid = taxiObjectives({ elapsed: 30, duration: 72, lookedAround: true });
    expect(mid.progress).toBeCloseTo(30 / 72, 5);
    expect(mid.lines[1].done).toBe(true); // looked around
    expect(mid.lines[2].done).toBe(true); // flooded road
    expect(mid.lines[3].done).toBe(false); // forest & stupa
    expect(mid.lines[4].done).toBe(false); // arrive

    const end = taxiObjectives({ elapsed: 71, duration: 72, lookedAround: true });
    expect(end.progress).toBeCloseTo(71 / 72, 5);
    expect(end.lines.slice(1).every((l) => l.done)).toBe(true);
  });

  it("clamps out-of-range elapsed values safely", () => {
    expect(taxiObjectives({ elapsed: -5, duration: 72, lookedAround: false }).progress).toBe(0);
    expect(taxiObjectives({ elapsed: 999, duration: 72, lookedAround: true }).progress).toBe(1);
  });
});
