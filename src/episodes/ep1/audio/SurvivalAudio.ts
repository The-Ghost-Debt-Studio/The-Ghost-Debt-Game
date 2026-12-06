import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { AudioSystem } from "@/audio/AudioSystem";
import { biquad, formant, mix, noise, normalise, seededRandom } from "@/audio/synth";
import { ep1AudioUrls } from "./VillageAudio";

const samples = (sec: number, rate: number) => Math.max(1, Math.round(sec * rate));

/**
 * Synthesizes a single organic lub-dub cardiac beat (S1 low ventricular snap + S2 valve snap)
 * filtered through chest-wall tissue resonance so it feels physical, never synthetic.
 */
export function heartbeatPulse(sampleRate: number, rand: () => number): Float32Array {
  const len = samples(0.52, sampleRate);
  const out = new Float32Array(len);

  const thump = (startSec: number, durSec: number, f0: number, f1: number, gain: number) => {
    const n = samples(durSec, sampleRate);
    const buf = new Float32Array(n);
    const body = noise(n, rand);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sampleRate;
      const u = i / n;
      const freq = f0 + (f1 - f0) * Math.min(1, u * 1.4);
      phase += (2 * Math.PI * freq) / sampleRate;
      const attack = Math.min(1, t / 0.008);
      const decay = Math.exp(-t / (durSec * 0.32));
      buf[i] =
        (Math.sin(phase) * 0.85 + Math.sin(phase * 2) * 0.25 + body[i] * 0.14) * attack * decay;
    }
    biquad(buf, sampleRate, "lowpass", 155, 0.85);
    mix(out, buf, sampleRate, startSec, gain, () => 1);
  };

  // S1 ("lub"): deeper, fuller chest thump
  thump(0.01, 0.15, 68, 36, 1.0);
  // S2 ("dub"): slightly higher, tighter recoil ~170ms later
  thump(0.18, 0.12, 86, 46, 0.72);

  return normalise(out, 0.88);
}

/**
 * Synthesizes a short, strained human running exhale / pant (filtered vocal-tract airflow)
 * used as fallback or layered under recorded breaths when Sora is winded.
 */
export function heavyPant(sampleRate: number, rand: () => number, inhale = false): Float32Array {
  const dur = inhale ? 0.34 : 0.44;
  const len = samples(dur, sampleRate);
  const raw = noise(len, rand);
  const breath = formant(raw, sampleRate, [
    [inhale ? 920 : 640, 260, 1.0],
    [inhale ? 1850 : 1420, 380, 0.55],
    [2900, 520, 0.22],
  ]);
  for (let i = 0; i < len; i++) {
    const u = i / len;
    const env = inhale
      ? Math.sin(Math.PI * u) ** 1.3 * (0.65 + 0.35 * u)
      : Math.min(1, u / 0.14) * (1 - u) ** 1.45;
    breath[i] *= env;
  }
  biquad(breath, sampleRate, "highpass", 190, 0.7);
  biquad(breath, sampleRate, "lowpass", 3400, 0.7);
  return normalise(breath, 0.65);
}

/**
 * Realistic first-person horror physiology audio for Episode 1:
 * - Dynamic cardiac heartbeat (`62 BPM` calm tension -> `152 BPM` active chase / wardrobe check)
 * - Rhythmic sprinting & winded panting synced to Sora's stamina level
 * - Exhaustion gasp & breath-hold release exhale / forced gasp
 */
export class SurvivalAudio {
  private beat: StaticSound | null = null;
  private pantIn: StaticSound | null = null;
  private pantOut: StaticSound | null = null;
  private gasp: StaticSound | null = null;
  private exhale: StaticSound | null = null;

  private beatTimer = 0;
  private pantTimer = 0;
  private pantPhase = 0;
  private currentPulse = 0;

  constructor(private readonly audio: AudioSystem | null) {}

  /** 0–1 instantaneous cardiac thump amplitude for driving subtle heartbeat screen pulse. */
  get pulse(): number {
    return this.currentPulse;
  }

