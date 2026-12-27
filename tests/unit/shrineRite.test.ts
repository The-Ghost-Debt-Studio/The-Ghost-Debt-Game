import { describe, expect, it } from "vitest";
import { TRAIL_HALF, TRAIL_LENGTH, trailAt } from "@/episodes/ep1/data/oldForestPath";
import {
  ALTAR,
  CANDLE_SQUARE,
  CandleSquare,
  FOLLOWER,
  GATE_ALONG,
  GateKnots,
  StrawFollower,
  UNTYING,
} from "@/episodes/ep1/data/shrineRite";
import { JOURNAL_SHRINE } from "@/episodes/ep1/data/shrineRite";
import { EP1_SKETCHBOOK } from "@/episodes/ep1/data/sketchbook";
import en from "@/data/strings/en.json";
import km from "@/data/strings/km.json";
import { EXTRA, WATCHERS, ShrineScare } from "@/episodes/ep1/data/oldShrine";
import { Flags } from "@/core/Flags";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { exposedToPaddies, inOldForest } from "@/episodes/ep1/data/krasue";
import { KrasueBrain } from "@/episodes/ep1/entities/KrasueBrain";
import { ResolutionProgress } from "@/episodes/ep1/resolution/ResolutionProgress";
import { VILLAGE_DIALOGUE, type VillageLine } from "@/episodes/ep1/data/villageDialogue";
import {
  clothFall,
  cordSnap,
  flameGutter,
  hurdleSwing,
  poleRattle,
  strawShift,
  wickCatch,
} from "@/episodes/ep1/audio/forestSounds";
import { rms, seededRandom } from "@/audio/synth";

const holder = (n: number) => CANDLE_SQUARE.indexOf(n as (typeof CANDLE_SQUARE)[number]);

