import { language, t } from "@/data/strings";
import { saveWithRetry } from "@/systems/saves/saveWithRetry";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import type { SaveData } from "@/systems/saves/SaveData";
import { encodeSaveCode } from "@/systems/saves/saveCode";
import { ResolutionProgress } from "./ResolutionProgress";
import { ResolutionView } from "@/ui/html/ResolutionView";
import type { VillageVoice } from "../audio/VillageVoice";
import { VILLAGE_DIALOGUE, villageSpeakerName } from "../data/villageDialogue";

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
        id:
          stage === "dawn"
            ? "R01"
            : stage === "choice"
              ? "R02"
              : stage === "slip"
                ? "R03"
                : stage === "map"
                  ? "R04"
                  : "R05",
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
        await new Promise((done) => setTimeout(done, 2000));
      } else if (stage === "choice") {
        if (!g.flags.has("ep1.journal.shared")) {
          if (this.voice) {
            void this.voice.say("E1-R01-WAIT");
          } else {
            const line = VILLAGE_DIALOGUE["E1-R01-WAIT"];
            void g.subtitles.say(
              villageSpeakerName(line.speaker, language),
              language === "km" ? line.km : line.text,
              line.seconds,
            );
          }
          const choice = await this.view.show(
            t("resolution.alone.title"),
            [t("resolution.alone.waiting"), t("resolution.alone.question")],
            [t("resolution.alone.leavePage"), t("resolution.alone.keep")],
          );
          this.voice?.stop(true);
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
      } else if (stage === "slip") {
        const slipY = this.groundAt(2.7, -1.4) + 0.16;
        g.player.teleport(new Vector3(2.7, slipY, -1.4), Math.PI);
        g.player.pitch = 0.25;
        g.player.stabilizeCamera?.();
        if (this.voice) {
          void this.voice.say("E1-R03-1");
        } else {
          const line = VILLAGE_DIALOGUE["E1-R03-1"];
          void g.subtitles.say(
            villageSpeakerName(line.speaker, language),
            language === "km" ? line.km : line.text,
            line.seconds,
          );
        }
        await this.view.slip();
        this.voice?.stop(true);
      } else if (stage === "map") {
        g.sketchbook?.restore(["SB-08"]);
        if (this.voice) {
          void this.voice.say("E1-R04-MAP");
        } else {
          const line = VILLAGE_DIALOGUE["E1-R04-MAP"];
          void g.subtitles.say(
            villageSpeakerName(line.speaker, language),
            language === "km" ? line.km : line.text,
            line.seconds,
          );
        }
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
