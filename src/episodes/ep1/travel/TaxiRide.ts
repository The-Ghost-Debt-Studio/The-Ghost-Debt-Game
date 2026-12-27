import { language, t } from "@/data/strings";
import { setControlText } from "@/ui/html/controlText";
import { Objectives } from "@/ui/html/StoryUi";
import type { Game } from "@/core/Game";
import { warmSceneViews } from "@/render/warmSceneViews";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { newGameSave, type SaveData } from "@/systems/saves/SaveData";
import { seededRandom } from "@/audio/synth";
import { taxiMotor, taxiRoadWash, taxiWiperStroke } from "../audio/taxiSounds";
import { cabinStormBed } from "../audio/taxiDreadSounds";
import { DreadScore } from "@/audio/DreadScore";
import { WindAudio, stingGust } from "../audio/WindAudio";
import { TaxiVisuals } from "./TaxiVisuals";
import { TAXI_CONVERSATION, taxiConversationAt, taxiVoiceUrls } from "./taxiConversation";
import { TaxiSoundscape, taxiAnxietyLevel, taxiThrottle } from "./TaxiSoundscape";
import { taxiElectrics, taxiFlinch, taxiLightning, taxiVacuumDuck } from "./taxiApparitions";
import { taxiSpeed, taxiWiperAngle } from "./taxiMotion";
import { taxiObjectives } from "./taxiObjectives";
import { EpisodeClockUi } from "../clock/EpisodeClock";

const TAXI_SECONDS = 72;

function ep1AudioUrls(name: string): string[] {
  const base = `${import.meta.env.BASE_URL}assets/ep1/audio/${name}`;
  return [`${base}.ogg`, `${base}.m4a`];
}

/** The playable journey between CP0 and CP1. Reload resumes the ride, never an empty studio. */
export class TaxiRide {
  elapsed = 0;
  private running = false;
  private warming = false;
  private ending = false;
  private lastObjKey = "";
  private dialogueIndex = -1;
  private savedBucket = -1;
  private persisting: Promise<void> = Promise.resolve();
  private motorLoop: { sound: StaticSound; base: number } | null = null;
  private roadLoop: { sound: StaticSound; base: number } | null = null;
  private rainLoop: { sound: StaticSound; base: number } | null = null;
  private roofLoop: { sound: StaticSound; base: number } | null = null;
  private wiperStrokes: StaticSound[] = [];
  private lastWiperDir = 0;
  private wiperToggle = 0;
  private lastDuckFactor = 1;
  private visuals!: TaxiVisuals;
  private windAudio!: WindAudio;
  private dread: TaxiSoundscape | null = null;
  /** Both speakers' Khmer lines, in conversation order (Driver spatialized at the front-left seat). */
  private readonly dialogueVoice = new Map<number, StaticSound>();
  private speaking: StaticSound | null = null;
  private score = new DreadScore(null);
  private skip: HTMLButtonElement | null = null;
  private skipAbort: AbortController | null = null;
  private clock: EpisodeClockUi | null = null;
  private readonly objectives = new Objectives();
  private lookedAround = false;
  private lookHintShown = false;
  private lookOriginYaw = Number.NaN;
  private lookOriginPitch = Number.NaN;
  private speechDuck = 1;
  private loopsStarted = false;
  private backgroundAudioStarted = false;
  private cabinAudioReady: Promise<void> | null = null;
  private backgroundAudioReady: Promise<void> | null = null;
  private activeVoiceIndex = -1;
  private activeVoiceStartedAt = -1;

  constructor(private readonly game: Game) {}

