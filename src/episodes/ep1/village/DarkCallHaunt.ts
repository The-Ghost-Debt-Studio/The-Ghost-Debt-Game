import { SoundState } from "@babylonjs/core/AudioV2/soundState";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import { language } from "@/data/strings";
import { biquad, noise, normalise, seededRandom } from "@/audio/synth";
import type { VillageLights } from "../act1/VillageLights";
import { ep1AudioUrls, type VillageAudio } from "../audio/VillageAudio";
import { inHouseRooms, underFuneralFloor } from "../data/funeral";

export type DarkCallZone = "funeral" | "house" | "rooftop";
export type DarkCallPersona = "neakTa" | "ghost" | "vuthy";

export interface DarkCallPhrase {
  readonly id: string;
  readonly persona: DarkCallPersona;
  readonly zone: DarkCallZone;
  readonly en: string;
  readonly km: string;
  readonly seconds: number;
}

export const DARK_CALL_SPEAKERS: Record<
  DarkCallPersona,
  { readonly en: string; readonly km: string }
> = {
  neakTa: { en: "Neak Ta (from the dark)", km: "អ្នកតា (ពីទីងងឹត)" },
  ghost: { en: "Whisper in the dark", km: "សំឡេងខ្សឹបក្នុងទីងងឹត" },
  vuthy: { en: "Vuthy? (from the dark)", km: "វុទ្ធី? (ពីទីងងឹត)" },
};

/**
 * Varied scary & unsettling dark-corner calls across Funeral Area, Inside Main House, and
 * Rooftop/Attic Room — echoing Yay Mey's warning: "if someone calls your name in the dark,
 * in my voice or in any voice, do not answer."
 */
export const DARK_CALL_PHRASES: readonly DarkCallPhrase[] = [
  // --- Funeral Area (under the main house) ---
  {
    id: "dc_fu_neakta_1",
    persona: "neakTa",
    zone: "funeral",
    en: "…Sora… step out of the firelight… return what your blood owes…",
    km: "…សូរ៉ា… ដើរចេញពីពន្លឺភ្លើងមក… សងអ្វីដែលឈាមឯងជំពាក់…",
    seconds: 3.2,
  },
  {
    id: "dc_fu_ghost_1",
    persona: "ghost",
    zone: "funeral",
    en: "…Sora… do not stare at the coffin… look behind you…",
    km: "…សូរ៉ា… កុំសម្លឹងតែក្ដារមឈូស… ងាកមើលក្រោយខ្នងឯងមក…",
    seconds: 3.3,
  },
  {
    id: "dc_fu_vuthy_1",
    persona: "vuthy",
    zone: "funeral",
    en: "…Sora… it’s Vuthy… put out your lamp and come into the yard…",
    km: "…សូរ៉ា… បងវុទ្ធីណា… ពន្លត់ចង្កៀងហើយដើរចេញមកក្រៅបន្តិចមក…",
    seconds: 3.7,
  },
  {
    id: "dc_fu_ghost_2",
    persona: "ghost",
    zone: "funeral",
    en: "…Sora… the thread is so thin… let me step inside…",
    km: "…សូរ៉ា… ខ្សែសីមាស្ដើងណាស់… ឱ្យខ្ញុំចូលទៅជិតបន្តិចមក…",
    seconds: 3.4,
  },

  // --- Inside Main House (upstairs hall, corridor, study & bedrooms) ---
  {
    id: "dc_ho_neakta_1",
    persona: "neakTa",
    zone: "house",
    en: "…Sora… I am standing just beneath the floorboards under your feet…",
    km: "…សូរ៉ា… អញកំពុងឈរនៅក្រោមក្ដារជាន់ ក្រោមជើងឯងនេះ…",
    seconds: 4.6,
  },
  {
    id: "dc_ho_ghost_1",
    persona: "ghost",
    zone: "house",
    en: "…Sora… why did they leave me in the dark? Come closer…",
    km: "…សូរ៉ា… ហេតុអ្វីពួកគេទុកខ្ញុំក្នុងទីងងឹត? មកជិតខ្ញុំមក…",
    seconds: 3.3,
  },
  {
    id: "dc_ho_vuthy_1",
    persona: "vuthy",
    zone: "house",
    en: "…Sora? Are you in that room? Come over here… I can’t see in the dark…",
    km: "…សូរ៉ា? នៅក្នុងបន្ទប់នោះមែនទេ? មកខាងនេះមក… បងមើលក្នុងទីងងឹតអត់ឃើញទេ…",
    seconds: 4.1,
  },
  {
    id: "dc_ho_neakta_2",
    persona: "neakTa",
    zone: "house",
    en: "…Sora… answer me… three paid already, only your name is left…",
    km: "…សូរ៉ា… ឆ្លើយនឹងអញមក… សងអស់បីនាក់ហើយ នៅសល់តែឈ្មោះឯងទេ…",
    seconds: 3.5,
  },

  // --- Rooftop / Attic Room ---
  {
    id: "dc_rt_neakta_1",
    persona: "neakTa",
    zone: "rooftop",
    en: "…Sora… no high roof can hide the fourth name from me…",
    km: "…សូរ៉ា… គ្មានដំបូលខ្ពស់ណាអាចលាក់ឈ្មោះទីបួនពីអញបានឡើយ…",
    seconds: 2.5,
  },
  {
    id: "dc_rt_ghost_1",
    persona: "ghost",
    zone: "rooftop",
    en: "…Sora… I am up here in the rafters… listening to you breathe…",
    km: "…សូរ៉ា… ខ្ញុំនៅលើធ្នឹមដំបូលនេះ… កំពុងស្ដាប់ឯងដកដង្ហើម…",
    seconds: 3.5,
  },
  {
    id: "dc_rt_vuthy_1",
    persona: "vuthy",
    zone: "rooftop",
    en: "…Sora… I climbed up to the attic… don’t turn away, answer me…",
    km: "…សូរ៉ា… បងឡើងមកលើពិដានហើយ… កុំងាកចេញ ឆ្លើយនឹងបងមក…",
    seconds: 3.3,
  },
];

