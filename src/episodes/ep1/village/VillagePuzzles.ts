import { branchSnap } from "@/audio/sounds/nightSounds";
import { seededRandom } from "@/audio/synth";
import { LETTERS } from "@/episodes/ep1/data/letters";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import { language, t, type StringKey } from "@/data/strings";
import type { Game } from "@/core/Game";
import type { Vigil } from "../act1/Vigil";
import type { VillageAudio } from "../audio/VillageAudio";
import type { VillageSayOptions, VillageVoice } from "../audio/VillageVoice";
import { VILLAGE_DIALOGUE, villageSpeakerName, type VillageLineId } from "../data/villageDialogue";
import {
  PUZZLE_SPOTS,
  WARD_STATIONS,
  WellMechanism,
  CLOCK_TARGET,
  checkClockDial,
  checkGateCode,
  checkWardStation,
  solvedWardCount,
  type WardOfferingId,
  type WardStationId,
} from "../data/villagePuzzles";
import { DocumentReader } from "@/ui/html/DocumentReader";
import { CHANTHOU_FLAGS } from "../data/chanthouPuzzle";
import {
  VillagePuzzleModels,
  type BarberRadioRig,
  type GateRigHandles,
  type SideFenceWardRig,
  type WardStationHandles,
  type WellRigHandles,
} from "./VillagePuzzleModels";
import { showCode } from "./BarrelLock";
import { clockAngles } from "./clockTrain";
import { poseClock, type HallClock } from "./HallClock";
import { HallClockScreen } from "./HallClockScreen";
import { GateLockScreen } from "./GateLockScreen";
import { VillagePuzzleUi } from "./VillagePuzzleUi";
import { WellAbyss, WellShaftDread } from "./WellAbyss";

export interface PuzzleHorrorCallbacks {
  onBarberRadioSilenced?: (shopPos: Vector3) => void;
  onWellWeightPlaced?: (wellPos: Vector3) => void;
  onWellTugStart?: (wellPos: Vector3) => void;
  onWellTugFailed?: (wellPos: Vector3) => void;
  onWardMistake?: (stationPos: Vector3, stationId: WardStationId) => void;
  onClockCursed?: (clockPos: Vector3) => void;
  onMilestoneClock?: (time: string, label: string) => void;
}

/** The painted boards behind the hall clock, as the house model names them. */
const HALL_BOARDS = "M_ep1_colonial_room_boards.001";

/**
 * Physical obstacles & 4 interconnected complex puzzles across Episode 1's village:
 *
 * 1. Roadside Shops -> Sealed Compound Gate (3-dial brass padlock)
 * 2. Brick Village Well Mechanism (rig stone counterweight + servants'-hut hook -> 4-stage risk haul)
 * 3. Torn Betel Diagram + Four-Direction Ancestral Ward (3 folklore stations: offering + 1 vs 3 incense)
 * 4. Stopped 20:12 Hall Pendulum Clock (fit sunken brass pendulum -> dial deduced vigil hour 01:12)
 */
export class VillagePuzzles {
  readonly well = new WellMechanism();
  private readonly ui = new VillagePuzzleUi();
  private readonly wardGuideReader = new DocumentReader(
    LETTERS.wardGuide.pages,
    LETTERS.wardGuide.label,
  );
  private lockScreen: GateLockScreen | null = null;
  private readonly models: VillagePuzzleModels;
  private readonly nodes: TransformNode[] = [];
  private readonly colliders: { node: TransformNode; body: PhysicsBody }[] = [];
  private gateCollider: { node: TransformNode; body: PhysicsBody } | null = null;
  private sideFenceCollider: { node: TransformNode; body: PhysicsBody } | null = null;
  private gateRig: GateRigHandles | null = null;
  private gateOpenAnim = 0;
  private sidePlankNode: TransformNode | null = null;
  private sideWardRig: SideFenceWardRig | null = null;
  private sideFenceGust = 0;
  private fenceSnapSound: StaticSound | null = null;
  private barberRadioSound: StaticSound | null = null;
  private shopBuzzSound: StaticSound | null = null;
  private barberRadioRig: BarberRadioRig | null = null;
  private hallClock: HallClock | null = null;
  private clockScreen: HallClockScreen | null = null;
  /** Where Sora left the hands: stopped at 20:12 until she takes hold of them. */
  private clockTime = { hour: 20, minute: 12 };
  /** The barber's radio is knocking out its number. */
  get knocking(): boolean {
    return this.radioKnockTimer >= 0;
  }
  private radioKnockTimer = -1;
  private radioKnocksLeft = 0;
  private radioKnocksPaused = 0;
  private pendingBarberSpeech: "E1-V03-BARBER-1" | null = null;
  private barberSpeechDelay = -1;
  private barberRadioPos = Vector3.Zero();
  private wellPos = Vector3.Zero();
  private clockPos = Vector3.Zero();
  private gateDigits: [number, number, number] = [0, 0, 0];
  private wellSweepAngle = 0;
  private wellRig: WellRigHandles | null = null;
  private wellAbyss: WellAbyss | null = null;
  readonly wellDread = new WellShaftDread();
  private readonly wellForward = new Vector3();
  private wellPendulumNode: TransformNode | null = null;
  private wellWaterBowlNode: TransformNode | null = null;
  private wellDripTimer = 0;
  private wellTugInitial = 4.2;
  private wellShaftBreathTimer = 0;
  private readonly stationVisuals = new Map<WardStationId, WardStationHandles>();
  private readonly propRoots = new Map<string, TransformNode>();
  private time = 0;

  constructor(
    private readonly game: Game,
    private readonly vigil: Vigil,
    private readonly villageAudio: VillageAudio | null,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly saveProgress: () => Promise<unknown>,
    private readonly callbacks: PuzzleHorrorCallbacks = {},
    private readonly voice: VillageVoice | null = null,
  ) {
    this.models = new VillagePuzzleModels(game.scene);
    this.game.flags.set("ep1.village.puzzlesActive", true);
    this.well.restore(game.flags);
    this.buildPropsAndObstacles();
    game.bus.on("interact:use", ({ id }) => this.use(id));
    game.bus.on("interact:focus", ({ id }) => this.onFocus(id));
    game.scene.onDisposeObservable.addOnce(() => this.dispose());
  }

  /** 0–1 cold flame shiver while peering down into the haunted brick well shaft. */
  get wellChill(): number {
    return this.wellDread.chill;
  }

  /** 0–1 dread pressure contributed while peering down into the haunted brick well shaft. */
  get wellDreadPressure(): number {
    return this.wellDread.dread;
  }

  private onFocus(id: string): void {
    if (this.game.cutscene || this.uiOpen) return;
    const FOCUS_HINTS: Record<string, StringKey> = {
      interact_village_gate_lock: "hint.village.gateLock",
      interact_side_fence_ward: "hint.village.sideFence",
      interact_shop_noodle_clue: "hint.village.noodleClue",
      interact_shop_barber_radio: "hint.village.barberRadio",
      interact_shop_moto_ledger: "hint.village.motoLedger",
      interact_village_well: "hint.village.well",
      interact_well_weight: "hint.village.wellWeight",
      interact_well_hook: "hint.village.wellHook",
      interact_well_pendulum: "hint.village.wellPendulum",
      interact_well_water_bowl: "hint.village.wellWaterBowl",
      interact_torn_drawing: "hint.village.tornDrawing",
      interact_sacred_thread_pickup: "hint.village.sacredThread",
      interact_ward_marigold_pickup: "hint.village.wardMarigold",
      interact_ward_guide_note: "hint.village.wardGuideNote",
      interact_hall_clock: "hint.village.hallClock",
    };
    // The marigold dish is an `interact_ward_` too, so the exact names come first.
    const key =
      FOCUS_HINTS[id] ?? (id.startsWith("interact_ward_") ? "hint.village.wardStation" : undefined);
    if (key) this.game.hints.show(key, 4);
  }

