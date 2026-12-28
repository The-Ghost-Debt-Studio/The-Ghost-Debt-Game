import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import { seededRandom } from "@/audio/synth";
import { DocumentReader } from "@/ui/html/DocumentReader";
import { clothFall, wickCatch } from "../audio/forestSounds";
import { pickUp } from "../audio/prologueSounds";
import { matchStrike } from "../audio/vigilSounds";
import type { VillageAudio } from "../audio/VillageAudio";
import { addStaticBox } from "@/core/physics";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { LETTERS } from "../data/letters";
import {
  CandleSquare,
  resolveCandleOrder,
  SHRINE_PAGE_TAKEN,
  SHRINE_SQUARE_SOLVED,
} from "../data/shrineRite";
import type { OldShrineModel } from "./OldShrineModel";
import { touchable } from "./ShrineRiteModel";
import type { Say } from "./TrailGate";

/** From striking the match to the first wick (s). */
const STRIKE = 0.28;
/** The cloth lets go this long after the ninth candle, and is this long falling (s). */
const LETS_GO = 1.1;
const FALLS = 0.44;
/** Where the cloth turns as it falls: its lower edge, in the altar's own axes. */
const FOOT = new Vector3(0, 0.03, 0.214);

/** What the shrine itself does while its candles are being lit. */
export interface ShrineVoice {
  /** The doors have been opened: something is listening. */
  listening(): boolean;
  /** The token has burned: nothing out here takes a flame any more. */
  dead(): boolean;
  /** It breathes out. */
  breathe(): void;
  /** Opens the tied shrine doors immediately if they are still shut. */
  awaken(): void;
  /** True while Sora's hurricane lamp is burning. */
  lampLit(): boolean;
}

/** The altar with nine candles before the shrine, and what Sok left in it (data/shrineRite). */
export class ShrineRite {
  readonly square = new CandleSquare();
  readonly reader = new DocumentReader(LETTERS.journalShrine.pages, LETTERS.journalShrine.label);
  /** How high each flame stands, 0–1. */
  private readonly high = new Float32Array(9);
  private match: StaticSound | null = null;
  private wick: StaticSound | null = null;
  private cloth: StaticSound | null = null;
  private paper: StaticSound | null = null;
  /** Sora has a burning match in their hand. */
  private flame = false;
  /** The candle a match is being struck for. */
  private wanted: { candle: number; time: number } | null = null;
  /** Brief flare on a wrong candle so the player sees which one they touched. */
  private sputter: { candle: number; time: number } | null = null;
  /** Seconds since the last one was lit; below 0 it has not been. */
  private solved = -1;
  /** Seconds since they were breathed out; below 0 they were not. */
  private blown = -1;
  private restored = false;

  constructor(
    private readonly game: Game,
    private readonly model: OldShrineModel,
    private readonly voice: ShrineVoice,
    private readonly save: () => Promise<unknown>,
    private readonly remember: (id: string) => void,
    private readonly say: Say,
  ) {
    const { altar, tin, page } = model.rite;
    const box = CreateBox("old_shrine_solid_altar", { width: 0.56, height: 0.52, depth: 0.3 });
    // Under the board and behind the niche, or it would stand between them and the hand.
    box.position.copyFrom(
      Vector3.TransformCoordinates(new Vector3(0, 0.26, -0.08), altar.computeWorldMatrix(true)),
    );
    box.rotation.y = altar.rotation.y;
    box.isVisible = false;
    box.isPickable = false;
    box.computeWorldMatrix(true);
    if (game.scene.getPhysicsEngine()) addStaticBox(box, "teak");
    this.syncOrder();
    this.offer();
    for (const mesh of [...tin, ...page]) mesh.setEnabled(false);
    game.bus.on("interact:use", ({ id }) => this.use(id));
    game.bus.on("interact:focus", ({ id }) => this.focus(id));
    game.scene.onDisposeObservable.addOnce(() => this.reader.dispose());
  }