  async load(): Promise<void> {
    const g = this.game;
    this.elapsed = Math.max(0, Math.min(TAXI_SECONDS - 1, g.flags.get("ep1.travel.elapsed", 0)));
    g.flags.set("ep1.travel.resumeAt", this.elapsed);
    g.cutscene = true;
    g.gated.holdStill = true;
    g.interaction.allow = () => false;
    this.visuals = await TaxiVisuals.load(g);
    // The storm the taxi drives into: gusts off the paddies buffet the car.
    // Calm visual foliage sway so trees move gently in the monsoon air instead of swinging wildly,
    // while keeping full storm wind audio (`WindAudio` reads `strength`, not `sway`).
    g.wind.base = 0.78;
    g.wind.sway = 0.08;
    g.scene.onDisposeObservable.addOnce(() => (g.wind.sway = 1));
    this.windAudio = new WindAudio(g, g.wind, { vehicle: true });
    // Begin synthesizing cabin & dread audio buffers immediately while visuals warm up
    // (nothing plays until Enter), eliminating the 150-200 ms DSP spikes on first load.
    this.cabinAudioReady = this.prepareCabinAudio();
    this.backgroundAudioReady = this.cabinAudioReady.then(() =>
      Promise.all([
        g.audio?.prewarmSpaces(["cabin"]) ?? Promise.resolve(),
        this.ending ? Promise.resolve() : this.loadBackgroundAudio(),
      ]).then(() => undefined),
    );
    if (import.meta.env.DEV) (window as unknown as { taxi: TaxiRide }).taxi = this;
    g.scene.onBeforeRenderObservable.add(() => this.update(g.deltaSeconds));
  }

  /** Pre-compile all cabin, roadside, ghost, mirror-RTT & glass shaders behind the loading screen (like Studio). */
  async warmup(): Promise<void> {
    const g = this.game;
    this.warming = true;
    const taa = g.pipeline.taa;
    const prevTaa = taa?.isEnabled ?? false;
    if (taa) taa.isEnabled = false;
    this.visuals.configure();
    this.visuals.setWarmupVisibility(true);
    const eye = g.camera.position.clone();
    try {
      this.visuals.update(0, this.elapsed, 0.2);
      await warmSceneViews(g.scene, g.camera, [
        { eye, target: eye.add(new Vector3(-0.1, -0.02, 10)) },
        { eye, target: eye.add(new Vector3(-0.65, -0.04, 0.15)) },
        { eye, target: eye.add(new Vector3(0.85, -0.04, 0.15)) },
      ]);
      // Pre-compile starting-town shops/posters, mid-paddy palms, and dark forest tunnel chunks
      // so the first 10 seconds of the drive hit zero WebGPU shader-compile stalls.
      for (const sampleT of [4.5, 16, 28]) {
        this.visuals.update(0, sampleT, sampleT === 28 ? 0.3 : 0);
        await warmSceneViews(g.scene, g.camera, [
          { eye, target: eye.add(new Vector3(0, -0.02, 10)) },
        ]);
      }
      // Wait for procedural DSP buffers started in load() to finish behind the loading screen
      // so the very first frames of the drive run at a flat 60+ fps.
      await this.backgroundAudioReady?.catch(() => undefined);
    } finally {
      this.warming = false;
      this.visuals.setWarmupVisibility(false);
      this.visuals.update(0, this.elapsed, 0);
      if (taa) taa.isEnabled = prevTaa;
    }
  }

