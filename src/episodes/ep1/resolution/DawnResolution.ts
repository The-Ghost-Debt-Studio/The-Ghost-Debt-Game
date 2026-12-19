import { language, t } from "@/data/strings";
import { saveWithRetry } from "@/systems/saves/saveWithRetry";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import type { SaveData } from "@/systems/saves/SaveData";
import { encodeSaveCode } from "@/systems/saves/saveCode";
import { ResolutionProgress, type ResolutionStage } from "./ResolutionProgress";
import { ResolutionView } from "@/ui/html/ResolutionView";
import type { VillageVoice } from "../audio/VillageVoice";
import { HOUSE_FLOOR } from "../data/houseWalls";
import { CHANTHOU_FLAGS } from "../data/chanthouPuzzle";
import { VILLAGE_DIALOGUE, villageSpeakerName, type VillageLineId } from "../data/villageDialogue";

/** The hall telephone, as the ending uses it (see ActOneBeats). */
export interface DawnPhone {
  ring(): void;
  lift(): void;
  goDead(): void;
  hangUp(): void;
}

const SEQUENCES: Partial<Record<ResolutionStage, string>> = {
  dawn: "R01",
  choice: "R02",
  slip: "R03",
  call: "R03-CALL",
  map: "R04",
};
/** In the upstairs hall, at arm's length from the telephone on its east wall. */
const AT_THE_PHONE = { feet: new Vector3(1.75, HOUSE_FLOOR, -17.2), yaw: Math.PI / 2, pitch: 0.22 };
interface Spot {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
}
/** Before the coffin under the house, where she kept the vigil. */
const BY_THE_COFFIN: Spot = { x: -1.14, z: -11.9, yaw: Math.PI, pitch: 0.2 };
/** In the front yard, looking towards the brick well. */
const BY_THE_WELL: Spot = { x: -7.0, z: 29.5, yaw: -0.62, pitch: 0.12 };

const wait = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000));