  get uiOpen(): boolean {
    return (
      this.ui.isOpen ||
      this.wardGuideReader.open ||
      this.lockScreen !== null ||
      this.clockScreen !== null
    );
  }

  async makeSounds(): Promise<void> {
    if (!this.villageAudio) return;
    if (!this.game.flags.get("ep1.puzzle.barberRadioOff", false)) {
      this.barberRadioSound = await this.villageAudio.createSpatialLoop(
        "village_barber_radio",
        "amb_ep1_village_radio",
        this.barberRadioPos,
        "sfx",
        { distanceModel: "linear", minDistance: 1.4, maxDistance: 9.5, volume: 0.13 },
      );
      this.barberRadioSound?.play();
    }
    const [nx, nz] = PUZZLE_SPOTS.noodleClue;
    const ny = 2.6;
    this.shopBuzzSound = await this.villageAudio.createSpatialLoop(
      "village_noodle_buzz",
      "amb_ep1_village_shop_buzz",
      new Vector3(nx, ny, nz),
      "sfx",
      { distanceModel: "linear", minDistance: 1.0, maxDistance: 6.0, volume: 0.05 },
    );
    this.shopBuzzSound?.play();
  }

  update(dt: number): void {
    this.time += dt;
    const g = this.game;

    // Gentle wind sway on the compound gate's tattered funeral cloth strips, dead lantern & swing-open leaves
    if (this.gateRig) {
      for (const s of this.gateRig.swayStrips) {
        s.node.rotation.x = Math.sin(this.time * 1.45 + s.phase) * s.amp + 0.06;
        s.node.rotation.z = Math.cos(this.time * 1.1 + s.phase * 1.3) * s.amp * 0.7;
      }
      this.gateRig.lanternPivot.rotation.z = Math.sin(this.time * 1.15) * 0.045;
      this.gateRig.lanternPivot.rotation.x = Math.cos(this.time * 0.9) * 0.03;
      const targetOpen = g.flags.get("ep1.puzzle.gate.open", false) ? 1 : 0;
      if (this.gateOpenAnim !== targetOpen) {
        this.gateOpenAnim += (targetOpen - this.gateOpenAnim) * Math.min(1, dt * 2.6);
        if (Math.abs(targetOpen - this.gateOpenAnim) < 0.002) this.gateOpenAnim = targetOpen;
        const ease = 1 - (1 - this.gateOpenAnim) ** 3;
        this.gateRig.leftLeaf.rotation.y = -1.18 * ease;
        this.gateRig.rightLeaf.rotation.y = 1.02 * ease;
      }
    }

    // Gentle breeze sway on the side fence ward's aged Khmer Yantra cloth, cord tails & rag
    if (this.sideFenceGust > 0) this.sideFenceGust = Math.max(0, this.sideFenceGust - dt * 0.45);
    if (this.sideWardRig && this.sidePlankNode?.isEnabled()) {
      const gust = this.sideFenceGust;
      const ampScale = 1 + gust * 3.4;
      const freqScale = 1 + gust * 2.2;
      for (const s of this.sideWardRig.swayNodes) {
        s.node.rotation.x =
          Math.sin(this.time * 1.55 * freqScale + s.phase) * s.amp * ampScale + 0.04;
        s.node.rotation.z =
          Math.cos(this.time * 1.15 * freqScale + s.phase * 1.2) * s.amp * 0.65 * ampScale;
      }
    }

    // Subtle vintage radio dial flicker while static is still playing
    if (this.barberRadioRig) {
      const radioOn = !g.flags.get("ep1.puzzle.barberRadioOff", false);
      if (radioOn) {
        const hum = 0.96 + 0.14 * Math.sin(this.time * 23) + 0.06 * Math.sin(this.time * 57);
        this.barberRadioRig.dialLight.intensity = hum;
      } else {
        this.barberRadioRig.dialLight.intensity = 0;
      }
    }

    // Animate well sweep haul depth, rope stretch & attached mechanical parts smoothly
    if (this.wellRig) {
      this.wellRig.attachedWeightNode.setEnabled(this.well.hasWeight);
      this.wellRig.attachedHookNode.setEnabled(this.well.hasHook);

      const targetProgress =
        this.well.phase === "complete"
          ? 1
          : this.well.phase === "pull3"
            ? 0.72
            : this.well.phase === "tug_danger"
              ? 0.45 + Math.sin(this.time * 19) * 0.045
              : this.well.phase === "pull1"
                ? 0.34
                : 0;
      this.wellSweepAngle += (targetProgress - this.wellSweepAngle) * Math.min(1, dt * 4.5);
      this.wellRig.sweepNode.position.y = 1.18 - this.wellPos.y - this.wellSweepAngle * 0.14;
      const bucketY = 0.22 + this.wellSweepAngle * 0.9;
      this.wellRig.bucketNode.position.y = bucketY;

      // Connect taut haul rope cleanly all the way up to the real GLB bamboo sweep tip (world Y = 3.235)
      const ropeTop = 3.235 - this.wellPos.y;
      const ropeBot = bucketY + 0.32;
      const ropeLen = Math.max(0.18, ropeTop - ropeBot);
      this.wellRig.ropeMesh.scaling.y = ropeLen / 1.4;
      this.wellRig.ropeMesh.position.y = ropeBot + ropeLen * 0.5;

      // Wet black hair draped over bucket rim & realistic dripping water droplets during/after haul
      const bucketRaised = this.well.phase === "pull3" || this.well.phase === "complete";
      this.wellRig.wetHairNode.setEnabled(bucketRaised);
      if (this.wellDripTimer > 0) this.wellDripTimer = Math.max(0, this.wellDripTimer - dt);
      const dripping =
        this.well.phase === "pull1" ||
        this.well.phase === "tug_danger" ||
        this.well.phase === "pull3" ||
        this.wellDripTimer > 0;
      for (let i = 0; i < this.wellRig.dripDrops.length; i++) {
        const drop = this.wellRig.dripDrops[i];
        drop.setEnabled(dripping);
        if (dripping) {
          const cycle = (this.time * 1.45 + i * 0.17) % 1;
          drop.position.y = -0.17 - cycle * cycle * 0.56;
        }
      }
    }

    if (this.wellAbyss) {
      const appeased = g.flags.get(CHANTHOU_FLAGS.appeased, false);
      const postSeal = g.flags.get("ep1.seal1.broken", false);
      const lampOpen = this.vigil.lamp.state === "open";
      const wellCenter = this.wellAbyss.plugin.center;
      const dx = wellCenter.x - g.player.feet.x;
      const dz = wellCenter.z - g.player.feet.z;
      const dist = Math.hypot(dx, dz);
      g.camera.getDirectionToRef(Vector3.Forward(), this.wellForward);
      const flatFwd = Math.hypot(this.wellForward.x, this.wellForward.z) || 1;
      const facingWell =
        dist > 0.1 ? (dx * this.wellForward.x + dz * this.wellForward.z) / (dist * flatFwd) : 1;
      const shaftCue = this.wellDread.update(dt, {
        active:
          !appeased &&
          !postSeal &&
          !g.cutscene &&
          !g.threatActive &&
          !this.uiOpen &&
          g.player.feet.y < 1.3 &&
          this.well.phase !== "tug_danger",
        distance: dist,
        lookingDown: -this.wellForward.y,
        facingWell,
        lampOpen,
      });
      if (shaftCue === "scrape") {
        const deepSpot = new Vector3(wellCenter.x, wellCenter.y - 1.5, wellCenter.z);
        this.villageAudio?.play("waterStir", deepSpot, 0.44, 0.76);
        this.villageAudio?.play("preayClaw", deepSpot, 0.24, 0.72);
      } else if (shaftCue === "hush") {
        this.villageAudio?.stopKind("waterStir");
        this.villageAudio?.stopKind("preayClaw");
      }
      this.wellAbyss.update(
        g.camera.globalPosition,
        lampOpen,
        appeased,
        this.time,
        this.wellDread.shimmer,
      );
    }

    // Tick the brick well tug tension window & update diegetic HUD bar
    if (this.well.phase === "tug_danger") {
      const lampOpen = this.vigil.lamp.state === "open";
      const movingFast = g.player.speed > 0.45;
      const progress = Math.max(
        0,
        Math.min(1, 1 - this.well.tugRemaining / Math.max(0.1, this.wellTugInitial)),
      );
      const warning = lampOpen
        ? g.input.touchEnabled
          ? t("puzzle.well.douseTouch")
          : t("puzzle.well.douse")
        : movingFast
          ? t("puzzle.well.stillTouch")
          : t("puzzle.well.still");
      this.ui.setWellTension(true, progress, warning, lampOpen || movingFast);

      this.wellShaftBreathTimer -= dt;
      if (this.wellShaftBreathTimer <= 0) {
        this.wellShaftBreathTimer = 1.65;
        this.villageAudio?.play("waterStir", this.wellPos.add(new Vector3(0, 0.35, 0)), 0.78, 0.84);
      }

      if (this.well.update(dt, lampOpen, movingFast) === "released") {
        this.ui.setWellTension(false, 0, "", false);
        this.villageAudio?.play("wellSplash", this.wellPos, 0.72, 0.92);
        this.say("E1-V19-WELL-RELEASED", { interrupt: true, delaySeconds: 0.75 });
      }
    } else {
      this.ui.setWellTension(false, 0, "", false);
    }

    // Barber shop behind-shutter knock rhythm (4 sharp knocks -> clue checkbox & reaction sync AFTER knock 4!)
    if (this.radioKnockTimer >= 0) {
      this.radioKnockTimer -= dt;
      if (this.radioKnockTimer <= 0) {
        if (this.radioKnocksLeft > 0) {
          this.villageAudio?.play(
            "barberKnock",
            new Vector3(
              PUZZLE_SPOTS.barberGhost[0],
              this.barberRadioPos.y + 0.35,
              PUZZLE_SPOTS.barberGhost[1],
            ),
            0.9,
          );
          this.radioKnocksLeft--;
          if (this.radioKnocksLeft === 0) {
            const heard = Vector3.Distance(g.player.feet, this.barberRadioPos) < 20;
            if (heard && !g.flags.get("ep1.clue.barberKnocks", false)) {
              g.flags.set("ep1.clue.barberKnocks", true);
              void this.saveProgress();
            }
            if (heard && this.pendingBarberSpeech) {
              // Speak right after the 4th knock lands so speech & subtitle match what just happened.
              this.barberSpeechDelay = 0.24;
            }
          }
          this.radioKnockTimer = 0.42;
        } else if (this.radioKnocksPaused > 0) {
          this.radioKnocksPaused--;
          this.radioKnocksLeft = 4;
          this.radioKnockTimer = 3.2;
        } else {
          this.radioKnockTimer = -1;
        }
      }
    }
    if (this.barberSpeechDelay >= 0) {
      this.barberSpeechDelay -= dt;
      if (this.barberSpeechDelay <= 0) {
        this.barberSpeechDelay = -1;
        const speech = this.pendingBarberSpeech;
        this.pendingBarberSpeech = null;
        if (speech) this.say(speech);
      }
    }

    // Animate hall wall clock brass lyre pendulum once fitted (silent visually so the
    // ticking does not bleed annoyingly through the ceiling into the funeral vigil below).
    const fitted = g.flags.get("ep1.puzzle.clock.pendulumFitted", false);
    if (this.hallClock) {
      this.hallClock.pendulum.setEnabled(fitted);
      if (fitted) {
        this.hallClock.pendulum.rotation.z = Math.sin(this.time * Math.PI) * 0.15;
      }
    }

    // Candle flicker & solved physical offerings / incense sticks on ward stations
    for (const [id, entry] of this.stationVisuals) {
      const lit = g.flags.get(`ep1.puzzle.ward.${id}`, false);
      entry.flameMesh.setEnabled(lit);
      entry.solvedGroup.setEnabled(lit);
      entry.light.intensity = lit ? 1.45 + 0.25 * Math.sin(this.time * 11 + id.length) : 0;
    }
  }

