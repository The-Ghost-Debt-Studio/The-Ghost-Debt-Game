import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Game } from "@/core/Game";
import { loadArea, type Area } from "@/core/areaLoader";
import { applyStudioDetailPass } from "./StudioDetailPass";
import { refineStudioIncense } from "./StudioIncense";
import { replaceVintageOilLampsInContainer } from "../shared/KeroseneTableLamp";
import { meshesOf } from "@/systems/interaction/Interaction";
import type { BusName, SpatialOptions } from "@/audio/AudioSystem";
import { seededRandom } from "@/audio/synth";
import * as sounds from "../audio/prologueSounds";
import { DreadScore } from "@/audio/DreadScore";
import { PhoneBell } from "../audio/PhoneBell";
import { StudioRadio } from "../audio/StudioRadio";
import { STUDIO_RADIO, StudioRadioProp } from "./StudioRadioProp";
import { studioRoom } from "@/audio/sounds/dreadSounds";
import { newGameSave } from "@/systems/saves/SaveData";
import {
  INK_BLOT_ENTRY,
  KIT,
  LINES,
  STARTING_MATCHES,
  TIMING,
  studioSpeakerName,
  studioVoiceUrls,
  type StudioLine,
} from "../data/prologue";
import { loadStudioLightmap, StudioLights } from "./Studio";
import { Rain } from "@/render/weather/Rain";
import { InkMarks } from "./InkMarks";
import { language, t, type StringKey } from "@/data/strings";
import { Objectives, type Objective } from "@/ui/html/StoryUi";
import { StudioDetails } from "./StudioDetails";
import { CarvedWardrobe } from "../entities/CarvedWardrobe";
import { StudioScares } from "./StudioScares";
import { StudioQuests, type StudioQuestAction } from "./StudioQuests";
import { STUDIO_DOORS, studioSpaceAt, type StudioDoorId } from "../data/studioScares";
import { studioBetween, studioTargetAllowedFrom } from "../data/studioSight";
import { shufflePosters } from "./posterShuffle";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { SaveData } from "@/systems/saves/SaveData";
import { SavePoint } from "@/systems/saves/SavePoint";
import { warmSceneViews } from "@/render/warmSceneViews";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { EpisodeClockUi } from "../clock/EpisodeClock";
import {
  BEDROOM_WAKE_FEET,
  BEDROOM_WAKE_PITCH,
  BEDROOM_WAKE_YAW,
  STUDIO_DREAM_FLAG,
  shouldPlayOpeningDream,
} from "../data/studioDream";
import { StudioDreamOpening } from "./StudioDreamOpening";

const ILLUSTRATION = "interact_illustration";
const DRAWER = "interact_drawer";
const DOOR = "interact_door";
/** Sora's wardrobe in the bedroom: its floor centre, where the old box stood. */
const WARDROBE = "interact_wardrobe_sora";
const WARDROBE_AT = new Vector3(-0.315, 0, -11.445);
/** The stair gate swung wide open over the stairs on its east post hinges (rad, ~77°). */
export const GATE_OPEN = 1.35;

export interface StairGateHinge {
  pivot: TransformNode;
  /** Sign for `Quaternion.RotationAxis(Vector3.Up(), swingSign * angle)` so the latch swings north (-Z) over the stairs. */
  swingSign: 1 | -1;
}

/**
 * Wraps the studio's stair gate (`interact_door`) in a world-space hinge pivot at its
 * post-mounted hinge edge. The GLB's `interact_door` empty sits at the centre of the gate
 * leaf (for interaction aiming), so rotating it directly spins the gate from the middle;
 * parenting it under a hinge node at the east hinge pins makes it swing naturally into the
 * stairwell without clipping `stair_gate_post` or sweeping backward into the hall.
 */
export function attachStairGateHinge(scene: Scene, gate: TransformNode): StairGateHinge {
  gate.computeWorldMatrix(true);
  const visible = meshesOf(gate).filter(
    (m) => m.getTotalVertices() > 0 && m.name !== "studio_stair_gate_pickup",
  );
  const leafMin = new Vector3(Infinity, Infinity, Infinity);
  const leafMax = new Vector3(-Infinity, -Infinity, -Infinity);
  const pins: AbstractMesh[] = [];
  for (const mesh of visible) {
    mesh.computeWorldMatrix(true);
    const box = mesh.getBoundingInfo().boundingBox;
    if (/hinge_pin/i.test(mesh.name)) {
      pins.push(mesh);
      continue;
    }
    if (/hinge|latch/i.test(mesh.name)) continue;
    leafMin.minimizeInPlace(box.minimumWorld);
    leafMax.maximizeInPlace(box.maximumWorld);
  }
  const gatePos = gate.getAbsolutePosition().clone();
  const hasLeaf = Number.isFinite(leafMin.x);
  const leafCenterX = hasLeaf ? (leafMin.x + leafMax.x) / 2 : gatePos.x;

  let hingeX = hasLeaf ? leafMin.x : gatePos.x;
  if (pins.length > 0) {
    let sumX = 0;
    for (const pin of pins) sumX += pin.getBoundingInfo().boundingBox.centerWorld.x;
    hingeX = sumX / pins.length;
  }
  // Place the hinge Z near the stairwell (-Z) edge of the gate stile so swinging inward
  // over the stairs keeps the stile completely clear of `stair_gate_post`.
  const hingeZ = hasLeaf ? leafMin.z + 0.004 : gatePos.z;
  const hingeOnMinX = hingeX <= leafCenterX;
  const swingSign: 1 | -1 = hingeOnMinX ? 1 : -1;

  const pivot = new TransformNode(`${gate.name}_hinge`, scene);
  pivot.position.set(hingeX, gatePos.y, hingeZ);
  pivot.rotationQuaternion = Quaternion.Identity();
  pivot.computeWorldMatrix(true);
  // Preserve world pose and negative-scale sign inherited from glTF's `__root__`.
  gate.setParent(pivot, true);
  gate.computeWorldMatrix(true);
  return { pivot, swingSign };
}
const PHONE = "interact_telephone";
/** Sora switched the radio off herself. */
const RADIO_OFF = "ep1.studio.radioOff";
/** It has played again by itself. */
const RADIO_RETURNED = "ep1.studio.radioReturned";
const BATH_FAUCET = "interact_bath_faucet";
const DOOR_IDS = new Set<string>(Object.keys(STUDIO_DOORS));
const isStudioDoor = (id: string): id is StudioDoorId => DOOR_IDS.has(id);
/** Interactables that are items: what Sora gains by taking each one. */
const PICKUPS: Record<string, { item: string; count?: number }> = {
  interact_satchel: { item: "satchel" },
  interact_sketchbook: { item: "sketchbook" },
  interact_lamp: { item: "lamp" },
  matchbox: { item: "matches", count: STARTING_MATCHES },
  letters: { item: "letters" },
};
/** Items on the writing desk & inside its drawer: collected first before the phone rings. */
const DESK_PICKUPS = new Set(["interact_sketchbook", "matchbox", "letters"]);
const DESK_ITEMS = ["sketchbook", "matches", "letters"] as const;
const KIT_HINTS: Record<(typeof KIT)[number], StringKey> = {
  satchel: "hint.packSatchel",
  sketchbook: "hint.packSketchbook",
  matches: "hint.packMatches",
  lamp: "hint.packLamp",
};

/** The packing checklist: each kit item and where it is in the room. */
const KIT_PLACES: Record<(typeof KIT)[number], StringKey> = {
  satchel: "objective.satchel",
  sketchbook: "objective.sketchbook",
  matches: "objective.matches",
  lamp: "objective.lamp",
};

type SoundMaker = (sampleRate: number, rand: () => number) => Float32Array;

/**
 * Episode 1 prologue: Sora's studio in Phnom Penh, 8:00 PM, rain (Beat Sheet,
 * section 3.1, beats P01–P07). The beats run as one script; using things in
 * the room (drawer, kit, door) is answered as it happens.
 */
