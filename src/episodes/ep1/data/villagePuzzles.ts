import type { Flags } from "@/core/Flags";
import type { DocumentPage } from "@/ui/html/DocumentReader";

/**
 * Pure data & deduction logic for Episode 1 Village's 4 interconnected puzzles & obstacles.
 * Coordinates are in Babylon world space (x = -Blender x, y = Blender z, z = -Blender y).
 */

/** Puzzle 1: Sealed Compound Gate 3-dial brass padlock code (Noodle 7 · Barber 4 · Moto 2). */
export const GATE_CODE = [7, 4, 2] as const;

/** Puzzle 4: Hall Pendulum Clock target time (deduced from village mourning + 20:12 motif). */
export const CLOCK_TARGET = { hour: 1, minute: 12 } as const;

/** Cursed times on the hall clock that chime 13× and unleash a Preay house haunt. */
export const CLOCK_CURSED_TIMES: readonly { hour: number; minute: number }[] = [
  { hour: 0, minute: 0 },
  { hour: 3, minute: 0 },
  { hour: 20, minute: 12 },
];

export type WardStationId = "neakta" | "stupas" | "ruin";
export type WardOfferingId = "well_water" | "sacred_thread" | "ward_marigold";
export type IncenseCount = 1 | 2 | 3;

export interface WardStationSpec {
  readonly id: WardStationId;
  readonly expectedOffering: WardOfferingId;
  readonly expectedIncense: IncenseCount;
  readonly position: readonly [number, number];
}

/**
 * Puzzle 3: Three folklore ward stations around the compound. Their names and inscriptions
 * are `puzzle.ward.<id>.name` and `.hint` in the string tables.
 * Real Khmer cultural grounding:
 * - 3 incense sticks honour sacred guardians (Neak Ta) and family ancestors (Stupas).
 * - 1 incense stick is offered only to unquiet wandering dead (the burnt hearth of the ruin).
 * Confusing the sacred and unquiet counts provokes Preay.
 */
export const WARD_STATIONS: readonly WardStationSpec[] = [
  {
    id: "neakta",
    expectedOffering: "well_water",
    expectedIncense: 3,
    position: [2.55, 34.9],
  },
  {
    id: "stupas",
    expectedOffering: "sacred_thread",
    expectedIncense: 3,
    position: [25.0, -46.85],
  },
  {
    id: "ruin",
    expectedOffering: "ward_marigold",
    expectedIncense: 1,
    position: [6.6, -45.8],
  },
];

/** Exact Babylon (x, z) placements for village puzzle props & obstacles (verified via Blender raycasts). */
export const PUZZLE_SPOTS = {
  /** Main farm gate barred by a chained 3-dial padlock across the cart track. */
  gate: [0, 40.0] as const,
  /** Side fence loose planks bound with red ward cord (sealed; player must unlock main gate). */
  sideFence: [-7.5, 40.0] as const,
  /** Roadside Noodle Stall wooden veranda table (`Y = 1.456`), squarely inside table bounds & 61 cm clear of ashtray: Clue 1 calendar (7). */
  noodleClue: [-2.02, 57.5] as const,
  /** Roadside Barber Shop wooden veranda bench (`Y = 0.91`) beside the oil lamp: vintage valve radio -> 4 knocks. */
  barberRadio: [13.3, 46.15] as const,
  /** Roadside Barber Shop walkable interior between the two red barber chairs where Headless Ghost appears. */
  barberGhost: [11.7, 44.1] as const,
  /** Roadside Moto Shop walkable interior workbench (`Y = 0.48`): open kerosene ledger (Lot 2). */
  motoLedger: [12.45, 60.85] as const,
  /** Detailed brick village well inside the south gate (village_well.py). */
  well: [-9.5, 33.0] as const,
  /** Behind the brick well curb where Headless Ghost peeks during a failed tug. */
  wellGhost: [-9.5, 31.6] as const,
  /** Counterweight laterite stone near the yard-to-byre track. */
  wellWeight: [-24.5, -2.2] as const,
  /** Iron grapple hook & rope on the servants' hut plank floor (`Y = 1.205`). */
  wellHook: [37.4, -36.6] as const,
  /** Torn right half of Kanha's betel drawing on the servants' hut floor crate (`Y = 1.205`). */
  tornDrawing: [38.2, -37.2] as const,
  /** White cotton thread bundle on the kitchen house floor (`Y = 2.505`). */
  sacredThread: [22.2, -17.5] as const,
  /** Fresh marigold offering dish beside the front yard entrance. */
  wardMarigold: [-3.4, -3.5] as const,
  /** Monks' ward-offering ritual note on the open corner of the monks' table (`Y = 0.618`), a hand's width from the candle. */
  wardGuideNote: [1.18, -15.735] as const,
  /** 1930s colonial wall pendulum clock mounted flush on parlour wainscoting wall (`X = -3.00`). */
  hallClock: [-3.09, -13.5] as const,
} as const;

