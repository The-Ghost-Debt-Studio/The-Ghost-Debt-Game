import { seededRandom } from "@/audio/synth";

/**
 * What stands round the abandoned shrine in the old forest (village/OldShrine), and what
 * happens there, step by step. Nothing runs on a clock: the player's own walking up, looking,
 * turning away, looking back and leaving is what moves it on.
 *
 * Life-size straw people (*ting mong*, set out to turn sickness away) stand in a ring with
 * their backs to whoever comes, watching the doors. Something taps on the doors from inside.
 * It stops when Sora stands before them, and behind Sora the heads come round. When they turn
 * their back on the doors the red thread parts, the doors come open and the candles go out. Looked
 * at again, somebody small and white is sitting in there with its hands tied; and once Sora has
 * looked away, nobody is. Then there is one more in the ring than there was. And going back
 * along the trail there is one step more than theirs.
 */

/** Set once the doors have opened: they stay open, and it is over. */
export const OLD_SHRINE_OPENED = "ep1.oldShrine.opened";
/** The candles' light, by its name among the village's practicals. */
export const OLD_SHRINE_LAMP = "old_shrine_lamp";

/** Metres from the middle of the house, +z before its doors; a yaw of 0 looks that way too. */
export interface ShrineSpot {
  readonly x: number;
  readonly z: number;
}

export type WatcherKind = "man" | "hat" | "woman";
export interface Watcher extends ShrineSpot {
  readonly kind: WatcherKind;
  /** How far the stake has sunk (m) and leans (radians, about x and z). */
  readonly sunk: number;
  readonly lean: readonly [number, number];
}

type Place = readonly [number, number, number];
/**
 * Each straw person's forearms, elbow to wrist in the model's own axes (POSES in
 * tools/areas/build-ting-mong.py), and how far down them the red thread is tied.
 */
export const FOREARMS: Record<
  WatcherKind,
  { readonly tied: number; readonly arms: readonly (readonly [Place, Place])[] }
> = {
  man: {
    tied: 0.72,
    arms: [
      [
        [0.275, 1.12, 0.02],
        [0.262, 0.74, 0.075],
      ],
      [
        [-0.262, 1.13, -0.015],
        [-0.29, 0.8, 0.03],
      ],
    ],
  },
  hat: {
    tied: 0.7,
    arms: [
      [
        [0.4, 1.4, -0.03],
        [0.62, 1.3, -0.02],
      ],
      [
        [-0.4, 1.47, -0.03],
        [-0.64, 1.47, 0],
      ],
    ],
  },
  woman: {
    tied: 0.55,
    arms: [
      [
        [0.235, 1.09, 0.075],
        [0.045, 1.0, 0.235],
      ],
      [
        [-0.225, 1.07, 0.085],
        [-0.035, 1.015, 0.25],
      ],
    ],
  },
};

/** The straw people: a ring round the clearing, open where the trail comes in. */
export const WATCHERS: readonly Watcher[] = [
  { kind: "man", x: -1.7, z: 4.6, sunk: 0.02, lean: [0.03, -0.04] },
  { kind: "woman", x: 2.1, z: 4.0, sunk: 0.05, lean: [0.05, 0.03] },
  { kind: "hat", x: -3.2, z: 2.5, sunk: 0, lean: [-0.02, -0.07] },
  { kind: "man", x: 3.45, z: 2.0, sunk: 0.09, lean: [0.02, 0.08] },
  { kind: "woman", x: -3.35, z: -0.6, sunk: 0.04, lean: [0.06, -0.03] },
  { kind: "hat", x: 3.4, z: -0.95, sunk: 0.06, lean: [0.01, 0.05] },
];

/** Where one more stands afterwards: in the gap, a step to the side of the way out. */
export const EXTRA: ShrineSpot = { x: 0.95, z: 5.35 };

/** The little clay people: rows on the steps and on the earth before them. */
export interface Votive extends ShrineSpot {
  readonly y: number;
  readonly kind: 0 | 1 | 2;
  readonly scale: number;
  /** How far it sits out of line (radians). */
  readonly askew: number;
}

/** The two steps' tops (tools/areas/build-old-shrine.py, STEPS). */
const TREADS = [
  { y: 0.336, z: 1.03, from: -0.4, to: 0.4, count: 7 },
  { y: 0.171, z: 1.37, from: -0.86, to: 0.86, count: 13 },
] as const;
/** The rows on the ground: each a little wider than the last, and bowed round the steps. */
const ROWS = [
  { z: 1.74, half: 0.98, count: 13 },
  { z: 1.94, half: 1.1, count: 14 },
  { z: 2.14, half: 1.2, count: 15 },
] as const;

