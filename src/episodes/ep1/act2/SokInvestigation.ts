import { LETTERS } from "@/episodes/ep1/data/letters";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Game } from "@/core/Game";
import { language, t } from "@/data/strings";
import { storyClock } from "@/ui/html/StoryUi";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { DocumentReader } from "@/ui/html/DocumentReader";
import { GramophoneGovernor } from "./GramophoneGovernor";
import { GramophonePuzzleScreen } from "./GramophonePuzzleScreen";
import type { SokRoomModels } from "./SokRoomModels";
import {
  GRAMOPHONE_PASSWORD,
  SOK_RECORDING,
  SOK_WALL_CLUES,
  checkGramophonePassword,
} from "../data/investigation";
import { SOK_RECORDING_LINES, villageSpeakerName } from "../data/villageDialogue";
import { GramophoneAudio } from "../audio/GramophoneAudio";
import type { VillageAudio } from "../audio/VillageAudio";
import type { VillageVoice } from "../audio/VillageVoice";

/** The painted wood wall boards behind Uncle Sok's gramophone, as the house model names them. */
const STUDY_BOARDS = "M_ep1_colonial_room_boards.001";
const SOLVED_DIGITS = [...GRAMOPHONE_PASSWORD].map(Number) as [number, number, number, number];

/** A2-03–05: journal discovery → supernatural record → sustained speed correction → key clue. */
export class SokInvestigation {
  readonly governor: GramophoneGovernor;
  readonly reader = new DocumentReader(LETTERS.journalWall.pages, LETTERS.journalWall.label);
  readonly audio = new GramophoneAudio();
  private readonly entries: string[] = [];
  private savingIn = -1;
  private awakening = -1;
  private paragraph = -1;
  private paragraphElapsed = 0;
  private paragraphAt = 0;
  private messagePlaying = false;
  private puzzleScreen: GramophonePuzzleScreen | null = null;
  private cipherDigits: [number, number, number, number] = [0, 0, 0, 0];

