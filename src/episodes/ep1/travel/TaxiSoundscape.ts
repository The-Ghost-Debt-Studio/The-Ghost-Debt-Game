import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AudioSystem } from "@/audio/AudioSystem";
import { biquad, seededRandom } from "@/audio/synth";
import { cricketsLoop, frogsLoop } from "@/audio/sounds/nightSounds";
import { thunder } from "../audio/prologueSounds";
import { taxiMeter } from "../audio/taxiSounds";
import type { DreadScore } from "@/audio/DreadScore";
import {
  anxiousHeartbeat,
  brakeSlither,
  branchSnap,
  driverGasp,
  electricalArcZap,
  ghostRush,
  ghostScreechSting,
  mudSprint,
  radioStatic,
  subTensionDrone,
  thunderCrack,
} from "../audio/taxiDreadSounds";
import {
  TAXI_GARDEN_FLASHES,
  TAXI_PASSES,
  taxiElectrics,
  taxiPass,
  taxiPassBeat,
  taxiVacuumDuck,
} from "./taxiApparitions";

const TAXI_RADIO_PLACEHOLDER = "art-source/audio/local/mus_ep1_taxi_radio.m4a";
const TAXI_RADIO_SONG_VOLUME = 0.76;
const TAXI_RADIO_CUT_AT = 36.8;

const ramp = (t: number, from: number, to: number) =>
  Math.max(0, Math.min(1, (t - from) / (to - from)));

function ep1AudioUrls(name: string): string[] {
  const base = `${import.meta.env.BASE_URL}assets/ep1/audio/${name}`;
  return [`${base}.ogg`, `${base}.m4a`];
}

const RADIO_BEATS: readonly number[] = [...TAXI_PASSES.map(taxiPassBeat)];
const FOREST_VOLUMES: readonly number[] = [0.24, 0.18];

/**
 * The night outside and the radio inside, 0–1, from the ride clock. The forest's
 * frogs and insects fall silent as the car comes up on the still form at the
 * verge and stay silent through the crossing and stupas;
 * the radio drifts into static and surges on the crossing haunt beat.
 */
export function taxiNightLevels(t: number): { forest: number; radio: number } {
  const hush = ramp(t, 22, 27) * (1 - ramp(t, 50, 56));
  let radio =
    0.08 + 0.34 * Math.exp(-(((t - 30.2) / 3.2) ** 2)) + 0.5 * Math.exp(-(((t - 37.8) / 1.6) ** 2));
  for (let i = 0; i < RADIO_BEATS.length; i++) {
    const beat = RADIO_BEATS[i];
    radio += 0.75 * Math.exp(-(((t - beat) / 0.7) ** 2));
  }
  return { forest: 1 - hush, radio: Math.min(1, radio) };
}

/**
 * The driver's late-night Phnom Penh AM broadcast across the 72 s drive:
 * - 0–21 s: clear, warm reception leaving town across the flooded paddies.
 * - 21–35.2 s: reception weakens and flutters as the dark forest closes in, dipping on
 *   the roadside sighting while static swells underneath.
 * - 35.2–36.8 s: as cabin electrics falter before the crossing, the music drags down in
 *   pitch and dies permanently, leaving the crossing, stupas, and village
 *   approach to static and dread alone.
 */
export function taxiRadioMusicLevel(t: number): { gain: number; rate: number } {
  if (t <= 0 || t >= TAXI_RADIO_CUT_AT) return { gain: 0, rate: 1 };
  const fadeIn = Math.min(1, t / 1.0);
  if (t <= 21) return { gain: fadeIn, rate: 1 };
  if (t < 35.2) {
    const d = ramp(t, 21, 35.2);
    const base = 1 - 0.72 * d;
    const flutter = 1 - d * (0.28 + 0.24 * Math.sin(t * 2.3) * Math.cos(t * 1.1));
    const vergeDip = 1 - 0.55 * Math.exp(-(((t - 30.2) / 1.8) ** 2));
    const rate = 1 - 0.025 * d * (0.5 + 0.5 * Math.sin(t * 3.7));
    return { gain: Math.max(0, Math.min(1, base * flutter * vergeDip)), rate };
  }
  const k = ramp(t, 35.2, TAXI_RADIO_CUT_AT);
  const tail = 0.24 * (1 - k * k);
  const rate = 0.98 - 0.3 * k * k;
  return { gain: Math.max(0, tail), rate };
}