export const VOTIVES: readonly Votive[] = (() => {
  const random = seededRandom(86120);
  const out: Votive[] = [];
  const put = (x: number, y: number, z: number) =>
    out.push({
      x: x + (random() - 0.5) * 0.022,
      y,
      z: z + (random() - 0.5) * 0.026,
      kind: Math.floor(random() * 3) as 0 | 1 | 2,
      scale: 0.92 + random() * 0.22,
      askew: (random() - 0.5) * 0.24,
    });
  for (const { y, z, from, to, count } of TREADS)
    for (let i = 0; i < count; i++) put(from + ((to - from) * i) / (count - 1), y, z);
  for (const { z, half, count } of ROWS)
    for (let i = 0; i < count; i++) {
      const t = (i / (count - 1)) * 2 - 1;
      put(t * half, -0.004, z - 0.16 * t * t);
    }
  return out;
})();

/** The yaw that looks from `from` to `to`. */
export function yawTo(from: ShrineSpot, to: ShrineSpot): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

/**
 * Signed head yaw in `[-π, π]` needed for a straw watcher standing at `watcherPos` with base
 * body yaw `watcherYaw` to stare directly at `targetPos`.
 */
export function watcherHeadTargetYaw(
  watcherPos: ShrineSpot,
  watcherYaw: number,
  targetPos: ShrineSpot,
): number {
  const rel = yawTo(watcherPos, targetPos) - watcherYaw;
  return Math.atan2(Math.sin(rel), Math.cos(rel));
}

/**
 * Steps a watcher's current head yaw toward `targetYaw` along the shortest angular arc,
 * never wrapping 360° across `±π`. Returns `{ yaw, turned }`.
 */
export function stepWatcherHeadAngle(
  currentYaw: number,
  targetYaw: number,
  maxStep: number,
): { readonly yaw: number; readonly turned: number } {
  const diff = Math.atan2(Math.sin(targetYaw - currentYaw), Math.cos(targetYaw - currentYaw));
  const step = Math.sign(diff) * Math.min(Math.abs(diff), Math.max(0, maxStep));
  const next = currentYaw + step;
  return {
    yaw: Math.atan2(Math.sin(next), Math.cos(next)),
    turned: Math.abs(step),
  };
}

export const SHRINE_SCARE = {
  /** It can be heard from here (m). */
  hears: 10,
  /** It knows that somebody stands there (m), looked at this squarely (cosine). */
  near: 2.95,
  looks: 0.8,
  /** How long they must have looked before turning away does anything (s). */
  looked: 0.55,
  /** Turned away from it (cosine), and looking at it again. */
  away: 0.25,
  back: 0.78,
  /** Backing off this far, still watching it, starts the tapping again (m). */
  leaves: 5.5,
  /** How far off the opened doors still breathe on whoever looks round (m). */
  breathes: 9,
  /** The steps that follow: every this many metres, this many at most. */
  stride: 0.78,
  steps: 6,
  /** When the doors move and the last candle dies after the thread parts (s). */
  opens: 0.42,
  dies: 1.15,
  /** Outside of this cosine from the way they look, nothing of it can be on the screen. */
  unseen: 0.62,
  /** The one more in the ring: seen from this squarely, let near by this much (m)... */
  meets: 0.72,
  shy: 1.9,
  /** ...and looked at for this long at most (s) before snapping away fast. */
  stared: 0.65,
} as const;

/** Preferred stand-off distance behind Sora's back when the shrine girl leaves the doorway (m). */
export const BEHIND_BACK_DISTANCE = 2.65;

/**
 * Picks a clear grounded spot directly behind Sora's back (`yaw + π`) when the white-dress
 * woman vanishes from the opened shrine chamber, nudging minimally around the shrine house,
 * votive rows, roots, candle altar, straw watchers, and clearing rim so she never clips into
 * geometry yet always stands squarely behind Sora outside her camera view.
 */
