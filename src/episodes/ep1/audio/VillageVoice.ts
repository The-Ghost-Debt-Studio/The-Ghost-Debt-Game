import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import { language } from "@/data/strings";
import { storyClock } from "@/ui/html/StoryUi";
import {
  VILLAGE_DIALOGUE,
  villageSpeakerName,
  villageVoiceUrls,
  type VillageLine,
  type VillageLineId,
  type VillageVoiceWave,
} from "../data/villageDialogue";
import type { VillageAudio } from "./VillageAudio";

export interface VillageSayOptions {
  /** Spatial world position (e.g. Presence whispering directly behind Sora's ear). */
  position?: Vector3;
  /** Yield without interrupting if another subtitle line is currently active. */
  yieldIfActive?: boolean;
  /** Minimum seconds before the same line ID may repeat (prevents rapid click spam). */
  cooldownSeconds?: number;
  /** Override playback volume (default 0.98, or 1.05 for intimate whispers). */
  volume?: number;
}

/** Max ms to wait for on-demand voice audio fetch/decode before showing subtitle silently. */
const FETCH_TIMEOUT_MS = 2500;
/** Bounded parallel fetches during wave preloading so mobile bandwidth stays smooth. */
const PRELOAD_CONCURRENCY = 4;

/** Resolves after `seconds` of unpaused story time, or early if `cancelled()` becomes true. */
function waitStory(seconds: number, cancelled: () => boolean): Promise<void> {
  if (seconds <= 0) return Promise.resolve();
  return new Promise((done) => {
    let left = seconds * 1000;
    let last = performance.now();
    const tick = () => {
      if (cancelled()) return done();
      const now = performance.now();
      if (!storyClock.paused) left -= now - last;
      last = now;
      if (left <= 0) done();
      else setTimeout(tick, Math.min(left, 60));
    };
    setTimeout(tick, Math.min(left, 60));
  });
}

/**
 * Centralized Episode 1 Village voice & audio-locked subtitle player:
 * - Decodes mastered Khmer voice clips (Opus first, AAC fallback) by wave or on-demand
 * - Prevents overlapping speech (a new line cleanly cuts any previous voice take)
 * - Gently ducks village ambience under speech without fighting horror sound-vacuum drops
 * - Starts voice playback and audio-clock-synced bilingual subtitles on the exact same tick
 * - Supports HRTF close-ear spatial positioning (e.g. Presence whispering behind Sora)
 */
export class VillageVoice {
  private readonly buffers = new Map<string, AudioBuffer | null>();
  private readonly inflight = new Map<string, Promise<AudioBuffer | null>>();
  private readonly sounds = new Map<string, StaticSound>();
  private readonly lastPlayedAt = new Map<string, number>();
  private activeSound: StaticSound | null = null;
  private activeSpatial = false;
  private playToken = 0;
  private ducked = false;
  private disposed = false;

  constructor(
    private readonly game: Game,
    private readonly villageAudio: VillageAudio | null = null,
  ) {}

  /** Preloads & decodes all voice lines belonging to a story wave in bounded batches. */
  async preload(wave: VillageVoiceWave): Promise<void> {
    if (!this.game.audio || this.disposed) return;
    const assets = Object.values(VILLAGE_DIALOGUE)
      .filter(
        (line: VillageLine) =>
          line.wave === wave && line.acoustic !== "gramophone" && line.voiced !== false,
      )
      .map((line) => line.asset);
    let cursor = 0;
    const worker = async () => {
      while (!this.disposed && !this.game.scene.isDisposed) {
        const idx = cursor++;
        if (idx >= assets.length) return;
        await this.loadBuffer(assets[idx]);
      }
    };
    await Promise.allSettled(
      Array.from({ length: Math.min(PRELOAD_CONCURRENCY, assets.length) }, worker),
    );
  }

