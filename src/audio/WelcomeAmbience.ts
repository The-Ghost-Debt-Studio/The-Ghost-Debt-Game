/** How loud the title music sits (it is mastered to -20 LUFS). */
const LEVEL = 0.75;
/** Seconds the music takes to fade away when the game starts. */
const FADE_OUT = 1.2;

/** The title music's URL: Opus where the browser plays it, AAC otherwise. */
export function welcomeMusicUrl(probe: Pick<HTMLMediaElement, "canPlayType">): string {
  const base = `${import.meta.env.BASE_URL}assets/ui/mus_welcome_music_box`;
  return probe.canPlayType('audio/ogg; codecs="opus"') ? `${base}.ogg` : `${base}.m4a`;
}

/**
 * The title music: a creepy music box, streamed and looped (the file's end is crossfaded
 * into its start, tools/audio/make-welcome-music.sh). On by default: it fades in as soon as
 * the browser allows sound, mutes and pauses while hidden or switched off, and fades away
 * when the game starts.
 */
export class WelcomeAmbience {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: HTMLAudioElement | null = null;
  private disposed = false;
  private visible = true;

  constructor(
    private enabled: boolean,
    private readonly createContext = () => new AudioContext(),
    private readonly createAudio = () => new Audio(),
  ) {}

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
      master.gain.setTargetAtTime(LEVEL, now, 1.2);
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
    master?.gain.linearRampToValueAtTime(0, now + FADE_OUT);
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
      FADE_OUT * 1000 + 60,
    );
  }
}
