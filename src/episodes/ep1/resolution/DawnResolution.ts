import { language, t } from "@/data/strings";
import { saveWithRetry } from "@/systems/saves/saveWithRetry";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import type { SaveData } from "@/systems/saves/SaveData";
import { encodeSaveCode } from "@/systems/saves/saveCode";
import { ResolutionProgress } from "./ResolutionProgress";
import { ResolutionView } from "@/ui/html/ResolutionView";
import { RelicCraft } from "@/shared/RelicCraft";
import type { VillageVoice } from "../audio/VillageVoice";
import { VILLAGE_DIALOGUE, villageSpeakerName, type VillageLineId } from "../data/villageDialogue";

/** R01–R05. Save each decision before presenting the next reveal. */
export class DawnResolution {
  readonly progress: ResolutionProgress;
  readonly view = new ResolutionView();
  private running = false;
  private readonly vuthy;
  private walk = 0;
  constructor(
    private readonly game: Game,
    private readonly capture: () => SaveData,
    private readonly dawn: () => void,
    private readonly voice: VillageVoice | null = null,
  ) {
    this.progress = new ResolutionProgress(game.flags);
    const craft = new RelicCraft(game.scene);
    this.vuthy = craft.root("vuthy_dawn", [0.8, 0, 5]);
    const shirt = craft.mat("vuthy_dawn_shirt", "#b7aa8a"),
      skin = craft.mat("vuthy_dawn_skin", "#80553c"),
      trousers = craft.mat("vuthy_dawn_trousers", "#373c37");
    craft.sphere(this.vuthy, "vuthy_head", [0.21, 0.27, 0.22], [0, 1.58, 0], skin);
    craft.box(this.vuthy, "vuthy_shirt", [0.42, 0.6, 0.24], [0, 1.13, 0], shirt);
    for (const x of [-0.12, 0.12])
      craft.box(this.vuthy, "vuthy_leg", [0.15, 0.8, 0.18], [x, 0.43, 0], trousers);
    for (const mesh of this.vuthy.getChildMeshes()) mesh.isPickable = false;
    this.vuthy.setEnabled(false);
  }
  get active(): boolean {
    return this.running;
  }
  update(dt: number): void {
    if (this.running && this.vuthy.isEnabled()) {
      this.walk = Math.min(1, this.walk + dt / 8);
      this.vuthy.position.z = 5 - this.walk * 4.5;
    }
  }
  async begin(): Promise<void> {
    if (this.running || !this.progress.begin()) return;
    this.running = true;
    const g = this.game,
      p = this.progress;
    g.cutscene = true;
    g.threatActive = false;
    g.gated.holdStill = true;
    g.stopInspecting();
    g.satchel.close();
    g.sketchbook?.close();
    g.hints.hide();
    document.exitPointerLock();
    await g.fade.to(1, 1.5);
    this.dawn();
    g.player.teleport(new Vector3(0, 0, -1.6), 0);
    g.player.pitch = 0;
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
              : "The rain has stopped. Birdsong carries across the wet fields. Sok lies still beneath the white cloth.",
          ],
          [language === "km" ? "រង់ចាំបងវុទ្ធី" : "Wait for Vuthy"],
        );
      } else if (stage === "choice") {
        const lineText = (id: VillageLineId) =>
          language === "km" ? VILLAGE_DIALOGUE[id].km : VILLAGE_DIALOGUE[id].text;
        const soraName = villageSpeakerName("Sora", language);
        const vuthyName = villageSpeakerName("Vuthy", language);
        this.vuthy.setEnabled(true);
        if (!g.flags.has("ep1.journal.shared")) {
          void this.voice?.saySequence(["E1-R02-1", "E1-R02-2"], 0.35);
          const choice = await this.view.show(
            vuthyName,
            [lineText("E1-R02-1"), lineText("E1-R02-2")],
            language === "km"
              ? ["បង្ហាញសៀវភៅកំណត់ហេតុឱ្យបងមើល", "លាក់សៀវភៅកំណត់ហេតុទុក"]
              : ["Show him the journal", "Keep the journal"],
          );
          this.voice?.stop(true);
          p.choose(choice === 0);
          await this.persist();
          g.bus.emit("choice:made", {
            id: "ep1.journal.shared",
            option: choice === 0 ? "share" : "keep",
          });
        }
        const shared = g.flags.get("ep1.journal.shared", false);
        void this.voice?.saySequence(
          shared ? ["E1-R02-A1", "E1-R02-A2", "E1-R02-A3"] : ["E1-R02-B1", "E1-R02-B2"],
          0.38,
        );
        await this.view.show(
          vuthyName,
          shared
            ? [
                `${soraName}: ${lineText("E1-R02-A1")}`,
                lineText("E1-R02-A2"),
                lineText("E1-R02-A3"),
                language === "km" ? "គាត់ហុចសៀវភៅកំណត់ហេតុមកឱ្យវិញ។" : "He hands the journal back.",
              ]
            : [`${soraName}: ${lineText("E1-R02-B1")}`, lineText("E1-R02-B2")],
          [language === "km" ? "ឱ្យបងទៅមើលយាយវិញ" : "Let him return to Grandmother"],
        );
        this.voice?.stop(true);
        this.vuthy.setEnabled(false);
      } else if (stage === "slip") {
        this.vuthy.setEnabled(false);
        g.player.teleport(new Vector3(2.7, 0, -1.4), Math.PI);
        g.player.pitch = 0.25;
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
        await this.view.map();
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