  async begin(): Promise<void> {
    const g = this.game;
    this.visuals.configure();
    this.visuals.update(0, this.elapsed, 0);
    await g.fade.to(1, 0);
    const cabinAudioReady =
      this.cabinAudioReady ?? (this.cabinAudioReady = this.prepareCabinAudio());
    if (!this.backgroundAudioReady) {
      this.backgroundAudioReady = cabinAudioReady.then(() =>
        this.ending ? Promise.resolve() : this.loadBackgroundAudio(),
      );
    }
    await g.fade.waitForEnter(
      () => {
        void g.input.lockPointer();
        void g.audio?.unlock();
      },
      { scene: "taxi" },
    );
    this.clock = new EpisodeClockUi(g.flags, () => this.running && !this.ending && !g.paused);
    g.scene.onDisposeObservable.addOnce(() => {
      this.skipAbort?.abort();
      this.skipAbort = null;
      this.skip?.remove();
      this.skip = null;
      this.clock?.dispose();
      this.objectives.dispose();
    });
    this.savedBucket = Math.floor(this.elapsed / 12);
    this.running = true;
    void g.fade.to(0, 0.9);
    this.clock.announce("22:45", "Road Out of Town", false);
    this.refreshObjectives();
    void cabinAudioReady
      .then(() => this.startAudio())
      .catch((error) => console.warn("[TaxiRide] cabin audio failed", error));
    try {
      if (localStorage.getItem("boon-sop.taxi.seen") === "1") {
        this.skip = document.createElement("button");
        const skipText = g.input.touchEnabled
          ? t("taxi.skip").replace(/\s*·\s*Enter$/i, "")
          : t("taxi.skip");
        setControlText(this.skip, skipText);
        this.skip.className = "taxi-skip";
        this.skip.addEventListener("pointerdown", (e) => e.stopPropagation());
        this.skip.addEventListener("touchstart", (e) => e.stopPropagation(), { passive: true });
        this.skip.onclick = () => void this.finish();
        document.body.append(this.skip);
        this.skipAbort = new AbortController();
        window.addEventListener(
          "keydown",
          (e) => {
            if (e.code === "Enter" && !e.repeat) void this.finish();
          },
          { signal: this.skipAbort.signal },
        );
      }
    } catch {
      /* Storage preference is optional; the journey still plays. */
    }
  }

  private allLoops(): { sound: StaticSound; base: number }[] {
    return [this.motorLoop, this.roadLoop, this.rainLoop, this.roofLoop].filter(
      (x): x is { sound: StaticSound; base: number } => x !== null,
    );
  }

