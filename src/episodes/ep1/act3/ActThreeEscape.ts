import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { language, t } from "@/data/strings";
import type { Game } from "@/core/Game";
import type { VillageLights } from "../act1/VillageLights";
import type { Vigil } from "../act1/Vigil";
import type { VillageAudio } from "../audio/VillageAudio";
import type { SurvivalAudio } from "../audio/SurvivalAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import { VILLAGE_DIALOGUE, villageSpeakerName, type VillageLineId } from "../data/villageDialogue";
import type { NeakTa } from "../entities/NeakTa";
import { gutter } from "@/shared/motion/flicker";
import { easeBetween } from "@/shared/motion/spring";
import { Preay } from "../entities/Preay";
import { seize } from "../entities/seize";
import {
  ESCAPE_GHOST_SPAWN,
  ESCAPE_HALL_SPAWN,
  ESCAPE_RETRY_FEET,
  ESCAPE_RETRY_YAW,
  EscapeBrain,
  shouldStartEscape,
} from "./EscapeBrain";
import { LastStandoff } from "./LastStandoff";
import "@/ui/html/walker.css";

const CLEAR_START = 5.5;
const after = (seconds: number) => new Promise<void>((done) => setTimeout(done, seconds * 1000));

/**
 * Episode 1 Act III Climax Escape Run:
 *
 * Once Sora pulls Grandfather's bronze token from Sok's hidden chest upstairs and steps
 * back into the dark corridor, the stilt house turns violent — hanging lights blow out,
 * doors slam down the hall, and the white-dress ghost erupts from the dark north passage
 * in a relentless high-speed pursuit downstairs to the blessed firelight of the funeral altar.
 * There the Neak Ta is waiting, for her (LastStandoff).
 */
export class ActThreeEscape {
  readonly brain = new EscapeBrain();
  readonly root: TransformNode;
  trapdoorOpen: () => boolean = () => false;
  private readonly form: Preay;
  private readonly ghostLight: PointLight;
  readonly standoff: LastStandoff;
  private readonly caught = document.createElement("div");

  private recovering = false;
  private hallAmbushDone = false;
  private stairsAmbushDone = false;
  private escapeVoiceToken = 0;
  private chaseCueTimer = 0;
  /** Metres until her next heel comes down. */
  private stepIn = 0;
  private savedHangingLevel = 0;
  /** Where the hanging lamps are going: they sink and come up, they are not switched. */
  private hanging: number | null = null;
  private letGo: (() => void) | null = null;
  private readonly before = new Vector3();

  constructor(
    private readonly game: Game,
    preayAsset: AssetContainer,
    neakTa: NeakTa,
    private readonly lights: VillageLights,
    private readonly vigil: Vigil,
    private readonly villageAudio: VillageAudio,
    private readonly survivalAudio: SurvivalAudio | null = null,
    private readonly groundAt: (x: number, z: number) => number = () => 0,
    private readonly saveProgress: () => Promise<unknown> = () => Promise.resolve(),
    private readonly voice: VillageVoice | null = null,
  ) {
    this.root = new TransformNode("ep1_escape_pursuer", game.scene);
    this.form = new Preay(preayAsset, "escape_pursuer", 3.2);
    this.form.root.parent = this.root;
    this.root.setEnabled(false);

    // Cold light on the pursuing white-dress ghost alone
    this.ghostLight = new PointLight("escape_ghost_key", Vector3.Zero(), game.scene);
    this.ghostLight.diffuse.set(0.7, 0.82, 0.98);
    this.ghostLight.specular.set(0.55, 0.65, 0.8);
    this.ghostLight.range = 8.0;
    this.ghostLight.intensity = 0;
    this.ghostLight.includedOnlyMeshes = this.form.figure.meshes;

    this.standoff = new LastStandoff(
      game,
      lights,
      { root: this.root, form: this.form, light: this.ghostLight },
      neakTa,
      groundAt,
      villageAudio,
      () => {
        this.survivalAudio?.playRelievedExhale(1.1);
        // The ritual has words of its own, if she has already gone on to it.
        if (!game.cutscene && !game.flags.get("ep1.ritual.tokenPlaced", false))
          this.say("E1-A3-ESC-2");
      },
    );

    this.caught.className = "walker-caught";
    this.caught.hidden = true;
    const p = document.createElement("p");
    p.textContent = t("caught.page.escape");
    this.caught.append(p);
    document.body.append(this.caught);

    game.scene.onDisposeObservable.addOnce(() => {
      this.caught.remove();
      this.ghostLight.dispose();
    });
  }

  get active(): boolean {
    return this.brain.active || this.recovering || this.standoff.active;
  }

  /** 0–1 horror panic intensity for heartbeat, stamina adrenaline, and vignette. */
  get danger(): number {
    if (!this.brain.active || this.recovering) return 0;
    const dist = Vector3.Distance(this.game.camera.globalPosition, this.brain.position);
    return Math.max(0.78, Math.min(1, (14 - dist) / 10));
  }