/** Readable bilingual ritual note left on the monks' table teaching Khmer folklore deduction rules for the 3 wards. */
export const WARD_GUIDE_DOC: readonly DocumentPage[] = [
  {
    title: "Monks’ Note · The Three Offerings",
    paper: "monks",
    art: "offerings",
    titleKm: "កំណត់ត្រាលោកសង្ឃ · របៀបរៀបតង្វាយទាំងបីកន្លែង",
    text:
      "Left by the elder monks after evening prayers for the Chea family:\n\n" +
      "Tonight the land spirit is restless and angry. Before the midnight watch begins, calm the grounds around the house by bringing each of the three places the offering that fits it:\n\n" +
      "• Cool water from the brick well — pour and offer at the Neak Ta shrine by the south gate, to cool the anger of the guardian watching over the land.\n" +
      "• Plain white cotton thread (sai sin) from the kitchen house — offer at the family stupas behind the house, to honor the family elders resting there.\n" +
      "• Fresh yellow marigolds from the front yard — bring to the old burnt stove outside behind the house, to offer kindness to a forgotten outsider who died away from the family home.",
    textKm:
      "ព្រះសង្ឃចាស់ទុំបានសរសេរទុកជូនគ្រួសារត្រកូល «ជា» ក្រោយពេលសូត្រមន្តល្ងាច៖\n\n" +
      "យប់នេះ អ្នកតាម្ចាស់ដីកំពុងខឹងមិនស្ងប់ទេ។ មុនពេលចាប់ផ្ដើមចាំយាមសពកណ្ដាលអធ្រាត្រ សូមញោមជួយរៀបតង្វាយឱ្យត្រូវតាមកន្លែងទាំងបីជុំវិញបរិវេណផ្ទះ ដើម្បីឱ្យស្ងប់ចិត្ត និងការពារផ្ទះសម្បែង៖\n\n" +
      "• ទឹកត្រជាក់ដងពីអណ្ដូងឥដ្ឋ — យកទៅដាក់ថ្វាយនៅខ្ទមអ្នកតាក្បែរខ្លោងទ្វារខាងត្បូង ដើម្បីជួយរំងាប់កំហឹងអ្នកតាម្ចាស់ដីដែលថែរក្សាភូមិដ្ឋាននេះ។\n" +
      "• អំបោះសីមាពណ៌សពីផ្ទះបាយ — យកទៅដាក់ថ្វាយនៅចេតិយដូនតាខាងក្រោយផ្ទះ ដើម្បីគោរពដឹងគុណ និងផ្សាភ្ជាប់ញាតិសន្ដានជីដូនជីតា។\n" +
      "• ផ្កាស្បៃរឿងពណ៌លឿងស្រស់ពីទីធ្លាមុខផ្ទះ — យកទៅដាក់នៅចង្ក្រានផ្ទះចាស់ដែលឆេះខ្លោចខាងក្រោយផ្ទះ ដើម្បីផ្សាយមេត្តាដល់ព្រលឹងអ្នកក្រៅដែលគេភ្លេចចោល ហើយស្លាប់ដោយគ្មានបុណ្យសព។",
  },
  {
    title: "Rule of Incense Sticks",
    paper: "monks",
    art: "incense",
    titleKm: "ច្បាប់អុជធូប និងផ្លូវអំបោះក្រហមចូលព្រៃ",
    text:
      "Count your incense sticks carefully at each place — never confuse respected spirits with a forgotten soul:\n\n" +
      "• Three sticks (3) — for sacred land guardians (Neak Ta) and respected family elders at the stupas.\n" +
      "• Two sticks (2) — never light two sticks anywhere; it is incomplete and disrespectful.\n" +
      "• One stick (1) — only for a lonely, forgotten soul who died outside the family without a proper funeral. Never light three sticks for a forgotten soul, and never light just one stick for the Neak Ta or the elders.\n\n" +
      "One more warning before midnight: check the broken back fence past the tool shed in the north-east corner. Someone tied red cord leading out into the old forest — whatever was shut up in those trees must be faced and answered tonight.",
    textKm:
      "ពេលអុជធូបនៅកន្លែងនីមួយៗ ត្រូវរាប់ចំនួនសរសៃឱ្យច្បាស់ — ហាមច្រឡំរវាងអ្នកគួរគោរព និងព្រលឹងអនាថាឱ្យសោះ៖\n\n" +
      "• ធូប ៣ សរសៃ — សម្រាប់អុជថ្វាយអ្នកតាម្ចាស់ដី និងគោរពដូនតានៅចេតិយគ្រួសារ។\n" +
      "• ធូប ២ សរសៃ — ហាមអុជដាច់ខាតនៅកន្លែងណាក៏ដោយ ព្រោះខុសទំនៀម និងមិនសមរម្យ។\n" +
      "• ធូប ១ សរសៃ — សម្រាប់តែព្រលឹងកំព្រាដែលស្លាប់ក្រៅគ្រួសារ គ្មានអ្នកធ្វើបុណ្យឱ្យប៉ុណ្ណោះ។ កុំអុជ ៣ សរសៃឱ្យព្រលឹងគ្មានបុណ្យ ហើយក៏កុំអុជតែ ១ សរសៃថ្វាយអ្នកតា ឬដូនតាដែរ។\n\n" +
      "រឿងមួយទៀតមុនកណ្ដាលអធ្រាត្រ៖ សូមដើរទៅមើលចន្លោះរបងបាក់ហួសរោងឧបករណ៍ នៅជ្រុងខាងជើងឆៀងខាងកើត (ទិសឦសាន) ផង។ មានគេចងអំបោះក្រហមលាតសន្ធឹងចូលទៅក្នុងព្រៃចាស់ — អ្វីដែលត្រូវគេចងបិទទុកក្នុងព្រៃនោះ ត្រូវតែទៅដោះស្រាយឱ្យចប់នៅយប់នេះ។",
  },
];