/**
 * 0–1 psychological anxiety curve across the 72 s drive: drives the accelerating
 * chest-cavity heartbeat, the infrasonic tension drone, driver/Sora physical tension,
 * and post-processing vignette tightening inside every silence vacuum.
 */
export function taxiAnxietyLevel(t: number): number {
  const base =
    ramp(t, 18, 25) * 0.28 +
    ramp(t, 33, 37.5) * 0.42 -
    ramp(t, 41, 45) * 0.22 -
    ramp(t, 52, 61) * 0.48;
  const vacuumBoost = taxiVacuumDuck(t) * 0.55;
  return Math.max(0, Math.min(1, base + vacuumBoost));
}

/** The driver lifts off the throttle when something crosses ahead, then drives on harder. */
export function taxiThrottle(t: number): number {
  const s = t - taxiPassBeat(taxiPass("crossing"));
  if (s < 0 || s > 3) return 1;
  return 1 - 0.55 * Math.exp(-s * 1.3) * Math.min(1, s * 8);
}

interface Cue {
  at: number;
  play: () => void;
}

/**
 * Cinema-grade spatial HRTF horror soundscape for the 1933 Citroën Rosalie night drive:
 * pairs mastered real CC0 Freesound recordings (thunder pools, back-seat weight creak,
 * close-mic breath/whispers, vintage Edison filament sputter, splintering jungle branch,
 * mud splashes) with physically modelled acoustic synths, accelerating chest heartbeat,
 * and suffocating pre-scare silence vacuums.
 */
export class TaxiSoundscape {
  private forest: StaticSound[] = [];
  private radio: StaticSound | null = null;
  private radioMusic: StaticSound | null = null;
  private radioMusicDead = false;
  private meter: StaticSound | null = null;
  private heartbeat: StaticSound | null = null;
  private subDrone: StaticSound | null = null;
  private readonly activeOneShots: StaticSound[] = [];
  private readonly cues: Cue[] = [];
  private last = -1;
  private loaded = false;
  private begun = false;
  private stopped = false;

  constructor(
    private readonly audio: AudioSystem | null,
    private readonly score: DreadScore,
    private readonly meterAt = new Vector3(0.27, 1.17, 1.13),
    private readonly radioAt = new Vector3(0, 0.76, 0.56),
  ) {}

