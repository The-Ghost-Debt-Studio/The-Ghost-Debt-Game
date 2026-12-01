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
import { orientedBox } from "@/core/levelBuilder";
import { thunder } from "../audio/prologueSounds";
import * as sounds from "../audio/studioSounds";
import {
  HAUNT_TIMING,
  JUMPSCARE_TRIGGER,
  MAINS_RETURN,
  STUDIO_DOORS,
  STUDIO_HAUNT_SPOTS,
  along,
  angleTo,
  apparitionInFront,
  inBathroom,
  isDoorWalkablyOpen,
  jumpscareActionTriggered,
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
  | "bulbFlicker"
  | "sting"
  | "shock"
  | "shriek"
  | "whisper"
  | "rattle"
  | "erhu"
  | "powerDown";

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
}

interface ActiveFlash {
  elapsed: number;
  hold: number;
  cut: number;
  jumpscare: boolean;
  keyPeak: number;
  rimPeak: number;
  vanished: boolean;
}

interface PendingSighting {
  id: StudioScareId;
  spot: Vector3;
  maxAngle: number;
  minDist: number;
  maxDist: number;
  sound: Kind;
}

interface DelayedCue {
  left: number;
  run: () => void;
}

/**
 * Action-synced haunting controller for Sora's studio (Episode 1 prologue).
 *
 * Every apparition uses the motionless white-dress ghost (`StudioGhost`), triggered
 * strictly by player actions (opening the drawer/doors, grabbing the satchel, lighting
 * the lamp, or turning away after the phone call) — never by idle timers. Each scare
 * pairs the frozen ghost with synchronized room/ghost lighting and scary sound effects,
 * then snaps her out of existence on an abrupt dark flicker.
 */
