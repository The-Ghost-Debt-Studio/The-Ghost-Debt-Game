import { TRAIL_LENGTH } from "./oldForestPath";

/**
 * What stands in the way to the old forest's shrine, and what can be asked for there
 * (village/TrailGate, village/ShrineRite).
 *
 * A gate of old bamboo shuts the trail, tied with three red knots on the farm's side: to keep something
 * in. The cloth nailed to it has the square of nine numbers on it that the candle board before
 * the shrine is cut with, where most of them have worn away. Lit in counting order the nine
 * candles stand; one out of its turn and they are all breathed out, and the match is spent.
 *
 * As everywhere here nothing runs on a clock: untying, walking on and looking back move it on.
 */

export const SHRINE_GATE_OPENED = "ep1.shrineGate.opened";
export const SHRINE_SQUARE_SOLVED = "ep1.shrineRite.solved";
export const SHRINE_SQUARE_ORDER = "ep1.shrineRite.order";
export const SHRINE_PAGE_TAKEN = "ep1.shrineRite.page";
/** The token has burned: the doors are shut again, and nothing out there will burn. */
export const SHRINE_ANSWERED = "ep1.oldShrine.answered";

/** What the nine candles' blessing gives Sora once Sok's page & match are taken. */
export const SHRINE_WARD = {
  /** Corner incense burns this fraction as fast, and the haunted dark corner no longer doubles. */
  incenseDrain: 0.65,
  /** Hurricane lamp kerosene burns this fraction as fast. */
  lampDrain: 0.75,
  /** Krasue agitation builds slower and cools faster outdoors, with longer calm gaps. */
  krasueAgitation: 0.65,
  krasueCalm: 1.35,
  krasueDormantScale: 1.35,
  /** Final ritual hold duration (s) once the nine candles stood for Sora (down from 25 s). */
  ritualSeconds: 18,
} as const;

/** Metres along the trail to the gate. */
export const GATE_ALONG = 15;
/** The candle altar, in the shrine's own frame, and which way it faces there. */
export const ALTAR = { x: 1.62, z: 2.62, yaw: -0.5 } as const;

/** Default Lo Shu magic square cut into the altar board, row by row from the far side. */
export const CANDLE_SQUARE = [2, 9, 4, 7, 5, 3, 6, 1, 8] as const;

export const KHMER_DIGITS = ["០", "១", "២", "៣", "៤", "៥", "៦", "៧", "៨", "៩"] as const;

/** Generates a randomized permutation of 1–9 (never the trivial ascending 1..9 order). */
export function generateRandomCandleOrder(rand: () => number = Math.random): number[] {
  const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = nums.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [nums[i], nums[j]] = [nums[j], nums[i]];
  }
  if (nums.every((n, idx) => n === idx + 1)) {
    [nums[0], nums[8]] = [nums[8], nums[0]];
  }
  return nums;
}

/** Parses a persisted comma-separated permutation of 1–9, returning null if missing or invalid. */
export function parseCandleOrder(raw: string): number[] | null {
  if (!raw) return null;
  const parts = raw
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 9);
  if (parts.length !== 9) return null;
  if (new Set(parts).size !== 9) return null;
  return parts;
}

/** Reads the playthrough's randomized 9-candle order from flags, generating & persisting one if unset. */
export function resolveCandleOrder(
  flags: { get(key: string, fallback: string): string; set(key: string, value: string): void },
  rand: () => number = Math.random,
): number[] {
  const existing = parseCandleOrder(flags.get(SHRINE_SQUARE_ORDER, ""));
  if (existing) return existing;
  const order = generateRandomCandleOrder(rand);
  flags.set(SHRINE_SQUARE_ORDER, order.join(","));
  return order;
}

/** Formats a 9-number square into 3 compact rows (`"a b c · d e f · g h i"` in English or Khmer). */
export function formatCandleSquareRows(order: readonly number[], lang: "en" | "km" = "en"): string {
  const digit = (n: number) => (lang === "km" ? (KHMER_DIGITS[n] ?? String(n)) : String(n));
  return [0, 3, 6]
    .map((i) =>
      order
        .slice(i, i + 3)
        .map(digit)
        .join(" "),
    )
    .join(" · ");
}