export class Prologue {
  area!: Area;
  lights!: StudioLights;
  private readonly rain: Rain[] = [];
  private ink!: InkMarks;
  private readonly waiting = new Map<string, () => void>();
  private readonly loops: StaticSound[] = [];
  private sfx = new Map<string, StaticSound>();
  private dialogueReady = Promise.resolve();
  /** The studio's sounds, built behind the loading screen (warmup) and joined at Enter. */
  private soundsReady: Promise<void> | null = null;
  private markEntered = () => {};
  /** Resolves when the player presses Enter: the rain and the room start only then. */
  private readonly entered = new Promise<void>((resolve) => (this.markEntered = resolve));
  private markDreamDone = () => {};
  /** Resolves once the opening dream has ended (or immediately if skipped). */
  private readonly dreamDone = new Promise<void>((resolve) => (this.markDreamDone = resolve));
  private openingDreamPending = false;
  private dream: StudioDreamOpening | null = null;
  private speaking: StaticSound | null = null;
  private speechDepth = 0;
  private phoneHorrorDuck = false;
  private readonly spokenOnce = new Set<string>();
  private score = new DreadScore(null);
  private drawerOpen = false;
  private ringing = false;
  private bell = new PhoneBell(null);
  private radio: StudioRadio | null = null;
  private radioProp: StudioRadioProp | null = null;
  private onCall = false;
  private room: StaticSound | null = null;
  private playTime = 0;
  /** The stair gate's swing (rad, 0 shut and latched). */
  private gateAngle = 0;
  private gateHinge: StairGateHinge | null = null;
  private wardrobe: CarvedWardrobe | null = null;
  private wasFlashing = false;
  private readonly thunderTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly shadowTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly taking = new Set<string>();
  private readonly objectives = new Objectives();
  private clock: EpisodeClockUi | null = null;
  details!: StudioDetails;
  scares!: StudioScares;
  /** The lamp's kerosene, the stair-gate key, and Yay Mey's letters. */
  quests!: StudioQuests;

  constructor(private readonly game: Game) {}

  /** Included in the development overlay when diagnosing browser input. */
  get debugStatus(): string {
    const missing = KIT.filter((item) => !this.game.inventory.has(item));
    return `phone ringing=${this.ringing} waiting=${this.waiting.has(PHONE)} answered=${this.game.flags.get("ep1.phone.answered", false)}\nkit missing: ${missing.join(", ") || "none"}\nspace=${this.game.audio?.currentSpace ?? "none"} bathFaucet=${this.scares?.faucetIsRunning ?? false} bathBulb=${this.lights?.bathBulb.intensity.toFixed(1) ?? "n/a"}`;
  }