  async load(): Promise<void> {
    const audio = this.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const [recGasp, recBreath] = await Promise.all([
      audio.load(ep1AudioUrls("sfx_ep1_taxi_sora_gasp_1")),
      audio.load(ep1AudioUrls("sfx_ep1_studio_breath")),
    ]);

    const [beat, pantIn, pantOut, gasp, exhale] = await Promise.all([
      audio.sound(
        "ep1_survival_heartbeat",
        audio.buffer(heartbeatPulse(rate, seededRandom(4101)), rate),
        "sfx",
        0.55,
      ),
      audio.sound(
        "ep1_survival_pant_in",
        audio.buffer(heavyPant(rate, seededRandom(4102), true), rate),
        "voice",
        0.26,
      ),
      audio.sound(
        "ep1_survival_pant_out",
        audio.buffer(heavyPant(rate, seededRandom(4103), false), rate),
        "voice",
        0.3,
      ),
      audio.sound(
        "ep1_survival_gasp",
        recGasp ?? audio.buffer(heavyPant(rate, seededRandom(4104), true), rate),
        "voice",
        0.65,
      ),
      audio.sound(
        "ep1_survival_exhale",
        recBreath ?? audio.buffer(heavyPant(rate, seededRandom(4105), false), rate),
        "voice",
        0.48,
      ),
    ]);

    this.beat = beat;
    this.pantIn = pantIn;
    this.pantOut = pantOut;
    this.gasp = gasp;
    this.exhale = exhale;
  }

  /**
   * Drives dynamic cardiac heartbeat and exertion breathing each frame.
   * `intensity`: 0–1 threat / panic intensity (chase, Krasue red lock-on, wardrobe door check).
   * `stamina`: 0–1 remaining sprint stamina.
   * `exhausted`: true while winded.
   * `holdingBreath`: true while actively holding breath inside a wardrobe (silences panting, deepens heartbeat).
   */
  update(
    dt: number,
    intensity: number,
    stamina: number,
    exhausted: boolean,
    holdingBreath: boolean,
    paused = false,
  ): void {
    this.currentPulse = Math.max(0, this.currentPulse - dt * 3.4);
    if (paused) return;

    const fatigue = Math.max(0, 1 - stamina);
    const drive = Math.max(
      Math.max(0, Math.min(1, intensity)),
      exhausted ? 0.58 : fatigue * 0.45,
      holdingBreath ? 0.65 : 0,
    );

    // 1. Dynamic cardiac heartbeat (silent during casual walking; swells strongly in real danger)
    if (drive > 0.3 && this.beat) {
      const norm = (drive - 0.3) / 0.7;
      const bpm = 64 + norm * 88;
      const interval = 60 / bpm;
      this.beatTimer -= dt;
      if (this.beatTimer <= 0) {
        this.beatTimer = interval;
        this.currentPulse = 0.35 + norm * 0.65;
        this.beat.volume = Math.min(0.95, 0.14 + norm * 0.68);
        this.beat.playbackRate = 0.94 + norm * 0.16;
        this.beat.stop();
        this.beat.play();
      }
    } else {
      this.beatTimer = Math.min(this.beatTimer, 0.18);
    }

    // 2. Heavy breathing / panting only when genuinely winded (exhausted or <28% stamina; suppressed while holding breath)
    if (!holdingBreath && (exhausted || stamina < 0.28)) {
      const strain = exhausted ? 1 : Math.min(1, (0.28 - stamina) / 0.28);
      const pace = 0.88 - strain * 0.26;
      this.pantTimer -= dt;
      if (this.pantTimer <= 0) {
        this.pantTimer = pace;
        const sound = this.pantPhase % 2 === 0 ? this.pantIn : this.pantOut;
        this.pantPhase++;
        if (sound) {
          sound.volume = (0.09 + strain * 0.22) * (exhausted ? 1.15 : 1);
          sound.playbackRate = 0.94 + strain * 0.12 + (Math.random() - 0.5) * 0.05;
          sound.stop();
          sound.play();
        }
      }
    } else {
      this.pantTimer = Math.min(this.pantTimer, 0.25);
    }
  }

  /** Sharp involuntary gasp when stamina bottoms out or held breath breaks. */
  playGasp(volumeScale = 1): void {
    if (!this.gasp) return;
    this.gasp.volume = Math.min(1.0, 0.68 * volumeScale);
    this.gasp.playbackRate = 0.96 + Math.random() * 0.08;
    this.gasp.stop();
    this.gasp.play();
  }

  /** Shaky, relieved breath out after holding breath through a wardrobe inspection. */
  playRelievedExhale(volumeScale = 1): void {
    if (!this.exhale) return;
    this.exhale.volume = Math.min(0.85, 0.44 * volumeScale);
    this.exhale.playbackRate = 0.9 + Math.random() * 0.08;
    this.exhale.stop();
    this.exhale.play();
  }

  stop(): void {
    this.currentPulse = 0;
    this.beat?.stop();
    this.pantIn?.stop();
    this.pantOut?.stop();
    this.gasp?.stop();
    this.exhale?.stop();
  }

  dispose(): void {
    this.stop();
    this.beat?.dispose();
    this.pantIn?.dispose();
    this.pantOut?.dispose();
    this.gasp?.dispose();
    this.exhale?.dispose();
  }
}