/**
 * What Sok left under the altar, for whoever keeps his vigil. It says what he asked for here and
 * that he was refused, and no more: whose name is left is for the slip at dawn, and what he did
 * the year before is for Episode 3. This is not the shrine his grandfather went to.
 */
export const JOURNAL_SHRINE = [
  {
    title: "The Shrine Nobody Keeps",
    paper: "journal_torn",
    titleKm: "ខ្ទមក្នុងព្រៃដែលគ្មានអ្នកថែ",
    text: "If you are reading this, you have untied my three red knots at the bamboo gate, and you have seen what sits inside those doors.\n\nDo not mistake this place for the deep-forest shrine my grandfather walked to in 1910. This shrine is far older, and it owes our family nothing. Long before our time, another household sealed an unnamed girl in white inside here as an offering — bound at the wrists with red cord — and planted six straw ting mong facing inward so she could never walk back out. Nobody in the village remembers who she was.\n\nI only came out here because I had already begged everyone else for help and got none. I tied the red thread along the trees myself on the way in, afraid the dark woods would swallow my path before I could find my way back out.",
    textKm:
      "បើក្មួយកំពុងអានក្រដាសនេះ មានន័យថាក្មួយបានស្រាយចំណងក្រហមទាំងបីរបស់ពូនៅរបងឫស្សី រួចបានឃើញអ្វីដែលអង្គុយនៅខាងក្នុងទ្វារខ្ទមនេះហើយ។\n\nកុំច្រឡំថាទីនេះជាខ្ទមព្រៃជ្រៅឆ្នាំ ១៩១០ ដែលជីតាពូធ្លាប់ទៅឱ្យសោះ។ ខ្ទមនេះចាស់ជាងនោះឆ្ងាយណាស់ ហើយវាគ្មានជំពាក់បំណុលអ្វីនឹងគ្រួសារយើងទេ។ យូរមកហើយមុនជំនាន់យើង មានគ្រួសារផ្សេងទៀតបានយកក្មេងស្រីអាវសម្នាក់មកចងដៃនឹងអំបោះក្រហម បិទខ្ទាស់ទុកជាតង្វាយនៅក្នុងទ្វារខ្ទមនេះ ហើយដាក់ទីងមោងចំបើងប្រាំមួយបែរមុខចូលខាងក្នុង ដើម្បីឃ្លាំកុំឱ្យនាងហ៊ានដើរចេញរួច។ អ្នកភូមិសព្វថ្ងៃគ្មានអ្នកណាចាំឈ្មោះនាងទៀតឡើយ។\n\nពូដាច់ចិត្តដើរចូលមកទីនេះ ក៏ព្រោះតែពូបានទៅរកគេជួយគ្រប់កន្លែងអស់ហើយ តែគ្មានអ្នកណាជួយបាន។ តាមផ្លូវចូល ពូចងអំបោះក្រហមជាប់នឹងដើមឈើដោយដៃខ្លួនឯង ព្រោះខ្លាចវង្វេងរកផ្លូវចេញវិញអត់ឃើញក្នុងព្រៃងងឹតនេះ។",
  },
  {
    title: "What I Asked For",
    paper: "journal_torn",
    titleKm: "អ្វីដែលពូបានមកសុំ",
    text: "I knelt before the steps, lit all nine candles in order, and begged whatever waits inside to stand between our house and what is coming for us. I even cut a lock of my own hair and laid it down as my promise.\n\nEvery single flame went out at the same instant, as if something blew across my face. Then the shrine doors slammed shut with nobody near them. Now I understand: whatever sleeps inside only answers someone offered up in another’s place, the same way she was — never the hand that tied the knot.\n\nI am leaving one of our blessed matches inside this tin. If the candles ever stand burning for you, perhaps you can reach further than I did.\n\nPeople in the village will whisper that I tied that bamboo gate shut to keep the spirit away from them. That is not true. I tied it in so it would wait for me, not for them.",
    textKm:
      "ពូបានលុតជង្គង់មុខជណ្ដើរ អុជទៀនទាំងប្រាំបួនតាមលំដាប់ រួចអង្វរសុំឱ្យអ្វីដែលនៅខាងក្នុងជួយឈររារាំងកុំឱ្យគ្រោះចង្រៃចូលដល់ផ្ទះយើង។ ពូថែមទាំងកាត់សក់ខ្លួនឯងមួយចុកដាក់ថ្វាយជាពាក្យសច្ចាទៀតផង។\n\nប៉ុន្តែភ្លើងទៀនទាំងប្រាំបួនស្រាប់តែរលត់ព្រមគ្នាភ្លាមៗ ដូចមានខ្យល់ត្រជាក់ផ្លុំកាត់មុខ រួចទ្វារខ្ទមទាំងពីរក៏បិទលាន់ផាំងដោយខ្លួនឯង ទាំងគ្មានមនុស្សនៅក្បែរ។ ពេលនោះទើបពូយល់៖ អ្វីដែលដេកចាំក្នុងខ្ទមនេះ វាព្រមស្ដាប់តែអ្នកដែលត្រូវគេយកទៅសងជំនួសដូចនាងប៉ុណ្ណោះ — វាមិនព្រមស្ដាប់ដៃអ្នកដែលជាអ្នកចងចំណងដាក់គេឡើយ។\n\nពូទុកឈើគូសសូត្រប្រោះមួយដើមក្នុងប្រអប់ដែកនេះ។ បើទៀនទាំងប្រាំបួនព្រមឆេះសម្រាប់ក្មួយ ប្រហែលជាក្មួយអាចដើរទៅបានឆ្ងាយជាងពូ។\n\nអ្នកភូមិប្រហែលជានាំគ្នានិយាយថា ពូចងរបងឫស្សីនោះបិទដើម្បីការពារកុំឱ្យវាចេញចូលភូមិ។ មិនមែនទេ — ពូចងបិទវាទុកខាងក្នុង ដើម្បីឱ្យវារង់ចាំតែពូម្នាក់ មិនមែនរង់ចាំពួកគេទេ។",
  },
] as const;