/** Classifies Sora's current haunted whisper zone (Funeral Area, Inside House, or Rooftop Room). */
export function darkCallZoneAt(feet: { x: number; y: number; z: number }): DarkCallZone | null {
  // Attic / Rooftop room floor sits at y ≈ 5.05–5.27 m inside the house roof footprint
  if (feet.y > 4.45 && Math.abs(feet.x) < 9.5 && feet.z < -10.5 && feet.z > -32) {
    return "rooftop";
  }
  if (inHouseRooms(feet)) return "house";
  if (underFuneralFloor(feet)) return "funeral";
  return null;
}

/**
 * Pure phrase scheduler: picks a non-repeating scary whisper for `zone`, rotating across
 * Neak Ta, Ghost, and Vuthy so the player hears all three voices across the night.
 */
export function pickDarkCallPhrase(
  zone: DarkCallZone,
  usedIds: ReadonlySet<string>,
  lastPersona: DarkCallPersona | null,
  rand: () => number = Math.random,
): DarkCallPhrase {
  const inZone = DARK_CALL_PHRASES.filter((p) => p.zone === zone);
  let pool = inZone.filter((p) => !usedIds.has(p.id) && p.persona !== lastPersona);
  if (!pool.length) pool = inZone.filter((p) => !usedIds.has(p.id));
  if (!pool.length) pool = inZone.filter((p) => p.persona !== lastPersona);
  if (!pool.length) pool = inZone;
  return pool[Math.floor(rand() * pool.length) % pool.length];
}

/**
 * Computes an HRTF 3D world point tucked ~2.3–3.2 m behind Sora's gaze and slightly to a dark
 * side corner so the whisper calls clearly from the shadows behind her neck.
 */
export function darkCallOriginBehind(
  eye: Vector3,
  forward: Vector3,
  sideSign: -1 | 1,
  distance = 2.6,
): Vector3 {
  const flatLen = Math.hypot(forward.x, forward.z) || 1;
  const fx = forward.x / flatLen;
  const fz = forward.z / flatLen;
  // Right vector in Babylon left-handed coords: (fz, 0, -fx)
  const rx = fz * sideSign;
  const rz = -fx * sideSign;
  return new Vector3(
    eye.x - fx * distance + rx * 0.85,
    eye.y - 0.06,
    eye.z - fz * distance + rz * 0.85,
  );
}