export function computeBehindBackSpot(
  feet: ShrineSpot,
  yaw: number,
  shrine: ShrineSpot & { readonly yaw: number },
  altarLocal: ShrineSpot,
  clearing: ShrineSpot & { readonly r: number },
): ShrineSpot {
  const cosS = Math.cos(shrine.yaw);
  const sinS = Math.sin(shrine.yaw);
  const toLocal = (wx: number, wz: number): ShrineSpot => {
    const dx = wx - shrine.x;
    const dz = wz - shrine.z;
    return { x: dx * cosS - dz * sinS, z: dx * sinS + dz * cosS };
  };
  const inClearing = Math.hypot(feet.x - clearing.x, feet.z - clearing.z) <= clearing.r + 2;

  const isClear = (wx: number, wz: number): boolean => {
    if (inClearing && Math.hypot(wx - clearing.x, wz - clearing.z) > clearing.r - 0.7) {
      return false;
    }
    const local = toLocal(wx, wz);
    // Shrine house (+0.32 m shoulder pad)
    if (Math.abs(local.x) < 1.38 && local.z > -1.27 && local.z < 1.87) return false;
    // Steps and clay votive rows
    if (Math.abs(local.x) < 1.52 && local.z > 0.85 && local.z < 2.48) return false;
    // Side banyan roots
    if (Math.abs(local.x) > 0.65 && Math.abs(local.x) < 1.95 && local.z > -1.05 && local.z < 1.65) {
      return false;
    }
    // Nine-candle altar
    if (Math.hypot(local.x - altarLocal.x, local.z - altarLocal.z) < 0.75) return false;
    // Straw watchers around the ring
    for (const w of WATCHERS) {
      if (Math.hypot(local.x - w.x, local.z - w.z) < 0.72) return false;
    }
    return true;
  };

  // Sweep small angles around straight-behind first so she stays dead-behind Sora's neck;
  // every offset <= 1.05 rad guarantees `facing <= -0.50` (completely behind the camera).
  const backYaw = yaw + Math.PI;
  const angles = [0, 0.22, -0.22, 0.44, -0.44, 0.66, -0.66, 0.88, -0.88, 1.05, -1.05];
  const dists = [BEHIND_BACK_DISTANCE, 2.45, 2.25, 2.85];
  for (const offset of angles) {
    const a = backYaw + offset;
    const dx = Math.sin(a);
    const dz = Math.cos(a);
    for (const d of dists) {
      const wx = feet.x + dx * d;
      const wz = feet.z + dz * d;
      if (isClear(wx, wz)) return { x: wx, z: wz };
    }
  }

  // Fallback: static ring gap spot if it lies behind Sora, else directly behind at safe distance.
  const extraWorld = {
    x: shrine.x + EXTRA.x * cosS + EXTRA.z * sinS,
    z: shrine.z + EXTRA.z * cosS - EXTRA.x * sinS,
  };
  const ex = extraWorld.x - feet.x;
  const ez = extraWorld.z - feet.z;
  const eDist = Math.hypot(ex, ez);
  const eFacing = (ex * Math.sin(yaw) + ez * Math.cos(yaw)) / Math.max(0.2, eDist);
  if (eDist >= SHRINE_SCARE.shy + 0.15 && eFacing < SHRINE_SCARE.away) {
    return extraWorld;
  }
  return {
    x: feet.x + Math.sin(backYaw) * BEHIND_BACK_DISTANCE,
    z: feet.z + Math.cos(backYaw) * BEHIND_BACK_DISTANCE,
  };
}

export type ShrineStage =
  "tapping" | "listening" | "parting" | "open" | "seated" | "standing" | "following" | "spent";
export type ShrineCue =
  | "tap"
  | "hush"
  | "snap"
  | "open"
  | "lampOut"
  /** Somebody is in there. */
  | "breath"
  /** Nobody is, and there is one more in the ring. */
  | "rise"
  /** Seen in the ring. */
  | "meet"
  /** Gone from it: in a blink of the dark if they were looking at it. */
  | "vanish"
  | "slip"
  | "step"
  | "lastStep";

export interface ShrineSense {
  /** Metres from the doors. */
  distance: number;
  /** 1 looking straight at the doors, -1 with their back to them. */
  facing: number;
  /** The same for where the one more stands. */
  extra: { distance: number; facing: number };
  /** How fast Sora is walking (m/s). */
  speed: number;
  /** Something else has the night: nothing new begins. */
  blocked: boolean;
  /** True while the nine altar candles have not yet unlocked the bound shrine doors. */
  doorsLocked?: boolean;
}

export class ShrineScare {
  stage: ShrineStage = "tapping";
  private looked = 0;
  private clock = 0;
  private wait = 0.6;
  private taps = 0;
  private walked = 0;
  private steps = 0;
  private still = 0;
  private met = false;

  constructor(private readonly random: () => number = Math.random) {}

  /** The doors are open and the candles are out. */
  get opened(): boolean {
    return !(this.stage === "tapping" || this.stage === "listening" || this.stage === "parting");
  }