export type CandleAnswer = "lit" | "solved" | "wrong";

/** The nine candles: lit one after another by the number assigned to each cell. */
export class CandleSquare {
  /** How many stand lit; the next one wanted is one more. */
  count = 0;
  private nums: number[];

  constructor(order: readonly number[] = CANDLE_SQUARE) {
    this.nums = [...order];
  }

  get order(): readonly number[] {
    return this.nums;
  }

  setOrder(order: readonly number[]): void {
    if (order.length !== 9) return;
    this.nums = [...order];
  }

  numberAt(candle: number): number {
    return this.nums[candle] ?? 0;
  }

  get solved(): boolean {
    return this.count === this.nums.length;
  }

  lit(candle: number): boolean {
    return this.numberAt(candle) <= this.count;
  }

  touch(candle: number): CandleAnswer | null {
    if (this.solved || this.lit(candle)) return null;
    if (this.numberAt(candle) !== this.count + 1) {
      return "wrong";
    }
    this.count++;
    return this.solved ? "solved" : "lit";
  }

  /** A saved game in which it has been done. */
  finish(): void {
    this.count = this.nums.length;
  }

  /** Resets all nine candles to unlit on checkpoint retry. */
  reset(): void {
    this.count = 0;
  }
}

/** What the gate does as each knot comes undone, whichever is taken first. */
export type GateCue = "hush" | "push" | "open";
const GATE_CUES: readonly GateCue[] = ["hush", "push", "open"];
export const KNOTS = GATE_CUES.length;
/** How long a knot takes (s), and how far Sora may move at it (m). */
export const UNTYING = { seconds: 1.15, slip: 0.55 } as const;