export type WellPhase = "broken" | "rigged" | "pull1" | "tug_danger" | "pull3" | "complete";

export interface GateCheckResult {
  solved: boolean;
  matchedCount: number;
}

export function checkGateCode(digits: readonly [number, number, number]): GateCheckResult {
  let matchedCount = 0;
  for (let i = 0; i < 3; i++) if (digits[i] === GATE_CODE[i]) matchedCount++;
  return { solved: matchedCount === 3, matchedCount };
}

export function checkWardStation(
  stationId: WardStationId,
  offering: WardOfferingId,
  incense: IncenseCount,
): "correct" | "wrong_incense" | "wrong_offering" {
  const spec = WARD_STATIONS.find((s) => s.id === stationId);
  if (!spec) return "wrong_offering";
  if (offering === spec.expectedOffering && incense === spec.expectedIncense) return "correct";
  if (offering === spec.expectedOffering) return "wrong_incense";
  return "wrong_offering";
}

export type ClockDialResult = "solved" | "cursed" | "wrong";

export function checkClockDial(hour: number, minute: number): ClockDialResult {
  const h = ((hour % 24) + 24) % 24;
  const m = ((minute % 60) + 60) % 60;
  if (h === CLOCK_TARGET.hour && m === CLOCK_TARGET.minute) return "solved";
  if (CLOCK_CURSED_TIMES.some((c) => c.hour === h && c.minute === m)) return "cursed";
  return "wrong";
}