/** Asset stem for a mastered spoken Khmer dark-call horror voice clip. */
export function darkCallAssetName(id: string): string {
  return `vo_dark_call_${id}`;
}

/**
 * Haunted scene director: "A whisper voice calls Sora from the dark"
 *
 * Plays chilling, spatialized 3D spoken Khmer horror voices (`vo_dark_call_*.ogg/.m4a` mastered
 * from Neak Ta, Ghost, and Vuthy's cast voices — with procedural fallback if offline) layered
 * with brief acoustic vacuum hush and subtle lamp flicker in the Funeral Area, Inside the Main
 * House, and the Rooftop/Attic Room.
 */
export class DarkCallHaunt {
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly sounds = new Map<string, StaticSound>();
  private readonly fallbackVoices = new Map<DarkCallPersona, StaticSound>();
  private readonly activeFallbackNodes = new Set<AudioBufferSourceNode>();
  private readonly usedIds = new Set<string>();
  private lastPersona: DarkCallPersona | null = null;
  private lastZone: DarkCallZone | null = null;
  private dwell = 0;
  private cooldown = 20;
  private firing = false;
  private stopped = false;
  private sideToggle: -1 | 1 = 1;

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
    private readonly villageAudio: VillageAudio | null,
    private readonly canTrigger: () => boolean,
    private readonly onPressure?: (level: number) => void,
  ) {}

  async makeSounds(): Promise<void> {
    const a = this.game.audio;
    if (!a || this.stopped || this.game.scene.isDisposed) return;

    // 1. Preload all 11 mastered spoken Khmer dark-call voice clips in small parallel batches
    const loadOne = async (phrase: DarkCallPhrase): Promise<void> => {
      if (this.stopped || this.game.scene.isDisposed || this.buffers.has(phrase.id)) return;
      const buf = await a.load(ep1AudioUrls(darkCallAssetName(phrase.id)));
      if (buf && !this.stopped && !this.game.scene.isDisposed) {
        this.buffers.set(phrase.id, buf);
      }
    };
    for (let i = 0; i < DARK_CALL_PHRASES.length; i += 3) {
      await Promise.allSettled(DARK_CALL_PHRASES.slice(i, i + 3).map(loadOne));
      if (this.stopped || this.game.scene.isDisposed) return;
    }

    // 2. Also keep lightweight procedural fallbacks ready if any clip ever fails to fetch offline
    const rate = a.context.sampleRate;
    const specs: readonly [DarkCallPersona, Float32Array, number][] = [
      ["neakTa", synthDarkCallVoice("neakTa", rate, seededRandom(1951)), 0.92],
      ["ghost", synthDarkCallVoice("ghost", rate, seededRandom(1952)), 0.9],
      ["vuthy", synthDarkCallVoice("vuthy", rate, seededRandom(1953)), 0.88],
    ];
    for (const [persona, pcm, volume] of specs) {
      if (this.stopped || this.game.scene.isDisposed) return;
      const sound = await a.spatialSound(
        `dark_call_fallback_${persona}`,
        a.buffer(pcm, rate),
        "threat",
        Vector3.Zero(),
        {
          panning: "HRTF",
          loop: false,
          minDistance: 5.5,
          maxDistance: 24,
          rolloffFactor: 0.55,
          volume,
        },
      );
      this.fallbackVoices.set(persona, sound);
    }
  }

  update(dt: number): void {
    if (this.stopped || this.firing || dt <= 0) return;
    const g = this.game;
    const zone = darkCallZoneAt(g.player.feet);
    if (!zone) {
      this.dwell = 0;
      this.lastZone = null;
      return;
    }

    // Entering a brand-new haunted zone (like climbing up to the dark attic!) gives a shorter
    // suspense window so the player actually experiences the haunted room.
    if (zone !== this.lastZone) {
      this.lastZone = zone;
      this.dwell = 0;
      if (zone === "rooftop" && this.cooldown > 12) this.cooldown = 10;
    }

    this.dwell += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);

    if (this.cooldown > 0 || this.dwell < 5.5) return;
    if (!this.canTrigger()) return;

    void this.trigger(zone);
  }

  private async getClipSound(
    phrase: DarkCallPhrase,
    origin: Vector3,
  ): Promise<
    { sound: StaticSound; duration: number } | { buffer: AudioBuffer; duration: number } | null
  > {
    const a = this.game.audio;
    if (!a || this.stopped || this.game.scene.isDisposed) return null;

    let buf = this.buffers.get(phrase.id) ?? null;
    if (!buf) {
      buf = await a.load(ep1AudioUrls(darkCallAssetName(phrase.id)));
      if (buf && !this.stopped && !this.game.scene.isDisposed) {
        this.buffers.set(phrase.id, buf);
      }
    }
    if (!buf || this.stopped || this.game.scene.isDisposed) return null;

    let sound = this.sounds.get(phrase.id);
    if (!sound) {
      try {
        sound = await a.spatialSound(`dark_call_${phrase.id}`, buf, "threat", origin, {
          panning: "HRTF",
          loop: false,
          minDistance: 5.5,
          maxDistance: 24,
          rolloffFactor: 0.55,
          volume: 1.0,
        });
        this.sounds.set(phrase.id, sound);
      } catch {
        return { buffer: buf, duration: buf.duration };
      }
    }
    return { sound, duration: buf.duration };
  }

  /** Direct WebAudio stereo fallback guarantees audibility even if spatialSound fails. */
  private playDirectBuffer(buffer: AudioBuffer, side: -1 | 1, volume = 0.92): void {
    const a = this.game.audio;
    if (!a) return;
    try {
      const ctx = a.context;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = volume;
      const panner = typeof ctx.createStereoPanner === "function" ? ctx.createStereoPanner() : null;
      if (panner) {
        panner.pan.value = side * 0.58;
        src
          .connect(panner)
          .connect(gain)
          .connect(a.master ?? ctx.destination);
      } else {
        src.connect(gain).connect(a.master ?? ctx.destination);
      }
      this.activeFallbackNodes.add(src);
      src.onended = () => this.activeFallbackNodes.delete(src);
      src.start();
    } catch {
      // Audio context unavailable
    }
  }

  private async trigger(zone: DarkCallZone): Promise<void> {
    if (this.firing || this.stopped) return;
    this.firing = true;
    try {
      const g = this.game;
      const a = g.audio;
      const phrase = pickDarkCallPhrase(zone, this.usedIds, this.lastPersona);

      // Ensure WebAudio is unlocked and the spoken voice clip is decoded BEFORE showing subtitles
      if (a && (a.context.state as string) !== "running") {
        await a.unlock().catch(() => undefined);
      }
      const eye0 = g.camera.globalPosition;
      const fwd0 = g.camera.getForwardRay().direction;
      const side: -1 | 1 = this.sideToggle === 1 ? -1 : 1;
      const initialOrigin = darkCallOriginBehind(
        eye0,
        fwd0,
        side,
        phrase.persona === "ghost" ? 1.85 : 2.75,
      );
      const loaded = await this.getClipSound(phrase, initialOrigin);
      if (this.stopped || g.scene.isDisposed || !this.canTrigger()) return;

      this.usedIds.add(phrase.id);
      if (this.usedIds.size >= DARK_CALL_PHRASES.length) this.usedIds.clear();
      this.lastPersona = phrase.persona;
      this.sideToggle = side;
      this.cooldown = 42 + Math.random() * 24;
      this.dwell = 0;

      // Recompute exact shadow origin behind Sora's head right at playback start
      const eye = g.camera.globalPosition;
      const forward = g.camera.getForwardRay().direction;
      const origin = darkCallOriginBehind(
        eye,
        forward,
        side,
        phrase.persona === "ghost" ? 1.85 : 2.75,
      );

      const dur = loaded ? Math.max(phrase.seconds, loaded.duration + 0.35) : phrase.seconds;

      // 1. Acoustic room hush so rain & insects drop away while the spoken horror voice cuts through
      this.villageAudio?.triggerVacuum(Math.min(4.6, dur * 0.8), 0.24);

      // 2. Play the spoken Khmer horror voice cleanly from the dark corner behind Sora
      let playedRealVoice = false;
      if (loaded && "sound" in loaded) {
        try {
          const s = loaded.sound;
          if (s.state === SoundState.Started || s.state === SoundState.Starting) s.stop();
          s.spatial.position = origin.clone();
          s.spatial.update?.();
          s.volume = 1.0;
          s.playbackRate = 0.98 + Math.random() * 0.04;
          s.play();
          playedRealVoice = true;
        } catch {
          const buf = this.buffers.get(phrase.id);
          if (buf) {
            this.playDirectBuffer(buf, side, 0.94);
            playedRealVoice = true;
          }
        }
      } else if (loaded && "buffer" in loaded) {
        this.playDirectBuffer(loaded.buffer, side, 0.94);
        playedRealVoice = true;
      }

      if (!playedRealVoice) {
        const fb = this.fallbackVoices.get(phrase.persona);
        if (fb) {
          if (fb.state === SoundState.Started || fb.state === SoundState.Starting) fb.stop();
          fb.spatial.position = origin.clone();
          fb.spatial.update?.();
          fb.volume = 0.95;
          fb.play();
        }
      }

      // 3. Subtle atmospheric horror layer underneath the voice (kept gentle so words stay clear)
      if (phrase.persona === "neakTa") {
        this.villageAudio?.play("neakTaDread", origin, 0.28);
      } else if (phrase.persona === "ghost") {
        this.villageAudio?.play("ghostWhisper", origin, 0.32);
      } else {
        this.villageAudio?.play("preayBreath", origin, 0.22);
      }

      // 4. Subtle horror visual cue: lantern flickers & brief dread pulse
      this.lights.flickerBurst(1.15);
      this.onPressure?.(0.45);

      // 5. Bilingual eerie subtitle synced tightly to the spoken horror voice clip
      const sp = DARK_CALL_SPEAKERS[phrase.persona];
      const speaker = language === "km" ? sp.km : sp.en;
      const text = language === "km" ? phrase.km : phrase.en;
      void g.subtitles.say(speaker, text, dur);
    } finally {
      this.firing = false;
    }
  }

  reset(): void {
    for (const s of this.sounds.values()) s.stop();
    for (const s of this.fallbackVoices.values()) s.stop();
    for (const n of this.activeFallbackNodes) {
      try {
        n.stop();
      } catch {
        // Already ended
      }
    }
    this.activeFallbackNodes.clear();
    this.dwell = 0;
    this.cooldown = 18;
    this.lastZone = null;
  }

  stop(): void {
    this.stopped = true;
    for (const s of this.sounds.values()) s.stop();
    for (const s of this.fallbackVoices.values()) s.stop();
    for (const n of this.activeFallbackNodes) {
      try {
        n.stop();
      } catch {
        // Already ended
      }
    }
    this.activeFallbackNodes.clear();
  }
}

