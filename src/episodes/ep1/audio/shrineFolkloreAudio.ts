import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AudioSystem } from "@/audio/AudioSystem";
import { seededRandom } from "@/audio/synth";
import { scarecrowNeckTurn } from "./forestSounds";
import { deadAirDrop, erhuDread, whisper } from "./studioSounds";
import { ep1AudioUrls, type VillageAudio } from "./VillageAudio";

/**
 * Extracts a tight, zero-latency mono phrase slice from a decoded audio channel with smooth
 * cosine fade-in / fade-out and consistent peak normalization so long atmospheric recordings
 * (such as the 13.7 s female crying bed) land immediately on the scare beat with zero clicks.
 */
export function sliceMonoPcm(
  channel: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number,
  fadeInSec: number,
  fadeOutSec: number,
  peak = 0.88,
): Float32Array {
  const start = Math.max(0, Math.min(channel.length, Math.floor(startSec * sampleRate)));
  const end = Math.max(start, Math.min(channel.length, Math.floor(endSec * sampleRate)));
  const len = end - start;
  const out = new Float32Array(len);
  if (len === 0) return out;

  let maxAbs = 0;
  for (let i = 0; i < len; i++) {
    const v = channel[start + i];
    out[i] = v;
    const a = Math.abs(v);
    if (a > maxAbs) maxAbs = a;
  }

  const gain = maxAbs > 1e-5 ? peak / maxAbs : 1;
  const fadeIn = Math.min(len, Math.max(0, Math.floor(fadeInSec * sampleRate)));
  const fadeOut = Math.min(len, Math.max(0, Math.floor(fadeOutSec * sampleRate)));
  for (let i = 0; i < len; i++) {
    let env = 1;
    if (fadeIn > 0 && i < fadeIn) {
      const u = i / fadeIn;
      env *= 0.5 - 0.5 * Math.cos(Math.PI * u);
    }
    if (fadeOut > 0 && i >= len - fadeOut) {
      const u = (len - 1 - i) / fadeOut;
      env *= 0.5 - 0.5 * Math.cos(Math.PI * u);
    }
    out[i] *= gain * env;
  }
  return out;
}

function sliceBuffer(
  audio: AudioSystem,
  source: AudioBuffer | null,
  startSec: number,
  endSec: number,
  fadeInSec: number,
  fadeOutSec: number,
  peak: number,
  fallback: (rate: number, rand: () => number) => Float32Array,
  seed: number,
): AudioBuffer {
  if (!source) {
    const rate = audio.context.sampleRate;
    return audio.buffer(fallback(rate, seededRandom(seed)), rate);
  }
  const pcm = sliceMonoPcm(
    source.getChannelData(0),
    source.sampleRate,
    startSec,
    endSec,
    fadeInSec,
    fadeOutSec,
    peak,
  );
  return audio.buffer(pcm, source.sampleRate);
}

/**
 * Dedicated haunting Khmer folklore sound palette for the Old Forest Shrine & bamboo gate
 * apparitions: broken female weeping bursts, icy close whisper-breath, hollow bamboo khloy
 * and bowed tro sighs, and deep dark gong sub-drops — completely distinct from the Studio
 * jumpscare and free of harsh vocal rattles.
 */
export class ShrineFolkloreAudio {
  private weepSeated: StaticSound | null = null;
  private weepClose: StaticSound | null = null;
  private khloySigh: StaticSound | null = null;
  private troSigh: StaticSound | null = null;
  private ghostBreath: StaticSound | null = null;
  private darkGong: StaticSound | null = null;
  private scarecrowTurns: StaticSound[] = [];
  private scarecrowTurnIdx = 0;

  async load(audio: AudioSystem | null, origin: Vector3): Promise<void> {
    if (!audio) return;
    const [cryBuf, khloyBuf, troBuf, breathBuf, gongBuf] = await Promise.all([
      audio.load(ep1AudioUrls("sfx_ep1_village_female_crying")),
      audio.load(ep1AudioUrls("sfx_ep1_village_khloy_sigh")),
      audio.load(ep1AudioUrls("sfx_ep1_village_tro_sigh_2")),
      audio.load(ep1AudioUrls("sfx_ep1_studio_breath")),
      audio.load(ep1AudioUrls("sfx_ep1_village_dark_gong")),
    ]);

    const spatial = {
      panning: "HRTF" as const,
      minDistance: 4.5,
      maxDistance: 30,
      rolloffFactor: 0.72,
    };

    const [weepSeated, weepClose, khloySigh, troSigh, ghostBreath, darkGong, turn0, turn1, turn2] =
      await Promise.all([
        audio.spatialSound(
          "shrine_folklore_weep_seated",
          sliceBuffer(audio, cryBuf, 3.26, 4.82, 0.02, 0.28, 0.9, whisper, 86201),
          "threat",
          origin,
          { ...spatial, volume: 0.92 },
        ),
        audio.spatialSound(
          "shrine_folklore_weep_close",
          sliceBuffer(audio, cryBuf, 11.58, 12.75, 0.015, 0.26, 0.94, whisper, 86202),
          "threat",
          origin,
          { ...spatial, volume: 0.98 },
        ),
        audio.spatialSound(
          "shrine_folklore_khloy",
          sliceBuffer(audio, khloyBuf, 0.15, 2.4, 0.025, 0.55, 0.86, erhuDread, 86203),
          "threat",
          origin,
          { ...spatial, volume: 0.84 },
        ),
        audio.spatialSound(
          "shrine_folklore_tro",
          sliceBuffer(audio, troBuf, 0.16, 2.25, 0.02, 0.5, 0.88, erhuDread, 86204),
          "threat",
          origin,
          { ...spatial, volume: 0.88 },
        ),
        audio.spatialSound(
          "shrine_folklore_breath",
          sliceBuffer(audio, breathBuf, 0.1, 1.38, 0.015, 0.24, 0.92, whisper, 86205),
          "threat",
          origin,
          { ...spatial, minDistance: 3.2, volume: 0.94 },
        ),
        audio.sound(
          "shrine_folklore_dark_gong",
          sliceBuffer(audio, gongBuf, 0, 2.9, 0.008, 0.55, 0.92, deadAirDrop, 86206),
          "threat",
          0.92,
        ),
        ...[86211, 86212, 86213].map((seed, k) =>
          audio.spatialSound(
            `shrine_folklore_scarecrow_turn_${k}`,
            audio.buffer(
              scarecrowNeckTurn(audio.context.sampleRate, seededRandom(seed)),
              audio.context.sampleRate,
            ),
            "threat",
            origin,
            { ...spatial, minDistance: 3.4, volume: 0.92 },
          ),
        ),
      ]);

    this.weepSeated = weepSeated;
    this.weepClose = weepClose;
    this.khloySigh = khloySigh;
    this.troSigh = troSigh;
    this.ghostBreath = ghostBreath;
    this.darkGong = darkGong;
    this.scarecrowTurns = [turn0, turn1, turn2];
  }

