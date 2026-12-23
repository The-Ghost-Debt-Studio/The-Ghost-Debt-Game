import type { Flags } from "@/core/Flags";
import { SHRINE_PAGE_TAKEN } from "../data/shrineRite";

/** Sok's note, then Vuthy's call, so that the choice about the journal is made knowing the truth. */
const RESOLUTION_STAGES = [
  "dawn",
  "slip",
  "call",
  "choice",
  "map",
  "title",
  "summary",
  "credits",
] as const;
export type ResolutionStage = (typeof RESOLUTION_STAGES)[number];
/** R01–R05: each reveal and the one-time respect award survive reloads. */
export class ResolutionProgress {
  constructor(readonly flags: Flags) {}
  get available(): boolean {
    return this.flags.get("ep1.seal1.broken", false);
  }
  get stage(): ResolutionStage {
    const stage = this.flags.get<ResolutionStage>("ep1.resolution.stage", "dawn");
    if (!RESOLUTION_STAGES.includes(stage)) return "dawn";
    // Saves from when the choice came before the note: she has still to read it.
    if (stage === "choice" && !this.flags.get("ep1.slip.read", false)) return "slip";
    return stage;
  }
  begin(): boolean {
    if (!this.available) return false;
    this.flags.set("ep1.resolution.started", true);
    this.flags.set("ep1.checkpoint", "CP6");
    const stage = this.stage;
    if (stage === "dawn") this.flags.set("ep1.clock", "05:30");
    if (stage === "slip") this.enter(stage);
    return true;
  }
  choose(shared: boolean): boolean {
    if (!this.available || this.stage !== "choice" || this.flags.has("ep1.journal.shared"))
      return false;
    this.flags.set("ep1.journal.shared", shared);
    return true;
  }
  advance(): boolean {
    if (!this.available || (this.stage === "choice" && !this.flags.has("ep1.journal.shared")))
      return false;
    const index = RESOLUTION_STAGES.indexOf(this.stage);
    if (index === RESOLUTION_STAGES.length - 1) return false;
    this.enter(RESOLUTION_STAGES[index + 1]);
    return true;
  }
  /** Moves to a reveal and records what it changes; entering the same one again changes nothing more. */
  private enter(next: ResolutionStage): void {
    this.flags.set("ep1.resolution.stage", next);
    if (next === "slip") {
      this.flags.set("ep1.vuthy.left", true);
      this.flags.set("ep1.clock", "05:35");
      this.flags.set("ep1.slip.unread", false);
      this.flags.set("ep1.slip.read", true);
    }
    if (next === "call") this.flags.set("ep1.clock", "05:38");
    if (next === "choice") {
      this.flags.set("ep1.clock", "05:40");
      this.write("SB-R-NAME");
    }
    if (next === "map") {
      this.flags.set("ep1.clock", "05:42");
      this.flags.set("ep1.map.pagoda", true);
      this.flags.set("series.night", 3);
      this.write("SB-R-PLACE", "SB-08");
    }
    if (next === "summary" && !this.flags.get("ep1.complete", false)) {
      const respect =
        Number(this.flags.get("ep1.betel.firstTry", false)) +
        Number(!this.flags.get("ep1.incense.neglected", false));
      this.flags.set("ep1.respect.earned", respect);
      this.flags.set("series.respect", Math.min(9, this.flags.get("series.respect", 0) + respect));
      this.flags.set("ep1.complete", true);
      this.flags.set("series.nextEpisode", 2);
    }
  }
  private write(...entries: string[]): void {
    const written = new Set(this.flags.get("sketchbook.written", "").split(",").filter(Boolean));
    for (const entry of entries) written.add(entry);
    this.flags.set("sketchbook.written", [...written].join(","));
  }
  get lore(): string[] {
    const found = [1, 2, 3, 4, 5]
      .map((n) => `L${n}`)
      .filter((id) => this.flags.get(`lore.ep1.${id}`, false));
    if (this.flags.get(SHRINE_PAGE_TAKEN, false)) found.push("SB-SHRINE-PAGE");
    return found;
  }
}