  constructor(
    private readonly game: Game,
    readonly models: SokRoomModels,
    private readonly saveProgress: () => Promise<unknown>,
    private readonly voice: VillageVoice | null = null,
    private readonly villageAudio: VillageAudio | null = null,
  ) {
    this.governor = new GramophoneGovernor(game.flags);
    if (this.governor.solved) this.cipherDigits = [...SOLVED_DIGITS];
    models.setCipherState(this.cipherDigits, this.governor.solved);
    game.interaction.remove("interact_gramophone");
    game.interaction.add("interact_gramophone", models.gramophoneMeshes);
    if (!game.flags.get("ep1.journal.plankOpen", false))
      game.interaction.add("interact_sok_wall_plank", models.plank);
    game.interaction.add("interact_sok_journal", models.papers);
    for (const clue of models.wallClues) {
      game.interaction.add(`interact_sok_wall_clue_${clue.spec.index}`, [clue.mesh]);
    }
    // The papers are behind the plank: until it is off, the aim must find the plank.
    const previousAllow = game.interaction.allow;
    game.interaction.allow = (id) =>
      previousAllow(id) &&
      (id !== "interact_sok_journal" || game.flags.get("ep1.journal.plankOpen", false));
    models.update(
      0,
      this.governor.rpm,
      false,
      game.flags.get("ep1.journal.plankOpen", false),
      true,
    );
    game.bus.on("interact:use", ({ id }) => this.use(id));
    game.bus.on("interact:focus", ({ id }) => {
      if (!this.available || game.cutscene) return;
      if (id === "interact_sok_wall_plank") game.hints.show("hint.sokPlank", 4);
      if (id === "interact_sok_journal") game.hints.show("hint.sokJournal", 4);
      if (id === "interact_gramophone")
        game.hints.show(this.started ? "hint.gramophoneInspect" : "note.gramophoneQuiet", 4);
      if (id.startsWith("interact_sok_wall_clue_")) {
        const idx = Number(id.slice("interact_sok_wall_clue_".length));
        const spec = SOK_WALL_CLUES.find((c) => c.index === idx);
        if (spec) game.hints.show("hint.sokWallClue", 4, { roman: spec.roman });
      }
    });
    window.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.code) || !this.tuning) return;
      event.preventDefault();
      this.adjustSpeed(event.code === "ArrowRight" ? 1 : -1);
    });
    game.scene.onDisposeObservable.addOnce(() => this.closePuzzle());
  }

  get available(): boolean {
    return this.game.flags.get("ep1.sok.unlocked", false);
  }
  get started(): boolean {
    return this.game.flags.get("ep1.gramophone.started", false);
  }
  get playingMessage(): boolean {
    return this.messagePlaying;
  }
  get puzzleOpen(): boolean {
    return this.puzzleScreen !== null;
  }
  get tuning(): boolean {
    return (
      this.available &&
      this.started &&
      !this.governor.solved &&
      this.game.inspecting &&
      !this.game.cutscene &&
      !this.game.sketchbook?.isBusy &&
      !this.game.sketchbook?.isOpen &&
      Vector3.Distance(
        this.game.camera.globalPosition,
        this.models.gramophone.position.add(new Vector3(0, 1.05, 0.1)),
      ) < 2.1
    );
  }

  async makeSounds(): Promise<void> {
    await this.audio.load(
      this.game.audio,
      this.models.gramophone.position.add(new Vector3(0, 1.1, 0.1)),
    );
    if (
      this.started &&
      !this.game.flags.get("ep1.gramophone.heard", false) &&
      !this.governor.solved
    )
      this.audio.start();
    if (this.game.flags.get("ep1.journal.found", false) && !this.started) this.awakening = 2.5;
  }

  update(dt: number): void {
    const game = this.game;
    if (game.threatActive) return;
    const heard = game.flags.get("ep1.gramophone.heard", false);
    this.models.update(
      dt,
      this.governor.rpm,
      this.started && (!heard || this.messagePlaying),
      game.flags.get("ep1.journal.plankOpen", false),
    );
    if (this.savingIn >= 0) {
      this.savingIn -= dt;
      if (this.savingIn <= 0) {
        this.savingIn = -1;
        void this.saveProgress();
      }
    }
    if (this.awakening >= 0) {
      this.awakening -= dt;
      if (this.awakening <= 0) {
        this.awakening = -1;
        game.flags.set("ep1.gramophone.started", true);
        game.flags.set("ep1.clock", "01:10");
        this.audio.start();
        void this.voice?.say("E1-A2-04-GRAMO");
        game.hints.show("note.gramophoneAwake", 6);
        void this.saveProgress();
      }
    }
    if (this.entries.length && !game.cutscene && !game.sketchbook?.isBusy) {
      const entry = this.entries.shift()!;
      if (!game.sketchbook?.written.has(entry)) game.sketchbook?.record(entry);
    }
    this.puzzleScreen?.update(dt);
    const effectiveClarity = this.puzzleScreen ? this.puzzleScreen.clarity : this.governor.clarity;
    this.audio.tune(this.governor.rpm, effectiveClarity);
    // Keep keyboard/automated-test governor hold working when puzzle UI isn't open
    if (!this.puzzleScreen && this.governor.update(dt, this.tuning)) {
      this.finishGramophoneSolved();
    }
    if (!this.puzzleScreen && this.messagePlaying && !storyClock.paused) {
      this.paragraphElapsed += dt;
      const elapsed =
        game.audio?.context.state === "running"
          ? game.audio.context.currentTime - this.paragraphAt
          : this.paragraphElapsed;
      if (elapsed >= (this.audio.durations[this.paragraph] ?? 3) + 0.25) this.nextParagraph();
    }
  }

  private use(id: string): void {
    const game = this.game;
    if (!this.available || game.cutscene || game.threatActive || game.hiding) return;
    if (id === "interact_sok_wall_plank") {
      if (game.flags.get("ep1.journal.plankOpen", false)) return;
      game.flags.set("ep1.journal.plankOpen", true);
      game.interaction.remove("interact_sok_wall_plank");
      game.hints.show("note.journalRevealed", 5);
      void this.saveProgress();
    } else if (id === "interact_sok_journal") {
      if (!game.flags.get("ep1.journal.plankOpen", false)) return;
      game.stopInspecting();
      game.satchel.close();
      if (game.sketchbook?.isOpen) game.sketchbook.toggle();
      game.cutscene = true;
      game.gated.holdStill = true;
      game.gated.holdLook = true;
      game.hints.hide();
      document.exitPointerLock();
      this.reader.show(0, () => {
        game.cutscene = false;
        game.gated.holdStill = false;
        game.gated.holdLook = false;
        if (!game.flags.get("ep1.journal.found", false)) {
          game.flags.set("ep1.journal.found", true);
          game.flags.set("ep1.clock", "01:05");
          game.inventory.add("sok_journal");
          this.remember("SB-04");
        }
        if (!this.started) this.awakening = 2.5;
        void this.saveProgress();
      });
    } else if (id.startsWith("interact_sok_wall_clue_")) {
      const idx = Number(id.slice("interact_sok_wall_clue_".length));
      const spec = SOK_WALL_CLUES.find((c) => c.index === idx);
      if (!spec) return;
      const first = !game.flags.get(spec.flag, false);
      game.flags.set(spec.flag, true);
      game.hints.show(`note.sokWallClue${spec.index}` as const, 5.5);
      if (first) void this.saveProgress();
    } else if (id === "interact_gramophone") {
      if (!game.flags.get("ep1.journal.found", false))
        return game.hints.show("note.gramophoneQuiet", 5);
      if (!this.started) return;
      if (this.governor.solved) {
        game.inspectObject(this.models.gramophone.position.add(new Vector3(0, 1.05, 0.1)), 0.6);
        if (!this.messagePlaying) this.playMessage();
      } else {
        this.audio.start();
        this.openPuzzle();
      }
    }
  }

  private adjustSpeed(delta: number): void {
    this.governor.adjust(delta);
    this.savingIn = 0.45;
    if (!this.puzzleScreen) {
      this.game.hints.show(
        this.governor.clarity > 0.85 ? "hint.gramophoneClear" : "hint.gramophoneSpeed",
        5,
      );
    }
  }

  private finishGramophoneSolved(): void {
    this.cipherDigits = [...SOLVED_DIGITS];
    this.models.setCipherState(this.cipherDigits, true);
    this.closePuzzle();
    this.game.hints.hide();
    this.game.flags.set("ep1.clock", "01:15");
    void this.saveProgress();
    this.playMessage();
  }

  private openPuzzle(): void {
    if (this.puzzleScreen) return;
    const g = this.game;
    g.stopInspecting();
    g.cutscene = true;
    g.gated.holdStill = true;
    g.gated.holdLook = true;
    g.satchel.close();
    g.sketchbook?.close();
    g.input.clear();
    g.hints.hide();

    const clues = SOK_WALL_CLUES.map((c) => ({
      roman: c.roman,
      found: g.flags.get(c.flag, false),
      text: t(`puzzle.gramophone.wallClue${c.index}` as const),
    }));
    const wall = g.scene.getMaterialByName(STUDY_BOARDS) as PBRMaterial | null;
    let solved = false;

    // Create the modal BEFORE releasing pointer lock so `Game.nothingOpen()` sees `.gp-screen` immediately.
    this.puzzleScreen = new GramophonePuzzleScreen(g.scene.getEngine(), {
      digits: this.cipherDigits,
      clues,
      wall,
      show: (scene) => g.showCloseUp(scene),
      onClick: () => {
        if (this.villageAudio) {
          this.villageAudio.play("lockClick", g.camera.globalPosition, 0.9);
        } else {
          this.playMechanicalClick("tick");
        }
      },
      onTry: (digits) => {
        const res = checkGramophonePassword(digits.join(""));
        if (!res.solved) {
          if (this.villageAudio) {
            this.villageAudio.play("lockJam", g.camera.globalPosition, 0.95);
          } else {
            this.playMechanicalClick("error");
          }
          return {
            ok: false,
            message:
              res.matchedCount > 0
                ? t("puzzle.gramophone.wrongCode", { n: res.matchedCount })
                : t("puzzle.gramophone.refuses"),
          };
        }
        solved = true;
        if (this.villageAudio) {
          this.villageAudio.play("lockOpen", g.camera.globalPosition, 1.0);
        } else {
          this.playMechanicalClick("lock");
        }
        return { ok: true, message: "" };
      },
      onClose: (digits) => {
        this.puzzleScreen = null;
        this.cipherDigits = digits;
        this.models.setCipherState(digits, solved || this.governor.solved);
        g.cutscene = false;
        g.gated.holdStill = false;
        g.gated.holdLook = false;
        if (solved && this.governor.solveNow()) {
          g.inspectObject(this.models.gramophone.position.add(new Vector3(0, 1.05, 0.1)), 0.6);
          this.finishGramophoneSolved();
        }
      },
    });
    document.exitPointerLock?.();
  }

  closePuzzle(): void {
    this.puzzleScreen?.close();
  }

  /** Re-syncs gramophone audio, cipher UI, wall board, and governor to the restored checkpoint. */
  resetForRetry(): void {
    this.closePuzzle();
    this.reader.close();
    this.audio.stop();
    this.messagePlaying = false;
    this.paragraph = -1;
    this.paragraphElapsed = 0;
    this.awakening = -1;
    this.savingIn = -1;
    this.entries.length = 0;
    this.governor.resetFromFlags();
    this.cipherDigits = this.governor.solved ? [...SOLVED_DIGITS] : [0, 0, 0, 0];
    this.models.setCipherState(this.cipherDigits, this.governor.solved);

    const g = this.game;
    const plankOpen = g.flags.get("ep1.journal.plankOpen", false);
    g.interaction.remove("interact_sok_wall_plank");
    if (!plankOpen) g.interaction.add("interact_sok_wall_plank", this.models.plank);
    this.models.update(0, this.governor.rpm, false, plankOpen, true);

    if (this.started && !g.flags.get("ep1.gramophone.heard", false) && !this.governor.solved) {
      this.audio.start();
    } else if (g.flags.get("ep1.journal.found", false) && !this.started) {
      this.awakening = 2.5;
    }
  }

  /** Crisp antique brass ratchet/detent sound directly via WebAudio for tactile feedback. */
  private playMechanicalClick(kind: "crank" | "tick" | "needle" | "lock" | "error"): void {
    const ctx = this.game.audio?.context;
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    if (kind === "crank") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (kind === "needle") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.055);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (kind === "error") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(118, now + 0.14);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (kind === "tick") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(620 + (this.governor.rpm - 60) * 14, now);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.04);
    } else {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.14);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  }

  private remember(id: string): void {
    this.entries.push(id);
    const written = new Set([
      ...(this.game.sketchbook?.written ?? []),
      ...this.game.flags.get("sketchbook.written", "").split(",").filter(Boolean),
      id,
    ]);
    this.game.flags.set("sketchbook.written", [...written].join(","));
  }

  private playMessage(): void {
    if (this.messagePlaying) return;
    this.voice?.stop(false);
    this.messagePlaying = true;
    this.audio.start();
    this.audio.beginMessage();
    this.paragraph = -1;
    this.nextParagraph();
  }

  private nextParagraph(): void {
    this.paragraph++;
    if (this.paragraph >= SOK_RECORDING.length) {
      this.messagePlaying = false;
      this.audio.endMessage();
      const game = this.game;
      if (!game.flags.get("ep1.gramophone.heard", false)) {
        game.flags.set("ep1.gramophone.heard", true);
        this.remember("SB-05");
        this.remember("SB-A2-05");
        this.remember("SB-A2-VUTHY");
        game.stopInspecting();
        // She says aloud what his last words mean, so the stakes of the night are plain.
        void this.voice?.say("E1-A2-05-VUTHY", { delaySeconds: 1 });
        game.hints.show("note.deskKeyClue", 9);
        void this.saveProgress();
      }
      return;
    }
    this.paragraphElapsed = 0;
    this.paragraphAt = this.game.audio?.context.currentTime ?? 0;
    this.audio.playParagraph(this.paragraph);
    const line = SOK_RECORDING_LINES[this.paragraph];
    const duration = this.audio.durations[this.paragraph] ?? line?.clip ?? 3;
    const speaker = villageSpeakerName("Sok", language);
    const text = language === "km" && line ? line.km : SOK_RECORDING[this.paragraph];
    const scale = line && line.clip > 0 ? duration / line.clip : 1;
    const chunks =
      line && line.chunks.length > 1
        ? line.chunks.map((c) => ({
            text: language === "km" ? c.km : c.en,
            at: c.at * scale,
          }))
        : undefined;
    const audio = this.game.audio;
    const startedAt = this.paragraphAt;
    const elapsed =
      audio && audio.context.state === "running"
        ? () => (audio.context.state === "running" ? audio.context.currentTime - startedAt : null)
        : undefined;
    void this.game.subtitles.say(
      speaker,
      text,
      duration,
      chunks || elapsed ? { chunks, elapsed } : undefined,
    );
  }
}
