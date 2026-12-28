import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { language, t } from "@/data/strings";
import type { Game } from "@/core/Game";
import type { VillageLights } from "../act1/VillageLights";
import type { Vigil } from "../act1/Vigil";
import { ep1AudioUrls, type VillageAudio } from "../audio/VillageAudio";
import type { SurvivalAudio } from "../audio/SurvivalAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import { VILLAGE_DIALOGUE, villageSpeakerName, type VillageLineId } from "../data/villageDialogue";
import { CHANTHOU_FLAGS } from "../data/chanthouPuzzle";
import type { NeakTa } from "../entities/NeakTa";
import { gutter } from "@/shared/motion/flicker";
import { easeBetween } from "@/shared/motion/spring";
import { Preay } from "../entities/Preay";
import { seize } from "../entities/seize";
import type { WardrobeHiding } from "../act2/WardrobeHiding";
import {
  ESCAPE_GHOST_SPAWN,
  ESCAPE_HALL_SPAWN,
  ESCAPE_RETRY_FEET,
  ESCAPE_RETRY_YAW,
  EscapeBrain,
  shouldStartEscape,
} from "./EscapeBrain";
import { LastStandoff } from "./LastStandoff";
import { waitStory } from "@/ui/html/StoryUi";
import "@/ui/html/walker.css";

