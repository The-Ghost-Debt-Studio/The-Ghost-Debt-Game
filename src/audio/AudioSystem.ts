import { CreateAudioEngineAsync } from "@babylonjs/core/AudioV2/webAudio/webAudioEngine";
import type { AudioEngineV2 } from "@babylonjs/core/AudioV2/abstractAudio/audioEngineV2";
import type { AudioBus } from "@babylonjs/core/AudioV2/abstractAudio/audioBus";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { StreamingSound } from "@babylonjs/core/AudioV2/abstractAudio/streamingSound";
import type { Node } from "@babylonjs/core/node";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { SPACES, impulseResponse, type AcousticSpace } from "./acoustics";
import { seededRandom } from "./synth";

/**
 * The mix buses (Technical Design Document, section 12; Audio Design Document,
 * section 2). "room" is the ambience of the space the listener is in (rain on
 * the roof overhead, drips through the boards): unlike "ambience", which is
 * the open air outside, walls do not muffle it.
 */
export type BusName = "ambience" | "room" | "sfx" | "threat" | "voice" | "music" | "ui";

/**
 * Threats use HRTF panning: the player must be able to place them by ear
 * alone ("sound tells the truth"). Minor effects use cheaper equal-power
 * panning. Ambience, music and UI are not positioned.
 */
export const PANNING: Record<BusName, "HRTF" | "equalpower" | null> = {
  threat: "HRTF",
  voice: "HRTF",
  sfx: "equalpower",
  ambience: null,
  room: null,
  music: null,
  ui: null,
};

export interface SpatialOptions {
  /** Overrides the bus's panning model (the S4 pointing test compares both). */
  panning?: "HRTF" | "equalpower";
  /** Attenuation curve: "linear" hits true 0 at maxDistance; "inverse" carries further. */
  distanceModel?: "inverse" | "linear" | "exponential";
  /** Rolloff rate for distance attenuation (default 1). */
  rolloffFactor?: number;
  /** Full volume within this distance, in metres. */
  minDistance?: number;
  maxDistance?: number;
  loop?: boolean;
  volume?: number;
  /** Plays through this bus instead of the named one (a `muffledBus`). */
  outBus?: AudioBus;
}

/** A bus of its own for one source in the world that walls can come between. */
export interface MuffledBus {
  bus: AudioBus;
  /** 0 with nothing in the way, 1 behind a wall and a shut door. */
  setWall(amount: number): void;
}

/**
 * Default mix bus trims: keep continuous background beds (ambience, room, music)
 * calm and non-fatiguing while letting dialogue (`voice`) and haunted scares
 * (`threat`) cut through with crisp, unmuted impact under the master limiter.
 */
export const BUS_DEFAULTS: Record<BusName, number> = {
  ambience: 0.52,
  room: 0.54,
  music: 0.68,
  sfx: 0.74,
  voice: 0.82,
  ui: 0.78,
  threat: 1.08,
};

/** Combines independent ambience ducking sources without one clobbering another. */
export function composeDuckFactor(factors: Iterable<number>): number {
  let lowest = 1;
  for (const f of factors) {
    if (Number.isFinite(f)) lowest = Math.min(lowest, f);
  }
  return Math.max(0.02, Math.min(1, lowest));
}

/**
 * Buses sent into the space's reverb, and how much.
 * Open-air field recordings on `ambience` stay dry so real outdoor acoustics are never
 * smeared into noisy wash; `sfx`, `threat`, and `voice` get crisp, restrained spatial glue.
 */
const REVERB_SENDS: Partial<Record<BusName, number>> = {
  sfx: 0.52,
  threat: 0.62,
  voice: 0.45,
};

/**
 * The master limiter: a fast compressor just under full scale with its automatic
 * make-up gain taken back off, so everything below the threshold passes at
 * exactly the level it had before (Episodes 1 and 3 sound as they did) and only
 * the stacked peaks of a scare are held down, to about -3 dBFS.
 */
export const LIMITER = { threshold: -4, knee: 0, ratio: 20, attack: 0.002, release: 0.12 };

/**
 * The gain, in dB, a DynamicsCompressorNode adds after compressing (Web Audio
 * API 1.1, "Computing the makeup gain"): the curve's output for a full-scale
 * input, inverted and raised to 0.6. Exact for a hard knee.
 */
export function compressorMakeupDb(threshold: number, ratio: number): number {
  const fullRange = threshold + (0 - threshold) / ratio;
  return -0.6 * fullRange;
}