export class StudioScares {
  private readonly scene: Scene;
  private readonly doors = new Map<StudioDoorId, DoorState>();
  private readonly sfx = new Map<Kind, SoundPool>();
  private readonly cues: DelayedCue[] = [];
  private bathDrip: StaticSound | null = null;
  private bathFaucet: StaticSound | null = null;
  private ghost: StudioGhost | null = null;
  private ghostKey: SpotLight | null = null;
  private ghostRim: PointLight | null = null;
  private activeFlash: ActiveFlash | null = null;
  private pendingSighting: PendingSighting | null = null;
  private jumpscareArmed: { yaw: number; pos: Vector3 } | null = null;
  private altar: "waiting" | "falling" | "fallen" = "waiting";
  private readonly altarWaiting: (() => void)[] = [];
  private bathVisuals: StudioBathVisuals | null = null;
  private flames: StudioFlamesAndSmoke | null = null;
  private faucetRunning = false;
  private bathFaucetAt: Vector3 | null = null;
  private bathBulbAt: Vector3 | null = null;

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
      };
      this.setupDoorCollider(state);
      this.doors.set(id, state);
      this.applyDoorAngle(state);
    }

    const marker = (name: string, fallback: Vector3) =>
      this.scene.getTransformNodeByName(`marker_${name}`)?.getAbsolutePosition().clone() ??
      fallback;
    const mirrorAt = marker("bath_mirror", runtime(1.72, 16.712, 1.57));
    this.bathFaucetAt = marker("bath_faucet_drip", runtime(1.605, 16.567, 0.839));
    this.bathBulbAt = marker("bath_bulb", runtime(1.68, 15.45, 2.52));

    // A generous invisible target round both brass taps of the faucet.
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
    this.flames = new StudioFlamesAndSmoke(this.scene);

    try {
      this.ghost = await StudioGhost.load(this.scene);
      this.makeGhostLights();
    } catch (error) {
      console.warn("[StudioScares] white-dress ghost failed to load", error);
    }

    // Restore checkpoint lighting/candles if resuming mid-studio.
    const called = flags.get("ep1.phone.answered", false);
    if (flags.get("ep1.clock.stopped", "")) this.flames.extinguish("shelf", false);
    if (this.done("satchel") || called) {
      this.altar = "fallen";
      this.flames.extinguish("altar", false);
      this.lights.setMains(called ? MAINS_RETURN.level : 0, called);
    }
  }

  /** Loads real horror recordings, with procedural synth stand-ins if any file is absent. */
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
        "bulbFlicker",
        ["sfx_ep1_studio_bulb_flicker", "sfx_ep1_taxi_elec_flicker"],
        null,
        "sfx",
        2,
        { minDistance: 2.4, volume: 0.78 },
      ],
      [
        "sting",
        ["sfx_ep1_village_stinger_low"],
        sounds.deadAirDrop,
        "threat",
        2,
        { minDistance: 6, volume: 1 },
      ],
      [
        "shock",
        ["sfx_ep1_village_shock"],
        sounds.erhuDread,
        "threat",
        1,
        { minDistance: 6, volume: 1 },
      ],
      [
        "shriek",
        ["sfx_ep1_studio_call_terror"],
        sounds.erhuDread,
        "threat",
        1,
        { minDistance: 6, volume: 1 },
      ],
      [
        "whisper",
        ["sfx_ep1_preay_whisper_1", "sfx_ep1_preay_whisper_2", "sfx_ep1_studio_whisper_1"],
        sounds.whisper,
        "threat",
        1,
        { minDistance: 2.5, volume: 0.85 },
      ],
      [
        "rattle",
        ["sfx_ep1_preay_rattle"],
        sounds.throatRattle,
        "threat",
        1,
        { minDistance: 2.5, volume: 0.88 },
      ],
      ["erhu", [], sounds.erhuDread, "threat", 1, { minDistance: 5, volume: 0.82 }],
      ["powerDown", [], sounds.powerDown, "threat", 1, { minDistance: 8, volume: 0.88 }],
    ];

    await Promise.all(
      list.map(async ([kind, clips, make, bus, copies, options], i) => {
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
    );

    // Subtle bathroom water ambience.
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
    let unwarm: () => void = () => undefined;
    if (this.ghost) {
      this.ghost.place(runtime(STUDIO_HAUNT_SPOTS.drawer.x, STUDIO_HAUNT_SPOTS.drawer.y, FLOOR), 0);
      this.ghost.show();
      if (this.ghostKey) this.ghostKey.intensity = 10;
      if (this.ghostRim) this.ghostRim.intensity = 2;
      unwarm = this.lights.warmFlash(this.ghost.meshes);
    }
    return () => {
      for (const mesh of shown) mesh.isVisible = false;
      unwarm();
      this.unlightGhost();
      this.ghost?.hide();
    };
  }

  // ---------------------------------------------------------------- user-action haunt hooks

  /**
   * Action 1: Player opens the desk drawer (or takes the sketchbook).
   * Lights flicker with a soft whisper; the white-dress ghost stands motionless in the
   * partition archway and flashes vividly the moment Sora turns to see her, then vanishes.
   */
  onDrawerOpened(): void {
    if (this.done("drawer") || this.activeFlash) return;
    const spot = runtime(STUDIO_HAUNT_SPOTS.drawer.x, STUDIO_HAUNT_SPOTS.drawer.y, FLOOR);
    const eye = this.game.camera.globalPosition;
    const forward = this.game.camera.getDirection(Vector3.Forward());
    this.lights.mainsDip(0.32);
    this.play("bulbFlicker", spot.add(new Vector3(0, 2.2, 0)), 0.72);
    this.play("whisper", spot.add(new Vector3(0, 1.5, 0)), 0.78);
    if (angleTo(eye, forward, spot) <= 58) {
      this.triggerApparition("drawer", spot, {
        hold: HAUNT_TIMING.apparitionHold,
        sound: "whisper",
        lightningFrom: runtime(1.6, 3.8, 3.2),
      });
    } else {
      // Wait for the player to turn their head toward the partition doorway so they never miss it.
      this.pendingSighting = {
        id: "drawer",
        spot,
        maxAngle: 58,
        minDist: 1.4,
        maxDist: 7.5,
        sound: "whisper",
      };
    }
  }

  /**
   * Action 2 & 4: Player picks up a studio kit item (`sketchbook`, `satchel`, `lamp`, `matches`).
   */
  onItemTaken(item: string): void {
    if (item === "sketchbook" && !this.done("drawer")) {
      this.onDrawerOpened();
      return;
    }
    if (item === "satchel" && this.altar === "waiting") {
      this.triggerSatchelBrownout();
    }
  }

  /**
   * Action 5: Player performs a studio quest action (lighting the hurricane lamp or taking
   * the savings tin) -> a sudden motionless apparition ahead in the dark flare, then gone.
   */
  onQuestAction(action: StudioQuestAction): void {
    if (
      (action === "lampLit" || action === "fare") &&
      !this.done("lampFlare") &&
      !this.activeFlash
    ) {
      const eye = this.game.camera.globalPosition;
      const forward = this.game.camera.getDirection(Vector3.Forward());
      const spot = apparitionInFront(eye, forward, 2.35);
      this.triggerApparition("lampFlare", spot, {
        hold: HAUNT_TIMING.apparitionHold,
        sound: "erhu",
        dipRoom: 0.45,
      });
    }
  }

  /**
   * Action 6 (arming): Player finishes Yay Mey's phone call. Weak lights return and the
   * close-up jumpscare is armed — waiting strictly for the player to turn or step away.
   */
  onPhoneAnswered(): void {
    this.lights.mainsBack();
    this.score().pressure(0.28);
    if (!this.done("jumpscare")) {
      this.jumpscareArmed = {
        yaw: this.game.player.yaw,
        pos: this.game.player.feet.clone(),
      };
    }
  }

  /** Action 2 & 3: Player opens the bedroom or bathroom door -> immediate motionless apparition. */
  private onDoorOpened(id: StudioDoorId): void {
    if (id === "haunt_bedroom_door" && !this.done("bedroomDoor") && !this.activeFlash) {
      const spot = runtime(
        STUDIO_HAUNT_SPOTS.bedroomDoor.x,
        STUDIO_HAUNT_SPOTS.bedroomDoor.y,
        FLOOR,
      );
      // Reveal right as the door leaf clears the frame (~0.22s into the player's E-press swing).
      this.after(0.22, () => {
        if (this.done("bedroomDoor") || this.activeFlash) return;
        this.triggerApparition("bedroomDoor", spot, {
          hold: HAUNT_TIMING.apparitionHold,
          sound: "rattle",
          dipRoom: 0.55,
          lightningFrom: runtime(0.9, 9.6, 2.5),
        });
      });
    } else if (id === "haunt_bath_door" && !this.done("bathDoor") && !this.activeFlash) {
      const spot = runtime(STUDIO_HAUNT_SPOTS.bathDoor.x, STUDIO_HAUNT_SPOTS.bathDoor.y, FLOOR);
      this.after(0.2, () => {
        if (this.done("bathDoor") || this.activeFlash) return;
        this.lights.flickerBathBulb(0.85);
        this.play("bulbFlicker", this.bathBulbAt ?? spot.add(new Vector3(0, 2.4, 0)), 0.9);
        this.triggerApparition("bathDoor", spot, {
          hold: HAUNT_TIMING.apparitionHold,
          sound: "whisper",
          dipRoom: 0,
        });
      });
    }
  }

  /**
   * Action 4: Taking the satchel immediately snuffs the altar candles, plunges the studio
   * into a brownout, and arms a motionless doorway apparition for when Sora turns to leave
   * (or flashes immediately if she is already facing the doorway). Resolves `altarFallen()`.
   */
  private triggerSatchelBrownout(): void {
    this.altar = "falling";
    this.game.flags.set(studioScareFlag("satchel"), true);
    this.pendingSighting = null;
    this.flames?.pulseDraught(1, -1, 0.25);
    this.flames?.extinguish("altar", true);
    this.lights.brownout();
    this.play("powerDown", this.game.camera.globalPosition, 0.9);
    this.play("bulbFlicker", this.marker("airwell_bulb", runtime(1.95, 8.0, 2.02)), 0.85);
    this.score().pressure(0.34);

    const spot = runtime(STUDIO_HAUNT_SPOTS.satchel.x, STUDIO_HAUNT_SPOTS.satchel.y, FLOOR);
    const eye = this.game.camera.globalPosition;
    const forward = this.game.camera.getDirection(Vector3.Forward());
    if (angleTo(eye, forward, spot) <= 65) {
      this.triggerApparition("satchel", spot, {
        hold: HAUNT_TIMING.apparitionHold,
        sound: "rattle",
        lightningFrom: runtime(1.9, 7.6, 3.6),
      });
    } else {
      // Wait for Sora to turn toward the doorway to head for the ringing phone.
      this.pendingSighting = {
        id: "satchel",
        spot,
        maxAngle: 62,
        minDist: 1.5,
        maxDist: 6.5,
        sound: "rattle",
      };
    }

    this.after(HAUNT_TIMING.satchelDone, () => {
      this.altar = "fallen";
      for (const done of this.altarWaiting.splice(0)) done();
    });
  }

  /**
   * Triggers a motionless apparition of the white-dress ghost at `spot`, with synchronized
   * lighting and scary sound effects, followed by an abrupt dark cutout disappearance.
   */
  private triggerApparition(
    id: StudioScareId,
    spot: Vector3,
    opts: {
      hold: number;
      sound: Kind;
      dipRoom?: number;
      lightningFrom?: Vector3;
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
    if (opts.lightningFrom) {
      this.lights.strikeFrom(
        opts.lightningFrom,
        chest,
        ghost.meshes,
        { pulses: [0, 0.24], decay: 0.14 },
        1.15,
        new Color3(0.72, 0.82, 1),
      );
    }

    this.play("sting", eye, 0.92);
    this.play(opts.sound, chest, 0.95);
    this.score().sting("shock", 0.78);
    this.game.atmosphere.scare();

    this.activeFlash = {
      elapsed: 0,
      hold: opts.hold,
      cut: HAUNT_TIMING.apparitionCut,
      jumpscare: false,
      keyPeak: 24,
      rimPeak: 4.5,
      vanished: false,
    };
  }

  /**
   * Action 6 (firing): Close-up frozen jumpscare right in front of Sora's face, bathed in
   * stark cold strobe light with layered shriek + shock impact SFX, snapping into pitch
   * black and vanishing instantaneously.
   */
  private triggerJumpscare(): void {
    const ghost = this.ghost;
    this.jumpscareArmed = null;
    this.pendingSighting = null;
    this.game.flags.set(studioScareFlag("jumpscare"), true);
    if (!ghost) return;

    const eye = this.game.camera.globalPosition;
    const forward = this.game.camera.getDirection(Vector3.Forward());
    const spot = apparitionInFront(eye, forward, JUMPSCARE_TRIGGER.distance);
    ghost.placeFacing(spot, eye);
    ghost.show();

    const face = new Vector3(spot.x, FLOOR + 1.48, spot.z);
    const toEye = new Vector3(eye.x - spot.x, 0, eye.z - spot.z);
    if (toEye.lengthSquared() < 1e-4) toEye.set(0, 0, 1);
    else toEye.normalize();
    const keyPos = spot.add(toEye.scale(0.85)).add(new Vector3(0, 1.95, 0));
    const rimPos = spot.subtract(toEye.scale(0.8)).add(new Vector3(0, 1.8, 0));
    this.aimGhostLights(keyPos, face, rimPos);

    this.lights.mainsDip(0.85);
    this.lights.strikeFrom(
      keyPos.add(new Vector3(0, 0.55, 0)),
      face,
      ghost.meshes,
      { pulses: [0, 0.14, 0.28], decay: 0.1 },
      1.45,
      new Color3(0.78, 0.88, 1),
    );

    this.play("shriek", face, 1.0);
    this.play("shock", eye, 1.0);
    this.play("sting", eye, 1.0);
    this.play("bulbFlicker", eye, 0.85);
    this.score().sting("shock", 1.0);
    this.score().ring();
    this.score().pressure(0.45);
    this.game.atmosphere.scare();

    this.activeFlash = {
      elapsed: 0,
      hold: HAUNT_TIMING.jumpscareHold,
      cut: HAUNT_TIMING.jumpscareCut,
      jumpscare: true,
      keyPeak: 42,
      rimPeak: 8.5,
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
      this.play("doorLatch", at, id === "haunt_balcony_door" ? 0.82 : 0.7);
      this.play("doorOpen", at, 0.82);
      this.onDoorOpened(id);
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

    // Advance short visual-sync cues (e.g. door swing clearing frame, brownout finish).
    for (let i = this.cues.length - 1; i >= 0; i--) {
      const cue = this.cues[i];
      cue.left -= dt;
      if (cue.left <= 0) {
        this.cues.splice(i, 1);
        cue.run();
      }
    }

    this.stepActiveFlash(dt);

    if (game.cutscene) return;

    // Action-synced gaze check for an already-armed doorway apparition.
    if (this.pendingSighting && !this.activeFlash) {
      const p = this.pendingSighting;
      const forward = game.camera.getDirection(Vector3.Forward());
      const dist = along(eye, p.spot);
      if (dist >= p.minDist && dist <= p.maxDist && angleTo(eye, forward, p.spot) <= p.maxAngle) {
        this.pendingSighting = null;
        this.triggerApparition(p.id, p.spot, {
          hold: HAUNT_TIMING.apparitionHold,
          sound: p.sound,
          dipRoom: 0.45,
          lightningFrom: p.id === "satchel" ? runtime(1.9, 7.6, 3.6) : runtime(1.6, 3.8, 3.2),
        });
      }
    }

    // Action-synced turn/step check for the post-call close-up jumpscare.
    if (this.jumpscareArmed && !this.activeFlash) {
      const { yaw, pos } = this.jumpscareArmed;
      if (jumpscareActionTriggered(yaw, game.player.yaw, pos, game.player.feet)) {
        this.triggerJumpscare();
      }
    }
  }

  /** Drives the flicker/strobe light on the frozen ghost, then snaps her out in the dark cut. */
  private stepActiveFlash(dt: number): void {
    const flash = this.activeFlash;
    if (!flash) return;
    flash.elapsed += dt;
    const t = flash.elapsed;

    if (t < flash.hold) {
      // High-contrast horror lighting strobe while the ghost remains 100% motionless.
      const strobe = flash.jumpscare
        ? 0.72 + 0.28 * Math.sin(t * 74) + (t < 0.08 ? 0.35 : 0)
        : 0.65 + 0.35 * Math.sin(t * 46) * Math.cos(t * 19);
      const pulse = Math.max(0.18, strobe);
      if (this.ghostKey) this.ghostKey.intensity = flash.keyPeak * pulse;
      if (this.ghostRim) this.ghostRim.intensity = flash.rimPeak * pulse;
      this.game.atmosphere.dim = flash.jumpscare && t < 0.07 ? 1.35 : 1;
      return;
    }

    // Abrupt dark blackout cut -> ghost instantaneously disappears!
    if (!flash.vanished) {
      flash.vanished = true;
      this.ghost?.hide();
      this.unlightGhost();
    }
    if (t < flash.hold + flash.cut) {
      this.game.atmosphere.dim = 0.06;
      return;
    }

    this.game.atmosphere.dim = 1;
    this.activeFlash = null;
  }

  private after(seconds: number, run: () => void): void {
    this.cues.push({ left: seconds, run });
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
    body.disablePreStep = false;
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
      if (Math.abs(diff) < 0.002) continue;
      const closing = Math.abs(d.target - d.closedRad) < Math.abs(d.angle - d.closedRad);
      if (closing && Math.abs(d.angle - d.closedRad) < 0.72 && this.playerInDoorway(d)) continue;
      const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * d.speed);
      d.angle += step;
      this.applyDoorAngle(d);
      if (Math.abs(d.target - d.angle) < 0.002) {
        d.angle = d.target;
        this.applyDoorAngle(d);
        if (Math.abs(d.angle - d.closedRad) < 0.005 && d.closingLatch !== "none") {
          const at = d.node.getAbsolutePosition();
          if (d.closingLatch === "slam") this.play("doorSlam", at, 1.0);
          else this.play("doorClose", at, 0.85);
          d.closingLatch = "none";
        }
        this.lights.refreshShadows();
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
      1.05,
      1.8,
      this.scene,
    ));
    key.diffuse = new Color3(0.76, 0.86, 1.0);
    key.specular = new Color3(0.55, 0.65, 0.82);
    key.range = 8;
    key.intensity = 0;
    key.includedOnlyMeshes = meshes;

    const rim = (this.ghostRim = new PointLight("studio_ghost_rim", Vector3.Zero(), this.scene));
    rim.diffuse = new Color3(0.56, 0.72, 0.96);
    rim.range = 4.2;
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

  private marker(name: string, fallback: Vector3): Vector3 {
    return (
      this.scene.getTransformNodeByName(`marker_${name}`)?.getAbsolutePosition().clone() ?? fallback
    );
  }

  private group(name: string): TransformNode | null {
    return this.scene.getTransformNodeByName(name) ?? this.scene.getMeshByName(name);
  }

  private done(id: StudioScareId): boolean {
    return this.game.flags.get(studioScareFlag(id), false);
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