/** R01–R05. Save each decision before presenting the next reveal. */
export class DawnResolution {
  readonly progress: ResolutionProgress;
  readonly view = new ResolutionView();
  private running = false;
  constructor(
    private readonly game: Game,
    private readonly capture: () => SaveData,
    private readonly dawn: () => void,
    private readonly voice: VillageVoice | null = null,
    private readonly groundAt: (x: number, z: number) => number = () => 0,
    private readonly phone: DawnPhone | null = null,
  ) {
    this.progress = new ResolutionProgress(game.flags);
  }
  get active(): boolean {
    return this.running;
  }
  async begin(): Promise<void> {
    if (this.running || !this.progress.begin()) return;
    this.running = true;
    const g = this.game,
      p = this.progress;
    g.cutscene = true;
    g.threatActive = false;
    g.gated.holdStill = true;
    g.gated.holdLook = true;
    g.stopInspecting();
    g.satchel.close();
    g.sketchbook?.close();
    g.hints.hide();
    document.exitPointerLock();
    await g.fade.to(1, 1.5);
    this.dawn();
    // Place Sora safely above terrain in the sunlit front yard, facing Uncle Sok's stilt house & sunrise sky.
    const dawnY = this.groundAt(0, 6.5) + 0.16;
    g.player.teleport(new Vector3(0, dawnY, 6.5), Math.PI);
    g.player.pitch = -0.05;
    g.player.stabilizeCamera?.();
    await g.fade.to(0, 2);
    while (true) {
      const stage = p.stage;
      g.bus.emit("sequence:start", {
        id: SEQUENCES[stage] ?? "R05",
      });
      if (stage === "dawn") {
        await this.view.show(
          language === "km" ? "៥:៣០ ព្រឹក" : "5:30 AM",
          [
            language === "km"
              ? "ភ្លៀងរាំងហើយ។ សំឡេងសត្វចាបយំរងំពេញវាលស្រែសើម។ ពូសុខដេកស្ងៀមក្រោមក្រណាត់ស។"
              : "The rain has stopped. Birds are singing across the wet fields. Uncle Sok lies still under the white cloth.",
          ],
          [language === "km" ? "រង់ចាំបងវុទ្ធី" : "Wait for Vuthy"],
        );
        // The wait itself: the light goes and comes back on the same empty path, held a moment.
        this.view.hide();
        await g.fade.to(1, 1.2);
        await g.fade.to(0, 1.8);
        await wait(1);
        await this.say("E1-R01-WAIT");
        await wait(0.6);
      } else if (stage === "slip") {
        this.sitByCoffin();
        let reading = true;
        // Time to find the fourth line before she says it, and nothing if she has folded it away.
        await this.view.slip(() => {
          void wait(1.6).then(() => (reading ? this.say("E1-R03-1") : undefined));
        });
        reading = false;
        this.voice?.stop(true);
      } else if (stage === "call") {
        await this.call();
      } else if (stage === "choice") {
        g.sketchbook?.restore(["SB-R-NAME"]);
        if (!g.flags.has("ep1.journal.shared")) {
          this.sitByCoffin();
          const choice = await this.view.show(
            t("resolution.alone.title"),
            [t("resolution.alone.waiting"), t("resolution.alone.question")],
            [t("resolution.alone.leavePage"), t("resolution.alone.keep")],
          );
          p.choose(choice === 0);
          await this.persist();
          g.bus.emit("choice:made", {
            id: "ep1.journal.shared",
            option: choice === 0 ? "share" : "keep",
          });
        }
        await this.view.show(
          t("resolution.alone.title"),
          [
            t(
              g.flags.get("ep1.journal.shared", false)
                ? "resolution.alone.left"
                : "resolution.alone.kept",
            ),
          ],
          [t("resolution.alone.sit")],
        );
        // Out in the yard, the well before her, she understands what was done to her.
        this.view.hide();
        await g.fade.to(1, 0.7);
        this.standAt(BY_THE_WELL);
        await g.fade.to(0, 1);
        await this.say("E1-R03-PLACE");
        if (g.flags.get(CHANTHOU_FLAGS.appeased, false)) await this.say("E1-R03-LIKE-HER", 0.7);
        await wait(1.4);
      } else if (stage === "map") {
        g.sketchbook?.restore(["SB-R-PLACE", "SB-08"]);
        void this.say("E1-R04-MAP");
        await this.view.map();
        this.voice?.stop(true);
      } else if (stage === "title") {
        this.view.hide();
        await g.fade.to(1, 2);
        await this.view.show(t("resolution.nightsLeft"), [], [t("resolution.openSketchbook")]);
      } else if (stage === "summary") {
        await this.view.summary(p);
      } else {
        await this.credits();
        return;
      }
      p.advance();
      await this.persist();
    }
  }
  /** The telephone rings upstairs. It is Vuthy, and he knows what she has only just read. */
  private async call(): Promise<void> {
    const g = this.game;
    this.view.hide();
    this.phone?.ring();
    await wait(3.4);
    await g.fade.to(1, 1);
    const { feet, yaw, pitch } = AT_THE_PHONE;
    g.player.teleport(feet.clone(), yaw);
    g.player.pitch = pitch;
    g.player.stabilizeCamera?.();
    await wait(0.6);
    this.phone?.lift();
    try {
      await g.fade.to(0, 1);
      await this.say("E1-R03-CALL", 0.5);
      await wait(0.3);
      this.phone?.goDead();
      await wait(1.6);
      await this.say("E1-R03-KNEW");
      await wait(0.8);
      await g.fade.to(1, 1);
    } finally {
      this.phone?.hangUp();
    }
    this.sitByCoffin();
    await g.fade.to(0, 1);
  }
  private sitByCoffin(): void {
    this.standAt(BY_THE_COFFIN);
  }
  private standAt({ x, z, yaw, pitch }: Spot): void {
    const player = this.game.player;
    player.teleport(new Vector3(x, this.groundAt(x, z) + 0.16, z), yaw);
    player.pitch = pitch;
    player.stabilizeCamera?.();
  }
  /** Sora's line, voiced when there is sound, and always with its subtitle. */
  private async say(id: VillageLineId, delaySeconds = 0): Promise<void> {
    if (delaySeconds) await wait(delaySeconds);
    if (this.voice) return this.voice.say(id);
    const line = VILLAGE_DIALOGUE[id];
    await this.game.subtitles.say(
      villageSpeakerName(line.speaker, language),
      language === "km" ? line.km : line.text,
      line.seconds,
    );
  }
  private async persist(): Promise<void> {
    await saveWithRetry(
      async () => {
        const save = this.capture();
        await this.game.saves.save("autosave", save);
        if (this.game.flags.get("ep1.complete", false))
          await this.game.saves.save("episode1", save);
      },
      async () => {
        await this.view.show(t("save.pageFailed"), [t("ui.storageFull")], [t("ui.retrySave")]);
      },
    );
  }
  private async credits(): Promise<void> {
    const g = this.game;
    await g.fade.to(1, 0);
    while (true) {
      const action = await this.view.credits(
        [
          t("credits.episode1"),
          t("credits.created"),
          t("credits.tools"),
          t("credits.fonts"),
          t("credits.assets"),
          t("credits.photos"),
          t("credits.rights"),
          t("credits.carryOver"),
        ],
        [t("credits.summary"), t("credits.export"), t("credits.nextEpisode")],
      );
      if (action === 2) {
        const url = new URL(location.href);
        url.search = "?episode=2";
        location.assign(url.toString());
        return;
      }
      if (action === 0) await this.view.summary(this.progress);
      else {
        const code = await encodeSaveCode(this.capture());
        const blob = new Blob([code], { type: "text/plain" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "the-ghost-debt-episode-1.save.txt";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }
  }
}
