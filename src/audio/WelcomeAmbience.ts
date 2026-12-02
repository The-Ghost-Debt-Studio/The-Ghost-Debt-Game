/** How loud the title music sits by default (it is mastered to -20 LUFS). */
const LEVEL = 0.75;
/** Default time constant (seconds) when fading the music in. */
const FADE_IN = 1.2;
/** Default seconds the music takes to fade away on disposal. */
const FADE_OUT = 1.2;

export interface WelcomeAmbienceOptions {
  /** Target music gain while active (default 0.75). */
  level?: number;
  /** Time constant in seconds for fading in (default 1.2). */
  fadeIn?: number;
  /** Duration in seconds for fading out on disposal (default 1.2). */
  fadeOut?: number;
}

/** The title music's URL: Opus where the browser plays it, AAC otherwise. */
export function welcomeMusicUrl(probe: Pick<HTMLMediaElement, "canPlayType">): string {
  const base = `${import.meta.env.BASE_URL}assets/ui/mus_welcome_music_box`;
  return probe.canPlayType('audio/ogg; codecs="opus"') ? `${base}.ogg` : `${base}.m4a`;
}

/**
 * The welcome screen's music box theme, streamed and looped (the file's end is crossfaded
 * into its start, tools/audio/make-welcome-music.sh). Shared by the title screen, the
 * Listen Carefully threshold, and the Pause menu: fades in gently, mutes and pauses while
 * hidden or switched off, and fades away cleanly on disposal.
 */
export class WelcomeAmbience {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: HTMLAudioElement | null = null;
  private disposed = false;
  private visible = true;
  private readonly level: number;
  private readonly fadeIn: number;
  private readonly fadeOut: number;

  constructor(
    private enabled: boolean,
    private readonly createContext = () => new AudioContext(),
    private readonly createAudio = () => new Audio(),
    options: WelcomeAmbienceOptions = {},
  ) {
    this.level = options.level ?? LEVEL;
    this.fadeIn = options.fadeIn ?? FADE_IN;
    this.fadeOut = options.fadeOut ?? FADE_OUT;
  }

  get started(): boolean {
    return !this.disposed && this.context?.state === "running" && this.music?.paused === false;
  }

  /**
   * Starts the music. Browsers that hold sound back until the player interacts refuse it
   * (false); call it again from a click, tap or key press, which they allow.
   */
  async unlock(): Promise<boolean> {
    if (this.disposed || !this.enabled || !this.visible) return false;
    try {
      if (!this.context) this.build();
      const context = this.context!;
      // Asked for inside the gesture itself: some browsers allow playback only there.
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
      // The game remains playable when a browser or output device denies audio.
      return false;
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.updateGain();
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.updateGain();
  }

  private updateGain(): void {
    const { context, master, music } = this;
    if (!context || !master || !music || this.disposed) return;
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    // Hide/mute at once and hold the music where it was; fade gently back in.
    if (!this.enabled || !this.visible) {
      master.gain.setValueAtTime(0, now);
      music.pause();
    } else {
      master.gain.setTargetAtTime(this.level, now, this.fadeIn);
      if (music.paused) music.play().catch(() => undefined);
    }
  }

  private build(): void {
    const context = this.createContext();
    this.context = context;
    const music = this.createAudio();
    this.music = music;
    music.src = welcomeMusicUrl(music);
    music.loop = true;
    music.preload = "metadata";
    const master = context.createGain();
    this.master = master;
    master.gain.value = 0;
    context.createMediaElementSource(music).connect(master).connect(context.destination);
  }

  /** Fade away before gameplay and release the menu's entire audio graph. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const { context, master, music } = this;
    if (!context) return;
    const now = context.currentTime;
    master?.gain.cancelScheduledValues(now);
    master?.gain.setValueAtTime(master.gain.value, now);
    master?.gain.linearRampToValueAtTime(0, now + this.fadeOut);
    this.context = null;
    this.master = null;
    this.music = null;
    setTimeout(
      () => {
        music?.pause();
        music?.removeAttribute("src");
        music?.load();
        void context.close().catch(() => undefined);
      },
      this.fadeOut * 1000 + 60,
    );
  }
}