  /** In the middle of it: no other scare should start. */
  get active(): boolean {
    return this.stage === "parting" || (this.opened && this.stage !== "spent");
  }

  /** Whether the straw people look at Sora, not at the doors. */
  get watched(): boolean {
    return this.stage !== "tapping";
  }

  /** It has all happened already (a saved game). */
  spend(): void {
    this.stage = "spent";
  }

  /** Directly parts the cord and begins opening the doors (e.g., pressing E on doors or candles). */
  part(): ShrineCue[] {
    if (this.opened || this.stage === "parting" || this.stage === "spent") return [];
    this.stage = "parting";
    this.clock = 0;
    return ["snap"];
  }

  /** Restores the initial tapping state on an in-place checkpoint rollback. */
  reset(): void {
    this.stage = "tapping";
    this.looked = 0;
    this.clock = 0;
    this.wait = 0.6;
    this.taps = 0;
    this.walked = 0;
    this.steps = 0;
    this.still = 0;
    this.met = false;
  }

  update(dt: number, sense: ShrineSense): ShrineCue[] {
    const cues: ShrineCue[] = [];
    const s = SHRINE_SCARE;
    if (this.stage === "spent") return cues;
    // Once the thread has gone the doors will open, whatever else there is.
    if (this.stage === "parting") {
      const before = this.clock;
      this.clock += dt;
      if (before < s.opens && this.clock >= s.opens) cues.push("open");
      if (this.clock >= s.dies) {
        cues.push("lampOut");
        this.stage = "open";
      }
      return cues;
    }
    if (sense.blocked) return cues;

    switch (this.stage) {
      case "tapping":
        this.tap(dt, sense, cues);
        break;
      case "listening":
        if (sense.facing > s.looks - 0.1) this.looked += dt;
        if (!sense.doorsLocked && this.looked >= s.looked && sense.facing < s.away) {
          this.stage = "parting";
          this.clock = 0;
          cues.push("snap");
        } else if (sense.distance > s.leaves) {
          this.stage = "tapping";
          this.wait = 0.5;
          this.taps = 3;
        }
        break;
      case "open":
        if (sense.distance > s.breathes) {
          this.follow();
        } else if (sense.facing > s.back) {
          cues.push("breath");
          this.stage = "seated";
        }
        break;
      case "seated":
        // It never moves while they look: not until doors and ring are both out of sight.
        if (sense.facing < s.away && sense.extra.facing < s.unseen) {
          cues.push("rise");
          this.stage = "standing";
          this.met = false;
          this.looked = 0;
        } else if (sense.distance > s.breathes) {
          cues.push("slip");
          this.follow();
        }
        break;
      case "standing":
        this.stand(dt, sense, cues);
        break;
      case "following":
        this.trail(dt, sense, cues);
        break;
    }
    return cues;
  }

  private tap(dt: number, sense: ShrineSense, cues: ShrineCue[]): void {
    const s = SHRINE_SCARE;
    if (sense.distance < s.near && sense.facing > s.looks) {
      this.stage = "listening";
      this.looked = 0;
      cues.push("hush");
      return;
    }
    if (sense.distance > s.hears) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    cues.push("tap");
    // Two or three together, then it listens for an answer.
    if (--this.taps > 0) this.wait = 0.24 + this.random() * 0.2;
    else {
      this.taps = 2 + Math.floor(this.random() * 2);
      this.wait = 1.9 + this.random() * 2.1;
    }
  }

  /** One more in the ring: it lets itself be seen, and not be reached. */
  private stand(dt: number, { extra, distance }: ShrineSense, cues: ShrineCue[]): void {
    const s = SHRINE_SCARE;
    if (!this.met) {
      if (extra.facing > s.meets || (extra.distance < s.shy + 0.35 && extra.facing > 0.55)) {
        this.met = true;
        this.looked = 0;
        cues.push("meet");
      } else if (distance > s.breathes || (extra.distance < 1.95 && extra.facing < s.unseen)) {
        // Walked out past it or backed straight into it without ever looking.
        cues.push("slip");
        this.follow();
      }
      return;
    }
    if (extra.facing < s.unseen) {
      cues.push("slip");
      this.follow();
      return;
    }
    if (extra.facing > s.looks - 0.12) this.looked += dt;
    if (extra.distance < s.shy || this.looked >= s.stared) {
      cues.push("vanish");
      this.follow();
    }
  }