  private update(dt: number): void {
    if (this.warming) return;
    if (!this.running) {
      if (!this.ending) this.visuals.update(dt, this.elapsed, 0);
      return;
    }
    if (this.ending) return;
    const prevT = this.elapsed;
    this.elapsed = Math.min(TAXI_SECONDS, this.elapsed + dt);
    const t = this.elapsed,
      flash = taxiLightning(t),
      vacuum = taxiVacuumDuck(t),
      speed = taxiSpeed(t),
      speedRatio = speed / 6.8,
      throttle = taxiThrottle(t),
      power = taxiElectrics(t),
      flinch = taxiFlinch(t),
      ambientKeep = 1 - vacuum;
    this.visuals.update(dt, t, flash);
    this.windAudio.update(dt);
    this.clock?.update(dt);
    if (flinch > 0.35) this.clock?.glitch(6);

    // Track whether the player has looked around the cabin & wet windows (ticks off checklist).
    const g = this.game;
    if (Number.isNaN(this.lookOriginYaw)) {
      this.lookOriginYaw = g.player.yaw;
      this.lookOriginPitch = g.player.pitch;
    } else if (!this.lookedAround) {
      if (
        Math.abs(g.player.yaw - this.lookOriginYaw) > 0.24 ||
        Math.abs(g.player.pitch - this.lookOriginPitch) > 0.14
      ) {
        this.lookedAround = true;
        g.hints.performed("hint.taxiLook");
      } else if (!this.lookHintShown && t >= 3.2) {
        this.lookHintShown = true;
        g.hints.show("hint.taxiLook", 7);
      }
    }
    this.refreshObjectives();

    const line = taxiConversationAt(t);
    const voiceActive = Boolean(line && t - line.at < line.clip + 0.15);
    const wantSpeechDuck = voiceActive ? 0.64 : 1;
    this.speechDuck += (wantSpeechDuck - this.speechDuck) * (1 - Math.exp(-dt * 7));
    this.dread?.update(t, this.speechDuck);
    const bedKeep = ambientKeep * this.speechDuck;

    // Smooth Web Audio bus vacuum ducking + subtle post-shock stunned-ear hush!
    const shockHush = flinch > 0.35 ? (flinch - 0.35) * 0.32 : 0;
    const duckTarget = Math.max(0.14, 1 - vacuum * 0.82 - shockHush);
    if (Math.abs(duckTarget - this.lastDuckFactor) > 0.015) {
      this.game.audio?.duckAmbience(duckTarget, vacuum > 0.1 ? 0.24 : 0.45);
      this.lastDuckFactor = duckTarget;
    }

    // Dynamic speed-reactive 1933 4-cylinder RPM (smoothly drops to chugging vintage idle when braking!)
    if (this.motorLoop) {
      const rpm = 0.64 + 0.36 * speedRatio * (0.76 + 0.24 * throttle) + Math.sin(t * 0.85) * 0.015;
      this.motorLoop.sound.playbackRate = rpm;
      this.motorLoop.sound.volume =
        this.motorLoop.base * (0.45 + 0.55 * throttle) * (0.26 + 0.74 * bedKeep);
    }
    // Speed-scaled flooded laterite tire spray & puddle wash (fades cleanly to zero as car stops!)
    if (this.roadLoop) {
      this.roadLoop.sound.playbackRate = 0.72 + 0.3 * speedRatio;
      this.roadLoop.sound.volume = this.roadLoop.base * speedRatio ** 1.35 * bedKeep;
    }
    // Real enclosed-cabin heavy monsoon rain + subtle tin-roof droplet body (gently dipped under voices!)
    if (this.rainLoop) this.rainLoop.sound.volume = this.rainLoop.base * bedKeep;
    if (this.roofLoop) this.roofLoop.sound.volume = this.roofLoop.base * bedKeep;

    // Exact visual-synchronized windscreen wiper squeegee sweeps tied to `taxiWiperAngle(t)` reversals!
    if (dt > 0 && this.wiperStrokes.length > 0) {
      const dir = Math.sign(taxiWiperAngle(t) - taxiWiperAngle(Math.max(0, prevT - 0.005)));
      if (dir !== 0 && this.lastWiperDir !== 0 && dir !== this.lastWiperDir && vacuum < 0.75) {
        const stroke = this.wiperStrokes[this.wiperToggle++ % this.wiperStrokes.length];
        stroke.playbackRate = (dir > 0 ? 1.03 : 0.94) * (0.88 + 0.12 * power);
        stroke.volume = 0.18 * bedKeep * (0.55 + 0.45 * power);
        stroke.play();
      }
      if (dir !== 0) this.lastWiperDir = dir;
    }

    // Dread score and storm wind track the full 5-beat psychological anxiety arc.
    const pressure = Math.min(1, taxiAnxietyLevel(t) * 0.85 + (t > 24 && t < 62 ? 0.15 : 0));
    this.score.pressure(pressure);
    g.wind.tension = pressure;
    g.wind.calm = Math.max(
      t > 33.5 && t < 37.6 ? Math.min(1, (t - 33.5) / 2) * 0.85 : 0,
      vacuum * 0.92,
    );
    this.score.update(dt);

    if ((line?.index ?? -1) !== this.dialogueIndex) {
      this.dialogueIndex = line?.index ?? -1;
      if (line) {
        const speakerLabel =
          language === "km"
            ? line.speaker === "Driver"
              ? "អ្នកបើកតាក់ស៊ី"
              : "សូរ៉ា"
            : line.speaker;
        const subtitleText = language === "km" && line.km ? line.km : line.text;
        this.game.subtitles.show(speakerLabel, subtitleText);
      } else {
        this.game.subtitles.hide();
      }
      // Start from the exact ride-clock offset so even a resumed or late-decoded line stays synced.
      const offset = line ? Math.max(0, t - line.at) : 0;
      if (line && offset < Math.max(0.5, line.clip - 0.3)) {
        this.activeVoiceIndex = line.index;
        this.activeVoiceStartedAt = line.at;
        const voice = this.dialogueVoice.get(line.index);
        if (voice) {
          this.speaking?.stop();
          this.speaking = voice;
          voice.play(offset > 0.08 ? { startOffset: offset } : undefined);
        }
      } else {
        this.activeVoiceIndex = -1;
        this.activeVoiceStartedAt = -1;
      }
    }
    const bucket = Math.floor(t / 12);
    if (bucket !== this.savedBucket) {
      this.savedBucket = bucket;
      const save = this.capture();
      this.persisting = this.persisting
        .then(() => this.game.saves.save("autosave", save))
        .catch(() => {
          this.game.hints.show("note.saveFailed", 5);
        });
    }
    if (t >= TAXI_SECONDS) void this.finish();
  }

