/** How loud the loading bed sits (mastered around -18 dB mean for clean atmospheric presence). */
const LEVEL = 0.64;
/** Time constant (seconds) of the fade in: slow, so a quick cached load barely hears it. */
const FADE_IN = 1.6;
/** Seconds the bed takes to fade away when loading ends. */
const FADE_OUT = 1.1;

/** The loading music's URL: Opus where the browser plays it, AAC otherwise. */
export function loadingMusicUrl(probe: Pick<HTMLMediaElement, "canPlayType">): string {
  const base = `${import.meta.env.BASE_URL}assets/ui/mus_loading_dread`;
  return probe.canPlayType('audio/ogg; codecs="opus"') ? `${base}.ogg` : `${base}.m4a`;
}

/**
 * "The Long Wait": the loading screen's dread bed (tools/audio/make-loading-music.mjs),
 * streamed and looped, plus a synthesised match strike for the lamp. Its own small audio
 * context, like the title music, so it plays before the game's AudioSystem exists. Fades in
 * slowly, holds while the tab is hidden, and fades out as the loading screen leaves; the
 * title music fading out over the same second makes the hand-off a crossfade.
 */
export class LoadingAmbience {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: HTMLAudioElement | null = null;
  private strikeBuffer: AudioBuffer | null = null;
  private disposed = false;
  private visible = true;

  constructor(
    private readonly enabled: boolean,
    private readonly createContext = () => new AudioContext(),
    private readonly createAudio = () => new Audio(),
  ) {}

  get started(): boolean {
    return !this.disposed && this.context?.state === "running" && this.music?.paused === false;
  }

  /**
   * Starts the bed. Call it inside the click that began loading when there is one; browsers
   * that refuse sound without a gesture get another try at the next click, tap or key press.
   */
  async unlock(): Promise<boolean> {
    if (this.disposed || !this.enabled || !this.visible) return false;
    try {
      if (!this.context) this.build();
      const context = this.context!;
      const playing = this.music!.play().then(
        () => true,
        () => false,
      );
      await context.resume();
      const played = await playing;
      if (this.disposed || this.context !== context) return false;
      this.updateGain();
      return played && this.started;
    } catch {
      // Loading carries on in silence when a browser or output device denies audio.
      return false;
    }
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.updateGain();
  }

  /** A match struck against the lamp: a dry scratch, then the flare catching. */
  strike(): void {
    const context = this.context;
    if (this.disposed || !this.enabled || !context || context.state !== "running") return;
    this.strikeBuffer ??= matchStrike(context);
    const source = context.createBufferSource();
    source.buffer = this.strikeBuffer;
    source.playbackRate.value = 0.92 + Math.random() * 0.16;
    const gain = context.createGain();
    gain.gain.value = 0.32;
    source.connect(gain).connect(context.destination);
    source.start();
  }

  private updateGain(): void {
    const { context, master, music } = this;
    if (!context || !master || !music || this.disposed) return;
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    if (!this.enabled || !this.visible) {
      master.gain.setValueAtTime(0, now);
      music.pause();
    } else {
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.setTargetAtTime(LEVEL, now, FADE_IN);
      if (music.paused) music.play().catch(() => undefined);
    }
  }

  private build(): void {
    const context = this.createContext();
    this.context = context;
    const music = this.createAudio();
    this.music = music;
    music.src = loadingMusicUrl(music);
    music.loop = true;
    music.preload = "auto";
    const master = context.createGain();
    this.master = master;
    master.gain.value = 0;
    context.createMediaElementSource(music).connect(master).connect(context.destination);
  }

  /** Fades the bed away and releases its audio graph. */
  dispose(fadeOut = FADE_OUT): void {
    if (this.disposed) return;
    this.disposed = true;
    const { context, master, music } = this;
    this.context = null;
    this.master = null;
    this.music = null;
    if (!context) return;
    const now = context.currentTime;
    master?.gain.cancelScheduledValues(now);
    master?.gain.setValueAtTime(master.gain.value, now);
    master?.gain.linearRampToValueAtTime(0, now + fadeOut);
    setTimeout(
      () => {
        music?.pause();
        music?.removeAttribute("src");
        music?.load();
        void context.close().catch(() => undefined);
      },
      fadeOut * 1000 + 60,
    );
  }
}

/** Renders the match strike: band-passed scratch noise, then a soft low "fwoomp" of flame. */
function matchStrike(context: BaseAudioContext): AudioBuffer {
  const rate = context.sampleRate;
  const length = Math.floor(rate * 0.7);
  const buffer = context.createBuffer(1, length, rate);
  const data = buffer.getChannelData(0);
  // Two simple state-variable filters: a bright one for the scratch, a dark one for the flare.
  let lowA = 0;
  let bandA = 0;
  let lowB = 0;
  let bandB = 0;
  const fA = 2 * Math.sin((Math.PI * 3200) / rate);
  const fB = 2 * Math.sin((Math.PI * 520) / rate);
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    const noise = Math.random() * 2 - 1;
    lowA += fA * bandA;
    bandA += fA * (noise - lowA - 0.5 * bandA);
    lowB += fB * bandB;
    bandB += fB * (noise - lowB - 0.9 * bandB);
    // The scratch: a few grainy bursts in the first 90 ms.
    const grain = t < 0.09 ? (0.6 + 0.4 * Math.sin(t * 420)) * Math.min(1, t / 0.004) : 0;
    const scratch = bandA * grain * Math.exp(-t / 0.05);
    // The flare swells in just after and dies away.
    const ft = Math.max(0, t - 0.06);
    const flare = lowB * Math.min(1, ft / 0.03) * Math.exp(-ft / 0.18) * (t > 0.06 ? 1 : 0);
    data[i] = Math.tanh(scratch * 1.6 + flare * 2.2) * 0.8;
  }
  return buffer;
}