  /** Urgent top-of-screen chase banner while escaping downstairs to the altar. */
  get banner(): string | undefined {
    if (!this.brain.active || this.recovering) return undefined;
    return this.game.player.feet.y > 1.3
      ? t("escape.banner.upstairs")
      : t("escape.banner.downstairs");
  }

  /** Stages the escape immediately for QA / live visual capture. */
  stage(spawn = ESCAPE_GHOST_SPAWN): void {
    if (this.recovering) return;
    this.standoff.cancel();
    this.beginChase(spawn);
  }

  update(dt: number): void {
    const g = this.game;
    if (this.recovering) return;
    this.standoff.update(dt);
    if (this.hanging !== null) {
      const left = this.hanging - this.lights.hangingLevel;
      this.lights.hangingLevel += left * (1 - Math.exp(-dt * 3.5));
      if (Math.abs(left) < 0.005) {
        this.lights.hangingLevel = this.hanging;
        this.hanging = null;
      }
    }

    // Trigger automatically the moment Sora leaves Sok's study with everything from the chest.
    // With only the token the burner would refuse it, so she may still go back for the rest.
    if (
      !this.brain.active &&
      !g.cutscene &&
      !g.threatActive &&
      g.flags.get("ep1.ritual.ready", false) &&
      !g.flags.get("ep1.escape.complete", false) &&
      !g.flags.get("ep1.ritual.tokenPlaced", false) &&
      !g.flags.get("ep1.seal1.broken", false) &&
      shouldStartEscape(g.player.feet)
    ) {
      this.beginChase();
    }

    if (!this.brain.active) return;
    if (g.cutscene) return;

    const feet = g.player.feet;
    const eye = g.camera.globalPosition;

    this.before.copyFrom(this.brain.position);
    this.brain.trapdoorOpen = this.trapdoorOpen();
    this.brain.update(dt, feet);

    // Mid-chase environmental escalation beat 1: Front Hall blackout + slamming door + shattering glass
    if (!this.hallAmbushDone && feet.y > 1.5 && feet.z > -18.8) {
      this.hallAmbushDone = true;
      const hallAt = new Vector3(0, 3.8, -14.2);
      this.villageAudio.play("bulbFlicker", hallAt, 1.15);
      this.villageAudio.play("doorSlam", new Vector3(-2.6, 3.2, -16.0), 1.2);
      this.villageAudio.play("glassBreak", new Vector3(1.8, 3.2, -13.5), 0.95);
      this.lights.storm.strike();
      g.player.jolt?.(0.55);
    }

    // Mid-chase environmental escalation beat 2: Veranda & front stairs thunder + close shriek
    if (!this.stairsAmbushDone && feet.z > -11.4) {
      this.stairsAmbushDone = true;
      this.lights.storm.strike();
      this.villageAudio.play("thunder", new Vector3(-8, 14, -8), 1.0, 0.92);
      this.villageAudio.play("ghostRattle", this.brain.position, 1.15, 1.04);
      g.player.jolt?.(0.5);
    }

    // Continuous scary pursuing foley: fast wet heels & rattling breath right behind Sora
    this.stepIn -= Vector3.Distance(this.before, this.brain.position);
    if (this.stepIn <= 0 && !this.brain.rising) {
      this.stepIn = 1.4;
      this.villageAudio.play("wetHeel", this.brain.position, 0.95, 1.12);
    }
    this.chaseCueTimer -= dt;
    if (this.chaseCueTimer <= 0) {
      this.chaseCueTimer = 2.4;
      const kind = Math.random() < 0.5 ? "preayBreath" : "ghostWhisper";
      this.villageAudio.play(kind, this.brain.position, 1.12, 1.04);
    }

    if (this.brain.state === "escaped") {
      this.finishEscape();
      return;
    }

    if (this.brain.state === "caught") {
      void this.handleCaught();
      return;
    }

    // Pose the pursuing white-dress ghost smoothly in her own cold light, her head on one side
    const pos = this.brain.position.clone();
    if (pos.y < 0.45) pos.y = this.groundAt(pos.x, pos.z);
    this.root.position.copyFrom(pos);
    this.form.setHorror({ neckTilt: -0.24, hunch: 0.12, twitch: 0.36 });
    this.form.watch(eye);
    this.form.follow(dt, pos, this.brain.direction, false);

    const { elapsed } = this.brain;
    const near = Math.max(0, Math.min(1, (9 - Vector3.Distance(eye, pos)) / 7));
    this.ghostLight.position.set(
      pos.x + this.brain.direction.x * 1.15,
      pos.y + 1.6,
      pos.z + this.brain.direction.z * 1.15,
    );
    this.ghostLight.intensity =
      3 * easeBetween(0, 0.45, elapsed) * (0.8 + 0.2 * gutter(elapsed, 4));
    // It grows darker round Sora the nearer she is.
    g.atmosphere.dim = 1 - 0.22 * near;
  }