  async load(): Promise<void> {
    const audio = this.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate,
      buffer = (samples: Float32Array | Float32Array[]) => audio.buffer(samples, rate);
    // Yield between heavy synchronous DSP synthesis buffers so the first seconds of the drive
    // never block render frames below 60 fps if the player clicks Enter immediately.
    const yieldSlice = () => new Promise<void>((r) => setTimeout(r, 0));

    const loadRecorded = async (asset: string, fallback: () => Float32Array | Float32Array[]) => {
      const recorded = await audio.load(ep1AudioUrls(asset));
      if (recorded) return recorded;
      await yieldSlice();
      return buffer(fallback());
    };

    // Forest night beds muffled through closed 1930s sedan glass
    for (const [name, samples, seed] of [
      ["taxi_frogs", frogsLoop, 220],
      ["taxi_crickets", cricketsLoop, 221],
    ] as const) {
      await yieldSlice();
      if (this.stopped) return;
      const sound = await audio.sound(
        name,
        buffer(biquad(samples(rate, seededRandom(seed)), rate, "lowpass", 2400, 0.7)),
        "ambience",
        0,
      );
      sound.loop = true;
      this.forest.push(sound);
    }

    // Continuous psychological dread beds: accelerating heartbeat & infrasonic vacuum drone
    await yieldSlice();
    if (this.stopped) return;
    this.heartbeat = await audio.sound(
      "taxi_anxious_heartbeat",
      buffer(anxiousHeartbeat(rate, seededRandom(240))),
      "threat",
      0,
    );
    this.heartbeat.loop = true;

    await yieldSlice();
    if (this.stopped) return;
    this.subDrone = await audio.sound(
      "taxi_sub_tension_drone",
      buffer(subTensionDrone(rate, seededRandom(241))),
      "music",
      0,
    );
    this.subDrone.loop = true;

    // Dashboard valve radio static, local dev-only AM song placeholder & clockwork taximeter
    await yieldSlice();
    if (this.stopped) return;
    this.radio = await audio.spatialSound(
      "taxi_radio_static",
      buffer(radioStatic(rate, seededRandom(222))),
      "sfx",
      this.radioAt,
      { minDistance: 0.4, maxDistance: 6, loop: true },
    );
    this.radio.volume = 0;

    // The song is a local placeholder until its rights are cleared: it sits outside
    // public/, so no build carries it and the dash radio there plays static only
    // (tools/audio/make-taxi-radio.sh).
    const radioSong = import.meta.env.DEV
      ? await audio.load([`${import.meta.env.BASE_URL}${TAXI_RADIO_PLACEHOLDER}`])
      : null;
    if (this.stopped) return;
    if (radioSong) {
      this.radioMusic = await audio.spatialSound(
        "taxi_radio_music",
        radioSong,
        "sfx",
        this.radioAt,
        { minDistance: 0.55, maxDistance: 6, loop: true, volume: 0 },
      );
    }

    await yieldSlice();
    if (this.stopped) return;
    this.meter = await audio.spatialSound(
      "taxi_meter_clockwork",
      buffer(taxiMeter(rate, seededRandom(232))),
      "sfx",
      this.meterAt,
      { minDistance: 0.35, maxDistance: 5, loop: true },
    );
    this.meter.volume = 0.17;

    const track = (s: StaticSound) => {
      this.activeOneShots.push(s);
      return s;
    };
    const oneShot = async (
      name: string,
      buf: AudioBuffer,
      bus: "sfx" | "threat" | "voice",
      volume: number,
    ) => track(await audio.sound(name, buf, bus, volume));
    const spatialShot = async (
      name: string,
      buf: AudioBuffer,
      bus: "sfx" | "threat" | "voice",
      pos: Vector3,
      minDistance = 0.4,
      maxDistance = 12,
    ) =>
      track(
        await audio.spatialSound(name, buf, bus, pos, {
          minDistance,
          maxDistance,
        }),
      );

    // Load real mastered CC0 Freesound & horror SFX clips in parallel (with seamless fallbacks!)
    const [
      th1Buf,
      th2Buf,
      th3Buf,
      branchRecBuf,
      elecRecBuf,
      splash1Buf,
      splash2Buf,
      ghostGlideBuf,
      ghostDetectedBuf,
    ] = await Promise.all([
      loadRecorded("sfx_ep1_taxi_thunder_1", () => thunder(rate, seededRandom(231))),
      loadRecorded("sfx_ep1_taxi_thunder_2", () => thunder(rate, seededRandom(235))),
      loadRecorded("sfx_ep1_taxi_thunder_3", () => thunderCrack(rate, seededRandom(236))),
      loadRecorded("sfx_ep1_taxi_branch_snap", () => branchSnap(rate, seededRandom(242))),
      loadRecorded("sfx_ep1_taxi_elec_flicker", () => electricalArcZap(rate, seededRandom(243))),
      loadRecorded("sfx_ep1_taxi_mud_splash_1", () => mudSprint(rate, seededRandom(255))),
      loadRecorded("sfx_ep1_taxi_mud_splash_2", () => mudSprint(rate, seededRandom(256))),
      loadRecorded("sfx_ep1_ghost_glide", () => ghostRush(rate, seededRandom(224), -1, 1)),
      loadRecorded("sfx_ep1_ghost_detected", () => ghostScreechSting(rate, seededRandom(244))),
    ]);

    await yieldSlice();
    if (this.stopped) return;
    const rush = await oneShot("taxi_ghost_rush", ghostGlideBuf, "threat", 0.92);
    await yieldSlice();
    const brake = await oneShot(
      "taxi_brake_slither",
      buffer(brakeSlither(rate, seededRandom(228))),
      "sfx",
      0.86,
    );
    await yieldSlice();
    const gasp = await spatialShot(
      "taxi_driver_gasp",
      buffer(driverGasp(rate, seededRandom(229))),
      "voice",
      new Vector3(-0.48, 1.06, -0.02),
      0.55,
      5,
    );
    const snap = await spatialShot(
      "taxi_branch_snap",
      branchRecBuf,
      "threat",
      new Vector3(2.9, 1.0, 1.1),
      1.0,
      18,
    );
    await yieldSlice();
    const arcZap = await spatialShot(
      "taxi_electrical_arc",
      buffer(electricalArcZap(rate, seededRandom(243))),
      "sfx",
      new Vector3(0, 0.72, 0.55),
      0.35,
      4,
    );
    const elecFlicker = await spatialShot(
      "taxi_elec_flicker_real",
      elecRecBuf,
      "sfx",
      new Vector3(0.02, 1.18, 0.04),
      0.45,
      5,
    );
    await yieldSlice();
    const screechFront = await spatialShot(
      "taxi_screech_front",
      ghostDetectedBuf,
      "threat",
      new Vector3(0.15, 1.05, 1.9),
      0.9,
      16,
    );
    const splashLeft = await spatialShot(
      "taxi_mud_splash_l",
      splash1Buf,
      "sfx",
      new Vector3(-0.75, 0.25, 0.9),
      0.7,
      8,
    );
    const splashRight = await spatialShot(
      "taxi_mud_splash_r",
      splash2Buf,
      "sfx",
      new Vector3(0.78, 0.25, 0.85),
      0.7,
      8,
    );
    // Non-repeating thunder pool (3 distinct real recordings + supersonic close crack!)
    const thunderPool = [
      await oneShot("taxi_thunder_real_1", th1Buf, "threat", 0.72),
      await oneShot("taxi_thunder_real_2", th2Buf, "threat", 0.76),
      await oneShot("taxi_thunder_real_3", th3Buf, "threat", 0.78),
    ];
    let thunderIdx = 0;
    const playThunder =
      (vol: number, closeCrack = false) =>
      () => {
        const s = thunderPool[thunderIdx % thunderPool.length];
        thunderIdx++;
        s.volume = vol;
        s.playbackRate = 0.95 + (thunderIdx % 3) * 0.04;
        s.play();
        if (closeCrack) {
          crack.volume = Math.min(1, vol * 0.85);
          crack.play();
        }
      };
    const crack = await oneShot(
      "taxi_thunder_crack",
      buffer(thunderCrack(rate, seededRandom(248))),
      "threat",
      0.85,
    );

    const playAt =
      (sound: StaticSound, vol: number, rateScale = 1) =>
      () => {
        sound.volume = vol;
        sound.playbackRate = rateScale;
        sound.play();
      };

    // Early distant monsoon storm rumbles & real flooded-rut wheel-arch splashes
    this.cues.push({ at: 5.4, play: playAt(splashRight, 0.2, 0.94) });
    this.cues.push({ at: 9.75, play: playThunder(0.26, false) });
    this.cues.push({ at: 14.0, play: playThunder(0.34, false) });
    this.cues.push({ at: 16.8, play: playAt(splashLeft, 0.22, 1.02) });

    // The storm closes in over the first of the forest: a nearer stroke, a branch down in the trees.
    this.cues.push({ at: 22.7, play: playThunder(0.34, false) });
    this.cues.push({ at: 24.1, play: playAt(snap, 0.28, 0.9) });
    this.cues.push({ at: 23.65, play: playAt(splashRight, 0.28, 0.82) });

    // BEAT 0 (~30.2 s): the single motionless figure beside the road verge as the driver warns Sora
    this.cues.push({ at: 29.8, play: playAt(splashLeft, 0.2, 0.88) });
    this.cues.push({ at: 32.8, play: playAt(elecFlicker, 0.24, 1.04) });

    // BEAT 1 (37.25..38.2 s, beat 37.78 s): relay sputter -> suffocating silence -> the rush of her carried past!
    const cross = taxiPass("crossing");
    const crossBeat = taxiPassBeat(cross);
    this.cues.push({ at: crossBeat - 1.05, play: playAt(arcZap, 0.48) });
    this.cues.push({ at: crossBeat - 1.02, play: playAt(elecFlicker, 0.44) });
    this.cues.push({ at: crossBeat - 0.6, play: playAt(rush, 0.74) });
    this.cues.push({
      at: crossBeat - this.score.lead("shock"),
      play: () => this.score.sting("shock", 0.82),
    });
    this.cues.push({ at: crossBeat - 0.02, play: playAt(screechFront, 0.56) });
    this.cues.push({ at: crossBeat + 0.01, play: playThunder(0.68, true) });
    this.cues.push({ at: crossBeat + 0.07, play: playAt(brake, 0.62) });
    this.cues.push({ at: crossBeat + 0.14, play: playAt(gasp, 0.72) });
    this.cues.push({ at: crossBeat + 0.24, play: playAt(splashRight, 0.36, 0.9) });
    this.cues.push({ at: crossBeat + 0.44, play: () => this.score.ring() });

    // The long stupa field in the forest: rolling thunder after key strokes that reveal the chedei.
    for (const [idx, flash] of TAXI_GARDEN_FLASHES.entries())
      this.cues.push({ at: flash + 0.45, play: playThunder(idx % 2 === 0 ? 0.34 : 0.28, false) });

    // Distant late-storm rumble as the taxi approaches the flooded village track
    this.cues.push({ at: 58.35, play: playThunder(0.28, false) });
    this.loaded = true;
    if (this.stopped) {
      this.stop();
      return;
    }
    if (this.begun) this.startBeds(Math.max(0, this.last));
  }