describe("the nine candles", () => {
  it("are cut with a square whose every line makes fifteen", () => {
    const s = CANDLE_SQUARE;
    const lines = [
      [0, 1, 2],
      [3, 4, 5],
      [6, 7, 8],
      [0, 3, 6],
      [1, 4, 7],
      [2, 5, 8],
      [0, 4, 8],
      [2, 4, 6],
    ];
    for (const line of lines) expect(line.reduce((sum, i) => sum + s[i], 0)).toBe(15);
    expect([...s].sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("stand when they are lit in counting order", () => {
    const square = new CandleSquare();
    for (let n = 1; n <= 8; n++) expect(square.touch(holder(n))).toBe("lit");
    expect(square.solved).toBe(false);
    expect(square.touch(holder(9))).toBe("solved");
    expect(square.solved).toBe(true);
    expect(square.touch(0)).toBeNull();
  });

  it("keeps lit candles burning when one is touched out of turn, and ignores already-lit ones", () => {
    const square = new CandleSquare();
    square.touch(holder(1));
    square.touch(holder(2));
    expect(square.touch(holder(1))).toBeNull();
    expect(square.count).toBe(2);
    expect(square.touch(holder(5))).toBe("wrong");
    expect(square.count).toBe(2);
    expect(square.lit(holder(1))).toBe(true);
    expect(square.lit(holder(2))).toBe(true);
    expect(square.lit(holder(5))).toBe(false);
  });
});

describe("the bamboo gate", () => {
  const undo = (gate: GateKnots, knot: number, moved = 0) => {
    expect(gate.begin(knot)).toBe(true);
    for (let t = 0; t < UNTYING.seconds + 0.2; t += 0.1) {
      const cue = gate.update(0.1, moved);
      if (cue) return cue;
    }
    return null;
  };

  it("answers each knot in turn, whichever is taken first", () => {
    const gate = new GateKnots();
    expect([undo(gate, 2), undo(gate, 0), undo(gate, 1)]).toEqual(["hush", "push", "open"]);
    expect(gate.opened).toBe(true);
    expect(gate.begin(1)).toBe(false);
  });

  it("lets go of a knot that is walked away from", () => {
    const gate = new GateKnots();
    expect(undo(gate, 0, 1)).toBeNull();
    expect(gate.undone.size).toBe(0);
    expect(gate.at).toBe(-1);
  });
});

describe("the straw follower", () => {
  /** How squarely Sora looks at it, walking on or turned round. */
  const walk = (looksBackEvery = 0) => {
    const it_ = new StrawFollower();
    const cues: { cue: string; at: number; behind: number }[] = [];
    let step = 0;
    for (let along = GATE_ALONG; along < TRAIL_LENGTH; along += 0.1) {
      const back = looksBackEvery > 0 && ++step % looksBackEvery === 0;
      const ahead = it_.along > along;
      const cue = it_.update({
        along,
        facing: ahead !== back ? 0.95 : -0.9,
        distance: Math.hypot(along - it_.along, it_.aside),
        blocked: false,
      });
      if (cue) cues.push({ cue, at: along, behind: along - it_.along });
    }
    return { cues, it_ };
  };

  it("never moves while it is looked at", () => {
    const it_ = new StrawFollower();
    for (let along = GATE_ALONG; along < TRAIL_LENGTH; along += 0.1)
      expect(it_.update({ along, facing: 0.7, distance: 6, blocked: false })).not.toBe("moved");
    expect(it_.along).toBe(FOLLOWER.from);
  });

  it("comes nearer each time, never within reach, and is gone before the clearing", () => {
    const { cues, it_ } = walk();
    const moves = cues.filter(({ cue }) => cue === "moved").map(({ behind }) => behind);
    expect(moves.length).toBe(FOLLOWER.behind.length);
    moves.forEach((gap, i) => expect(gap).toBeCloseTo(FOLLOWER.behind[i], 5));
    expect(Math.min(...moves)).toBeGreaterThan(2);
    expect(it_.gone).toBe(true);
    expect(cues.at(-1)!.at).toBeLessThanOrEqual(FOLLOWER.until + 0.2);
  });

  it("is seen behind them when they look round", () => {
    const seen = walk(37).cues.filter(({ cue }) => cue === "seen");
    expect(seen.length).toBeGreaterThan(1);
  });

  it("waits off the trodden trail, past the gate", () => {
    expect(Math.abs(FOLLOWER.aside)).toBeGreaterThan(TRAIL_HALF);
    expect(FOLLOWER.from).toBeGreaterThan(GATE_ALONG + 6);
    expect(trailAt(FOLLOWER.from).x).toBeLessThan(trailAt(GATE_ALONG).x);
  });
});

describe("the candle altar", () => {
  it("leaves room to stand at it, among the straw people", () => {
    const reader = {
      x: ALTAR.x + Math.sin(ALTAR.yaw) * 0.8,
      z: ALTAR.z + Math.cos(ALTAR.yaw) * 0.8,
    };
    for (const w of [...WATCHERS, EXTRA])
      expect(Math.hypot(w.x - reader.x, w.z - reader.z)).toBeGreaterThan(0.75);
  });
});

describe("what is written about it", () => {
  const rows = [0, 3, 6].map((i) => CANDLE_SQUARE.slice(i, i + 3).join(" "));

  it("gives Sora the square as it is cut, in the hint and in the sketchbook", () => {
    const entry = EP1_SKETCHBOOK.entries.find(({ id }) => id === "SB-SHRINE-SQUARE")!;
    for (const row of rows) {
      expect(entry.text).toContain(row);
      expect(en["note.shrineStrip"]).toContain(row);
      const khmer = row.replace(/\d/g, (d) => String.fromCharCode(0x17e0 + Number(d)));
      expect(km["note.shrineStrip"]).toContain(khmer);
    }
  });

  it("does not say whose name is left, nor what Sok did the year before", () => {
    const text = JOURNAL_SHRINE.map((page) => page.text).join(" ");
    expect(text).not.toMatch(/Sora|Vuthy|Mey|Kanha|1931|renam/i);
    expect(text).toContain("so it would wait for me, not for them.");
  });
});

describe("what is heard there", () => {
  const RATE = 24000;
  const loudest = (samples: Float32Array) => {
    const window = Math.floor(RATE * 0.05);
    let most = 0;
    for (let i = 0; i + window < samples.length; i += window)
      most = Math.max(most, rms(samples, i, i + window));
    return 20 * Math.log10(most);
  };

  it.each([
    ["the cord", cordSnap, 86131],
    ["the shrine's cord", cordSnap, 86118],
    ["the poles", poleRattle, 86132],
    ["the straw", strawShift, 86133],
    ["the hurdle", hurdleSwing, 86135],
    ["the flame", flameGutter, 86136],
    ["the wick", wickCatch, 86137],
    ["the cloth", clothFall, 86138],
  ] as const)("%s is whole, ends quietly, and is loud enough to notice", (_, make, seed) => {
    const samples = make(RATE, seededRandom(seed));
    expect(samples.every((x) => Number.isFinite(x) && Math.abs(x) <= 0.9)).toBe(true);
    expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.02);
    expect(loudest(samples)).toBeGreaterThan(-22);
  });

  it("lasts as long as the gate takes to open", () => {
    const samples = hurdleSwing(RATE, seededRandom(86135));
    expect(rms(samples, Math.floor(RATE * 1.9), Math.floor(RATE * 2.6))).toBeGreaterThan(0.005);
  });

  it("is spoken of by Sora, in both languages and aloud", () => {
    const lines = Object.values(VILLAGE_DIALOGUE as Record<string, VillageLine>).filter(({ id }) =>
      id.startsWith("E1-F0"),
    );
    expect(lines).toHaveLength(5);
    for (const line of lines) {
      expect(line.speaker).toBe("Sora");
      expect(line.voiced).not.toBe(false);
      expect(line.text).not.toMatch(/Vuthy|Kanha|1910|1931/);
    }
  });
});

describe("the forest shrine's gameplay ward and retry resets", () => {
  it("shields the old forest trail from paddy Krasue exposure and slows Krasue agitation once warded", () => {
    expect(inOldForest({ x: -65, y: 0.2, z: -58 })).toBe(true);
    expect(exposedToPaddies({ x: -65, y: 0.2, z: -58 })).toBe(false);
    expect(exposedToPaddies({ x: -20, y: 0, z: 22 })).toBe(true);

    const normal = new KrasueBrain();
    const warded = new KrasueBrain();
    warded.shrineWarded = true;
    normal.summon(0);
    warded.summon(0);
    const eye = new Vector3(28, 1.58, 36);
    for (let i = 0; i < 45; i++) {
      normal.update(1 / 30, eye, true, true, true, false);
      warded.update(1 / 30, eye, true, true, true, false);
    }
    expect(warded.agitation).toBeLessThan(normal.agitation * 0.75);
  });

  it("counts Sok's shrine page in the Dawn lore summary", () => {
    const flags = new Flags();
    const res = new ResolutionProgress(flags);
    expect(res.lore).toEqual([]);
    flags.set("ep1.shrineRite.page", true);
    expect(res.lore).toContain("SB-SHRINE-PAGE");
  });

  it("resets knots, candles, straw follower, and shrine scare cleanly for checkpoint rollback", () => {
    const knots = new GateKnots();
    knots.open();
    knots.reset();
    expect(knots.opened).toBe(false);
    expect(knots.undone.size).toBe(0);

    const square = new CandleSquare();
    square.finish();
    square.reset();
    expect(square.solved).toBe(false);
    expect(square.count).toBe(0);

    const straw = new StrawFollower();
    straw.leave("slip");
    straw.reset();
    expect(straw.gone).toBe(false);
    expect(straw.along).toBe(FOLLOWER.from);

    const scare = new ShrineScare();
    scare.spend();
    scare.reset();
    expect(scare.stage).toBe("tapping");
    expect(scare.opened).toBe(false);
  });
});
