import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import {
  PhysicsEventType,
  PhysicsMotionType,
} from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeBox, type PhysicsShape } from "@babylonjs/core/Physics/v2/physicsShape";
import type { Scene } from "@babylonjs/core/scene";
import type { BusName, SpatialOptions } from "@/audio/AudioSystem";
import type { DreadScore } from "@/audio/DreadScore";
import { seededRandom } from "@/audio/synth";
import type { Game } from "@/core/Game";
import { orientedBox } from "@/core/levelBuilder";
import * as sounds from "../audio/studioSounds";
import { thunder } from "../audio/prologueSounds";
import { KIT } from "../data/prologue";
import {
  BED,
  DOORWAY,
  FALLEN_FLAG,
  FOOTFALL_TIMES,
  FOOTPRINTS,
  MAINS_RETURN,
  OMEN,
  PICTURE,
  SILHOUETTE,
  SKETCH_FLAG,
  STUDIO_DOORS,
  UNDER_BED,
  UPSTAIRS,
  along,
  altarDue,
  angleTo,
  bathTankDue,
  bedBreathDue,
  bedFigureDue,
  decodePoses,
  encodePoses,
  footprintsDue,
  inBackRoom,
  inBathroom,
  isDoorWalkablyOpen,
  pictureFallDue,
  pictureTiltDue,
  runtime,
  sightingDue,
  silenceDue,
  silhouettePlaceDue,
  silhouetteSeen,
  sketchStage,
  sketchUnseen,
  studioScareFlag,
  type StudioDoorId,
  type StudioScareId,
} from "../data/studioScares";
import { Preay } from "../entities/Preay";
import type { StudioLights } from "./Studio";
import { StudioBathVisuals } from "./StudioBathVisuals";
import { StudioCallSketch } from "./StudioCallSketch";
import { StudioBedImprint } from "./StudioBedImprint";
import { StudioDoorFigure } from "./StudioDoorFigure";
import { StudioFlamesAndSmoke } from "./StudioFlamesAndSmoke";
import { StudioSketchFigure } from "./StudioSketchFigure";
import { StudioStreetLife } from "./StudioStreetLife";
import { SatchelGrab } from "./SatchelGrab";
import { StudioUpstairs } from "./StudioUpstairs";

/** What every camera sees (cameras see 0x0FFFFFFF). */
const SEEN = 0x0fffffff;
/** Seen by no camera: the figure is there only for the warm-up's shadow pass. */
const UNSEEN = 0x10000000;
/** The floor of every room on Sora's floor (runtime y). */
const FLOOR = 0;
/** An impact this fast (m/s) or faster is heard. */
const HEARD = 1.1;
/** The bathroom bulb's usual output (Studio.ts BATH_BULB). */
const BATH_BULB_FULL = 4.2;
const DEG = Math.PI / 180;

type Kind =
  | "picture"
  | "thunder"
  | "glass"
  | "creak"
  | "doorCreak"
  | "doorOpen"
  | "doorClose"
  | "doorLatch"
  | "doorSlam"
  | "waterStir"
  | "bulbFlicker"
  | "breath"
  | "panelTap"
  | "buckle"
  | "bedJoint"
  | "bedCreak"
  | "sting"
  | "wetStep";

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
  /** Sound to fire the instant the door leaf meets its jamb (closedRad). */
  closingLatch: "none" | "normal" | "slam";
  /** Leaf bounding box in `node` local space for solid Havok collision. */
  leafMin: Vector3;
  leafMax: Vector3;
  /** Closed-doorway world centre & half-width for player anti-pinch safety. */
  closedCenter: Vector3;
  closedHalfWidth: number;
  colliderNode: TransformNode | null;
  colliderBody: PhysicsBody | null;
}

interface Piece {
  node: TransformNode;
  body: PhysicsBody | null;
  /** Its speed this frame and the last (m/s): how hard it hit. */
  speed: number;
  prev: number;
  /** Called once, the first time it strikes something hard enough. */
  impact?: (at: Vector3, speed: number) => void;
}

interface Cue {
  at: number;
  play: () => void;
}

interface Fall {
  time: number;
  cues: Cue[];
  step?: (t: number, dt: number) => void;
}

/** One stick of altar incense, and how far it has burnt down its length. */
interface Incense {
  stick: TransformNode;
  marker: TransformNode | null;
  /** From its tip down to its splint (unit), and how far it can burn (m). */
  down: Vector3;
  reach: number;
  start: Vector3;
  markerStart: Vector3 | null;
}

/**
 * The haunting of Sora's studio, one night in five beats (data/studioScares.ts): the
 * street outside and its silence, the picture and the drawing, the woman behind the
 * bathroom's frosted glass and the wet footprints to the bed, the breathing under the
 * bed and the altar's candles dying before the brownout, and after the telephone call
 * the woman in the doorway in the lightning and the steps on the floor above. Also the
 * studio's hinged doors (solid, with Havok leaves) and what is heard of all of it, all
 * from real recordings.
 */
export class StudioScares {
  private readonly scene: Scene;
  /** Seconds Sora has been free to move (the opening and cutscenes do not count). */
  private time = 0;
  private readonly pieces = new Map<string, Piece>();
  private readonly doors = new Map<StudioDoorId, DoorState>();
  private readonly falls: Fall[] = [];
  private readonly hits: (() => void)[] = [];
  private readonly sfx = new Map<Kind, SoundPool>();
  private bathDrip: StaticSound | null = null;
  private bathFaucet: StaticSound | null = null;
  private preay: Preay | null = null;
  private figure: AbstractMesh[] = [];
  private glassMaterial: PBRMaterial | null = null;
  private altar: "waiting" | "falling" | "fallen" = "waiting";
  private readonly altarWaiting: (() => void)[] = [];
  /** How long Sora has had the satchel (s). */
  private holding = 0;
  private pictureAt: Vector3 | null = null;
  private altarAt: Vector3 | null = null;
  private readonly incense: Incense[] = [];
  /** The altar incense's glowing tips: their own material, to go grey (ashIncense). */
  private altarEmber: PBRMaterial | null = null;

  private bathVisuals: StudioBathVisuals | null = null;
  private bedImprint: StudioBedImprint;
  /** When the brownout began (free time), or null before it. */
  private brownoutAt: number | null = null;
  /**
   * The storm's light on her alone, so she is never lost in the dark she stands in: a
   * cold key from where the flash comes from, a faint rim from behind. Both follow the
   * lightning's own level, flash for flash, and light nothing else.
   */
  private ghostKey: SpotLight | null = null;
  private ghostRim: PointLight | null = null;
  private ghostLit = false;
  private flames: StudioFlamesAndSmoke | null = null;
  private street: StudioStreetLife;
  private sketch: StudioSketchFigure | null = null;
  /** After the call: the drawing of Sora at the telephone, from behind. */
  private callSketch: StudioCallSketch | null = null;
  private doorFigure: StudioDoorFigure | null = null;
  private upstairs: StudioUpstairs;
  private visitedBackOrBath = false;
  private faucetRunning = false;
  private bathDipperNode: TransformNode | null = null;
  private bathTankAt: Vector3 | null = null;
  private bathFaucetAt: Vector3 | null = null;
  private bathBulbAt: Vector3 | null = null;
  private stairDoorAt: Vector3 | null = null;

  /** When the street went quiet (free time), or -1 before; long ago on a restored save. */
  private silenceAt = -1;
  private tiltAt = -1;
  private callAt = -1;
  /** The woman behind the bathroom glass: placed, then seen, and how long watched. */
  private silhouette: "none" | "placed" | "seen" | "gone" = "none";
  private watched = 0;
  private lookedAway = 0;
  /** Breathing under the bed: the voice now breathing, and when the next breath comes. */
  private breathing = false;
  private breathVoice: StaticSound | null = null;
  private nextBreath = 0;
  private satchelGrab: SatchelGrab | null = null;
  private grabbing = false;
  private sightingLive = false;
  private doorwayInView = 0;
  /** When the bedroom door slams if Sora has not turned to the knock (free time), or -1. */
  private hallSlamAt = -1;
  private trailEndsAt = 0;
  private bathUnseenTime = 0;
  private bathInsideTime = 0;
  private nextCreak = 40;
  private readonly rand = seededRandom(1932_28);