export class GateKnots {
  readonly undone = new Set<number>();
  private busy = -1;
  private spent = 0;

  get opened(): boolean {
    return this.undone.size >= KNOTS;
  }

  /** The knot being worked at, or -1. */
  get at(): number {
    return this.busy;
  }

  begin(knot: number): boolean {
    if (this.busy >= 0 || this.undone.has(knot) || knot < 0 || knot >= KNOTS) return false;
    this.busy = knot;
    this.spent = 0;
    return true;
  }

  /** `moved`: metres from where the knot was taken hold of. */
  update(dt: number, moved: number): GateCue | null {
    if (this.busy < 0) return null;
    if (moved > UNTYING.slip) {
      this.busy = -1;
      return null;
    }
    this.spent += dt;
    if (this.spent < UNTYING.seconds) return null;
    this.undone.add(this.busy);
    this.busy = -1;
    return GATE_CUES[this.undone.size - 1];
  }

  open(): void {
    this.busy = -1;
    for (let i = 0; i < KNOTS; i++) this.undone.add(i);
  }

  reset(): void {
    this.busy = -1;
    this.spent = 0;
    this.undone.clear();
  }
}

export const FOLLOWER = {
  /** Where it stands to begin with: along the trail, and off to its side (m). */
  from: 28.5,
  aside: -2,
  /** Sora must be this far past it before it stirs (m). */
  passed: 2.4,
  /** How far behind it stands each time, and what must be walked between (m). */
  behind: [5.2, 3.9, 2.8],
  walk: 3.6,
  /** It is let go of where the clearing opens (m along). */
  until: TRAIL_LENGTH - 6.5,
  /** Out of sight below this cosine, looked at above that one. */
  unseen: 0.5,
  looked: 0.84,
  /** Nearer than this it is not there (m). */
  shy: 1.4,
} as const;

export interface FollowerSense {
  /** Metres along the trail Sora has come. */
  along: number;
  /** 1 looking straight at it, -1 with their back to it. */
  facing: number;
  distance: number;
  /** Something else has the night. */
  blocked: boolean;
}

export type FollowerCue =
  /** It stands somewhere else (`along`, `aside`). */
  | "moved"
  /** Looked at, for the first time where it now stands. */
  | "seen"
  /** Gone under their eyes, and gone behind their back. */
  | "vanish"
  | "slip";

/** One of the straw people that is not in the ring: it moves only while nobody looks at it. */
export class StrawFollower {
  along: number = FOLLOWER.from;
  aside: number = FOLLOWER.aside;
  gone = false;
  private hops = 0;
  private seen = false;
  private walkedFrom: number = FOLLOWER.from;

  update({ along, facing, distance, blocked }: FollowerSense): FollowerCue | null {
    const f = FOLLOWER;
    if (this.gone || blocked) return null;
    const hidden = facing < f.unseen;
    if (this.hops > 0 && distance < f.shy) return this.leave(hidden ? "slip" : "vanish");
    if (!hidden) {
      if (this.seen || facing < f.looked || (this.hops === 0 && distance > 9)) return null;
      this.seen = true;
      return "seen";
    }
    if (this.hops === 0) {
      if (along < f.from + f.passed) return null;
    } else {
      if (along >= f.until || along < this.along - 1.5) return this.leave("slip");
      if (along - this.walkedFrom < f.walk) return null;
      if (this.hops >= f.behind.length) return this.seen ? this.leave("slip") : null;
    }
    this.along = along - f.behind[this.hops++];
    this.aside = 0.25 * (this.hops % 2 ? 1 : -1);
    this.walkedFrom = along;
    this.seen = false;
    return "moved";
  }

  leave(how: "vanish" | "slip"): FollowerCue {
    this.gone = true;
    return how;
  }

  reset(): void {
    this.along = FOLLOWER.from;
    this.aside = FOLLOWER.aside;
    this.gone = false;
    this.hops = 0;
    this.seen = false;
    this.walkedFrom = FOLLOWER.from;
  }
}
