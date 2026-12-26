import en from "@/data/strings/en.json";
import { t, type StringKey } from "@/data/strings";
import type { SaveData } from "./SaveData";
import type { SaveStore } from "./SaveStore";

const NAMES: Record<string, StringKey> = {
  CP0: "checkpoint.CP0",
  CP1: "checkpoint.CP1",
  CP2: "checkpoint.CP2",
  CP3: "checkpoint.CP3",
  CP4: "checkpoint.CP4",
  CP5: "checkpoint.CP5",
  CP6: "checkpoint.CP6",
};

/**
 * Saves keep a checkpoint's place in English, so they read the same in either language;
 * each known place has a string, found by its English text.
 */
const LEGACY_PLACES: Record<string, StringKey> = {
  "Studio · Before the journey": "checkpoint.CP0",
  "House · Sok’s open doorway": "checkpoint.CP2",
  "Under the house · Safe entrance": "checkpoint.CP5",
  "Last safe place": "checkpoint.fallback",
  "Studio · Drafting table": "checkpoint.studioDrafting",
  "Studio · The telephone call": "checkpoint.studioCall",
  "Taxi · Departing Phnom Penh": "checkpoint.taxi",
  "Outside compound · Spirit house": "checkpoint.spiritHouse",
  "Village · Wellside memorial": "checkpoint.wellAppeased",
  "Pagoda · Sophal’s kuti": "checkpoint.kuti",
  "Clinic · Upper deck purification": "checkpoint.upperDeck",
  "Clinic · Rooftop escape": "checkpoint.rooftop",
  "Tonle Sap · Last standing stilt": "checkpoint.stilt",
};

const PLACES = new Map<string, StringKey>([
  ...Object.entries(LEGACY_PLACES),
  ...Object.entries(en)
    .filter(([key]) => key.startsWith("checkpoint."))
    .map(([key, english]): [string, StringKey] => [english, key as StringKey]),
]);

/** The English place a save records: what the save names, or its checkpoint's place. */
export function checkpointLocation(save: SaveData): string {
  const name = save.flags["checkpoint.location"];
  return typeof name === "string" && name
    ? name
    : en[NAMES[save.checkpoint] ?? "checkpoint.fallback"];
}

/** A place as the screens show it, in the current language. */
export function placeName(english: string): string {
  const key = PLACES.get(english);
  return key ? t(key) : english;
}
/** Where a save stands, as the screens show it. */
export function checkpointName(save: SaveData): string {
  return placeName(checkpointLocation(save));
}

/** An immutable retry snapshot, separate from puzzle-progress autosaves. */
export class Checkpoints {
  private snapshot: SaveData | null = null;
  private pending: Promise<void> = Promise.resolve();
  constructor(private readonly store: () => SaveStore) {}
  get last(): SaveData | null {
    return this.snapshot ? structuredClone(this.snapshot) : null;
  }
  async load(fallback: SaveData): Promise<void> {
    const result = await this.store().load("checkpoint");
    const candidate = result.save;
    this.snapshot = structuredClone(
      candidate &&
        candidate.episode === fallback.episode &&
        candidate.flags["game.run"] === fallback.flags["game.run"] &&
        candidate.savedAt <= fallback.savedAt
        ? candidate
        : fallback,
    );
  }
  async mark(data: SaveData, location: string): Promise<SaveData> {
    const saved = structuredClone(data);
    saved.flags["checkpoint.location"] = location;
    saved.savedAt = new Date().toISOString();
    const write = this.pending.then(async () => {
      await this.store().saveCheckpoint(saved);
      this.snapshot = structuredClone(saved);
    });
    this.pending = write.catch(() => undefined);
    await write;
    return saved;
  }
  async prepareRetry(): Promise<SaveData> {
    await this.pending;
    if (!this.snapshot) throw new Error("No checkpoint is available to retry");
    const saved = structuredClone(this.snapshot);
    await this.store().save("autosave", saved);
    return saved;
  }
}