  private buildPropsAndObstacles(): void {
    const g = this.game;
    const flags = g.flags;

    const addPropAt = (
      id: string,
      x: number,
      y: number,
      z: number,
      yaw: number,
      build: (root: TransformNode) => void,
      enabled = true,
    ): TransformNode => {
      const root = new TransformNode(id, g.scene);
      root.position.set(x, y, z);
      root.rotation.y = yaw;
      build(root);
      this.nodes.push(root);
      this.propRoots.set(id, root);
      root.setEnabled(enabled);
      if (enabled) g.interaction.add(id, root);
      return root;
    };

    // -------------------------------------------------------- 1. Sealed Compound Gate & Roadside Shops
    const gateOpen = flags.get("ep1.puzzle.gate.open", false);
    const [gx, gz] = PUZZLE_SPOTS.gate;
    const gy = this.groundAt(gx, gz);
    this.gateOpenAnim = gateOpen ? 1 : 0;
    addPropAt(
      "interact_village_gate_lock",
      gx,
      gy,
      gz,
      0,
      (root) => {
        this.gateRig = this.models.buildGateLock(root);
        if (gateOpen) {
          this.gateRig.lockGroup.setEnabled(false);
          this.gateRig.pickup.setEnabled(false);
          this.gateRig.leftLeaf.rotation.y = -1.18;
          this.gateRig.rightLeaf.rotation.y = 1.02;
        }
      },
      true,
    );
    if (gateOpen) {
      g.interaction.remove("interact_village_gate_lock");
    } else {
      this.gateCollider = this.addStaticCollider(
        "col_village_gate_bar",
        new Vector3(gx, gy + 1.1, gz),
        new Vector3(3.8, 2.4, 0.55),
      );
    }

    // Risky alternative obstacle: red-cord-bound loose boards in side fence
    const sideOpen = flags.get("ep1.puzzle.sideFence.open", false);
    const [fx, fz] = PUZZLE_SPOTS.sideFence;
    const fy = this.groundAt(fx, fz);
    this.sidePlankNode = addPropAt(
      "interact_side_fence_ward",
      fx,
      fy,
      fz,
      0,
      (root) => {
        this.sideWardRig = this.models.buildSideFenceWard(root);
      },
      !sideOpen,
    );
    if (!sideOpen) {
      this.sideFenceCollider = this.addStaticCollider(
        "col_side_fence_ward",
        new Vector3(fx, fy + 1.1, fz),
        new Vector3(1.6, 2.4, 0.45),
      );
    }

    // Roadside Shop Clue 1: Noodle Stall 1990s Khmer Calendar on real wooden veranda table (Y = 1.456)
    // Rotated to face +X/-Z toward the player approaching from the veranda steps, never showing the dark back!
    const [nx, nz] = PUZZLE_SPOTS.noodleClue;
    addPropAt("interact_shop_noodle_clue", nx, 1.456, nz, Math.PI * 0.62, (root) =>
      this.models.buildNoodleCalendar(root),
    );

    // Roadside Shop Clue 2: Barber Shop Vintage Valve Radio on real wooden veranda bench (Y = 0.91)
    const [bx, bz] = PUZZLE_SPOTS.barberRadio;
    const radioOn = !flags.get("ep1.puzzle.barberRadioOff", false);
    this.barberRadioPos = new Vector3(bx, 0.91, bz);
    addPropAt("interact_shop_barber_radio", bx, 0.91, bz, 0.14, (root) => {
      this.barberRadioRig = this.models.buildBarberRadio(root, this.barberRadioPos, radioOn);
    });

    // Roadside Shop Clue 3: Moto Shop Workbench + Open Kerosene Ledger (Digit 2) (Y = 0.48)
    const [mx, mz] = PUZZLE_SPOTS.motoLedger;
    addPropAt("interact_shop_moto_ledger", mx, 0.48, mz, Math.PI - 0.14, (root) =>
      this.models.buildMotoLedgerBench(root),
    );

    // -------------------------------------------------------- 2. Brick Village Well Mechanism
    // Anchor directly beneath the real GLB bamboo sweep pole tip (-9.60, 3.235, 32.92)
    // and hide duplicate static GLB bucket/iron meshes so only the animated rig is visible.
    for (const staticWellMesh of ["well_bucket", "well_iron"]) {
      const m = g.scene.getMeshByName(staticWellMesh);
      if (m) {
        m.isVisible = false;
        m.isPickable = false;
      }
    }
    const wx = -9.6;
    const wz = 32.92;
    this.wellPos = new Vector3(wx, this.groundAt(wx, wz), wz);
    this.wellAbyss = new WellAbyss(g.scene, -9.5, this.groundAt(-9.5, 33.0), 33.0);
    const wellRopeTopLocal = 3.235 - this.wellPos.y;
    const wellBasketLocal: [number, number, number] = [
      -12.27 - wx,
      1.18 - this.wellPos.y,
      33.88 - wz,
    ];
    const wellHauled =
      flags.get("ep1.puzzle.well.hauled", false) || flags.get("ep1.puzzle.well.complete", false);
    addPropAt("interact_village_well", wx, this.wellPos.y, wz, 0, (root) => {
      this.wellRig = this.models.buildWellRig(root, wellRopeTopLocal, wellBasketLocal);
      if (wellHauled) {
        this.wellRig.pickup.isPickable = false;
        this.wellRig.pickup.setEnabled(false);
        this.wellRig.wetHairNode.setEnabled(true);
      }
    });
    if (wellHauled) g.interaction.remove("interact_village_well");

    // Compute exact millimeter well coping height from the GLB cap mesh so both physical well
    // rewards sit naturally on the wet brick rim without floating or clipping.
    const wellCap = g.scene.getMeshByName("well_cap");
    let curbTopY = this.groundAt(-9.5, 33.0) + 0.66;
    if (wellCap) {
      wellCap.computeWorldMatrix(true);
      const capMaxY = wellCap.getBoundingInfo().boundingBox.maximumWorld.y;
      if (
        Number.isFinite(capMaxY) &&
        capMaxY > this.wellPos.y + 0.35 &&
        capMaxY < this.wellPos.y + 1.2
      ) {
        curbTopY = capMaxY;
      }
    }
    const wellDone = flags.get("ep1.puzzle.well.complete", false);
    const pendulumAvailable =
      wellHauled && !wellDone && !flags.get("ep1.pickup.interact_well_pendulum", false);
    const waterAvailable =
      wellHauled && !wellDone && !flags.get("ep1.pickup.interact_well_water_bowl", false);
    this.wellPendulumNode = addPropAt(
      "interact_well_pendulum",
      -8.84,
      curbTopY + 0.012,
      33.15,
      0.42,
      (root) => this.models.buildWellPendulumPickup(root),
      pendulumAvailable,
    );
    this.wellWaterBowlNode = addPropAt(
      "interact_well_water_bowl",
      -8.89,
      curbTopY + 0.004,
      32.7,
      -0.35,
      (root) => this.models.buildWellWaterBowlPickup(root),
      waterAvailable,
    );

    const [wwx, wwz] = PUZZLE_SPOTS.wellWeight;
    addPropAt(
      "interact_well_weight",
      wwx,
      this.groundAt(wwx, wwz),
      wwz,
      0.6,
      (root) => this.models.buildWellWeight(root),
      !flags.get("ep1.pickup.interact_well_weight", false),
    );

    // Servants' hut plank floor verified via Blender raycast at Y = 1.205
    const [whx, whz] = PUZZLE_SPOTS.wellHook;
    addPropAt(
      "interact_well_hook",
      whx,
      1.205,
      whz,
      0.3,
      (root) => this.models.buildWellHook(root),
      !flags.get("ep1.pickup.interact_well_hook", false),
    );

    // -------------------------------------------------------- 3. Torn Betel Half & 3 Ward Stations
    const [tdx, tdz] = PUZZLE_SPOTS.tornDrawing;
    addPropAt(
      "interact_torn_drawing",
      tdx,
      1.205,
      tdz,
      -0.25,
      (root) => this.models.buildTornDrawing(root),
      !flags.get("ep1.pickup.interact_torn_drawing", false),
    );

    // Kitchen house wooden plank floor (`Y = 2.491..2.509`; seat tray at 2.496 so it kisses every board)
    const [stx, stz] = PUZZLE_SPOTS.sacredThread;
    addPropAt(
      "interact_sacred_thread_pickup",
      stx,
      2.496,
      stz,
      0.2,
      (root) => this.models.buildSacredThread(root),
      !flags.get("ep1.pickup.interact_sacred_thread_pickup", false),
    );

    const [mgx, mgz] = PUZZLE_SPOTS.wardMarigold;
    addPropAt(
      "interact_ward_marigold_pickup",
      mgx,
      this.groundAt(mgx, mgz) - 0.004,
      mgz,
      0,
      (root) => this.models.buildMarigoldDish(root),
      !flags.get("ep1.pickup.interact_ward_marigold_pickup", false),
    );

    // Monks' ward-offering ritual note resting on the front-left corner of the funeral monks' table
    const [wnx, wnz] = PUZZLE_SPOTS.wardGuideNote;
    const monksTable = g.scene.getMeshByName("fu_monks_table");
    let monksTopY = 0.618;
    if (monksTable) {
      monksTable.computeWorldMatrix(true);
      const top = monksTable.getBoundingInfo().boundingBox.maximumWorld.y;
      if (Number.isFinite(top) && top > 0.3 && top < 1.2) monksTopY = top + 0.003;
    }
    addPropAt("interact_ward_guide_note", wnx, monksTopY, wnz, 0.08, (root) =>
      this.models.buildWardGuideNote(root),
    );

    for (const st of WARD_STATIONS) {
      const [sx, sz] = st.position;
      // All three ward stations (Neak Ta, Stupas, Ruin) sit directly on the compound ground;
      // the stupas' 0.50 m height belongs only to the surrounding perimeter brick wall, not the inner dirt yard.
      const sy = this.groundAt(sx, sz);
      const solved = flags.get(`ep1.puzzle.ward.${st.id}`, false);
      addPropAt(`interact_ward_${st.id}`, sx, sy, sz, 0, (root) => {
        const handles = this.models.buildWardStation(root, st.id, new Vector3(sx, sy, sz));
        handles.flameMesh.setEnabled(solved);
        handles.solvedGroup.setEnabled(solved);
        this.stationVisuals.set(st.id, handles);
      });
      if (solved) g.interaction.remove(`interact_ward_${st.id}`);
    }

    // -------------------------------------------------------- 4. Stopped 20:12 Hall Pendulum Clock
    // Mounted flush on parlour wainscoting wall (X = -3.00), facing -X into the parlour room
    const [cx, cz] = PUZZLE_SPOTS.hallClock;
    this.clockPos = new Vector3(cx, 4.12, cz);
    addPropAt("interact_hall_clock", cx, 4.12, cz, -Math.PI / 2, (root) => {
      this.hallClock = this.models.buildHallPendulumClock(root);
      if (flags.get("ep1.puzzle.clock.solved", false)) this.clockTime = { ...CLOCK_TARGET };
      this.poseHallClock();
      this.hallClock.pendulum.setEnabled(flags.get("ep1.puzzle.clock.pendulumFitted", false));
    });
  }