  async load(): Promise<void> {
    const game = this.game;
    this.area = await loadArea(game.scene, "ep1", "ep1_area_studio", {
      beforeBatch: (container) => {
        applyStudioDetailPass(game.scene, container);
        refineStudioIncense(game.scene, container);
        replaceVintageOilLampsInContainer(game.scene, container, 8);
      },
      cellSize: 10,
      planar: true,
      keep: [
        "window_glass",
        "drawer_knob",
        "letters_string",
        "matchbox",
        /^letter_\d/,
        /^desk_lamp_/,
        /^window_glass/,
        // Lamp fixtures stay apart so their own lights can leave them out (Studio.ts).
        /^sconce_/,
        /^vintage_oil_lamp/,
        /^airwell_bulb/,
        /^back_room_pendant/,
        // The posters' slots keep their own UVs (posterShuffle.ts).
        /^poster90_[pl]_\d+$/,
        // Sora's diary is the save point: it stays itself to be picked and hinted.
        /^save_journal/,
        // What falls in the scares (StudioScares.ts).
        /^fall_/,
        // Dynamic haunt props & bathroom fixtures kept unmerged for runtime animation and lighting.
        /^haunt_/,
        /^bath_lamp_/,
        /^bath_mirror_glass$/,
        /^bath_win_louvre_/,
        // Keep the baked stairwell dead-end wall separate so StudioDetails can open the real downstairs view.
        "stair_well_wall_north",
        // Keep simple GLB studio & bathroom props unmerged so StudioKhmerProps can replace them
        // with detailed, branded 1990s–2000s Cambodian everyday objects at runtime.
        /^desk_(ink_bottle|brush_cup|dip_pen_|envelope_|ruler)/,
        /^paper_roll_\d+$/,
        /^ink_jar(_cap)?$/,
        /^water_jar_for_brushes/,
        "drafting_pencil",
        /^newspaper_\d+$/,
        /^tea_pot/,
        /^tea_cup_/,
        "mattress",
        "pillow",
        "krama_folded",
        // The plain box in the bedroom gives way to Sora's carved one (placeWardrobe).
        /^wardrobe_/,
        /^bath_(soap_dish|soap_bar|tumbler|toothbrush|amber_|green_|comb|razor|spare_soap|tin_powder|tp_roll|scrub_)/,
      ],
    });
    await this.placeWardrobe();
    this.details = new StudioDetails(game.scene, this.area);
    // Contact shadows and generous targets for what Sora takes (nothing is baked under them).
    this.details.groundPickups();
    shufflePosters(game.scene);
    this.radioProp = new StudioRadioProp(game.scene);
    this.radio = new StudioRadio(
      game.flags.get("ep1.phone.answered", false)
        ? "dead"
        : game.flags.get(RADIO_OFF, false)
          ? "off"
          : "on",
    );
    game.interaction.add(STUDIO_RADIO, this.radioProp.root, this.radioProp.dial);
    // The plaster cracks are decals 1.5 mm off the walls: drawn over them, never into them.
    for (const material of game.scene.materials)
      if (material instanceof PBRMaterial && material.name.startsWith("M_studio_cracks")) {
        material.zOffset = -2;
        material.disableDepthWrite = true;
        material.backFaceCulling = true;
      }
    // Every press of E counts here: with nothing quite under the eye, the nearest thing
    // within 14 degrees is taken — but never through the merged interior partition walls
    // (e.g. answering the hall telephone from the front studio's bookshelf side).
    game.interaction.pressAssistDegrees = 14;
    game.interaction.obstructed = (from, to) =>
      studioBetween(from, to, (doorId) => this.scares?.isDoorOpen?.(doorId) ?? false);
    game.interaction.allow = (id) => studioTargetAllowedFrom(id, game.camera.globalPosition);
    game.scene.onDisposeObservable.addOnce(() => {
      game.interaction.pressAssistDegrees = 0;
      game.interaction.obstructed = () => false;
      game.interaction.allow = () => true;
    });
    const lightmap = await loadStudioLightmap(game.scene, game.preset);
    this.lights = new StudioLights(game.scene, this.area, game.preset, lightmap);
    // The picture off the wall, the shadow in the lightning, the altar torn down.
    this.scares = new StudioScares(game, this.lights, () => this.score);
    await this.scares.load();
    this.quests = new StudioQuests(game, () => this.saveProgress());
    await this.quests.load();
    this.scares.onLampFlare = (scale) => this.quests.setLampFlare(scale);
    this.quests.onProgress = () => this.showObjectives();
    this.quests.onAction = (action) => {
      this.scares.onQuestAction(action);
      this.onQuestSpeech(action);
    };
    // Rain runs down the glass of both balcony doors.
    for (const glass of game.scene.meshes.filter((m) => /^window_glass/.test(m.name)))
      this.rain.push(new Rain(game.scene, glass));
    this.ink = new InkMarks(game.scene, this.mesh(ILLUSTRATION), game.hands);

    // The lantern has open space through its centre. Give the whole visible
    // silhouette a pickup target so aiming at that opening still takes it.
    const lamp = this.node("interact_lamp");
    if (lamp) {
      lamp.computeWorldMatrix(true);
      const { min, max } = lamp.getHierarchyBoundingVectors(true);
      const size = max.subtract(min);
      const pickup = CreateBox(
        "studio_lamp_pickup",
        {
          width: size.x,
          height: size.y,
          depth: size.z,
        },
        game.scene,
      );
      pickup.position.copyFrom(Vector3.Center(min, max));
      pickup.visibility = 0;
      pickup.setParent(lamp);
    }

    // The waist-high stair gate (0.92 m) sits below eye level: rig its east-post hinge pivot
    // before adding an invisible doorway-height pickup volume so aiming ahead focuses `interact_door`.
    const stairGate = this.node(DOOR);
    let stairGateVisible: AbstractMesh[] | undefined;
    if (stairGate) {
      this.gateHinge = attachStairGateHinge(game.scene, stairGate);
      const gatePickup = CreateBox(
        "studio_stair_gate_pickup",
        { width: 1.04, height: 1.85, depth: 0.28 },
        game.scene,
      );
      gatePickup.position.copyFrom(stairGate.getAbsolutePosition());
      gatePickup.position.y = 0.95;
      gatePickup.visibility = 0;
      gatePickup.setParent(stairGate);
    }

    // Collapse multi-part rigid studio props, doors & quest items into 1 draw call per material
    // (preserving pickable hardware, moving earpieces, contact shadows, and invisible pickup volumes).
    const mergedRigid = this.mergeStudioRigidProps();
    if (mergedRigid.length) {
      this.lights.refreshMeshLists(mergedRigid);
      this.scares.refreshMirrorRenderList();
    }
    this.quests.refreshInteractions();
    this.freezeStaticStudioDecor();
    if (stairGate) {
      stairGateVisible = meshesOf(stairGate).filter(
        (m) => m.visibility > 0 && m.name !== "studio_stair_gate_pickup",
      );
    }

    // P01: fade in at the drafting table, looking down at the illustration.
    const devSpots: Record<string, { pos: [number, number, number]; yaw: number; pitch: number }> =
      {
        books: { pos: [-1.45, 0, -4.35], yaw: Math.PI / 2, pitch: 0.08 },
        bath: { pos: [-1.72, 0, -14.7], yaw: Math.PI, pitch: 0.08 },
        toilet: { pos: [-1.25, 0, -15.35], yaw: -1.92, pitch: 0.14 },
        tea: { pos: [-3.05, 0, -2.25], yaw: -2.12, pitch: 0.72 },
        sink: { pos: [-1.72, 0, -15.85], yaw: Math.PI, pitch: 0.72 },
        switch: { pos: [-1.36, 0, -5.15], yaw: Math.PI + 0.16, pitch: 0.22 },
        wire: { pos: [-1.35, 0, -2.15], yaw: Math.PI / 2, pitch: -0.18 },
        altar: { pos: [-1.25, 0, -12.75], yaw: Math.PI + 0.1, pitch: -0.24 },
        shelf: { pos: [-3.28, 0, -4.95], yaw: Math.PI, pitch: 0.06 },
        balcony: { pos: [-1.45, 0, -1.35], yaw: 0.08, pitch: 0.18 },
        stairs: { pos: [-3.85, 0, -6.48], yaw: Math.PI, pitch: 0.34 },
      };
    const devSpot =
      import.meta.env.DEV && typeof location !== "undefined"
        ? devSpots[new URLSearchParams(location.search).get("at") ?? ""]
        : undefined;
    const spawn = this.area.level.spawns.get("player");
    this.openingDreamPending = shouldPlayOpeningDream({
      resumedSave: Boolean(game.resumedSave),
      dreamSeen: game.flags.get(STUDIO_DREAM_FLAG, false),
      phoneAnswered: game.flags.get("ep1.phone.answered", false),
      hasDevSpot: Boolean(devSpot),
    });
    game.spawnPlayer(
      devSpot
        ? new Vector3(...devSpot.pos)
        : this.openingDreamPending
          ? BEDROOM_WAKE_FEET.clone()
          : spawn?.position,
      devSpot ? devSpot.yaw : this.openingDreamPending ? BEDROOM_WAKE_YAW : (spawn?.yaw ?? Math.PI),
    );
    for (const ladder of this.area.level.ladders) game.player.addLadder(ladder);
    game.player.pitch = devSpot
      ? devSpot.pitch
      : this.openingDreamPending
        ? BEDROOM_WAKE_PITCH
        : 0.6;
    if (this.openingDreamPending) {
      this.dream = new StudioDreamOpening({
        game,
        lights: this.lights,
        scares: this.scares,
        score: () => this.score,
        say: (line, interrupt) => this.say(line, interrupt),
        waitForDialogueReady: () => this.dialogueReady,
        playBreath: () => this.play("breath", game.camera.globalPosition),
        lines: {
          dream1: LINES.dream1,
          dream2: LINES.dream2,
          dream3: LINES.dream3,
        },
      });
      await this.dream.load();
      this.dream.prepareSleepingPose();
    }

    // Studio checkpoints restore the collected props and drawer, not just inventory.
    for (const [id, pickup] of Object.entries(PICKUPS)) {
      if (!game.inventory.has(pickup.item)) continue;
      const names =
        id === "letters" ? ["letters_string", ...[0, 1, 2, 3, 4].map((i) => `letter_${i}`)] : [id];
      for (const name of names) this.node(name)?.setEnabled(false);
    }
    if (game.flags.get("ep1.studio.drawerOpen", false)) this.openDrawer(true);

    // The illustration is no longer something to use (the opening drawing beat was
    // cut in November 2026): it is simply there, half inked, until the ink spills.
    for (const { name, node } of this.area.level.interactables)
      if (node.isEnabled() && name !== ILLUSTRATION && !(name === DRAWER && this.drawerOpen))
        game.interaction.add(name, node, name === DOOR ? stairGateVisible : undefined);
    // Every hinged room door (studio partition, bedroom, bathroom, west balcony casement)
    // is openable and closable with E; highlight only its brass hardware so the whole leaf stays natural.
    for (const doorId of Object.keys(STUDIO_DOORS) as StudioDoorId[]) {
      const doorNode = this.node(doorId);
      if (!doorNode || !doorNode.isEnabled()) continue;
      const doorMeshes = meshesOf(doorNode);
      const handleMeshes = doorMeshes.filter((m) =>
        /(knob|handle|lockplate|lockcase|_plate_)/i.test(m.name),
      );
      game.interaction.add(doorId, doorMeshes, handleMeshes.length ? handleMeshes : undefined);
    }
    game.bus.on("interact:use", ({ id }) => this.onUse(id));
    const savePoint =
      this.area.level.markers.get("save_studio")?.position.clone() ??
      new Vector3(-0.18, 0.8, -3.12);
    // Sora's diary open on the writing desk is the safe place (tools/areas/ep1_area_studio.py,
    // open_journal); the stock folio and votive stand in if it is missing.
    const journal = game.scene.getTransformNodeByName("save_journal");
    new SavePoint(
      game,
      "interact_save_studio",
      savePoint,
      "STUDIO",
      () => game.checkpoints.mark(this.captureProgress(), "Studio · Writing desk"),
      undefined,
      journal
        ? {
            root: journal,
            hint: "hint.savePoint",
            saving: () => undefined,
            settled: () => undefined,
          }
        : undefined,
    );
    game.bus.on("interact:focus", ({ id }) => {
      this.quests?.onFocus(id);
      if (id === DRAWER && !this.drawerOpen) game.hints.show("hint.drawer", 8);
      if (id === "matchbox") game.hints.show("hint.takeMatches", 8);
      if (id === "interact_sketchbook") game.hints.show("hint.takeSketchbook", 6);
      if (id === "interact_satchel") {
        const locked = this.preCallBlockHint();
        game.hints.show(locked ?? "hint.takeSatchel", 6);
      }
      if (id === "interact_lamp") {
        const locked = this.preCallBlockHint();
        game.hints.show(locked ?? "hint.takeLamp", 6);
      }
      if (id === "letters") game.hints.show("hint.takeLetters", 6);
      if (id === PHONE) {
        game.hints.hide();
        if (this.ringing) game.hints.show("hint.phone", 8);
      }
      if (id === BATH_FAUCET) {
        game.hints.show(
          this.scares.faucetIsRunning ? "hint.bathFaucetTurnOff" : "hint.bathFaucetTurnOn",
          6,
        );
      }
      if (id === DOOR) {
        game.hints.show(this.stairGateHint(), 6);
      }
      if (id === WARDROBE) game.hints.show(this.wardrobeHint(), 5);
      if (id === STUDIO_RADIO) game.hints.show(this.radioHint(), 5);
      if (isStudioDoor(id)) {
        if (this.scares?.isDoorLocked?.(id)) {
          game.hints.show("hint.doorStuck", 3);
        } else {
          const open = this.scares?.isDoorOpen?.(id) ?? false;
          const key: StringKey =
            id === "haunt_balcony_door"
              ? open
                ? "hint.balconyDoorClose"
                : "hint.balconyDoorOpen"
              : open
                ? "hint.doorClose"
                : "hint.doorOpen";
          game.hints.show(key, 5);
        }
      }
    });
  }