/** The level, dBFS, the limiter lets out for an input `db` dBFS (make-up gain removed). */
export function limiterOutputDb(db: number, limiter = LIMITER): number {
  return db <= limiter.threshold
    ? db
    : limiter.threshold + (db - limiter.threshold) / limiter.ratio;
}

/** The Web Audio nodes behind `setSpace`: reverb sends, wall muffling and pre-scare ducking. */
interface Acoustics {
  send: GainNode;
  out: AudioNode;
  occlusion: BiquadFilterNode;
  occlusionGain: GainNode;
  ambienceDuck: GainNode;
  roomDuck: GainNode | null;
}

/**
 * The game's audio: Babylon's Audio Engine v2 with the mix buses, a listener
 * on the camera and helpers for positioned sounds. Browsers start audio only
 * after a click or key press, so call `unlock` from one.
 */
export class AudioSystem {
  private space: AcousticSpace | null = null;
  private reverb: { convolver: ConvolverNode; gain: GainNode } | null = null;
  private readonly impulses = new Map<AcousticSpace, AudioBuffer>();
  private readonly bufferCache = new Map<string, Promise<AudioBuffer | null>>();
  private readonly duckChannels = new Map<string, number>();
  private unlockInflight: Promise<void> | null = null;
  private visibilityGain: GainNode | null = null;
  private wasRunningBeforeHide = false;

  private constructor(
    readonly engine: AudioEngineV2,
    readonly buses: Record<BusName, AudioBus>,
    readonly context: BaseAudioContext,
    private readonly acoustics: Acoustics | null,
    /** The last node before the speakers, after the master limiter (for meters). */
    readonly master: AudioNode | null = null,
    visibilityGain: GainNode | null = null,
  ) {
    this.visibilityGain = visibilityGain;
  }