  private beginChase(spawn?: Vector3): void {
    const g = this.game;
    // Behind her in the dark of the passage; never on top of her, wherever she came out.
    spawn ??=
      Vector3.Distance(g.player.feet, ESCAPE_GHOST_SPAWN) > CLEAR_START
        ? ESCAPE_GHOST_SPAWN
        : ESCAPE_HALL_SPAWN;
    g.stopInspecting();
    g.satchel.close();
    g.sketchbook?.close();
    g.threatActive = true;
    this.hallAmbushDone = false;
    this.stairsAmbushDone = false;
    this.chaseCueTimer = 1.6;
    this.stepIn = 0;
    this.savedHangingLevel = this.hanging ?? this.lights.hangingLevel;
    this.hanging = 0.06;

    this.brain.start(spawn);
    this.root.position.copyFrom(spawn);
    this.root.setEnabled(true);
    this.form.place(Vector3.Zero(), 0);
    this.form.setHorror({ neckTilt: -0.24, hunch: 0.12, twitch: 0.36 });

    this.villageAudio.play("bulbFlicker", new Vector3(0, 4.1, -28.0), 1.2);
    this.villageAudio.play("doorSlam", new Vector3(0, 3.4, -31.5), 1.25);
    this.villageAudio.playScare("chase", spawn);
    this.lights.storm.strike();
    g.atmosphere.scare();
    g.player.jolt?.(0.8);
    g.flags.set("ep1.escape.started", true);

    this.escapeVoiceToken++;
    // White-Dress Ghost chase scream cuts in immediately, then Sora's panic queues cleanly right after!
    if (this.voice) {
      void this.voice.say("E1-A3-ESC-0", {
        position: spawn.clone(),
        volume: 1.15,
        interrupt: true,
      });
    }
    this.say("E1-A3-ESC-1");
  }

  private finishEscape(): void {
    const g = this.game;
    this.escapeVoiceToken++;
    this.voice?.stop(true);
    g.atmosphere.dim = 1;
    this.hanging = Math.max(this.savedHangingLevel, 0.32);
    g.threatActive = false;
    g.flags.set("ep1.escape.complete", true);
    this.standoff.begin(this.brain.position, this.trapdoorOpen());
    void this.saveProgress();
  }

  private async handleCaught(): Promise<void> {
    if (this.recovering) return;
    this.recovering = true;
    const g = this.game;
    this.escapeVoiceToken++;
    this.voice?.stop(true);
    g.bus.emit("player:caught", { by: "act3_escape" });
    g.cutscene = true;
    g.threatActive = true;
    g.gated.holdStill = true;
    g.gated.holdLook = true;
    g.stopInspecting();
    g.satchel.close();
    g.hints.hide();
    g.atmosphere.dim = 1;

    const eye = g.camera.globalPosition;
    const forward = g.camera.getForwardRay().direction;
    const seizer = { root: this.root, form: this.form, light: this.ghostLight };
    this.letGo = seize(g.scene, seizer, eye, forward, 0.58);
    g.player.jolt?.(1.2);

    await after(0.75);
    this.caught.hidden = false;
    await after(0.75);
    await g.fade.to(1, 0.45);

    this.letGo?.();
    this.letGo = null;
    this.brain.reset();
    this.root.setEnabled(false);
    this.ghostLight.intensity = 0;
    this.lights.hangingLevel = this.savedHangingLevel;
    this.hanging = null;
    g.player.teleport(ESCAPE_RETRY_FEET, ESCAPE_RETRY_YAW);
    g.player.pitch = 0;
    g.player.resetStamina?.();
    if (!this.vigil.lamp.burning && this.vigil.lamp.oil > 0.05) {
      this.vigil.lamp.light();
    }
    this.caught.hidden = true;

    await g.fade.to(0, 0.65);
    g.cutscene = false;
    g.threatActive = false;
    g.gated.holdStill = false;
    g.gated.holdLook = false;
    this.recovering = false;
    this.say("E1-A3-ESC-3");
  }

  private say(id: VillageLineId): void {
    if (this.voice) {
      void this.voice.say(id);
      return;
    }
    const line = VILLAGE_DIALOGUE[id];
    const speaker = villageSpeakerName(line.speaker, language);
    const text = language === "km" ? line.km : line.text;
    void this.game.subtitles.say(speaker, text, line.seconds);
  }

  stop(): void {
    this.standoff.cancel();
    this.letGo?.();
    this.letGo = null;
    this.hanging = null;
    this.brain.reset();
    this.root.setEnabled(false);
    this.ghostLight.intensity = 0;
    this.caught.hidden = true;
    this.game.atmosphere.dim = 1;
  }
}
