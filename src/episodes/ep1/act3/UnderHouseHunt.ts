import { language, t } from "@/data/strings";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Ray } from "@babylonjs/core/Culling/ray";
import type { Game } from "@/core/Game";
import { checkpointLocation } from "@/systems/saves/Checkpoints";
import type { SaveData } from "@/systems/saves/SaveData";
import type { Vigil } from "../act1/Vigil";
import { seededRandom } from "@/audio/synth";
import { jarLid } from "../audio/actThreeSounds";
import { StalkerVoice } from "../audio/StalkerVoice";
import { ep1AudioUrls, type VillageAudio } from "../audio/VillageAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import { VILLAGE_DIALOGUE, villageSpeakerName, type VillageLineId } from "../data/villageDialogue";
import {
  BARN_ARENA,
  BARN_ROUTE,
  CP5_FEET,
  CP5_YAW,
  FRAGMENT_IDS,
  HOUSE_ARENA,
  JARS,
  arenaAt,
  inBarnLoft,
  inHunt,
} from "../data/hunt";
import { HuntProgress } from "./HuntProgress";
import { RoamerBrain } from "./RoamerBrain";
import type { HuntModels, SearchJar } from "./HuntModels";
import type { WardrobeHiding } from "../act2/WardrobeHiding";
import { easeBetween } from "@/shared/motion/spring";
import { waitStory } from "@/ui/html/StoryUi";
import "@/ui/html/walker.css";

const after = waitStory;

/** A3-03–05: sound / light hunt, durable loot, and a safe three-piece assembly. */
export class UnderHouseHunt {
  readonly progress: HuntProgress;
  readonly brain = new RoamerBrain();
  restarts = 0;
  /** Told when Sora lifts a jar's lid (the J4 jump scare is in one of them). */
  onJarOpened: ((jar: SearchJar) => void) | null = null;
  /** Shared hiding locker / wardrobe controller for the Rice Barn locker. */
  hiding: WardrobeHiding | null = null;
  yankWardrobe: ((id: string) => void) | null = null;
  private wasInspecting = false;
  private checkpoint: SaveData | null = null;
  private recovering = false;
  private catchGen = 0;
  private intro = 0;
  private assembly = -1;
  private actionState = "";
  private readonly entries: string[] = [];
  private approach: StaticSound | null = null;
  private approaching = false;
  private lidSound: StaticSound | null = null;
  private readonly voice = new StalkerVoice(0.96);
  private lastState = "";
  private lastChases = 0;
  private readonly caught = document.createElement("div");
  private ownMeshes: Set<AbstractMesh> | null = null;
  private readonly losStart = new Vector3();
  private readonly losTo = new Vector3();
  private readonly losRay = new Ray(Vector3.Zero(), Vector3.Forward(), 1);
  private losTimer = 0;
  private losCached = false;
  /** Grace window after collecting the last key piece (J6) so Sora can climb to the barn loft first. */
  private barnGrace = 0;
  private barnLoftTriggered = false;
  private fadeOutElapsed = -1;

  constructor(
    private readonly game: Game,
    readonly models: HuntModels,
    private readonly vigil: Vigil,
    private readonly captureProgress: () => SaveData,
    private readonly saveProgress: () => Promise<SaveData>,
    private readonly villageAudio: VillageAudio | null = null,
    private readonly villageVoice: VillageVoice | null = null,
  ) {
    this.progress = new HuntProgress(game.flags, game.inventory);
    if (game.resumedSave?.checkpoint === "CP5") this.checkpoint = structuredClone(game.resumedSave);
    models.createPreview(game.camera);
    // A steady loop of her slow mud steps carries her approach under the house.
    models.onStep = null;
    this.restoreModels();
    for (const jar of models.jars) {
      game.interaction.add(`interact_jar_${jar.id}`, jar.root);
      // What lies on the cloth lights up, not the cloth: its edge is behind the jar's wall.
      const found = jar.contents.getChildMeshes(false).filter((m) => m.material !== models.krama);
      game.interaction.add(`interact_jar_contents_${jar.id}`, jar.contents, found);
    }
    game.bus.on("interact:use", ({ id }) => this.use(id));
    game.bus.on("interact:focus", ({ id }) => {
      if (!this.progress.available || !id.startsWith("interact_jar_")) return;
      const jar = models.jars.find((j) => id.endsWith(j.id));
      if (!jar) return;
      const taken = game.flags.get(`ep1.jar.${jar.id}.taken`, false);
      game.hints.show(
        taken ? "hint.jarEmpty" : jar.opening > 0.9 ? "hint.jarTake" : "hint.jarOpen",
        3,
      );
    });
    game.bus.on("noise:made", ({ source, position, loudness }) => {
      if (this.recovering || this.intro > 0 || !["player", "jar"].includes(source)) return;
      this.brain.hear(new Vector3(position.x, position.y, position.z), loudness, source === "jar");
    });
    this.caught.className = "walker-caught";
    this.caught.hidden = true;
    const text = document.createElement("p");
    text.textContent = t("caught.page.hunt");
    this.caught.append(text);
    document.body.append(this.caught);
    game.scene.onDisposeObservable.addOnce(() => this.caught.remove());
  }