  private poseHallClock(): void {
    const { hour, minute } = this.clockTime;
    if (this.hallClock) poseClock(this.hallClock, clockAngles(hour, minute));
  }

  private addStaticCollider(
    name: string,
    center: Vector3,
    size: Vector3,
  ): { node: TransformNode; body: PhysicsBody } {
    const node = new TransformNode(name, this.game.scene);
    node.position.copyFrom(center);
    const body = new PhysicsBody(node, PhysicsMotionType.STATIC, false, this.game.scene);
    body.shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), size, this.game.scene);
    const rec = { node, body };
    this.colliders.push(rec);
    return rec;
  }

  private removeCollider(rec: { node: TransformNode; body: PhysicsBody } | null): void {
    if (!rec) return;
    rec.body.shape?.dispose();
    rec.body.dispose();
    rec.node.dispose();
  }

  private enterModal(open: (done: () => void) => void): void {
    const g = this.game;
    g.cutscene = true;
    g.gated.holdStill = true;
    g.gated.holdLook = true;
    g.satchel.close();
    g.sketchbook?.close();
    document.exitPointerLock();
    open(() => {
      g.cutscene = false;
      g.gated.holdStill = false;
      g.gated.holdLook = false;
    });
  }

  /** The lock is off: the chain goes, and the leaves swing in (see update). */
  private openGate(): void {
    const g = this.game;
    g.flags.set("ep1.puzzle.gate.open", true);
    this.removeCollider(this.gateCollider);
    this.gateCollider = null;
    this.gateRig?.lockGroup.setEnabled(false);
    this.gateRig?.pickup.setEnabled(false);
    g.interaction.remove("interact_village_gate_lock");
    const at = new Vector3(PUZZLE_SPOTS.gate[0], g.player.feet.y + 1, PUZZLE_SPOTS.gate[1]);
    this.villageAudio?.play("gateOpen", at, 0.95);
    this.callbacks.onMilestoneClock?.("23:45", "The Farm");
    this.say("E1-V08-GATE-OPEN");
    void this.saveProgress();
  }

  private use(id: string): void {
    const g = this.game;
    if (g.cutscene || g.threatActive || g.hiding || this.uiOpen) return;

    // ---- Puzzle 1: Roadside Shops & Sealed Compound Gate
    if (id === "interact_shop_noodle_clue") {
      const first = !g.flags.get("ep1.clue.noodleCalendar", false);
      g.flags.set("ep1.clue.noodleCalendar", true);
      this.villageAudio?.play("shrinePlace", g.camera.globalPosition, 0.5);
      if (first) this.say("E1-V02-NOODLE");
      else this.say("E1-V02-NOODLE", { cooldownSeconds: 6, yieldIfActive: true });
      void this.saveProgress();
      return;
    }

    if (id === "interact_shop_barber_radio") {
      const wasOff = g.flags.get("ep1.puzzle.barberRadioOff", false);
      if (!wasOff) {
        g.flags.set("ep1.puzzle.barberRadioOff", true);
        this.barberRadioSound?.stop();
        if (this.barberRadioRig) {
          this.barberRadioRig.dialLight.intensity = 0;
          this.barberRadioRig.dialMat.emissiveColor.set(0.05, 0.04, 0.03);
        }
        this.villageAudio?.play("lockClick", this.barberRadioPos, 0.9);
        this.villageAudio?.triggerVacuum(3.6, 0.14);
        this.radioKnocksLeft = 4;
        // Single crisp 4-knock burst so ShopHaunts barber shadow isn't blocked for 8s afterwards.
        this.radioKnocksPaused = 0;
        this.radioKnockTimer = 0.65;
        this.pendingBarberSpeech = "E1-V03-BARBER-1";
        this.barberSpeechDelay = -1;
        this.callbacks.onBarberRadioSilenced?.(this.barberRadioPos);
        void this.saveProgress();
      } else if (this.radioKnockTimer < 0) {
        this.radioKnocksLeft = 4;
        this.radioKnocksPaused = 0;
        this.radioKnockTimer = 0.35;
        this.pendingBarberSpeech = g.flags.get("ep1.clue.barberKnocks", false)
          ? null
          : "E1-V03-BARBER-1";
        this.barberSpeechDelay = -1;
      }
      return;
    }

    if (id === "interact_shop_moto_ledger") {
      const first = !g.flags.get("ep1.clue.motoLedger", false);
      g.flags.set("ep1.clue.motoLedger", true);
      this.villageAudio?.play("shrinePlace", g.camera.globalPosition, 0.5);
      if (first) this.say("E1-V04-MOTO");
      else this.say("E1-V04-MOTO", { cooldownSeconds: 6, yieldIfActive: true });
      void this.saveProgress();
      return;
    }

    if (id === "interact_side_fence_ward") {
      const at = new Vector3(
        PUZZLE_SPOTS.sideFence[0],
        g.player.feet.y + 1,
        PUZZLE_SPOTS.sideFence[1],
      );
      if (!g.flags.get("ep1.puzzle.sideFence.cordSnapped", false)) {
        g.flags.set("ep1.puzzle.sideFence.cordSnapped", true);
        this.sideFenceGust = 1;
        this.playSideFenceSnap(at);
        this.villageAudio?.play("ghostGlide", at, 0.36, 0.92);
        this.say("E1-V07-FENCE-SNAP", { delaySeconds: 0.25 });
        g.hints.show("note.fenceLocked", 6);
        void this.saveProgress();
      } else {
        this.villageAudio?.play("lockClick", at, 0.52, 0.82);
        g.hints.show("note.fenceLocked", 4);
      }
      return;
    }

    if (id === "interact_village_gate_lock") {
      const clues = [
        {
          shop: t("puzzle.gate.noodle"),
          found: g.flags.get("ep1.clue.noodleCalendar", false),
          text: t("puzzle.gate.noodleClue"),
        },
        {
          shop: t("puzzle.gate.barber"),
          found: g.flags.get("ep1.clue.barberKnocks", false),
          text: t("puzzle.gate.barberClue"),
        },
        {
          shop: t("puzzle.gate.moto"),
          found: g.flags.get("ep1.clue.motoLedger", false),
          text: t("puzzle.gate.motoClue"),
        },
      ];
      this.enterModal((done) => {
        let solved = false;
        this.lockScreen = new GateLockScreen(g.scene.getEngine(), {
          digits: this.gateDigits,
          clues,
          show: (scene) => g.showCloseUp(scene),
          onClick: () => this.villageAudio?.play("lockClick", g.camera.globalPosition, 0.8),
          onTry: (digits) => {
            const res = checkGateCode(digits);
            solved = res.solved;
            if (!solved) {
              this.villageAudio?.play("lockJam", g.camera.globalPosition, 0.9);
              return {
                ok: false,
                message:
                  res.matchedCount > 0
                    ? t("puzzle.gate.jams", { n: res.matchedCount })
                    : t("puzzle.gate.refuses"),
              };
            }
            this.villageAudio?.play("lockOpen", g.camera.globalPosition, 0.95);
            return { ok: true, message: "" };
          },
          onClose: (digits) => {
            this.lockScreen = null;
            this.gateDigits = digits;
            // The gate's own lock keeps the numbers Sora left on it.
            if (this.gateRig) showCode(this.gateRig.lock, digits);
            done();
            if (solved) {
              // Commit gate-open flag & objective transition right as the gate physically opens!
              this.openGate();
            } else if (!g.flags.get("ep1.arrival.gateTried", false)) {
              g.flags.set("ep1.arrival.gateTried", true);
              this.say("E1-A1-01-GATE");
            }
          },
        });
      });
      return;
    }

    // ---- Puzzle 2: Brick Village Well Mechanism
    if (id === "interact_well_weight") {
      g.flags.set("ep1.pickup.interact_well_weight", true);
      g.inventory.add("well_weight");
      this.hidePickup(id);
      this.villageAudio?.play("shrinePlace", g.camera.globalPosition, 0.85, 0.78);
      this.say("E1-V09-WELL-WEIGHT");
      void this.saveProgress();
      return;
    }

    if (id === "interact_well_hook") {
      g.flags.set("ep1.pickup.interact_well_hook", true);
      g.inventory.add("well_hook");
      this.hidePickup(id);
      this.villageAudio?.play("lockOpen", g.camera.globalPosition, 0.65);
      this.say("E1-V10-WELL-HOOK");
      void this.saveProgress();
      return;
    }

    if (id === "interact_village_well") {
      if (this.well.phase === "complete") {
        return;
      }
      if (this.well.phase === "broken") {
        const hadWeight = g.inventory.has("well_weight");
        const hadHook = g.inventory.has("well_hook");
        const res = this.well.attachParts(hadWeight, hadHook);
        let attachedAny = false;
        if (this.well.hasWeight && hadWeight) {
          g.inventory.remove("well_weight");
          g.flags.set("ep1.puzzle.well.weightAttached", true);
          attachedAny = true;
        }
        if (this.well.hasHook && hadHook) {
          g.inventory.remove("well_hook");
          g.flags.set("ep1.puzzle.well.hookAttached", true);
          attachedAny = true;
        }
        if (attachedAny) {
          this.villageAudio?.play("wellCreak", this.wellPos, 0.85);
          void this.saveProgress();
        }
        if (res === "rigged") {
          this.say("E1-V12-WELL-RIGGED");
        } else if (res === "need_weight") {
          g.hints.show("note.wellNeedWeight", 4);
        } else if (res === "need_hook") {
          g.hints.show("note.wellNeedHook", 4);
        } else {
          g.hints.show("note.wellNeedBoth", 4);
        }
        return;
      }

      const lampOpen = this.vigil.lamp.state === "open";
      const pullRes = this.well.pull(lampOpen);
      if (pullRes === "rising") {
        this.wellDripTimer = 4.5;
        this.villageAudio?.play("wellCreak", this.wellPos, 0.9);
        this.villageAudio?.play("wellSplash", this.wellPos, 0.8);
        this.say("E1-V16-WELL-RISING");
      } else if (pullRes === "tug_started") {
        this.wellTugInitial = this.well.tugRemaining;
        this.wellShaftBreathTimer = 1.65;
        this.villageAudio?.triggerVacuum(4.8, 0.1);
        this.villageAudio?.play("wellTug", this.wellPos, 0.95);
        this.callbacks.onWellTugStart?.(this.wellPos);
        this.say("E1-V17-WELL-TUG", { interrupt: true, delaySeconds: 1.15 });
      } else if (pullRes === "yanked_back") {
        this.wellTugInitial = Math.max(3.2, this.well.tugRemaining);
        this.wellShaftBreathTimer = 1.65;
        this.villageAudio?.play("wellTug", this.wellPos, 0.95, 0.86);
        this.callbacks.onWellTugFailed?.(this.wellPos);
        this.say("E1-V18-WELL-YANKED", { interrupt: true, delaySeconds: 1.35 });
      } else if (pullRes === "hauled") {
        g.flags.set("ep1.puzzle.well.hauled", true);
        this.recordSketchbookEntry("SB-C1b");
        this.wellDripTimer = 14;
        if (this.wellRig) {
          this.wellRig.pickup.isPickable = false;
          this.wellRig.pickup.setEnabled(false);
          this.wellRig.wetHairNode.setEnabled(true);
        }
        g.interaction.remove("interact_village_well");
        if (this.wellPendulumNode && !g.flags.get("ep1.pickup.interact_well_pendulum", false)) {
          this.wellPendulumNode.setEnabled(true);
          g.interaction.add("interact_well_pendulum", this.wellPendulumNode);
        }
        if (this.wellWaterBowlNode && !g.flags.get("ep1.pickup.interact_well_water_bowl", false)) {
          this.wellWaterBowlNode.setEnabled(true);
          g.interaction.add("interact_well_water_bowl", this.wellWaterBowlNode);
        }
        this.villageAudio?.play("wellSplash", this.wellPos, 0.92);
        this.villageAudio?.play("lockOpen", this.wellPos, 0.72);
        this.say("E1-V20-WELL-HAULED", { delaySeconds: 0.85 });
        this.say("E1-CH-WELL-WHISPER", {
          position: new Vector3(-9.5, 0.25, 33.0),
          volume: 0.88,
        });
        void this.saveProgress();
      }
      return;
    }

    if (id === "interact_well_pendulum") {
      g.flags.set("ep1.pickup.interact_well_pendulum", true);
      g.inventory.add("clock_pendulum");
      this.hidePickup(id);
      this.villageAudio?.play("lockOpen", this.wellPos, 0.74);
      g.hints.show("note.wellPendulumTaken", 4);
      this.checkWellCollectionComplete();
      return;
    }

    if (id === "interact_well_water_bowl") {
      g.flags.set("ep1.pickup.interact_well_water_bowl", true);
      g.inventory.add("well_water");
      this.hidePickup(id);
      this.villageAudio?.play("shrinePlace", this.wellPos, 0.75, 0.92);
      this.villageAudio?.play("wellSplash", this.wellPos, 0.45, 1.32);
      g.hints.show("note.wellWaterTaken", 4);
      this.checkWellCollectionComplete();
      return;
    }

    // ---- Puzzle 3: Torn Betel Half & Ward Offerings / Stations
    if (id === "interact_torn_drawing") {
      g.flags.set("ep1.pickup.interact_torn_drawing", true);
      g.flags.set("ep1.betel.tornHalfFound", true);
      g.inventory.add("torn_drawing_half");
      this.hidePickup(id);
      this.villageAudio?.play("shrinePlace", g.camera.globalPosition, 0.6);
      if (g.flags.get("ep1.betel.done", false)) g.hints.show("note.tornDrawingLate", 5);
      else this.say("E1-V21-TORN-DRAWING");
      void this.saveProgress();
      return;
    }

    if (id === "interact_sacred_thread_pickup") {
      g.flags.set("ep1.pickup.interact_sacred_thread_pickup", true);
      g.inventory.add("sacred_thread");
      this.hidePickup(id);
      this.villageAudio?.play("shrinePlace", g.camera.globalPosition, 0.55);
      this.say("E1-V22-THREAD");
      void this.saveProgress();
      return;
    }

    if (id === "interact_ward_marigold_pickup") {
      g.flags.set("ep1.pickup.interact_ward_marigold_pickup", true);
      g.inventory.add("ward_marigold");
      this.hidePickup(id);
      this.villageAudio?.play("shrinePlace", g.camera.globalPosition, 0.55);
      this.say("E1-V23-MARIGOLD");
      void this.saveProgress();
      return;
    }

    if (id === "interact_ward_guide_note") {
      const firstRead = !g.flags.get("ep1.clue.wardGuideRead", false);
      if (firstRead) {
        g.flags.set("ep1.clue.wardGuideRead", true);
        const written = new Set([
          ...g.flags.get("sketchbook.written", "").split(",").filter(Boolean),
          ...(g.sketchbook?.written ?? []),
          "SB-W1",
        ]);
        g.flags.set("sketchbook.written", [...written].join(","));
        void this.saveProgress();
      }
      this.villageAudio?.play("shrinePlace", g.camera.globalPosition, 0.45);
      this.enterModal((done) => {
        this.wardGuideReader.show(0, () => {
          done();
          if (firstRead) {
            if (g.sketchbook && !g.sketchbook.written.has("SB-W1")) {
              g.sketchbook.restore(["SB-W1"]);
            }
            g.hints.show("note.wardGuideRead", 5.5);
          }
        });
      });
      return;
    }

    if (id.startsWith("interact_ward_")) {
      const stationId = id.replace("interact_ward_", "") as WardStationId;
      if (g.flags.get(`ep1.puzzle.ward.${stationId}`, false)) {
        return;
      }
      const spec = WARD_STATIONS.find((s) => s.id === stationId);
      if (!spec) return;
      const available = (
        ["well_water", "sacred_thread", "ward_marigold"] as WardOfferingId[]
      ).filter((item) => g.inventory.has(item));
      const stPos = new Vector3(
        spec.position[0],
        this.groundAt(spec.position[0], spec.position[1]),
        spec.position[1],
      );

      this.enterModal((done) => {
        let postClose: (() => void) | null = null;
        this.ui.openWardStation({
          stationId,
          availableOfferings: available,
          solvedCount: solvedWardCount(g.flags),
          onSelectSound: () => this.villageAudio?.play("lockClick", g.camera.globalPosition, 0.55),
          onCommit: (offering, incense) => {
            const verdict = checkWardStation(stationId, offering, incense);
            if (verdict !== "correct") {
              const lineId: VillageLineId =
                verdict === "wrong_incense"
                  ? "E1-V25-WARD-WRONG-INCENSE"
                  : "E1-V26-WARD-WRONG-OFFERING";
              postClose = () => {
                this.callbacks.onWardMistake?.(stPos, stationId);
                this.say(lineId, { interrupt: true });
              };
              return {
                ok: false,
                closeAfter: true,
                message: t(
                  verdict === "wrong_incense"
                    ? "puzzle.ward.wrongIncense"
                    : "puzzle.ward.wrongOffering",
                ),
              };
            }
            g.inventory.remove(offering);
            g.flags.set(`ep1.puzzle.ward.${stationId}`, true);
            g.interaction.remove(`interact_ward_${stationId}`);
            const total = solvedWardCount(g.flags);
            if (total >= WARD_STATIONS.length) {
              g.flags.set("ep1.clue.stupaTime", true);
            }
            const announceSolved = () => {
              if (total >= WARD_STATIONS.length) {
                this.villageAudio?.play("clockChime", stPos, 0.72);
                this.callbacks.onMilestoneClock?.("00:30", "The Three Shrines");
                this.say("E1-V29-WARD-ALL");
              } else {
                this.say(total === 1 ? "E1-V27-WARD-1" : "E1-V28-WARD-2");
              }
            };
            postClose = () => {
              this.villageAudio?.play("shrinePlace", stPos, 0.88);
              announceSolved();
            };
            void this.saveProgress();
            return { ok: true, message: t("puzzle.ward.holds") };
          },
          onClose: () => {
            done();
            // Fire world haunt / chime / voice the exact moment the modal closes into 3D view.
            postClose?.();
          },
        });
      });
      return;
    }

    // ---- Puzzle 4: Stopped 20:12 Hall Pendulum Clock
    if (id === "interact_hall_clock") {
      if (g.flags.get("ep1.puzzle.clock.solved", false)) {
        return;
      }
      if (!g.flags.get("ep1.puzzle.clock.pendulumFitted", false)) {
        if (!g.inventory.has("clock_pendulum")) {
          g.hints.show("note.clockNeedPendulum", 4);
          this.say("E1-V31-CLOCK-NO-PENDULUM", { cooldownSeconds: 6, yieldIfActive: true });
          return;
        }
        g.inventory.remove("clock_pendulum");
        g.flags.set("ep1.puzzle.clock.pendulumFitted", true);
        this.villageAudio?.play("lockOpen", this.clockPos, 0.8);
        this.villageAudio?.play("clockTick", this.clockPos, 0.8);
        this.say("E1-V32-CLOCK-FITTED");
        void this.saveProgress();
        return;
      }

      const clues = [
        g.flags.get(CHANTHOU_FLAGS.yaymeyBoxOpened, false) ? t("puzzle.clock.tallyClue") : null,
        g.flags.get("ep1.clue.motoLedger", false) ? t("puzzle.clock.ledgerClue") : null,
        g.flags.get("ep1.clue.stupaTime", false) ? t("puzzle.clock.stupaClue") : null,
        t("puzzle.clock.stoppedClue"),
      ].filter((v): v is string => v !== null);

      this.enterModal((done) => {
        const near = () => g.camera.globalPosition;
        let outcome: "none" | "cursed" | "solved" = "none";
        this.clockScreen = new HallClockScreen(g.scene.getEngine(), {
          ...this.clockTime,
          clues,
          wall: g.scene.getMaterialByName(HALL_BOARDS) as PBRMaterial | null,
          show: (scene) => g.showCloseUp(scene),
          onTick: () => this.villageAudio?.play("clockTick", near(), 0.75),
          onStrike: (hour, minute) => {
            const verdict = checkClockDial(hour, minute);
            if (verdict === "cursed") {
              outcome = "cursed";
              this.villageAudio?.play("clockChimeLow", this.clockPos, 0.92);
              return { then: "dark", message: t("puzzle.clock.cursed") };
            }
            if (verdict === "wrong") {
              this.villageAudio?.play("woodCreak", this.clockPos, 0.72);
              return { then: "stay", message: t("puzzle.clock.slips") };
            }
            outcome = "solved";
            this.villageAudio?.play("clockChime", this.clockPos, 0.88);
            this.villageAudio?.play("lockOpen", this.clockPos, 0.82);
            return { then: "done", message: t("puzzle.clock.opens") };
          },
          onClose: (hour, minute) => {
            this.clockScreen = null;
            // The clock on the wall keeps the time she left it at.
            this.clockTime = { hour, minute };
            this.poseHallClock();
            done();
            // Fire world blackout / haunt / objective transition right as Sora steps back into the hall.
            if (outcome === "cursed") {
              this.callbacks.onClockCursed?.(this.clockPos);
              this.say("E1-V33-CLOCK-CURSED", { interrupt: true, delaySeconds: 1.35 });
            } else if (outcome === "solved") {
              g.flags.set("ep1.puzzle.clock.solved", true);
              // Vuthy: Dad always hid his study key in the hall clock.
              if (!g.inventory.has("sok_study_key") && !g.flags.get("ep1.sok.unlocked", false)) {
                g.inventory.add("sok_study_key");
              }
              this.callbacks.onMilestoneClock?.("01:00", "The First Night Watch");
              this.say("E1-V34-CLOCK-OPEN");
              void this.saveProgress();
            }
          },
        });
      });
    }
  }

  private recordSketchbookEntry(id: string): void {
    const g = this.game;
    const written = new Set([
      ...g.flags.get("sketchbook.written", "").split(",").filter(Boolean),
      ...(g.sketchbook?.written ?? []),
      id,
    ]);
    g.flags.set("sketchbook.written", [...written].join(","));
    if (g.sketchbook && !g.sketchbook.written.has(id)) {
      g.sketchbook.restore([id]);
    }
  }

  private checkWellCollectionComplete(): void {
    const g = this.game;
    const gotPendulum =
      g.flags.get("ep1.pickup.interact_well_pendulum", false) || g.inventory.has("clock_pendulum");
    const gotWater =
      g.flags.get("ep1.pickup.interact_well_water_bowl", false) || g.inventory.has("well_water");
    if (gotPendulum && gotWater && !g.flags.get("ep1.puzzle.well.complete", false)) {
      g.flags.set("ep1.puzzle.well.complete", true);
      this.callbacks.onMilestoneClock?.("00:00", "Midnight");
    }
    void this.saveProgress();
  }

  private say(id: VillageLineId, options?: VillageSayOptions): void {
    if (this.voice) {
      void this.voice.say(id, options);
      return;
    }
    const line = VILLAGE_DIALOGUE[id];
    const speaker = villageSpeakerName(line.speaker, language);
    const text = language === "km" ? line.km : line.text;
    void this.game.subtitles.say(speaker, text, line.seconds);
  }

  private hidePickup(id: string): void {
    this.game.interaction.remove(id);
    const node = this.nodes.find((n) => n.name === id);
    node?.setEnabled(false);
  }

  /**
   * Re-syncs all 4 village puzzles, pickups, physics colliders, modals, and spatial radio audio
   * to `game.flags` after an in-place checkpoint rollback (prevents pickup soft-locks and audio leaks).
   */
  resetForRetry(): void {
    const g = this.game;
    const flags = g.flags;

    // 1. Close any open modal & clear transient timers
    this.ui.close();
    this.wardGuideReader.close(true);
    this.lockScreen?.close();
    this.lockScreen = null;
    this.clockScreen?.close();
    this.clockScreen = null;
    this.radioKnockTimer = -1;
    this.radioKnocksLeft = 0;
    this.radioKnocksPaused = 0;
    this.pendingBarberSpeech = null;
    this.barberSpeechDelay = -1;
    this.wellDripTimer = 0;
    this.wellShaftBreathTimer = 0;
    this.wellDread.reset();
    this.gateDigits = [0, 0, 0];

    const syncInteract = (id: string, visible: boolean) => {
      const node = this.propRoots.get(id);
      if (!node) return;
      node.setEnabled(visible);
      g.interaction.remove(id);
      if (visible) g.interaction.add(id, node);
    };

    // 2. Sealed Compound Gate & Side Fence Ward
    const gateOpen = flags.get("ep1.puzzle.gate.open", false);
    this.gateOpenAnim = gateOpen ? 1 : 0;
    if (this.gateRig) {
      this.gateRig.lockGroup.setEnabled(!gateOpen);
      this.gateRig.pickup.setEnabled(!gateOpen);
      this.gateRig.leftLeaf.rotation.y = gateOpen ? -1.18 : 0;
      this.gateRig.rightLeaf.rotation.y = gateOpen ? 1.02 : 0;
    }
    const gateNode = this.propRoots.get("interact_village_gate_lock");
    g.interaction.remove("interact_village_gate_lock");
    if (!gateOpen && gateNode) g.interaction.add("interact_village_gate_lock", gateNode);
    if (gateOpen && this.gateCollider) {
      this.removeCollider(this.gateCollider);
      this.gateCollider = null;
    } else if (!gateOpen && !this.gateCollider && g.scene.getPhysicsEngine()) {
      const [gx, gz] = PUZZLE_SPOTS.gate;
      const gy = this.groundAt(gx, gz);
      this.gateCollider = this.addStaticCollider(
        "col_village_gate_bar",
        new Vector3(gx, gy + 1.1, gz),
        new Vector3(3.8, 2.4, 0.55),
      );
    }

    const sideOpen = flags.get("ep1.puzzle.sideFence.open", false);
    this.sideFenceGust = 0;
    syncInteract("interact_side_fence_ward", !sideOpen);
    if (sideOpen && this.sideFenceCollider) {
      this.removeCollider(this.sideFenceCollider);
      this.sideFenceCollider = null;
    } else if (!sideOpen && !this.sideFenceCollider && g.scene.getPhysicsEngine()) {
      const [fx, fz] = PUZZLE_SPOTS.sideFence;
      const fy = this.groundAt(fx, fz);
      this.sideFenceCollider = this.addStaticCollider(
        "col_side_fence_ward",
        new Vector3(fx, fy + 1.1, fz),
        new Vector3(1.6, 2.4, 0.45),
      );
    }

    // 3. Barber radio static audio & dial light
    const radioOff = flags.get("ep1.puzzle.barberRadioOff", false);
    if (radioOff) {
      this.barberRadioSound?.stop();
      if (this.barberRadioRig) {
        this.barberRadioRig.dialLight.intensity = 0;
        this.barberRadioRig.dialMat.emissiveColor.set(0.05, 0.04, 0.03);
      }
    } else {
      if (this.barberRadioRig) {
        this.barberRadioRig.dialLight.intensity = 1;
        this.barberRadioRig.dialMat.emissiveColor.set(0.85, 0.52, 0.16);
      }
      if (this.barberRadioSound) {
        this.barberRadioSound.play();
      } else if (this.villageAudio) {
        void this.villageAudio
          .createSpatialLoop(
            "village_barber_radio",
            "amb_ep1_village_radio",
            this.barberRadioPos,
            "sfx",
            { distanceModel: "linear", minDistance: 1.4, maxDistance: 9.5, volume: 0.13 },
          )
          .then((snd) => {
            if (this.game.scene.isDisposed) {
              snd?.dispose();
              return;
            }
            this.barberRadioSound = snd;
            if (!this.game.flags.get("ep1.puzzle.barberRadioOff", false)) snd?.play();
          });
      }
    }

    // 4. Brick Village Well & rim rewards
    this.well.restore(flags);
    const wellHauled =
      flags.get("ep1.puzzle.well.hauled", false) || flags.get("ep1.puzzle.well.complete", false);
    const wellDone = flags.get("ep1.puzzle.well.complete", false);
    this.wellSweepAngle = wellHauled ? 1 : 0;
    if (this.wellRig) {
      this.wellRig.pickup.isPickable = !wellHauled;
      this.wellRig.pickup.setEnabled(!wellHauled);
      this.wellRig.wetHairNode.setEnabled(wellHauled);
      this.wellRig.attachedWeightNode.setEnabled(this.well.hasWeight);
      this.wellRig.attachedHookNode.setEnabled(this.well.hasHook);
    }
    const wellNode = this.propRoots.get("interact_village_well");
    g.interaction.remove("interact_village_well");
    if (!wellHauled && wellNode) g.interaction.add("interact_village_well", wellNode);

    syncInteract(
      "interact_well_pendulum",
      wellHauled && !wellDone && !flags.get("ep1.pickup.interact_well_pendulum", false),
    );
    syncInteract(
      "interact_well_water_bowl",
      wellHauled && !wellDone && !flags.get("ep1.pickup.interact_well_water_bowl", false),
    );

    // 5. Standalone village pickups
    for (const id of [
      "interact_well_weight",
      "interact_well_hook",
      "interact_torn_drawing",
      "interact_sacred_thread_pickup",
      "interact_ward_marigold_pickup",
    ]) {
      syncInteract(id, !flags.get(`ep1.pickup.${id}`, false));
    }

    // 6. Three ancestral ward stations
    for (const st of WARD_STATIONS) {
      const solved = flags.get(`ep1.puzzle.ward.${st.id}`, false);
      const vis = this.stationVisuals.get(st.id);
      if (vis) {
        vis.flameMesh.setEnabled(solved);
        vis.solvedGroup.setEnabled(solved);
        vis.light.intensity = solved ? 0.8 : 0;
      }
      const id = `interact_ward_${st.id}`;
      const node = this.propRoots.get(id);
      g.interaction.remove(id);
      if (!solved && node) g.interaction.add(id, node);
    }

    // 7. Stopped Hall Pendulum Clock
    const clockSolved = flags.get("ep1.puzzle.clock.solved", false);
    const pendulumFitted = flags.get("ep1.puzzle.clock.pendulumFitted", false);
    this.clockTime = clockSolved ? { ...CLOCK_TARGET } : { hour: 20, minute: 12 };
    this.poseHallClock();
    this.hallClock?.pendulum.setEnabled(pendulumFitted);
  }

  private playSideFenceSnap(at: Vector3): void {
    const audio = this.game.audio;
    if (!audio) return;
    if (this.fenceSnapSound) {
      this.fenceSnapSound.spatial.position = at.clone();
      this.fenceSnapSound.play();
      return;
    }
    const rate = audio.context.sampleRate;
    const buf = audio.buffer(branchSnap(rate, seededRandom(1077)), rate);
    void audio
      .spatialSound("village_fence_cord_snap", buf, "sfx", at, {
        minDistance: 2.0,
        maxDistance: 16,
        volume: 0.88,
      })
      .then((snd) => {
        if (this.game.scene.isDisposed) {
          snd.dispose();
          return;
        }
        this.fenceSnapSound = snd;
        snd.play();
      });
  }

  dispose(): void {
    this.ui.dispose();
    this.wardGuideReader.dispose();
    this.lockScreen?.close();
    this.clockScreen?.close();
    this.barberRadioSound?.stop();
    this.shopBuzzSound?.stop();
    this.fenceSnapSound?.dispose();
    this.barberRadioRig?.dialLight.dispose();
    for (const c of this.colliders) this.removeCollider(c);
    for (const entry of this.stationVisuals.values()) entry.light.dispose();
    this.wellAbyss?.dispose();
    for (const n of this.nodes) n.dispose();
    this.models.dispose();
  }
}