/**
 * Pure state machine for the Brick Well 4-stage risk haul (Puzzle 2).
 * Pulling during `tug_danger` (or with an open lamp shining down the shaft) causes the
 * unseen hand below to yank the bucket back down. Waiting still with lamp out releases it.
 */
export class WellMechanism {
  phase: WellPhase = "broken";
  tugRemaining = 0;
  hasWeight = false;
  hasHook = false;
  tugFailures = 0;

  restore(flags: Flags): void {
    this.tugRemaining = 0;
    this.tugFailures = 0;
    this.hasWeight = flags.get("ep1.puzzle.well.weightAttached", false);
    this.hasHook = flags.get("ep1.puzzle.well.hookAttached", false);
    if (
      flags.get("ep1.puzzle.well.complete", false) ||
      flags.get("ep1.puzzle.well.hauled", false)
    ) {
      this.phase = "complete";
    } else if (this.hasWeight && this.hasHook) {
      this.phase = "rigged";
    } else {
      this.phase = "broken";
    }
  }

  attachParts(
    haveWeight: boolean,
    haveHook: boolean,
  ): "need_both" | "need_weight" | "need_hook" | "rigged" {
    if (haveWeight) this.hasWeight = true;
    if (haveHook) this.hasHook = true;
    if (this.hasWeight && this.hasHook) {
      if (this.phase === "broken") this.phase = "rigged";
      return "rigged";
    }
    if (!this.hasWeight && !this.hasHook) return "need_both";
    return this.hasWeight ? "need_hook" : "need_weight";
  }

  /** Called when Sora pulls the bamboo sweep (`E`). */
  pull(lampOpen: boolean): "not_ready" | "rising" | "tug_started" | "yanked_back" | "hauled" {
    if (this.phase === "broken") return "not_ready";
    if (this.phase === "complete") return "hauled";
    if (this.phase === "rigged") {
      this.phase = "pull1";
      return "rising";
    }
    if (this.phase === "pull1") {
      // Mid-shaft: water goes quiet and something grabs the bucket
      this.phase = "tug_danger";
      this.tugRemaining = 4.2;
      return "tug_started";
    }
    if (this.phase === "tug_danger") {
      // Pulling while something is holding the rope yanks it back down!
      this.tugFailures++;
      this.phase = "rigged";
      this.tugRemaining = 0;
      return "yanked_back";
    }
    if (this.phase === "pull3") {
      if (lampOpen) {
        // Shining the open flame straight down before clearing the rim still startles it once
        this.tugFailures++;
        this.phase = "tug_danger";
        this.tugRemaining = 3.2;
        return "yanked_back";
      }
      this.phase = "complete";
      return "hauled";
    }
    return "rising";
  }

  /** Ticks the tension window; only drains while Sora keeps her lamp out and holds still. */
  update(dt: number, lampOpen: boolean, movingFast: boolean): "none" | "released" {
    if (this.phase !== "tug_danger") return "none";
    if (!lampOpen && !movingFast) {
      this.tugRemaining -= dt;
      if (this.tugRemaining <= 0) {
        this.tugRemaining = 0;
        this.phase = "pull3";
        return "released";
      }
    }
    return "none";
  }
}

/** Counts how many of the 3 ancestral ward stations are solved. */
export function solvedWardCount(flags: Flags): number {
  let n = 0;
  for (const s of WARD_STATIONS) if (flags.get(`ep1.puzzle.ward.${s.id}`, false)) n++;
  return n;
}