  /**
   * Draws every room of the floor once behind the black opening screen, with what the
   * scares will show for the first time (the vase's shards, broken glass, the figure in
   * the lightning's shadows): built the first time they came into view, the airwell's
   * and the back room's shaders and pipelines stalled the frame for most of a second
   * (November 2026). Runtime coordinates (x = -Blender x, z = -Blender y).
   */
  async warmup(): Promise<void> {
    const game = this.game;
    const view = (eye: [number, number], target: [number, number, number]) => ({
      eye: new Vector3(eye[0], 1.58, eye[1]),
      target: new Vector3(...target),
    });
    // TAA off before the rooms are drawn, not after (begin): switching it off changes every
    // material's shaders, so views warmed with it on were built again the first time Sora
    // looked at them: a second's stall turning to the airwell's doorway (November 24, 2026).
    if (game.pipeline.taa) game.pipeline.taa.isEnabled = false;
    const hide = this.scares.prepareWarm();
    const hideQuests = this.quests.prepareWarm();
    const hideDream = this.dream?.prepareWarm();
    const warmedInk: AbstractMesh[] = [];
    for (const mesh of this.ink.warmupMeshes()) {
      if (!mesh.isVisible) {
        mesh.isVisible = true;
        warmedInk.push(mesh);
      }
    }
    try {
      const dreamWarm = this.dream?.warmupView();
      await Promise.all([
        warmSceneViews(game.scene, game.camera, [
          view([-2.3, -0.6], [-2.3, 1.3, -5.5]),
          view([-2.5, -3.0], [-0.3, 1.0, -2.7]),
          view([-1.2, -6.5], [-3.2, 1.0, -8.5]),
          view([-0.9, -10.3], [-1.9, 1.0, -13.5]),
          view([-2.5, -11.5], [-1.2, 1.4, -13.8]),
          view([-3.0, -11.5], [-3.8, 0.7, -12.32]),
          // Bedroom wake-up sightlines (pillow & bedside -> slatted bedroom door, wardrobe, screen)
          // so waking up from the opening dream compiles zero new WebGPU pipelines.
          { eye: new Vector3(-3.85, 0.92, -13.48), target: new Vector3(-1.32, 1.15, -10.12) },
          view([-2.85, -12.65], [-0.6, 1.25, -9.27]),
          // Rear 1932 tiled bathroom annex (mirror, cistern, toilet, towels & dynamic haunt decals).
          view([-1.7, -14.7], [-1.7, 1.4, -16.6]),
          // Downstairs 1932 Phnom Penh shophouse foyer & stairwell descent.
          view([-3.85, -6.48], [-3.95, -1.6, -11.5]),
          ...(dreamWarm ? [dreamWarm] : []),
        ]),
        game.audio?.prewarmSpaces(["studio", "studioBack", "bathroom"]) ?? Promise.resolve(),
        // Synthesising the stand-ins and the dread score on the main thread froze the first
        // second after Enter (frames of 250-530 ms, December 2026): build them here instead.
        (this.soundsReady ??= this.makeSounds()).catch(() => undefined),
      ]);
    } finally {
      for (const mesh of warmedInk) mesh.isVisible = false;
      hideDream?.();
      hideQuests();
      hide();
      if (this.openingDreamPending) this.dream?.prepareSleepingPose();
    }
  }

  /** Starts the prologue once the game's post-processing exists. */
  async begin(): Promise<void> {
    const game = this.game;
    // No TAA in the studio: standing still, its jitter never settled in this dark,
    // flickering room, and the whole picture crawled and shook (November 2026). FXAA
    // smooths the edges on its own and the image holds still.
    if (game.pipeline.taa) game.pipeline.taa.isEnabled = false;
    game.atmosphere.baseExposure = 1.25;
    game.atmosphere.maxExposure = 3.1;
    game.atmosphere.nightSightIntensity = 1.8;
    game.addFlameLights(this.lights.deskLamp, this.lights.candle);
    if (!game.flags.has("ep1.clock")) game.flags.set("ep1.clock", "20:00");
    this.clock = new EpisodeClockUi(
      game.flags,
      () => !game.paused && !game.cutscene && !game.satchel.isOpen && !game.sketchbook?.isOpen,
    );
    game.scene.onDisposeObservable.addOnce(() => {
      for (const id of this.thunderTimers) clearTimeout(id);
      this.thunderTimers.clear();
      for (const id of this.shadowTimers) clearTimeout(id);
      this.shadowTimers.clear();
      for (const rain of this.rain) rain.dispose();
      this.quests?.dispose();
      this.clock?.dispose();
      this.objectives.dispose();
    });
    game.scene.onBeforeRenderObservable.add(() => this.update(game.deltaSeconds));
    if (import.meta.env.DEV) (window as unknown as { prologue: Prologue }).prologue = this;
    await this.run();
  }

  private update(dt: number): void {
    const game = this.game;
    this.playTime += dt;
    this.lights.update(dt);
    this.details.updateTelephoneCord(game.hands.phoneCordPoint);
    this.details.updateAtmosphere(dt, this.lights.power * (0.35 + 0.65 * this.lights.mains));
    const frontRainVisible = game.camera.globalPosition.z > -7.5;
    for (const rain of this.rain)
      rain.update(dt, this.lights.lightning.intensity / 60, frontRainVisible);
    this.ink.update(dt);
    this.score.update(dt);
    this.bell.update(dt);
    this.updateRadio(dt);
    this.scares.update(dt, this.ringing);
    this.quests.update(dt);
    if (this.wardrobe) {
      this.wardrobe.update(dt);
      const clear = this.wardrobe.pushBack(game.player.feet, dt);
      if (clear && !game.cutscene) game.player.teleport(clear);
    }
    this.clock?.update(dt);
    // Smoothly shift room reverb & street-rain occlusion between front studio, back room & tiled bathroom.
    game.audio?.setSpace(studioSpaceAt(game.camera.globalPosition), 1.6);
    // Hold exposure & disable night-sight inside the dark hidden shrine dream so the nocturnal
    // forest backdrop stays deeply shadowed while candlelight glows warmly without washing out.
    if (this.dream?.isInShrineDream) {
      game.atmosphere.baseExposure = 1.12;
      game.atmosphere.nightSightIntensity = 0;
      game.atmosphere.update(dt, 0.62);
    } else {
      // In the power cut the dark is total: no eyes adjusting, no night sight.
      const eyes = this.lights.power;
      game.atmosphere.baseExposure = 1.25 * (0.3 + 0.7 * eyes);
      game.atmosphere.nightSightIntensity = 1.8 * eyes;
      game.atmosphere.update(dt, this.lights.lightAtEye(game.camera.globalPosition));
    }
    // Thunder follows each flash after a few seconds (sound travels about 1 km in 3 s).
    // During the opening dream, `StudioDreamOpening` fires its own synced wake-up thunderclap.
    const flashing = this.lights.flashing;
    if (flashing && !this.wasFlashing && !this.openingDreamPending) {
      const stormAt =
        this.area.level.markers.get("lightning")?.position ?? new Vector3(-2.6, 3.8, 4.0);
      const timer = setTimeout(
        () => {
          this.thunderTimers.delete(timer);
          this.scares.playStormThunder(stormAt);
        },
        1500 + Math.random() * 2500,
      );
      this.thunderTimers.add(timer);
    }
    this.wasFlashing = flashing;
  }

  // ------------------------------------------------------------------ beats