  private playAt(sound: StaticSound | null, at: Vector3, volume: number, rate = 1): void {
    if (!sound) return;
    try {
      sound.spatial.position = at.clone();
      sound.spatial.update();
      sound.volume = Math.max(0, Math.min(1, volume));
      sound.playbackRate = rate;
      sound.stop();
      sound.play();
    } catch {
      // Ignore audio errors during teardown.
    }
  }

  private playGong(volume: number, rate = 1): void {
    const sound = this.darkGong;
    if (!sound) return;
    try {
      sound.volume = Math.max(0, Math.min(1, volume));
      sound.playbackRate = rate;
      sound.stop();
      sound.play();
    } catch {
      // Ignore audio errors during teardown.
    }
  }

  /** Seeing her seated inside the dark open shrine chamber. */
  playSeatedReveal(at: Vector3, sounds: VillageAudio): void {
    sounds.triggerVacuum(1.6, 0.03);
    this.playAt(this.weepSeated, at, 0.88, 0.96);
    this.playAt(this.khloySigh, at, 0.76, 0.94);
    this.playGong(0.76, 0.96);
  }

  /** Manifesting silently right behind Sora's neck when she looks away from the shrine. */
  playBehindManifest(at: Vector3, sounds: VillageAudio): void {
    sounds.triggerVacuum(1.7, 0.04);
    this.playAt(this.ghostBreath, at, 0.95, 0.92);
    this.playAt(this.troSigh, at, 0.46, 0.9);
  }

  /** Spinning around face-to-face with her standing right behind your back. */
  playBehindMeet(at: Vector3, sounds: VillageAudio): void {
    sounds.triggerVacuum(1.9, 0.02);
    this.playAt(this.weepClose, at, 0.96, 0.98);
    this.playAt(this.troSigh, at, 0.86, 0.96);
    this.playAt(this.khloySigh, at, 0.64, 0.92);
    this.playGong(0.92, 0.94);
  }

  /** Fast shadow-mist vanish after the brief eye-lock. */
  playVanish(at: Vector3, sounds: VillageAudio): void {
    this.playGong(0.88, 0.86);
    this.playAt(this.ghostBreath, at, 0.86, 0.84);
    this.playAt(this.khloySigh, at, 0.56, 0.88);
    sounds.play("ghostGlide", at, 0.78, 0.86);
  }

  /** Spotting the trail passer through the opening bamboo gate. */
  playGatePasserSpot(at: Vector3, sounds: VillageAudio): void {
    sounds.triggerVacuum(1.5, 0.03);
    this.playAt(this.khloySigh, at, 0.84, 0.95);
    this.playAt(this.troSigh, at, 0.64, 0.96);
    this.playAt(this.ghostBreath, at, 0.7, 0.94);
  }

  /** Trail passer melting away into forest shadow mist. */
  playGatePasserVanish(at: Vector3, sounds: VillageAudio): void {
    this.playGong(0.86, 0.9);
    this.playAt(this.weepClose, at, 0.82, 0.95);
    sounds.play("ghostGlide", at, 0.72, 0.88);
  }

  /** Soft airy whisper-breath as her head tilts or turns over her shoulder. */
  playTurnWhisper(at: Vector3, volume = 0.52): void {
    this.playAt(this.ghostBreath, at, volume, 0.96);
  }

  /** Dry twisting straw & creaking bamboo stake spatialized from a turning scarecrow's neck. */
  playScarecrowTurn(at: Vector3, volume = 0.82, rate = 1): void {
    if (!this.scarecrowTurns.length) return;
    const voice = this.scarecrowTurns[this.scarecrowTurnIdx % this.scarecrowTurns.length];
    this.scarecrowTurnIdx++;
    this.playAt(voice, at, volume, rate);
  }

  stopAll(): void {
    for (const s of [
      this.weepSeated,
      this.weepClose,
      this.khloySigh,
      this.troSigh,
      this.ghostBreath,
      this.darkGong,
      ...this.scarecrowTurns,
    ]) {
      s?.stop();
    }
  }
}
