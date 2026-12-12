import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import type { Scene } from "@babylonjs/core/scene";
import type { BusName, SpatialOptions } from "@/audio/AudioSystem";
import type { DreadScore } from "@/audio/DreadScore";
import { seededRandom } from "@/audio/synth";
import type { Game } from "@/core/Game";
import { swell } from "@/shared/motion/flicker";
import { orientedBox } from "@/core/levelBuilder";
import { thunder } from "../audio/prologueSounds";
import * as sounds from "../audio/studioSounds";
import {
  HAUNT_TIMING,
  STUDIO_DOORS,
  along,
  apparitionInFront,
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
  | "whisper"
  | "rattle"
  | "powerDown";

type ScareLayer = "impact" | "shock" | "shriek" | "erhu" | "subDrop";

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
  cut: number;
  keyPeak: number;
  rimPeak: number;
  vanished: boolean;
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
  private bathDrip: StaticSound | null = null;
  private bathFaucet: StaticSound | null = null;
  private ghost: StudioGhost | null = null;
  private ghostKey: SpotLight | null = null;
  private ghostRim: PointLight | null = null;
  private activeFlash: ActiveFlash | null = null;
  private bathKnockRattle = 0;
  private altar: "waiting" | "fallen" = "waiting";
  private readonly altarWaiting: (() => void)[] = [];
  private bathVisuals: StudioBathVisuals | null = null;
  private flames: StudioFlamesAndSmoke | null = null;
  private faucetRunning = false;
  private bathFaucetAt: Vector3 | null = null;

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
        "whisper",
        ["sfx_ep1_preay_whisper_1", "sfx_ep1_preay_whisper_2", "sfx_ep1_studio_whisper_1"],
        sounds.whisper,
        "threat",
        1,
        { minDistance: 6, volume: 1.45 },
      ],
      [
        "rattle",
        ["sfx_ep1_preay_rattle"],
        sounds.throatRattle,
        "threat",
        1,
        { minDistance: 6, volume: 1.55 },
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
      ["impact", "sfx_ep1_village_stinger_low", sounds.deadAirDrop, 1.7],
      ["shock", "sfx_ep1_village_shock", sounds.erhuDread, 1.75],
      ["shriek", "sfx_ep1_studio_call_terror", sounds.erhuDread, 1.95],
      ["erhu", null, sounds.erhuDread, 1.45],
      ["subDrop", null, sounds.deadAirDrop, 1.65],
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
    if (this.ghost) {
      this.ghost.place(runtime(2.0, 3.0, FLOOR), 0);
      this.ghost.show();
      if (this.ghostKey) this.ghostKey.intensity = 5;
      if (this.ghostRim) this.ghostRim.intensity = 1;
    }
    return () => {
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
      const eye = this.game.camera.globalPosition;
      const forward = this.game.camera.getDirection(Vector3.Forward());
      const spot = apparitionInFront(eye, forward, 2.35);
      this.triggerApparition("lampFlare", spot, {
        hold: HAUNT_TIMING.apparitionHold,
        sound: "whisper",
        dipRoom: 0.68,
      });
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
  }

  /** Post-call hook: studio lights remain steady and no post-call jumpscare fires. */
  onPhoneAnswered(): void {
    this.score().pressure(0.18);
  }

  /**
   * Triggers a fast, shadow-toned motionless apparition at `spot`, paired with loud
   * multi-layered horror audio and a snappy blackout cut disappearance.
   */
  private triggerApparition(
    id: StudioScareId,
    spot: Vector3,
    opts: {
      hold: number;
      sound: Kind;
      dipRoom?: number;
    },
  ): void {
    const ghost = this.ghost;
    this.game.flags.set(studioScareFlag(id), true);
    if (!ghost) return;

    const eye = this.game.camera.globalPosition;
    ghost.placeFacing(spot, eye);
    ghost.show();

    const chest = new Vector3(spot.x, FLOOR + 1.28, spot.z);
    const toEye = new Vector3(eye.x - spot.x, 0, eye.z - spot.z);
    if (toEye.lengthSquared() < 1e-4) toEye.set(0, 0, 1);
    else toEye.normalize();
    const keyPos = spot.add(toEye.scale(1.35)).add(new Vector3(0, 2.35, 0));
    const rimPos = spot.subtract(toEye.scale(0.95)).add(new Vector3(0, 1.85, 0));
    this.aimGhostLights(keyPos, chest, rimPos);

    if (opts.dipRoom && opts.dipRoom > 0) this.lights.mainsDip(opts.dipRoom);

    // Duck rain/room ambience momentarily so the layered horror impact hits hard and fast.
    this.game.audio?.duckAmbience(0.14, 0.03);
    this.playLayer("impact", 1.75);
    this.playLayer("shock", 1.55);
    this.playLayer("subDrop", 1.55);
    this.playLayer("erhu", 1.35);
    this.play(opts.sound, chest, 1.0);
    this.score().sting("shock", 1.0);
    this.game.atmosphere.scare();

    this.activeFlash = {
      elapsed: 0,
      hold: opts.hold,
      cut: HAUNT_TIMING.apparitionCut,
      keyPeak: 13,
      rimPeak: 1.35,
      vanished: false,
    };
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

    // Hollow knocking from behind the closed bathroom door as Sora approaches before stepping in.
    if (
      !this.done("bathKnock") &&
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

  /** The lamp's flare rises and sinks on the frozen ghost; she is gone in the dark after it. */
  private stepActiveFlash(dt: number): void {
    const flash = this.activeFlash;
    if (!flash) return;
    flash.elapsed += dt;
    const t = flash.elapsed;

    if (t < flash.hold) {
      // The wick flares as it catches, and she is in the flare; it sinks, and takes her with it.
      const pulse = swell(t, 0, 0.06, flash.hold * 0.8, flash.hold * 1.1);
      if (this.ghostKey) this.ghostKey.intensity = flash.keyPeak * pulse;
      if (this.ghostRim) this.ghostRim.intensity = flash.rimPeak * pulse;
      // Keep exposure dark and moody so the white dress never blows out bright.
      this.game.atmosphere.dim = 0.88;
      return;
    }

    if (!flash.vanished) {
      flash.vanished = true;
      this.ghost?.hide();
      this.unlightGhost();
      this.game.audio?.duckAmbience(1, 0.65);
    }
    if (t < flash.hold + flash.cut) {
      this.game.atmosphere.dim = 0.06;
      return;
    }

    this.game.atmosphere.dim = 1;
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

  // ---------------------------------------------------------------- ghost lights & helpers

  private makeGhostLights(): void {
    const meshes = this.ghost?.meshes ?? [];
    const key = (this.ghostKey = new SpotLight(
      "studio_ghost_key",
      Vector3.Zero(),
      Vector3.Down(),
      1.0,
      2.2,
      this.scene,
    ));
    // Warm against the night grade: a bluer light dyed her dress navy, and hid the cloth and her face.
    key.diffuse = new Color3(1, 0.95, 0.88);
    key.specular = new Color3(0.25, 0.3, 0.4);
    key.range = 6.5;
    key.intensity = 0;
    key.includedOnlyMeshes = meshes;

    const rim = (this.ghostRim = new PointLight("studio_ghost_rim", Vector3.Zero(), this.scene));
    rim.diffuse = new Color3(0.38, 0.48, 0.68);
    rim.range = 3.5;
    rim.intensity = 0;
    rim.includedOnlyMeshes = meshes;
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
