import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Ray } from "@babylonjs/core/Culling/ray";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PhysicsRaycastResult } from "@babylonjs/core/Physics/physicsRaycastResult";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import type { PhysicsEngine } from "@babylonjs/core/Physics/v2/physicsEngine";
import { PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import type { Scene } from "@babylonjs/core/scene";
import type { BusName, SpatialOptions } from "@/audio/AudioSystem";
import type { DreadScore } from "@/audio/DreadScore";
import { seededRandom } from "@/audio/synth";
import type { Game } from "@/core/Game";
import { orientedBox } from "@/core/levelBuilder";
import { easeBetween } from "@/shared/motion/spring";
import { thunder } from "../audio/prologueSounds";
import * as sounds from "../audio/studioSounds";
import {
  HAUNT_TIMING,
  STUDIO_DOORS,
  along,
  inBackRoom,
  inBathroom,
  isDoorWalkablyOpen,
  runtime,
  studioScareFlag,
  type StudioDoorId,
  type StudioScareId,
} from "../data/studioScares";
import type { StudioLights } from "./Studio";
import { StudioBathVisuals } from "./StudioBathVisuals";
import { StudioFlamesAndSmoke } from "./StudioFlamesAndSmoke";
import { StudioGhost } from "./StudioGhost";
import type { StudioQuestAction } from "./StudioQuests";

/** The floor of every room on Sora's floor (runtime y). */
const FLOOR = 0;
/** The bathroom bulb's usual output (Studio.ts BATH_BULB). */
const BATH_BULB_FULL = 4.2;
const DEG = Math.PI / 180;

type Kind =
  | "thunder"
  | "doorCreak"
  | "doorOpen"
  | "doorClose"
  | "doorLatch"
  | "doorSlam"
  | "doorKnock"
  | "doorPound"
  | "bulbFlicker"
  | "neckCrack"
  | "rattle"
  | "powerDown";

type ScareLayer = "jumpscare" | "tro" | "subDrop";

export type DoorToggleResult = "opened" | "closed" | "locked";

interface SoundPool {
  voices: StaticSound[];
  volume: number;
  lastIndex: number;
}

interface DoorState {
  id: StudioDoorId;
  node: TransformNode;
  openRad: number;
  closedRad: number;
  ajarRad: number;
  angle: number;
  target: number;
  speed: number;
  closingLatch: "none" | "normal" | "slam";
  leafMin: Vector3;
  leafMax: Vector3;
  closedCenter: Vector3;
  closedHalfWidth: number;
  colliderNode: TransformNode | null;
  colliderBody: PhysicsBody | null;
  /** Keep Havok pre-step active for one frame after settling so final angle syncs cleanly. */
  settlePhysics: boolean;
}

interface ActiveFlash {
  elapsed: number;
  hold: number;
  lungeAt: number;
  cut: number;
  recover: number;
  keyPeak: number;
  rimPeak: number;
  startSpot: Vector3;
  lungeSpot: Vector3;
  currentPos: Vector3;
  lunged: boolean;
  vanished: boolean;
}

interface ClearSpotPair {
  spot: Vector3;
  lungeSpot: Vector3;
}

interface DelayedCue {
  left: number;
  run: () => void;
}

/**
 * Action-synced haunting controller for Sora's studio (Episode 1 prologue).
 *
 * Two focused haunts (zero idle timers):
 * 1. Lighting the hurricane lamp (F) -> very fast white-dress ghost 2.35 m ahead in the flare.
 * 2. Bathroom door knocking -> hollow wooden knocks on the closed `haunt_bath_door` as Sora
 *    approaches it from the back bedroom, right before she opens it and steps inside.
 */
export class StudioScares {
  private readonly scene: Scene;
  private readonly doors = new Map<StudioDoorId, DoorState>();
  private readonly sfx = new Map<Kind, SoundPool>();
  /** Non-spatial full-impact horror layers on the threat bus (never distance-attenuated). */
  private readonly scareLayers = new Map<ScareLayer, StaticSound>();
  private readonly cues: DelayedCue[] = [];
  private readonly bathDoorPos = runtime(2.42, 14.12, 1.25);
  private readonly rattleQuat = new Quaternion();
  private readonly rayHit = new PhysicsRaycastResult();
  private readonly prevLampDir = new Vector3();
  private hasPrevLampDir = false;
  private lampProbeTimer = 0;
  private ghostMeshSet = new Set<AbstractMesh>();
  private bathDrip: StaticSound | null = null;
  private bathFaucet: StaticSound | null = null;
  private ghost: StudioGhost | null = null;
  private ghostKey: SpotLight | null = null;
  private ghostRim: PointLight | null = null;
  private activeFlash: ActiveFlash | null = null;
  private pendingLampGhost = false;
  private lampGhostDelay = 0;
  private bathKnockRattle = 0;
  private altar: "waiting" | "fallen" = "waiting";
  private readonly altarWaiting: (() => void)[] = [];
  private bathVisuals: StudioBathVisuals | null = null;
  private flames: StudioFlamesAndSmoke | null = null;
  private faucetRunning = false;
  private bathFaucetAt: Vector3 | null = null;
  /** Optional callback fired right after the lamp-lit ghost appears and vanishes. */
  onLampGhost?: () => void;
  /** Optional callback to flare/gutter Sora's held hurricane lamp during the lamp scare. */
  onLampFlare?: (scale: number) => void;
  /** Optional callback fired right after the 3rd haunted bathroom door knock lands. */
  onBathKnock?: () => void;

  constructor(
    private readonly game: Game,
    private readonly lights: StudioLights,
    private readonly score: () => DreadScore,
  ) {
    this.scene = game.scene;
  }

  // ---------------------------------------------------------------- loading

  async load(): Promise<void> {
    const flags = this.game.flags;
    for (const mesh of this.scene.meshes) if (/_shard_\d+$/.test(mesh.name)) mesh.isVisible = false;

    // The four hinged doors, each with a solid Havok leaf.
    for (const id of Object.keys(STUDIO_DOORS) as StudioDoorId[]) {
      const node = this.group(id);
      if (!node) continue;
      const cfg = STUDIO_DOORS[id];
      const state: DoorState = {
        id,
        node,
        openRad: cfg.openDeg * DEG,
        closedRad: cfg.closedDeg * DEG,
        ajarRad: cfg.ajarDeg * DEG,
        angle: cfg.initialDeg * DEG,
        target: cfg.initialDeg * DEG,
        speed: 2.2,
        closingLatch: "none",
        leafMin: new Vector3(Infinity, Infinity, Infinity),
        leafMax: new Vector3(-Infinity, -Infinity, -Infinity),
        closedCenter: Vector3.Zero(),
        closedHalfWidth: 0.45,
        colliderNode: null,
        colliderBody: null,
        settlePhysics: false,
      };
      this.setupDoorCollider(state);
      this.doors.set(id, state);
      this.applyDoorAngle(state);
    }

    const bathDoor = this.doors.get("haunt_bath_door");
    if (bathDoor) {
      this.bathDoorPos.copyFrom(bathDoor.node.getAbsolutePosition());
      this.bathDoorPos.y = 1.25;
    }

    const marker = (name: string, fallback: Vector3) =>
      this.scene.getTransformNodeByName(`marker_${name}`)?.getAbsolutePosition().clone() ??
      fallback;
    const mirrorAt = marker("bath_mirror", runtime(1.72, 16.712, 1.57));
    this.bathFaucetAt = marker("bath_faucet_drip", runtime(1.605, 16.567, 0.839));

    const faucetNode = this.group("interact_bath_faucet");
    if (faucetNode) {
      const hit = CreateBox(
        "bath_faucet_pickup_volume",
        { width: 0.44, height: 0.26, depth: 0.26 },
        this.scene,
      );
      hit.position.copyFrom(faucetNode.getAbsolutePosition());
      hit.visibility = 0;
      hit.setParent(faucetNode);
    }

    this.bathVisuals = new StudioBathVisuals(this.scene, {
      mirrorAt,
      faucetAt: this.bathFaucetAt,
    });
    this.flames = new StudioFlamesAndSmoke(this.scene, this.game.preset.name === "low");

    try {
      this.ghost = await StudioGhost.load(this.scene);
      this.ghostMeshSet = new Set(this.ghost.meshes);
      this.makeGhostLights();
    } catch (error) {
      console.warn("[StudioScares] white-dress ghost failed to load", error);
    }

    // Restore telephone readiness if resuming after satchel/call (no blackout or candle snuff).
    if (flags.get("ep1.phone.answered", false) || this.game.inventory.has("satchel")) {
      this.altar = "fallen";
    }
  }

  /** Loads real horror recordings + non-spatial full-impact threat layers. */
  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const base = `${import.meta.env.BASE_URL}assets/ep1/audio/`;
    const loadClip = (file: string) => audio.load([`${base}${file}.ogg`, `${base}${file}.m4a`]);

    type Make = ((rate: number, rand: () => number) => Float32Array) | null;
    const list: [Kind, string[], Make, BusName, number, SpatialOptions][] = [
      [
        "thunder",
        ["sfx_ep1_studio_thunder", "sfx_ep1_studio_thunder_2", "sfx_ep1_studio_thunder_3"],
        thunder,
        "threat",
        1,
        { minDistance: 30, volume: 0.95 },
      ],
      [
        "doorCreak",
        ["sfx_ep1_studio_door_creak_1", "sfx_ep1_studio_door_creak_2"],
        sounds.creak,
        "sfx",
        2,
        { minDistance: 1.8, volume: 0.78 },
      ],
      [
        "doorOpen",
        ["sfx_ep1_studio_door_open"],
        sounds.creak,
        "sfx",
        2,
        { minDistance: 1.8, volume: 0.82 },
      ],
      [
        "doorClose",
        ["sfx_ep1_studio_door_close", "sfx_ep1_studio_door_close_2"],
        sounds.doorClose,
        "sfx",
        2,
        { minDistance: 2.0, volume: 0.86 },
      ],
      [
        "doorLatch",
        ["sfx_ep1_studio_door_latch"],
        sounds.doorLatch,
        "sfx",
        2,
        { minDistance: 1.5, volume: 0.78 },
      ],
      [
        "doorSlam",
        ["sfx_ep1_studio_door_slam"],
        sounds.doorClose,
        "sfx",
        1,
        { minDistance: 2.8, volume: 0.9 },
      ],
      [
        "doorKnock",
        ["sfx_ep1_studio_knock_1", "sfx_ep1_studio_knock_2", "sfx_ep1_studio_knock_3"],
        sounds.doorLatch,
        "threat",
        1,
        { minDistance: 3.5, volume: 1.55 },
      ],
      [
        "doorPound",
        ["sfx_ep1_door_pound_1", "sfx_ep1_door_pound_2"],
        sounds.doorClose,
        "threat",
        1,
        { minDistance: 3.5, volume: 1.65 },
      ],
      [
        "bulbFlicker",
        ["sfx_ep1_studio_bulb_flicker", "sfx_ep1_taxi_elec_flicker"],
        null,
        "sfx",
        2,
        { minDistance: 3.5, volume: 0.95 },
      ],
      [
        "neckCrack",
        ["sfx_ep1_preay_neck_1", "sfx_ep1_preay_neck_2"],
        null,
        "threat",
        1,
        { minDistance: 6, volume: 1.75 },
      ],
      [
        "rattle",
        ["sfx_ep1_preay_rattle"],
        sounds.throatRattle,
        "threat",
        1,
        { minDistance: 6, volume: 1.5 },
      ],
      ["powerDown", [], sounds.powerDown, "sfx", 1, { minDistance: 6, volume: 0.72 }],
    ];

    // Full-volume non-spatial horror layers on the threat bus (master limiter keeps peaks clean).
    const layers: [
      ScareLayer,
      string | null,
      (rate: number, rand: () => number) => Float32Array,
      number,
    ][] = [
      ["jumpscare", "sfx_ep1_ghost_jumpscare", sounds.erhuDread, 0.96],
      ["tro", "sfx_ep1_village_tro_scare", sounds.erhuDread, 0.72],
      ["subDrop", null, sounds.deadAirDrop, 1.0],
    ];

    await Promise.all([
      ...list.map(async ([kind, clips, make, bus, copies, options], i) => {
        const loaded = (await Promise.all(clips.map((c) => loadClip(c)))).filter(
          (b): b is AudioBuffer => b !== null,
        );
        const buffers = loaded.length
          ? loaded
          : make
            ? [audio.buffer(make(rate, seededRandom(1940 + i)), rate)]
            : [];
        const voices: StaticSound[] = [];
        for (let b = 0; b < buffers.length; b++)
          for (let v = 0; v < copies; v++)
            voices.push(
              await audio.spatialSound(
                `studio_${kind}_${b}_${v}`,
                buffers[b],
                bus,
                Vector3.Zero(),
                options,
              ),
            );
        if (voices.length) this.sfx.set(kind, { voices, volume: voices[0].volume, lastIndex: -1 });
      }),
      ...layers.map(async ([name, clip, make, volume], i) => {
        const buf =
          (clip ? await loadClip(clip) : null) ??
          audio.buffer(make(rate, seededRandom(2040 + i)), rate);
        this.scareLayers.set(
          name,
          await audio.sound(`studio_scare_${name}`, buf, "threat", volume),
        );
      }),
    ]);

    const faucetPos = this.bathFaucetAt ?? runtime(1.605, 16.567, 0.839);
    const dripBuf = await loadClip("amb_ep1_bath_drip");
    if (dripBuf) {
      this.bathDrip = await audio.spatialSound("studio_bath_drip", dripBuf, "sfx", faucetPos, {
        loop: true,
        minDistance: 0.7,
        maxDistance: 7.5,
        volume: 0.3,
      });
      this.bathDrip.play();
    }
    const faucetBuf = await loadClip("amb_ep1_bath_faucet");
    if (faucetBuf)
      this.bathFaucet = await audio.spatialSound(
        "studio_bath_faucet",
        faucetBuf,
        "sfx",
        faucetPos,
        {
          loop: true,
          minDistance: 1.0,
          maxDistance: 11.0,
          volume: 0.64,
        },
      );
    if (this.faucetRunning) this.bathFaucet?.play();
  }

  /** Rebuilds the bathroom mirror RTT render list and flame micro-light lists after rigid-hierarchy batching. */
  refreshMirrorRenderList(): void {
    this.bathVisuals?.refreshMirrorRenderList();
    this.flames?.refreshLightLists();
  }

  /**
   * Reveals the white-dress ghost and FX meshes once behind the black loading curtain so
   * every shader and GPU pipeline compiles upfront (zero mid-scare hitching).
   */
  prepareWarm(): () => void {
    const shown: AbstractMesh[] = [];
    for (const mesh of [
      ...(this.bathVisuals?.warmupMeshes() ?? []),
      ...(this.flames?.warmupMeshes() ?? []),
    ]) {
      if (!mesh.isVisible) {
        mesh.isVisible = true;
        shown.push(mesh);
      }
    }
    let warmObs: ReturnType<Scene["onBeforeRenderObservable"]["add"]> | null = null;
    if (this.ghost) {
      this.ghost.place(runtime(2.0, 3.0, FLOOR), 0);
      this.ghost.setWarmMode("solid");
      let frame = 0;
      warmObs = this.scene.onBeforeRenderObservable.add(() => {
        this.ghost?.setWarmMode(Math.floor(frame++ / 3) % 2 ? "solid" : "fading");
      });
      if (this.ghostKey) this.ghostKey.intensity = 5;
      if (this.ghostRim) this.ghostRim.intensity = 1;
    }
    return () => {
      if (warmObs) this.scene.onBeforeRenderObservable.remove(warmObs);
      for (const mesh of shown) mesh.isVisible = false;
      this.unlightGhost();
      this.ghost?.hide();
    };
  }

  // ---------------------------------------------------------------- user-action haunt hooks

  /**
   * Taking the satchel arms the studio telephone cleanly (no blackout or candle omen).
   */
  onItemTaken(item: string): void {
    if (item === "satchel" && this.altar === "waiting") {
      this.altar = "fallen";
      for (const done of this.altarWaiting.splice(0)) done();
    }
  }

  /**
   * Quest-action haunt:
   * - `lampLit` (pressing F to light the hurricane lamp): very fast ghost directly ahead in the flare.
   */
  onQuestAction(action: StudioQuestAction): void {
    if (action === "lampLit" && !this.done("lampFlare") && !this.activeFlash) {
      // Let the match catch the wick first, then trigger the instant Sora has a verified
      // wall-free, furniture-free sightline ahead (never spawning behind or inside a wall).
      this.pendingLampGhost = true;
      this.lampGhostDelay = 0.24;
      this.lampProbeTimer = 0;
      this.hasPrevLampDir = false;
    }
  }

  /**
   * Plays a chilling 3-knock wooden door haunting spatialized directly at the closed
   * `haunt_bath_door` as Sora approaches before stepping inside (no ghost spawn).
   * Cancels any remaining knocks immediately if Sora opens the door or enters first.
   */
  private triggerBathDoorKnocks(): void {
    this.game.flags.set(studioScareFlag("bathKnock"), true);
    this.score().pressure(0.28);
    this.lights.flickerBathBulb(0.55);

    const strike = (kind: Kind, rattle: number, stingFirst: boolean) => {
      if (this.isDoorOpen("haunt_bath_door") || inBathroom(this.game.camera.globalPosition)) return;
      this.play(kind, this.bathDoorPos, 1.0);
      this.bathKnockRattle = rattle;
      if (stingFirst) this.score().sting("drop", 0.52);
    };

    // Immediate first knock on approach so it always lands cleanly before opening the door.
    strike("doorKnock", 0.22, true);
    this.after(0.34, () => strike("doorKnock", 0.22, false));
    this.after(0.7, () => strike("doorPound", 0.26, false));
    this.after(1.05, () => this.onBathKnock?.());
  }

  /** Post-call hook: studio lights remain steady and no post-call jumpscare fires. */
  onPhoneAnswered(): void {
    this.score().pressure(0.18);
  }

  /**
   * Triggers the 3-beat cinematic Studio lamp apparition at a physics-verified clear spot:
   * 1. Reveal (`0.00–0.22s`): dead-air vacuum + `sfx_ep1_ghost_jumpscare` reveal hit,
   *    cold ghost breath, hurricane lamp surges bright on her pale staring face (head tilted).
   * 2. Broken-neck lunge (`0.22–0.48s`): bone-dry neck crack + Ju-On rattle + Khmer tro sting
   *    riding under the jumpscare tail as her neck snaps to the opposite side and she lunges
   *    forward under a razor-short horror strobe.
   * 3. Blackout cut (`0.48–0.64s`) & recovery (`0.64–0.98s`): pitch-dark snap takes her away
   *    instantaneously; the lamp sputters back up.
   */
  private triggerLampApparition(pair: ClearSpotPair): void {
    const ghost = this.ghost;
    this.game.flags.set(studioScareFlag("lampFlare"), true);
    if (!ghost) return;

    const eye = this.game.camera.globalPosition;
    const { spot, lungeSpot } = pair;
    ghost.placeFacing(spot, eye);
    ghost.animate({
      eye,
      time: 0,
      neckRoll: 0.3,
      hunch: 0.16,
      twitch: 0.12,
      lungeTrail: 0,
    });
    ghost.setPresence(0.06, eye);
    ghost.setEmissiveBoost(0.28);

    this.aimGhostLightsFor(spot, eye);
    this.lights.mainsDip(0.88);
    this.onLampFlare?.(1.62);

    // Beat 1 Audio: instant dead-air vacuum + unified ghost-appear jumpscare + icy close breath.
    this.game.audio?.duckAmbience(0.05, 0.02);
    this.playLayer("jumpscare", 0.96);
    // Ghost breath sound intentionally removed.
    this.play("bulbFlicker", spot, 0.85);
    this.score().pressure(0.75);

    this.activeFlash = {
      elapsed: 0,
      hold: HAUNT_TIMING.apparitionHold,
      lungeAt: 0.22,
      cut: HAUNT_TIMING.apparitionCut,
      recover: 0.34,
      keyPeak: 25,
      rimPeak: 4.5,
      startSpot: spot.clone(),
      lungeSpot: lungeSpot.clone(),
      currentPos: spot.clone(),
      lunged: false,
      vanished: false,
    };
    if (this.ghostKey) this.ghostKey.intensity = 25 * 0.92;
    if (this.ghostRim) this.ghostRim.intensity = 4.5 * 0.92;
  }

  // ---------------------------------------------------------------- public hooks

  /** Resolves once the satchel brownout has finished (arms the telephone in Prologue.ts). */
  altarFallen(): Promise<void> {
    if (this.altar === "fallen") return Promise.resolve();
    return new Promise((done) => this.altarWaiting.push(done));
  }

  get altarDone(): boolean {
    return this.altar !== "waiting";
  }

  get faucetIsRunning(): boolean {
    return this.faucetRunning;
  }

  isDoorOpen(id: StudioDoorId): boolean {
    const d = this.doors.get(id);
    if (!d) return false;
    return isDoorWalkablyOpen(d.target, d.openRad, d.closedRad);
  }

  isDoorLocked(id: StudioDoorId): boolean {
    void id;
    return false;
  }

  /** Opens or closes any hinged door smoothly, with solid Havok physics and latch audio. */
  toggleDoor(id: StudioDoorId): DoorToggleResult {
    const d = this.doors.get(id);
    if (!d) return "closed";
    const at = d.node.getAbsolutePosition();
    const opening = !this.isDoorOpen(id);
    d.target = opening ? d.openRad : d.closedRad;
    d.speed = id === "haunt_balcony_door" ? 1.85 : 2.45;
    if (opening) {
      d.closingLatch = "none";
      if (id === "haunt_bath_door") this.bathKnockRattle = 0;
      this.play("doorLatch", at, id === "haunt_balcony_door" ? 0.82 : 0.7);
      this.play("doorOpen", at, 0.82);
    } else {
      d.closingLatch = "normal";
      this.play("doorCreak", at, 0.48);
    }
    if (id === "haunt_balcony_door" && opening) this.flames?.pulseDraught(0.85, 0.25, -0.95);
    return opening ? "opened" : "closed";
  }

  playDoorLatch(at: Vector3): void {
    this.play("doorLatch", at, 0.76);
  }

  playDoorOpen(at: Vector3): void {
    this.play("doorLatch", at, 0.7);
    this.play("doorOpen", at, 0.85);
  }

  toggleBathDoor(): void {
    this.toggleDoor("haunt_bath_door");
  }

  toggleFaucet(): void {
    this.setFaucetRunning(!this.faucetRunning);
    this.play("doorLatch", this.bathFaucetAt ?? this.game.camera.globalPosition, 0.3);
  }

  /** The bedroom wardrobe's doors: lighter than a room's, and shut with a click. */
  playCupboard(at: Vector3, opening: boolean): void {
    this.play("doorCreak", at, opening ? 0.4 : 0.26);
    this.play("doorLatch", at, opening ? 0.3 : 0.5);
  }

  onShelfCandleSnuffed(): void {
    this.flames?.extinguish("shelf", true);
  }

  stopLoops(): void {
    this.bathDrip?.stop();
    this.bathFaucet?.stop();
    this.bathVisuals?.setMirrorActive(false);
    this.game.atmosphere.dim = 1;
    this.onLampFlare?.(1);
    this.unlightGhost();
    this.ghost?.hide();
    this.game.audio?.duckAmbience(1, 0.2);
  }

  playStormThunder(at: Vector3): void {
    this.play("thunder", at, 0.85);
  }

  // ---------------------------------------------------------------- each frame

  update(dt: number, ringing = false): void {
    void ringing;
    const game = this.game;
    const eye = game.camera.globalPosition;
    const bathLight = (this.lights.bathBulb.intensity / BATH_BULB_FULL) * this.lights.power;
    this.bathVisuals?.setMirrorActive(inBathroom(eye), eye, Math.min(1.15, bathLight));
    this.bathVisuals?.update(dt);
    this.stepDoors(dt);

    const balcony = this.doors.get("haunt_balcony_door");
    const balconyOpen = balcony
      ? Math.min(
          1,
          Math.abs(balcony.angle - balcony.closedRad) / Math.max(0.1, Math.abs(balcony.openRad)),
        )
      : 0;
    this.flames?.setPower(this.lights.power);
    this.flames?.update(dt, balconyOpen);

    // Lamp-lit apparition: fires only when Sora has a real, physics+mesh-verified clear sightline
    // with generous 360° body clearance and solid floor beneath her (NEVER behind or inside a wall).
    if (
      this.pendingLampGhost &&
      !this.done("lampFlare") &&
      !this.activeFlash &&
      !game.cutscene &&
      game.flags.get("ep1.studio.lampLit", false)
    ) {
      this.lampGhostDelay = Math.max(0, this.lampGhostDelay - dt);
      this.lampProbeTimer = Math.max(0, this.lampProbeTimer - dt);
      if (this.lampGhostDelay <= 0 && this.lampProbeTimer <= 0) {
        this.lampProbeTimer = 0.045;
        const forward = game.camera.getDirection(Vector3.Forward());
        const flat = new Vector3(forward.x, 0, forward.z);
        const flatLen = flat.length();
        if (flatLen > 1e-4) {
          flat.scaleInPlace(1 / flatLen);
          // Avoid triggering mid-whip while the player is rapidly spinning 180° away from a wall;
          // once their turn settles into open room space, she appears dead-center in frame.
          const steady = !this.hasPrevLampDir || Vector3.Dot(this.prevLampDir, flat) > 0.965;
          this.prevLampDir.copyFrom(flat);
          this.hasPrevLampDir = true;
          if (steady) {
            const pair = this.findClearLampGhostSpot(eye, forward, flat);
            if (pair) {
              this.pendingLampGhost = false;
              this.triggerLampApparition(pair);
              this.after(HAUNT_TIMING.apparitionHold + HAUNT_TIMING.apparitionCut + 0.08, () =>
                this.onLampGhost?.(),
              );
            }
          }
        }
      }
    }

    // Hollow knocking from behind the closed bathroom door as Sora returns to the back room
    // after Vuthy's phone call (never right as she wakes up in bed before checking her desk).
    if (
      !this.done("bathKnock") &&
      !game.cutscene &&
      game.flags.get("ep1.phone.answered", false) &&
      inBackRoom(eye) &&
      !inBathroom(eye) &&
      !this.isDoorOpen("haunt_bath_door") &&
      along(eye, this.bathDoorPos) <= HAUNT_TIMING.bathKnockRadius
    ) {
      this.triggerBathDoorKnocks();
    }

    for (let i = this.cues.length - 1; i >= 0; i--) {
      const cue = this.cues[i];
      cue.left -= dt;
      if (cue.left <= 0) {
        this.cues.splice(i, 1);
        cue.run();
      }
    }

    if (this.bathKnockRattle > 0) {
      this.bathKnockRattle = Math.max(0, this.bathKnockRattle - dt);
      const bathDoor = this.doors.get("haunt_bath_door");
      if (bathDoor) {
        const shake =
          this.bathKnockRattle > 0
            ? Math.sin(this.bathKnockRattle * 72) * (this.bathKnockRattle / 0.26) * 0.028
            : 0;
        Quaternion.RotationAxisToRef(Vector3.UpReadOnly, bathDoor.angle + shake, this.rattleQuat);
        if (bathDoor.node.rotationQuaternion) {
          bathDoor.node.rotationQuaternion.copyFrom(this.rattleQuat);
        } else {
          bathDoor.node.rotationQuaternion = this.rattleQuat.clone();
        }
      }
    }

    this.stepActiveFlash(dt);
  }

  private after(seconds: number, run: () => void): void {
    this.cues.push({ left: seconds, run });
  }

  /**
   * 3-beat cinema choreography:
   * - `0..lungeAt`: intense staring reveal in the bright hurricane-lamp flare.
   * - `lungeAt..hold`: dry neck-snap + shock slam + swift floating lunge closer under flickering strobe.
   * - `hold..hold+cut`: hard blackout cut — she vanishes instantaneously.
   * - `hold+cut..hold+cut+recover`: hurricane lamp sputters back to normal warmth.
   */
  private stepActiveFlash(dt: number): void {
    const flash = this.activeFlash;
    if (!flash) return;
    flash.elapsed += dt;
    const t = flash.elapsed;
    const eye = this.game.camera.globalPosition;

    if (t < flash.hold) {
      const ghost = this.ghost;
      let neckRoll: number;
      let hunch: number;
      let twitch: number;
      let lungeTrail = 0;
      let keyMult: number;
      let rimMult: number;
      let lampMult: number;
      let emissive: number;
      let presence = 1;

      if (t < flash.lungeAt) {
        // Beat 1: swift C2 emergence out of the flaring lamp dark into cold tense eye-lock.
        const k = t / Math.max(0.01, flash.lungeAt);
        const emerge = easeBetween(0, 0.13, t);
        const shiver = Math.sin(t * 38) * 0.08 + Math.sin(t * 67) * 0.04;
        flash.currentPos.copyFrom(flash.startSpot);
        presence = 0.06 + 0.94 * emerge;
        neckRoll = 0.28 + 0.08 * k;
        hunch = 0.14 + 0.08 * k;
        twitch = 0.1 + 0.15 * k;
        keyMult = (0.95 + 0.18 * (1 - k) + shiver) * (0.28 + 0.72 * emerge);
        rimMult = (0.95 + shiver) * (0.28 + 0.72 * emerge);
        lampMult = 1.62 - 0.55 * k + shiver * 1.4;
        emissive = 0.34 + 0.14 * k;
        this.game.atmosphere.dim = 0.86;
      } else {
        // Beat 2: violent broken-neck snap + shock slam + swift floating lunge toward Sora!
        if (!flash.lunged) {
          flash.lunged = true;
          const headPos = new Vector3(
            flash.currentPos.x,
            flash.currentPos.y + 1.56,
            flash.currentPos.z,
          );
          this.play("neckCrack", headPos, 1.0);
          this.play("rattle", headPos, 0.98);
          this.playLayer("tro", 0.68);
          this.score().sting("shock", 0.72);
          this.game.atmosphere.scare();
          this.game.player.jolt(0.65);
        }

        const lt = t - flash.lungeAt;
        const lSpan = Math.max(0.01, flash.hold - flash.lungeAt);
        const progress = easeBetween(0, lSpan * 0.82, lt);
        // Interpolate along the pre-verified wall-free lunge path, never closer than 0.95 m to camera.
        Vector3.LerpToRef(flash.startSpot, flash.lungeSpot, progress, flash.currentPos);
        const horizDist = along(eye, flash.currentPos);
        if (horizDist < 0.95) {
          const dx = flash.currentPos.x - eye.x;
          const dz = flash.currentPos.z - eye.z;
          const inv = horizDist > 1e-4 ? 0.95 / horizDist : 1;
          flash.currentPos.x = eye.x + dx * inv;
          flash.currentPos.z = eye.z + dz * inv;
        }
        // Subtle unnatural levitation as she glides forward.
        flash.currentPos.y = flash.startSpot.y + 0.06 * Math.sin(progress * Math.PI);

        const snap = easeBetween(0, 0.055, lt);
        neckRoll = 0.36 + (-0.58 - 0.36) * snap;
        hunch = 0.22 + 0.3 * snap;
        twitch = 0.92;
        lungeTrail = Math.sin(Math.min(1, progress) * Math.PI);

        // Smooth continuous horror flame-gutter dip (zero square-wave step discontinuity).
        const gutterDip = Math.exp(-(((lt - 0.115) / 0.028) ** 2));
        const strobe = 1.4 - 0.98 * gutterDip;
        keyMult = strobe;
        rimMult = strobe * 1.15;
        lampMult = 0.55 + 0.92 * strobe;
        emissive = 0.28 + 0.66 * (1 - gutterDip);
        this.game.atmosphere.dim = 0.44 + 0.48 * (1 - gutterDip);
      }

      if (ghost) {
        ghost.placeFacing(flash.currentPos, eye);
        ghost.animate({
          eye,
          time: t,
          neckRoll,
          hunch,
          twitch,
          lungeTrail,
        });
        ghost.setPresence(presence, eye);
        ghost.setEmissiveBoost(emissive);
      }
      this.aimGhostLightsFor(flash.currentPos, eye);
      if (this.ghostKey) this.ghostKey.intensity = flash.keyPeak * keyMult;
      if (this.ghostRim) this.ghostRim.intensity = flash.rimPeak * rimMult;
      this.onLampFlare?.(lampMult);
      return;
    }

    // Beat 3: visceral fast shadow-engulf dissolve into dark smoke synced with lamp snuff & sub-drop.
    if (!flash.vanished) {
      flash.vanished = true;
      this.playLayer("subDrop", 0.72);
      this.game.audio?.duckAmbience(1, 0.55);
    }
    if (t < flash.hold + flash.cut) {
      const vt = Math.min(1, (t - flash.hold) / Math.max(0.06, flash.cut * 0.85));
      const fade = 1 - easeBetween(0, 1, vt);
      const mistBurst = Math.sin(Math.PI * vt) * 0.95;
      if (this.ghost) {
        if (fade > 0.005 || mistBurst > 0.005) {
          this.ghost.animate({
            eye,
            time: t,
            neckRoll: -0.58,
            hunch: 0.52,
            twitch: 0.92 * fade,
            lungeTrail: 0.35 * (1 - fade),
          });
          this.ghost.setPresence(fade, eye, mistBurst);
          this.ghost.setEmissiveBoost(0.45 * fade);
        } else {
          this.ghost.hide();
        }
      }
      if (this.ghostKey) this.ghostKey.intensity = flash.keyPeak * fade * fade * 0.85;
      if (this.ghostRim) this.ghostRim.intensity = flash.rimPeak * fade * fade * 0.85;
      this.game.atmosphere.dim = 0.04 + 0.36 * fade;
      this.onLampFlare?.(0.05 + 0.45 * fade);
      return;
    }

    // Beat 4: room exposure lifts and the hurricane lamp sputters organically back to life.
    this.ghost?.hide();
    this.unlightGhost();
    this.game.atmosphere.dim = 1;
    const rt = t - (flash.hold + flash.cut);
    if (rt < flash.recover) {
      const k = easeBetween(0, flash.recover, rt);
      const sputter = 1 + Math.sin(rt * 42) * 0.18 * (1 - k);
      this.onLampFlare?.(Math.min(1, (0.08 + 0.92 * k) * sputter));
      return;
    }

    this.onLampFlare?.(1);
    this.activeFlash = null;
  }

  private setFaucetRunning(on: boolean): void {
    this.faucetRunning = on;
    this.bathVisuals?.setFaucetRunning(on);
    if (on) this.bathFaucet?.play();
    else this.bathFaucet?.stop();
  }

  // ---------------------------------------------------------------- solid Havok door system

  private setupDoorCollider(state: DoorState): void {
    const node = state.node;
    node.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), state.closedRad);
    node.computeWorldMatrix(true);
    const inv = node.getWorldMatrix().clone().invert();
    const children = node.getChildMeshes(false);
    const leafMeshes = children.filter(
      (m) =>
        m.getTotalVertices() > 0 &&
        !/(knob|handle|lockplate|lockcase|keyhole|bolt|hinge|plate_|kick|espagnolette|guide)/i.test(
          m.name,
        ),
    );
    const source = leafMeshes.length ? leafMeshes : children;
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    const pt = new Vector3();
    for (const mesh of source) {
      if (mesh.getTotalVertices() === 0) continue;
      mesh.computeWorldMatrix(true);
      for (const v of mesh.getBoundingInfo().boundingBox.vectorsWorld) {
        Vector3.TransformCoordinatesToRef(v, inv, pt);
        min.minimizeInPlace(pt);
        max.maximizeInPlace(pt);
      }
    }
    if (!Number.isFinite(min.x)) return;

    const dx = max.x - min.x;
    const dz = max.z - min.z;
    if (dx < dz) {
      const pad = Math.max(0, (0.1 - dx) / 2);
      min.x -= pad;
      max.x += pad;
      min.z -= 0.01;
      max.z += 0.01;
    } else {
      const pad = Math.max(0, (0.1 - dz) / 2);
      min.z -= pad;
      max.z += pad;
      min.x -= 0.01;
      max.x += 0.01;
    }
    state.leafMin.copyFrom(min);
    state.leafMax.copyFrom(max);
    const [closedCenter, , closedExtents] = orientedBox(min, max, node.getWorldMatrix());
    state.closedCenter.copyFrom(closedCenter);
    state.closedHalfWidth = Math.max(closedExtents.x, closedExtents.z) / 2;

    if (!this.scene.getPhysicsEngine()) return;
    node.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), state.angle);
    node.computeWorldMatrix(true);
    const [center, rotation, extents] = orientedBox(min, max, node.getWorldMatrix());
    const colNode = new TransformNode(`col_${state.id}_body`, this.scene);
    colNode.metadata = { surface: "teak" };
    colNode.position.copyFrom(center);
    colNode.rotationQuaternion = rotation.clone();
    colNode.computeWorldMatrix(true);
    const shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), extents, this.scene);
    shape.material = { friction: 0.4, restitution: 0 };
    const body = new PhysicsBody(colNode, PhysicsMotionType.STATIC, false, this.scene);
    body.shape = shape;
    body.disablePreStep = true;
    state.colliderNode = colNode;
    state.colliderBody = body;
  }

  private playerInDoorway(d: DoorState): boolean {
    if (d.id === "haunt_balcony_door") return false;
    const feet = this.game.player.feet;
    return (
      Math.abs(feet.z - d.closedCenter.z) < 0.32 &&
      Math.abs(feet.x - d.closedCenter.x) < d.closedHalfWidth + 0.14
    );
  }

  private stepDoors(dt: number): void {
    for (const d of this.doors.values()) {
      const diff = d.target - d.angle;
      if (Math.abs(diff) < 0.002) {
        if (d.settlePhysics) {
          d.settlePhysics = false;
          if (d.colliderBody) d.colliderBody.disablePreStep = true;
        }
        continue;
      }
      const closing = Math.abs(d.target - d.closedRad) < Math.abs(d.angle - d.closedRad);
      if (closing && Math.abs(d.angle - d.closedRad) < 0.72 && this.playerInDoorway(d)) continue;
      if (d.colliderBody) d.colliderBody.disablePreStep = false;
      d.settlePhysics = false;
      const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * d.speed);
      d.angle += step;
      this.applyDoorAngle(d);
      if (Math.abs(d.target - d.angle) < 0.002) {
        d.angle = d.target;
        this.applyDoorAngle(d);
        d.settlePhysics = true;
        if (Math.abs(d.angle - d.closedRad) < 0.005 && d.closingLatch !== "none") {
          const at = d.node.getAbsolutePosition();
          if (d.closingLatch === "slam") this.play("doorSlam", at, 1.0);
          else this.play("doorClose", at, 0.85);
          d.closingLatch = "none";
        }
        this.lights.refreshShadows(d.node.getAbsolutePosition());
      }
    }
  }

  private applyDoorAngle(d: DoorState): void {
    d.node.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), d.angle);
    if (d.colliderNode && d.colliderBody && Number.isFinite(d.leafMin.x)) {
      d.node.computeWorldMatrix(true);
      const [center, rotation] = orientedBox(d.leafMin, d.leafMax, d.node.getWorldMatrix());
      d.colliderNode.position.copyFrom(center);
      d.colliderNode.rotationQuaternion = rotation.clone();
      d.colliderNode.computeWorldMatrix(true);
    }
  }

  // ---------------------------------------------------------------- wall-proof 3D placement

  /** True when a scene mesh is solid architectural/furniture geometry that can obstruct or clip the ghost. */
  private isSolidWorldMesh(mesh: AbstractMesh): boolean {
    if (!mesh.isEnabled() || !mesh.isVisible || mesh.visibility <= 0.05) return false;
    if (mesh.getTotalVertices() === 0) return false;
    if (this.ghostMeshSet.has(mesh)) return false;
    // Exclude all first-person rig geometry (Sora's hands, held hurricane lamp, flame, match, receiver).
    if (mesh.isDescendantOf(this.game.camera)) return false;
    const name = mesh.name;
    if (
      /^(studio_ghost|rain_|cobweb|bath_cobweb|crack|bath_crack|quest_letter)/i.test(name) ||
      /(pickup|reach|_shadow$|_contact_shadow$|_halo$|flame|smoke)/i.test(name)
    ) {
      return false;
    }
    for (const h of this.game.hands.meshes) if (mesh === h) return false;
    return true;
  }

  /**
   * Returns the true distance to the nearest solid wall, door, or furniture along `unitDir`
   * from `origin` (up to `maxDist`), combining both visible geometry raycasts (catches walls
   * even 5 cm from Sora's face) and Havok physics raycasts (catches invisible colliders/railings).
   */
  private probeClearDistance(
    origin: Vector3,
    unitDir: Vector3,
    maxDist: number,
    skipPlayerRadius = false,
  ): number {
    let best = maxDist;

    const visual = this.scene.pickWithRay(new Ray(origin, unitDir, maxDist), (m) =>
      this.isSolidWorldMesh(m),
    );
    if (visual?.hit && visual.distance < best) best = visual.distance;

    const physics = this.scene.getPhysicsEngine() as PhysicsEngine | null;
    if (physics) {
      // Player capsule radius is 0.25 m; step slightly past it when casting from Sora's eye line
      // so the ray never terminates on her own capsule before reaching a nearby wall.
      const offset = skipPlayerRadius ? 0.32 : 0.02;
      if (offset < best) {
        const from = origin.add(unitDir.scale(offset));
        const to = origin.add(unitDir.scale(best));
        physics.raycastToRef(from, to, this.rayHit);
        const playerShape = this.game.player.collisionShape;
        if (
          this.rayHit.hasHit &&
          this.rayHit.shape !== playerShape &&
          this.rayHit.body?.shape !== playerShape
        ) {
          const hitDist = offset + this.rayHit.hitDistance;
          if (hitDist < best) best = hitDist;
        }
      }
    }

    return best;
  }

  /** Returns the solid floor height directly under `(x, z)`, or null over gaps (stairs / sunken basin). */
  private probeFloorY(x: number, z: number): number | null {
    const origin = new Vector3(x, 0.72, z);
    const down = Vector3.Down();
    let hitY: number | null = null;

    const physics = this.scene.getPhysicsEngine() as PhysicsEngine | null;
    if (physics) {
      physics.raycastToRef(origin, new Vector3(x, -0.22, z), this.rayHit);
      const playerShape = this.game.player.collisionShape;
      if (
        this.rayHit.hasHit &&
        this.rayHit.shape !== playerShape &&
        this.rayHit.body?.shape !== playerShape
      ) {
        hitY = this.rayHit.hitPointWorld.y;
      }
    }

    const visual = this.scene.pickWithRay(new Ray(origin, down, 0.95), (m) =>
      this.isSolidWorldMesh(m),
    );
    if (visual?.hit && visual.pickedPoint) {
      const vy = visual.pickedPoint.y;
      hitY = hitY === null ? vy : Math.max(hitY, vy);
    }

    if (hitY === null || hitY < -0.06 || hitY > 0.08) return null;
    return hitY;
  }

  /** Verifies 360° horizontal clearance around `(x, floorY, z)` so no limb/dress ever clips walls or furniture. */
  private hasBodyClearance(
    x: number,
    floorY: number,
    z: number,
    dir: Vector3,
    right: Vector3,
    radius = 0.42,
  ): boolean {
    const dirs = [
      dir,
      dir.scale(-1),
      right,
      right.scale(-1),
      dir.add(right).normalize(),
      dir.subtract(right).normalize(),
    ];
    for (const h of [0.44, 1.18]) {
      const center = new Vector3(x, floorY + h, z);
      for (const d of dirs) {
        if (this.probeClearDistance(center, d, radius, false) < radius - 0.02) return false;
      }
    }
    return true;
  }

  /** Verifies completely unobstructed sightlines from `eye` to head, left/right shoulders, and skirt of `cand`. */
  private hasFullSightline(eye: Vector3, cand: Vector3, right: Vector3): boolean {
    const targets = [
      new Vector3(cand.x, cand.y + 1.54, cand.z),
      new Vector3(cand.x + right.x * 0.24, cand.y + 1.12, cand.z + right.z * 0.24),
      new Vector3(cand.x - right.x * 0.24, cand.y + 1.12, cand.z - right.z * 0.24),
      new Vector3(cand.x, cand.y + 0.42, cand.z),
    ];
    for (const pt of targets) {
      const delta = pt.subtract(eye);
      const len = delta.length();
      if (len < 0.8) return false;
      const unit = delta.scale(1 / len);
      // Must remain completely unobstructed all the way to the ghost's surface.
      if (this.probeClearDistance(eye, unit, len - 0.14, true) < len - 0.18) return false;
    }
    return true;
  }

  /**
   * Finds a 100% wall-proof, door-proof, furniture-proof spawn spot directly ahead of Sora,
   * plus a verified lunge destination closer to her. Returns null while facing a wall, closed
   * door, corner, or furniture so the scare waits cleanly until she turns into open space.
   */
  private findClearLampGhostSpot(
    eye: Vector3,
    forward: Vector3,
    flatDir: Vector3,
  ): ClearSpotPair | null {
    if (forward.y < -0.32 || forward.y > 0.36) return null;

    const right = new Vector3(-flatDir.z, 0, flatDir.x);
    const maxProbe = 3.1;
    // Sweep at head, chest, and knee heights so walls, doors, desks, beds, cisterns, and railings all block cleanly.
    const clearHead = this.probeClearDistance(
      new Vector3(eye.x, 1.48, eye.z),
      flatDir,
      maxProbe,
      true,
    );
    const clearChest = this.probeClearDistance(
      new Vector3(eye.x, 1.05, eye.z),
      flatDir,
      maxProbe,
      true,
    );
    const clearKnee = this.probeClearDistance(
      new Vector3(eye.x, 0.44, eye.z),
      flatDir,
      maxProbe,
      true,
    );
    const clearDist = Math.min(clearHead, clearChest, clearKnee);

    // Leave >= 0.58 m behind the ghost so her dress, shoulders, and hair never clip the wall behind her.
    const maxUsable = clearDist - 0.58;
    if (maxUsable < 1.38) return null;

    // Try ideal dramatic distance first (2.15–2.25 m in open rooms, tighter in the bathroom), stepping closer if needed.
    const preferred = Math.min(2.25, Math.max(1.48, maxUsable * 0.92));
    const distances = [preferred, preferred - 0.25, preferred - 0.5];

    for (const dist of distances) {
      if (dist < 1.36 || dist > maxUsable) continue;
      const cx = eye.x + flatDir.x * dist;
      const cz = eye.z + flatDir.z * dist;
      const floorY = this.probeFloorY(cx, cz);
      if (floorY === null) continue;
      const cand = new Vector3(cx, floorY, cz);
      if (!this.hasBodyClearance(cx, floorY, cz, flatDir, right, 0.42)) continue;
      if (!this.hasFullSightline(eye, cand, right)) continue;

      // Verify a clean forward lunge endpoint (0.48–0.62 m closer, never closer than 1.02 m to camera).
      const lungeDist = Math.max(1.02, dist - 0.56);
      const lx = eye.x + flatDir.x * lungeDist;
      const lz = eye.z + flatDir.z * lungeDist;
      const lungeFloorY = this.probeFloorY(lx, lz);
      const lungeSpot =
        lungeFloorY !== null && this.hasBodyClearance(lx, lungeFloorY, lz, flatDir, right, 0.34)
          ? new Vector3(lx, lungeFloorY, lz)
          : cand.clone();

      return { spot: cand, lungeSpot };
    }

    return null;
  }

  // ---------------------------------------------------------------- ghost lights & helpers

  private makeGhostLights(): void {
    const meshes = this.ghost?.meshes ?? [];
    const key = (this.ghostKey = new SpotLight(
      "studio_ghost_key",
      Vector3.Zero(),
      Vector3.Down(),
      1.18,
      1.8,
      this.scene,
    ));
    // Warm against the night grade: a bluer light dyed her dress navy, and hid the cloth and her face.
    key.diffuse = new Color3(1, 0.95, 0.88);
    key.specular = new Color3(0.25, 0.3, 0.4);
    key.range = 7.5;
    key.intensity = 0;
    key.renderPriority = 10;
    key.includedOnlyMeshes = meshes;

    const rim = (this.ghostRim = new PointLight("studio_ghost_rim", Vector3.Zero(), this.scene));
    rim.diffuse = new Color3(0.55, 0.68, 0.9);
    rim.range = 4.5;
    rim.intensity = 0;
    rim.renderPriority = 10;
    rim.includedOnlyMeshes = meshes;
  }

  private aimGhostLightsFor(spot: Vector3, eye: Vector3): void {
    const chest = new Vector3(spot.x, spot.y + 1.32, spot.z);
    const toEye = new Vector3(eye.x - spot.x, 0, eye.z - spot.z);
    if (toEye.lengthSquared() < 1e-4) toEye.set(0, 0, 1);
    else toEye.normalize();
    const keyPos = spot.add(toEye.scale(1.35)).add(new Vector3(0, 2.28, 0));
    const rimPos = spot.subtract(toEye.scale(0.88)).add(new Vector3(0, 1.85, 0));
    this.aimGhostLights(keyPos, chest, rimPos);
  }

  private aimGhostLights(from: Vector3, target: Vector3, behind: Vector3): void {
    if (!this.ghostKey || !this.ghostRim) return;
    this.ghostKey.position.copyFrom(from);
    this.ghostKey.direction.copyFrom(target.subtract(from).normalize());
    this.ghostRim.position.copyFrom(behind);
  }

  private unlightGhost(): void {
    if (this.ghostKey) this.ghostKey.intensity = 0;
    if (this.ghostRim) this.ghostRim.intensity = 0;
  }

  private group(name: string): TransformNode | null {
    return this.scene.getTransformNodeByName(name) ?? this.scene.getMeshByName(name);
  }

  private done(id: StudioScareId): boolean {
    return this.game.flags.get(studioScareFlag(id), false);
  }

  private playLayer(name: ScareLayer, volume?: number): void {
    const sound = this.scareLayers.get(name);
    if (!sound) return;
    if (volume !== undefined) sound.volume = volume;
    sound.play();
  }

  private play(kind: Kind, at: Vector3, loudness = 1): StaticSound | null {
    const pool = this.sfx.get(kind);
    if (!pool || !pool.voices.length) return null;
    let index = 0;
    if (pool.voices.length > 1) {
      do {
        index = Math.floor(Math.random() * pool.voices.length);
      } while (index === pool.lastIndex);
    }
    pool.lastIndex = index;
    const voice = pool.voices[index];
    voice.spatial.position = at.clone();
    voice.volume = pool.volume * Math.max(0.15, Math.min(1, loudness));
    voice.play();
    return voice;
  }
}
