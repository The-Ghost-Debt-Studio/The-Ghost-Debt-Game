import { t } from "@/data/strings";
import type { Game } from "@/core/Game";
import type { SaveData } from "@/systems/saves/SaveData";
import { saveWithRetry } from "@/systems/saves/saveWithRetry";
import { ResolutionView } from "@/ui/html/ResolutionView";
import type { LanternEquipment } from "@/systems/lamp/LanternEquipment";
import { PagodaProgress, type PagodaStage } from "./PagodaProgress";
import { sceneForStage, type Ep2Scene } from "./data/scenes";

/** The night's clock for each stage, as the save and the notebook show it. */
const CLOCK: Record<PagodaStage, string> = {
  road: "23:20",
  arrival: "23:45",
  garden: "00:30",
  library: "02:15",
  memory: "02:45",
  escape: "03:45",
  dawn: "04:00",
  complete: "04:00",
};

/**
 * What every Episode 2 scene shares: the durable progress, the paper reader, saving with
 * retry, subtitles, and the hand-over from one scene to the next (a save, then a reload into
 * `?continue`, which loads the scene the saved stage belongs to).
 */
export class Ep2Story {
  readonly progress: PagodaProgress;
  readonly view = new ResolutionView(t("resolution.ep2"));
  equipment: LanternEquipment | null = null;
  busy = false;
  private readonly startTime = performance.now();

  constructor(
    private readonly game: Game,
    readonly scene: Ep2Scene,
  ) {
    this.progress = new PagodaProgress(game.flags, game.inventory);
  }

  /** A paper reader owns movement and pointer capture until its final action. */
  async dialog(action: () => Promise<unknown>, after?: () => void): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const g = this.game;
    g.enterCutscene();
    try {
      await action();
    } finally {
      this.view.hide();
      g.subtitles.hide();
      g.gated.holdStill = false;
      g.cutscene = false;
      this.busy = false;
      after?.();
    }
  }

  async saveProgress(location?: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const g = this.game;
    g.cutscene = true;
    g.gated.holdStill = true;
    try {
      await this.persist(location);
    } finally {
      this.view.hide();
      g.cutscene = false;
      g.gated.holdStill = false;
      this.busy = false;
    }
  }

  message(speaker: string, text: string): void {
    void this.game.subtitles.say(speaker, text, Math.max(4, text.length / 17));
  }

  capture(): SaveData {
    const g = this.game,
      stage = this.progress.stage;
    const clock = CLOCK[stage];
    g.flags.set("ep2.clock", clock);
    return {
      saveVersion: 1,
      episode: 2,
      checkpoint: g.flags.get("ep2.checkpoint", "CP0"),
      clock,
      flags: g.flags.toJSON(),
      inventory: g.inventory.toJSON(),
      lamp: this.equipment?.lamp.toJSON() ?? g.resumedSave?.lamp ?? { oil: 1, state: "open" },
      playTimeSec: (g.resumedSave?.playTimeSec ?? 0) + (performance.now() - this.startTime) / 1000,
      savedAt: new Date().toISOString(),
    };
  }

  async persist(location?: string): Promise<void> {
    const g = this.game;
    if (location) g.flags.set("checkpoint.location", location);
    await saveWithRetry(
      async () => {
        const save = this.capture();
        if (location) await g.checkpoints.mark(save, location);
        else await g.saves.save("autosave", save);
        if (this.progress.stage === "complete") await g.saves.save("episode2", this.capture());
      },
      async () => {
        await this.view.show(
          "The page could not be saved",
          [
            "Your progress is still here. Free browser storage, then retry. Your Episode 1 archive is kept separately.",
          ],
          ["Retry save"],
        );
        this.view.hide();
      },
    );
  }

  /** True when the saved stage now belongs to a different scene than this one. */
  get leaving(): boolean {
    return sceneForStage(this.progress.stage) !== this.scene;
  }

  /**
   * Hands over to the scene the current stage belongs to: a checkpoint named for where it
   * begins, a fade to black, and the page reloads into it.
   */
  async travel(checkpoint: string): Promise<void> {
    const g = this.game;
    g.cutscene = true;
    g.gated.holdStill = true;
    await this.persist(checkpoint);
    await g.fade.to(1, 1.4);
    location.replace(`${location.pathname}?continue`);
  }
}
