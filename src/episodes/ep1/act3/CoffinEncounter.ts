import { language } from "@/data/strings";
import type { Game } from "@/core/Game";
import type { CorpseModels } from "./CorpseModels";
import { CoffinProgress } from "./CoffinProgress";
import { boardCreak, seededRandom } from "@/audio/synth";
import { drawerOpen } from "../audio/prologueSounds";
import { coffinKnock } from "../audio/actThreeSounds";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { COFFIN, inHall } from "../data/funeral";
import { ep1AudioUrls } from "../audio/VillageAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import { VILLAGE_DIALOGUE, villageSpeakerName } from "../data/villageDialogue";

export class CoffinEncounter {
  readonly progress: CoffinProgress;
  private sounds = new Map<string, StaticSound>();
  private readonly knocks: StaticSound[] = [];
  private nextKnock = 2;
  constructor(
    private game: Game,
    private body: CorpseModels,
    private save: () => Promise<unknown>,
    private voice: VillageVoice | null = null,
  ) {
    this.progress = new CoffinProgress(game.flags);
    game.interaction.add("interact_coffin_close", body.closeGrip);
    this.apply();
  }
  get showingBody(): boolean {
    return ["open", "closing"].includes(this.progress.phase);
  }
  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    // Real wood: a board giving inside, the lid's fall, its drag shut; and knocks from
    // inside, one at a time, slow and uneven, as from someone too tired to knock properly.
    // The lid bursting open is a fist pounding on wood from the inside.
    const [creak, thud, drag, pound, ...knocks] = await Promise.all([
      audio.load(ep1AudioUrls("sfx_ep1_house_wood_haunt_6")),
      audio.load(ep1AudioUrls("sfx_ep1_studio_door_close_2")),
      audio.load(ep1AudioUrls("sfx_ep1_studio_door_creak_1")),
      audio.load(ep1AudioUrls("sfx_ep1_door_pound_1")),
      ...[1, 2, 3].map((k) => audio.load(ep1AudioUrls(`sfx_ep1_studio_knock_${k}`))),
    ]);
    for (const [name, data, fallback] of [
      ["rattle", creak, boardCreak(rate, seededRandom(1690))],
      ["bang", thud, coffinKnock(rate, seededRandom(1691))],
      ["burst", pound, coffinKnock(rate, seededRandom(1693))],
      ["scrape", drag, drawerOpen(rate, seededRandom(1692))],
    ] as const)
      this.sounds.set(
        name,
        await audio.spatialSound(
          `coffin_${name}`,
          data ?? audio.buffer(fallback, rate),
          "sfx",
          inHall(0, 1, -5.9),
          { minDistance: 2, volume: 0.65 },
        ),
      );
    for (const [k, buffer] of knocks.entries())
      if (buffer)
        this.knocks.push(
          await audio.spatialSound(`coffin_knock_${k}`, buffer, "sfx", inHall(0, 0.45, -5.9), {
            minDistance: 1.5,
            maxDistance: 14,
            volume: 0.32,
          }),
        );
  }

  /** One knock from inside, now and then, while she is near and it has not opened. */
  private knockFromInside(dt: number, available: boolean, near: number): void {
    if (!available || this.progress.phase !== "waiting" || near > 7 || !this.knocks.length) {
      this.nextKnock = Math.max(this.nextKnock, 2);
      return;
    }
    this.nextKnock -= dt;
    if (this.nextKnock > 0) return;
    const knock = this.knocks[Math.floor(Math.random() * this.knocks.length)];
    // Softer and slower than a living knock: lower, quieter, the gaps never even.
    knock.playbackRate = 0.78 + Math.random() * 0.1;
    knock.volume = 0.22 + Math.random() * 0.12;
    knock.play();
    this.nextKnock = 3.5 + Math.random() * 5.5;
  }

  update(dt: number, available: boolean): void {
    const g = this.game,
      p = this.progress;
    const paused =
      g.cutscene ||
      g.hiding ||
      g.satchel.isOpen ||
      !!g.sketchbook?.isOpen ||
      !!g.sketchbook?.isBusy ||
      g.threatActive;
    // Beside the coffin on the bare ground under the house (no dais to climb now).
    const near =
      Math.hypot(g.player.feet.x - COFFIN.x, g.player.feet.z - COFFIN.z) < 1.85 &&
      Math.abs(g.player.feet.y - COFFIN.y) < 0.6;
    this.knockFromInside(
      dt,
      available && !paused,
      Math.hypot(g.player.feet.x - COFFIN.x, g.player.feet.z - COFFIN.z),
    );
    const focused = g.interaction.focus === "interact_coffin_close";
    const before = p.phase;
    const revealedBefore = g.flags.get("ep1.coffin.revealed", false);
    const checkObserved =
      !paused &&
      ((available && near && p.phase === "waiting") || p.phase === "open" || p.phase === "closing");
    const event = p.update(
      dt,
      available,
      near,
      checkObserved ? this.body.observed(g.camera) : false,
      // Once grasped, the moving lid can occlude the handle without releasing Sora's grip.
      (focused || p.phase === "closing") && g.input.isHeld("KeyE"),
      paused,
    );
    if (!revealedBefore && g.flags.get("ep1.coffin.revealed", false)) void this.save();
    if (event === "rattle") {
      this.sounds.get("rattle")?.play();
      void this.save();
    }
    if (event === "bang") {
      this.sounds.get("burst")?.play();
      if (this.voice) void this.voice.say("E1-A3-06-2");
      else {
        const line = VILLAGE_DIALOGUE["E1-A3-06-2"];
        void this.game.subtitles.say(
          villageSpeakerName(line.speaker, language),
          language === "km" ? line.km : line.text,
          line.seconds,
        );
      }
    }
    if (p.phase === "closing" && before !== "closing") this.sounds.get("scrape")?.play();
    this.apply();
    if (
      p.phase === "closing" &&
      p.openness < 0.18 &&
      !g.flags.get("ep1.coffin.headTurned", false) &&
      this.body.headCovered(g.camera)
    ) {
      g.flags.set("ep1.coffin.headTurned", true);
      g.flags.set("ep1.corpse.pose", 1);
      this.body.pose(1);
    }
    if (event === "closed") {
      this.sounds.get("bang")?.play();
      g.hints.show("note.coffinClosed", 5);
      void this.save();
    } else if (!paused && this.showingBody)
      g.hints.show(p.seenSeconds < 2 ? "hint.coffinLook" : "hint.coffinClose", 1);
  }
  /** Stops transient knocks/lid sounds and re-syncs coffin lid & corpse pose on checkpoint retry. */
  resetForRetry(): void {
    for (const s of this.sounds.values()) s.stop();
    for (const k of this.knocks) k.stop();
    this.nextKnock = 2;
    this.progress.restore();
    this.apply();
    if (this.showingBody) {
      this.body.pose(this.game.flags.get("ep1.corpse.pose", 0));
    }
  }

  private apply(): void {
    const p = this.progress;
    const t = p.openness;
    this.body.setLid(t * t * (3 - 2 * t));
    this.body.closeGrip.setEnabled(this.showingBody && p.seenSeconds >= 2);
    // A closed lid must never have a raised arm or flower passing through it.
    if (!this.showingBody)
      this.body.pose(this.game.flags.get("ep1.coffin.headTurned", false) ? 1 : 0);
  }
}