  /** How brightly the altar burns, 0–1. */
  get glow(): number {
    let sum = 0;
    for (const high of this.high) sum += high;
    return sum / this.high.length;
  }

  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const at = this.model.rite.altar.position.add(new Vector3(0, 0.8, 0));
    const make = (name: string, data: Float32Array, volume: number) =>
      audio.spatialSound(`shrine_altar_${name}`, audio.buffer(data, rate), "sfx", at, {
        minDistance: 1,
        maxDistance: 12,
        volume,
      });
    [this.match, this.wick, this.cloth, this.paper] = await Promise.all([
      make("match", matchStrike(rate, seededRandom(86134)), 0.6),
      make("wick", wickCatch(rate, seededRandom(86137)), 0.4),
      make("cloth", clothFall(rate, seededRandom(86138)), 0.6),
      make("paper", pickUp(rate, seededRandom(86139)), 0.5),
    ]);
  }

  /** Resolves the playthrough's randomized 9-candle order and syncs the 3D altar board numerals. */
  private syncOrder(): void {
    const order = resolveCandleOrder(this.game.flags);
    this.square.setOrder(order);
    this.model.rite.setBoardNumbers?.(order);
  }

  /**
   * The candles can be reached for until all nine burn. One that is lit stays among them: with it
   * gone, the hand would be on its neighbour, and E pressed twice would put them all out.
   */
  private offer(): void {
    const { interaction } = this.game;
    this.model.rite.candles.forEach((meshes, i) => {
      const id = `interact_shrine_candle_${i}`;
      const cell = this.model.rite.candleCells?.[i];
      if (this.square.solved) {
        interaction.remove(id);
        if (cell) {
          cell.glowMat.alpha = 0;
          cell.glowPad.setEnabled(false);
        }
      } else if (cell) {
        const candleMeshes = touchable(meshes);
        interaction.add(
          id,
          [cell.hitBox, cell.boxFrame, ...candleMeshes],
          [cell.boxFrame, ...candleMeshes],
          1.0,
        );
      } else {
        interaction.add(id, touchable(meshes));
      }
    });
  }

  /** Everything goes dark for good (the token has burned). */
  putOut(): void {
    this.high.fill(0);
    this.flame = false;
    this.wanted = null;
    this.sputter = null;
    this.model.altarBurn(0, () => 0, this.game.camera.globalPosition);
  }

  update(dt: number, time: number, sounds: VillageAudio): void {
    if (!this.restored) this.restore();
    if (this.wanted) {
      this.wanted.time += dt;
      if (this.wanted.time >= STRIKE) {
        const { candle } = this.wanted;
        this.wanted = null;
        this.flame = true;
        this.touch(candle);
      }
    }
    if (this.sputter) {
      this.sputter.time += dt;
      if (this.sputter.time >= 0.26) this.sputter = null;
    }
    if (this.voice.dead()) return;
    if (this.blown >= 0) this.blown += dt;
    let moving = false;
    for (let i = 0; i < this.high.length; i++) {
      const lit = this.square.lit(i);
      const sputtering = this.sputter?.candle === i && this.sputter.time < 0.12;
      const target = lit ? 1 : sputtering ? 0.65 : 0;
      const step = dt * (target ? 3.5 : 9);
      const next =
        this.high[i] < target
          ? Math.min(target, this.high[i] + step)
          : Math.max(target, this.high[i] - step);
      if (next > 0 || this.high[i] > 0) moving = true;
      this.high[i] = next;
    }
    if (moving) {
      this.model.altarBurn(time, (i) => this.high[i], this.game.camera.globalPosition);
    }
    // Smoothly illuminate the hovered cell's square box shadow so the player always knows exactly
    // which of the 9 candle boxes is targeted.
    const focused = this.handsFree && !this.square.solved ? this.game.interaction.focus : null;
    const cells = this.model.rite.candleCells ?? [];
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const active = focused === `interact_shrine_candle_${i}`;
      const goal = active ? 0.24 : 0;
      const cur = cell.glowMat.alpha;
      const next = cur + (goal - cur) * Math.min(1, dt * 14);
      if (next > 0.004) {
        cell.glowMat.alpha = next;
        if (!cell.glowPad.isEnabled()) cell.glowPad.setEnabled(true);
      } else if (cur > 0 || cell.glowPad.isEnabled()) {
        cell.glowMat.alpha = 0;
        cell.glowPad.setEnabled(false);
      }
    }
    if (this.solved >= 0 && this.solved < 4) this.unveil(dt, sounds);
  }

  // ------------------------------------------------------------- hands

  private get handsFree(): boolean {
    const g = this.game;
    return (
      !g.cutscene &&
      !g.threatActive &&
      !g.hiding &&
      !g.inspecting &&
      !g.satchel.isOpen &&
      !g.sketchbook?.isOpen &&
      !g.sketchbook?.isBusy
    );
  }

  private focus(id: string): void {
    if (!this.handsFree) return;
    const { hints } = this.game;
    if (id === "interact_shrine_page") hints.show("hint.shrineTin", 4);
    const candle = /^interact_shrine_candle_(\d)$/.exec(id);
    if (!candle || this.square.solved) return;
    const i = Number(candle[1]);
    const num = this.square.numberAt(i);
    const next = this.square.count + 1;
    const lit = this.square.count;
    // Never spoil an unlit candle's hidden number on hover: players read the randomized 3×3 square
    // from the gate cloth / notebook (Q) and the carved altar board to deduce which box comes next.
    if (this.square.lit(i)) hints.show("hint.shrineCandleDone", 2.5, { num, next, lit });
    else hints.show("hint.shrineCandle", 3, { next, lit });
  }

  private use(id: string): void {
    if (!this.handsFree || this.wanted) return;
    if (id === "interact_shrine_page") return this.take();
    const candle = /^interact_shrine_candle_(\d)$/.exec(id);
    if (!candle || this.square.solved) return;
    const { hints, inventory, flags, hands } = this.game;
    if (this.voice.dead()) return hints.show("note.shrineCandlesDead", 5);
    const i = Number(candle[1]);
    if (this.square.lit(i)) {
      return hints.show("hint.shrineCandleDone", 2.5, {
        num: this.square.numberAt(i),
        next: this.square.count + 1,
        lit: this.square.count,
      });
    }
    if (this.flame || this.voice.lampLit()) return this.touch(i);
    if (inventory.remove("matches")) {
      flags.set("ep1.matches.used", flags.get("ep1.matches.used", 0) + 1);
      hands?.animate("strike");
      this.match?.play();
      this.wanted = { candle: i, time: 0 };
      return;
    }
    this.flame = true;
    this.touch(i);
  }

  private touch(candle: number): void {
    const answer = this.square.touch(candle);
    if (answer === "wrong") {
      this.sputter = { candle, time: 0 };
      this.high[candle] = Math.max(this.high[candle], 0.45);
      this.voice.breathe();
      this.game.hints.show("note.shrineCandlesOut", 4, {
        next: this.square.count + 1,
      });
      void this.save();
    } else if (answer) {
      this.high[candle] = Math.max(this.high[candle], 0.35);
      this.wick?.play();
      this.sputter = null;
      this.blown = -1;
      if (answer === "lit") {
        this.game.hints.show("hint.shrineCandleDone", 2.5, {
          num: this.square.numberAt(candle),
          next: this.square.count + 1,
          lit: this.square.count,
        });
        return;
      }
      this.flame = false;
      this.solved = 0;
      this.offer();
      this.game.flags.set(SHRINE_SQUARE_SOLVED, true);
      if (!this.voice.listening()) this.voice.awaken();
      void this.save();
    }
  }

  // ------------------------------------------------------------- what is in it

  private unveil(dt: number, sounds: VillageAudio): void {
    const before = this.solved;
    this.solved += dt;
    const { cloth, fallen } = this.model.rite;
    if (before < 0.05) sounds.triggerVacuum(2.6, 0.03);
    if (before < LETS_GO && this.solved >= LETS_GO) this.cloth?.play();
    const t = Math.max(0, Math.min(1, (this.solved - LETS_GO) / FALLS));
    if (t <= 0) return;
    if (t < 1) {
      // Its upper edge comes away and goes over forwards.
      const turn = Quaternion.RotationAxis(Vector3.Right(), 1.42 * t * t);
      cloth.rotationQuaternion = turn;
      cloth.position.copyFrom(FOOT.subtract(FOOT.applyRotationQuaternion(turn)));
      return;
    }
    if (!fallen.isEnabled()) {
      this.bare();
      this.game.hints.show("note.shrineCandlesSolved", 6);
    }
  }

  private bare(): void {
    const { cloth, fallen, tin, page } = this.model.rite;
    cloth.setEnabled(false);
    fallen.setEnabled(true);
    for (const mesh of tin) mesh.setEnabled(true);
    if (this.game.flags.get(SHRINE_PAGE_TAKEN, false)) return;
    for (const mesh of page) mesh.setEnabled(true);
    this.game.interaction.add("interact_shrine_page", touchable([...page, ...tin]), page);
  }

  private take(): void {
    const g = this.game;
    if (g.flags.get(SHRINE_PAGE_TAKEN, false)) return;
    g.flags.set(SHRINE_PAGE_TAKEN, true);
    g.interaction.remove("interact_shrine_page");
    for (const mesh of this.model.rite.page) mesh.setEnabled(false);
    g.inventory.add("sok_shrine_page");
    this.paper?.play();
    // One of the matches that are blessed for the burner; no use once the seal has gone.
    const match = !g.flags.get("ep1.seal1.broken", false);
    if (match) g.inventory.add("blessed_matches");
    void this.save();
    g.stopInspecting();
    g.cutscene = true;
    g.gated.holdStill = true;
    g.gated.holdLook = true;
    g.hints.hide();
    document.exitPointerLock();
    this.reader.show(0, () => {
      g.cutscene = false;
      g.gated.holdStill = false;
      g.gated.holdLook = false;
      this.remember("SB-SHRINE-PAGE");
      this.say("E1-F05-PAGE");
      if (match) g.hints.show("note.shrineWardActive", 9);
    });
  }

  /** Re-syncs the nine-candle altar, cloth, tin, and page after checkpoint retry. */
  resetForRetry(): void {
    this.reader.close(true);
    for (const s of [this.match, this.wick, this.cloth, this.paper]) s?.stop();
    this.flame = false;
    this.wanted = null;
    this.sputter = null;
    this.blown = -1;
    this.restored = true;
    this.high.fill(0);
    const { cloth, fallen, tin, page } = this.model.rite;
    this.game.interaction.remove("interact_shrine_page");
    this.syncOrder();
    if (this.game.flags.get(SHRINE_SQUARE_SOLVED, false)) {
      this.square.finish();
      this.offer();
      this.solved = 10;
      this.bare();
    } else {
      this.square.reset();
      this.solved = -1;
      cloth.rotationQuaternion = Quaternion.Identity();
      cloth.position.set(0, 0, 0);
      cloth.setEnabled(true);
      fallen.setEnabled(false);
      for (const mesh of [...tin, ...page]) mesh.setEnabled(false);
      this.offer();
      this.model.altarBurn(0, () => 0, this.game.camera.globalPosition);
    }
  }

  private restore(): void {
    this.restored = true;
    this.syncOrder();
    if (!this.game.flags.get(SHRINE_SQUARE_SOLVED, false)) return;
    this.square.finish();
    this.offer();
    this.solved = 10;
    this.bare();
  }
}