  /** Plays a single voiced village line with audio-locked bilingual subtitles. */
  async say(id: VillageLineId, options: VillageSayOptions = {}): Promise<void> {
    if (this.disposed || this.game.scene.isDisposed) return;
    const line: VillageLine = VILLAGE_DIALOGUE[id];
    if (options.yieldIfActive && this.game.subtitles.active) return;
    const nowMs = performance.now();
    if (options.cooldownSeconds && options.cooldownSeconds > 0) {
      const prev = this.lastPlayedAt.get(id);
      if (prev !== undefined && nowMs - prev < options.cooldownSeconds * 1000) return;
    }
    this.lastPlayedAt.set(id, nowMs);

    const token = ++this.playToken;
    this.stopActiveSound();

    const audio = this.game.audio;
    let sound: StaticSound | null = null;
    // A line not recorded yet has its subtitle only.
    if (audio && line.voiced !== false) {
      const buffer = await this.loadBufferWithTimeout(line.asset, FETCH_TIMEOUT_MS);
      if (token !== this.playToken || this.disposed || this.game.scene.isDisposed) return;
      if (buffer) {
        sound = await this.prepareSound(line, buffer, options);
        if (token !== this.playToken || this.disposed || this.game.scene.isDisposed) {
          if (options.position) sound?.dispose();
          return;
        }
      }
    }

    const speaker = villageSpeakerName(line.speaker, language);
    const text = language === "km" ? line.km : line.text;
    const chunks =
      line.chunks.length > 1
        ? line.chunks.map((c) => ({ text: language === "km" ? c.km : c.en, at: c.at }))
        : undefined;

    if (sound) {
      this.activeSound = sound;
      this.activeSpatial = Boolean(options.position);
      if (!this.villageAudio?.silence) {
        this.ducked = true;
        audio?.duckAmbience(0.7, 0.18);
      }
      sound.play();
    }
    const startedAt =
      sound && audio && audio.context.state === "running" ? audio.context.currentTime : null;
    const elapsed =
      startedAt !== null && audio
        ? () => (audio.context.state === "running" ? audio.context.currentTime - startedAt : null)
        : undefined;

    try {
      await this.game.subtitles.say(
        speaker,
        text,
        line.seconds,
        chunks || elapsed ? { chunks, elapsed } : undefined,
      );
    } finally {
      if (token === this.playToken) {
        if (this.ducked && !this.villageAudio?.silence) {
          this.game.audio?.duckAmbience(1, 0.45);
        }
        this.ducked = false;
      }
    }
  }

  /** Plays a conversation or multi-beat exchange with natural pauses between turns. */
  async saySequence(ids: readonly VillageLineId[], gapSeconds = 0.28): Promise<void> {
    const startToken = this.playToken + 1;
    for (let i = 0; i < ids.length; i++) {
      if (this.disposed || this.game.scene.isDisposed) return;
      if (i > 0 && this.playToken >= startToken + i) return;
      await this.say(ids[i]);
      if (i < ids.length - 1) {
        const afterToken = this.playToken;
        await waitStory(
          gapSeconds,
          () => this.disposed || this.game.scene.isDisposed || this.playToken !== afterToken,
        );
        if (this.playToken !== afterToken) return;
      }
    }
  }

  /** Stops any playing line and clears subtitles cleanly (e.g. on death, dawn, or dispose). */
  stop(hideSubtitle = false): void {
    this.playToken++;
    this.stopActiveSound();
    if (this.ducked && !this.villageAudio?.silence) {
      this.game.audio?.duckAmbience(1, 0.35);
    }
    this.ducked = false;
    if (hideSubtitle) this.game.subtitles.hide();
  }

  dispose(): void {
    this.disposed = true;
    this.stop(false);
    for (const sound of this.sounds.values()) sound.dispose();
    this.sounds.clear();
    this.buffers.clear();
    this.inflight.clear();
  }

  private stopActiveSound(): void {
    if (!this.activeSound) return;
    const prev = this.activeSound;
    const wasSpatial = this.activeSpatial;
    this.activeSound = null;
    this.activeSpatial = false;
    try {
      prev.stop();
      if (wasSpatial) prev.dispose();
    } catch {
      /* Ignore already-disposed audio node during scene teardown. */
    }
  }

  private async prepareSound(
    line: VillageLine,
    buffer: AudioBuffer,
    options: VillageSayOptions,
  ): Promise<StaticSound | null> {
    const audio = this.game.audio;
    if (!audio) return null;
    const volume =
      options.volume ??
      (line.acoustic === "whisper" ? 1.05 : line.acoustic === "phone" ? 0.96 : 0.98);
    if (options.position) {
      const sound = await audio.spatialSound(
        `village_vo_spatial_${line.id}`,
        buffer,
        "voice",
        options.position,
        {
          panning: "HRTF",
          distanceModel: "inverse",
          minDistance: 0.7,
          maxDistance: 14,
          volume,
        },
      );
      sound.spatial.update?.();
      return sound;
    }
    const cached = this.sounds.get(line.asset);
    if (cached) {
      cached.volume = volume;
      return cached;
    }
    const created = await audio.sound(`village_vo_${line.id}`, buffer, "voice", volume);
    this.sounds.set(line.asset, created);
    return created;
  }

  private async loadBuffer(asset: string): Promise<AudioBuffer | null> {
    if (this.buffers.has(asset)) return this.buffers.get(asset) ?? null;
    const pending = this.inflight.get(asset);
    if (pending) return pending;
    const audio = this.game.audio;
    if (!audio) return null;
    const urls = villageVoiceUrls(asset).map((u) => `${import.meta.env.BASE_URL}${u}`);
    const task = audio
      .load(urls)
      .catch(() => null)
      .then((buf) => {
        this.buffers.set(asset, buf);
        this.inflight.delete(asset);
        return buf;
      });
    this.inflight.set(asset, task);
    return task;
  }

  private async loadBufferWithTimeout(
    asset: string,
    timeoutMs: number,
  ): Promise<AudioBuffer | null> {
    if (this.buffers.has(asset)) return this.buffers.get(asset) ?? null;
    return Promise.race([
      this.loadBuffer(asset),
      new Promise<null>((done) => setTimeout(() => done(null), timeoutMs)),
    ]);
  }
}