  private capture(): SaveData {
    const g = this.game;
    g.flags.set("ep1.travel.elapsed", Math.floor(this.elapsed));
    return {
      ...newGameSave(),
      checkpoint: "CP0",
      clock: "22:45",
      flags: g.flags.toJSON(),
      inventory: g.inventory.toJSON(),
      lamp: g.savedLamp ?? { oil: 1, state: "out" },
      playTimeSec:
        (g.resumedSave?.playTimeSec ?? 0) +
        Math.floor(this.elapsed - g.flags.get("ep1.travel.resumeAt", 0)),
    };
  }

  private refreshObjectives(): void {
    const step = Math.round((this.elapsed / TAXI_SECONDS) * 200);
    const key = `${step}|${this.lookedAround ? 1 : 0}`;
    if (key === this.lastObjKey) return;
    this.lastObjKey = key;
    const { lines, progress } = taxiObjectives({
      elapsed: this.elapsed,
      duration: TAXI_SECONDS,
      lookedAround: this.lookedAround,
    });
    this.objectives.show(lines, { progress });
  }

  private async finish(): Promise<void> {
    if (this.ending) return;
    this.ending = true;
    this.objectives.hide();
    this.skipAbort?.abort();
    this.skipAbort = null;
    this.skip?.remove();
    this.game.subtitles.hide();
    const g = this.game;
    await g.fade.to(1, 2);
    g.audio?.duckAmbience(1, 0.4);
    this.speaking?.stop();
    for (const loop of this.allLoops()) loop.sound.stop();
    for (const w of this.wiperStrokes) w.stop();
    this.score.stop();
    this.windAudio.stop();
    this.dread?.stop();
    await this.persisting;
    const save = this.capture();
    save.checkpoint = "CP1";
    save.clock = "23:30";
    Object.assign(save.flags, {
      "ep1.travel.pending": false,
      "ep1.travel.complete": true,
      "ep1.checkpoint": "CP1",
      "ep1.clock": "23:30",
      "ep1.village.puzzlesActive": true,
      "ep1.arrival.road": true,
    });
    while (true) {
      try {
        await g.checkpoints.mark(save, "Village · Flooded road");
        break;
      } catch {
        await g.fade.show({
          title: t("save.arrivalFailed"),
          body: t("save.arrivalFailed.body"),
          button: t("ui.retrySave"),
        });
      }
    }
    try {
      localStorage.setItem("boon-sop.taxi.seen", "1");
    } catch {
      /* Optional preference. */
    }
    location.replace(`${location.pathname}?continue`);
  }

  /**
   * Wave 1: prepares the core cabin loops (motor, tire spray, monsoon rain, wipers) without
   * playing them so they can start the instant the player presses Enter and the scene fades in.
   */
  private async prepareCabinAudio(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const wiperPos = new Vector3(0.05, 1.12, 0.58);
    const [recordedRain, motorSound, roadSound, wiperStrokes] = await Promise.all([
      audio.load(ep1AudioUrls("amb_ep1_taxi_rain_cabin")),
      audio.sound(
        "taxi_motor",
        audio.buffer(taxiMotor(rate, seededRandom(210)), rate),
        "room",
        0.28,
      ),
      audio.sound(
        "taxi_road_wash",
        audio.buffer(taxiRoadWash(rate, seededRandom(215)), rate),
        "room",
        0.2,
      ),
      Promise.all(
        [216, 217].map((seed, i) =>
          audio.spatialSound(
            `taxi_wiper_stroke_${i}`,
            audio.buffer(taxiWiperStroke(rate, seededRandom(seed)), rate),
            "sfx",
            wiperPos,
            { minDistance: 0.5, maxDistance: 5, volume: 0.16 },
          ),
        ),
      ),
    ]);
    if (this.ending) return;
    motorSound.loop = true;
    this.motorLoop = { sound: motorSound, base: 0.28 };
    roadSound.loop = true;
    this.roadLoop = { sound: roadSound, base: 0.2 };
    this.wiperStrokes = wiperStrokes;

    const [rainSound, roofSound] = await Promise.all([
      audio.sound(
        "taxi_rain_cabin_real",
        recordedRain ?? audio.buffer(cabinStormBed(rate, seededRandom(212)), rate),
        "room",
        recordedRain ? 0.34 : 0.28,
      ),
      audio.sound(
        "taxi_cabin_roof_drops",
        audio.buffer(cabinStormBed(rate, seededRandom(214)), rate),
        "room",
        recordedRain ? 0.13 : 0.22,
      ),
    ]);
    if (this.ending) return;
    rainSound.loop = true;
    this.rainLoop = { sound: rainSound, base: recordedRain ? 0.34 : 0.28 };
    roofSound.loop = true;
    this.roofLoop = { sound: roofSound, base: recordedRain ? 0.13 : 0.22 };
  }