  constructor(
    private readonly game: Game,
    private readonly lights: StudioLights,
    private readonly score: () => DreadScore,
  ) {
    this.scene = game.scene;
    this.street = new StudioStreetLife(game);
    this.upstairs = new StudioUpstairs(game);
    this.bedImprint = new StudioBedImprint(game.scene);
  }

  // ---------------------------------------------------------------- loading

  async load(): Promise<void> {
    const flags = this.game.flags;
    for (const mesh of this.scene.meshes) if (/_shard_\d+$/.test(mesh.name)) mesh.isVisible = false;
    this.pictureAt = this.group("fall_picture")?.getAbsolutePosition().clone() ?? null;
    const shelf = this.group("fall_altar_shelf");
    if (shelf) {
      const { min, max } = shelf.getHierarchyBoundingVectors(true);
      this.altarAt = Vector3.Center(min, max);
    }
    this.bathDipperNode = this.group("haunt_bath_dipper");
    // The cotton sheet over the mattress, smooth until a body has lain on it.
    this.bedImprint.build();
    this.stairDoorAt = this.group("interact_door")?.getAbsolutePosition().clone() ?? null;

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
    // The bathroom door's glass and the light under it, made while the door is shut.
    const bathDoor = this.doors.get("haunt_bath_door");
    if (bathDoor) {
      bathDoor.node.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), bathDoor.closedRad);
      bathDoor.node.computeWorldMatrix(true);
      this.doorFigure = new StudioDoorFigure(this.scene, bathDoor.node);
      this.applyDoorAngle(bathDoor);
    }

    const marker = (name: string, fallback: Vector3) =>
      this.scene.getTransformNodeByName(`marker_${name}`)?.getAbsolutePosition().clone() ??
      fallback;
    const mirrorAt = marker("bath_mirror", runtime(1.72, 16.712, 1.57));
    this.bathTankAt = marker("bath_tank", runtime(0.5, 16.24, 0.72));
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
      tankAt: this.bathTankAt,
    });
    this.flames = new StudioFlamesAndSmoke(this.scene);
    const paper = this.scene.getMeshByName("interact_illustration");
    if (paper) {
      this.sketch = new StudioSketchFigure(this.scene, paper);
      this.callSketch = new StudioCallSketch(this.scene, paper);
    }
    const bag = this.group("interact_satchel");
    const flap = this.scene.getMeshByName("satchel_flap_front");
    if (bag && flap instanceof Mesh && !this.game.inventory.has("satchel"))
      this.satchelGrab = new SatchelGrab(bag, this.game.hands.leftRig.skin, flap);
    this.findIncense();

    try {
      const asset = await Preay.load(this.scene);
      const preay = (this.preay = new Preay(asset, "studio_preay"));
      this.figure = preay.root.getChildMeshes(false);
      for (const mesh of this.figure) {
        mesh.isPickable = false;
        mesh.alwaysSelectAsActiveMesh = true;
      }
      this.setFigureLayer(UNSEEN);
      preay.standStill(0);
      preay.setEnabled(false);
      this.makeGhostLights();
    } catch (error) {
      console.warn("[StudioScares] the Preay did not load", error);
    }

    // A checkpoint: the house as it was left.
    const poses = decodePoses(flags.get(FALLEN_FLAG, ""));
    const called = flags.get("ep1.phone.answered", false);
    if (this.done("silence")) this.silenceAt = -1000;
    if (this.done("picture")) this.layPicture(poses);
    else if (this.done("pictureTilt")) {
      this.tiltPicture(true);
      this.tiltAt = this.time;
    }
    this.sketch?.show(Number(flags.get(SKETCH_FLAG, 0)) || 0);
    if (this.done("callSketch")) this.callSketch?.show(true);
    if (flags.get("ep1.clock.stopped", "")) this.flames.extinguish("shelf", false);
    if (this.done("bathFrosted")) this.silhouette = "gone";
    if (this.done("footprints")) {
      // Found again after a reload: still drying, unless the night has moved on.
      if (!called) this.bathVisuals.showWetFootprints(true, false, 60);
      this.bathVisuals.showHair(true);
    }
    if (this.done("bedFigure")) this.bedImprint.show(true);
    if (this.done("altar") || called) {
      // Back in the dark after a reload: the bed can still be shown in the lightning.
      if (!called) this.brownoutAt = -1000;
      this.altar = "fallen";
      this.flames.extinguish("altar", false);
      this.burnIncense(1);
      this.flames.incenseBurntOut();
      this.ashIncense();
      this.slipPrint(1);
      const mended = called && flags.get("ep1.studio.fuseFixed", false);
      this.lights.setMains(mended ? MAINS_RETURN.level : 0, mended);
    }
    if (called) this.callAt = this.time;
    if (this.done("upstairs")) this.upstairs.stop();
  }

  /** The recordings, each with a synthesised stand-in should it fail to load. */
  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const base = `${import.meta.env.BASE_URL}assets/ep1/audio/`;
    const loadClip = (file: string) => audio.load([`${base}${file}.ogg`, `${base}${file}.m4a`]);

    type Make = ((rate: number, rand: () => number) => Float32Array) | null;
    const list: [Kind, string[], Make, BusName, number, SpatialOptions][] = [
      [
        "picture",
        ["sfx_ep1_studio_picture"],
        (r, n) => sounds.smash(r, n, 1.7),
        "sfx",
        1,
        // A framed print hitting the boards is heard through the whole floor.
        { minDistance: 7, maxDistance: 40, volume: 1 },
      ],
      [
        "thunder",
        ["sfx_ep1_studio_thunder", "sfx_ep1_studio_thunder_2", "sfx_ep1_studio_thunder_3"],
        thunder,
        "threat",
        1,
        { minDistance: 30, volume: 0.95 },
      ],
      [
        "glass",
        ["sfx_ep1_studio_glass"],
        (r, n) => sounds.smash(r, n, 1.8),
        "sfx",
        1,
        { minDistance: 5, maxDistance: 34, volume: 1 },
      ],
      [
        "creak",
        ["sfx_ep1_studio_creak_1", "sfx_ep1_studio_creak_2", "sfx_ep1_studio_creak_3"],
        sounds.creak,
        "sfx",
        1,
        { minDistance: 1.8, volume: 0.55 },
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
        "waterStir",
        ["sfx_ep1_studio_water_stir"],
        null,
        "sfx",
        1,
        { minDistance: 1.4, volume: 0.6 },
      ],
      [
        "bulbFlicker",
        ["sfx_ep1_studio_bulb_flicker", "sfx_ep1_taxi_elec_flicker"],
        null,
        "sfx",
        1,
        { minDistance: 1.6, volume: 0.6 },
      ],
      // Under the bed: slow, shallow, close; the mattress over it takes the edge off.
      [
        "breath",
        ["sfx_ep1_studio_breath"],
        null,
        "threat",
        1,
        { minDistance: 1.5, maxDistance: 6, volume: 0.6 },
      ],
      [
        "panelTap",
        ["sfx_ep1_studio_panel_tap"],
        sounds.doorLatch,
        "threat",
        1,
        { minDistance: 2.6, volume: 0.82 },
      ],
      [
        "buckle",
        ["sfx_ep1_studio_strap_catch"],
        sounds.doorLatch,
        "threat",
        1,
        { minDistance: 1.8, volume: 0.9 },
      ],
      [
        "bedJoint",
        ["sfx_ep1_studio_bed_joint"],
        sounds.creak,
        "sfx",
        1,
        { minDistance: 1.7, volume: 0.66 },
      ],
      [
        // The hit on each sight of her: a deep recorded blow, close.
        "sting",
        ["sfx_ep1_village_stinger_low"],
        null,
        "threat",
        1,
        { minDistance: 4, volume: 1 },
      ],
      [
        "bedCreak",
        ["sfx_ep1_village_bed_creak"],
        null,
        "sfx",
        1,
        { minDistance: 1.4, maxDistance: 9, volume: 0.62 },
      ],
      [
        "wetStep",
        [1, 2, 3].map((i) => `sfx_ep1_studio_wet_heel_${i}`),
        null,
        "threat",
        1,
        { minDistance: 1.7, volume: 0.74 },
      ],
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

    // The bathroom's water: a faint steady drip, and the tap when it runs.
    const faucetPos = this.bathFaucetAt ?? runtime(1.605, 16.567, 0.839);
    const dripBuf = await loadClip("amb_ep1_bath_drip");
    if (dripBuf) {
      this.bathDrip = await audio.spatialSound("studio_bath_drip", dripBuf, "sfx", faucetPos, {
        loop: true,
        minDistance: 0.7,
        maxDistance: 7.5,
        volume: 0.34,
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

    await Promise.all([this.street.load(this.done("silence")), this.upstairs.load()]);
  }

  /**
   * Puts what the haunting shows for the first time where the warm-up views can see it,
   * so no shader is built in the middle of it.
   */
  prepareWarm(): () => void {
    const shown: AbstractMesh[] = [];
    const bedShown = this.bedImprint.warmupMeshes().filter((m) => !m.isEnabled());
    for (const m of bedShown) m.setEnabled(true);
    for (const mesh of [
      ...(this.bathVisuals?.warmupMeshes() ?? []),
      ...(this.flames?.warmupMeshes() ?? []),
      ...(this.doorFigure?.warmupMeshes() ?? []),
      ...this.upstairs.warmupMeshes(),
      ...this.bedImprint.warmupMeshes(),
      ...(this.satchelGrab ? [this.satchelGrab.hand] : []),
    ]) {
      if (!mesh.isVisible) {
        mesh.isVisible = true;
        shown.push(mesh);
      }
    }
    const unsketch = this.sketch?.warm() ?? (() => undefined);
    const uncall = this.callSketch?.warm() ?? (() => undefined);
    this.bathVisuals?.showHair(true);
    const glass = this.pictureAt
      ? this.brokenGlass("warm_glass", 1, this.pictureAt.add(new Vector3(0.3, 0, 0)), 0)
      : [];
    let unwarm: () => void = () => undefined;
    if (this.preay) {
      // Seen in the lightning after the call: drawn once now, and in the flash's shadows.
      this.setFigureLayer(SEEN);
      this.preay.place(new Vector3(-0.6, FLOOR, -8.4), Math.PI);
      this.preay.standStill(0);
      this.preay.setEnabled(true);
      unwarm = this.lights.warmFlash(this.figure);
    }
    return () => {
      for (const m of bedShown) m.setEnabled(false);
      for (const mesh of shown) mesh.isVisible = false;
      for (const mesh of glass) mesh.dispose();
      unsketch();
      uncall();
      this.bathVisuals?.showHair(this.done("footprints"));
      unwarm();
      this.setFigureLayer(UNSEEN);
      this.preay?.setEnabled(false);
    };
  }

  // ---------------------------------------------------------------- public hooks

  /**
   * As Sora reaches for the satchel a hand darts out at it from over the foot of the bed
   * and is gone again before it touches it: a blow, the bed's frame knocked. The bag is
   * hers a moment later.
   */
  catchSatchel(onRelease: () => void): boolean {
    const grab = this.satchelGrab;
    if (!grab || this.grabbing) return false;
    this.grabbing = true;
    this.breathVoice?.stop();
    this.breathing = false;
    const at = grab.hand.getAbsolutePosition();
    this.surprise(1);
    this.play("bedJoint", at, 1);
    // The room sinks dark as it comes (the bulbs sag, Sora's eyes flinch), so the hand is
    // only a pale shape out of the dark, and nothing of where its arm should be.
    this.lights.mainsDip(0.5);
    this.play("bulbFlicker", at.add(new Vector3(0, 1.6, 0)), 0.6);
    const atmosphere = this.game.atmosphere;
    const ease = (x: number) => x * x * (3 - 2 * x);
    const fall: Fall = {
      time: 0,
      cues: [{ at: 0.12, play: () => this.play("buckle", at, 0.6) }],
      step: (t) => {
        const down = Math.min(1, t / 0.05);
        const up = Math.max(0, Math.min(1, (t - SatchelGrab.LENGTH) / 0.4));
        atmosphere.dim = 1 - 0.62 * ease(down) * (1 - ease(up));
        if (t < SatchelGrab.LENGTH) return grab.step(t);
        if (!grab.done) {
          grab.finish();
          this.grabbing = false;
          onRelease();
        }
        if (up >= 1) {
          atmosphere.dim = 1;
          fall.step = undefined;
        }
      },
    };
    this.falls.push(fall);
    return true;
  }

  /** Resolves once the altar's omen and the brownout are over (at once if they are). */
  altarFallen(): Promise<void> {
    if (this.altar === "fallen") return Promise.resolve();
    return new Promise((done) => this.altarWaiting.push(done));
  }

  /** The omen has come, or is coming. */
  get altarDone(): boolean {
    return this.altar !== "waiting";
  }

  /** Whether the cold bathroom tap is currently running. */
  get faucetIsRunning(): boolean {
    return this.faucetRunning;
  }

  /** True when the given interactive studio door is swung wide enough to walk through. */
  isDoorOpen(id: StudioDoorId): boolean {
    const d = this.doors.get(id);
    if (!d) return false;
    return isDoorWalkablyOpen(d.target, d.openRad, d.closedRad);
  }

  /** Doors are never held shut by anything in this house. */
  isDoorLocked(id: StudioDoorId): boolean {
    void id;
    return false;
  }

  /** Opens or closes any hinged door smoothly, with solid physics and its latch. */
  toggleDoor(id: StudioDoorId): DoorToggleResult {
    const d = this.doors.get(id);
    if (!d) return "closed";
    const at = d.node.getAbsolutePosition();
    // Opening the bathroom door on her: the bulb dips, and when it is back she is gone.
    if (id === "haunt_bath_door" && this.silhouette === "placed") this.silhouetteGone(false);
    if (id === "haunt_bath_door" && this.silhouette === "seen") this.silhouetteGone(true);
    const opening = !this.isDoorOpen(id);
    d.target = opening ? d.openRad : d.closedRad;
    d.speed = id === "haunt_balcony_door" ? 1.85 : 2.45;
    if (opening) {
      d.closingLatch = "none";
      this.play("doorLatch", at, id === "haunt_balcony_door" ? 0.82 : 0.7);
      this.play("doorOpen", at, 0.82);
    } else {
      d.closingLatch = "normal";
      this.play("doorCreak", at, 0.48);
    }
    if (id === "haunt_balcony_door" && opening) this.flames?.pulseDraught(0.85, 0.25, -0.95);
    return opening ? "opened" : "closed";
  }

  /** A brass latch click (the stair gate, tried before it is time to go). */
  playDoorLatch(at: Vector3): void {
    this.play("doorLatch", at, 0.76);
  }

  /** The stair gate unlatched and swung open (P07). */
  playDoorOpen(at: Vector3): void {
    if (this.game.flags.get("ep1.phone.answered", false) && !this.done("upstairs"))
      this.endUpstairs();
    this.play("doorLatch", at, 0.7);
    this.play("doorOpen", at, 0.85);
  }

  toggleBathDoor(): void {
    this.toggleDoor("haunt_bath_door");
  }

  /** Sora turns the bathroom's cold tap (`interact_bath_faucet`). */
  toggleFaucet(): void {
    this.setFaucetRunning(!this.faucetRunning);
    this.play("doorLatch", this.bathFaucetAt ?? this.game.camera.globalPosition, 0.3);
  }

  /** P05: the shelf candle is out: smoke rises from its wick. */
  onShelfCandleSnuffed(): void {
    this.flames?.extinguish("shelf", true);
  }

  /** Stops every loop (Sora is leaving the studio). */
  stopLoops(): void {
    this.bathDrip?.stop();
    this.bathFaucet?.stop();
    this.breathVoice?.stop();
    this.street.stop();
    this.upstairs.stop();
    this.bathVisuals?.setMirrorActive(false);
    this.game.audio?.duckAmbience(1, 0.2);
  }

  /** Yay Mey's call is over; the house stays dark until the fuse is mended (beat 5 begins). */
  onPhoneAnswered(): void {
    // A player can finish packing without investigating the bathroom.
    // Clear the glass before the same woman can appear in the doorway.
    if (this.silhouette === "placed" || this.silhouette === "seen") {
      this.silhouette = "gone";
      this.doorFigure?.hide();
      this.setFaucetRunning(false);
    }
    // The supply does not come back by itself: the fuse has blown (StudioQuests).
    this.callAt = this.time;
    this.score().pressure(0.22);
  }

  /** A real thunderclap for the storm's own lightning. */
  playStormThunder(at: Vector3): void {
    this.play("thunder", at, 0.85);
  }

  // ---------------------------------------------------------------- each frame

  update(dt: number, ringing = false): void {
    const game = this.game;
    const eye = game.camera.globalPosition;
    const bathLight = (this.lights.bathBulb.intensity / BATH_BULB_FULL) * this.lights.power;
    this.bathVisuals?.setMirrorActive(inBathroom(eye), false, eye, Math.min(1.15, bathLight));
    this.bathVisuals?.update(dt);
    this.stepDoors(dt);
    const bathDoor = this.doors.get("haunt_bath_door");
    const bathClosed = !!bathDoor && Math.abs(bathDoor.angle - bathDoor.closedRad) < 0.02;
    this.doorFigure?.update(dt, bathLight, bathClosed);
    this.street.update(dt);
    this.upstairs.update(dt, Math.max(this.lights.mains, 0.2));

    const balcony = this.doors.get("haunt_balcony_door");
    const balconyOpen = balcony
      ? Math.min(
          1,
          Math.abs(balcony.angle - balcony.closedRad) / Math.max(0.1, Math.abs(balcony.openRad)),
        )
      : 0;
    this.flames?.setPower(this.lights.power);
    this.flames?.update(dt, balconyOpen);

    for (const piece of this.pieces.values())
      if (piece.body) {
        piece.prev = piece.speed;
        piece.speed = piece.body.getLinearVelocity().length();
      }
    for (const hit of this.hits.splice(0)) hit();
    for (const fall of [...this.falls]) {
      fall.time += dt;
      for (const cue of fall.cues.filter((c) => c.at <= fall.time)) {
        fall.cues.splice(fall.cues.indexOf(cue), 1);
        cue.play();
      }
      fall.step?.(fall.time, dt);
      if (!fall.cues.length && !fall.step) this.falls.splice(this.falls.indexOf(fall), 1);
    }
    if (this.ghostLit && this.ghostKey && this.ghostRim) {
      // The lightning's level (it is 60 at a flash's peak, times its gain).
      const level = this.lights.lightning.intensity / 60;
      this.ghostKey.intensity = level * 26;
      this.ghostRim.intensity = level * 3.2;
    }
    if (this.sightingLive && this.preay?.isEnabled()) {
      this.preay.watch(eye);
      this.preay.standStill(dt);
    }
    if (game.cutscene || this.grabbing) return;
    this.time += dt;
    const forward = game.camera.getDirection(Vector3.Forward());
    if (inBackRoom(eye)) this.visitedBackOrBath = true;
    const packed = KIT.filter((k) => game.inventory.has(k)).length;
    const called = game.flags.get("ep1.phone.answered", false);
    const sinceSilence =
      this.silenceAt < -1 ? 999 : this.silenceAt < 0 ? -1 : this.time - this.silenceAt;

    // ---- Beat 2: the street goes quiet; the picture; the drawing.
    if (
      this.silenceAt === -1 &&
      (silenceDue(this.time, packed, this.visitedBackOrBath) || game.inventory.has("satchel"))
    )
      this.silence();
    if (sinceSilence >= 0) {
      if (
        this.pictureAt &&
        !this.done("pictureTilt") &&
        pictureTiltDue(sinceSilence, eye, forward, this.pictureAt)
      )
        this.tiltPicture(false);
      if (
        this.pictureAt &&
        this.done("pictureTilt") &&
        !this.done("picture") &&
        this.tiltAt >= 0 &&
        pictureFallDue(this.time - this.tiltAt, eye, this.pictureAt)
      )
        this.pictureFalls();
    }
    this.stepSketch(eye, forward, sinceSilence >= 0, called);

    // ---- Beat 3: the bathroom.
    if (sinceSilence >= 0 && !called)
      this.stepBathroom(dt, eye, forward, sinceSilence, bathDoor, bathClosed);

    // ---- Beat 4: the bed, then the altar and the brownout.
    if (sinceSilence >= 0 && !called) this.stepBed(eye, sinceSilence);
    if (this.altar === "waiting" && this.altarAt && game.inventory.has("satchel")) {
      this.holding += dt;
      const inside = inBackRoom(eye) && !inBathroom(eye);
      const away = inside ? angleTo(eye, forward, this.altarAt) : 180;
      if (
        this.time >= this.trailEndsAt &&
        sinceSilence >= 0 &&
        altarDue(this.holding, inside, away)
      )
        this.altarOmen();
    }

    // The bed in the lightning: in the dark after the omen, before the call.
    if (
      !called &&
      this.brownoutAt !== null &&
      !this.done("bedFigure") &&
      !this.sightingLive &&
      !this.lights.flashing &&
      bedFigureDue(this.time - this.brownoutAt, eye, forward)
    )
      this.bedFigure();

    // ---- Beat 5: after the call.
    if (called && this.callAt > -1) this.stepAfterCall(dt, eye, forward);

    // The house itself: old timber settling now and then, quietly.
    if (this.time >= this.nextCreak && !ringing) {
      this.nextCreak = this.time + 38 + this.rand() * 34;
      const p = eye.add(
        new Vector3((this.rand() - 0.5) * 6, 1.6 + this.rand(), (this.rand() - 0.5) * 6),
      );
      this.play("creak", p, 0.28 + this.rand() * 0.2);
    }
  }

  // ---------------------------------------------------------------- beat 2

  private silence(): void {
    this.silenceAt = this.time;
    this.game.flags.set(studioScareFlag("silence"), true);
    this.street.silence();
    this.score().pressure(0.16);
  }

  /** The drawing: she comes nearer only while the sheet is out of Sora's sight. */
  private stepSketch(eye: Vector3, forward: Vector3, silence: boolean, called: boolean): void {
    // After the call, a sheet that was not there: Sora at the telephone, from behind.
    const call = this.callSketch;
    if (call && called && !call.visible && sketchUnseen(eye, forward, call.centre)) {
      call.show(true);
      this.game.flags.set(studioScareFlag("callSketch"), true);
    }
    const sketch = this.sketch;
    if (!sketch) return;
    const bathroom = this.done("bathFrosted") || this.done("footprints");
    const want = sketchStage(silence, bathroom, called);
    if (want <= sketch.stage) return;
    if (!sketchUnseen(eye, forward, sketch.centre)) return;
    sketch.show(want);
    this.game.flags.set(SKETCH_FLAG, want);
  }

  /** The picture by the balcony doors is found hanging crooked on its nail. */
  private tiltPicture(restoring: boolean): void {
    const node = this.pictureNode();
    if (!node) return;
    const axis = new Vector3(1, 0, 0);
    const rest = PICTURE.tilt * DEG;
    if (restoring) {
      node.rotationQuaternion = Quaternion.RotationAxis(axis, rest);
      return;
    }
    this.play("creak", node.position, 0.65);
    const slip: Fall = {
      time: 0,
      cues: [],
      step: (t) => {
        const angle = rest * (1 - Math.exp(-6 * t) * Math.cos(15 * t));
        node.rotationQuaternion = Quaternion.RotationAxis(axis, t < 1 ? angle : rest);
        if (t >= 1) slip.step = undefined;
      },
    };
    this.falls.push(slip);
    this.tiltAt = this.time;
    this.game.flags.set(studioScareFlag("pictureTilt"), true);
  }

  /** Off its nail, heard from the back of the house: found later on the floor. */
  private pictureFalls(): void {
    this.game.flags.set(studioScareFlag("picture"), true);
    const node = this.pictureNode();
    if (!node) return;
    const out = this.awayFromWall(node);
    const piece = this.dynamic("picture", node, this.box(node), 1.6, (at, speed) =>
      this.pictureHits(at, speed),
    );
    piece.body?.setLinearVelocity(out.scale(0.3));
    piece.body?.setAngularVelocity(Vector3.Cross(Vector3.Up(), out).scale(1.8));
    this.falls.push({
      time: 0,
      cues: [
        { at: 1.2, play: () => this.strike(piece, node.position.clone(), 4) },
        { at: 3, play: () => this.layStill(["picture", ...this.named("picture_glass")]) },
      ],
    });
  }

  private pictureHits(at: Vector3, speed: number): void {
    void speed;
    this.play("picture", at, 1);
    this.play("glass", at, 1);
    const glass = this.scene.getMeshByName("fall_picture_glass");
    if (glass) glass.isVisible = false;
    const pieces = this.brokenGlass("picture_glass", 7, at.add(new Vector3(0, 0.04, 0)), 11);
    pieces.forEach((mesh, k) => {
      const piece = this.dynamic(mesh.name, mesh, this.box(mesh), 0.02);
      const a = (k / pieces.length) * Math.PI * 2 + Math.random();
      piece.body?.setLinearVelocity(new Vector3(Math.cos(a) * 1.4, 0.4, Math.sin(a) * 1.4));
      piece.body?.setAngularVelocity(new Vector3(Math.random() * 8, Math.random() * 8, 0));
    });
  }

  /** The picture as its own node, pivoting on the nail above the frame's top. */
  private pictureNode(): TransformNode | null {
    const known = this.pieces.get("picture")?.node;
    if (known) return known;
    const group = this.group("fall_picture");
    if (!group) return null;
    group.computeWorldMatrix(true);
    const { min, max } = group.getHierarchyBoundingVectors(true);
    const nail = new Vector3((min.x + max.x) / 2, max.y + 0.03, (min.z + max.z) / 2);
    const node = this.detach(group, "picture", nail);
    this.pieces.set("picture", { node, body: null, speed: 0, prev: 0 });
    return node;
  }

  private layPicture(poses: Record<string, number[]>): void {
    const node = this.pictureNode();
    if (!node) return;
    const glass = this.scene.getMeshByName("fall_picture_glass");
    if (glass) glass.isVisible = false;
    const pose = poses.picture;
    if (pose) this.pose(node, pose);
    else {
      const out = this.awayFromWall(node);
      node.position.set(
        node.position.x + out.x * 0.25,
        FLOOR + 0.015,
        node.position.z + out.z * 0.25,
      );
      node.rotationQuaternion = Quaternion.RotationAxis(
        Vector3.Cross(Vector3.Up(), out),
        Math.PI / 2,
      );
    }
    for (const mesh of this.brokenGlass("picture_glass", 7, node.position, 11)) {
      const kept = poses[mesh.name];
      if (kept) this.pose(mesh, kept);
      else mesh.dispose();
    }
  }

  // ---------------------------------------------------------------- beat 3

  private bedroomShut(): boolean {
    const door = this.doors.get("haunt_bedroom_door");
    return !!door && Math.abs(door.angle - door.closedRad) < 0.02;
  }

  private stepBathroom(
    dt: number,
    eye: Vector3,
    forward: Vector3,
    sinceSilence: number,
    door: DoorState | undefined,
    closed: boolean,
  ): void {
    // The tap is running when Sora next comes into the back room.
    if (inBackRoom(eye) && !this.done("bathFaucet")) {
      this.game.flags.set(studioScareFlag("bathFaucet"), true);
      this.setFaucetRunning(true);
    }
    // A player packing with their back to the bathroom hears the pane answer once.
    // If they are already facing it, the shadow can approach the glass in plain view.
    const inBedroom = inBackRoom(eye) && !inBathroom(eye);
    this.bathUnseenTime = inBedroom && closed ? this.bathUnseenTime + dt : 0;
    this.bathInsideTime = inBathroom(eye) ? this.bathInsideTime + dt : 0;
    // The woman behind the glass.
    if (door && this.doorFigure && this.silhouette !== "gone" && !this.done("footprints")) {
      const at = door.closedCenter;
      const unseenPlacement = silhouettePlaceDue(
        sinceSilence,
        eye,
        forward,
        at,
        closed,
        this.bedroomShut(),
      );
      if (this.silhouette === "none" && (unseenPlacement || this.bathUnseenTime >= 1.2)) {
        this.silhouette = "placed";
        this.doorFigure.show(unseenPlacement ? 0 : 0.25);
      } else if (this.silhouette === "placed") {
        if (
          this.bathUnseenTime >= 0.7 &&
          !this.done("bathKnock") &&
          !silhouetteSeen(eye, forward, at)
        ) {
          this.game.flags.set(studioScareFlag("bathKnock"), true);
          this.knock(at, 0.29);
        }
        if (silhouetteSeen(eye, forward, at)) {
          this.silhouette = "seen";
          this.watched = 0;
          this.lookedAway = 0;
          this.game.flags.set(studioScareFlag("bathFrosted"), true);
          this.score().pressure(0.26);
          this.surprise(0.8);
        }
      } else if (this.silhouette === "seen") {
        const seen = silhouetteSeen(eye, forward, at);
        this.watched += dt;
        this.lookedAway = seen ? 0 : this.lookedAway + dt;
        if (
          along(eye, at) < SILHOUETTE.leave ||
          this.watched > SILHOUETTE.stay ||
          this.lookedAway > SILHOUETTE.unwatched
        )
          this.silhouetteGone(true);
      }
    }
    // Inside: the footprints behind her, the hair, the water still moving.
    const doorway = door?.closedCenter ?? runtime(2.42, 14.1, 0);
    if (
      !this.done("footprints") &&
      (footprintsDue(eye, forward, doorway) ||
        this.bathInsideTime >= 1.15 ||
        (inBedroom && this.game.inventory.has("satchel")))
    ) {
      this.game.flags.set(studioScareFlag("footprints"), true);
      this.trailEndsAt = this.time + FOOTFALL_TIMES[FOOTFALL_TIMES.length - 1] + 0.25;
      this.bathVisuals?.showWetFootprints(true, true);
      this.falls.push({
        time: 0,
        cues: FOOTPRINTS.map(([x, y], i) => ({
          at: FOOTFALL_TIMES[i],
          play: () => this.play("wetStep", runtime(x, y, FLOOR + 0.02), i % 2 ? 0.72 : 0.9),
        })),
      });
      this.bathVisuals?.showHair(true);
      if (this.silhouette === "placed" || this.silhouette === "seen") {
        this.silhouetteGone(this.silhouette === "seen");
      }
      this.setFaucetRunning(false);
    }
    if (
      this.done("footprints") &&
      !this.done("bathTank") &&
      this.bathTankAt &&
      bathTankDue(eye, forward, this.bathTankAt)
    ) {
      this.game.flags.set(studioScareFlag("bathTank"), true);
      this.bathVisuals?.triggerTankRipples();
      this.play("waterStir", this.bathTankAt, 0.5);
      this.swayDipper();
    }
  }

  /** The bulb dips; when it comes back there is no one behind the glass, and the tap is off. */
  private silhouetteGone(seen: boolean): void {
    this.silhouette = "gone";
    this.game.flags.set(studioScareFlag("bathFrosted"), true);
    const bulb = this.bathBulbAt ?? runtime(1.68, 15.45, 2.52);
    this.lights.setBathBulbLevel(0.04);
    if (seen) this.play("bulbFlicker", bulb, 0.4);
    this.falls.push({
      time: 0,
      cues: [
        {
          at: 0.16,
          play: () => {
            this.doorFigure?.hide();
            this.setFaucetRunning(false);
          },
        },
        { at: 0.24, play: () => this.lights.setBathBulbLevel(1) },
        {
          // One wet step on the tiles, inside, away from the door.
          at: 0.7,
          play: () => {
            if (seen && !this.done("footprints"))
              this.play("wetStep", runtime(1.6, 15.2, 0.05), 0.45);
          },
        },
      ],
    });
  }

  /** The dipper on the cistern's rim rocks a little, as if just let go of. */
  private swayDipper(): void {
    const dipper = this.bathDipperNode;
    if (!dipper) return;
    const baseRot = dipper.rotationQuaternion?.clone() ?? Quaternion.Identity();
    const fall: Fall = {
      time: 0,
      cues: [],
      step: (t) => {
        const rock = Math.sin(t * 9) * Math.exp(-t * 2.2) * 0.06;
        dipper.rotationQuaternion = baseRot.multiply(
          Quaternion.RotationAxis(new Vector3(0, 0, 1), rock),
        );
        if (t >= 2.4) fall.step = undefined;
      },
    };
    this.falls.push(fall);
  }

  private setFaucetRunning(on: boolean): void {
    this.faucetRunning = on;
    this.bathVisuals?.setFaucetRunning(on);
    if (on) this.bathFaucet?.play();
    else this.bathFaucet?.stop();
  }

  // ---------------------------------------------------------------- beat 4

  /** Breathing under the bed, that stops dead when Sora comes close. */
  private stepBed(eye: Vector3, sinceSilence: number): void {
    if (this.done("bedBreath")) return;
    const under = runtime(UNDER_BED.x, UNDER_BED.y, UNDER_BED.z);
    const d = along(eye, under);
    const omen = this.altar !== "waiting" || this.game.inventory.has("satchel");
    if (this.breathing) {
      if (d <= BED.noticed || omen) {
        // Heard: cut off mid-breath. Nothing more.
        this.breathVoice?.stop();
        this.breathing = false;
        this.game.flags.set(studioScareFlag("bedBreath"), true);
        return;
      }
      if (d > BED.hear + 0.6) {
        this.breathVoice?.stop();
        this.breathing = false;
        return;
      }
      if (this.time >= this.nextBreath) {
        this.breathVoice = this.play("breath", under, 0.75 + this.rand() * 0.25);
        this.nextBreath = this.time + 3.3 + this.rand() * 1.1;
      }
      return;
    }
    if (bedBreathDue(eye, sinceSilence, this.done("footprints"), omen)) {
      this.breathing = true;
      this.play("bedJoint", under, 0.8);
      this.breathVoice = this.play("breath", under, 0.9);
      this.nextBreath = this.time + 2.8;
    }
  }

  /**
   * Beat 4: once Sora has the satchel the altar's candles bend and die one after another,
   * the incense burns down to its splints, the print slips crooked; then the brownout,
   * and once the bulbs are dead the telephone may ring (altarFallen).
   */
  private altarOmen(): void {
    this.altar = "falling";
    this.game.flags.set(studioScareFlag("altar"), true);
    const flames = this.flames;
    const towardSora = () => {
      const at = this.altarAt ?? Vector3.Zero();
      const to = this.game.camera.globalPosition.subtract(at);
      return [to.x, to.z] as const;
    };
    const [sx, sz] = towardSora();
    flames?.setAltarOmenSmoke(0.75, sx, sz);
    const cues: Cue[] = OMEN.candles.map((at, k) => ({
      at,
      play: () => {
        // A draught along the shelf, west to east, as someone passing would make.
        flames?.pulseDraught(0.95, -1, 0.2);
        this.falls.push({
          time: 0,
          cues: [{ at: 0.22, play: () => flames?.extinguishAltarCandle(k, true) }],
        });
      },
    }));
    cues.push(
      { at: OMEN.incense[0], play: () => flames?.flareAltarIncense(1) },
      {
        at: OMEN.incense[1],
        play: () => {
          flames?.incenseBurntOut();
          flames?.setAltarOmenSmoke(0);
          this.ashIncense();
        },
      },
      { at: OMEN.print, play: () => this.slipPrint(0) },
      {
        at: OMEN.brownout,
        play: () => {
          this.lights.brownout();
          this.brownoutAt = this.time;
          this.score().pressure(0.3);
          const eye = this.game.camera.globalPosition;
          const bulbs = [
            this.marker("airwell_bulb", runtime(1.95, 8.0, 2.02)),
            this.marker("desk_lamp", runtime(2.05, 0.7, 1.16)),
            this.bathBulbAt ?? runtime(1.68, 15.45, 2.52),
          ].sort((a, b) => Vector3.Distance(a, eye) - Vector3.Distance(b, eye));
          this.play("bulbFlicker", bulbs[0], 0.5);
        },
      },
      {
        at: OMEN.done,
        play: () => {
          this.altar = "fallen";
          for (const done of this.altarWaiting.splice(0)) done();
        },
      },
    );
    const [b0, b1] = OMEN.incense;
    this.falls.push({
      time: 0,
      cues,
      step: (t) => {
        if (t >= b0) this.burnIncense(Math.min(1, (t - b0) / (b1 - b0)));
      },
    });
  }

  /** The altar's incense sticks (each with its tip marker), for burning down. */
  private findIncense(): void {
    for (let k = 0; k < 5; k++) {
      // Exported as a node over its four parts (splint, paste, ash, ember).
      const stick = this.group(`altar_incense_${k}`);
      if (!stick) continue;
      for (const mesh of stick.getChildMeshes(false)) {
        const material = mesh.material;
        if (!(material instanceof PBRMaterial) || !/ember/i.test(material.name)) continue;
        this.altarEmber ??= material.clone("M_studio_altar_incense_ember");
        mesh.material = this.altarEmber;
      }
      const marker = this.scene.getTransformNodeByName(`marker_altar_incense_${k}`);
      stick.computeWorldMatrix(true);
      const { min, max } = stick.getHierarchyBoundingVectors(true);
      const tip =
        marker?.getAbsolutePosition().clone() ??
        new Vector3((min.x + max.x) / 2, max.y, (min.z + max.z) / 2);
      // Its foot is the bounding corner furthest from the tip, at the bottom.
      const foot = new Vector3((min.x + max.x) / 2, min.y, (min.z + max.z) / 2);
      const length = Vector3.Distance(tip, foot);
      const down = foot.subtract(tip).normalize();
      this.incense.push({
        stick,
        marker,
        down,
        // Down to the splint: the paste body and the ash collar burn (the splint stays).
        reach: Math.max(0, length - 0.058),
        start: stick.position.clone(),
        markerStart: marker?.position.clone() ?? null,
      });
    }
  }

  /** The sticks burnt `k` (0–1) of the way down: they sink into the ash, tips glowing. */
  private burnIncense(k: number): void {
    const ease = 1 - (1 - k) ** 1.4;
    for (const inc of this.incense) {
      const parent = inc.stick.parent as TransformNode | null;
      // `down` is in world space; turn it into the stick's parent's space to move it.
      const local = parent
        ? Vector3.TransformNormal(inc.down, parent.getWorldMatrix().clone().invert())
        : inc.down;
      const shift = local.scale(inc.reach * ease);
      inc.stick.position.copyFrom(inc.start.add(shift));
      if (inc.marker && inc.markerStart) inc.marker.position.copyFrom(inc.markerStart.add(shift));
    }
  }

  /**
   * Burnt out: the altar sticks' glowing tips go grey. Their ember is their own copy of
   * the material (findIncense), recoloured here: swapping a material on a shadow caster
   * mid-scene leaves its shadow shader unbuilt for a frame.
   */
  private ashIncense(): void {
    const ember = this.altarEmber;
    if (!ember) return;
    ember.emissiveColor = Color3.Black();
    ember.albedoColor = new Color3(0.42, 0.4, 0.37);
    ember.roughness = 0.97;
  }

  /** The Buddha print slips on its nail, swings, and hangs crooked (`k` 1: at once). */
  private slipPrint(k: number): void {
    const group = this.group("fall_altar_print");
    if (!group) return;
    let node = this.pieces.get("altar_print")?.node ?? null;
    if (!node) {
      node = this.detach(group, "altar_print", group.getAbsolutePosition().clone());
      this.pieces.set("altar_print", { node, body: null, speed: 0, prev: 0 });
    }
    const print = node;
    const rest = OMEN.printTilt * DEG;
    if (k >= 1) {
      print.rotationQuaternion = Quaternion.RotationAxis(new Vector3(0, 0, 1), rest);
      return;
    }
    this.play("creak", print.getAbsolutePosition(), 0.3);
    const fall: Fall = {
      time: 0,
      cues: [],
      step: (t) => {
        // Slips, overshoots, settles: a frame swinging on a nail.
        const a = rest * (1 - Math.exp(-t / 0.18) * Math.cos(t * 11));
        print.rotationQuaternion = Quaternion.RotationAxis(new Vector3(0, 0, 1), a);
        if (t > 2.2) {
          print.rotationQuaternion = Quaternion.RotationAxis(new Vector3(0, 0, 1), rest);
          fall.step = undefined;
          this.lights.refreshShadows();
        }
      },
    };
    this.falls.push(fall);
  }

  /**
   * The bed in the lightning. The house is dark; the storm's light comes in only through
   * the back room's doorway from the airwell. In one flash the bed is as it was. In the
   * dark after it the old frame's joints creak, slowly, as if a body lay down on it. In
   * the next flash no one is there, but the sheet is pressed down in the shape of a
   * woman lying on her back, and damp where she lay. No one is ever seen.
   */
  private bedFigure(): void {
    this.game.flags.set(studioScareFlag("bedFigure"), true);
    this.score().pressure(0);
    const bed = runtime(3.85, 12.95, 0.6);
    // Through the doorway from the airwell: inside its head, aimed down onto the bed.
    const door = runtime(DOORWAY.x + 0.35, DOORWAY.y + 0.1, 2.05);
    const cold = new Color3(0.7, 0.78, 1);
    const flash = (gain: number, decay: number) =>
      this.lights.strikeFrom(door, bed, [], { pulses: [0], decay }, gain, cold);
    this.falls.push({
      time: 0,
      cues: [
        { at: 0.05, play: () => flash(1.1, 0.14) },
        // In the dark: the frame takes a weight, then settles.
        { at: 0.6, play: () => this.play("bedCreak", bed, 1) },
        // Where someone lay, in the dark between the flashes.
        { at: 0.9, play: () => this.bedImprint.show(true) },
        { at: 1.25, play: () => flash(1.3, 0.2) },
        {
          at: 1.8,
          play: () => {
            this.score().pressure(0.34);
          },
        },
      ],
    });
  }

  // ---------------------------------------------------------------- beat 5

  private knock(at: Vector3, interval: number): void {
    this.play("panelTap", at, 0.68);
    this.falls.push({
      time: 0,
      cues: [{ at: interval, play: () => this.play("panelTap", at, 1) }],
    });
  }

  private stepAfterCall(dt: number, eye: Vector3, forward: Vector3): void {
    const since = this.time - this.callAt;
    const looking = sightingDue(since, eye, forward);
    this.doorwayInView = looking ? this.doorwayInView + dt : 0;
    const waiting = !this.done("sighting") && !this.done("upstairs");
    // Something at the back room's doorway draws her round: a knock on its frame and the
    // door's hinges, while her back is to it.
    if (since >= 0.5 && !looking && !inBackRoom(eye) && waiting && !this.done("hallKnock")) {
      this.game.flags.set(studioScareFlag("hallKnock"), true);
      this.knock(runtime(DOORWAY.x, DOORWAY.y, 1.35), 0.38);
      this.play("doorCreak", runtime(DOORWAY.x, DOORWAY.y, 1.2), 1);
      this.hallSlamAt = this.time + 5;
    }
    // If she still has not turned, the bedroom door slams, hard.
    if (
      waiting &&
      this.hallSlamAt > 0 &&
      this.time >= this.hallSlamAt &&
      !looking &&
      !inBackRoom(eye)
    ) {
      this.hallSlamAt = -1;
      this.slamBedroomDoor();
    }
    if (this.preay && !this.done("sighting") && !this.lights.flashing && this.doorwayInView >= 0.08)
      this.sighting();
    if (
      !this.done("upstairs") &&
      !this.upstairs.walking &&
      (this.done("sighting") || since > UPSTAIRS.fallback + 6)
    ) {
      if (!this.sightingLive) this.upstairs.start();
    }
    if (
      this.upstairs.walking &&
      this.stairDoorAt &&
      along(eye, this.stairDoorAt) <= UPSTAIRS.gate
    ) {
      this.endUpstairs();
    }
  }

  /** The bedroom door swung to with a bang from the back of the house. */
  private slamBedroomDoor(): void {
    const door = this.doors.get("haunt_bedroom_door");
    const at = door?.node.getAbsolutePosition() ?? runtime(DOORWAY.x, DOORWAY.y, 1.2);
    if (door) {
      door.target = door.closedRad;
      door.speed = 9;
      door.closingLatch = "none";
    }
    this.play("doorSlam", at, 1);
    this.lights.mainsDip(0.35);
    this.score().pressure(0.45);
  }

  private endUpstairs(): void {
    this.upstairs.lastFootfall();
    this.upstairs.stop();
    this.game.flags.set(studioScareFlag("upstairs"), true);
  }

  /**
   * Beat 5: the weak supply all but fails; lightning flickers down the open airwell onto
   * the back room's doorway, and a woman is standing in it, facing Sora. With each flash
   * she is a step nearer, her head lower; on the last she is close, and then the dark,
   * and no one. A blow on the first sight of her, a harder one on the last.
   */
  private sighting(): void {
    const preay = this.preay;
    if (!preay) return;
    this.game.flags.set(studioScareFlag("sighting"), true);
    this.sightingLive = true;
    this.score().pressure(0);
    this.lights.mainsDip(2.2);
    this.play("bulbFlicker", this.marker("airwell_bulb", runtime(1.95, 8.0, 2.02)), 0.7);
    const open = this.isDoorOpen("haunt_bedroom_door");
    const feet = open ? runtime(DOORWAY.x, DOORWAY.y, FLOOR) : runtime(DOORWAY.x, 8.9, FLOOR);
    const sky = runtime(2.1, 7.5, 3.9);
    const cold = new Color3(0.72, 0.8, 1);
    // Four flashes, a stride nearer each time (never closer than 1.5 m).
    const pulses = [0, 0.32, 0.62, 0.9];
    const eye0 = this.game.camera.globalPosition.clone();
    const toward = new Vector3(eye0.x - feet.x, 0, eye0.z - feet.z);
    const room = Math.max(0, toward.length() - 1.5);
    toward.normalize();
    // Out of the doorway's shadow from the first flash, into the airwell's light.
    const at = (k: number) => feet.add(toward.scale(Math.min(room, 0.55 + k * 0.5)));
    const key = runtime(0.95, 8.05, 2.95);
    const pose = (k: number) => {
      const p = at(k);
      this.lightGhost(key, p.add(new Vector3(0, 1.25, 0)), runtime(0.6, 10.3, 1.9));
      const eye = this.game.camera.globalPosition;
      preay.place(p, Math.atan2(eye.x - p.x, eye.z - p.z));
      preay.setHorror({ neckTilt: 0.1 + k * 0.12, hunch: 0.12 + k * 0.12, overShoulder: 0 });
      if (k === 3) preay.triggerTwitch(0.8, 0.3);
      preay.standStill(0);
      for (const mesh of this.figure) mesh.computeWorldMatrix(true);
    };
    const cues: Cue[] = pulses.map((t, k) => ({
      at: 0.05 + t,
      play: () => {
        pose(k);
        if (k === 0) {
          this.setFigureLayer(SEEN);
          preay.setEnabled(true);
          this.lights.strikeFrom(
            sky,
            at(1).add(new Vector3(0, 1.1, 0)),
            this.figure,
            { pulses, decay: 0.13 },
            1.1,
            cold,
          );
          this.surprise(1);
        }
        if (k === 3) this.surprise(0.75);
      },
    }));
    cues.push(
      {
        // In the dark after the last flash she is gone.
        at: 0.05 + pulses[3] + 0.32,
        play: () => {
          preay.setEnabled(false);
          this.setFigureLayer(UNSEEN);
          this.unlightGhost();
          this.sightingLive = false;
        },
      },
      { at: 2.2, play: () => this.score().pressure(0.3) },
    );
    this.falls.push({ time: 0, cues });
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

    // A solid 10 cm slab on the leaf's thin axis and 2 cm into the jambs, so the player's
    // capsule can never squeeze through a closed or ajar door.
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
    // STATIC + teleporting pre-step: an immovable wall to the character controller that
    // follows every swing without drifting.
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
      // Never pinch Sora standing in the doorway.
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

  // ---------------------------------------------------------------- pieces and bodies

  private detach(
    group: TransformNode,
    name: string,
    pivot?: Vector3,
    alone = false,
  ): TransformNode {
    group.computeWorldMatrix(true);
    const { min, max } = group.getHierarchyBoundingVectors(true);
    const node = new TransformNode(name, this.scene);
    node.position.copyFrom(pivot ?? Vector3.Center(min, max));
    node.rotationQuaternion = Quaternion.Identity();
    node.computeWorldMatrix(true);
    if (alone) group.setParent(node);
    else for (const child of [...group.getChildren()]) (child as TransformNode).setParent(node);
    return node;
  }

  private box(node: TransformNode): PhysicsShapeBox {
    const { min, max } = node.getHierarchyBoundingVectors(true);
    const size = max.subtract(min);
    size.x = Math.max(size.x, 0.006);
    size.y = Math.max(size.y, 0.006);
    size.z = Math.max(size.z, 0.006);
    return new PhysicsShapeBox(
      Vector3.Center(min, max).subtract(node.position),
      Quaternion.Identity(),
      size,
      this.scene,
    );
  }

  private dynamic(
    name: string,
    node: TransformNode,
    shape: PhysicsShape,
    mass: number,
    impact?: (at: Vector3, speed: number) => void,
  ): Piece {
    shape.material = shape.material ?? { friction: 0.6, restitution: 0.15 };
    const body = new PhysicsBody(node, PhysicsMotionType.DYNAMIC, false, this.scene);
    body.shape = shape;
    body.setMassProperties({ mass });
    const piece: Piece = { node, body, speed: 0, prev: 0, impact };
    if (impact) {
      body.setCollisionCallbackEnabled(true);
      body.getCollisionObservable().add((event) => {
        if (event.type !== PhysicsEventType.COLLISION_STARTED || !piece.impact) return;
        const speed = Math.max(piece.speed, piece.prev);
        if (speed < HEARD) return;
        const at = event.point?.clone() ?? node.getAbsolutePosition().clone();
        this.hits.push(() => this.strike(piece, at, speed));
      });
    }
    this.pieces.set(name, piece);
    return piece;
  }

  private strike(piece: Piece, at: Vector3, speed: number): void {
    const hit = piece.impact;
    piece.impact = undefined;
    hit?.(at, speed);
  }

  private dropBody(piece: Piece): void {
    piece.body?.shape?.dispose();
    piece.body?.dispose();
    piece.body = null;
  }

  private layStill(names: string[]): void {
    for (const name of names) {
      const piece = this.pieces.get(name);
      if (piece) this.dropBody(piece);
    }
    this.record(names);
  }

  private record(names: string[]): void {
    const flags = this.game.flags;
    const poses = decodePoses(flags.get(FALLEN_FLAG, ""));
    for (const name of names) {
      const node = this.pieces.get(name)?.node;
      if (!node || node.isDisposed()) continue;
      const q = node.rotationQuaternion ?? Quaternion.FromEulerVector(node.rotation);
      poses[name] = [node.position.x, node.position.y, node.position.z, q.x, q.y, q.z, q.w];
    }
    flags.set(FALLEN_FLAG, encodePoses(poses));
  }

  private pose(node: TransformNode, pose: number[]): void {
    node.position.set(pose[0], pose[1], pose[2]);
    node.rotationQuaternion = new Quaternion(pose[3], pose[4], pose[5], pose[6]);
  }

  private brokenGlass(name: string, count: number, at: Vector3, seed: number): Mesh[] {
    const rand = seededRandom(seed);
    const material = (this.glassMaterial ??= (() => {
      const m = new PBRMaterial("M_studio_broken_glass", this.scene);
      m.albedoColor = new Color3(0.86, 0.9, 0.9);
      m.alpha = 0.32;
      m.metallic = 0;
      m.roughness = 0.06;
      m.backFaceCulling = false;
      m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      return m;
    })());
    return Array.from({ length: count }, (_, k) => {
      const corners = 3 + (rand() < 0.4 ? 1 : 0);
      const size = 0.015 + rand() * 0.03;
      const angles = Array.from({ length: corners }, () => rand() * Math.PI * 2).sort(
        (a, b) => a - b,
      );
      const ring = angles.map((a) => [
        Math.cos(a) * size * (0.4 + rand() * 0.6),
        Math.sin(a) * size * (0.4 + rand() * 0.6),
      ]);
      const t = 0.0015;
      const positions: number[] = [];
      for (const y of [t / 2, -t / 2]) for (const [x, z] of ring) positions.push(x, y, z);
      const indices: number[] = [];
      for (let i = 1; i < corners - 1; i++)
        indices.push(0, i, i + 1, corners, corners + i + 1, corners + i);
      for (let i = 0; i < corners; i++) {
        const j = (i + 1) % corners;
        indices.push(i, corners + i, j, j, corners + i, corners + j);
      }
      const data = new VertexData();
      data.positions = positions;
      data.indices = indices;
      const normals: number[] = [];
      VertexData.ComputeNormals(positions, indices, normals);
      data.normals = normals;
      const mesh = new Mesh(`${name}_${k}`, this.scene);
      data.applyToMesh(mesh);
      mesh.material = material;
      mesh.isPickable = false;
      mesh.position.set(at.x + (rand() - 0.5) * 0.12, at.y, at.z + (rand() - 0.5) * 0.12);
      mesh.rotationQuaternion = Quaternion.Identity();
      return mesh;
    });
  }

  private named(prefix: string): string[] {
    return [...this.pieces.keys()].filter((name) => name.startsWith(`${prefix}_`));
  }

  private awayFromWall(node: TransformNode): Vector3 {
    const p = node.getAbsolutePosition();
    return new Vector3(p.x < -2.3 ? 1 : -1, 0, 0);
  }

  private makeGhostLights(): void {
    const key = (this.ghostKey = new SpotLight(
      "studio_ghost_key",
      Vector3.Zero(),
      Vector3.Down(),
      0.9,
      2,
      this.scene,
    ));
    key.diffuse = new Color3(0.72, 0.8, 1);
    key.specular = new Color3(0.6, 0.68, 0.85);
    key.range = 7;
    key.intensity = 0;
    key.includedOnlyMeshes = this.figure;
    const rim = (this.ghostRim = new PointLight("studio_ghost_rim", Vector3.Zero(), this.scene));
    rim.diffuse = new Color3(0.55, 0.62, 0.8);
    rim.range = 3.5;
    rim.intensity = 0;
    rim.includedOnlyMeshes = this.figure;
  }

  /** The storm's light on her from `from` (aimed at her chest), a rim from `behind`. */
  private lightGhost(from: Vector3, chest: Vector3, behind: Vector3): void {
    if (!this.ghostKey || !this.ghostRim) return;
    this.ghostKey.position.copyFrom(from);
    this.ghostKey.direction.copyFrom(chest.subtract(from).normalize());
    this.ghostRim.position.copyFrom(behind);
    this.ghostLit = true;
  }

  private unlightGhost(): void {
    this.ghostLit = false;
    if (this.ghostKey) this.ghostKey.intensity = 0;
    if (this.ghostRim) this.ghostRim.intensity = 0;
  }

  private setFigureLayer(mask: number): void {
    for (const mesh of this.figure) mesh.layerMask = mask;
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

  /** Plays one of a kind's recordings at `at` (never the same one twice running). */
  /**
   * The moment she is seen: a deep blow and the close shock on top of it. Sound only:
   * the view never moves by itself (a kick of the camera read as the game misbehaving).
   * `strength` 0–1.
   */
  private surprise(strength = 1): void {
    const eye = this.game.camera.globalPosition;
    this.play("sting", eye, strength);
    this.score().sting("shock", 0.8 * strength + 0.2);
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
