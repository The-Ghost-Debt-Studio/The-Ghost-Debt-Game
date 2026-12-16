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
  /** Yield without queueing if another line is currently speaking or queued. */
  yieldIfActive?: boolean;
  /** Cut any currently playing line and clear queued chatter (only for urgent screams/cutscenes). */
  interrupt?: boolean;
  /** Minimum seconds before the same line ID may repeat (prevents rapid click spam). */
  cooldownSeconds?: number;
  /** Override playback volume (default 0.78, or 0.92 for intimate whispers). */
  volume?: number;
  /** Advance tightly right after the spoken clip ends (for natural back-and-forth phone calls). */
  tight?: boolean;
  /** Optional story-clock delay (s) before speaking so ghost voice/SFX finishes cleanly first. */
  delaySeconds?: number;
}

interface QueuedSpeech {
  id: VillageLineId;
  options: VillageSayOptions;
  readyAtMs: number;
  resolve: () => void;
}

/** Max ms to wait for on-demand voice audio fetch/decode before showing subtitle silently. */
const FETCH_TIMEOUT_MS = 2500;
/** Bounded parallel fetches during wave preloading so mobile bandwidth stays smooth. */
const PRELOAD_CONCURRENCY = 4;
/** Natural pause (s) between back-to-back queued lines so speech never collides. */
const QUEUE_GAP_S = 0.22;
/** Cap queued exploration remarks so rapid triggers never create a long stale backlog. */
const MAX_QUEUE_LENGTH = 3;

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
  private readonly queue: QueuedSpeech[] = [];
  private activeSound: StaticSound | null = null;
  private activeId: VillageLineId | null = null;
  private cancelActive: (() => void) | null = null;
  private activeSpatial = false;
  private playToken = 0;
  private busy = false;
  private draining = false;
  private ducked = false;
  private disposed = false;
  /** Optional external guard (e.g. while Sok's gramophone plays) to prevent two voices overlapping. */
  isBlocked: () => boolean = () => false;

  constructor(
    private readonly game: Game,
    private readonly villageAudio: VillageAudio | null = null,
  ) {}

  /** True while a voice clip is loading, speaking, queued, or holding its subtitle. */
  get speaking(): boolean {
    return this.busy || this.queue.length > 0 || this.game.subtitles.active;
  }

  /** Preloads & decodes specific high-priority voice lines immediately (e.g. Neak Ta shout). */
  async preloadIds(ids: readonly VillageLineId[]): Promise<void> {
    if (!this.game.audio || this.disposed) return;
    await Promise.allSettled(
      ids
        .map((id): VillageLine => VILLAGE_DIALOGUE[id])
        .filter((line) => line && line.voiced !== false)
        .map((line) => this.loadBuffer(line.asset)),
    );
  }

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

  /**
   * Plays a single voiced village line with audio-locked bilingual subtitles.
   * By default, if another line is already playing, this line waits cleanly in a FIFO
   * queue until the current line finishes so two voices NEVER play at the same time.
   * Pass `{ interrupt: true }` only for urgent supernatural/cutscene interruptions.
   */
  say(id: VillageLineId, options: VillageSayOptions = {}): Promise<void> {
    if (this.disposed || this.game.scene.isDisposed || this.isBlocked()) return Promise.resolve();
    if (
      options.yieldIfActive &&
      (this.busy || this.queue.length > 0 || this.game.subtitles.active)
    ) {
      return Promise.resolve();
    }
    const nowMs = performance.now();
    if (options.cooldownSeconds && options.cooldownSeconds > 0) {
      const prev = this.lastPlayedAt.get(id);
      if (prev !== undefined && nowMs - prev < options.cooldownSeconds * 1000) {
        return Promise.resolve();
      }
    }
    this.lastPlayedAt.set(id, nowMs);

    if (options.interrupt) {
      this.clearQueue();
      this.playToken++;
      this.stopActiveSound();
      this.cancelActive?.();
      this.cancelActive = null;
      this.activeId = null;
      this.busy = false;
    } else {
      // Avoid duplicate queueing if the exact same line is already speaking or waiting.
      if (this.activeId === id || this.queue.some((q) => q.id === id)) {
        return Promise.resolve();
      }
      // Keep backlog bounded so rapid exploration never piles up stale chatter.
      while (this.queue.length >= MAX_QUEUE_LENGTH) {
        this.queue.shift()?.resolve();
      }
    }

    const delayMs =
      options.delaySeconds && options.delaySeconds > 0 && this.game.audio
        ? options.delaySeconds * 1000
        : 0;
    const readyAtMs = delayMs > 0 ? performance.now() + delayMs : 0;

    return new Promise<void>((resolve) => {
      this.queue.push({ id, options, readyAtMs, resolve });
      if (!this.draining) void this.drainQueue();
    });
  }

  private async drainQueue(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      let playedAny = false;
      while (this.queue.length > 0 && !this.disposed && !this.game.scene.isDisposed) {
        const entry = this.queue.shift()!;
        if (this.isBlocked()) {
          entry.resolve();
          continue;
        }
        const remainingDelay =
          entry.readyAtMs > 0 ? (entry.readyAtMs - performance.now()) / 1000 : 0;
        if (remainingDelay > 0) {
          const waitToken = this.playToken;
          await waitStory(
            remainingDelay,
            () =>
              this.disposed ||
              this.game.scene.isDisposed ||
              this.isBlocked() ||
              this.playToken !== waitToken,
          );
          if (
            this.disposed ||
            this.game.scene.isDisposed ||
            this.isBlocked() ||
            this.playToken !== waitToken
          ) {
            entry.resolve();
            continue;
          }
        } else if (playedAny && !entry.options.interrupt && !entry.options.tight) {
          const gapToken = this.playToken;
          await waitStory(
            QUEUE_GAP_S,
            () =>
              this.disposed ||
              this.game.scene.isDisposed ||
              this.isBlocked() ||
              this.playToken !== gapToken,
          );
          if (
            this.disposed ||
            this.game.scene.isDisposed ||
            this.isBlocked() ||
            this.playToken !== gapToken
          ) {
            entry.resolve();
            continue;
          }
        }
        try {
          await this.playOne(entry.id, entry.options);
          playedAny = true;
        } finally {
          entry.resolve();
        }
      }
    } finally {
      this.draining = false;
      if (this.queue.length > 0 && !this.disposed && !this.game.scene.isDisposed) {
        void this.drainQueue();
      }
    }
  }

  private async playOne(id: VillageLineId, options: VillageSayOptions): Promise<void> {
    if (this.disposed || this.game.scene.isDisposed || this.isBlocked()) return;
    const line: VillageLine = VILLAGE_DIALOGUE[id];
    const token = ++this.playToken;
    this.busy = true;
    this.activeId = id;
    this.stopActiveSound();

    const audio = this.game.audio;
    let sound: StaticSound | null = null;
    // A line not recorded yet has its subtitle only.
    if (audio && line.voiced !== false) {
      const buffer = await this.loadBufferWithTimeout(line.asset, FETCH_TIMEOUT_MS);
      if (
        token !== this.playToken ||
        this.disposed ||
        this.game.scene.isDisposed ||
        this.isBlocked()
      ) {
        if (token === this.playToken) {
          this.busy = false;
          this.activeId = null;
        }
        return;
      }
      if (buffer) {
        sound = await this.prepareSound(line, buffer, options);
        if (
          token !== this.playToken ||
          this.disposed ||
          this.game.scene.isDisposed ||
          this.isBlocked()
        ) {
          if (options.position) sound?.dispose();
          if (token === this.playToken) {
            this.busy = false;
            this.activeId = null;
          }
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
      this.stopActiveSound();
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

    const holdSeconds = sound
      ? options.tight
        ? Math.min(line.seconds, Math.max(0.8, line.clip + 0.16))
        : Math.min(line.seconds, Math.max(1.4, line.clip + 0.32))
      : line.seconds;
    const cancelled = new Promise<void>((resolve) => {
      this.cancelActive = resolve;
    });
    try {
      await Promise.race([
        this.game.subtitles.say(
          speaker,
          text,
          holdSeconds,
          chunks || elapsed ? { chunks, elapsed } : undefined,
        ),
        cancelled,
      ]);
    } finally {
      if (token === this.playToken) {
        this.cancelActive = null;
        this.stopActiveSound();
        this.busy = false;
        this.activeId = null;
        if (this.ducked && !this.villageAudio?.silence) {
          this.game.audio?.duckAmbience(1, 0.45);
        }
        this.ducked = false;
      }
    }
  }

  /** Plays a conversation or multi-beat exchange with natural pauses between turns. */
  async saySequence(ids: readonly VillageLineId[], gapSeconds = 0.28): Promise<void> {
    for (let i = 0; i < ids.length; i++) {
      if (this.disposed || this.game.scene.isDisposed) return;
      const before = this.playToken;
      await this.say(ids[i], i === 0 ? { interrupt: true } : {});
      if (this.disposed || this.game.scene.isDisposed) return;
      if (this.playToken > before + 1) return;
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

  /** Stops any playing line, clears queued lines, and optionally hides subtitles cleanly. */
  stop(hideSubtitle = false): void {
    this.clearQueue();
    this.playToken++;
    this.cancelActive?.();
    this.cancelActive = null;
    this.busy = false;
    this.activeId = null;
    this.stopActiveSound();
    if (this.ducked && !this.villageAudio?.silence) {
      this.game.audio?.duckAmbience(1, 0.35);
    }
    this.ducked = false;
    if (hideSubtitle) this.game.subtitles.hide();
  }

  private clearQueue(): void {
    while (this.queue.length > 0) {
      this.queue.shift()?.resolve();
    }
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
      (line.acoustic === "supernatural"
        ? 1.28
        : line.acoustic === "whisper"
          ? 1.14
          : line.acoustic === "phone"
            ? 0.88
            : 0.82);
    if (options.position) {
      const isSupernatural = line.acoustic === "supernatural";
      const isWhisper = line.acoustic === "whisper";
      const sound = await audio.spatialSound(
        `village_vo_spatial_${line.id}`,
        buffer,
        "voice",
        options.position,
        {
          panning: "HRTF",
          distanceModel: "inverse",
          minDistance: isSupernatural ? 6.5 : isWhisper ? 4.0 : 2.2,
          maxDistance: isSupernatural ? 34 : 22,
          rolloffFactor: isSupernatural ? 0.55 : 0.72,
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