  get restarting(): boolean {
    return this.recovering;
  }

  get inspectingWardrobe(): boolean {
    return this.brain.inspectingWardrobe && !!this.hiding?.wardrobe;
  }

  /** Instant in-place checkpoint reset so retries never require a full web reload. */
  resetForRetry(saved: SaveData): void {
    this.catchGen++;
    this.updateApproach(null);
    this.voice.stop();
    this.brain.reset();
    this.fadeOutElapsed = -1;
    this.models.unlight();
    this.models.setPresence(0, 0);
    this.caught.hidden = true;
    this.lastState = "";
    this.wasInspecting = false;
    this.hiding?.exit(false);
    this.hiding?.shutAll();
    this.entries.length = 0;
    this.intro = 0;
    this.assembly = -1;
    this.recovering = false;
    this.barnGrace = 0;
    this.barnLoftTriggered = false;
    this.brain.barnEntryLocked = false;
    this.checkpoint = saved.checkpoint === "CP5" ? structuredClone(saved) : null;
    this.restoreModels();
  }
  /** 0–1 horror danger level for dynamic heartbeat, stamina adrenaline, & vignette. */
  get danger(): number {
    if (!this.brain.active || this.recovering || this.intro > 0) return 0;
    const dist = Vector3.Distance(this.game.camera.globalPosition, this.brain.position);
    const near = Math.max(0, Math.min(1, (12 - dist) / 10));
    if (this.brain.state === "chasing") return Math.max(0.72, near);
    if (this.brain.state === "investigating") return Math.max(0.4, near * 0.85);
    return near * 0.55;
  }

  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const recApproach = await audio.load(ep1AudioUrls("sfx_ep1_ghost_steps_under"));
    if (recApproach) {
      this.approach = await audio.spatialSound(
        "roamer_approach_under",
        recApproach,
        "threat",
        this.brain.position,
        {
          panning: "HRTF",
          loop: true,
          minDistance: 6.0,
          maxDistance: 40,
          rolloffFactor: 0.65,
          volume: 0,
        },
      );
    }
    this.lidSound = await audio.spatialSound(
      "jar_lid_scrape",
      audio.buffer(jarLid(rate, seededRandom(1205)), rate),
      "sfx",
      CP5_FEET,
      { minDistance: 2, volume: 0.45 },
    );
    await this.voice.load(audio, "roamer", 1210);
  }

  /** Tracks her looping under-house footsteps at her 3D position. */
  private updateApproach(feet: Vector3 | null, volume = 0.78): void {
    const sound = this.approach;
    if (!sound) return;
    if (!feet) {
      if (this.approaching) sound.stop();
      this.approaching = false;
      return;
    }
    sound.spatial.position = feet.add(new Vector3(0, 1.35, 0));
    sound.spatial.update?.();
    sound.volume = volume;
    if (!this.approaching) sound.play();
    this.approaching = true;
  }

  update(dt: number): void {
    this.models.updateJars(dt);
    if (this.fadeOutElapsed >= 0) {
      this.fadeOutElapsed += dt;
      const span = 1.2;
      const k = Math.max(0, 1 - easeBetween(0, span, this.fadeOutElapsed));
      this.models.setPresence(k);
      if (this.fadeOutElapsed >= span) {
        this.fadeOutElapsed = -1;
        this.models.unlight();
        this.models.setPresence(0, 0);
      }
    }
    if (
      this.game.flags.get("ep1.ritual.tokenPlaced", false) ||
      this.game.flags.get("ep1.ritual.ready", false) ||
      this.game.flags.get("ep1.chest.bronze_token.taken", false) ||
      this.game.inventory.has("bronze_token")
    ) {
      this.layToRest();
      return;
    }
    if (!this.progress.available || this.recovering) return;
    const g = this.game,
      hidingSpot = this.hiding?.wardrobe ?? null,
      currentArena = arenaAt(g.player.feet),
      onBarnLoft = inBarnLoft(g.player.feet),
      inside = currentArena !== null || (!!hidingSpot && inHunt(hidingSpot.front)),
      barnKeyTaken = g.flags.get("ep1.jar.J6.taken", false);
    // Keep the ghost out of the rice barn until Sora takes the last key piece (J6) and has time to climb the loft.
    if (
      currentArena?.id === "barn" &&
      barnKeyTaken &&
      !this.barnLoftTriggered &&
      this.brain.arena.id !== "barn" &&
      !g.cutscene
    ) {
      this.barnLoftTriggered = true;
      this.barnGrace = 6.5;
      g.hints.show("note.barnClimbLoft", 8);
    }
    if (this.barnGrace > 0 && !g.cutscene) {
      if (onBarnLoft && g.player.feet.y >= 3.0) {
        this.barnGrace = Math.min(this.barnGrace, 1.0);
      }
      this.barnGrace = Math.max(0, this.barnGrace - dt);
      if (this.barnGrace <= 0) {
        this.brain.barnEntryLocked = false;
        if (currentArena?.id === "barn" || onBarnLoft) {
          if (this.brain.state === "idle") {
            this.brain.start(BARN_ARENA);
          } else if (this.brain.arena.id !== "barn") {
            this.brain.enter(BARN_ARENA);
          }
          this.intro = 0.65;
        }
      }
    }
    this.brain.barnEntryLocked = !barnKeyTaken || this.barnGrace > 0;
    if (inside && !g.cutscene && !this.progress.started) {
      g.flags.set("ep1.hunt.started", true);
      g.flags.set("ep1.checkpoint", "CP5");
      g.flags.set("ep1.clock", "02:05");
      this.commit();
      g.bus.emit("sequence:start", { id: "A3-03" });
    }
    if (this.progress.started && this.brain.state === "idle" && inside && !g.cutscene) {
      g.stopInspecting();
      g.satchel.close();
      g.sketchbook?.close();
      // If Sora enters the rice barn before taking J6, start the roamer under the house so she stays out until J6 is collected.
      const startArena =
        currentArena?.id === "barn" && this.brain.barnEntryLocked
          ? HOUSE_ARENA
          : (currentArena ?? HOUSE_ARENA);
      this.brain.start(startArena);
      this.intro = startArena.id === "house" && currentArena?.id === "barn" ? 0 : 2.5;
      if (currentArena?.id !== "barn") {
        g.hints.show("hint.underHouse", 12);
        this.say("E1-A3-03-1");
      }
    }
    // The ground floor and active rice barn are the danger zones; upstairs and the yard remain safe.
    if (this.progress.started) {
      g.threatActive =
        inside || (onBarnLoft && this.brain.active && this.brain.arena.id === "barn");
    }
    if (inside) {
      g.satchel.close();
      g.sketchbook?.close();
    }
    if (this.brain.active && !g.cutscene) {
      this.intro = Math.max(0, this.intro - dt);
      if (this.intro <= 0) {
        this.losTimer -= dt;
        if (this.losTimer <= 0) {
          this.losTimer = 0.1;
          this.losCached = this.canSeeSora();
        }
        this.brain.appeased = g.flags.get("ep1.chanthou.appeased", false);
        const hidingState = this.hiding
          ? {
              concealed: this.hiding.concealed,
              wardrobe: hidingSpot
                ? { front: hidingSpot.front, at: hidingSpot.root.position }
                : null,
              entering: this.hiding.entering,
              quiet: this.hiding.quiet,
            }
          : undefined;
        this.brain.update(
          dt,
          g.player.feet,
          this.vigil.lamp.state === "open",
          this.losCached,
          hidingState,
        );
      }
      const peering = this.inspectingWardrobe ? hidingSpot : null;
      if (peering && !this.wasInspecting) {
        this.wasInspecting = true;
        const slats = peering.front.add(new Vector3(0, 1.45, 0));
        this.villageAudio?.play("preayNeck", slats, 1.05, 0.9);
      } else if (!peering) {
        this.wasInspecting = false;
      }
      const state = this.brain.state;
      if (this.brain.chases !== this.lastChases) {
        this.lastChases = this.brain.chases;
        this.villageAudio?.playScare("chase", this.brain.position);
        g.player.jolt?.(0.6);
      }
      this.models.pose(
        this.brain.position,
        this.brain.direction,
        this.brain.elapsed,
        Math.min(1, Math.max(0, 1 - this.intro)),
        state === "chasing",
        this.brain.surging,
        g.camera.globalPosition,
      );
      // Her slow mud steps warn Sora she is coming under the house.
      this.updateApproach(
        this.intro < 1.2 ? this.brain.position : null,
        peering ? 0.65 : state === "chasing" ? 1.18 : state === "investigating" ? 1.05 : 0.94,
      );
      this.lastState = state;
      if (this.brain.state === "caught") {
        void this.restart();
        return;
      }
    } else if (this.lastState) {
      this.models.unlight();
      this.updateApproach(null);
      this.lastState = "";
    }
    if (
      !inside &&
      !g.cutscene &&
      !g.sketchbook?.isBusy &&
      !g.sketchbook?.isOpen &&
      !g.satchel.isOpen &&
      this.entries.length
    ) {
      const entries = this.entries.splice(0);
      g.sketchbook?.restore(entries.slice(0, -1));
      g.sketchbook?.record(entries.at(-1)!);
    }
    if (this.assembly >= 0) {
      this.assembly = Math.min(1, this.assembly + dt / 1.1);
      if (this.assembly >= 1) this.finishAssembly();
    }
    const pieces = FRAGMENT_IDS.map((id) => g.inventory.has(id));
    const carryingKey = g.inventory.has("brass_key");
    this.models.showPreview(
      (g.satchel.isOpen || this.assembly >= 0) && (pieces.some(Boolean) || carryingKey),
      pieces,
      this.progress.assembled,
      Math.max(0, this.assembly),
    );
    const state = `${this.progress.pieces}:${this.progress.assembled}:${inside}:${this.assembly >= 0}:${carryingKey}`;
    if (state !== this.actionState) {
      this.actionState = state;
      g.satchel.setAction(
        !pieces.some(Boolean) && !carryingKey
          ? null
          : {
              label: this.progress.assembled
                ? t("satchel.keyAssembled")
                : inside
                  ? t("satchel.findSafe")
                  : this.progress.pieces < 3
                    ? t("satchel.keyPieces", { n: this.progress.pieces })
                    : t("satchel.fitPieces"),
              enabled:
                !inside &&
                !this.progress.assembled &&
                this.progress.pieces === 3 &&
                this.assembly < 0,
              perform: () => this.beginAssembly(),
            },
      );
    }
  }

  /** The floor, posts, jars and stored clutter occlude sight; the held lamp does not. */
  canSeeSora(): boolean {
    if (!inHunt(this.game.player.feet)) return false;
    const bp = this.brain.position;
    const start = this.losStart.set(bp.x, bp.y + 1.4, bp.z);
    const end = this.game.camera.globalPosition;
    const to = this.losTo.set(end.x - start.x, end.y - start.y, end.z - start.z);
    const length = to.length();
    if (length < 0.01) return true;
    if (!this.ownMeshes) {
      this.ownMeshes = new Set<AbstractMesh>([
        ...this.models.roamer.getChildMeshes(),
        ...this.vigil.heldMeshes,
      ]);
    }
    const own = this.ownMeshes;
    this.losRay.origin.copyFrom(start);
    this.losRay.direction.copyFromFloats(to.x / length, to.y / length, to.z / length);
    this.losRay.length = length;
    const hit = this.game.scene.pickWithRay(
      this.losRay,
      (m) =>
        m.isEnabled() && m.isVisible && m.visibility > 0 && m.renderingGroupId === 0 && !own.has(m),
    );
    return !hit?.hit || hit.distance >= length - 0.12;
  }

  private use(id: string): void {
    const g = this.game;
    if (
      !this.progress.started ||
      this.recovering ||
      g.cutscene ||
      g.satchel.isOpen ||
      g.sketchbook?.isOpen
    )
      return;
    const jar = this.models.jars.find(
      (j) => id === `interact_jar_${j.id}` || id === `interact_jar_contents_${j.id}`,
    );
    if (!jar || !inHunt(g.player.feet)) return;
    if (this.progress.open(jar.id)) {
      this.models.slideLidFrom(jar.id, this.game.player.feet);
      this.models.jarState(jar.id, true, false);
      g.bus.emit("noise:made", { source: "jar", loudness: 0.6, position: jar.root.position });
      if (this.lidSound) {
        this.lidSound.spatial.position = jar.root.position.clone();
        this.lidSound.spatial.update?.();
        this.lidSound.play();
      }
      g.hints.show("hint.jarTake", 4);
      this.onJarOpened?.(jar);
    } else {
      if (jar.opening < 0.9 || !this.progress.take(jar.id)) return;
      this.models.jarState(jar.id, true, true);
      const spec = JARS.find((j) => j.id === jar.id)!;
      if (spec.contents === "key") {
        if (spec.id === "J6") {
          this.barnLoftTriggered = true;
          this.barnGrace = 8.0;
          this.brain.barnEntryLocked = true;
          g.hints.show("note.barnClimbLoft", 9);
          this.villageAudio?.play("ghostRattle", BARN_ROUTE[0], 0.95);
        } else {
          g.hints.show(
            this.progress.pieces === 3 ? "note.fragmentsReady" : "note.fragmentFound",
            7,
          );
        }
        if (this.progress.pieces === 3) this.remember("SB-A3-04");
      } else if (spec.contents === "lore") {
        this.remember("L2");
        g.hints.show("note.jarLore", 5);
      } else if (spec.contents === "gate") g.hints.show("note.barnKey", 5);
      else g.hints.show("note.jarOil", 4);
    }
    this.commit();
  }

  private beginAssembly(): void {
    const g = this.game;
    if (
      this.assembly >= 0 ||
      inHunt(g.player.feet) ||
      g.cutscene ||
      !g.satchel.isOpen ||
      this.progress.pieces !== 3 ||
      this.progress.assembled
    )
      return;
    g.stopInspecting();
    g.gated.holdStill = true;
    g.gated.holdLook = true;
    g.cutscene = true;
    this.assembly = 0;
  }

  private finishAssembly(): void {
    const g = this.game;
    // Hide intermediate inventory events while the single recipe is committed.
    g.satchel.close();
    if (this.progress.assemble()) {
      this.remember("SB-A3-05");
      this.commit();
      g.hints.show("note.keyAssembled", 8);
      this.say("E1-A3-04-1");
      g.bus.emit("sequence:end", { id: "A3-04" });
    }
    this.assembly = -1;
    g.cutscene = false;
    g.gated.holdStill = false;
    g.gated.holdLook = false;
    g.toggleSatchel();
  }

  private remember(id: string): void {
    const g = this.game;
    const written = new Set([
      ...g.flags.get("sketchbook.written", "").split(",").filter(Boolean),
      ...(g.sketchbook?.written ?? []),
      id,
    ]);
    g.flags.set("sketchbook.written", [...written].join(","));
    this.entries.push(id);
  }
  /** Later discoveries must survive another visit to the roamer at CP5. */
  refreshCheckpoint(): void {
    if (this.progress.started) this.checkpoint = structuredClone(this.captureProgress());
  }
  private commit(): void {
    this.refreshCheckpoint();
    // Keep CP5 jar openings, key fragments, and assembly durable across v2 death retries:
    // `saveProgress()` skips checkpoint updates while `threatActive` is true or already on CP5.
    if (
      this.checkpoint &&
      this.checkpoint.checkpoint === "CP5" &&
      (this.game.threatActive || this.game.checkpoints?.last?.checkpoint === "CP5")
    ) {
      void this.game.checkpoints
        ?.mark(this.checkpoint, checkpointLocation(this.checkpoint))
        .catch(() => undefined);
    }
    void this.saveProgress();
  }
  private restoreModels(): void {
    for (const jar of this.models.jars)
      this.models.jarState(
        jar.id,
        this.game.flags.get(`ep1.jar.${jar.id}.open`, false),
        this.game.flags.get(`ep1.jar.${jar.id}.taken`, false),
        true,
      );
    this.models.updateJars(0);
  }

  /** The seal is broken: the one under the house is gone. */
  layToRest(): void {
    this.catchGen++;
    this.brain.reset();
    this.brain.barnEntryLocked = false;
    this.barnGrace = 0;
    this.barnLoftTriggered = false;
    this.models.unlight();
    if (this.models.roamer.isEnabled() && this.fadeOutElapsed < 0) {
      this.fadeOutElapsed = 0;
    } else if (!this.models.roamer.isEnabled()) {
      this.models.setPresence(0, 0);
    }
    this.updateApproach(null);
    this.voice.stop();
  }

  private async restart(): Promise<void> {
    if (this.recovering || !this.checkpoint) return;
    this.recovering = true;
    const gen = ++this.catchGen;
    const g = this.game,
      saved = structuredClone(this.checkpoint);
    this.villageVoice?.stop(true);
    g.bus.emit("player:caught", { by: "under_house_roamer" });
    g.cutscene = true;
    g.threatActive = true;
    g.gated.holdStill = true;
    g.gated.holdLook = true;
    g.stopInspecting();
    g.satchel.close();
    g.hints.hide();
    const caughtInWardrobe = this.hiding?.wardrobe ?? null;
    if (caughtInWardrobe) {
      this.yankWardrobe?.(caughtInWardrobe.id);
      this.hiding?.exit(false);
    }
    g.camera.computeWorldMatrix();
    const forward = g.camera.getForwardRay().direction;
    this.models.confront(g.camera.globalPosition, forward, 0.6);
    await after(0.65);
    if (gen !== this.catchGen) return;
    this.caught.hidden = false;
    await after(0.65);
    if (gen !== this.catchGen) return;
    await g.fade.to(1, 0.4);
    if (gen !== this.catchGen) return;
    this.updateApproach(null);
    this.voice.stop();
    this.lastState = "";
    if (g.flags.get("ep1.opening.version", 0) >= 2 && g.checkpoints.last) {
      this.caught.hidden = true;
      await g.retryFromCheckpoint();
      return;
    }
    g.flags.load(saved.flags);
    g.inventory.load(saved.inventory);
    this.vigil.restoreCheckpoint(saved);
    g.sketchbook?.restore(
      String(saved.flags["sketchbook.written"] ?? "")
        .split(",")
        .filter(Boolean),
    );
    this.entries.length = 0;
    this.restoreModels();
    this.brain.reset();
    this.models.unlight();
    this.models.roamer.setEnabled(false);
    g.player.teleport(CP5_FEET, CP5_YAW);
    g.player.pitch = 0;
    g.player.resetStamina?.();
    this.caught.hidden = true;
    await g.fade.to(0, 0.65);
    if (gen !== this.catchGen) return;
    g.cutscene = false;
    g.threatActive = false;
    g.gated.holdStill = false;
    g.gated.holdLook = false;
    this.recovering = false;
    this.restarts++;
    g.hints.show("note.cp5Restart", 8);
  }

  private say(id: VillageLineId): void {
    if (this.villageVoice) {
      void this.villageVoice.say(id);
      return;
    }
    const line = VILLAGE_DIALOGUE[id];
    const speaker = villageSpeakerName(line.speaker, language);
    const text = language === "km" ? line.km : line.text;
    void this.game.subtitles.say(speaker, text, line.seconds);
  }
}