  /** Behind them, and only while they walk away from it. */
  private trail(dt: number, sense: ShrineSense, cues: ShrineCue[]): void {
    const s = SHRINE_SCARE;
    if (this.steps > 0 && sense.facing > 0.5) {
      this.stage = "spent";
      return;
    }
    if (sense.facing < s.away && sense.speed > 0.5) {
      this.still = 0;
      if (this.steps >= s.steps) return;
      this.walked += sense.speed * dt;
      if (this.walked >= s.stride) {
        this.walked -= s.stride;
        this.steps++;
        cues.push("step");
      }
    } else if (this.steps > 1 && sense.speed < 0.2) {
      this.still += dt;
      if (this.still >= 0.3) {
        cues.push("lastStep");
        this.stage = "spent";
      }
    }
  }

  private follow(): void {
    this.stage = "following";
    // It lets them get a few paces off first.
    this.walked = -1.6;
    this.steps = 0;
    this.still = 0;
  }
}

// ------------------------------------------------------------------ Act III Bronze Token procession

export type ProcessionCue = "vacuum" | "tremor" | "cordGust" | "ringAwake";

export const PROCESSION_MILESTONES = {
  /** Just past the bamboo gate along the red-thread trail (m). */
  gate: 13.5,
  /** Deep middle stretch of the forest trail (m). */
  midTrail: 28,
  /** Final dark bend approaching the shrine clearing (m). */
  bend: 41,
  /** Distance from the shrine doors where the straw-watcher ring awakens (m). */
  clearingDist: 11.5,
} as const;

export interface ProcessionSense {
  /** True while carrying the refused Bronze Token back to the forest shrine (pre-placement). */
  readonly active: boolean;
  /** Perpendicular distance from the red-thread trail centreline (m). */
  readonly trailDistance: number;
  /** Distance progressed along the trail from the farm fence gap (m). */
  readonly trailAlong: number;
  /** Distance from the shrine doorway (m). */
  readonly clearingDistance: number;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/**
 * Act III Climax Walk: pure zero-jumpscare dread procession while Sora carries Grandfather's
 * refused Bronze Token back down the dark old-forest trail to the abandoned shrine hearth.
 */
export class TokenProcession {
  /** 0–1 dread pressure rising smoothly toward the shrine hearth. */
  dread = 0;
  /** 0–1 cold kerosene lamp choke felt along the trail. */
  chill = 0;
  /** 0–1 nocturnal insect/frog silence driving dead forest hush. */
  silence = 0;
  /** True once Sora enters the shrine ring and the straw watchers awaken toward her. */
  ringAwake = false;

  private readonly fired = new Set<ProcessionCue>();

  reset(): void {
    this.dread = 0;
    this.chill = 0;
    this.silence = 0;
    this.ringAwake = false;
    this.fired.clear();
  }

  update(dt: number, sense: ProcessionSense): ProcessionCue[] {
    const cues: ProcessionCue[] = [];
    const step = Math.max(0, Math.min(0.1, dt));
    const inCorridor =
      sense.active &&
      ((sense.trailDistance < 8.5 && sense.trailAlong >= 11) || sense.clearingDistance < 14);

    if (!inCorridor) {
      const decay = Math.exp(-step * 2.5);
      this.dread = this.dread * decay < 0.004 ? 0 : this.dread * decay;
      this.chill = this.chill * decay < 0.004 ? 0 : this.chill * decay;
      this.silence = this.silence * decay < 0.004 ? 0 : this.silence * decay;
      if (!sense.active) this.ringAwake = false;
      return cues;
    }

    const trailP = clamp01((sense.trailAlong - 11) / 38);
    const clearP = clamp01((14 - sense.clearingDistance) / 9);
    const progress = Math.max(trailP, clearP);

    const k = 1 - Math.exp(-step * 2.8);
    this.dread += (0.24 + 0.52 * progress - this.dread) * k;
    this.chill += (0.16 + 0.46 * progress - this.chill) * k;
    this.silence += (0.48 + 0.44 * progress - this.silence) * k;

    const fire = (cue: ProcessionCue) => {
      if (this.fired.has(cue)) return;
      this.fired.add(cue);
      cues.push(cue);
    };

    if (sense.trailAlong >= PROCESSION_MILESTONES.gate) fire("vacuum");
    if (sense.trailAlong >= PROCESSION_MILESTONES.midTrail) fire("tremor");
    if (sense.trailAlong >= PROCESSION_MILESTONES.bend) fire("cordGust");
    if (sense.clearingDistance < PROCESSION_MILESTONES.clearingDist) {
      this.ringAwake = true;
      fire("ringAwake");
    }
    return cues;
  }
}