  private async run(): Promise<void> {
    const game = this.game;
    game.cutscene = true;
    await game.fade.to(1, 0);
    await game.fade.waitForEnter(
      () => {
        void game.input.lockPointer();
        void game.audio?.unlock();
      },
      { scene: "studio" },
    );
    // The sounds were built behind the loading screen (warmup); the loops start now.
    this.markEntered();
    this.soundsReady ??= this.makeSounds();

    // P00 (fresh game): Sora dreams in the back bedroom of her mother warning her not to go
    // anywhere tonight, jolts awake on a thunderclap, and gets up to check her writing desk.
    if (this.openingDreamPending && this.dream) {
      await this.dream.play();
      this.openingDreamPending = false;
      this.markDreamDone?.();
      this.clock?.announce("20:00", undefined, false);
      game.interaction.allow = (id) => studioTargetAllowedFrom(id, game.camera.globalPosition);
      void this.idleHints();
      void this.ink.inkLine(0.01);
      game.flags.set("ep1.opening.version", 2);
      if (!game.flags.has("game.run")) game.flags.set("game.run", crypto.randomUUID());
      if (!game.resumedSave) await this.saveProgress("Studio · Bedroom");
    } else {
      this.markDreamDone?.();
      // P01: rain, the storm and the desk lamp; Sora at her drafting table, the Wat
      // Phnom illustration inked to the middle. Look and move hints if she sits still.
      void game.fade.to(0, 1.25);
      this.clock?.announce(
        game.flags.has("ep1.clock.stopped") ? "20:12" : "20:00",
        undefined,
        false,
      );
      game.cutscene = false;
      game.interaction.allow = (id) => studioTargetAllowedFrom(id, game.camera.globalPosition);
      void this.idleHints();
      void this.ink.inkLine(0.01);

      game.flags.set("ep1.opening.version", 2);
      if (!game.flags.has("game.run")) game.flags.set("game.run", crypto.randomUUID());
      if (!game.resumedSave) await this.saveProgress("Studio · Drafting table");
    }

    // P02–P06: first collect the writing desk & drawer items (sketchbook, matches, letter bundle).
    // The instant all three are taken, the telephone rings immediately; no other items in the
    // studio can be collected until Sora answers the call and learns she must rush home.
    this.showObjectives();
    if (!game.flags.get("ep1.phone.answered", false)) {
      await this.until(() => DESK_ITEMS.every((item) => game.inventory.has(item)));
      game.satchel.close();
      if (!game.flags.has("ep1.clock.stopped")) {
        game.flags.set("ep1.clock.stopped", "20:12");
        const book = game.sketchbook;
        if (book && !book.written.has(INK_BLOT_ENTRY))
          book.restore([...book.written, INK_BLOT_ENTRY]);
        void this.saveProgress("Studio · The telephone call");
      }
      game.sketchbook?.close();
      this.ringing = true;
      this.room?.play();
      this.score.pressure(0.24);
      this.bell.start();
      this.showObjectives();
      game.hints.show("hint.phone", 12);
      await this.used(PHONE);
      await this.phoneCall();
      await this.saveProgress("Studio · After the phone call");
    }
    this.showObjectives();
    await this.until(() => KIT.every((item) => game.inventory.has(item)) && this.quests.complete());
    game.flags.set("ep1.kit.collected", true);
    game.satchel.close();

    // P07: out of the door, into the night.
    this.showObjectives();
    await this.used(DOOR);
    this.objectives.hide();
    await this.leave();
  }

  private async phoneCall(): Promise<void> {
    const game = this.game;
    this.ringing = false;
    this.onCall = true;
    game.hints.performed("hint.phone");
    this.bell.stop();
    game.cutscene = true;
    game.gated.holdStill = true;
    this.node("telephone_earpiece")?.setEnabled(false);
    game.hands.holdPhone(true);
    this.play("pickup");
    // Let Sora lift the handset to her ear (0.65 s) and hear the rainy line connect before Vuthy speaks.
    await this.wait(0.38);
    this.play("static");
    await this.wait(0.82);
    // Tight movie pacing: advance each turn right after its audio clip ends (no awkward dead air).
    const sayPhoneTurn = async (line: StudioLine, tailGap: number): Promise<void> => {
      const done = this.say(line, true);
      await this.dialogueReady;
      await Promise.race([done, this.wait(line.clip + tailGap)]);
    };
    await sayPhoneTurn(LINES.call1, 0.16);
    await sayPhoneTurn(LINES.call2, 0.16);
    await sayPhoneTurn(LINES.call3, 0.18);
    await sayPhoneTurn(LINES.call4, 0.16);
    const cutOff = this.say(LINES.call5, true);
    await this.dialogueReady;
    await this.wait(Math.max(0.2, LINES.call5.clip - 0.06));
    // Cut Vuthy's voice and subtitle cleanly the instant the smash/scream hits so there's zero overlap or dead air.
    this.speaking?.stop();
    this.speaking = null;
    this.cancelSpeech?.();
    this.cancelSpeech = null;
    game.subtitles.hide();
    await cutOff;
    this.phoneHorrorDuck = true;
    game.audio?.duckAmbience(0.24, 0.25);
    this.play("scream");
    await this.wait(2.85);
    // The line dies; the rain comes back into the sudden silence.
    this.sfx.get("static")?.stop();
    this.score.pressure(0);
    this.phoneHorrorDuck = false;
    game.audio?.duckAmbience(1, 2.0);
    this.onCall = false;
    // In the silence the song from the front room runs down after the line, and stops.
    await this.wait(Math.max(0.45, this.radio?.die() ?? 0));
    await sayPhoneTurn(LINES.call6, 0.35);
    this.node("telephone_earpiece")?.setEnabled(true);
    game.hands.holdPhone(false);
    game.gated.holdStill = false;
    game.cutscene = false;
    game.flags.set("ep1.phone.answered", true);
    this.scares?.onPhoneAnswered?.();
    // Non-blocking resolve line right as Sora gets control back.
    void this.wait(0.45).then(() => {
      if (!game.cutscene && !this.spokenOnce.has(LINES.afterCall.id)) {
        this.spokenOnce.add(LINES.afterCall.id);
        void this.say(LINES.afterCall);
      }
    });
  }