  /** Starts the beds. Cues before `t` (a resumed ride) are not replayed. */
  begin(t: number): void {
    this.last = t;
    this.begun = true;
    if (!this.loaded || this.stopped) return;
    this.startBeds(t);
  }

  private startBeds(t: number): void {
    for (const sound of this.forest) sound.play();
    this.radio?.play();
    if (this.radioMusic && t < TAXI_RADIO_CUT_AT) {
      this.radioMusicDead = false;
      this.radioMusic.play({
        startOffset: Math.max(0, t) % Math.max(1, this.radioMusic.buffer.duration),
      });
    } else {
      this.radioMusicDead = true;
    }
    this.meter?.play();
    this.heartbeat?.play();
    this.subDrone?.play();
    this.apply(t, 1);
  }

  update(t: number, speechDuck = 1): void {
    if (this.stopped || this.last < 0) return;
    if (!this.loaded) {
      this.last = t;
      return;
    }
    for (const cue of this.cues) if (cue.at > this.last && cue.at <= t) cue.play();
    this.last = t;
    this.apply(t, speechDuck);
  }

  private apply(t: number, speechDuck: number): void {
    const levels = taxiNightLevels(t);
    const vacuum = taxiVacuumDuck(t);
    const anxiety = taxiAnxietyLevel(t);
    const power = taxiElectrics(t);
    const music = taxiRadioMusicLevel(t);

    // Forest crickets & frogs fall silent around haunts AND drop completely inside silence vacuums
    const forestGain = levels.forest * (1 - vacuum * 0.96);
    for (let i = 0; i < this.forest.length; i++) {
      this.forest[i].volume = forestGain * (FOREST_VOLUMES[i] ?? 0.3);
    }

    // Dashboard AM broadcast plays leaving Phnom Penh, ducks softly behind dialogue,
    // breaks into static in the trees, and dies permanently as the electrics falter.
    if (this.radioMusic) {
      if (t >= TAXI_RADIO_CUT_AT) {
        if (!this.radioMusicDead) {
          this.radioMusicDead = true;
          this.radioMusic.volume = 0;
          this.radioMusic.stop();
        }
      } else {
        const speechNorm = Math.max(0, Math.min(1, (speechDuck - 0.64) / 0.36));
        const radioDuck = 0.5 + 0.5 * speechNorm;
        this.radioMusic.playbackRate = music.rate;
        this.radioMusic.volume =
          TAXI_RADIO_SONG_VOLUME * music.gain * radioDuck * (1 - vacuum * 0.96) * power;
      }
    }

    // Radio swells sharply with paranormal proximity, sputtering slightly in total silence vacuum
    // and filling in gently as the AM broadcast breaks up in the forest trees.
    const breakupStatic =
      this.radioMusic && t > 21 && t < TAXI_RADIO_CUT_AT ? (1 - music.gain) * 0.11 : 0;
    if (this.radio) {
      this.radio.volume = Math.min(1, levels.radio * 0.28 + breakupStatic) * (1 - vacuum * 0.35);
    }

    // Clockwork taximeter ticks subtly even when rain & engine drop into dead air
    if (this.meter) this.meter.volume = 0.17 * (1 - vacuum * 0.38);

    // Dynamically accelerating heartbeat: 54 BPM resting → 108 BPM pounding panic in vacuums!
    if (this.heartbeat) {
      this.heartbeat.volume = anxiety > 0.04 ? Math.min(0.58, anxiety * 0.46 + vacuum * 0.3) : 0;
      this.heartbeat.playbackRate = 0.9 + anxiety * 0.9;
    }

    // Infrasonic tension drone fills the suffocating silence vacuum right before the hit!
    if (this.subDrone) {
      this.subDrone.volume = Math.min(0.46, anxiety * 0.18 + vacuum * 0.42);
    }
  }

  stop(): void {
    this.stopped = true;
    for (const sound of this.forest) sound.stop();
    this.radio?.stop();
    this.radioMusic?.stop();
    this.meter?.stop();
    this.heartbeat?.stop();
    this.subDrone?.stop();
    for (const sound of this.activeOneShots) sound.stop();
  }
}