/**
 * Synthesizes an eerie two-syllable ("So…ra…") horror vocal call from the dark tailored to
 * each persona using resonant formant filtering, breath noise, pitch drift, and dark-hall echo.
 */
export function synthDarkCallVoice(
  persona: DarkCallPersona,
  sampleRate: number,
  rand: () => number,
): Float32Array {
  const secs = persona === "neakTa" ? 2.3 : 2.05;
  const len = Math.round(secs * sampleRate);
  const raw = new Float32Array(len);
  const breathNoise = noise(len, rand);

  // Two crisp eerie syllable swells ("So..." -> "...ra...") leaving room for a ghostly echo tail
  const sylEnv = (t: number, start: number, dur: number): number => {
    if (t < start || t > start + dur) return 0;
    const u = Math.max(0, Math.min(1, (t - start) / dur));
    return Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.72))) ** 1.6;
  };

  if (persona === "neakTa") {
    // Deep cavernous guttural sub-baritone call with resonant bass rumble
    const throat = biquad(breathNoise, sampleRate, "bandpass", 420, 2.8);
    const rasp = biquad(breathNoise, sampleRate, "bandpass", 1150, 3.2);
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const e1 = sylEnv(t, 0.14, 0.58);
      const e2 = sylEnv(t, 0.76, 0.78);
      const env = Math.max(e1, e2 * 0.92);
      const f0 = 64 - 14 * (t / secs) + 1.8 * Math.sin(t * 7.2);
      const voice =
        Math.sin(2 * Math.PI * f0 * t) * 0.55 +
        Math.sin(2 * Math.PI * f0 * 2 * t + 0.4) * 0.32 +
        Math.sin(2 * Math.PI * f0 * 3 * t + 1.1) * 0.14;
      raw[i] = (voice * 0.55 + throat[i] * 0.65 + rasp[i] * 0.25) * env;
    }
    const f1 = biquad(raw, sampleRate, "bandpass", 360, 2.4);
    const f2 = biquad(raw, sampleRate, "bandpass", 760, 3.0);
    for (let i = 0; i < len; i++) raw[i] = f1[i] * 1.1 + f2[i] * 0.65 + raw[i] * 0.3;
  } else if (persona === "ghost") {
    // Close-ear icy sibilant female whisper ("Sss-o-raaa...") with trembling breath hiss
    const hiss = biquad(breathNoise, sampleRate, "bandpass", 3100, 2.2);
    const airy = biquad(breathNoise, sampleRate, "bandpass", 1350, 2.8);
    const vowel = biquad(breathNoise, sampleRate, "bandpass", 680, 4.0);
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const sibilant = sylEnv(t, 0.08, 0.24);
      const e1 = sylEnv(t, 0.22, 0.48);
      const e2 = sylEnv(t, 0.74, 0.68);
      const shiver = 0.78 + 0.22 * Math.sin(t * 21.5);
      const ghostTone = Math.sin(2 * Math.PI * (495 - 75 * (t / secs)) * t) * 0.14;
      raw[i] =
        (hiss[i] * (0.95 * sibilant + 0.35 * (e1 + e2)) +
          airy[i] * (0.72 * e1 + 0.68 * e2) +
          vowel[i] * (0.55 * e1 + 0.62 * e2) +
          ghostTone * (e1 + e2 * 0.8)) *
        shiver;
    }
  } else {
    // Vuthy mimic from the shadows: hollow, slightly detuned familiar male voice calling out
    const air = biquad(breathNoise, sampleRate, "bandpass", 920, 2.6);
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const e1 = sylEnv(t, 0.12, 0.46);
      const e2 = sylEnv(t, 0.62, 0.66);
      const env = Math.max(e1, e2 * 0.88);
      // Uncanny pitch drift & double-voice detune (like something copying a human voice poorly)
      const f0 = 132 - 24 * (t / secs) + 2.4 * Math.sin(t * 5.8);
      const fDetune = f0 * 0.985;
      const v =
        Math.sin(2 * Math.PI * f0 * t) * 0.45 +
        Math.sin(2 * Math.PI * fDetune * t + 0.8) * 0.38 +
        Math.sin(2 * Math.PI * f0 * 2 * t) * 0.22;
      raw[i] = (v * 0.65 + air[i] * 0.58) * env;
    }
    const f1 = biquad(raw, sampleRate, "bandpass", 520, 2.6);
    const f2 = biquad(raw, sampleRate, "bandpass", 1280, 3.2);
    for (let i = 0; i < len; i++) raw[i] = f1[i] * 0.95 + f2[i] * 0.72 + raw[i] * 0.25;
  }

  // Distinct ghostly multi-tap dark echo so the whisper lingers unnaturally in the shadows
  const echoSrc = biquad(raw.slice(), sampleRate, "lowpass", 2500, 0.75);
  const out = raw.slice();
  const taps: readonly [number, number][] = [
    [0.12, 0.54],
    [0.26, 0.35],
    [0.42, 0.21],
    [0.6, 0.11],
  ];
  for (const [delaySec, gain] of taps) {
    const off = Math.round(delaySec * sampleRate);
    for (let i = off; i < len; i++) out[i] += echoSrc[i - off] * gain;
  }
  const fade = Math.round(sampleRate * 0.1);
  for (let i = 0; i < fade && i < len; i++) out[len - 1 - i] *= i / fade;
  return normalise(out, 0.82);
}