  /**
   * @param audioContext an `OfflineAudioContext` renders silently to a buffer
   * (S4 uses it to check panning without anyone listening)
   */
  static async create(
    audioContext?: BaseAudioContext,
    { hideUnmuteButton = false } = {},
  ): Promise<AudioSystem> {
    const engine = await CreateAudioEngineAsync({
      ...(audioContext ? { audioContext: audioContext as AudioContext } : {}),
      listenerEnabled: true,
      // The game unlocks sound with its own "Press Enter to begin".
      disableDefaultUI: hideUnmuteButton,
    });
    const names: BusName[] = ["ambience", "room", "sfx", "threat", "voice", "music", "ui"];
    const buses = Object.fromEntries(
      await Promise.all(names.map(async (n) => [n, await engine.createBusAsync(n)] as const)),
    ) as Record<BusName, AudioBus>;
    for (const name of names) buses[name].volume = BUS_DEFAULTS[name];
    const context = (engine as unknown as { _audioContext: BaseAudioContext })._audioContext;
    const limited = AudioSystem.limit(engine, context);
    const acoustics = AudioSystem.wire(engine, buses, context);
    const sys = new AudioSystem(
      engine,
      buses,
      context,
      acoustics,
      limited?.master ?? null,
      limited?.visibility ?? null,
    );
    if (!audioContext && typeof window !== "undefined") {
      const resumeOnGesture = () => {
        const state = context.state as string;
        if (state === "suspended" || state === "interrupted") {
          void sys.unlock().catch(() => undefined);
        }
      };
      window.addEventListener("pointerdown", resumeOnGesture, { passive: true });
      window.addEventListener("keydown", resumeOnGesture, { passive: true });
      // A touch only counts as a gesture that may start sound when it lifts (iOS).
      window.addEventListener("pointerup", resumeOnGesture, { passive: true });
      window.addEventListener("touchend", resumeOnGesture, { passive: true });
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", () => sys.handleVisibilityChange());
      }
    }
    return sys;
  }

  /**
   * Smoothly mutes and pauses audio when the player switches tabs, and restores
   * it cleanly when they return so background loops never drone out of focus.
   */
  private handleVisibilityChange(): void {
    if (typeof document === "undefined") return;
    const ctx = this.context as AudioContext;
    const hidden = document.hidden;
    const vis = this.visibilityGain;
    if (vis) {
      const now = this.context.currentTime;
      vis.gain.cancelScheduledValues(now);
      vis.gain.setTargetAtTime(hidden ? 0 : 1, now, hidden ? 0.03 : 0.08);
    }
    if (hidden) {
      this.wasRunningBeforeHide = ctx.state === "running";
      if (this.wasRunningBeforeHide && typeof ctx.suspend === "function") {
        void ctx.suspend().catch(() => undefined);
      }
    } else if (this.wasRunningBeforeHide && typeof ctx.resume === "function") {
      this.wasRunningBeforeHide = false;
      void ctx.resume().catch(() => undefined);
    }
  }

  /**
   * Puts the master limiter between Babylon's main output and the speakers. Left
   * out, and the mix runs as before, if the graph is not the plain Web Audio one.
   */
  private static limit(
    engine: AudioEngineV2,
    context: BaseAudioContext,
  ): { master: AudioNode; visibility: GainNode } | null {
    const mainOut = (engine as unknown as { mainOut?: { _inNode?: AudioNode | null } }).mainOut;
    const out = mainOut?._inNode;
    if (!out || typeof context.createDynamicsCompressor !== "function") return null;
    try {
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = LIMITER.threshold;
      limiter.knee.value = LIMITER.knee;
      limiter.ratio.value = LIMITER.ratio;
      limiter.attack.value = LIMITER.attack;
      limiter.release.value = LIMITER.release;
      const trim = context.createGain();
      trim.gain.value = 10 ** (-compressorMakeupDb(LIMITER.threshold, LIMITER.ratio) / 20);
      const visibility = context.createGain();
      visibility.gain.value = 1;
      const destination =
        (engine as unknown as { _audioDestination?: AudioNode })._audioDestination ??
        context.destination;
      out.disconnect();
      out.connect(limiter).connect(trim).connect(visibility).connect(destination);
      return { master: trim, visibility };
    } catch (error) {
      console.warn("[AudioSystem] no master limiter", error);
      return null;
    }
  }

  /**
   * Adds the acoustics to Babylon's bus graph: the ambience bus is re-routed
   * through a low-pass (walls between the listener and the open air), and the
   * buses in REVERB_SENDS feed one reverb send. Null, and the mix stays dry,
   * if the graph is not the plain Web Audio one this expects.
   */
  private static wire(
    engine: AudioEngineV2,
    buses: Record<BusName, AudioBus>,
    context: BaseAudioContext,
  ): Acoustics | null {
    const node = (n: unknown) =>
      (n as { _inNode?: AudioNode | null; _outNode?: AudioNode | null }) ?? {};
    const out = node(engine.defaultMainBus)._inNode;
    const ambience = node(buses.ambience)._outNode;
    if (!out || !ambience) return null;
    try {
      const occlusion = context.createBiquadFilter();
      occlusion.type = "lowpass";
      occlusion.frequency.value = 20000;
      occlusion.Q.value = 0.5;
      const occlusionGain = context.createGain();
      const ambienceDuck = context.createGain();
      ambience.disconnect(out);
      ambience.connect(occlusion).connect(occlusionGain).connect(ambienceDuck).connect(out);
      const roomNode = node(buses.room)._outNode;
      let roomDuck: GainNode | null = null;
      if (roomNode) {
        roomDuck = context.createGain();
        roomNode.disconnect(out);
        roomNode.connect(roomDuck).connect(out);
      }
      const send = context.createGain();
      for (const [name, level] of Object.entries(REVERB_SENDS) as [BusName, number][]) {
        const tap = context.createGain();
        tap.gain.value = level;
        const from = name === "ambience" ? ambienceDuck : node(buses[name])._outNode;
        from?.connect(tap).connect(send);
      }
      return { send, out, occlusion, occlusionGain, ambienceDuck, roomDuck };
    } catch (error) {
      console.warn("[AudioSystem] no acoustics", error);
      return null;
    }
  }

  /**
   * Pre-computes convolution impulse responses for `names` asynchronously with yields between
   * spaces so walking into a new room never stalls the main thread for ~160 ms on first entry.
   */
  async prewarmSpaces(names: readonly AcousticSpace[]): Promise<void> {
    if (!this.acoustics) return;
    const context = this.context;
    const rate = context.sampleRate;
    for (const name of names) {
      if (this.impulses.has(name)) continue;
      await new Promise<void>((r) => setTimeout(r, 0));
      if (this.impulses.has(name)) continue;
      const space = SPACES[name];
      const [left, right] = impulseResponse(rate, seededRandom(name.length * 7919 + 3), space);
      const impulse = context.createBuffer(2, left.length, rate);
      impulse.copyToChannel(left as Float32Array<ArrayBuffer>, 0);
      impulse.copyToChannel(right as Float32Array<ArrayBuffer>, 1);
      this.impulses.set(name, impulse);
    }
  }

  /**
   * Moves the listener into `name`: its reverb fades in as the last one fades
   * out, and the walls close round (or open from) the outdoor ambience, over
   * `fade` seconds (the Audio Design Document crossfades zones over 2–3 s).
   */
  setSpace(name: AcousticSpace, fade = 2.5): void {
    const acoustics = this.acoustics;
    if (!acoustics || name === this.space) return;
    this.space = name;
    const space = SPACES[name];
    const context = this.context;
    const now = context.currentTime;
    const tau = Math.max(0.01, fade / 3);
    acoustics.occlusion.frequency.setTargetAtTime(space.occlusion[0], now, tau);
    acoustics.occlusionGain.gain.setTargetAtTime(space.occlusion[1], now, tau);
    let impulse = this.impulses.get(name);
    if (!impulse) {
      const rate = context.sampleRate;
      const [left, right] = impulseResponse(rate, seededRandom(name.length * 7919 + 3), space);
      impulse = context.createBuffer(2, left.length, rate);
      impulse.copyToChannel(left as Float32Array<ArrayBuffer>, 0);
      impulse.copyToChannel(right as Float32Array<ArrayBuffer>, 1);
      this.impulses.set(name, impulse);
    }
    const convolver = context.createConvolver();
    convolver.buffer = impulse;
    const gain = context.createGain();
    gain.gain.value = 0;
    acoustics.send.connect(convolver).connect(gain).connect(acoustics.out);
    gain.gain.setTargetAtTime(space.wet, now, tau);
    const old = this.reverb;
    this.reverb = { convolver, gain };
    if (old) {
      old.gain.gain.setTargetAtTime(0, now, tau);
      setTimeout(() => {
        try {
          acoustics.send.disconnect(old.convolver);
        } catch {
          // Already disconnected during cleanup or rapid transition.
        }
        try {
          old.gain.disconnect();
        } catch {
          // Already disconnected.
        }
      }, fade * 2000);
    }
  }

  /** The space the listener is in, once `setSpace` has been called. */
  get currentSpace(): AcousticSpace | null {
    return this.space;
  }

  /**
   * Sets a named ducking channel on the open-air ambience and room beds together
   * (e.g. `"voice"` under dialogue, `"vacuum"` before a major scare). Multiple
   * callers compose cleanly via the lowest active factor so releasing one never
   * cancels another. Pass `factor = 1` to release `key`.
   */
  setAmbienceDuck(key: string, factor: number, fade = 0.6): void {
    const clamped = Math.max(0.02, Math.min(1, factor));
    if (clamped >= 0.999) this.duckChannels.delete(key);
    else this.duckChannels.set(key, clamped);
    const acoustics = this.acoustics;
    if (!acoustics) return;
    const effective = composeDuckFactor(this.duckChannels.values());
    const now = this.context.currentTime;
    const tau = Math.max(0.015, fade / 3);
    acoustics.ambienceDuck.gain.setTargetAtTime(effective, now, tau);
    acoustics.roomDuck?.gain.setTargetAtTime(effective, now, tau);
  }

  /**
   * Ducks the open-air ambience and room bed together (e.g. under dialogue or a
   * brief vacuum of near-silence before a scare), then restores with `factor = 1`.
   */
  duckAmbience(factor: number, fade = 0.6): void {
    this.setAmbienceDuck("default", factor, fade);
  }

  async unlock(): Promise<void> {
    if (this.unlockInflight) return this.unlockInflight;
    this.unlockInflight = (async () => {
      try {
        await this.engine.unlockAsync();
        const ctx = this.context as AudioContext;
        const state = ctx.state as string;
        if (
          (state === "suspended" || state === "interrupted") &&
          typeof ctx.resume === "function"
        ) {
          await ctx.resume();
        }
      } finally {
        this.unlockInflight = null;
      }
    })();
    return this.unlockInflight;
  }

  /** The listener follows this node (the player's camera): position and turn. */
  attachListener(node: Node): void {
    this.engine.listener.attach(node);
  }

  /** Wraps mono samples (or one array per channel) in an audio buffer for this engine. */
  buffer(samples: Float32Array | Float32Array[], sampleRate: number): AudioBuffer {
    const channels = Array.isArray(samples) ? samples : [samples];
    const buffer = this.context.createBuffer(channels.length, channels[0].length, sampleRate);
    channels.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    return buffer;
  }

  /**
   * Fetches and decodes the first of `urls` this browser can play (Opus first,
   * AAC as the fallback), deduplicating repeat or concurrent loads in memory.
   * Null if none loads.
   */
  async load(urls: string[]): Promise<AudioBuffer | null> {
    const key = urls.join("|");
    const cached = this.bufferCache.get(key);
    if (cached) return cached;
    const pending = (async () => {
      for (const url of urls) {
        try {
          const response = await fetch(url);
          if (!response.ok) continue;
          return await this.context.decodeAudioData(await response.arrayBuffer());
        } catch {
          // Not playable here: try the next format.
        }
      }
      this.bufferCache.delete(key);
      return null;
    })();
    this.bufferCache.set(key, pending);
    return pending;
  }

  /** A sound heard from the listener's own position (Sora's feet, her hands). */
  async sound(name: string, buffer: AudioBuffer, bus: BusName, volume = 1): Promise<StaticSound> {
    return this.engine.createSoundAsync(name, buffer, { outBus: this.buses[bus], volume });
  }

  /** A sound placed in the world on `bus`, panned the way that bus requires. */
  async spatialSound(
    name: string,
    buffer: AudioBuffer,
    bus: BusName,
    position: Vector3,
    options: SpatialOptions = {},
  ): Promise<StaticSound> {
    return this.engine.createSoundAsync(name, buffer, this.spatialOptions(bus, position, options));
  }

  /**
   * Like `spatialSound`, but streamed from a file as it plays (long ambience and
   * music, Audio Design Document 10). `urls` lists the formats in order of
   * preference; the browser plays the first it supports.
   */
  async spatialStream(
    name: string,
    urls: string[],
    bus: BusName,
    position: Vector3,
    options: SpatialOptions = {},
  ): Promise<StreamingSound> {
    return this.engine.createStreamingSoundAsync(
      name,
      urls,
      this.spatialOptions(bus, position, options),
    );
  }

  /** A long bed streamed from a file and heard everywhere, not placed (Opus first, AAC after). */
  async stream(
    name: string,
    urls: string[],
    bus: BusName,
    { loop = true, volume = 1 }: { loop?: boolean; volume?: number } = {},
  ): Promise<StreamingSound> {
    return this.engine.createStreamingSoundAsync(name, urls, {
      outBus: this.buses[bus],
      loop,
      volume,
    });
  }

  /**
   * A bus feeding `into` through a low-pass, for a source the player can walk away from
   * into another room. Without the plain Web Audio graph walls only make it quieter.
   */
  async muffledBus(name: string, into: BusName): Promise<MuffledBus> {
    const bus = await this.engine.createBusAsync(name, { outBus: this.buses[into] });
    const out = (bus as unknown as { _outNode?: AudioNode | null })._outNode;
    const target = (this.buses[into] as unknown as { _inNode?: AudioNode | null })._inNode;
    const quieter = (amount: number) => 1 - 0.5 * amount;
    if (!out || !target || typeof this.context.createBiquadFilter !== "function")
      return { bus, setWall: (amount) => (bus.volume = quieter(amount)) };
    const filter = this.context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 18000;
    const gain = this.context.createGain();
    out.disconnect(target);
    out.connect(filter).connect(gain).connect(target);
    let last = 0;
    return {
      bus,
      setWall: (amount) => {
        if (Math.abs(amount - last) < 0.001) return;
        last = amount;
        const now = this.context.currentTime;
        filter.frequency.setTargetAtTime(18000 * (700 / 18000) ** amount, now, 0.12);
        gain.gain.setTargetAtTime(quieter(amount), now, 0.12);
      },
    };
  }

  private spatialOptions(bus: BusName, position: Vector3, options: SpatialOptions) {
    return {
      outBus: options.outBus ?? this.buses[bus],
      spatialEnabled: true,
      spatialPanningModel: options.panning ?? PANNING[bus] ?? "equalpower",
      spatialPosition: position.clone(),
      spatialDistanceModel: options.distanceModel ?? ("inverse" as const),
      spatialMinDistance: options.minDistance ?? 1,
      spatialMaxDistance: options.maxDistance ?? 40,
      spatialRolloffFactor: options.rolloffFactor ?? 1,
      loop: options.loop ?? false,
      volume: options.volume ?? 1,
    };
  }
}
