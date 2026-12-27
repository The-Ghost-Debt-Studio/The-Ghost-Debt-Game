import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AudioSystem, MuffledBus } from "@/audio/AudioSystem";
import { seededRandom } from "@/audio/synth";

/**
 * - `on` / `off`: Sora's to switch before the phone call.
 * - `dying`: the line has gone dead and the song drags down after it.
 * - `dead`: nothing she does brings it back.
 * - `returning`: it plays again by itself, once.
 */
export type RadioState = "on" | "off" | "dying" | "dead" | "returning";

/** How the room between Sora and the radio treats it this frame. */
export interface RadioHearing {
  /** 0 in the same room, 1 behind a shut door. */
  wall: number;
  /** 1 normally, lower while somebody speaks. */
  duck: number;
}

export const RADIO_TIMING = {
  /** Seconds the song takes to run down after the call. */
  die: 2.4,
  /** The silence left after it, before Sora speaks. */
  hush: 0.4,
  /** Seconds it plays when it comes back. */
  returns: 6.5,
} as const;

const SONG_VOLUME = 0.92;
/** Static under the song, and alone when there is no song to play. */
const HISS_UNDER = 0.07;
const HISS_ALONE = 0.15;
/** Where in the clip the song comes back (s): the middle of it, not its opening bars. */
const RETURN_OFFSET = 38;

/** A short dry switch click. */
export function radioClick(rate: number, rand: () => number): Float32Array {
  const out = new Float32Array(Math.round(rate * 0.05));
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const second = t > 0.018 ? Math.exp(-(t - 0.018) * 420) * 0.6 : 0;
    out[i] = (rand() * 2 - 1) * (Math.exp(-t * 520) + second) * 0.5;
  }
  return out;
}

/**
 * The radio on Sora's plan chest: a song on the air before the call, which runs down and
 * dies when the line does. The song goes on playing unheard while the radio is switched
 * off, as a station would. With no song to load it is a radio between stations.
 */
export class StudioRadio {
  state: RadioState;
  private song: StaticSound | null = null;
  private hiss: StaticSound | null = null;
  private click: StaticSound | null = null;
  private bus: MuffledBus | null = null;
  private started = false;
  private time = 0;
  private level: number;

  constructor(initial: "on" | "off" | "dead") {
    this.state = initial;
    this.level = initial === "on" ? 1 : 0;
  }

  async load(
    audio: AudioSystem,
    at: Vector3,
    song: AudioBuffer | null,
    hiss: AudioBuffer | null,
  ): Promise<void> {
    this.bus = await audio.muffledBus("studio_radio", "sfx");
    const options = { minDistance: 1.6, loop: true, volume: 0, outBus: this.bus.bus };
    if (song) this.song = await audio.spatialSound("studio_radio_song", song, "sfx", at, options);
    if (hiss) this.hiss = await audio.spatialSound("studio_radio_hiss", hiss, "sfx", at, options);
    const rate = audio.context.sampleRate;
    this.click = await audio.spatialSound(
      "studio_radio_click",
      audio.buffer(radioClick(rate, seededRandom(1967)), rate),
      "sfx",
      at,
      { minDistance: 1.2, volume: 0.5 },
    );
  }

  /** How brightly the dial is lit, 0 to 1. */
  get glow(): number {
    return this.level;
  }

  /** The room has begun: the station comes on the air. */
  start(): void {
    if (this.started) return;
    this.started = true;
    if (this.state === "on" || this.state === "off") this.playLoops(0);
  }

  /** Sora's hand on the switch. False once the radio is past answering. */
  toggle(): boolean {
    this.click?.play();
    if (this.state !== "on" && this.state !== "off") return false;
    this.state = this.state === "on" ? "off" : "on";
    return true;
  }

  /**
   * The line has gone dead: the song runs down after it. Returns the seconds to leave for
   * it, none if the radio was off (it is dead from now on all the same).
   */
  die(): number {
    if (this.state !== "on") {
      this.kill();
      return 0;
    }
    this.state = "dying";
    this.time = 0;
    return RADIO_TIMING.die + RADIO_TIMING.hush;
  }

  /** Dead, and playing again. */
  comeBack(): void {
    if (this.state !== "dead") return;
    this.state = "returning";
    this.time = 0;
    this.playLoops(RETURN_OFFSET);
  }

  stop(): void {
    this.song?.stop();
    this.hiss?.stop();
  }

  update(dt: number, hearing: RadioHearing): void {
    this.time += dt;
    let rate = 1;
    let song = 1;
    let hiss = 1;
    if (this.state === "dying") {
      const k = Math.min(1, this.time / RADIO_TIMING.die);
      rate = 1 - 0.62 * k * k;
      song = 1 - k ** 3;
      hiss = 1 + 2.5 * k;
      this.level = 1 - 0.75 * k;
      if (k >= 1) {
        this.kill();
        this.click?.play();
      }
    } else if (this.state === "returning") {
      const k = Math.min(1, this.time / RADIO_TIMING.returns);
      // Never quite up to speed, and never quite steady.
      rate = 0.74 + 0.16 * k + 0.012 * Math.sin(this.time * 5.1);
      song = 1.5;
      hiss = 2;
      this.level = Math.min(1, this.time / 0.9);
      if (k >= 1) {
        this.kill();
        this.click?.play();
      }
    } else {
      const target = this.state === "on" ? 1 : 0;
      this.level += (target - this.level) * Math.min(1, dt * 14);
    }
    if (this.state === "dead") return;

    // The last run-down and the return are meant to be heard, whoever is speaking and
    // whichever door is shut.
    const hers = this.state === "on" || this.state === "off";
    this.bus?.setWall(hers ? hearing.wall : Math.min(0.5, hearing.wall));
    const heard = hers ? hearing.duck : 1;
    if (this.song) {
      this.song.playbackRate = rate;
      this.song.volume = SONG_VOLUME * song * this.level * heard;
    }
    if (this.hiss)
      this.hiss.volume = (this.song ? HISS_UNDER : HISS_ALONE) * hiss * this.level * heard;
  }

  private playLoops(startOffset: number): void {
    this.song?.play({ startOffset: startOffset % Math.max(1, this.song.buffer.duration) });
    this.hiss?.play();
  }

  private kill(): void {
    this.state = "dead";
    this.level = 0;
    this.stop();
  }
}
