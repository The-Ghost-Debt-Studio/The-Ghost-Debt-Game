import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import { language } from "@/data/strings";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import {
  DREAD_BREAK,
  SHOUT_LINE,
  SHOUT_SCALE,
  SHOUT_SPOT,
  SHOUT_TIMES,
  shoutMoment,
} from "../data/neakTa";
import type { NeakTa } from "../entities/NeakTa";

/** His own lights at the height of the lightning. */
const EMBER = 5;
const RIM = 20;
/** He is a shape against the lightning, and it is a weak one: never a face to be sure of. */
const SHADE = 0.2;
const STORM = 0.62;
/** Just enough of him to draw: the GPU gets him ready in the first dark second, not in the flash. */
const UNSEEN = 0.004;
/** And never quite solid, so that he is drawn the same way from first to last. */
const SOLID = 0.999;

/**
 * The Neak Ta beside his shrine, once: the night hushes, her flame sinks, slow lightning finds him
 * standing there as one dreadful sound breaks, and the dark takes him again. His words are only a
 * subtitle; as her flame returns she wonders aloud what he meant (data/neakTa.ts).
 */
export class NeakTaShout {
  private since = -1;
  private sounded = false;
  private spoke = false;
  private narrated = false;
  private readonly at = new Vector3();
  private readonly eye = new Vector3();

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
    private readonly figure: NeakTa,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly audio: VillageAudio | null = null,
    private readonly voice: VillageVoice | null = null,
  ) {}

  get active(): boolean {
    return this.since >= 0;
  }

  begin(): void {
    this.since = 0;
    this.sounded = this.spoke = this.narrated = false;
    this.at.set(SHOUT_SPOT.x, this.groundAt(SHOUT_SPOT.x, SHOUT_SPOT.z), SHOUT_SPOT.z);
    this.eye.copyFrom(this.game.camera.globalPosition);
    this.figure.place(this.at, this.eye, SHOUT_SCALE);
    this.figure.fade(UNSEEN);
    this.figure.shade(SHADE);
    this.figure.setEnabled(true);
    this.audio?.triggerVacuum(SHOUT_TIMES.relight, 0.04);
  }

  update(dt: number): void {
    if (this.since < 0) return;
    this.since += dt;
    const t = this.since;
    const { storm, there, wick } = shoutMoment(t);
    this.lights.wick = wick;
    this.lights.storm.hold = storm * STORM;
    if (t < SHOUT_TIMES.gone) {
      this.eye.copyFrom(this.game.camera.globalPosition);
      // Until he can be seen he keeps facing her; after that only his eyes are on her.
      if (t < SHOUT_TIMES.forming) this.figure.place(this.at, this.eye, SHOUT_SCALE);
      this.figure.watch(this.eye, true);
      this.figure.update(dt);
      this.figure.fade(Math.min(SOLID, Math.max(UNSEEN, there)));
      this.figure.light(EMBER * storm, RIM * storm, this.eye, true);
    } else this.figure.setEnabled(false);
    if (!this.sounded && t >= SHOUT_TIMES.hit - DREAD_BREAK) {
      this.sounded = true;
      this.audio?.play("neakTaDread", this.at);
    }
    if (!this.spoke && t >= SHOUT_TIMES.voice) {
      this.spoke = true;
      if (this.voice) {
        // Non-spatial booming supernatural voice across the whole night sky (just like neakTaDread),
        // never attenuated away by distance from the shrine.
        void this.voice.say("E1-V08-NEAKTA-SHOUT", {
          volume: 1.45,
          interrupt: true,
        });
      } else {
        void this.game.subtitles.say("???", SHOUT_LINE[language === "km" ? "km" : "en"], 2.6);
      }
    }
    if (!this.narrated && t >= SHOUT_TIMES.narrate) {
      this.narrated = true;
      void this.voice?.say("E1-V08-NEAKTA");
    }
    if (t >= SHOUT_TIMES.end) this.cancel();
  }

  cancel(): void {
    if (!this.active) return;
    this.since = -1;
    this.lights.wick = 1;
    this.lights.storm.hold = null;
    this.figure.setEnabled(false);
    this.figure.fade(1);
    this.figure.shade(1);
  }
}