const CLEAR_START = 5.5;
const after = waitStory;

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
  /** Shared upstairs wardrobes so Sora can duck inside during the Act III escape chase. */
  hiding: WardrobeHiding | null = null;
  /** Flings the wardrobe doors wide open if the ghost rips Sora out. */
  yankWardrobe: ((id: string) => void) | null = null;
  private readonly form: Preay;
  private readonly ghostLight: PointLight;
  readonly standoff: LastStandoff;
  private readonly caught = document.createElement("div");

  private recovering = false;
  private catchGen = 0;
  private hallAmbushDone = false;
  private stairsAmbushDone = false;
  private escapeVoiceToken = 0;
  private wasInspecting = false;
  private inspectSfxTimer = 0;
  private inspectSfxCount = 0;
  /** Seamless 3D footstep loops: creaking boards on the house, wet mud under it. */
  private approachHouse: StaticSound | null = null;
  private approachUnder: StaticSound | null = null;
  private activeApproach: "none" | "house" | "under" = "none";
  private savedHangingLevel = 0;
  /** Where the hanging lamps are going: they sink and come up, they are not switched. */
  private hanging: number | null = null;
  private letGo: (() => void) | null = null;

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
    this.ghostLight.renderPriority = 10;
    this.ghostLight.shadowEnabled = false;
    this.ghostLight.includedOnlyMeshes = this.form.figure.meshes;

    this.standoff = new LastStandoff(
      game,
      lights,
      { root: this.root, form: this.form, light: this.ghostLight },
      neakTa,
      groundAt,
      villageAudio,
      () => {
        this.survivalAudio?.playRelievedExhale(1.0);
        this.game.flags.set(CHANTHOU_FLAGS.standoffSeen, true);
        const written = new Set([
          ...(this.game.sketchbook?.written ?? []),
          ...this.game.flags.get("sketchbook.written", "").split(",").filter(Boolean),
          "SB-C12",
        ]);
        this.game.flags.set("sketchbook.written", [...written].join(","));
        if (this.game.sketchbook && !this.game.sketchbook.written.has("SB-C12")) {
          this.game.sketchbook.restore(["SB-C12"]);
        }
        this.say("E1-A3-ESC-2");
        void this.saveProgress();
      },
    );

    this.caught.className = "walker-caught";
    this.caught.hidden = true;
    const p = document.createElement("p");
    p.textContent = t("caught.page.escape");
    this.caught.append(p);
    document.body.append(this.caught);

    game.scene.onDisposeObservable.addOnce(() => {
      this.stopApproach();
      this.caught.remove();
      this.ghostLight.dispose();
    });
  }

  /** Preloads the house (boards) and under-house (mud) footstep loops. */
  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio || this.game.scene.isDisposed) return;
    const [houseBuf, underBuf] = await Promise.all([
      audio.load(ep1AudioUrls("sfx_ep1_ghost_steps_house")),
      audio.load(ep1AudioUrls("sfx_ep1_ghost_steps_under")),
    ]);
    if (this.game.scene.isDisposed) return;
    if (houseBuf) {
      this.approachHouse = await audio.spatialSound(
        "escape_approach_house",
        houseBuf,
        "threat",
        Vector3.Zero(),
        {
          panning: "HRTF",
          loop: true,
          minDistance: 5.8,
          maxDistance: 38,
          rolloffFactor: 0.65,
          volume: 0,
        },
      );
    }
    if (underBuf) {
      this.approachUnder = await audio.spatialSound(
        "escape_approach_under",
        underBuf,
        "threat",
        Vector3.Zero(),
        {
          panning: "HRTF",
          loop: true,
          minDistance: 6.2,
          maxDistance: 40,
          rolloffFactor: 0.65,
          volume: 0,
        },
      );
    }
  }

  private stopApproach(): void {
    if (this.activeApproach === "house") this.approachHouse?.stop();
    if (this.activeApproach === "under") this.approachUnder?.stop();
    this.activeApproach = "none";
  }

  private updateApproach(pos: Vector3, onGround: boolean, volume: number): void {
    const mode: "house" | "under" = onGround ? "under" : "house";
    const target = mode === "under" ? this.approachUnder : this.approachHouse;
    if (this.activeApproach !== mode) {
      this.stopApproach();
      if (target) {
        target.spatial.position = pos.add(new Vector3(0, 1.35, 0));
        target.spatial.update?.();
        target.volume = volume;
        target.play();
        this.activeApproach = mode;
      }
      return;
    }
    if (!target) return;
    target.spatial.position = pos.add(new Vector3(0, 1.35, 0));
    target.spatial.update?.();
    target.volume = volume;
  }

  get active(): boolean {
    return this.brain.active || this.recovering || this.standoff.active;
  }

  /** True while the escape pursuer stands right outside an occupied wardrobe listening at the slats. */
  get inspectingWardrobe(): boolean {
    return this.brain.inspectingWardrobe && !!this.hiding?.wardrobe;
  }

  /** 0–1 horror panic intensity for heartbeat, stamina adrenaline, and vignette. */
  get danger(): number {
    if (!this.brain.active || this.recovering) return 0;
    if (this.inspectingWardrobe) return 0.98;
    const dist = Vector3.Distance(this.game.camera.globalPosition, this.brain.position);
    return Math.max(0.78, Math.min(1, (14 - dist) / 10));
  }

  /** Urgent top-of-screen chase banner while escaping downstairs to the altar. */
  get banner(): string | undefined {
    if (!this.brain.active || this.recovering || this.hiding?.wardrobe) return undefined;
    return this.game.player.feet.y > 1.3
      ? t("escape.banner.upstairs")
      : t("escape.banner.downstairs");
  }

  /** Pre-warms both solid and fading dissolve pipelines during scene warmup without leaving stale state. */
  prepareWarm(): () => void {
    const pos = this.root.position.clone();
    const rot = this.root.rotation.clone();
    const wasEnabled = this.root.isEnabled();
    this.root.position.set(0, 2.5, -18);
    this.root.rotation.set(0, 0, 0);
    this.root.setEnabled(true);
    this.form.place(Vector3.Zero(), 0);
    this.form.setWarmMode("solid");
    let frame = 0;
    const obs = this.game.scene.onBeforeRenderObservable.add(() => {
      this.form.setWarmMode(Math.floor(frame++ / 3) % 2 ? "solid" : "fading");
    });
    return () => {
      this.game.scene.onBeforeRenderObservable.remove(obs);
      this.root.position.copyFrom(pos);
      this.root.rotation.copyFrom(rot);
      if (wasEnabled) {
        this.form.setWarmMode("solid");
        this.root.setEnabled(true);
      } else {
        this.form.setWarmMode("hidden");
        this.root.setEnabled(false);
        this.ghostLight.intensity = 0;
      }
    };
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

    if (!this.brain.active) {
      this.stopApproach();
      return;
    }
    if (g.cutscene) return;

    const feet = g.player.feet;
    const eye = g.camera.globalPosition;

    this.brain.trapdoorOpen = this.trapdoorOpen();
    const spot = this.hiding?.wardrobe ?? null;
    this.brain.update(
      dt,
      feet,
      this.hiding
        ? {
            concealed: this.hiding.concealed,
            wardrobe: spot ? { front: spot.front, at: spot.root.position } : null,
            entering: this.hiding.entering,
            quiet: this.hiding.quiet,
            lampOpen: this.vigil.lamp.state === "open",
          }
        : undefined,
    );

    // Mid-chase environmental escalation beat 1: Front Hall blackout + slamming door + shattering glass
    if (!this.hallAmbushDone && feet.y > 1.5 && feet.z > -18.8) {
      this.hallAmbushDone = true;
      const hallAt = new Vector3(0, 3.8, -14.2);
      this.villageAudio.play("bulbFlicker", hallAt, 0.9);
      this.villageAudio.play("doorSlam", new Vector3(-2.6, 3.2, -16.0), 0.92);
      this.villageAudio.play("glassBreak", new Vector3(1.8, 3.2, -13.5), 0.88);
      this.lights.storm.strike();
      g.player.jolt?.(0.55);
    }

    // Mid-chase environmental escalation beat 2: Veranda & front stairs thunder + close shriek
    if (!this.stairsAmbushDone && feet.z > -11.4) {
      this.stairsAmbushDone = true;
      this.lights.storm.strike();
      this.villageAudio.play("thunder", new Vector3(-8, 14, -8), 0.9, 0.92);
      this.villageAudio.play("ghostRattle", this.brain.position, 0.92, 1.04);
      g.player.jolt?.(0.5);
    }

    // Wardrobe slats inspection cues: neck crack, claw/taps, and whispered accusation
    const peering = this.inspectingWardrobe ? this.hiding!.wardrobe : null;
    if (peering) {
      if (!this.wasInspecting) {
        this.wasInspecting = true;
        this.inspectSfxTimer = 0.25;
        this.inspectSfxCount = 0;
        const slats = peering.front.add(new Vector3(0, 1.45, 0));
        this.villageAudio.play("preayNeck", slats, 1.05, 0.92);
        if (this.voice) {
          void this.voice.say("E1-G08-WHY-KILL", {
            position: slats,
            volume: 1.18,
            interrupt: true,
          });
        }
        g.player.jolt?.(0.42);
      }
      this.inspectSfxTimer -= dt;
      if (this.inspectSfxTimer <= 0) {
        this.inspectSfxTimer = 1.05;
        const slats = peering.front.add(new Vector3(0, 1.35, 0));
        const cue = this.inspectSfxCount % 2 === 0 ? "preayClaw" : "panelTap";
        this.inspectSfxCount++;
        this.villageAudio.play(cue, slats, 1.05, 0.9 + Math.random() * 0.12);
      }
    } else {
      this.wasInspecting = false;
    }

    // Continuous 3D footsteps in pursuit: boards on the house, mud under it.
    if (!this.brain.rising) {
      const onGround = this.brain.position.y < 1.2;
      this.updateApproach(this.brain.position, onGround, peering ? 0.68 : 1.24);
    } else {
      this.stopApproach();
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
    if (!this.root.isEnabled()) this.root.setEnabled(true);
    this.root.position.copyFrom(pos);
    this.form.setHorror(
      peering
        ? { neckTilt: 0.22, hunch: 0.14, twitch: 0.22 }
        : { neckTilt: -0.24, hunch: 0.12, twitch: 0.36 },
    );
    this.form.watch(eye);
    this.form.follow(dt, pos, this.brain.direction, false);

    const { elapsed } = this.brain;
    const emerge = easeBetween(0, 0.52, elapsed);
    this.form.setPresence(Math.max(0.02, emerge));
    const near = Math.max(0, Math.min(1, (9 - Vector3.Distance(eye, pos)) / 7));
    this.ghostLight.position.set(
      pos.x + this.brain.direction.x * (peering ? 0.55 : 1.15),
      pos.y + (peering ? 1.55 : 1.6),
      pos.z + this.brain.direction.z * (peering ? 0.55 : 1.15),
    );
    this.ghostLight.intensity = (peering ? 2.2 : 3) * emerge * (0.8 + 0.2 * gutter(elapsed, 4));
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
    this.wasInspecting = false;
    this.stopApproach();
    this.savedHangingLevel = this.hanging ?? this.lights.hangingLevel;
    this.hanging = 0.06;

    this.brain.start(spawn);
    this.root.position.copyFrom(spawn);
    this.root.setEnabled(true);
    this.form.place(Vector3.Zero(), 0);
    this.form.setHorror({ neckTilt: -0.24, hunch: 0.12, twitch: 0.36 });
    this.form.setPresence(0.02);

    this.villageAudio.play("bulbFlicker", new Vector3(0, 4.1, -28.0), 0.92);
    this.villageAudio.play("doorSlam", new Vector3(0, 3.4, -31.5), 0.94);
    this.villageAudio.playScare("chase", spawn);
    this.lights.storm.strike();
    g.atmosphere.scare();
    g.player.jolt?.(0.8);
    g.flags.set("ep1.escape.started", true);

    this.escapeVoiceToken++;
    // Let the door slam & chase detection stinger land, then the White-Dress Ghost screams,
    // and Sora's short panic queues cleanly right after the ghost finishes speaking.
    if (this.voice) {
      void this.voice.say("E1-A3-ESC-0", {
        position: spawn.clone(),
        volume: 1.15,
        interrupt: true,
        delaySeconds: 0.55,
      });
    }
    // Once Sora remembers her, she starts to answer the ghost's demand and is cut off by the chase.
    this.say(
      g.flags.get("ep1.chanthou.nameDiscovered", false) ? "E1-A3-ESC-1-NAME" : "E1-A3-ESC-1",
    );
  }

  private finishEscape(): void {
    const g = this.game;
    this.wasInspecting = false;
    this.stopApproach();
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
    const gen = ++this.catchGen;
    this.wasInspecting = false;
    this.stopApproach();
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
    const caughtInWardrobe = this.hiding?.wardrobe ?? null;
    if (caughtInWardrobe) {
      this.yankWardrobe?.(caughtInWardrobe.id);
      this.villageAudio.play("doorSlam", caughtInWardrobe.front, 0.94);
    }
    this.hiding?.exit(false);
    g.camera.computeWorldMatrix();

    const eye = g.camera.globalPosition;
    const forward = g.camera.getForwardRay().direction;
    const seizer = { root: this.root, form: this.form, light: this.ghostLight };
    this.letGo = seize(g.scene, seizer, eye, forward, 0.58);
    g.player.jolt?.(1.2);

    await after(0.75);
    if (gen !== this.catchGen) return;
    this.caught.hidden = false;
    await after(0.75);
    if (gen !== this.catchGen) return;
    await g.fade.to(1, 0.45);
    if (gen !== this.catchGen) return;

    this.letGo?.();
    this.letGo = null;
    this.brain.reset();
    this.hiding?.shutAll();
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
    if (gen !== this.catchGen) return;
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

  stop(silent = false): void {
    this.catchGen++;
    this.recovering = false;
    this.wasInspecting = false;
    this.stopApproach();
    this.standoff.cancel(!silent);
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