  /** The stair gate turns on its east post hinges to `angle` rad (0 shut) over `seconds`. */
  private swingGate(angle: number, seconds: number, ease: "out" | "in" | "even"): Promise<void> {
    const hinge = this.gateHinge;
    const gate = this.node?.(DOOR);
    const target = hinge?.pivot ?? gate;
    if (!target) return Promise.resolve();
    const sign = hinge?.swingSign ?? 1;
    const from = this.gateAngle;
    let t = 0;
    return new Promise((done) => {
      const obs = this.game.scene.onBeforeRenderObservable.add(() => {
        t = Math.min(1, t + this.game.deltaSeconds / seconds);
        const k =
          ease === "out" ? 1 - (1 - t) ** 3 : ease === "in" ? t * t * t : t * t * (3 - 2 * t);
        this.gateAngle = from + (angle - from) * k;
        target.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), sign * this.gateAngle);
        if (t < 1) return;
        obs.remove();
        done();
      });
    });
  }

  private async leave(): Promise<void> {
    const game = this.game;
    game.cutscene = true;
    game.gated.holdStill = true;
    game.gated.holdLook = true;
    const gate = this.node?.(DOOR);
    const gatePos = gate?.getAbsolutePosition();
    if (gatePos && this.scares?.playDoorOpen) this.scares.playDoorOpen(gatePos);
    else this.play("drawer");
    // Disable the gate's static doorway collider and swing it cleanly open on its east hinge
    // so the player sees the stairwell open up before fading out into the night drive.
    const doorCol = game.scene?.getTransformNodeByName?.("col_door_body");
    doorCol?.physicsBody?.shape?.dispose();
    doorCol?.physicsBody?.dispose();
    doorCol?.dispose();
    await this.swingGate(GATE_OPEN, 0.72, "out");
    this.score.pressure(0);
    this.speaking?.stop();
    await game.fade.to(1, 1.25);
    for (const sound of this.loops) sound.stop();
    this.radio?.stop();
    this.scares?.stopLoops?.();
    this.score.stop();
    game.flags.set("ep1.travel.pending", true);
    game.flags.set("ep1.opening.version", 2);
    game.flags.set("ep1.checkpoint", "CP0");
    game.flags.set("ep1.clock", "20:12");
    game.flags.set("sketchbook.written", [...(game.sketchbook?.written ?? [])].join(","));
    const checkpoint = {
      ...newGameSave(),
      checkpoint: "CP0",
      clock: "20:12",
      flags: game.flags.toJSON(),
      inventory: game.inventory.toJSON(),
      lamp: { oil: 1, state: "out" as const },
      playTimeSec: (game.resumedSave?.playTimeSec ?? 0) + Math.round(this.playTime),
    };
    while (true) {
      try {
        await game.checkpoints.mark(checkpoint, "Taxi · Leaving Phnom Penh");
        game.bus.emit("checkpoint:reached", { id: "CP0" });
        break;
      } catch {
        await game.fade.show({
          title: t("save.journeyFailed"),
          body: t("ui.storageFull"),
          button: t("ui.retrySave"),
        });
      }
    }
    // The saved section selects the taxi; the village is saved after arrival.
    location.replace(`${location.pathname}?continue`);
  }

  // ------------------------------------------------------- using the room

  private onUse(id: string): void {
    const game = this.game;
    this.waiting.get(id)?.();
    this.waiting.delete(id);
    if (this.quests?.onUse(id)) return;

    const pickup = PICKUPS[id];
    if (pickup) {
      if (!DESK_PICKUPS.has(id)) {
        const blocked = this.preCallBlockHint();
        if (blocked) {
          game.hints.show(blocked, 6);
          return;
        }
      }
      const pos = this.node(id)?.getAbsolutePosition().clone();
      void this.take(id, pickup.item, pickup.count);
      if (pos) this.scheduleShadowRefresh(pos);
      return;
    }
    if (id === DRAWER && !this.drawerOpen) {
      const pos = this.node(id)?.getAbsolutePosition().clone();
      if (pos) this.scheduleShadowRefresh(pos);
      return this.openDrawer();
    }
    if (id === BATH_FAUCET) {
      this.scares?.toggleFaucet?.();
      game.hints.show(
        this.scares?.faucetIsRunning ? "hint.bathFaucetTurnOff" : "hint.bathFaucetTurnOn",
        4,
      );
      return;
    }
    if (id === WARDROBE && this.wardrobe) {
      const opening = !this.wardrobe.isOpen;
      this.wardrobe.target = opening ? 1 : 0;
      this.scares?.playCupboard(this.wardrobe.root.position, opening);
      game.hints.show(this.wardrobeHint(), 4);
      return;
    }
    if (id === STUDIO_RADIO && this.radio) {
      if (this.radio.toggle()) game.flags.set(RADIO_OFF, this.radio.state === "off");
      game.hints.show(this.radioHint(), 4);
      return;
    }
    if (isStudioDoor(id)) {
      const result = this.scares?.toggleDoor?.(id) ?? "closed";
      if (result === "locked") {
        game.hints.show("hint.doorStuck", 3);
      } else {
        const opened = result === "opened";
        const key: StringKey =
          id === "haunt_balcony_door"
            ? opened
              ? "hint.balconyDoorClose"
              : "hint.balconyDoorOpen"
            : opened
              ? "hint.doorClose"
              : "hint.doorOpen";
        game.hints.show(key, 4);
      }
      return;
    }
    if (id === DOOR) {
      const gatePos = this.node?.(DOOR)?.getAbsolutePosition();
      const ready =
        game.flags.get("ep1.phone.answered", false) &&
        KIT.every((item) => game.inventory.has(item)) &&
        this.quests.complete();
      if (!ready) {
        if (gatePos) this.scares?.playDoorLatch?.(gatePos);
        game.hints.show(this.stairGateHint(), 8);
      }
      return;
    }
    if (id === PHONE && !this.ringing) {
      if (!game.flags.get("ep1.phone.answered", false)) {
        game.hints.show(this.deskDone() ? "hint.phoneQuiet" : "hint.finishDeskFirst", 8);
      }
    }
  }

  private scheduleShadowRefresh(pos: Vector3): void {
    const timer = setTimeout(() => {
      this.shadowTimers.delete(timer);
      if (!this.game.scene.isDisposed) this.lights.refreshShadows(pos);
    }, 600);
    this.shadowTimers.add(timer);
  }

  private deskDone(): boolean {
    return DESK_ITEMS.every((item) => this.game.inventory.has(item));
  }

  /** Returns the lock hint when post-call items are still gated before the phone call, else null. */
  private preCallBlockHint(): StringKey | null {
    if (this.game.flags.get("ep1.phone.answered", false)) return null;
    return this.ringing || this.deskDone() ? "hint.answerPhoneFirst" : "hint.finishDeskFirst";
  }

  /** Context-aware prompt for the stair gate so going downstairs is always clear. */
  private stairGateHint(): StringKey {
    const preCall = this.preCallBlockHint();
    if (preCall) return preCall;
    if (!this.quests.hasGateKey()) return "hint.needGateKey";
    const missing = KIT.find((item) => !this.game.inventory.has(item));
    if (missing) return KIT_HINTS[missing];
    if (!this.quests.complete()) return "hint.notReadyToLeave";
    return "hint.leaveDownstairs";
  }

  /** P03: the drawer slides out: Yay Mey's letters, tied with red string, and the matchbox. */
  private openDrawer(restoring = false): void {
    this.drawerOpen = true;
    this.game.flags.set("ep1.studio.drawerOpen", true);
    // Open, it is nothing to use: it must not take E from the matches and letters in it.
    this.game.interaction.remove(DRAWER);
    this.play("drawer");
    const parts = [DRAWER, "drawer_knob", "letters_string", "matchbox"].map((n) => this.node(n));
    for (let i = 0; i < 5; i++) parts.push(this.node(`letter_${i}`));
    const start = parts.map((n) => n?.getAbsolutePosition().clone());
    let t = 0;
    const move = (ease: number) =>
      parts.forEach((n, i) => {
        const from = start[i];
        if (n && from)
          n.setAbsolutePosition(from.add(new Vector3(-this.details.drawerTravel * ease, 0, 0)));
      });
    if (restoring) move(1);
    else {
      const slide = this.game.scene.onBeforeRenderObservable.add(() => {
        t = Math.min(1, t + this.game.deltaSeconds / 0.45);
        const ease = 1 - (1 - t) ** 3;
        move(ease);
        if (t >= 1) {
          slide.remove();
          if (!this.game.inventory.has("matches")) this.game.hints.show("hint.takeMatches", 10);
          void this.saveProgress();
        }
      });
    }
    const letters = [
      this.node("letters_string"),
      ...[0, 1, 2, 3, 4].map((i) => this.node(`letter_${i}`)),
    ];
    if (!this.game.inventory.has("letters"))
      this.game.interaction.add(
        "letters",
        letters.flatMap((n) => (n ? meshesOf(n) : [])),
      );
    const matchbox = this.node("matchbox");
    if (matchbox && !this.game.inventory.has("matches"))
      this.game.interaction.add("matchbox", matchbox);
  }

  private async take(id: string, item: string, count = 1): Promise<void> {
    const game = this.game;
    if (this.taking.has(id) || game.inventory.has(item)) return;
    this.taking.add(id);
    if (id === "letters") {
      // P03: she hesitates, then takes them anyway.
      game.cutscene = true;
      game.gated.holdStill = true;
      try {
        await this.say(LINES.letters);
      } finally {
        game.gated.holdStill = false;
        game.cutscene = false;
      }
      game.flags.set("ep1.letters.taken", true);
      game.flags.increment("ep1.lore");
    }
    game.interaction.remove(id);
    const nodes =
      id === "letters" ? ["letters_string", ...[0, 1, 2, 3, 4].map((i) => `letter_${i}`)] : [id];
    if (item === "satchel") game.hints.performed("hint.takeSatchel");
    for (const name of nodes) this.node(name)?.setEnabled(false);
    this.play("pickup");
    game.inventory.add(item, count);
    this.scares?.onItemTaken?.(item);
    if (item === "matches") game.hints.performed("hint.takeMatches");
    if (item === "letters") this.quests.readIfAll();
    if (item === "satchel") game.hints.show("hint.satchel", 6);
    if (!game.flags.get("ep1.kit.collected", false)) this.showObjectives();
    const answered = game.flags.get("ep1.phone.answered", false);
    if (!this.ringing && !answered)
      this.score.pressure(0.04 + 0.03 * KIT.filter((k) => game.inventory.has(k)).length);
    // When taking the 3rd desk item, `run()` immediately records `ep1.clock.stopped` and saves
    // "Studio · The telephone call"; avoid racing it with a stale "Packing for home" write.
    if (answered || !this.deskDone()) await this.saveProgress();
  }

  /** The checklist: desk & drawer first -> phone call -> "Pack for home" (including stair-gate key). */
  private showObjectives(): void {
    const game = this.game;
    const called = game.flags.get("ep1.phone.answered", false);
    if (!called) {
      if (this.ringing) {
        this.objectives.show([
          { text: t("objective.phoneTitle") },
          { text: t("objective.phone"), done: false, sub: true },
        ]);
      } else {
        const inv = game.inventory;
        this.objectives.show([
          { text: t("objective.deskTitle") },
          { text: t("objective.sketchbook"), done: inv.has("sketchbook"), sub: true },
          { text: t("objective.matches"), done: inv.has("matches"), sub: true },
          { text: t("objective.deskLetters"), done: inv.has("letters"), sub: true },
        ]);
      }
      return;
    }
    const allKit = KIT.every((item) => game.inventory.has(item));
    const questsDone = this.quests?.complete() ?? true;
    const tasks: Objective[] = [];
    if (!allKit || !questsDone) {
      tasks.push(...this.packingList());
      tasks.push(...(this.quests?.objectives() ?? []));
    }
    if (!tasks.length) tasks.push({ text: t("objective.leave"), done: false, sub: true });
    this.objectives.show([{ text: t("objective.pack") }, ...tasks]);
  }

  /** P04: what Sora still has to pack, and where each thing is, ticked off as she takes it. */
  private packingList(): Objective[] {
    const inventory = this.game.inventory;
    return KIT.map((item) => ({
      text: t(KIT_PLACES[item]),
      done: inventory.has(item),
      sub: true,
    }));
  }

  captureProgress(): SaveData {
    const g = this.game;
    g.flags.set("sketchbook.written", [...(g.sketchbook?.written ?? [])].join(","));
    g.flags.set("ep1.checkpoint", "CP0");
    const clock = g.flags.has("ep1.clock.stopped") ? "20:12" : "20:00";
    g.flags.set("ep1.clock", clock);
    return {
      ...newGameSave(),
      checkpoint: "CP0",
      clock,
      flags: g.flags.toJSON(),
      inventory: g.inventory.toJSON(),
      lamp: { oil: 1, state: "out" },
      playTimeSec: (g.resumedSave?.playTimeSec ?? 0) + Math.round(this.playTime),
    };
  }

  async saveProgress(location?: string): Promise<void> {
    const g = this.game;
    const answered = g.flags.get("ep1.phone.answered", false);
    const name =
      location ??
      (answered
        ? "Studio · After the phone call"
        : this.ringing || this.deskDone()
          ? "Studio · The telephone call"
          : "Studio · Packing for home");
    try {
      await g.checkpoints.mark(this.captureProgress(), name);
    } catch {
      g.hints.show("note.saveFailed", 7);
    }
  }

  // ------------------------------------------------------------ plumbing

  /**
   * Merges static multi-mesh children inside studio doors, pickups, altar props and quest
   * items into one draw call per material while preserving animated parts and focus groups.
   */
  private mergeStudioRigidProps(): AbstractMesh[] {
    const added: AbstractMesh[] = [];
    const skipSpecial = (m: AbstractMesh) =>
      /_contact_shadow|_pickup_volume|_shadow$|pickup$|^vfx_/i.test(m.name) ||
      m.visibility <= 0 ||
      !m.isVisible;

    for (const doorId of Object.keys(STUDIO_DOORS) as StudioDoorId[]) {
      const doorNode = this.node(doorId);
      if (!doorNode) continue;
      added.push(
        ...mergeRigidHierarchy(doorNode, {
          skip: skipSpecial,
          group: (m) =>
            /(knob|handle|lockplate|lockcase|_plate_)/i.test(m.name) ? "handle" : "leaf",
        }),
      );
    }

    const stairGate = this.node(DOOR);
    if (stairGate) {
      added.push(
        ...mergeRigidHierarchy(stairGate, {
          skip: (m) => skipSpecial(m) || /hinge_pin/i.test(m.name),
        }),
      );
    }

    const phone = this.node(PHONE);
    if (phone) {
      const earpiece = this.node("telephone_earpiece");
      added.push(
        ...mergeRigidHierarchy(phone, {
          skip: (m) =>
            skipSpecial(m) ||
            /earpiece/i.test(m.name) ||
            m === earpiece ||
            (earpiece !== null && m.isDescendantOf(earpiece)),
        }),
      );
    }

    const rigidNames = [
      "interact_satchel",
      "interact_lamp",
      "interact_sketchbook",
      "fall_altar_vase",
      "fall_altar_bowl",
      "fall_altar_print",
      "fall_altar_lamp",
      "fall_altar_candle_0",
      "fall_altar_candle_1",
      "fall_altar_candle_2",
      "haunt_drop_book",
      "haunt_slide_book",
      "quest_kerosene_tin",
      "quest_gate_key",
      "quest_letter_0",
      "quest_letter_1",
      "quest_letter_2",
    ];
    for (const name of rigidNames) {
      const node = this.node(name);
      if (!node) continue;
      added.push(...mergeRigidHierarchy(node, { skip: skipSpecial }));
    }
    return added;
  }

  /** Freezes non-moving kept GLB fixtures and disables picking on purely decorative meshes. */
  /** Sora's own wardrobe, where the area's plain teak box stood; its collider stays. */
  private async placeWardrobe(): Promise<void> {
    const scene = this.game.scene;
    const asset = await CarvedWardrobe.load(scene, "sora");
    const old = scene.meshes.filter((m) => m.name.startsWith("wardrobe_"));
    for (const mesh of old) mesh.dispose();
    this.wardrobe = new CarvedWardrobe(scene, asset, "sora", WARDROBE, WARDROBE_AT, -Math.PI / 2);
    this.game.interaction.add(WARDROBE, this.wardrobe.root, this.wardrobe.handles);
  }

  private wardrobeHint(): StringKey {
    return this.wardrobe?.isOpen ? "hint.wardrobeShut" : "hint.wardrobeOpen";
  }

  private radioHint(): StringKey {
    if (this.radio?.state === "on") return "hint.radioTurnOff";
    return this.radio?.state === "off" ? "hint.radioTurnOn" : "hint.radioDead";
  }

  /** What Sora hears of the radio from where she stands, and the once it plays by itself. */
  private updateRadio(dt: number): void {
    const { radio, radioProp: prop, game } = this;
    if (!radio || !prop) return;
    const eye = game.camera.globalPosition;
    const doorOpen = this.scares.isDoorOpen("haunt_partition_door");
    const between = studioBetween(eye, prop.speaker, (id) => this.scares.isDoorOpen(id));
    // With the gate key in hand, stepping out of the bedroom into the hall: from the front
    // room, the song again.
    if (
      radio.state === "dead" &&
      !game.cutscene &&
      eye.z < -6.2 &&
      eye.z > -9.0 &&
      this.quests.hasGateKey() &&
      !game.flags.get(RADIO_RETURNED, false)
    ) {
      game.flags.set(RADIO_RETURNED, true);
      radio.comeBack();
    }
    radio.update(dt, {
      wall: between ? (doorOpen ? 0.45 : 1) : 0,
      duck: this.onCall ? 0.35 : this.speechDepth > 0 ? 0.55 : 1,
    });
    prop.setGlow(radio.glow);
  }

  private freezeStaticStudioDecor(): void {
    const staticDecor =
      /^(bath_win_louvre_|bath_lamp_|poster90_|sconce_|airwell_bulb|back_room_pendant|desk_lamp_|window_glass|vintage_oil_lamp(?!.*\.001))/;
    for (const mesh of this.game.scene.meshes) {
      if (mesh.isDisposed() || !staticDecor.test(mesh.name)) continue;
      mesh.computeWorldMatrix(true);
      mesh.freezeWorldMatrix();
      mesh.doNotSyncBoundingInfo = true;
      mesh.isPickable = false;
    }
  }

  private node(name: string): TransformNode | null {
    const scene = this.game.scene;
    return scene.getMeshByName(name) ?? scene.getTransformNodeByName(name);
  }

  private mesh(name: string): AbstractMesh {
    const mesh = this.game.scene.getMeshByName(name);
    if (!mesh) throw new Error(`[Prologue] the studio has no ${name}`);
    return mesh;
  }

  /** Resolves the next time `id` is used. */
  private used(id: string): Promise<void> {
    return new Promise((done) => this.waiting.set(id, done));
  }

  /** Waits in game time (it stops when the tab is hidden). */
  private wait(seconds: number): Promise<void> {
    return this.until(
      (() => {
        let left = seconds;
        return () => (left -= this.game.deltaSeconds) <= 0;
      })(),
    );
  }

  private until(condition: () => boolean): Promise<void> {
    return new Promise((done) => {
      const observer = this.game.scene.onBeforeRenderObservable.add(() => {
        if (!condition()) return;
        observer.remove();
        done();
      });
    });
  }

  private async loadDialogue(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    await Promise.allSettled(
      Object.values(LINES).map(async ({ id }) => {
        const urls = studioVoiceUrls(id).map((u) => `${import.meta.env.BASE_URL}${u}`);
        const buffer = await audio.load(urls);
        if (buffer) this.sfx.set(id, await audio.sound(id, buffer, "voice", 0.56));
      }),
    );
  }

  private onQuestSpeech(action: StudioQuestAction): void {
    if (this.game.cutscene || this.ringing) return;
    const line = action === "letterRead" ? LINES.letterRead : null;
    if (!line || this.spokenOnce.has(line.id)) return;
    this.spokenOnce.add(line.id);
    void this.say(line);
  }

  private speechToken = 0;
  private speechDraining = false;
  private activeSpeechId: string | null = null;
  private cancelSpeech: (() => void) | null = null;
  private readonly speechQueue: Array<{
    line: StudioLine;
    interrupt: boolean;
    resolve: () => void;
  }> = [];

  private say(line: StudioLine, interrupt = false): Promise<void> {
    if (this.game.scene.isDisposed) return Promise.resolve();
    if (interrupt) {
      while (this.speechQueue.length > 0) this.speechQueue.shift()?.resolve();
      this.speechToken++;
      this.speaking?.stop();
      this.speaking = null;
      this.cancelSpeech?.();
      this.cancelSpeech = null;
      this.activeSpeechId = null;
    } else if (
      this.activeSpeechId === line.id ||
      this.speechQueue.some((q) => q.line.id === line.id)
    ) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      this.speechQueue.push({ line, interrupt, resolve });
      if (!this.speechDraining) void this.drainSpeechQueue();
    });
  }

  private async drainSpeechQueue(): Promise<void> {
    if (this.speechDraining) return;
    this.speechDraining = true;
    try {
      let playedAny = false;
      while (this.speechQueue.length > 0 && !this.game.scene.isDisposed) {
        const entry = this.speechQueue.shift()!;
        if (playedAny && !entry.interrupt) {
          await this.wait(0.22);
          if (this.game.scene.isDisposed) {
            entry.resolve();
            continue;
          }
        }
        try {
          await this.playOneLine(entry.line);
          playedAny = true;
        } finally {
          entry.resolve();
        }
      }
    } finally {
      this.speechDraining = false;
      if (this.speechQueue.length > 0 && !this.game.scene.isDisposed) {
        void this.drainSpeechQueue();
      }
    }
  }

  private async playOneLine(line: StudioLine): Promise<void> {
    const token = ++this.speechToken;
    this.activeSpeechId = line.id;
    this.speaking?.stop();
    this.speaking = null;
    await this.dialogueReady;
    if (token !== this.speechToken || this.game.scene.isDisposed) {
      if (token === this.speechToken) this.activeSpeechId = null;
      return;
    }
    const voice = this.sfx.get(line.id) ?? null;
    this.speaking = voice;
    voice?.play();
    this.speechDepth++;
    if (!this.phoneHorrorDuck) this.game.audio?.duckAmbience(0.68, 0.18);
    const cancelled = new Promise<void>((resolve) => {
      this.cancelSpeech = resolve;
    });
    try {
      const speaker = studioSpeakerName(line.speaker, language);
      const text = language === "km" ? line.km : line.text;
      await Promise.race([this.game.subtitles.say(speaker, text, line.seconds), cancelled]);
    } finally {
      if (token === this.speechToken) {
        this.cancelSpeech = null;
        if (this.speaking === voice) {
          this.speaking?.stop();
          this.speaking = null;
        }
        this.activeSpeechId = null;
      }
      this.speechDepth = Math.max(0, this.speechDepth - 1);
      if (this.speechDepth === 0 && !this.phoneHorrorDuck) {
        this.game.audio?.duckAmbience(1, 0.45);
      }
    }
  }

  /** P01: look and move hints, only if the player hasn't done either after a few seconds. */
  private async idleHints(): Promise<void> {
    const game = this.game;
    const yaw = game.player.yaw;
    const feet = game.player.feet.clone();
    const looked = () => Math.abs(game.player.yaw - yaw) > 0.25;
    const moved = () => Vector3.Distance(game.player.feet, feet) > 0.4;
    await this.wait(TIMING.idleHint);
    if (!looked()) game.hints.show("hint.look");
    await this.until(looked);
    game.hints.performed("hint.look");
    await this.wait(1.5);
    if (!moved()) game.hints.show("hint.move");
    await this.until(moved);
    game.hints.performed("hint.move");
  }

  /** Loads real CC0 studio recordings first, falling back to procedural synth stand-ins. */
  private async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    this.dialogueReady = this.loadDialogue();
    const at = (name: string, fallback: Vector3) =>
      this.node(name)?.getAbsolutePosition().clone() ?? fallback;
    const window = at("window_glass", new Vector3(-3, 1.8, 0));
    const desk = at(ILLUSTRATION, new Vector3(-3, 0.9, -0.7));
    const base = `${import.meta.env.BASE_URL}assets/ep1/audio/`;
    const loadClip = (file: string) => audio.load([`${base}${file}.ogg`, `${base}${file}.m4a`]);

    const list: [string, string | null, SoundMaker, BusName, Vector3, SpatialOptions][] = [
      [
        "rain",
        "amb_ep1_studio_rain",
        sounds.rainLoop,
        "ambience",
        window,
        // Rain beyond a shut window: about -30 LUFS at the desk, near the village's rain bed.
        { loop: true, minDistance: 3.5, volume: 0.3 },
      ],
      [
        "ring",
        "sfx_ep1_studio_phone_ring",
        sounds.phoneRing,
        "sfx",
        at(PHONE, desk),
        { loop: true, minDistance: 2.2, volume: 0.85 },
      ],
      [
        "static",
        null,
        sounds.lineStatic,
        "voice",
        at(PHONE, desk),
        { loop: true, volume: 0.42, minDistance: 3 },
      ],
      [
        "scream",
        "sfx_ep1_studio_call_terror",
        sounds.callScream,
        "voice",
        at(PHONE, desk),
        { minDistance: 3, volume: 0.9 },
      ],
      ["pen", null, sounds.penScratch, "sfx", desk, { volume: 0.55 }],
      ["pickup", null, sounds.pickUp, "sfx", desk, { volume: 0.55 }],
      ["drawer", null, sounds.drawerOpen, "sfx", at(DRAWER, desk), { volume: 0.72 }],
      ["breath", "sfx_ep1_studio_breath", sounds.penScratch, "sfx", desk, { volume: 0.72 }],
      ["train", null, sounds.trainPassing, "ambience", desk, { minDistance: 20 }],
    ];
    // Start in the front plastered studio; update() smoothly crossfades into back bedroom & bathroom.
    audio.setSpace("studio", 0);
    const yieldSlice = () => new Promise<void>((r) => setTimeout(r, 0));
    const sampleRate = audio.context.sampleRate;
    await yieldSlice();
    if (this.game.scene.isDisposed) return;
    // The room's own air, and Phnom Penh beyond the rain: it joins with the phone.
    const room = (this.room = await audio.sound(
      "studio_room",
      audio.buffer(studioRoom(sampleRate), sampleRate),
      "room",
      0.5,
    ));
    room.loop = true;
    if (this.game.flags.get("ep1.phone.answered", false))
      void this.entered.then(() => {
        if (!this.game.scene.isDisposed) room.play();
      });
    this.loops.push(room);
    this.score = new DreadScore(audio);
    await yieldSlice();
    if (this.game.scene.isDisposed) return;
    await this.score.load([
      `${base}amb_ep1_studio_dread_bed.ogg`,
      `${base}amb_ep1_studio_dread_bed.m4a`,
    ]);
    await yieldSlice();
    if (this.game.scene.isDisposed) return;
    await this.scares.makeSounds();
    const made: StaticSound[] = [];
    for (let i = 0; i < list.length; i++) {
      const [name, clip, make, bus, position, options] = list[i];
      const loaded = clip ? await loadClip(clip) : null;
      if (!loaded) await yieldSlice();
      if (this.game.scene.isDisposed) return;
      const buffer = loaded ?? audio.buffer(make(sampleRate, seededRandom(1932 + i)), sampleRate);
      made.push(await audio.spatialSound(name, buffer, bus, position, options));
    }
    list.forEach(([name, , , , , options], i) => {
      this.sfx.set(name, made[i]);
      if (options.loop && name === "rain") {
        void this.entered.then(() => {
          if (!this.game.scene.isDisposed) made[i].play();
        });
        this.loops.push(made[i]);
      }
    });
    if (this.radio && this.radioProp) {
      // Studio radio song (tools/audio/make-studio-radio.sh): ships in public/assets/ep1/audio/
      // for both dev and production builds, falling back to static only if unavailable.
      const [song, hiss] = await Promise.all([
        loadClip("mus_ep1_studio_radio"),
        loadClip("amb_ep1_village_radio"),
      ]);
      if (this.game.scene.isDisposed) return;
      await this.radio.load(audio, this.radioProp.speaker, song, hiss);
      const radioGate = this.openingDreamPending ? this.dreamDone : this.entered;
      void radioGate.then(() => {
        if (!this.game.scene.isDisposed) this.radio?.start();
      });
    }
    this.loops.push(made[list.findIndex(([n]) => n === "static")]);
    this.bell = new PhoneBell(this.sfx.get("ring") ?? null);
  }

  /** Plays a one-shot; `position` moves it first (the train plays at Sora's ears). */
  private play(name: string, position?: Vector3): void {
    const sound = this.sfx.get(name);
    if (!sound) return;
    if (position) sound.spatial.position = position.clone();
    sound.play();
  }
}