  /** Starts cabin loops as the visual fades in, then kicks off dread beds once Enter is pressed. */
  private startAudio(): void {
    const audio = this.game.audio;
    if (!audio || this.ending || this.loopsStarted) return;
    this.loopsStarted = true;
    // Tight 1933 steel-and-upholstery sedan cabin acoustics.
    audio.setSpace("cabin", 0.3);
    for (const loop of this.allLoops()) loop.sound.play();
    this.dread?.begin(this.elapsed);
    void this.loadBackgroundAudio();
  }

  /** Wave 2: decodes dialogue clips, dread score, storm wind, and horror soundscape asynchronously. */
  private async loadBackgroundAudio(): Promise<void> {
    const audio = this.game.audio;
    if (!audio || this.ending || this.backgroundAudioStarted) return;
    this.backgroundAudioStarted = true;
    const driverHeadPos = new Vector3(-0.32, 1.04, 0.0);

    const loadVoices = Promise.allSettled(
      TAXI_CONVERSATION.map(async (line, index) => {
        const urls = taxiVoiceUrls(line.speaker, line.voice).map(
          (url) => `${import.meta.env.BASE_URL}${url}`,
        );
        const buffer = await audio.load(urls);
        if (!buffer || this.ending) return;
        const sound =
          line.speaker === "Driver"
            ? await audio.spatialSound(
                `taxi_driver_${line.voice}`,
                buffer,
                "voice",
                driverHeadPos,
                { minDistance: 0.95, maxDistance: 6, volume: 0.58 },
              )
            : await audio.sound(`taxi_${line.speaker}_${line.voice}`, buffer, "voice", 0.55);
        if (this.ending) return;
        this.dialogueVoice.set(index, sound);
        // If this line just opened while its clip finished decoding, start it synced to ride time.
        const lateOffset = Math.max(0, this.elapsed - this.activeVoiceStartedAt);
        if (
          this.loopsStarted &&
          this.activeVoiceIndex === index &&
          this.speaking !== sound &&
          lateOffset < Math.max(0.65, line.clip - 0.3)
        ) {
          this.speaking?.stop();
          this.speaking = sound;
          sound.play(lateOffset > 0.08 ? { startOffset: lateOffset } : undefined);
        }
      }),
    );

    const score = new DreadScore(audio);
    score.onSting = (kind, volume) => stingGust(this.game.wind, kind, volume, score.lead(kind));
    this.score = score;

    const dread = new TaxiSoundscape(
      audio,
      score,
      this.visuals.meterPosition(),
      this.visuals.radioPosition(),
    );
    this.dread = dread;
    if (this.loopsStarted) dread.begin(this.elapsed);

    await Promise.allSettled([
      loadVoices,
      score.load(ep1AudioUrls("amb_ep1_taxi_dread_drone")),
      this.windAudio.makeSounds(),
      dread.load(),
    ]);
    if (this.ending) {
      score.stop();
      this.windAudio.stop();
      dread.stop();
    }
  }
}
