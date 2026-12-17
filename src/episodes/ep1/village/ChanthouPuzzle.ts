import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Ray } from "@babylonjs/core/Culling/ray";
import type { PhysicsAggregate } from "@babylonjs/core/Physics/v2/physicsAggregate";
import type { Game } from "@/core/Game";
import { addStaticBox } from "@/core/physics";
import { seededRandom } from "@/audio/synth";
import { language, t } from "@/data/strings";
import type { Vigil } from "../act1/Vigil";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import {
  atticCollarTurn,
  loomBeaterClack,
  shutterWetKnock,
  silkWebSnap,
  wellAppeasementSigh,
} from "../audio/chanthouSounds";
import { Preay } from "../entities/Preay";
import { DocumentReader } from "@/ui/html/DocumentReader";
import { ResolutionView } from "@/ui/html/ResolutionView";
import {
  CHANTHOU_SPOTS,
  ChanthouPuzzleProgress,
  FUNERAL_SLIP_DOC,
  HOUSEHOLD_TALLY_DOC,
  SHRINE_OFFERING_SLIP_DOC,
  TAILOR_SLIP_DOC,
  WELL_NAME_CHOICES,
} from "../data/chanthouPuzzle";
import { inFuneralRoom } from "../data/funeral";
import { loadHutComb, makeLyingComb } from "./hutComb";
import { VILLAGE_DIALOGUE, villageSpeakerName, type VillageLineId } from "../data/villageDialogue";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";
import { wetFootprintMaterial } from "./wetMarks";

type FoleyKind = "loomClack" | "silkSnap" | "shutterKnock" | "collarTurn" | "wellSigh";

/** Bounding box of a mesh (including children) in world coordinates. */
function worldBounds(node: AbstractMesh | TransformNode): {
  min: Vector3;
  max: Vector3;
  center: Vector3;
} | null {
  node.computeWorldMatrix(true);
  const meshes =
    node instanceof Mesh ? [node, ...node.getChildMeshes(false)] : node.getChildMeshes(false);
  if (meshes.length === 0) return null;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (const m of meshes) {
    if (m.getTotalVertices() === 0) continue;
    m.computeWorldMatrix(true);
    m.refreshBoundingInfo({});
    const bb = m.getBoundingInfo().boundingBox;
    minX = Math.min(minX, bb.minimumWorld.x);
    minY = Math.min(minY, bb.minimumWorld.y);
    minZ = Math.min(minZ, bb.minimumWorld.z);
    maxX = Math.max(maxX, bb.maximumWorld.x);
    maxY = Math.max(maxY, bb.maximumWorld.y);
    maxZ = Math.max(maxZ, bb.maximumWorld.z);
  }
  if (!Number.isFinite(minX)) return null;
  const min = new Vector3(minX, minY, minZ);
  const max = new Vector3(maxX, maxY, maxZ);
  return { min, max, center: min.add(max).scale(0.5) };
}

/**
 * Builds a single continuous arched Khmer wooden comb spine (smooth crescent profile)
 * matching our realistic satchel inspect model.
 */
function buildArchedCombSpine(name: string, scene: Game["scene"], mat: PBRMaterial): Mesh {
  const segs = 16;
  const span = 0.112;
  const depth = 0.014;
  const thick = 0.0065;
  const arch = 0.011;
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = (t - 0.5) * span;
    const uNorm = (t - 0.5) * 2;
    const zBack = depth * 0.5 + arch * (1 - uNorm * uNorm);
    const zFront = -depth * 0.5 + 0.002 * (1 - uNorm * uNorm);
    const yHalf = thick * 0.5 * (1 - 0.2 * uNorm * uNorm);
    positions.push(x, yHalf, zFront, x, yHalf, zBack, x, -yHalf, zBack, x, -yHalf, zFront);
    uvs.push(t, 0, t, 0.5, t, 1, t, 0.5);
  }

  for (let i = 0; i < segs; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    for (let s = 0; s < 4; s++) {
      const sNext = (s + 1) % 4;
      indices.push(a + s, b + s, b + sNext, a + s, b + sNext, a + sNext);
    }
  }
  indices.push(0, 3, 2, 0, 2, 1);
  const last = segs * 4;
  indices.push(last, last + 1, last + 2, last, last + 2, last + 3);

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.applyToMesh(mesh);
  mesh.material = mat;
  return mesh;
}

/**
 * Sculpted hand-dressed Angkorian laterite step slab with organically chipped & bevelled corners
 * (eliminates sharp CG box edges on the wellside memorial stone).
 */
function buildChippedLateriteSlab(
  name: string,
  width: number,
  height: number,
  depth: number,
  scene: Game["scene"],
  mat: PBRMaterial,
): Mesh {
  const segX = 12;
  const segZ = 10;
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];

  // Two stacked perimeter grids (bottom skirt y=0, bevelled chipped upper face y=height)
  const ring = (x: number, z: number) => {
    const nx = x / hw;
    const nz = z / hd;
    const edge = Math.max(Math.abs(nx), Math.abs(nz));
    const chip = Math.sin(nx * 9.3 + nz * 4.7) * 0.004 + Math.cos(nx * 14.1 - nz * 11.2) * 0.0025;
    const bevel = Math.max(0, edge - 0.82) / 0.18;
    return {
      yTop: height - bevel * bevel * 0.014 + chip * (0.4 + 0.6 * bevel),
      xOff: chip * 0.9 * nx,
      zOff: chip * 0.9 * nz,
    };
  };

  // Top face grid
  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const z = (vz - 0.5) * depth;
    for (let ix = 0; ix <= segX; ix++) {
      const ux = ix / segX;
      const x = (ux - 0.5) * width;
      const r = ring(x, z);
      positions.push(x + r.xOff, r.yTop, z + r.zOff);
      uvs.push(ux, vz);
    }
  }
  const stride = segX + 1;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // Upward (+Y) left-handed Babylon winding so the top stone surface faces up!
      indices.push(a, b, c, b, d, c);
    }
  }

  // Outer vertical rock skirt around perimeter down to y = -0.015 (grounded deep in mud)
  const perim: [number, number][] = [];
  for (let ix = 0; ix <= segX; ix++) perim.push([ix, 0]);
  for (let iz = 1; iz <= segZ; iz++) perim.push([segX, iz]);
  for (let ix = segX - 1; ix >= 0; ix--) perim.push([ix, segZ]);
  for (let iz = segZ - 1; iz >= 0; iz--) perim.push([0, iz]);

  const skirtStart = positions.length / 3;
  for (let p = 0; p < perim.length; p++) {
    const [ix, iz] = perim[p];
    const ux = ix / segX;
    const vz = iz / segZ;
    const x = (ux - 0.5) * width;
    const z = (vz - 0.5) * depth;
    const r = ring(x, z);
    const uP = p / perim.length;
    // Upper edge vertex + slightly flared earthy bottom vertex
    positions.push(x + r.xOff, r.yTop, z + r.zOff);
    uvs.push(uP * 3, 0.25);
    positions.push((x + r.xOff) * 1.04, -0.018, (z + r.zOff) * 1.04);
    uvs.push(uP * 3, 0);
  }
  for (let p = 0; p < perim.length - 1; p++) {
    const a = skirtStart + p * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, c, b, d);
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.applyToMesh(mesh);
  mesh.material = mat;
  mesh.receiveShadows = true;
  return mesh;
}

/**
 * Expanded Episode 1 Chanthou mystery, multi-room puzzle & grounded haunted scenes/obstacles:
 *   1. Roadside Salon/Tailor (Shop 7): 1920 alteration slip («ច») + brass thimble/spool + Self-Running Singer Treadle haunt
 *   2. Downstairs Funeral Room (beside Uncle Sok's coffin): carved teak tray, damp white silk sash,
 *      half-burnt 1920 funeral slip («ចាន់…`), Yay Mey's brass key, wet bare footprints & coffin-side apparition
 *   3. Upstairs Loom Room: carved rosewood shuttle, Khmer loom beater clack haunt, snagged silk warp bar + bobbin
 *      blocking the attic stairs & Preay apparition atop the dark stair landing
 *   4. Yay Mey's Room: antique oxblood lacquer box (1920 record book + 01:12 drowning hour, oil & matches)
 *      + shuddering door, wet shutter knocks & Preay peering between the window bars
 *   5. Attic: frayed 1920 silk collar hem stitched «…ធូ» + silver lotus hairpin, her comb on the camphor chest
 *      + turning collar & Rafter Stalker lamp-off freeze obstacle -> discovers "Chanthou" (ចាន់ធូ)
 *   6. Brick Village Well curb (Pre-Dawn): lay sash + hairpin/comb on banana leaf, light 1 incense stick,
 *      speak her true name "Chanthou" -> voiced farewell cutscene dissolving peacefully into morning mist!
 */
export class ChanthouPuzzle {
  readonly progress: ChanthouPuzzleProgress;
  private readonly root: TransformNode;
  private readonly textures: Texture[] = [];
  private readonly dynTextures: DynamicTexture[] = [];
  private readonly materials: PBRMaterial[] = [];
  private readonly foleyBuffers = new Map<FoleyKind, AudioBuffer>();
  private readonly liveSounds = new Set<StaticSound>();
  private readonly rand = seededRandom(1920_0812);
  private readonly tailorReader = new DocumentReader(TAILOR_SLIP_DOC, {
    en: "Tailor’s Receipt · 1920",
    km: "បង្កាន់ដៃហាងកាត់ដេរ · ១៩២០",
  });
  private readonly funeralSlipReader = new DocumentReader(FUNERAL_SLIP_DOC, {
    en: "Half-Burnt Funeral Slip · 1920",
    km: "ក្រដាសបុណ្យសពឆេះមួយចំហៀង · ១៩២០",
  });
  /** Her red box: the diary, then the burnt plea folded inside it. */
  private readonly tallyReader = new DocumentReader(
    [...HOUSEHOLD_TALLY_DOC, ...SHRINE_OFFERING_SLIP_DOC],
    {
      en: "Yay Mey’s Red Box · 1920–1931",
      km: "ប្រអប់ក្រហមរបស់យាយម៉ី · ១៩២០–១៩៣១",
    },
  );
  private readonly ritualView = new ResolutionView(t("well.ritual.label"));
  private activeReader: DocumentReader | null = null;
  private ritualModalOpen = false;
  private wellFarewellActive = false;
  private wellFarewellFading = false;
  private wellFarewellFadeT = 0;
  private wellApparitionPresence = 0;
  private wellAscendMotes: {
    mesh: Mesh;
    mat: PBRMaterial;
    angle: number;
    radius: number;
    speed: number;
    baseY: number;
    phase: number;
  }[] = [];

  // Shared single 3D Preay apparition (reused cleanly for Funeral Room glimpse, Loom stair, Yay Mey window, Attic & Well)
  private apparition: Preay | null = null;
  private ghostKey: PointLight | null = null;
  private ghostRim: PointLight | null = null;

  // 1. Shop 7 Tailor 1920 alteration slip pickup (all shop haunts removed)
  private tailorNode: TransformNode | null = null;
  private tailorInteractMeshes: AbstractMesh[] = [];
  private tailorGlowMeshes: AbstractMesh[] = [];

  // 2. Downstairs Funeral Room beside Uncle Sok's coffin: carved tray, wet silk sash, half-burnt slip («ចាន់…») & brass key
  private washSashNode: TransformNode | null = null;
  private funeralBundleShown = false;
  private washInteractMeshes: AbstractMesh[] = [];
  private washGlowMeshes: AbstractMesh[] = [];
  private washFootprints: Mesh[] = [];
  private funeralPos = new Vector3(...CHANTHOU_SPOTS.funeralBundle);
  private washStepTimer = 1.05;
  private washPrintShown = 0;
  private washGlimpsePending = false;
  private washGlimpseCueTimer = 0;
  private washGlimpsePlayed = false;
  private washGlimpseTimer = 0;

  // 3. Loom Room shuttle + haunted red-string attic stair barrier + real Preay top-of-stairs glimpse
  private loomWebRoot: TransformNode | null = null;
  private loomWebInteractMeshes: AbstractMesh[] = [];
  private loomWebGlowMeshes: AbstractMesh[] = [];
  private loomWebColliderPos: Vector3 | null = null;
  private loomWebColliderMesh: Mesh | null = null;
  private loomWebBody: PhysicsAggregate | null = null;
  private loomWebSwayNodes: {
    node: TransformNode;
    baseRotX: number;
    baseRotY: number;
    baseRotZ: number;
    phase: number;
    amp: number;
  }[] = [];
  private loomWebTime = 0;
  private loomClackPlayed = false;
  private loomClackTimer = 0;
  private loomStairGhostPending = false;
  private loomStairGhostWait = 0;
  private loomStairGhostTimer = 0;
  private loomStairGhostPlaced = false;
  private loomStairStepped = false;

  // 4. Yay Mey's Room locked lacquer box + Breaking the Silence window haunt
  private yaymeyLidPivot: TransformNode | null = null;
  private yaymeyPadlock: TransformNode | null = null;
  private yaymeyLidAngle = 0;
  private yaymeyDoorMesh: AbstractMesh | null = null;
  private yaymeyDoorBasePos: Vector3 | null = null;
  private yaymeyHauntTimer = 0;
  private yaymeyHauntActive = false;
  private yaymeyKnockPlayed = false;
  private yaymeyWindowSeenAt = -1;
  private yaymeyWindowKnockNext = 0;

  // 5. Attic dressmaker's form + turning collar/tag + Rafter Stalker freeze obstacle
  private atticDummyNode: TransformNode | null = null;
  private atticHairpinNode: TransformNode | null = null;
  private atticCombNode: TransformNode | null = null;
  private atticCombMeshes: AbstractMesh[] = [];
  private atticDummyTurned = false;
  private atticHauntArmed = false;
  private atticHauntWait = 0;
  private atticHauntActive = false;
  private atticHauntProgress = 0;
  private atticStepTimer = 0;
  private atticExposedAccum = 0;
  private atticPausedListen = false;
  private atticLastPlayerPos = new Vector3();

  // 6. Brick Well Curb Memorial + deep shaft splashes + Silent Appeasement Apparition
  private wellSolvedGroup: TransformNode | null = null;
  private wellSlabMesh: Mesh | null = null;
  private wellSmokeRibbons: { mesh: Mesh; baseX: number; baseZ: number; phase: number }[] = [];
  private wellEmberLight: PointLight | null = null;
  private wellSmokeTime = 0;
  private wellSplashCooldown = 4.0;
  private wellApparitionTimer = 0;
  private wellApparitionActive = false;

  private wasChillingWick = false;
  private readonly pendingEntries: string[] = [];
  private serial = 0;

  constructor(
    private readonly game: Game,
    private readonly vigil: Vigil,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly saveProgress: () => Promise<unknown>,
    private readonly villageAudio: VillageAudio | null = null,
    private readonly lights: VillageLights | null = null,
    preayAsset: AssetContainer | null = null,
    private readonly voice: VillageVoice | null = null,
  ) {
    this.progress = new ChanthouPuzzleProgress(game.flags, game.inventory);
    this.root = new TransformNode("chanthou_puzzle_root", game.scene);

    if (preayAsset) {
      this.initApparition(preayAsset);
    }

    this.buildTailorSlipProp();
    this.buildFuneralRoomBundle();
    this.buildLoomShuttle();
    this.buildLoomWebObstacle();
    this.buildYayMeyLacquerBox();
    this.buildAtticProps();
    this.buildWellMemorial();

    game.bus.on("interact:focus", ({ id }) => {
      if (!this.handsFree) return;
      this.onFocus(id);
    });
    game.bus.on("interact:use", ({ id }) => {
      if (!this.handsFree) return;
      this.onUse(id);
    });
  }

  get modalOpen(): boolean {
    return this.activeReader !== null || this.ritualModalOpen;
  }

  /** True once the wellside memorial has been laid and Chanthou's voiced farewell cutscene has finished. */
  get preDawnApparitionDone(): boolean {
    return this.progress.appeased && !this.wellApparitionActive && !this.wellFarewellActive;
  }

  /** Ends all hostile scares immediately when the First Seal breaks, leaving the quiet Pre-Dawn memorial intact. */
  stopHostileHaunts(): void {
    this.washGlimpseTimer = 0;
    this.loomClackTimer = 0;
    this.loomStairGhostTimer = 0;
    this.yaymeyHauntActive = false;
    this.atticHauntArmed = false;
    this.atticHauntActive = false;
    if (!this.wellApparitionActive && !this.wellFarewellActive) {
      this.apparition?.setPresence(0);
      if (this.ghostKey) this.ghostKey.intensity = 0;
      if (this.ghostRim) this.ghostRim.intensity = 0;
    }
    if (this.lights && this.wasChillingWick) {
      this.lights.wick = 1;
      this.wasChillingWick = false;
    }
  }

  /** Silences every reader, Foley sound, light, and apparition cleanly before 5:30 AM Golden Dawn. */
  stopForDawn(): void {
    if (this.activeReader) {
      this.activeReader.close();
      this.activeReader = null;
      this.game.cutscene = false;
      this.game.gated.holdStill = false;
      this.game.gated.holdLook = false;
    }
    if (this.ritualModalOpen) {
      this.ritualView.hide();
      this.ritualModalOpen = false;
    }
    this.wellFarewellActive = false;
    this.wellFarewellFading = false;
    this.clearWellAscendMotes();
    for (const s of this.liveSounds) {
      s.stop();
      s.dispose();
    }
    this.liveSounds.clear();
    this.wellApparitionActive = false;
    this.wellApparitionTimer = 0;
    this.stopHostileHaunts();
    this.apparition?.setPresence(0);
    if (this.ghostKey) this.ghostKey.intensity = 0;
    if (this.ghostRim) this.ghostRim.intensity = 0;
  }

  private get handsFree(): boolean {
    const g = this.game;
    return (
      !g.cutscene &&
      !g.threatActive &&
      !g.hiding &&
      !g.satchel.isOpen &&
      !g.sketchbook?.isOpen &&
      !g.sketchbook?.isBusy &&
      !this.activeReader &&
      !this.ritualModalOpen &&
      !this.wellFarewellActive
    );
  }

  /** Plays a voiced Chanthou-arc line with synced bilingual subtitles (falling back to timed subtitle if unvoiced). */
  private sayLine(id: VillageLineId, position?: Vector3, volume?: number): Promise<void> {
    if (this.voice) {
      return this.voice.say(id, { position, volume });
    }
    const line = VILLAGE_DIALOGUE[id];
    const speaker = villageSpeakerName(line.speaker, language);
    const text = language === "km" ? line.km : line.text;
    return this.game.subtitles.say(speaker, text, line.seconds);
  }

  // ------------------------------------------------------------------ Cinema Foley HRTF Audio Player

  private foleyBuffer(kind: FoleyKind): AudioBuffer | null {
    const cached = this.foleyBuffers.get(kind);
    if (cached) return cached;
    const audio = this.game.audio;
    if (!audio) return null;
    const rate = audio.context.sampleRate || 44100;
    const samples =
      kind === "loomClack"
        ? loomBeaterClack(rate, this.rand)
        : kind === "silkSnap"
          ? silkWebSnap(rate, this.rand)
          : kind === "shutterKnock"
            ? shutterWetKnock(rate, this.rand)
            : kind === "collarTurn"
              ? atticCollarTurn(rate, this.rand)
              : wellAppeasementSigh(rate, this.rand);
    const buf = audio.buffer(samples, rate);
    this.foleyBuffers.set(kind, buf);
    return buf;
  }

  private playFoley(
    kind: FoleyKind,
    at: Vector3,
    volume = 0.85,
    bus: "sfx" | "threat" = "threat",
  ): void {
    const audio = this.game.audio;
    if (!audio) return;
    const buf = this.foleyBuffer(kind);
    if (!buf) return;
    void audio
      .spatialSound(`chp_foley_${kind}_${this.serial++}`, buf, bus, at, {
        panning: "HRTF",
        volume,
        minDistance: 1.5,
        maxDistance: 22,
        rolloffFactor: 1.1,
      })
      .then((snd) => {
        if (this.root.isDisposed()) {
          snd.dispose();
          return;
        }
        this.liveSounds.add(snd);
        snd.onEndedObservable.addOnce(() => {
          this.liveSounds.delete(snd);
          snd.dispose();
        });
        snd.play();
      })
      .catch(() => {
        // Ignore muted/locked browser contexts
      });
  }

  // ------------------------------------------------------------------ Shared 3D Apparition Rig

  private initApparition(preayAsset: AssetContainer): void {
    const scene = this.game.scene;
    const preay = new Preay(preayAsset, "chp_chanthou_apparition", 0.9);
    preay.ground = this.groundAt;
    preay.setPresence(0);
    this.apparition = preay;

    const key = new PointLight("chp_ghost_key", Vector3.Zero(), scene);
    key.diffuse.set(0.68, 0.78, 0.95);
    key.specular.set(0.05, 0.08, 0.12);
    key.range = 7.5;
    key.intensity = 0;
    key.includedOnlyMeshes = [...preay.figure.meshes];
    this.ghostKey = key;

    const rim = new PointLight("chp_ghost_rim", Vector3.Zero(), scene);
    rim.diffuse.set(0.42, 0.58, 0.84);
    rim.specular.set(0.08, 0.12, 0.18);
    rim.range = 5.5;
    rim.intensity = 0;
    rim.includedOnlyMeshes = [...preay.figure.meshes];
    this.ghostRim = rim;
  }

  private updateApparitionLights(
    pos: Vector3,
    strength: number,
    faceToward: Vector3,
    warmDawn = false,
  ): void {
    if (!this.ghostKey || !this.ghostRim) return;
    if (warmDawn) {
      this.ghostKey.diffuse.set(0.96, 0.84, 0.66);
      this.ghostRim.diffuse.set(0.74, 0.82, 0.96);
    } else {
      this.ghostKey.diffuse.set(0.68, 0.78, 0.95);
      this.ghostRim.diffuse.set(0.42, 0.58, 0.84);
    }
    const dir = faceToward.subtract(pos);
    dir.y = 0;
    if (dir.lengthSquared() < 1e-4) dir.set(0, 0, 1);
    else dir.normalize();
    this.ghostKey.position.set(pos.x + dir.x * 1.45, pos.y + 1.55, pos.z + dir.z * 1.45);
    this.ghostKey.intensity = 3.2 * strength;
    this.ghostRim.position.set(pos.x - dir.x * 1.25, pos.y + 1.85, pos.z - dir.z * 1.25);
    this.ghostRim.intensity = 1.6 * strength;
  }

  private get apparitionBusy(): boolean {
    return (
      this.washGlimpseTimer > 0 ||
      this.loomStairGhostTimer > 0 ||
      this.yaymeyHauntActive ||
      this.atticHauntActive ||
      this.wellApparitionActive ||
      this.wellFarewellActive
    );
  }

  // ------------------------------------------------------------------ PBR Material helpers

  private tex(id: VillageBrandId, uScale = 1, vScale = 1, clamp = true): Texture {
    const t = new Texture(villageBrandTextureUrl(id), this.game.scene, false, true);
    t.anisotropicFilteringLevel = 8;
    t.uScale = uScale;
    t.vScale = vScale;
    if (clamp) {
      t.wrapU = Texture.CLAMP_ADDRESSMODE;
      t.wrapV = Texture.CLAMP_ADDRESSMODE;
    }
    this.textures.push(t);
    return t;
  }

  private pbr(
    name: string,
    bc: VillageBrandId,
    n: VillageBrandId,
    r?: VillageBrandId,
    opts?: {
      hex?: string;
      metallic?: number;
      roughness?: number;
      bump?: number;
      clearCoat?: number;
      doubleSided?: boolean;
      uScale?: number;
      vScale?: number;
      clamp?: boolean;
      directIntensity?: number;
    },
  ): PBRMaterial {
    const mat = new PBRMaterial(`M_chp_${name}_${this.serial++}`, this.game.scene);
    const uScale = opts?.uScale ?? 1;
    const vScale = opts?.vScale ?? 1;
    const clamp = opts?.clamp ?? true;
    mat.albedoTexture = this.tex(bc, uScale, vScale, clamp);
    mat.bumpTexture = this.tex(n, uScale, vScale, clamp);
    mat.bumpTexture.level = opts?.bump ?? 1.0;
    if (r) {
      mat.metallicTexture = this.tex(r, uScale, vScale, clamp);
      mat.useRoughnessFromMetallicTextureGreen = true;
      mat.useRoughnessFromMetallicTextureAlpha = false;
      mat.useMetallnessFromMetallicTextureBlue = false;
      mat.useAmbientOcclusionFromMetallicTextureRed = false;
    }
    mat.albedoColor = Color3.FromHexString(opts?.hex ?? "#ffffff").toLinearSpace();
    mat.metallic = opts?.metallic ?? 0;
    mat.roughness = opts?.roughness ?? (r ? 1 : 0.78);
    mat.metallicF0Factor = (opts?.metallic ?? 0) > 0.2 ? 0.82 : 0.2;
    mat.environmentIntensity = 0.45;
    if (opts?.clearCoat) {
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = opts.clearCoat;
      mat.clearCoat.roughness = 0.26;
    }
    if (opts?.doubleSided) mat.backFaceCulling = false;
    mat.directIntensity = opts?.directIntensity ?? 0.82;
    mat.maxSimultaneousLights = 8;
    this.materials.push(mat);
    return mat;
  }

  /** Marks meshes so InteractionSystem gives them a subtle warm glow without drawing wireframe edges. */
  private markGlowOnly(meshes: readonly AbstractMesh[]): void {
    for (const m of meshes) {
      m.metadata = { ...(m.metadata as object | null), glowOnly: true };
    }
  }

  private plainPbr(
    name: string,
    hex: string,
    roughness: number,
    metallic = 0,
    emissiveHex?: string,
  ): PBRMaterial {
    const mat = new PBRMaterial(`M_chp_${name}_${this.serial++}`, this.game.scene);
    mat.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.environmentIntensity = 0.45;
    if (emissiveHex) {
      mat.emissiveColor = Color3.FromHexString(emissiveHex).toLinearSpace();
      mat.emissiveIntensity = 1.6;
    }
    mat.maxSimultaneousLights = 8;
    this.materials.push(mat);
    return mat;
  }

  /** Downward surface raycast excluding our own props & colliders so items rest flush with zero float. */
  private raySurfaceY(
    x: number,
    z: number,
    fromY: number,
    maxDist: number,
    fallbackY: number,
    onlyPredicate?: (m: AbstractMesh) => boolean,
  ): number {
    const ray = new Ray(new Vector3(x, fromY, z), new Vector3(0, -1, 0), maxDist);
    const hit = this.game.scene.pickWithRay(ray, (m) => {
      if (
        !m.isEnabled() ||
        !m.isVisible ||
        m.getTotalVertices() === 0 ||
        m.name.startsWith("col_") ||
        m.name.startsWith("chp_") ||
        /trigger|sky|rain|mist/i.test(m.name)
      ) {
        return false;
      }
      return onlyPredicate ? onlyPredicate(m) : true;
    });
    if (hit?.hit && hit.pickedPoint) return hit.pickedPoint.y;
    return fallbackY;
  }

  // ------------------------------------------------------------------ 1. Shop 7 Tailor Slip + Self-Running Treadle

  private buildTailorSlipProp(): void {
    const scene = this.game.scene;
    const [fx, fy, fz] = CHANTHOU_SPOTS.tailorSlip;
    let bestX: number = fx;
    let bestZ: number = fz;
    let bestY: number = fy;

    // Scan Shop 7's full Singer sewing machine cabinet tabletop (X 26.04..26.99, Z 43.83..44.35)
    // and seat the tailor's slip on the open left wing clear of the sewing head, leather belt,
    // krama cloth, brass ring, and moved needle packet.
    const cols = 19;
    const rows = 15;
    const minX = 26.06;
    const maxX = 26.96;
    const minZ = 43.84;
    const maxZ = 44.34;
    const xs: number[] = [];
    const zs: number[] = [];
    const hits: number[][] = Array.from({ length: cols }, () => Array<number>(rows).fill(-999));
    const buckets = new Map<number, number>();
    for (let i = 0; i < cols; i++) xs.push(minX + ((i + 0.5) / cols) * (maxX - minX));
    for (let j = 0; j < rows; j++) zs.push(minZ + ((j + 0.5) / rows) * (maxZ - minZ));
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const hitY = this.raySurfaceY(xs[i], zs[j], 1.85, 1.25, -999);
        hits[i][j] = hitY;
        if (hitY >= 1.18 && hitY <= 1.38) {
          const bin = Math.round(hitY * 100);
          buckets.set(bin, (buckets.get(bin) ?? 0) + 1);
        }
      }
    }
    let modeBin = 128;
    let modeCount = 0;
    for (const [bin, count] of buckets) {
      if (count > modeCount) {
        modeCount = count;
        modeBin = bin;
      }
    }
    if (modeCount >= 4) {
      const tableTop = modeBin / 100;
      const inMachineFootprint = (x: number, z: number): boolean =>
        x >= 26.16 && x <= 26.74 && z >= 43.9 && z <= 44.24;
      const grid: boolean[][] = Array.from({ length: cols }, (_, i) =>
        Array.from(
          { length: rows },
          (_, j) => Math.abs(hits[i][j] - tableTop) <= 0.015 && !inMachineFootprint(xs[i], zs[j]),
        ),
      );
      let bestClearance = -1;
      for (let i = 1; i < cols - 1; i++) {
        for (let j = 1; j < rows - 1; j++) {
          if (!grid[i][j]) continue;
          let minDist = Infinity;
          for (let ii = 0; ii < cols; ii++) {
            for (let jj = 0; jj < rows; jj++) {
              if (!grid[ii][jj] || ii === 0 || ii === cols - 1 || jj === 0 || jj === rows - 1) {
                const d = Math.hypot(xs[i] - xs[ii], zs[j] - zs[jj]);
                if (d < minDist) minDist = d;
              }
            }
          }
          // Prefer the spacious far-left wing (x > 26.75) well away from the right-side belt & needle packet
          const wingBonus = xs[i] > 26.76 ? 0.03 : 0;
          if (minDist + wingBonus > bestClearance) {
            bestClearance = minDist + wingBonus;
            bestX = xs[i];
            bestZ = zs[j];
            bestY = hits[i][j];
          }
        }
      }
    } else {
      const snappedY = this.raySurfaceY(26.84, 44.18, 1.85, 1.25, bestY);
      bestX = 26.84;
      bestZ = 44.18;
      bestY = snappedY;
    }

    const node = new TransformNode("chp_tailor_root", scene);
    node.parent = this.root;
    node.position.set(bestX, bestY + 0.002, bestZ);
    node.rotation.y = 0.22;
    this.tailorNode = node;

    // Organically curled 1920 Kampong Speu alteration slip parchment (with real fold crease!)
    const slipMat = this.pbr(
      "tailor_slip",
      "chanthou_tailor_slip_bc",
      "chanthou_tailor_slip_n",
      "chanthou_tailor_slip_r",
      { doubleSided: true, bump: 0.95, directIntensity: 0.85 },
    );
    const slip = CreateGround(
      "chp_tailor_slip_sheet",
      { width: 0.15, height: 0.15, subdivisionsX: 12, subdivisionsY: 12, updatable: true },
      scene,
    );
    const verts = slip.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < verts.length; i += 3) {
      const u = verts[i] / 0.075;
      const v = verts[i + 2] / 0.075;
      const fold = 0.0024 * Math.exp(-Math.pow(v / 0.14, 2));
      const curl = 0.0038 * Math.pow(Math.max(0, Math.abs(u) - 0.5), 2) * (1 + 0.4 * v);
      verts[i + 1] = fold + curl + 0.0012;
    }
    const norms: number[] = [];
    VertexData.ComputeNormals(verts, slip.getIndices()!, norms);
    slip.setVerticesData(VertexBuffer.PositionKind, verts);
    slip.setVerticesData(VertexBuffer.NormalKind, norms);
    slip.material = slipMat;
    slip.parent = node;
    slip.receiveShadows = true;

    // Folded white raw-silk hem swatch pinned overlapping the upper-left corner
    const silkMat = this.pbr(
      "tailor_swatch",
      "chanthou_silk_sash_bc",
      "chanthou_silk_sash_n",
      "chanthou_silk_sash_r",
      { doubleSided: true, bump: 1.15, directIntensity: 0.84 },
    );
    const swatch = CreateGround(
      "chp_tailor_silk_swatch",
      { width: 0.088, height: 0.064, subdivisionsX: 10, subdivisionsY: 8, updatable: true },
      scene,
    );
    const sv = swatch.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < sv.length; i += 3) {
      const u = sv[i] / 0.044;
      const v = sv[i + 2] / 0.032;
      sv[i + 1] =
        0.0048 + 0.0034 * Math.sin(u * 3.8 + 0.5) * Math.cos(v * 2.1) + 0.0018 * (1 - u * u);
    }
    const sn: number[] = [];
    VertexData.ComputeNormals(sv, swatch.getIndices()!, sn);
    swatch.setVerticesData(VertexBuffer.PositionKind, sv);
    swatch.setVerticesData(VertexBuffer.NormalKind, sn);
    swatch.material = silkMat;
    swatch.parent = node;
    swatch.position.set(-0.042, 0.0018, 0.022);
    swatch.rotation.y = -0.24;

    // Forged steel dressmaker pin + dark crimson glass bead piercing both slip & swatch
    const steel = this.plainPbr("pin_steel", "#a6a9ae", 0.24, 0.92);
    const bead = this.plainPbr("pin_bead", "#6b1512", 0.14, 0.05);
    const shaft = CreateCylinder(
      "chp_tailor_pin_shaft",
      { diameter: 0.0022, height: 0.042, tessellation: 10 },
      scene,
    );
    shaft.material = steel;
    shaft.parent = node;
    shaft.position.set(-0.036, 0.011, 0.038);
    shaft.rotation.set(0.18, 0.3, 1.32);

    const head = CreateSphere("chp_tailor_pin_head", { diameter: 0.0072, segments: 10 }, scene);
    head.material = bead;
    head.parent = node;
    head.position.set(-0.055, 0.016, 0.043);

    // Vintage tarnished brass tailor's thimble & turned wooden silk spool resting beside the slip
    const brassMat = this.pbr("tailor_thimble", "al_brass_bc", "al_brass_n", "al_brass_r", {
      hex: "#c49642",
      metallic: 0.84,
      roughness: 0.38,
      bump: 0.95,
    });
    const thimble = CreateLathe(
      "chp_tailor_thimble",
      {
        shape: [
          new Vector3(0.0085, 0, 0),
          new Vector3(0.0096, 0.002, 0),
          new Vector3(0.0082, 0.017, 0),
          new Vector3(0.0052, 0.021, 0),
          new Vector3(0, 0.022, 0),
        ],
        tessellation: 18,
        closed: true,
      },
      scene,
    );
    thimble.material = brassMat;
    thimble.parent = node;
    thimble.position.set(0.088, 0.008, -0.048);
    thimble.rotation.set(1.48, 0.55, 0.2);
    thimble.isPickable = false;

    const spoolWood = this.pbr("tailor_spool_wood", "al_teak_bc", "al_teak_n", "al_teak_r", {
      hex: "#6e462a",
      roughness: 0.78,
      bump: 1.1,
    });
    const spool = CreateLathe(
      "chp_tailor_spool",
      {
        shape: [
          new Vector3(0.003, 0, 0),
          new Vector3(0.014, 0, 0),
          new Vector3(0.014, 0.004, 0),
          new Vector3(0.0105, 0.006, 0),
          new Vector3(0.0105, 0.028, 0),
          new Vector3(0.014, 0.03, 0),
          new Vector3(0.014, 0.034, 0),
          new Vector3(0.003, 0.034, 0),
        ],
        tessellation: 18,
        closed: true,
      },
      scene,
    );
    spool.material = spoolWood;
    spool.parent = node;
    spool.position.set(0.092, 0, 0.024);
    spool.isPickable = false;

    const spoolThread = CreateCylinder(
      "chp_tailor_spool_thread",
      { diameter: 0.023, height: 0.021, tessellation: 16 },
      scene,
    );
    spoolThread.material = silkMat;
    spoolThread.parent = node;
    spoolThread.position.set(0.092, 0.017, 0.024);
    spoolThread.isPickable = false;

    const taken = this.progress.tailorTaken;
    const children = node.getChildMeshes(false);
    this.tailorInteractMeshes = children;
    this.tailorGlowMeshes = [slip, swatch];
    this.markGlowOnly(children);
    node.setEnabled(!taken);
    if (!taken) {
      this.game.interaction.add("interact_tailor_slip", children, [slip, swatch], 0.45);
    }
  }

  // ------------------------------------------------------------------ 2. Downstairs Funeral Room Bundle beside Uncle Sok's Coffin

  private buildFuneralRoomBundle(): void {
    const scene = this.game.scene;
    const [bx, , bz] = CHANTHOU_SPOTS.funeralBundle;
    const floorY = this.raySurfaceY(bx, bz, 0.9, 1.4, this.groundAt(bx, bz) + 0.032);
    this.funeralPos.set(bx, floorY + 0.08, bz);

    const trayRoot = new TransformNode("chp_funeral_bundle_root", scene);
    trayRoot.parent = this.root;
    trayRoot.position.set(bx, floorY, bz);
    trayRoot.rotation.y = -0.34;

    // Grounded carved Khmer teak funeral offering tray resting on 4 low feet on the woven reed mat
    const trayWood = this.pbr("funeral_tray_teak", "al_teak_bc", "al_teak_n", "al_teak_r", {
      hex: "#e8c89c",
      roughness: 0.56,
      bump: 1.35,
      clearCoat: 0.16,
      directIntensity: 1.12,
    });
    const trayLacquer = this.pbr("funeral_tray_lacquer", "al_teak_bc", "al_teak_n", "al_teak_r", {
      hex: "#a84c34",
      roughness: 0.44,
      bump: 0.75,
      clearCoat: 0.28,
      directIntensity: 1.05,
    });
    const trayBrass = this.pbr("funeral_tray_brass", "al_brass_bc", "al_brass_n", "al_brass_r", {
      hex: "#d6a84f",
      metallic: 0.82,
      roughness: 0.36,
      bump: 0.85,
      clearCoat: 0.12,
    });

    // Four carved corner feet lift the tray realistically above the woven reed mat
    for (const [fx, fz] of [
      [-0.175, -0.115],
      [0.175, -0.115],
      [-0.175, 0.115],
      [0.175, 0.115],
    ] as const) {
      const foot = CreateBox(
        `chp_funeral_tray_foot_${this.serial++}`,
        { width: 0.044, height: 0.016, depth: 0.044 },
        scene,
      );
      foot.material = trayWood;
      foot.parent = trayRoot;
      foot.position.set(fx, 0.008, fz);
      foot.receiveShadows = true;
    }

    const trayBase = CreateBox(
      "chp_funeral_tray_base",
      { width: 0.42, height: 0.016, depth: 0.3 },
      scene,
    );
    trayBase.material = trayWood;
    trayBase.parent = trayRoot;
    trayBase.position.set(0, 0.022, 0);
    trayBase.receiveShadows = true;

    // Warm cinnabar-red lacquered inner bed so the carved tray reads richly in lantern light
    const innerBed = CreateBox(
      "chp_funeral_tray_inner_bed",
      { width: 0.368, height: 0.005, depth: 0.248 },
      scene,
    );
    innerBed.material = trayLacquer;
    innerBed.parent = trayRoot;
    innerBed.position.set(0, 0.031, 0);
    innerBed.receiveShadows = true;

    // Stepped bevelled wooden gallery walls + brass corner brackets
    for (const [name, w, d, px, pz] of [
      ["rim_n", 0.43, 0.022, 0, -0.144],
      ["rim_s", 0.43, 0.022, 0, 0.144],
      ["rim_w", 0.022, 0.268, -0.204, 0],
      ["rim_e", 0.022, 0.268, 0.204, 0],
    ] as const) {
      const rim = CreateBox(
        `chp_funeral_tray_${name}`,
        { width: w, height: 0.034, depth: d },
        scene,
      );
      rim.material = trayWood;
      rim.parent = trayRoot;
      rim.position.set(px, 0.038, pz);
      rim.receiveShadows = true;
    }
    for (const [bx, bz] of [
      [-0.206, -0.146],
      [0.206, -0.146],
      [-0.206, 0.146],
      [0.206, 0.146],
    ] as const) {
      const corner = CreateBox(
        `chp_funeral_tray_corner_${this.serial++}`,
        { width: 0.028, height: 0.038, depth: 0.028 },
        scene,
      );
      corner.material = trayBrass;
      corner.parent = trayRoot;
      corner.position.set(bx, 0.039, bz);
    }

    // Scattered dried marigold petals & a spent incense stub remaining on the tray corner
    const petalMat = this.plainPbr("funeral_tray_marigold", "#d98b24", 0.72, 0.0);
    petalMat.emissiveColor = new Color3(0.05, 0.025, 0.004);
    for (const [px, pz, ry, sx, sz] of [
      [-0.135, -0.078, 0.4, 0.026, 0.015],
      [-0.112, -0.095, 1.2, 0.022, 0.013],
      [-0.15, -0.052, -0.6, 0.02, 0.012],
      [0.14, 0.088, 0.9, 0.024, 0.014],
      [0.115, 0.098, -0.3, 0.019, 0.011],
    ] as const) {
      const petal = CreateCylinder(
        `chp_funeral_petal_${this.serial++}`,
        { diameter: 1, height: 0.003, tessellation: 8 },
        scene,
      );
      petal.material = petalMat;
      petal.parent = trayRoot;
      petal.scaling.set(sx, 1, sz);
      petal.position.set(px, 0.035, pz);
      petal.rotation.y = ry;
      petal.isPickable = false;
    }

    // Four wet bare footprints stepping across the funeral reed mats toward Uncle Sok's coffin & bundle
    const fpMat = wetFootprintMaterial(scene, "M_chp_funeral_footprint");
    fpMat.alpha = 0.55;
    this.materials.push(fpMat);
    const stepCoords: readonly [number, number, number, boolean][] = [
      [0.92, -14.75, -0.24, false],
      [0.68, -15.52, -0.28, true],
      [0.44, -16.28, -0.32, false],
      [0.16, -17.05, -0.38, true],
    ];
    this.washFootprints = [];
    for (let s = 0; s < stepCoords.length; s++) {
      const [px, pz, yaw, leftFoot] = stepCoords[s];
      const py = this.raySurfaceY(px, pz, 0.8, 1.3, this.groundAt(px, pz) + 0.035);
      const fp = CreateGround(`chp_funeral_fp_${s}`, { width: 0.13, height: 0.26 }, scene);
      fp.material = fpMat;
      fp.parent = this.root;
      fp.position.set(px, py + 0.005, pz);
      fp.rotation.y = yaw;
      if (leftFoot) fp.scaling.x = -1;
      fp.visibility = 0;
      fp.isPickable = false;
      this.washFootprints.push(fp);
    }

    // Collectible bundle group resting on the tray: damp folded white silk sash + half-burnt 1920 slip («ចាន់…») + brass key
    const node = new TransformNode("chp_wash_sash_root", scene);
    node.parent = trayRoot;
    node.position.set(0, 0.035, 0);
    this.washSashNode = node;

    const silkMat = this.pbr(
      "funeral_sash",
      "chanthou_silk_sash_bc",
      "chanthou_silk_sash_n",
      "chanthou_silk_sash_r",
      { hex: "#f0e8da", doubleSided: true, bump: 1.25, clearCoat: 0.24, directIntensity: 1.08 },
    );
    for (let layer = 0; layer < 2; layer++) {
      const sash = CreateGround(
        `chp_funeral_sash_${layer}`,
        {
          width: 0.26 - layer * 0.03,
          height: 0.19 - layer * 0.02,
          subdivisionsX: 12,
          subdivisionsY: 10,
          updatable: true,
        },
        scene,
      );
      const verts = sash.getVerticesData(VertexBuffer.PositionKind)!;
      for (let i = 0; i < verts.length; i += 3) {
        const u = verts[i] / 0.13;
        const v = verts[i + 2] / 0.095;
        verts[i + 1] =
          0.008 +
          layer * 0.011 +
          0.006 * Math.sin(u * 4.4 + layer) * Math.cos(v * 2.8) +
          0.004 * (1 - u * u * 0.5);
      }
      const norms: number[] = [];
      VertexData.ComputeNormals(verts, sash.getIndices()!, norms);
      sash.setVerticesData(VertexBuffer.PositionKind, verts);
      sash.setVerticesData(VertexBuffer.NormalKind, norms);
      sash.material = silkMat;
      sash.parent = node;
      sash.position.set(-0.045 + layer * 0.012, 0, 0.005);
      sash.rotation.y = 0.08 - layer * 0.12;
    }

    // High-detail aged & charred 1920 Khmer mulberry-paper funeral prayer slip («ចាន់…»)
    const slipMat = new PBRMaterial(`M_chp_funeral_slip_${this.serial++}`, scene);
    slipMat.roughness = 0.88;
    slipMat.metallic = 0;
    slipMat.backFaceCulling = false;
    slipMat.twoSidedLighting = true;
    slipMat.maxSimultaneousLights = 8;
    slipMat.albedoColor = new Color3(0.96, 0.92, 0.86);
    const slipBump = new Texture(
      villageBrandTextureUrl("paper_fiber_n"),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    slipBump.level = 0.95;
    slipMat.bumpTexture = slipBump;
    this.textures.push(slipBump);
    if (typeof document !== "undefined") {
      const W = 1024;
      const H = 768;
      const dt = new DynamicTexture("T_chp_funeral_slip", { width: W, height: H }, scene, true);
      const ctx = dt.getContext() as unknown as CanvasRenderingContext2D;
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, "#eadcc0");
      bg.addColorStop(0.55, "#ddc89e");
      bg.addColorStop(1, "#bfa374");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Deterministic handmade mulberry paper fibers, damp tide rings & foxing specks
      let seed = 19200412;
      const nextRand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < 650; i++) {
        const fx = nextRand() * W;
        const fy = nextRand() * H;
        const fl = 10 + nextRand() * 34;
        const fa = (nextRand() - 0.5) * 0.6;
        ctx.strokeStyle =
          nextRand() > 0.5 ? "rgba(124, 92, 54, 0.11)" : "rgba(255, 246, 224, 0.14)";
        ctx.lineWidth = 1 + nextRand() * 1.4;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(fx + Math.cos(fa) * fl, fy + Math.sin(fa) * fl);
        ctx.stroke();
      }
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(${85 + Math.floor(nextRand() * 40)}, ${55 + Math.floor(nextRand() * 25)}, 28, ${0.06 + nextRand() * 0.14})`;
        ctx.beginPath();
        ctx.arc(nextRand() * W, nextRand() * H, 1.5 + nextRand() * 7, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle water-damage stain from the well across upper-left corner
      const damp = ctx.createRadialGradient(140, 120, 30, 180, 160, 340);
      damp.addColorStop(0, "rgba(110, 82, 48, 0.24)");
      damp.addColorStop(0.75, "rgba(130, 96, 56, 0.12)");
      damp.addColorStop(1, "rgba(130, 96, 56, 0)");
      ctx.fillStyle = damp;
      ctx.fillRect(0, 0, W, H);

      // Center paper fold shadow & highlight
      const fold = ctx.createLinearGradient(0, H * 0.47, 0, H * 0.53);
      fold.addColorStop(0, "rgba(60, 38, 18, 0)");
      fold.addColorStop(0.45, "rgba(56, 34, 16, 0.22)");
      fold.addColorStop(0.55, "rgba(255, 245, 222, 0.24)");
      fold.addColorStop(1, "rgba(60, 38, 18, 0)");
      ctx.fillStyle = fold;
      ctx.fillRect(0, H * 0.47, W, H * 0.06);

      // Ornate double funeral border with traditional Khmer corner diamond ticks
      ctx.strokeStyle = "rgba(74, 46, 24, 0.58)";
      ctx.lineWidth = 6;
      ctx.strokeRect(36, 36, W - 72, H - 72);
      ctx.lineWidth = 2;
      ctx.strokeRect(52, 52, W - 104, H - 104);

      // Crisp calligraphy & faded ink header
      ctx.fillStyle = "#2b1a10";
      ctx.font = "bold 72px Georgia, serif";
      ctx.fillText("១៩២០ · បុណ្យសព", 92, 162);
      ctx.strokeStyle = "rgba(82, 48, 24, 0.42)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(92, 198);
      ctx.lineTo(740, 198);
      ctx.stroke();

      ctx.fillStyle = "#1d110a";
      ctx.font = "bold 148px Georgia, serif";
      ctx.fillText("ចាន់…", 104, 388);
      ctx.font = "italic 46px Georgia, serif";
      ctx.fillStyle = "rgba(64, 38, 22, 0.88)";
      ctx.fillText("Chan… — left by the brick well", 104, 496);
      ctx.font = "36px Georgia, serif";
      ctx.fillStyle = "rgba(88, 52, 28, 0.72)";
      ctx.fillText("No stone. No monk’s prayer.", 104, 570);

      // Organic multi-ring soot & charred flame scorch across bottom-right corner
      const burn = ctx.createRadialGradient(W - 70, H - 55, 45, W - 135, H - 115, 410);
      burn.addColorStop(0, "rgba(14, 9, 6, 0.99)");
      burn.addColorStop(0.38, "rgba(38, 20, 11, 0.94)");
      burn.addColorStop(0.64, "rgba(96, 52, 20, 0.68)");
      burn.addColorStop(0.84, "rgba(154, 102, 44, 0.28)");
      burn.addColorStop(1, "rgba(220, 198, 158, 0)");
      ctx.fillStyle = burn;
      ctx.fillRect(0, 0, W, H);

      dt.update();
      slipMat.albedoTexture = dt;
      this.dynTextures.push(dt);
    }
    this.materials.push(slipMat);

    const funeralSlip = CreateGround(
      "chp_funeral_slip_paper",
      { width: 0.145, height: 0.11, subdivisionsX: 8, subdivisionsY: 6, updatable: true },
      scene,
    );
    const sv = funeralSlip.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < sv.length; i += 3) {
      const u = sv[i] / 0.0725;
      const v = sv[i + 2] / 0.055;
      sv[i + 1] = 0.002 + 0.004 * Math.pow(Math.max(0, u + v - 0.5), 2);
    }
    const sn: number[] = [];
    VertexData.ComputeNormals(sv, funeralSlip.getIndices()!, sn);
    funeralSlip.setVerticesData(VertexBuffer.PositionKind, sv);
    funeralSlip.setVerticesData(VertexBuffer.NormalKind, sn);
    funeralSlip.material = slipMat;
    funeralSlip.parent = node;
    funeralSlip.position.set(0.065, 0.025, -0.015);
    funeralSlip.rotation.y = -0.22;

    // Yay Mey's small chased-brass box key tucked beside the half-burnt funeral slip
    const brass = this.pbr("wash_key_brass", "al_brass_bc", "al_brass_n", "al_brass_r", {
      hex: "#c4943e",
      metallic: 0.78,
      roughness: 0.4,
      bump: 0.85,
      clearCoat: 0.14,
    });
    const keyNode = new TransformNode("chp_wash_key", scene);
    keyNode.parent = node;
    keyNode.position.set(0.075, 0.026, 0.072);
    keyNode.rotation.set(Math.PI / 2, 0.35, 0);

    const bow = CreateTorus(
      "chp_wash_key_bow",
      { diameter: 0.03, thickness: 0.006, tessellation: 18 },
      scene,
    );
    bow.material = brass;
    bow.parent = keyNode;
    const stem = CreateCylinder(
      "chp_wash_key_stem",
      { diameter: 0.0055, height: 0.056, tessellation: 10 },
      scene,
    );
    stem.material = brass;
    stem.parent = keyNode;
    stem.position.set(0.038, 0, 0);
    stem.rotation.z = Math.PI / 2;
    const bit = CreateBox(
      "chp_wash_key_bit",
      { width: 0.015, height: 0.014, depth: 0.0045 },
      scene,
    );
    bit.material = brass;
    bit.parent = keyNode;
    bit.position.set(0.058, -0.007, 0);

    const sashChildren = node.getChildMeshes(false);
    this.washInteractMeshes = [trayBase, ...sashChildren];
    this.washGlowMeshes = sashChildren;
    this.markGlowOnly(this.washInteractMeshes);
    node.setEnabled(false);
    this.syncFuneralBundle();
  }

  /**
   * In the village she leaves the bundle on the mat at the portrait beat, after Sok's notes
   * send Sora back to the coffin; it is not there before.
   */
  private bundleLeft(): boolean {
    const f = this.game.flags;
    return (
      !f.get("ep1.village.puzzlesActive", false) ||
      f.get("ep1.portrait.awake", false) ||
      f.get("ep1.act3.started", false) ||
      f.get("ep1.seal1.broken", false)
    );
  }

  /** Shows the sash bundle (and lets Sora take it) exactly while it is on the mat. */
  private syncFuneralBundle(): void {
    const show = !this.progress.washSashTaken && this.bundleLeft();
    if (show === this.funeralBundleShown) return;
    this.funeralBundleShown = show;
    this.washSashNode?.setEnabled(show);
    if (show && this.washInteractMeshes.length) {
      this.game.interaction.add(
        "interact_wash_sash",
        this.washInteractMeshes,
        this.washGlowMeshes,
        0.48,
      );
    } else {
      this.game.interaction.remove("interact_wash_sash");
    }
  }

  // ------------------------------------------------------------------ 3. Upstairs Loom Room Shuttle + Haunted Red-String Attic Stair Barrier

  private buildLoomShuttle(): void {
    const scene = this.game.scene;
    const stool =
      scene.getMeshByName("dress_loom_stool") ?? scene.getTransformNodeByName("dress_loom_stool");
    const box = stool ? worldBounds(stool) : null;
    const sx = box ? box.center.x : CHANTHOU_SPOTS.loomStool[0];
    const sz = box ? box.center.z : CHANTHOU_SPOTS.loomStool[2];
    const sy = this.raySurfaceY(sx, sz, 3.6, 1.2, (box ? box.max.y : 2.91) + 0.16);

    // Upgrade the folded Khmer Hol silk stack under the shuttle (and loom silk) from blocky pixels
    // to our ultra-fine hand-woven Khmer Hol ikat silk (`chanthou_hol_silk_{bc,n,r}`), working even
    // across static-batched meshes by updating the underlying PBR materials in-place.
    const holBc = this.tex("chanthou_hol_silk_bc", 1.35, 1.35, false);
    const holN = this.tex("chanthou_hol_silk_n", 1.35, 1.35, false);
    const holR = this.tex("chanthou_hol_silk_r", 1.35, 1.35, false);
    for (const mat of scene.materials) {
      if (
        mat instanceof PBRMaterial &&
        /^(M_nr_silk|M_hp_pillow_triangle|M_r7_hol_silk_real)$/i.test(mat.name)
      ) {
        mat.albedoTexture = holBc;
        mat.bumpTexture = holN;
        if (mat.bumpTexture) mat.bumpTexture.level = 1.35;
        mat.metallicTexture = holR;
        mat.useRoughnessFromMetallicTextureGreen = true;
        mat.useRoughnessFromMetallicTextureAlpha = false;
        mat.useAmbientOcclusionFromMetallicTextureRed = false;
        mat.albedoColor = Color3.FromHexString("#e8ddd0").toLinearSpace();
        mat.roughness = 0.6;
        mat.metallic = 0.02;
        mat.clearCoat.isEnabled = true;
        mat.clearCoat.intensity = 0.14;
        mat.clearCoat.roughness = 0.42;
      }
    }

    const node = new TransformNode("chp_loom_shuttle_root", scene);
    node.parent = this.root;
    node.position.set(sx, sy + 0.002, sz);
    node.rotation.y = -0.54;

    const rosewood = this.pbr(
      "shuttle_rosewood",
      "al_rosewood_bc",
      "al_rosewood_n",
      "al_rosewood_r",
      {
        hex: "#a8643a",
        roughness: 0.42,
        bump: 1.4,
        uScale: 2.0,
        vScale: 1.0,
        clamp: false,
        clearCoat: 0.16,
        directIntensity: 1.05,
      },
    );
    const cavityWood = this.pbr("shuttle_cavity", "al_teak_bc", "al_teak_n", "al_teak_r", {
      hex: "#2d170c",
      roughness: 0.82,
      bump: 1.3,
      directIntensity: 0.72,
    });
    const brass = this.pbr("shuttle_brass", "al_brass_bc", "al_brass_n", "al_brass_r", {
      hex: "#bd9348",
      metallic: 0.86,
      roughness: 0.34,
      bump: 0.9,
      clearCoat: 0.15,
    });
    const forgedIron = this.plainPbr("shuttle_iron", "#242527", 0.52, 0.78);
    const bambooQuill = this.pbr("shuttle_quill", "al_teak_bc", "al_teak_n", "al_teak_r", {
      hex: "#9b7a48",
      roughness: 0.62,
      bump: 1.0,
    });
    const crimsonYarn = this.pbr(
      "shuttle_crimson_yarn",
      "chanthou_wound_silk_bc",
      "chanthou_wound_silk_n",
      "chanthou_wound_silk_r",
      {
        hex: "#8e1915",
        roughness: 0.58,
        bump: 1.65,
        uScale: 2.2,
        vScale: 1.4,
        clamp: false,
        clearCoat: 0.12,
        directIntensity: 0.88,
      },
    );
    const redThreadMat = this.pbr(
      "shuttle_red_thread",
      "chanthou_red_cord_bc",
      "chanthou_red_cord_n",
      "chanthou_red_cord_r",
      {
        hex: "#9c1c18",
        roughness: 0.78,
        bump: 1.5,
        uScale: 1,
        vScale: 10,
        clamp: false,
      },
    );

    // Sculpted solid antique Khmer boat shuttle lower hull + recessed darkened bobbin mortise floor
    const hullFloor = CreateGround(
      "chp_shuttle_keel",
      { width: 0.31, height: 0.056, subdivisionsX: 20, subdivisionsY: 6, updatable: true },
      scene,
    );
    const kVerts = hullFloor.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < kVerts.length; i += 3) {
      const xn = kVerts[i] / 0.155; // -1..1 along length
      const zn = kVerts[i + 2] / 0.028; // -1..1 across beam
      const taper = Math.pow(Math.max(0, 1 - xn * xn), 0.72);
      const rocker = 0.006 * xn * xn;
      kVerts[i + 2] = zn * 0.028 * taper;
      kVerts[i + 1] = 0.008 + rocker + (1 - taper) * 0.004;
    }
    const kNorms: number[] = [];
    VertexData.ComputeNormals(kVerts, hullFloor.getIndices()!, kNorms);
    hullFloor.setVerticesData(VertexBuffer.PositionKind, kVerts);
    hullFloor.setVerticesData(VertexBuffer.NormalKind, kNorms);
    hullFloor.material = cavityWood;
    hullFloor.parent = node;

    // Carved left & right curved rosewood boat gunwale walls forming a REAL open hollow bobbin trough!
    for (const side of [-1, 1]) {
      const wall = CreateGround(
        `chp_shuttle_gunwale_${side > 0 ? "r" : "l"}`,
        { width: 0.315, height: 0.032, subdivisionsX: 22, subdivisionsY: 4, updatable: true },
        scene,
      );
      const wv = wall.getVerticesData(VertexBuffer.PositionKind)!;
      for (let i = 0; i < wv.length; i += 3) {
        const xn = wv[i] / 0.1575; // -1..1 lengthwise
        const yn = (wv[i + 2] / 0.016 + 1) * 0.5; // 0 (bottom keel) -> 1 (upper gunwale rim)
        const beam = Math.pow(Math.max(0, 1 - xn * xn), 0.68);
        const bulge = Math.sin(yn * Math.PI) * 0.0045 * beam;
        const rocker = 0.006 * xn * xn;
        const crown = 0.03 * (0.45 + 0.55 * beam);
        const thickness = Math.abs(xn) < 0.56 ? 0.0065 : 0.004;
        wv[i + 1] = rocker + yn * crown;
        wv[i + 2] = side * (beam * 0.026 + bulge) - side * (1 - yn) * thickness * 0.25;
      }
      const wn: number[] = [];
      VertexData.ComputeNormals(wv, wall.getIndices()!, wn);
      wall.setVerticesData(VertexBuffer.PositionKind, wv);
      wall.setVerticesData(VertexBuffer.NormalKind, wn);
      wall.material = rosewood;
      wall.parent = node;

      // Thick rounded carved top gunwale rail lip curving cleanly around the open trough
      const railPts: Vector3[] = [];
      for (let s = 0; s <= 18; s++) {
        const xn = -0.94 + (s / 18) * 1.88;
        const beam = Math.pow(Math.max(0, 1 - xn * xn), 0.68);
        const rocker = 0.006 * xn * xn;
        const crown = 0.03 * (0.45 + 0.55 * beam);
        railPts.push(new Vector3(xn * 0.156, rocker + crown, side * beam * 0.0245));
      }
      const rail = CreateTube(
        `chp_shuttle_rail_${side > 0 ? "r" : "l"}`,
        { path: railPts, radius: 0.0042, tessellation: 8 },
        scene,
      );
      rail.material = rosewood;
      rail.parent = node;
    }

    // Solid carved fore & aft rosewood deck blocks enclosing the cavity ends
    for (const s of [-1, 1]) {
      const deck = CreateLathe(
        `chp_shuttle_prow_${s > 0 ? "f" : "a"}`,
        {
          shape: [
            new Vector3(0.0, 0.0, 0),
            new Vector3(0.017, 0.0, 0),
            new Vector3(0.0155, 0.026, 0),
            new Vector3(0.0105, 0.056, 0),
            new Vector3(0.005, 0.072, 0),
            new Vector3(0.0, 0.074, 0),
          ],
          tessellation: 16,
          closed: true,
        },
        scene,
      );
      deck.material = rosewood;
      deck.parent = node;
      deck.position.set(s * 0.084, 0.019, 0);
      deck.rotation.z = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      deck.scaling.set(0.84, 1.0, 1.15);

      // Forged tarnished-brass riveted prow ferrules at BOTH pointed ends
      const tip = CreateLathe(
        `chp_shuttle_tip_${s > 0 ? "f" : "a"}`,
        {
          shape: [
            new Vector3(0.0082, 0.0, 0),
            new Vector3(0.0085, 0.006, 0),
            new Vector3(0.0062, 0.02, 0),
            new Vector3(0.0022, 0.032, 0),
            new Vector3(0.0, 0.034, 0),
          ],
          tessellation: 14,
          closed: true,
        },
        scene,
      );
      tip.material = brass;
      tip.parent = node;
      tip.position.set(s * 0.144, 0.0195, 0);
      tip.rotation.z = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      tip.scaling.set(0.92, 1.0, 1.06);

      // Tiny forged brass rivet head anchoring each prow ferrule
      const rivet = CreateSphere(
        `chp_shuttle_rivet_${s > 0 ? "f" : "a"}`,
        { diameter: 0.0042, segments: 6 },
        scene,
      );
      rivet.material = brass;
      rivet.parent = node;
      rivet.position.set(s * 0.148, 0.0275, 0);
    }

    // Forged dark-iron horizontal spindle pin spanning inside the hollow bobbin cavity
    const spindle = CreateCylinder(
      "chp_shuttle_spindle",
      { diameter: 0.0032, height: 0.158, tessellation: 8 },
      scene,
    );
    spindle.material = forgedIron;
    spindle.parent = node;
    spindle.position.set(0, 0.022, 0);
    spindle.rotation.z = Math.PI / 2;

    // Turned antique bamboo quill core visible at both ends of the wound silk inside the cavity
    const quill = CreateCylinder(
      "chp_shuttle_quill",
      { diameter: 0.009, height: 0.126, tessellation: 14 },
      scene,
    );
    quill.material = bambooQuill;
    quill.parent = node;
    quill.position.set(0, 0.022, 0);
    quill.rotation.z = Math.PI / 2;

    // Tapered spindle-wound deep crimson raw-silk weft yarn sitting INSIDE the hollow cavity
    const yarn = CreateLathe(
      "chp_shuttle_bobbin",
      {
        shape: [
          new Vector3(0.0045, -0.052, 0),
          new Vector3(0.0095, -0.044, 0),
          new Vector3(0.0145, -0.026, 0),
          new Vector3(0.0158, 0.0, 0),
          new Vector3(0.0145, 0.026, 0),
          new Vector3(0.0095, 0.044, 0),
          new Vector3(0.0045, 0.052, 0),
        ],
        tessellation: 20,
        closed: true,
      },
      scene,
    );
    yarn.material = crimsonYarn;
    yarn.parent = node;
    yarn.position.set(0, 0.022, 0);
    yarn.rotation.z = Math.PI / 2;

    // Inset tarnished-brass side weft thread eye on the front gunwale wall
    const eyeRing = CreateTorus(
      "chp_shuttle_eye",
      { diameter: 0.009, thickness: 0.0024, tessellation: 14 },
      scene,
    );
    eyeRing.material = brass;
    eyeRing.parent = node;
    eyeRing.position.set(0.032, 0.024, -0.024);

    // Continuous twisted crimson silk weft thread emerging from the quill, through the brass eye,
    // snaking across the fine Hol silk stack and trailing down over the stool toward the attic stairs!
    const trail = CreateTube(
      "chp_shuttle_thread",
      {
        path: [
          new Vector3(0.012, 0.024, -0.012),
          new Vector3(0.032, 0.024, -0.026),
          new Vector3(0.052, 0.016, -0.052),
          new Vector3(0.088, 0.004, -0.095),
          new Vector3(0.112, -0.016, -0.145),
          new Vector3(0.128, -0.078, -0.185),
          new Vector3(0.136, -0.165, -0.205),
        ],
        radius: 0.0022,
        tessellation: 8,
      },
      scene,
    );
    trail.material = redThreadMat;
    trail.parent = node;

    const shuttleMeshes = node.getChildMeshes(false);
    this.markGlowOnly(shuttleMeshes);
    this.game.interaction.add("interact_loom_shuttle", shuttleMeshes, [yarn, trail], 0.45);
  }

  private buildLoomWebObstacle(): void {
    const scene = this.game.scene;
    const [wx, wy, wz] = CHANTHOU_SPOTS.loomWeb;
    const webRoot = new TransformNode("chp_loom_web_root", scene);
    webRoot.parent = this.root;
    webRoot.position.set(wx, wy, wz);
    this.loomWebRoot = webRoot;
    this.loomWebSwayNodes = [];

    // Clean, realistic matte blood-crimson Khmer ritual cotton thread (`អំបោះក្រហម`) — zero zebra striping!
    const redThreadMat = this.pbr(
      "loom_web_red_cord",
      "chanthou_red_cord_bc",
      "chanthou_red_cord_n",
      "chanthou_red_cord_r",
      {
        hex: "#8f1916",
        roughness: 0.92,
        bump: 1.1,
        uScale: 1,
        vScale: 10,
        clamp: false,
        directIntensity: 0.86,
      },
    );
    const deepRedThreadMat = this.pbr(
      "loom_web_red_cord_dark",
      "chanthou_red_cord_bc",
      "chanthou_red_cord_n",
      "chanthou_red_cord_r",
      {
        hex: "#61100e",
        roughness: 0.94,
        bump: 1.05,
        uScale: 1,
        vScale: 8,
        clamp: false,
        directIntensity: 0.78,
      },
    );
    const wardSealMat = this.pbr(
      "loom_web_ward_slip",
      "chanthou_ward_slip_bc",
      "chanthou_ward_slip_n",
      "chanthou_ward_slip_r",
      {
        hex: "#b8ab92",
        roughness: 0.94,
        bump: 1.15,
        doubleSided: true,
        directIntensity: 0.68,
      },
    );
    const forgedIron = this.plainPbr("loom_web_iron", "#241d19", 0.74, 0.72);

    // Exact stairwell architecture coordinates relative to `webRoot = (4.16, 2.50, -21.53)`:
    //   - Left solid dark-teak landing newel post (`newel_bot`): local x = +0.75, z = +0.40, y = 0.0..1.54
    //   - Right solid north green wall & barred wooden window frame: local z = -0.41
    // Every single red ritual thread anchors 100% flush onto solid wood — ZERO floating endpoints!
    const xPlane = 0.75;
    const zPost = 0.4;
    const zWall = -0.41;

    // 1. Tidy wrapped red-cotton bindings hugging the 0.08 x 0.08 m dark-teak landing newel post
    const postBandYs = [0.94, 1.24, 1.44, 1.52];
    for (let b = 0; b < postBandYs.length; b++) {
      const by = postBandYs[b];
      const hw = 0.044;
      const bandPts = [
        new Vector3(xPlane - hw, by, zPost - hw),
        new Vector3(xPlane + hw, by + 0.002, zPost - hw),
        new Vector3(xPlane + hw, by - 0.002, zPost + hw),
        new Vector3(xPlane - hw, by + 0.002, zPost + hw),
        new Vector3(xPlane - hw, by, zPost - hw),
      ];
      const band = CreateTube(
        `chp_loom_web_post_wrap_${b}`,
        { path: bandPts, radius: 0.0032, tessellation: 6 },
        scene,
      );
      band.material = b % 2 === 0 ? redThreadMat : deepRedThreadMat;
      band.parent = webRoot;
    }

    // 2. Clean, deliberate Khmer spirit-sealing red string layout spanning newel post <-> north wall:
    //    - 3 clean horizontal sealing lines (lower, waist, chest)
    //    - 2 crisp X-crossing diagonal lines intersecting at chest-height center (x = 0.74, y = 1.28, z = 0)
    //    - 2 upper framing lines rising cleanly from the top of the newel post to the upper wall
    //    - 2 subtle deeper shadow threads further back inside the dark stairwell opening
    // [x0, y0, z0, x1, y1, z1, sag, radius, dark]
    const cleanStrands: readonly [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      boolean,
    ][] = [
      // 3 clean horizontal sealing lines
      [xPlane, 0.94, zWall, xPlane, 0.94, zPost - 0.04, 0.02, 0.0021, false],
      [xPlane - 0.005, 1.24, zWall, xPlane - 0.005, 1.24, zPost - 0.04, 0.016, 0.0022, true],
      [xPlane, 1.44, zWall, xPlane, 1.44, zPost - 0.04, 0.024, 0.0021, false],
      // Crisp protective X-cross converging cleanly at center (x = 0.74, y = 1.28, z = -0.005)
      [xPlane - 0.012, 0.94, zWall, xPlane - 0.012, 1.52, zPost - 0.04, 0.01, 0.0023, false],
      [xPlane - 0.012, 1.62, zWall, xPlane - 0.012, 0.94, zPost - 0.04, 0.01, 0.0023, false],
      // Upper diagonal seal lines anchored cleanly from top of newel post to upper wall
      [xPlane + 0.01, 1.72, zWall, xPlane, 1.52, zPost - 0.04, 0.03, 0.0019, true],
      [xPlane + 0.02, 1.86, zWall, xPlane, 1.52, zPost - 0.04, 0.038, 0.0018, true],
      // Subtle deeper shadow cords further back inside the stairwell opening (eerie depth!)
      [xPlane + 0.34, 1.64, zWall, xPlane, 1.44, zPost - 0.04, 0.028, 0.0017, true],
      [xPlane + 0.42, 1.84, zWall, xPlane, 1.52, zPost - 0.04, 0.034, 0.0016, true],
    ];

    const strandMeshes: Mesh[] = [];
    for (let k = 0; k < cleanStrands.length; k++) {
      const [x0, y0, z0, x1, y1, z1, sag, rad, dark] = cleanStrands[k];
      const pts: Vector3[] = [];
      const steps = 14;
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const arch = Math.sin(f * Math.PI);
        pts.push(
          new Vector3(x0 + f * (x1 - x0), y0 + f * (y1 - y0) - arch * sag, z0 + f * (z1 - z0)),
        );
      }
      const strand = CreateTube(
        `chp_loom_web_red_${k}`,
        { path: pts, radius: rad, tessellation: 8 },
        scene,
      );
      strand.material = dark ? deepRedThreadMat : redThreadMat;
      strand.parent = webRoot;
      strandMeshes.push(strand);
    }

    // Small forged dark-iron nail heads & tidy crimson cord loops right on the north wall (`z = zWall`)
    const wallAnchors: readonly [number, number][] = [
      [xPlane, 0.94],
      [xPlane - 0.005, 1.24],
      [xPlane, 1.44],
      [xPlane - 0.012, 1.62],
      [xPlane + 0.01, 1.72],
      [xPlane + 0.02, 1.86],
    ];
    for (let a = 0; a < wallAnchors.length; a++) {
      const [ax, ay] = wallAnchors[a];
      const nail = CreateCylinder(
        `chp_loom_web_nail_${a}`,
        { diameter: 0.0075, height: 0.024, tessellation: 8 },
        scene,
      );
      nail.material = forgedIron;
      nail.parent = webRoot;
      nail.position.set(ax, ay, zWall + 0.006);
      nail.rotation.x = Math.PI / 2;

      const loop = CreateTorus(
        `chp_loom_web_wloop_${a}`,
        { diameter: 0.011, thickness: 0.0028, tessellation: 10 },
        scene,
      );
      loop.material = deepRedThreadMat;
      loop.parent = webRoot;
      loop.position.set(ax, ay, zWall + 0.012);
      loop.rotation.x = Math.PI / 2;
    }

    // 3. ONE clean, haunting focal centerpiece at the exact chest-height X-intersection:
    //    A tidy hand-tied crimson center knot + ONE slim upright weathered pale-parchment Khmer
    //    protective Yant strip (`0.062 x 0.162 m`, `1920 · 01:12 · ច`) + two flanking crimson tails.
    const centerKnot = new TransformNode("chp_loom_web_center_knot", scene);
    centerKnot.parent = webRoot;
    centerKnot.position.set(xPlane - 0.014, 1.265, -0.02);

    const knotLoopA = CreateTorus(
      "chp_loom_web_cknot_a",
      { diameter: 0.014, thickness: 0.0038, tessellation: 12 },
      scene,
    );
    knotLoopA.material = redThreadMat;
    knotLoopA.parent = centerKnot;
    knotLoopA.rotation.set(0.55, 0.3, 0.4);

    const knotLoopB = CreateTorus(
      "chp_loom_web_cknot_b",
      { diameter: 0.012, thickness: 0.0034, tessellation: 12 },
      scene,
    );
    knotLoopB.material = deepRedThreadMat;
    knotLoopB.parent = centerKnot;
    knotLoopB.rotation.set(-0.6, 0.8, -0.35);

    // Slim hanging Khmer spirit-seal parchment strip (upright UV orientation, swaying softly in draft)
    const sealPivot = new TransformNode("chp_loom_web_seal_piv", scene);
    sealPivot.parent = centerKnot;
    sealPivot.position.set(-0.004, -0.008, 0);

    const hangLoop = CreateTube(
      "chp_loom_web_seal_loop",
      {
        path: [new Vector3(0, 0.004, 0), new Vector3(0, -0.022, 0)],
        radius: 0.0014,
        tessellation: 6,
      },
      scene,
    );
    hangLoop.material = redThreadMat;
    hangLoop.parent = sealPivot;

    const sealSlip = CreateGround(
      "chp_loom_web_seal_slip",
      { width: 0.062, height: 0.162, subdivisionsX: 4, subdivisionsY: 10, updatable: true },
      scene,
    );
    const sv = sealSlip.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < sv.length; i += 3) {
      const u = sv[i] / 0.031; // -1..1 width
      // Ground vertex z = +height/2 has UV v=1 (top of texture); map top -> y=-0.02, bottom -> y=-0.182
      const hang = 1 - (sv[i + 2] / 0.081 + 1) * 0.5; // 0 (top crown) -> 1 (bottom tip)
      const curlX = -0.0055 * Math.sin(hang * Math.PI * 1.15) - 0.002 * u * u * hang;
      sv[i] = curlX;
      sv[i + 1] = -0.02 - hang * 0.162;
      sv[i + 2] = -u * 0.031;
    }
    const sn: number[] = [];
    VertexData.ComputeNormals(sv, sealSlip.getIndices()!, sn);
    sealSlip.setVerticesData(VertexBuffer.PositionKind, sv);
    sealSlip.setVerticesData(VertexBuffer.NormalKind, sn);
    sealSlip.material = wardSealMat;
    sealSlip.parent = sealPivot;

    this.loomWebSwayNodes.push({
      node: sealPivot,
      baseRotX: 0,
      baseRotY: 0,
      baseRotZ: 0,
      phase: 0.4,
      amp: 0.045,
    });

    // Two slender crimson cotton knot tails flanking cleanly beside the paper seal
    for (const [ti, len, zOff, amp] of [
      [0, 0.135, 0.04, 0.055],
      [1, 0.18, -0.04, 0.07],
    ] as const) {
      const tPiv = new TransformNode(`chp_loom_web_tail_piv_${ti}`, scene);
      tPiv.parent = centerKnot;
      tPiv.position.set(-0.002, -0.006, zOff);
      const tPts: Vector3[] = [];
      for (let s = 0; s <= 8; s++) {
        const f = s / 8;
        tPts.push(
          new Vector3(
            -0.004 * Math.sin(f * Math.PI),
            -f * len,
            Math.sin(f * 3.6 + ti * 2.1) * 0.008 * f,
          ),
        );
      }
      const tail = CreateTube(
        `chp_loom_web_tail_${ti}`,
        { path: tPts, radius: 0.0014, tessellation: 6 },
        scene,
      );
      tail.material = ti === 0 ? redThreadMat : deepRedThreadMat;
      tail.parent = tPiv;
      this.loomWebSwayNodes.push({
        node: tPiv,
        baseRotX: 0,
        baseRotY: 0,
        baseRotZ: 0,
        phase: 1.5 + ti * 1.4,
        amp,
      });
    }

    const cleared = this.progress.loomWebCleared;
    this.loomWebColliderPos = new Vector3(wx + xPlane, wy + 0.92, wz);
    const webChildren = webRoot.getChildMeshes(false);
    this.loomWebInteractMeshes = webChildren;
    this.loomWebGlowMeshes = [sealSlip, ...strandMeshes.slice(0, 5)];
    this.markGlowOnly(webChildren);
    webRoot.setEnabled(!cleared);
    if (!cleared) {
      this.ensureLoomWebCollider();
      this.game.interaction.add(
        "interact_loom_web",
        this.loomWebInteractMeshes,
        this.loomWebGlowMeshes,
        0.34,
      );
    }
  }

  private ensureLoomWebCollider(): void {
    const scene = this.game.scene;
    if (this.loomWebBody || !this.loomWebColliderPos || !scene.getPhysicsEngine()) return;
    const colBox = CreateBox(
      "chp_loom_web_collider",
      { width: 0.18, height: 1.85, depth: 0.84 },
      scene,
    );
    colBox.position.copyFrom(this.loomWebColliderPos);
    colBox.isVisible = false;
    colBox.isPickable = false;
    this.loomWebColliderMesh = colBox;
    this.loomWebBody = addStaticBox(colBox, "teak");
  }

  private clearLoomWebPhysical(): void {
    this.loomWebRoot?.setEnabled(false);
    this.game.interaction.remove("interact_loom_web");
    this.loomWebBody?.dispose();
    this.loomWebBody = null;
    this.loomWebColliderMesh?.dispose();
    this.loomWebColliderMesh = null;
  }

  // ------------------------------------------------------------------ 4. Yay Mey's Locked Lacquer Box + Window Haunt

  private buildYayMeyLacquerBox(): void {
    const scene = this.game.scene;
    const cab =
      scene.getMeshByName("r6_yaymey_cabinet") ?? scene.getTransformNodeByName("r6_yaymey_cabinet");
    const box = cab ? worldBounds(cab) : null;
    const bx = box ? box.min.x + 0.135 : CHANTHOU_SPOTS.yaymeyCabinet[0] - 0.23;
    const by = box ? box.max.y : CHANTHOU_SPOTS.yaymeyCabinet[1];
    const bz = box ? box.center.z - 0.02 : CHANTHOU_SPOTS.yaymeyCabinet[2];

    const node = new TransformNode("chp_yaymey_box_root", scene);
    node.parent = this.root;
    node.position.set(bx, by + 0.001, bz);
    node.rotation.y = Math.PI * 0.5;

    const lacquer = this.pbr(
      "yaymey_lacquer",
      "chanthou_lacquer_box_bc",
      "chanthou_lacquer_box_n",
      "chanthou_lacquer_box_r",
      { clearCoat: 0.36, bump: 1.0, directIntensity: 0.86 },
    );
    const darkWood = this.pbr("yaymey_interior", "al_teak_bc", "al_teak_n", "al_teak_r", {
      hex: "#3a2216",
      roughness: 0.84,
    });
    const brass = this.pbr("yaymey_brass", "al_brass_bc", "al_brass_n", "al_brass_r", {
      hex: "#c9a050",
      metallic: 0.86,
      roughness: 0.36,
      clearCoat: 0.14,
    });
    const ledgerMat = this.pbr(
      "yaymey_ledger",
      "chanthou_tally_ledger_bc",
      "chanthou_tally_ledger_n",
      "chanthou_tally_ledger_r",
      { doubleSided: true, bump: 0.85, directIntensity: 0.88 },
    );
    const ribbonMat = this.plainPbr("yaymey_ribbon", "#6c1d18", 0.78, 0);

    const W = 0.25;
    const D = 0.19;
    const H = 0.092;

    const base = CreateBox(
      "chp_ym_base",
      { width: W + 0.014, height: 0.016, depth: D + 0.014 },
      scene,
    );
    base.material = lacquer;
    base.parent = node;
    base.position.set(0, 0.008, 0);

    const wallT = 0.014;
    for (const [name, w, d, x, z] of [
      ["front", W, wallT, 0, -D / 2 + wallT / 2],
      ["back", W, wallT, 0, D / 2 - wallT / 2],
      ["left", wallT, D - wallT * 2, -W / 2 + wallT / 2, 0],
      ["right", wallT, D - wallT * 2, W / 2 - wallT / 2, 0],
    ] as const) {
      const wall = CreateBox(
        `chp_ym_wall_${name}`,
        { width: w, height: H - 0.016, depth: d },
        scene,
      );
      wall.material = lacquer;
      wall.parent = node;
      wall.position.set(x, 0.016 + (H - 0.016) / 2, z);
    }

    // 4 chased antique brass corner brackets + 2 rear brass hinges for heirloom realism
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const corner = CreateBox(
          `chp_ym_corner_${sx}_${sz}`,
          { width: 0.018, height: 0.022, depth: 0.018 },
          scene,
        );
        corner.material = brass;
        corner.parent = node;
        corner.position.set(sx * (W / 2 - 0.004), 0.024, sz * (D / 2 - 0.004));
      }
    }
    for (const hx of [-0.072, 0.072]) {
      const hinge = CreateCylinder(
        `chp_ym_hinge_${hx > 0 ? "r" : "l"}`,
        { diameter: 0.008, height: 0.026, tessellation: 10 },
        scene,
      );
      hinge.material = brass;
      hinge.parent = node;
      hinge.position.set(hx, H, D / 2 + 0.003);
      hinge.rotation.z = Math.PI / 2;
    }

    const liner = CreateBox(
      "chp_ym_liner",
      { width: W - 0.028, height: 0.024, depth: D - 0.028 },
      scene,
    );
    liner.material = darkWood;
    liner.parent = node;
    liner.position.set(0, 0.026, 0);

    // Open curved 1920 household account book + crimson woven silk ribbon bookmark
    const book = CreateGround(
      "chp_ym_ledger_pages",
      { width: 0.195, height: 0.145, subdivisionsX: 12, subdivisionsY: 6, updatable: true },
      scene,
    );
    const bv = book.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < bv.length; i += 3) {
      const u = bv[i] / 0.0975;
      bv[i + 1] = 0.008 * Math.sin(Math.abs(u) * Math.PI) * (1 - 0.15 * Math.abs(u));
    }
    const bn: number[] = [];
    VertexData.ComputeNormals(bv, book.getIndices()!, bn);
    book.setVerticesData(VertexBuffer.PositionKind, bv);
    book.setVerticesData(VertexBuffer.NormalKind, bn);
    book.material = ledgerMat;
    book.parent = node;
    book.position.set(0, 0.044, 0);

    const ribbon = CreateTube(
      "chp_ym_ledger_ribbon",
      {
        path: [
          new Vector3(0, 0.047, 0.055),
          new Vector3(0.004, 0.046, -0.02),
          new Vector3(0.016, 0.048, -0.072),
          new Vector3(0.028, 0.045, -0.082),
        ],
        radius: 0.0022,
        tessellation: 6,
      },
      scene,
    );
    ribbon.material = ribbonMat;
    ribbon.parent = node;

    const haspPlate = CreateBox(
      "chp_ym_hasp_plate",
      { width: 0.042, height: 0.036, depth: 0.005 },
      scene,
    );
    haspPlate.material = brass;
    haspPlate.parent = node;
    haspPlate.position.set(0, H * 0.62, -D / 2 - 0.002);

    const lidPivot = new TransformNode("chp_ym_lid_pivot", scene);
    lidPivot.parent = node;
    lidPivot.position.set(0, H, D / 2);
    this.yaymeyLidPivot = lidPivot;

    const lid = CreateBox(
      "chp_ym_lid",
      { width: W + 0.008, height: 0.022, depth: D + 0.008 },
      scene,
    );
    lid.material = lacquer;
    lid.parent = lidPivot;
    lid.position.set(0, 0.011, -D / 2);

    const lidCap = CreateBox(
      "chp_ym_lid_cap",
      { width: W - 0.018, height: 0.008, depth: D - 0.018 },
      scene,
    );
    lidCap.material = lacquer;
    lidCap.parent = lidPivot;
    lidCap.position.set(0, 0.025, -D / 2);

    const pad = new TransformNode("chp_ym_padlock", scene);
    pad.parent = node;
    pad.position.set(0, H * 0.52, -D / 2 - 0.011);
    this.yaymeyPadlock = pad;

    const padBody = CreateBox(
      "chp_ym_pad_body",
      { width: 0.026, height: 0.03, depth: 0.012 },
      scene,
    );
    padBody.material = brass;
    padBody.parent = pad;
    const padShackle = CreateTorus(
      "chp_ym_pad_shackle",
      { diameter: 0.018, thickness: 0.004, tessellation: 14 },
      scene,
    );
    padShackle.material = brass;
    padShackle.parent = pad;
    padShackle.position.set(0, 0.018, 0);

    if (this.progress.yaymeyBoxOpened) {
      this.yaymeyLidAngle = 1.65;
      lidPivot.rotation.x = 1.65;
      pad.setEnabled(false);
    }

    const door = scene.getMeshByName("interact_door_yaymey") ?? scene.getMeshByName("door_yaymey");
    if (door) {
      this.yaymeyDoorMesh = door;
      this.yaymeyDoorBasePos = door.position.clone();
    }

    const boxMeshes = node.getChildMeshes(false);
    // Keep crisp ivory collectable outline + warm glow so Yay Mey's red wooden box stands out clearly on focus
    this.game.interaction.add("interact_yaymey_box", boxMeshes, undefined, 0.85);
  }

  // ------------------------------------------------------------------ 5. Attic Dressmaker Dummy & Trunk

  private buildAtticProps(): void {
    const scene = this.game.scene;
    const [dx, dy, dz] = CHANTHOU_SPOTS.atticDummy;
    const dummyNode = new TransformNode("chp_attic_dummy_root", scene);
    dummyNode.parent = this.root;
    dummyNode.position.set(dx, dy + 1.545, dz);
    this.atticDummyNode = dummyNode;

    // Upgrade the smooth beige attic dressmaker's dummy mesh (`r5_attic_props` linen primitive)
    // to our coarse woven stitched antique tailor's canvas PBR material!
    const dummyCanvasMat = this.pbr(
      "attic_dummy_canvas",
      "chanthou_dummy_linen_bc",
      "chanthou_dummy_linen_n",
      "chanthou_dummy_linen_r",
      {
        hex: "#b9aa8e",
        roughness: 0.94,
        bump: 1.65,
        uScale: 1.0,
        vScale: 1.0,
        clamp: false,
        directIntensity: 0.7,
      },
    );
    for (const m of scene.meshes) {
      if (!m.name.includes("r5_attic_props")) continue;
      if (m.material?.name === "M_nr_linen") {
        m.material = dummyCanvasMat;
      } else if (m.material?.name === "M_hp_cotton") {
        // Hide the smooth featureless cream dust sheet draped over the dummy so the stitched
        // antique French tailor's canvas, woven black waist/bust tapes & 1920 collar shine cleanly!
        m.setEnabled(false);
      }
    }

    // Exact elliptical dressmaker torso contour matching `export-village-round6-patch.py` (`torso_wd(h)`).
    // Local Y relative to `dummyNode` (at `dy + 1.545`) is `h - 0.685` (base at `dy + 0.86`).
    const torsoStops: readonly [number, number, number][] = [
      [0.0, 0.0, 0.0],
      [0.01, 0.12, 0.085],
      [0.08, 0.175, 0.125],
      [0.18, 0.18, 0.13],
      [0.27, 0.15, 0.105],
      [0.33, 0.135, 0.095],
      [0.42, 0.155, 0.12],
      [0.5, 0.17, 0.135],
      [0.57, 0.178, 0.12],
      [0.62, 0.17, 0.095],
      [0.655, 0.12, 0.07],
      [0.675, 0.06, 0.05],
      [0.72, 0.045, 0.045],
      [0.74, 0.05, 0.05],
      [0.745, 0.0, 0.0],
    ];
    const torsoWD = (h: number): [number, number] => {
      const ch = Math.max(0, Math.min(0.745, h));
      for (let i = 0; i < torsoStops.length - 1; i++) {
        const [h0, w0, d0] = torsoStops[i];
        const [h1, w1, d1] = torsoStops[i + 1];
        if (ch >= h0 && ch <= h1) {
          const t = (ch - h0) / Math.max(1e-6, h1 - h0);
          const s = t * t * (3 - 2 * t);
          return [w0 + (w1 - w0) * s, d0 + (d1 - d0) * s];
        }
      }
      return [0.05, 0.05];
    };
    const torsoPt = (angle: number, h: number, radialOff = 0): Vector3 => {
      const [w, d] = torsoWD(h);
      // Matches Blender `+sin(a)` bust mapped into Babylon `-Z`
      const bust =
        1 +
        0.09 * Math.pow(Math.max(0, Math.sin(angle)), 3) * Math.exp(-Math.pow((h - 0.5) / 0.06, 2));
      const x = -Math.cos(angle) * (w + radialOff);
      const z = -Math.sin(angle) * (d * bust + radialOff);
      return new Vector3(x, h - 0.685, z);
    };

    const silkMat = this.pbr(
      "attic_collar",
      "aged_cotton_linen_bc",
      "chanthou_silk_sash_n",
      "chanthou_silk_sash_r",
      {
        hex: "#d2c6ae",
        roughness: 0.78,
        doubleSided: true,
        bump: 1.35,
        uScale: 2.0,
        vScale: 1.0,
        clamp: false,
        directIntensity: 0.68,
      },
    );
    const tagMat = this.pbr(
      "attic_tag",
      "chanthou_attic_tag_bc",
      "chanthou_attic_tag_n",
      "chanthou_attic_tag_r",
      { hex: "#a8997e", roughness: 0.94, doubleSided: true, bump: 1.25, directIntensity: 0.56 },
    );
    const silverMat = this.pbr(
      "attic_silver",
      "brushed_steel_bc",
      "haunt_brass_chased_n",
      undefined,
      {
        hex: "#bfc5cc",
        metallic: 0.88,
        roughness: 0.3,
        bump: 1.35,
        clearCoat: 0.16,
      },
    );
    const brassMat = this.pbr("attic_eyelet_brass", "al_brass_bc", "al_brass_n", "al_brass_r", {
      hex: "#a47f3d",
      metallic: 0.84,
      roughness: 0.42,
      bump: 0.9,
    });
    const finialWood = this.pbr(
      "attic_finial_wood",
      "al_rosewood_bc",
      "al_rosewood_n",
      "al_rosewood_r",
      {
        hex: "#522a16",
        roughness: 0.46,
        bump: 1.25,
        clearCoat: 0.14,
      },
    );
    const tailorTapeMat = this.plainPbr("attic_tailor_tape", "#1d1815", 0.92, 0.02);
    const leatherCollarMat = this.plainPbr("attic_neck_leather", "#2c1b12", 0.72, 0.04);
    const pearlMat = this.plainPbr("attic_pearl_btn", "#d6cbb6", 0.24, 0.1);
    const basteRedMat = this.plainPbr("attic_baste_red", "#7a1814", 0.86, 0);
    const twine = this.pbr("attic_twine", "vd_cord_bc", "vd_cord_n", "vd_cord_r", {
      hex: "#786246",
      roughness: 0.92,
      bump: 1.35,
      uScale: 1,
      vScale: 8,
      clamp: false,
    });

    // 1. Authentic black woven cotton tailor's measurement tape bands hugging waist, bust, hip & neckline
    for (const [idx, bandH, rad] of [
      [0, 0.33, 0.0038], // waist tape
      [1, 0.5, 0.0032], // bust line tape
      [2, 0.19, 0.0032], // hip line tape
      [3, 0.676, 0.0044], // neckline tailor band
    ] as const) {
      const ringPts: Vector3[] = [];
      for (let s = 0; s <= 36; s++) {
        ringPts.push(torsoPt((s / 36) * Math.PI * 2, bandH, 0.0028));
      }
      const tape = CreateTube(
        `chp_attic_tape_${idx}`,
        { path: ringPts, radius: rad, tessellation: 6 },
        scene,
      );
      tape.material = idx === 3 ? leatherCollarMat : tailorTapeMat;
      tape.parent = dummyNode;
    }

    // Center-front & center-back vertical black tailor's princess-seam reference tapes + brass tack pins
    for (const [sideIdx, ang] of [
      [0, Math.PI * 0.5], // front center seam
      [1, Math.PI * 1.5], // back center seam
    ] as const) {
      const seamPts: Vector3[] = [];
      for (let s = 0; s <= 18; s++) {
        const h = 0.08 + (s / 18) * 0.59;
        seamPts.push(torsoPt(ang, h, 0.0026));
      }
      const vTape = CreateTube(
        `chp_attic_vtape_${sideIdx}`,
        { path: seamPts, radius: 0.0024, tessellation: 5 },
        scene,
      );
      vTape.material = tailorTapeMat;
      vTape.parent = dummyNode;
    }
    for (let k = 0; k < 6; k++) {
      const pa = Math.PI * 0.2 + (k / 5) * Math.PI * 0.6;
      const pPos = torsoPt(pa, 0.33, 0.007);
      const pinHead = CreateSphere(
        `chp_attic_waist_pin_${k}`,
        { diameter: 0.0055, segments: 6 },
        scene,
      );
      pinHead.material = brassMat;
      pinHead.parent = dummyNode;
      pinHead.position.copyFrom(pPos);
    }

    // 2. Hand-turned carved rosewood & tarnished-brass Victorian neck finial seated flush on top of neck
    const finial = CreateLathe(
      "chp_attic_neck_finial",
      {
        shape: [
          new Vector3(0.0, 0.0, 0),
          new Vector3(0.06, 0.0, 0),
          new Vector3(0.062, 0.014, 0),
          new Vector3(0.048, 0.026, 0),
          new Vector3(0.026, 0.042, 0),
          new Vector3(0.034, 0.058, 0),
          new Vector3(0.024, 0.074, 0),
          new Vector3(0.011, 0.086, 0),
          new Vector3(0.0, 0.092, 0),
        ],
        tessellation: 18,
        closed: true,
      },
      scene,
    );
    finial.material = finialWood;
    finial.parent = dummyNode;
    finial.position.set(0, 0.028, 0);

    const neckBrassCollar = CreateTorus(
      "chp_attic_neck_brass",
      { diameter: 0.104, thickness: 0.008, tessellation: 18 },
      scene,
    );
    neckBrassCollar.material = brassMat;
    neckBrassCollar.parent = dummyNode;
    neckBrassCollar.position.set(0, 0.03, 0);

    // 3. Body-hugging elliptical pleated 1920 raw-silk shoulder collar mantle (follows exact torso contour!)
    const collar = CreateGround(
      "chp_attic_collar_wrap",
      { width: 1, height: 1, subdivisionsX: 40, subdivisionsY: 12, updatable: true },
      scene,
    );
    const cv = collar.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < cv.length; i += 3) {
      const u = cv[i] + 0.5; // 0..1 around neck
      const v = cv[i + 2] + 0.5; // 0 (stand collar neckline h=0.70) -> 1 (pleated shoulder hem h=0.55)
      const angle = u * Math.PI * 2;
      // Front V-placket notch facing camera (+X/-Z diagonal around angle ≈ 0.72π)
      const frontDist = Math.abs(
        Math.atan2(Math.sin(angle - 0.72 * Math.PI), Math.cos(angle - 0.72 * Math.PI)),
      );
      const frontDip = Math.exp(-Math.pow(frontDist / 0.42, 2)) * 0.024 * (1 - v * 0.4);
      const h = 0.7 - v * 0.142 - frontDip + 0.009 * Math.sin(angle * 6 + 0.8) * v * v;
      const pleat =
        (0.0055 * Math.sin(angle * 11 + v * 2.5) + 0.0035 * Math.cos(angle * 17 - 0.6)) *
        Math.pow(v, 0.85);
      const drapeGap = 0.005 + v * 0.014 + pleat;
      const pt = torsoPt(angle, h, drapeGap);
      cv[i] = pt.x;
      cv[i + 1] = pt.y;
      cv[i + 2] = pt.z;
    }
    const cn: number[] = [];
    VertexData.ComputeNormals(cv, collar.getIndices()!, cn);
    collar.setVerticesData(VertexBuffer.PositionKind, cv);
    collar.setVerticesData(VertexBuffer.NormalKind, cn);
    collar.material = silkMat;
    collar.parent = dummyNode;

    // Delicate red-thread tailor's basting stitches + 2 tiny antique mother-of-pearl buttons at placket
    for (let b = 0; b < 10; b++) {
      const ba = 0.35 * Math.PI + (b / 9) * 0.75 * Math.PI;
      const p0 = torsoPt(ba, 0.625, 0.015);
      const p1 = torsoPt(ba + 0.055, 0.623, 0.015);
      const st = CreateTube(
        `chp_attic_baste_${b}`,
        { path: [p0, p1], radius: 0.0014, tessellation: 5 },
        scene,
      );
      st.material = basteRedMat;
      st.parent = dummyNode;
    }
    for (let btn = 0; btn < 2; btn++) {
      const bp = torsoPt(0.72 * Math.PI, 0.642 - btn * 0.032, 0.017);
      const pearl = CreateCylinder(
        `chp_attic_pearl_${btn}`,
        { diameter: 0.011, height: 0.0035, tessellation: 12 },
        scene,
      );
      pearl.material = pearlMat;
      pearl.parent = dummyNode;
      pearl.position.copyFrom(bp);
      pearl.rotation.set(Math.PI / 2, 0.72 * Math.PI, 0);
    }

    // 4. Tactile woven raw-linen 1920 hang-tag hanging cleanly below the silk collar hem + smooth braided cord
    const tagAnchor = torsoPt(0.75 * Math.PI, 0.468, 0.012);
    const tagNode = new TransformNode("chp_attic_tag_node", scene);
    tagNode.parent = dummyNode;
    tagNode.position.copyFrom(tagAnchor);
    tagNode.rotation.set(0.08, -0.76, 0.03);

    const tag = CreateBox(
      "chp_attic_linen_tag",
      { width: 0.074, height: 0.11, depth: 0.0024 },
      scene,
    );
    tag.material = tagMat;
    tag.parent = tagNode;

    const eyelet = CreateTorus(
      "chp_attic_tag_eyelet",
      { diameter: 0.0095, thickness: 0.0025, tessellation: 14 },
      scene,
    );
    eyelet.material = brassMat;
    eyelet.parent = tagNode;
    eyelet.position.set(0, 0.042, 0.0012);
    eyelet.rotation.x = Math.PI / 2;

    const neckKnot = torsoPt(0.75 * Math.PI, 0.676, 0.015);
    const cordMid1 = torsoPt(0.75 * Math.PI, 0.61, 0.019);
    const cordMid2 = torsoPt(0.75 * Math.PI, 0.545, 0.017);
    const tagTop = tagAnchor.add(new Vector3(0, 0.044, 0));
    const cord = CreateTube(
      "chp_attic_tag_cord",
      { path: [neckKnot, cordMid1, cordMid2, tagTop], radius: 0.0015, tessellation: 6 },
      scene,
    );
    cord.material = twine;
    cord.parent = dummyNode;

    // 5. Repoussé sculpted 8-petal Silver Lotus Hairpin seated FLUSH through the folded left collar!
    const pinSpot = torsoPt(0.84 * Math.PI, 0.618, 0.015);
    const pinNode = new TransformNode("chp_attic_hairpin", scene);
    pinNode.parent = dummyNode;
    pinNode.position.copyFrom(pinSpot);
    // Angled snugly down-and-inward along the folded collar slope (zero awkward floating stick!)
    pinNode.rotation.set(0.46, -0.82, -0.32);
    this.atticHairpinNode = pinNode;

    // Twin slender tapered silver hairpin prongs visibly piercing into the folded silk
    for (const pSide of [-1, 1]) {
      const prong = CreateCylinder(
        `chp_attic_pin_prong_${pSide > 0 ? "r" : "l"}`,
        { diameterTop: 0.0032, diameterBottom: 0.0011, height: 0.115, tessellation: 10 },
        scene,
      );
      prong.material = silverMat;
      prong.parent = pinNode;
      prong.position.set(pSide * 0.0032, -0.018, 0);
      prong.rotation.z = pSide * 0.025;
    }
    // Beaded silver filigree collar band at base of lotus bud
    const pinCollar = CreateTorus(
      "chp_attic_pin_collar",
      { diameter: 0.013, thickness: 0.0034, tessellation: 14 },
      scene,
    );
    pinCollar.material = silverMat;
    pinCollar.parent = pinNode;
    pinCollar.position.set(0, 0.04, 0);
    // Sculpted repoussé 8-petal Khmer lotus blossom finial
    const budCore = CreateLathe(
      "chp_attic_pin_bud",
      {
        shape: [
          new Vector3(0, 0, 0),
          new Vector3(0.009, 0.004, 0),
          new Vector3(0.012, 0.014, 0),
          new Vector3(0.007, 0.026, 0),
          new Vector3(0, 0.034, 0),
        ],
        tessellation: 16,
        closed: true,
      },
      scene,
    );
    budCore.material = silverMat;
    budCore.parent = pinNode;
    budCore.position.set(0, 0.041, 0);
    for (let pt = 0; pt < 8; pt++) {
      const pa = (pt / 8) * Math.PI * 2;
      const petal = CreateSphere(
        `chp_attic_pin_petal_${pt}`,
        { diameterX: 0.0075, diameterY: 0.022, diameterZ: 0.0042, segments: 6 },
        scene,
      );
      petal.material = silverMat;
      petal.parent = pinNode;
      petal.position.set(Math.cos(pa) * 0.0085, 0.053, Math.sin(pa) * 0.0085);
      petal.rotation.set(Math.sin(pa) * 0.38, -pa, -Math.cos(pa) * 0.38);
    }

    pinNode.setEnabled(!this.progress.atticDummyTaken);
    const dummyMeshes = dummyNode.getChildMeshes(false);
    this.markGlowOnly(dummyMeshes);
    this.game.interaction.add("interact_attic_dummy", dummyMeshes, [collar, tag, budCore], 0.36);

    // Camphorwood trunk: her comb on the lid, beside an ashed clay cup
    const [tx, ty, tz] = CHANTHOU_SPOTS.atticTrunk;
    const trunkY = this.raySurfaceY(tx, tz, ty + 1.1, 1.2, ty + 0.53);
    const trunkNode = new TransformNode("chp_attic_trunk_root", scene);
    trunkNode.parent = this.root;
    trunkNode.position.set(tx, trunkY + 0.003, tz);
    trunkNode.rotation.y = 0.24;

    // Her carved teak comb with its ច, laid on the chest lid: the real comb model, loaded below.
    const combNode = new TransformNode("chp_attic_comb", scene);
    combNode.parent = trunkNode;
    combNode.position.set(-0.04, 0.006, 0.008);
    combNode.rotation.set(0, 0.35, 0);
    this.atticCombNode = combNode;

    const clayMat = this.pbr(
      "attic_clay_cup",
      "khmer_terracotta_bc",
      "khmer_terracotta_n",
      undefined,
      {
        hex: "#9e6240",
        roughness: 0.86,
        bump: 1.2,
      },
    );
    const ashMat = this.pbr("attic_cup_ash", "hearth_ash_bc", "hearth_ash_n", undefined, {
      hex: "#6b655e",
      roughness: 0.96,
      bump: 1.35,
    });
    const cup = CreateLathe(
      "chp_attic_cup",
      {
        shape: [
          new Vector3(0, 0, 0),
          new Vector3(0.032, 0, 0),
          new Vector3(0.044, 0.024, 0),
          new Vector3(0.048, 0.052, 0),
          new Vector3(0.041, 0.054, 0),
          new Vector3(0.035, 0.022, 0),
          new Vector3(0, 0.014, 0),
        ],
        tessellation: 24,
        closed: true,
      },
      scene,
    );
    cup.material = clayMat;
    cup.parent = trunkNode;
    cup.position.set(0.072, 0, -0.01);

    // Cold incense ash bed resting inside the old terracotta offering cup
    const cupAsh = CreateDisc("chp_attic_cup_ash", { radius: 0.037, tessellation: 18 }, scene);
    cupAsh.material = ashMat;
    cupAsh.parent = trunkNode;
    cupAsh.position.set(0.072, 0.036, -0.01);
    cupAsh.rotation.x = Math.PI / 2;

    const combTaken = this.progress.atticCombTaken;
    combNode.setEnabled(!combTaken);
    const trunkMeshes = trunkNode.getChildMeshes(false);
    this.atticCombMeshes = combNode.getChildMeshes(false);
    this.markGlowOnly(trunkMeshes);
    if (!combTaken) {
      this.game.interaction.add("interact_attic_trunk", trunkMeshes, this.atticCombMeshes, 0.45);
    }
    void loadHutComb(scene).then((asset) => {
      if (combNode.isDisposed()) {
        asset.dispose();
        return;
      }
      const comb = makeLyingComb(asset, "chp_attic_comb_model");
      comb.parent = combNode;
      // A little larger than life, so it reads on the dark lid from standing height.
      comb.scaling.setAll(1.2);
      this.atticCombMeshes = combNode.getChildMeshes(false);
      if (!this.progress.atticCombTaken) {
        this.game.interaction.remove("interact_attic_trunk");
        this.game.interaction.add(
          "interact_attic_trunk",
          trunkNode.getChildMeshes(false),
          this.atticCombMeshes,
          0.45,
        );
      }
    });
  }

  // ------------------------------------------------------------------ 6. Brick Well Curb Memorial

  private buildWellMemorial(): void {
    const scene = this.game.scene;
    const [wx, , wz] = CHANTHOU_SPOTS.wellMemorial;
    const wy = this.groundAt(wx, wz);

    const memRoot = new TransformNode("chp_well_memorial_root", scene);
    memRoot.parent = this.root;
    memRoot.position.set(wx, wy, wz);
    memRoot.rotation.y = -0.52;

    // Hand-dressed chipped Angkorian laterite step slab (zero sharp CG box corners!)
    const stoneMat = this.pbr("mem_laterite", "sh_laterite_bc", "sh_laterite_n", "sh_laterite_r", {
      hex: "#787062",
      roughness: 0.96,
      bump: 1.4,
      uScale: 1.4,
      vScale: 1.4,
      clamp: false,
      directIntensity: 0.76,
    });
    const slab = buildChippedLateriteSlab("chp_well_slab", 0.56, 0.074, 0.44, scene, stoneMat);
    slab.parent = memRoot;

    const solved = new TransformNode("chp_well_memorial_solved", scene);
    solved.parent = memRoot;
    solved.position.set(0, 0.072, 0);
    this.wellSolvedGroup = solved;

    // 1. Natural tapered oval split banana-leaf liner with center midrib (matches sketchbook plate!)
    const leafMat = this.pbr("mem_leaf", "al_leaf_bc", "al_leaf_n", "al_leaf_r", {
      hex: "#5d7b42",
      roughness: 0.64,
      bump: 1.05,
      doubleSided: true,
      directIntensity: 0.78,
    });
    const leaf = CreateGround(
      "chp_mem_leaf",
      { width: 0.44, height: 0.3, subdivisionsX: 16, subdivisionsY: 12, updatable: true },
      scene,
    );
    const lv = leaf.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < lv.length; i += 3) {
      const u = lv[i] / 0.22; // -1..1 along leaf length
      const v = lv[i + 2] / 0.15; // -1..1 across leaf width
      // Taper both ends smoothly into an organic oval banana-leaf silhouette
      const widthTaper = Math.sqrt(Math.max(0.08, 1 - u * u * 0.78));
      const rib = 0.0045 * Math.exp(-Math.pow(v / 0.14, 2));
      const cupUp = 0.011 * (u * u * 0.42 + v * v * 0.58);
      lv[i + 2] = v * 0.15 * widthTaper;
      lv[i + 1] = 0.004 + rib + cupUp;
    }
    const ln: number[] = [];
    VertexData.ComputeNormals(lv, leaf.getIndices()!, ln);
    leaf.setVerticesData(VertexBuffer.PositionKind, lv);
    leaf.setVerticesData(VertexBuffer.NormalKind, ln);
    leaf.material = leafMat;
    leaf.parent = solved;

    // 2. Softly folded damp white silk sash laid neatly on the left
    const silkMat = this.pbr(
      "mem_sash",
      "chanthou_silk_sash_bc",
      "chanthou_silk_sash_n",
      "chanthou_silk_sash_r",
      { doubleSided: true, bump: 1.15, directIntensity: 0.84 },
    );
    for (let layer = 0; layer < 2; layer++) {
      const fold = CreateGround(
        `chp_mem_sash_${layer}`,
        {
          width: 0.155 - layer * 0.012,
          height: 0.115 - layer * 0.01,
          subdivisionsX: 8,
          subdivisionsY: 6,
          updatable: true,
        },
        scene,
      );
      const fv = fold.getVerticesData(VertexBuffer.PositionKind)!;
      for (let i = 0; i < fv.length; i += 3) {
        fv[i + 1] = 0.008 + 0.005 * Math.sin(fv[i] * 35 + layer) * Math.cos(fv[i + 2] * 28);
      }
      const fn: number[] = [];
      VertexData.ComputeNormals(fv, fold.getIndices()!, fn);
      fold.setVerticesData(VertexBuffer.PositionKind, fv);
      fold.setVerticesData(VertexBuffer.NormalKind, fn);
      fold.material = silkMat;
      fold.parent = solved;
      fold.position.set(-0.115, 0.008 + layer * 0.012, 0.01);
      fold.rotation.y = 0.16 - layer * 0.1;
    }

    // 3. Hand-thrown terracotta clay ash bowl + ONE lone lit red-stemmed joss stick
    const clayMat = this.pbr("mem_clay", "khmer_terracotta_bc", "khmer_terracotta_n", undefined, {
      hex: "#a46442",
      roughness: 0.84,
      bump: 1.25,
    });
    const ashMat = this.pbr("mem_ash", "hearth_ash_bc", "hearth_ash_n", undefined, {
      hex: "#78726a",
      roughness: 0.96,
      bump: 1.4,
    });
    const bowl = CreateLathe(
      "chp_mem_bowl",
      {
        shape: [
          new Vector3(0, 0, 0),
          new Vector3(0.036, 0, 0),
          new Vector3(0.056, 0.028, 0),
          new Vector3(0.062, 0.056, 0),
          new Vector3(0.054, 0.058, 0),
          new Vector3(0.048, 0.028, 0),
          new Vector3(0, 0.018, 0),
        ],
        tessellation: 28,
        closed: true,
      },
      scene,
    );
    bowl.material = clayMat;
    bowl.parent = solved;
    bowl.position.set(0.015, 0.004, -0.02);

    const ash = CreateSphere("chp_mem_ash", { diameter: 0.1, segments: 14 }, scene);
    ash.material = ashMat;
    ash.parent = solved;
    ash.scaling.set(1, 0.25, 1);
    ash.position.set(0.015, 0.048, -0.02);

    const redStem = this.plainPbr("mem_red_stem", "#9e1c16", 0.72, 0);
    const stickBody = this.plainPbr("mem_incense_body", "#5b422a", 0.88, 0);
    const emberMat = this.plainPbr("mem_ember", "#ff6818", 0.4, 0, "#ff4808");

    const stem = CreateCylinder(
      "chp_mem_stick_stem",
      { diameter: 0.0032, height: 0.075, tessellation: 8 },
      scene,
    );
    stem.material = redStem;
    stem.parent = solved;
    stem.position.set(0.015, 0.086, -0.02);

    const body = CreateCylinder(
      "chp_mem_stick_body",
      { diameter: 0.004, height: 0.135, tessellation: 8 },
      scene,
    );
    body.material = stickBody;
    body.parent = solved;
    body.position.set(0.015, 0.186, -0.02);

    const ember = CreateSphere("chp_mem_ember", { diameter: 0.0064, segments: 8 }, scene);
    ember.material = emberMat;
    ember.parent = solved;
    ember.position.set(0.015, 0.255, -0.02);

    // Ultra-delicate single wispy curl of incense smoke rising gently from the glowing ember
    const smokeMat = this.plainPbr("mem_smoke_wisp", "#9e9a92", 0.98, 0);
    smokeMat.alpha = 0.095;
    smokeMat.directIntensity = 0.32;
    smokeMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    smokeMat.backFaceCulling = false;
    smokeMat.disableDepthWrite = true;
    this.wellSmokeRibbons = [];
    for (let s = 0; s < 2; s++) {
      const pts: Vector3[] = [];
      for (let k = 0; k <= 14; k++) {
        const f = k / 14;
        pts.push(
          new Vector3(
            Math.sin(f * 5.8 + s * 2.8) * 0.015 * f,
            f * 0.38,
            Math.cos(f * 4.6 + s * 1.9) * 0.012 * f,
          ),
        );
      }
      const wisp = CreateTube(
        `chp_mem_smoke_${s}`,
        {
          path: pts,
          radiusFunction: (i) => 0.0008 + (i / 14) * 0.0032,
          tessellation: 6,
        },
        scene,
      );
      wisp.material = smokeMat;
      wisp.parent = solved;
      wisp.position.set(0.015, 0.258, -0.02);
      wisp.isPickable = false;
      this.wellSmokeRibbons.push({ mesh: wisp, baseX: 0.015, baseZ: -0.02, phase: s * 3.14 });
    }

    const light = new PointLight("chp_mem_ember_light", new Vector3(0.015, 0.34, -0.02), scene);
    light.parent = solved;
    light.diffuse = new Color3(1.0, 0.64, 0.26);
    light.intensity = 0.48;
    light.range = 2.8;
    this.wellEmberLight = light;

    // 4. Smooth arched carved teak comb + silver lotus-bud hairpin resting cleanly on the right
    const combMat = this.pbr("mem_comb", "comb_wood_bc", "comb_wood_n", undefined, {
      hex: "#c49c74",
      roughness: 0.56,
      bump: 1.25,
    });
    const combRoot = new TransformNode("chp_mem_comb", scene);
    combRoot.parent = solved;
    combRoot.position.set(0.115, 0.014, 0.055);
    combRoot.rotation.set(0, -0.45, 0);

    const spine = buildArchedCombSpine("chp_mem_comb_spine", scene, combMat);
    spine.parent = combRoot;
    for (let t = 0; t < 13; t++) {
      const tooth = CreateCylinder(
        `chp_mem_tooth_${t}`,
        { diameterTop: 0.0036, diameterBottom: 0.0014, height: 0.032, tessellation: 6 },
        scene,
      );
      tooth.material = combMat;
      tooth.parent = combRoot;
      tooth.position.set(-0.048 + (t / 12) * 0.096, 0, -0.02);
      tooth.rotation.x = Math.PI / 2;
    }

    const silverMat = this.pbr(
      "mem_silver",
      "brushed_steel_bc",
      "haunt_brass_chased_n",
      undefined,
      {
        hex: "#d6dadf",
        metallic: 0.9,
        roughness: 0.28,
      },
    );
    const pinRoot = new TransformNode("chp_mem_pin", scene);
    pinRoot.parent = solved;
    pinRoot.position.set(0.125, 0.012, -0.045);
    pinRoot.rotation.set(Math.PI / 2, 0.42, 0);

    const pinShaft = CreateCylinder(
      "chp_mem_pin_shaft",
      { diameterTop: 0.0045, diameterBottom: 0.0014, height: 0.135, tessellation: 10 },
      scene,
    );
    pinShaft.material = silverMat;
    pinShaft.parent = pinRoot;

    const pinBud = CreateLathe(
      "chp_mem_pin_bud",
      {
        shape: [
          new Vector3(0, 0, 0),
          new Vector3(0.01, 0.005, 0),
          new Vector3(0.014, 0.014, 0),
          new Vector3(0.009, 0.027, 0),
          new Vector3(0, 0.042, 0),
        ],
        tessellation: 16,
        closed: true,
      },
      scene,
    );
    pinBud.material = silverMat;
    pinBud.parent = pinRoot;
    pinBud.position.set(0, 0.066, 0);

    const appeased = this.progress.appeased;
    this.wellSlabMesh = slab;
    this.markGlowOnly([slab]);
    solved.setEnabled(appeased);
    light.setEnabled(appeased);
    if (!appeased) {
      this.game.interaction.add("interact_well_memorial", [slab], undefined, 0.45);
    }
  }

  // ------------------------------------------------------------------ Interactions & Haunt Triggers

  private onFocus(id: string): void {
    const g = this.game;
    if (id === "interact_tailor_slip") g.hints.show("hint.village.tailorSlip", 4);
    else if (id === "interact_wash_sash") g.hints.show("hint.village.washSash", 4);
    else if (id === "interact_loom_shuttle") g.hints.show("hint.village.loomShuttle", 4);
    else if (id === "interact_loom_web") g.hints.show("hint.village.loomWeb", 4);
    else if (id === "interact_yaymey_box") {
      g.hints.show(
        this.progress.yaymeyBoxOpened
          ? "hint.village.yaymeyBoxOpen"
          : "hint.village.yaymeyBoxLocked",
        4,
      );
    } else if (id === "interact_attic_dummy") g.hints.show("hint.village.atticDummy", 4);
    else if (id === "interact_attic_trunk") g.hints.show("hint.village.atticTrunk", 4);
    else if (id === "interact_well_memorial") g.hints.show("hint.village.wellMemorial", 4);
  }

  private openDoc(reader: DocumentReader, onDone?: () => void): void {
    const g = this.game;
    this.activeReader = reader;
    g.stopInspecting();
    g.satchel.close();
    if (g.sketchbook?.isOpen) g.sketchbook.toggle();
    g.cutscene = true;
    g.gated.holdStill = true;
    g.gated.holdLook = true;
    g.hints.hide();
    g.input.clear();
    document.exitPointerLock?.();
    reader.show(0, () => {
      this.activeReader = null;
      g.cutscene = false;
      g.gated.holdStill = false;
      g.gated.holdLook = false;
      onDone?.();
    });
  }

  private queueEntry(id: string): void {
    if (this.game.sketchbook?.written.has(id)) return;
    if (!this.pendingEntries.includes(id)) this.pendingEntries.push(id);
    const written = new Set([
      ...(this.game.sketchbook?.written ?? []),
      ...this.game.flags.get("sketchbook.written", "").split(",").filter(Boolean),
      id,
    ]);
    this.game.flags.set("sketchbook.written", [...written].join(","));
  }

  /**
   * Interactive Pre-Dawn Wellside Farewell Ritual:
   * 1. Lays Chanthou's damp white silk sash + hairpin/comb on the banana leaf with one lit incense stick.
   * 2. Lets the player speak her true name («ចាន់ធូ» / Chanthou) — wrong guesses trigger her gentle whisper.
   * 3. Plays the voiced Pre-Dawn farewell cutscene in warm dawn mist before easing cleanly into 5:30 AM Dawn.
   */
  private async runWellEndingRitual(): Promise<void> {
    const g = this.game;
    const p = this.progress;
    if (this.ritualModalOpen || this.wellFarewellActive || p.appeased) return;

    this.ritualModalOpen = true;
    g.stopInspecting();
    g.satchel.close();
    if (g.sketchbook?.isOpen) g.sketchbook.toggle();
    g.cutscene = true;
    g.gated.holdStill = true;
    g.gated.holdLook = true;
    g.hints.hide();
    g.input.clear();
    document.exitPointerLock?.();

    const [mx, , mz] = CHANTHOU_SPOTS.wellMemorial;
    const [gx, , gz] = CHANTHOU_SPOTS.wellGhost;
    const wellAt = new Vector3(mx, this.groundAt(mx, mz) + 0.3, mz);
    const ghostAt = new Vector3(gx, this.groundAt(gx, gz), gz);

    // Show the offering preview on the mossy stone as Sora prepares the single incense stick
    this.wellSolvedGroup?.setEnabled(true);
    this.wellEmberLight?.setEnabled(true);
    this.villageAudio?.play("shrinePlace", wellAt, 0.72, 0.92);

    let feedback: string | null = null;
    let chosenCorrect = false;
    try {
      while (!chosenCorrect && !this.root.isDisposed()) {
        const paragraphs = feedback
          ? [t("well.ritual.body1"), feedback]
          : [t("well.ritual.body1"), t("well.ritual.body2")];
        const buttons = [
          ...WELL_NAME_CHOICES.map((c) => (language === "km" ? c.km : c.en)),
          t("well.ritual.stepBack"),
        ];
        const idx = await this.ritualView.show(t("well.ritual.title"), paragraphs, buttons);
        if (this.root.isDisposed() || idx >= WELL_NAME_CHOICES.length) {
          this.ritualView.hide();
          this.wellSolvedGroup?.setEnabled(false);
          this.wellEmberLight?.setEnabled(false);
          return;
        }
        const pick = WELL_NAME_CHOICES[idx];
        const check = p.trySpeakWellName(pick.id);
        if (check === "correct") {
          chosenCorrect = true;
          this.ritualView.hide();
        } else {
          feedback =
            check === "wrong_kanha" ? t("well.ritual.wrongKanha") : t("well.ritual.wrongOther");
          this.ritualView.hide();
          await this.sayLine(
            check === "wrong_kanha" ? "E1-CH-WELL-WRONG-KANHA" : "E1-CH-WELL-WRONG-OTHER",
            ghostAt,
            0.9,
          );
        }
      }
    } finally {
      this.ritualModalOpen = false;
      if (!chosenCorrect) {
        g.cutscene = false;
        g.gated.holdStill = false;
        g.gated.holdLook = false;
      }
    }

    if (!chosenCorrect || this.root.isDisposed()) return;

    // Commit offering & start the voiced Pre-Dawn farewell cutscene!
    const res = p.tryOfferAtWell();
    if (res !== "appeased") {
      g.cutscene = false;
      g.gated.holdStill = false;
      g.gated.holdLook = false;
      return;
    }

    this.wellSolvedGroup?.setEnabled(true);
    this.wellEmberLight?.setEnabled(true);
    g.interaction.remove("interact_well_memorial");
    this.queueEntry("SB-C10");
    void this.saveProgress();

    this.wellFarewellActive = true;
    this.wellFarewellFading = false;
    this.wellFarewellFadeT = 0;
    this.wellApparitionActive = true;
    this.wellApparitionTimer = 0;
    this.wellApparitionPresence = 0.04;

    // Position Sora on the unobstructed south-east side of the brick well so Chanthou & offering frame cleanly
    const standX = -7.55;
    const standZ = 32.05;
    const standY = this.groundAt(standX, standZ) + 0.12;
    const initialYaw = Math.atan2(gx - standX, gz - standZ);
    g.player.teleport(new Vector3(standX, standY, standZ), initialYaw);
    g.player.pitch = 0.04;
    g.player.stabilizeCamera?.();

    this.spawnWellAscendMotes(ghostAt);

    if (this.apparition) {
      const yaw = Math.atan2(mx - gx, mz - gz);
      this.apparition.ground = this.groundAt;
      this.apparition.strobePose(ghostAt, yaw, 0.06, "grieve", 0.35);
      this.apparition.watch(g.camera.globalPosition);
      this.apparition.setPresence(0.04);
    }

    try {
      await this.sayLine("E1-CH-END-SORA1");
      if (this.root.isDisposed()) return;
      await this.sayLine("E1-CH-END-CHANTHOU", ghostAt, 0.94);
      if (this.root.isDisposed()) return;

      // Mournful bowed Khmer tro swell as Chanthou gently ascends and dissolves smoothly into the next life
      this.playFoley("wellSigh", ghostAt, 0.8, "sfx");
      this.wellFarewellFading = true;
      this.wellFarewellFadeT = 0;
      await new Promise<void>((done) => setTimeout(done, 3750));
      if (this.root.isDisposed()) return;

      await this.sayLine("E1-CH-END-SORA2");
      if (this.root.isDisposed()) return;

      g.hints.show("note.wellMemorialAppeased", 5);
    } finally {
      this.wellFarewellActive = false;
      this.wellFarewellFading = false;
      this.wellApparitionActive = false;
      this.clearWellAscendMotes();
      this.apparition?.setPresence(0);
      this.updateApparitionLights(ghostAt, 0, g.player.feet, true);
      g.cutscene = false;
      g.gated.holdStill = false;
      g.gated.holdLook = false;
    }
  }

  /** Creates soft warm golden-white luminous spirit motes that drift skyward as Chanthou passes on. */
  private spawnWellAscendMotes(origin: Vector3): void {
    this.clearWellAscendMotes();
    const scene = this.game.scene;
    const rand = seededRandom(19200112);
    for (let i = 0; i < 18; i++) {
      const mat = new PBRMaterial(`M_chp_ascend_mote_${this.serial++}`, scene);
      mat.albedoColor = new Color3(1, 0.95, 0.82);
      mat.emissiveColor = new Color3(1, 0.88, 0.62);
      mat.emissiveIntensity = 1.6;
      mat.unlit = true;
      mat.alpha = 0;
      mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      mat.needDepthPrePass = false;
      const mote = CreateSphere(
        `chp_ascend_mote_${this.serial++}`,
        { diameter: 0.032 + rand() * 0.028, segments: 6 },
        scene,
      );
      mote.material = mat;
      mote.parent = this.root;
      mote.isPickable = false;
      const angle = rand() * Math.PI * 2;
      const radius = 0.22 + rand() * 0.62;
      const baseY = 0.25 + rand() * 1.45;
      mote.position.set(
        origin.x + Math.cos(angle) * radius,
        origin.y + baseY,
        origin.z + Math.sin(angle) * radius,
      );
      this.wellAscendMotes.push({
        mesh: mote,
        mat,
        angle,
        radius,
        speed: 0.42 + rand() * 0.48,
        baseY,
        phase: rand() * Math.PI * 2,
      });
    }
  }

  private clearWellAscendMotes(): void {
    for (const m of this.wellAscendMotes) {
      m.mesh.dispose();
      m.mat.dispose();
    }
    this.wellAscendMotes = [];
  }

  private beginAtticRafterHaunt(): void {
    if (this.atticHauntActive || this.progress.atticHauntSurvived) return;
    this.atticHauntActive = true;
    this.atticHauntArmed = false;
    this.atticHauntProgress = 0;
    this.atticStepTimer = 0.3;
    this.atticExposedAccum = 0;
    this.atticPausedListen = false;
    this.atticLastPlayerPos.copyFrom(this.game.player.feet);

    if (this.apparition) {
      const start = new Vector3(1.4, 5.27, -17.35);
      const end = new Vector3(4.95, 5.27, -18.55);
      const yaw = Math.atan2(end.x - start.x, end.z - start.z);
      this.apparition.ground = () => 5.27;
      this.apparition.strobePose(start, yaw, 0.22, "stand", 0);
      this.apparition.watch(null);
      this.apparition.setPresence(0.72);
    }
    this.playFoley("collarTurn", new Vector3(1.4, 5.8, -17.35), 0.92, "threat");
    this.villageAudio?.play("preayBreath", new Vector3(2.2, 6.2, -17.8), 1.05, 0.95);
    this.game.hints.show("note.atticRafterStalker", 7);
  }

  private onUse(id: string): void {
    const g = this.game;
    const p = this.progress;

    if (id === "interact_tailor_slip") {
      const newly = p.takeTailorSlip();
      if (newly) {
        this.tailorNode?.setEnabled(false);
        g.interaction.remove("interact_tailor_slip");
        this.villageAudio?.play("shrinePlace", g.camera.globalPosition, 0.52);
        this.queueEntry("SB-C5");
        void this.saveProgress();
      }
      this.openDoc(this.tailorReader, () => {
        g.hints.show("note.tailorSlipTaken", 5.5);
        if (newly) void this.sayLine("E1-CH-TAILOR");
      });
      return;
    }

    if (id === "interact_wash_sash") {
      const hadName = p.nameDiscovered;
      const res = p.tryTakeWashSash(false);
      const discoveredNow = !hadName && p.nameDiscovered;
      if (res === "taken") {
        this.washSashNode?.setEnabled(false);
        g.interaction.remove("interact_wash_sash");
        this.villageAudio?.play("shrinePlace", this.funeralPos, 0.62, 0.92);
        this.queueEntry("SB-C6");
        void this.saveProgress();
        this.openDoc(this.funeralSlipReader, () => {
          g.hints.show("note.washSashTaken", 6);
          void this.sayLine("E1-CH-FUNERAL-SORA").then(() => {
            if (discoveredNow) this.rememberHer();
          });
        });
      }
      return;
    }

    if (id === "interact_loom_shuttle") {
      const newly = p.inspectLoomShuttle();
      this.villageAudio?.play("shrinePlace", g.camera.globalPosition, 0.48);
      if (newly) {
        this.queueEntry("SB-C7");
        void this.saveProgress();
        void this.sayLine("E1-CH-LOOM");
      }
      g.hints.show("note.loomShuttleSeen", 5.5);
      return;
    }

    if (id === "interact_loom_web") {
      const res = p.tryClearLoomWeb();
      const webPos = new Vector3(...CHANTHOU_SPOTS.loomWeb);
      if (res === "need_shuttle") {
        this.villageAudio?.play("wellTug", webPos, 0.58, 1.18);
        g.hints.show("note.loomWebNeedShuttle", 5.5);
        return;
      }
      if (res === "cleared") {
        this.clearLoomWebPhysical();
        this.playFoley("silkSnap", webPos, 0.9, "sfx");
        if (!g.flags.get("ep1.seal1.broken", false)) {
          // Wait until Sora's camera looks up toward the attic stairs before manifesting the apparition!
          this.loomStairGhostPending = true;
          this.loomStairGhostWait = 0;
          this.loomStairGhostTimer = 0;
          this.loomStairGhostPlaced = false;
          this.loomStairStepped = false;
        }
        g.hints.show("note.loomWebCleared", 5.5);
        void this.saveProgress();
      }
      return;
    }

    if (id === "interact_yaymey_box") {
      const res = p.tryOpenYayMeyBox();
      if (res === "locked") {
        this.villageAudio?.play("lockClick", g.camera.globalPosition, 0.62, 0.86);
        g.hints.show("note.yaymeyBoxLocked", 5);
        return;
      }
      if (res === "opened") {
        this.yaymeyPadlock?.setEnabled(false);
        this.villageAudio?.play("lockOpen", g.camera.globalPosition, 0.72);
        this.queueEntry("SB-C8");
        this.queueEntry("SB-C11");
        void this.saveProgress();
      }
      this.openDoc(this.tallyReader, () => {
        if (res === "opened") {
          g.hints.show("note.yaymeyBoxOpened", 6);
          void this.sayLine("E1-CH-YAYMEY");
          if (!g.flags.get("ep1.seal1.broken", false)) {
            this.yaymeyHauntActive = true;
            this.yaymeyHauntTimer = 0;
            this.yaymeyKnockPlayed = false;
            this.yaymeyWindowSeenAt = -1;
            this.yaymeyWindowKnockNext = 3.4;
          }
        }
      });
      return;
    }

    if (id === "interact_attic_dummy") {
      const hadName = p.nameDiscovered;
      const newly = p.takeAtticHairpin();
      const discoveredNow = !hadName && p.nameDiscovered;
      if (newly) {
        this.atticHairpinNode?.setEnabled(false);
        this.villageAudio?.play("shrinePlace", g.camera.globalPosition, 0.58, 1.1);
        this.queueEntry("SB-C9");
        if (discoveredNow) this.rememberHer();
        if (!p.atticHauntSurvived && !g.flags.get("ep1.seal1.broken", false)) {
          this.atticHauntArmed = true;
          this.atticHauntWait = 0;
        }
        void this.saveProgress();
      }
      g.hints.show("note.atticDummyTaken", 5.5);
      return;
    }

    if (id === "interact_attic_trunk") {
      const hadName = p.nameDiscovered;
      if (!p.takeAtticComb()) return;
      const discoveredNow = !hadName && p.nameDiscovered;
      this.atticCombNode?.setEnabled(false);
      g.interaction.remove("interact_attic_trunk");
      this.villageAudio?.play("shrinePlace", g.camera.globalPosition, 0.5, 1.05);
      this.queueEntry("SB-C1");
      g.hints.show("note.atticCombTaken", 5.5);
      void this.saveProgress();
      void this.sayLine("E1-V09-COMB").then(() => {
        if (discoveredNow) this.rememberHer();
      });
      return;
    }

    if (id === "interact_well_memorial") {
      if (p.appeased) return;
      const sealBroken = g.flags.get("ep1.seal1.broken", false);
      if (!sealBroken) {
        if (!p.nameDiscovered) {
          void this.sayLine("E1-CH-WELL-EARLY");
          g.hints.show("note.wellMemorialNeedAttic", 5.5);
        } else {
          this.villageAudio?.play("wellSplash", new Vector3(-9.5, -0.4, 33.0), 0.72, 0.76);
          void this.sayLine("E1-CH-WELL-WAIT");
          g.hints.show("note.wellMemorialWaitSeal", 6.5);
        }
        return;
      }
      if (!g.inventory.has("white_silk_sash")) {
        g.hints.show("note.wellMemorialNeedSash", 5.5);
        return;
      }
      if (!g.inventory.has("servant_hairpin")) {
        g.hints.show("note.wellMemorialNeedKeepsake", 5.5);
        return;
      }
      if (!g.inventory.has("wooden_comb")) {
        g.hints.show("note.wellMemorialNeedComb", 6.5);
        return;
      }
      void this.runWellEndingRitual();
    }
  }

  /**
   * Both halves of her name and her comb in hand: Sora remembers the girl who combed her hair.
   * The attic haunt waits until the memory has been spoken.
   */
  private rememberHer(): void {
    const g = this.game;
    void this.saveProgress();
    void this.sayLine("E1-CH-NAME-FOUND").then(() => {
      if (
        this.progress.atticDummyTaken &&
        !this.progress.atticHauntSurvived &&
        !g.flags.get("ep1.seal1.broken", false)
      ) {
        this.beginAtticRafterHaunt();
      }
    });
  }

  /** True when Sora's camera is aimed closely enough toward `target` so she clearly sees the scare. */
  private facingSpot(target: Vector3, minDot = 0.45): boolean {
    const eye = this.game.camera.globalPosition;
    const to = target.subtract(eye);
    const len = to.length();
    if (len < 0.05) return true;
    const fwd = this.game.camera.getForwardRay().direction;
    return Vector3.Dot(fwd, to.scale(1 / len)) >= minDot;
  }

  // ------------------------------------------------------------------ Live Per-Frame Haunt & Animation Loop

  update(dt: number): void {
    const g = this.game;
    const feet = g.player.feet;
    const postSeal = g.flags.get("ep1.seal1.broken", false);
    let desiredWick = 1;

    this.syncFuneralBundle();
    // 2. Downstairs Funeral Room beside Uncle Sok's coffin: wet footprints -> camera-gated sorrowful apparition
    if (!this.progress.washSashTaken && !postSeal && this.funeralBundleShown) {
      const nearBundle =
        inFuneralRoom(feet) &&
        Math.hypot(feet.x - this.funeralPos.x, feet.z - this.funeralPos.z) < 4.5;
      const stirred = nearBundle;
      if (stirred) {
        desiredWick = Math.min(desiredWick, 0.58);
        if (this.washPrintShown < this.washFootprints.length) {
          this.washStepTimer -= dt;
          if (this.washStepTimer <= 0) {
            this.washStepTimer = 1.05;
            const fp = this.washFootprints[this.washPrintShown];
            this.washPrintShown++;
            this.villageAudio?.play("wetHeel", fp.getAbsolutePosition(), 0.92, 0.96);
            // Arm coffin-side apparition on the 4th wet step so it fires as soon as Sora looks toward the coffin!
            if (this.washPrintShown === this.washFootprints.length && !this.washGlimpsePlayed) {
              this.washGlimpsePending = true;
              this.washGlimpseCueTimer = 0;
            }
          }
        }
        if (
          this.washGlimpsePending &&
          !this.washGlimpsePlayed &&
          !this.apparitionBusy &&
          this.apparition
        ) {
          const [fx, , fz] = CHANTHOU_SPOTS.funeralGhost;
          const coffinSpot = new Vector3(fx, this.groundAt(fx, fz), fz);
          const eyePoint = coffinSpot.add(new Vector3(0, 1.38, 0));
          if (this.facingSpot(eyePoint, 0.42)) {
            this.washGlimpsePending = false;
            this.washGlimpsePlayed = true;
            this.washGlimpseTimer = 0.001;
            this.apparition.ground = this.groundAt;
            this.apparition.strobePose(
              coffinSpot,
              Math.atan2(feet.x - coffinSpot.x, feet.z - coffinSpot.z),
              0.22,
              "grieve",
              0.25,
            );
            this.apparition.watch(g.camera.globalPosition);
            g.atmosphere.scare();
            this.villageAudio?.play("preayBreath", coffinSpot, 1.05, 0.92);
            void this.sayLine("E1-CH-FUNERAL-GHOST", coffinSpot, 1.05);
          } else {
            this.washGlimpseCueTimer -= dt;
            if (this.washGlimpseCueTimer <= 0) {
              this.washGlimpseCueTimer = 2.6;
              this.villageAudio?.play("preayBreath", coffinSpot, 0.96, 0.94);
            }
          }
        }
      }
      for (let i = 0; i < this.washFootprints.length; i++) {
        const fp = this.washFootprints[i];
        const target = stirred && i < this.washPrintShown ? 0.92 : 0;
        fp.visibility += (target - fp.visibility) * Math.min(1, dt * (stirred ? 3.5 : 1.4));
      }
    } else {
      for (const fp of this.washFootprints) {
        if (fp.visibility > 0.005) fp.visibility = Math.max(0, fp.visibility - dt * 0.6);
      }
    }
    if (this.washGlimpseTimer > 0 && this.apparition) {
      this.washGlimpseTimer += dt;
      const [fx, , fz] = CHANTHOU_SPOTS.funeralGhost;
      const gPos = new Vector3(fx, this.groundAt(fx, fz), fz);
      const t = this.washGlimpseTimer;
      if (t >= 3.6) {
        this.washGlimpseTimer = 0;
        this.apparition.setPresence(0);
        this.updateApparitionLights(gPos, 0, feet);
      } else {
        const env = t < 0.35 ? t / 0.35 : Math.max(0, 1 - (t - 2.5) / 1.1);
        this.apparition.setPresence(env * 0.72);
        this.apparition.standStill(dt);
        this.updateApparitionLights(gPos, env * 0.84, feet);
      }
    }

    // 3. Upstairs Loom Room: eerie swaying red ritual strings + heavy loom double-clack + camera-gated Preay at stair landing
    const inLoomRoom =
      Math.abs(feet.y - 2.5) < 0.85 &&
      feet.x > 3.05 &&
      feet.x < 5.95 &&
      feet.z > -21.95 &&
      feet.z < -16.4;
    if (!this.progress.loomWebCleared && this.loomWebSwayNodes.length > 0) {
      const distToWeb = Math.hypot(
        feet.x - CHANTHOU_SPOTS.loomWeb[0],
        feet.z - CHANTHOU_SPOTS.loomWeb[2],
      );
      const nearTension = distToWeb < 3.0 ? 1 + (1 - distToWeb / 3.0) * 1.4 : 1;
      this.loomWebTime += dt * (1.15 + (nearTension - 1) * 0.85);
      for (const s of this.loomWebSwayNodes) {
        const w1 = Math.sin(this.loomWebTime * 1.4 + s.phase);
        const w2 = Math.cos(this.loomWebTime * 2.3 - s.phase * 0.7);
        s.node.rotation.x = s.baseRotX + w1 * s.amp * 0.7 * nearTension;
        s.node.rotation.z = s.baseRotZ + w2 * s.amp * nearTension;
        s.node.rotation.y = s.baseRotY + Math.sin(this.loomWebTime * 0.8 + s.phase) * s.amp * 0.6;
      }
    }
    if (!postSeal && inLoomRoom && !this.loomClackPlayed && !this.progress.loomWebCleared) {
      this.loomClackPlayed = true;
      this.loomClackTimer = 0.001;
      this.playFoley("loomClack", new Vector3(3.95, 3.25, -18.27), 0.96, "threat");
    }
    if (this.loomClackTimer > 0) {
      this.loomClackTimer += dt;
      desiredWick = Math.min(desiredWick, 0.44);
      if (this.loomClackTimer >= 1.55) this.loomClackTimer = 0;
    }
    if (this.loomStairGhostPending && this.apparition) {
      this.loomStairGhostWait += dt;
      const stairTop = new Vector3(5.38, 5.85, -18.88);
      if (!inLoomRoom && feet.y < 3.2 && this.loomStairGhostWait > 2.5) {
        this.loomStairGhostPending = false;
      } else if (this.facingSpot(stairTop, 0.38) || feet.y >= 3.2) {
        this.loomStairGhostPending = false;
        this.loomStairGhostTimer = 0.001;
        this.loomStairGhostPlaced = false;
        this.loomStairStepped = false;
        g.atmosphere.scare();
      }
    }
    if (this.loomStairGhostTimer > 0 && this.apparition) {
      this.loomStairGhostTimer += dt;
      const t = this.loomStairGhostTimer;
      const start = new Vector3(5.38, 5.27, -18.88);
      const end = new Vector3(4.55, 5.27, -17.95);
      if (!this.loomStairGhostPlaced) {
        this.loomStairGhostPlaced = true;
        this.apparition.ground = () => 5.27;
        this.apparition.strobePose(start, Math.PI, 0.2, "stand", 0);
        this.apparition.watch(g.camera.globalPosition);
        this.villageAudio?.play("preayBreath", start, 1.05, 0.94);
      }
      if (t >= 2.4) {
        this.loomStairGhostTimer = 0;
        this.apparition.setPresence(0);
        this.updateApparitionLights(end, 0, feet);
      } else {
        const slide = Math.max(0, (t - 0.95) / 1.45);
        const cur = Vector3.Lerp(start, end, slide);
        const dir = slide > 0 ? end.subtract(start) : feet.subtract(cur);
        this.apparition.follow(dt, cur, dir, true);
        this.apparition.watch(slide < 0.45 ? g.camera.globalPosition : null);
        const env = t < 0.25 ? t / 0.25 : t < 1.65 ? 1 : Math.max(0, (2.4 - t) / 0.75);
        this.apparition.setPresence(env * 0.78);
        this.updateApparitionLights(cur, env * 0.88, feet);
        if (!this.loomStairStepped && t > 0.35) {
          this.loomStairStepped = true;
          this.villageAudio?.play("ghostStepsHouse", cur, 1.12, 1.0);
        }
      }
    }

    // 4. Yay Mey's Room: smooth animated lid + camera-gated "Breaking the Silence" (door shudder + shutter knocks -> Preay face at bars when Sora looks!)
    if (this.yaymeyLidPivot && this.progress.yaymeyBoxOpened && this.yaymeyLidAngle < 1.65) {
      this.yaymeyLidAngle = Math.min(1.65, this.yaymeyLidAngle + dt * 2.6);
      this.yaymeyLidPivot.rotation.x = this.yaymeyLidAngle;
    }
    if (this.yaymeyHauntActive) {
      this.yaymeyHauntTimer += dt;
      const t = this.yaymeyHauntTimer;
      const winPos = new Vector3(...CHANTHOU_SPOTS.yaymeyWindow);
      const inYayMeyRoom =
        Math.abs(feet.y - 2.5) < 0.85 &&
        feet.x > 2.4 &&
        feet.x < 6.2 &&
        feet.z > -16.6 &&
        feet.z < -11.2;

      if (t < 0.75 && this.yaymeyDoorMesh && this.yaymeyDoorBasePos) {
        if (t - dt <= 0) {
          this.villageAudio?.play("doorCreak", this.yaymeyDoorBasePos, 0.88, 0.9);
        }
        const shake = Math.sin(t * 42) * 0.008 * (1 - t / 0.75);
        this.yaymeyDoorMesh.position.x = this.yaymeyDoorBasePos.x + shake;
      } else if (this.yaymeyDoorMesh && this.yaymeyDoorBasePos) {
        this.yaymeyDoorMesh.position.copyFrom(this.yaymeyDoorBasePos);
      }

      if (!this.yaymeyKnockPlayed && t >= 1.0) {
        this.yaymeyKnockPlayed = true;
        this.playFoley("shutterKnock", winPos, 1.05, "threat");
        this.villageAudio?.play("preayBreath", winPos, 0.96, 0.92);
      }

      // Hold the window face apparition until Sora actually rotates her camera toward the barred window!
      if (this.apparition && !this.atticHauntActive && !this.wellApparitionActive) {
        const ghostAt = new Vector3(winPos.x + 0.36, 2.18, winPos.z);
        if (this.yaymeyWindowSeenAt < 0) {
          if (!inYayMeyRoom && t > 1.5) {
            this.yaymeyHauntActive = false;
          } else if (t >= 1.1 && this.facingSpot(winPos, 0.46)) {
            this.yaymeyWindowSeenAt = t;
            this.apparition.ground = () => 2.18;
            this.apparition.strobePose(ghostAt, -Math.PI / 2, 0.24, "stand", 0);
            this.apparition.watch(g.camera.globalPosition);
            g.atmosphere.scare();
            this.villageAudio?.play("preayBreath", winPos, 1.08, 0.92);
            this.villageAudio?.play("preayNeck", winPos, 0.98, 0.94);
          } else if (t >= this.yaymeyWindowKnockNext) {
            this.yaymeyWindowKnockNext = t + 2.6;
            this.playFoley("shutterKnock", winPos, 0.98, "threat");
            this.villageAudio?.play("preayBreath", winPos, 0.92, 0.9);
          } else if (t > 14.0) {
            this.yaymeyHauntActive = false;
          }
        } else {
          const shown = t - this.yaymeyWindowSeenAt;
          if (shown < 4.2) {
            const env =
              shown < 0.35 ? shown / 0.35 : shown < 2.8 ? 1 : Math.max(0, 1 - (shown - 2.8) / 1.4);
            const retreat = shown > 2.8 ? ((shown - 2.8) / 1.4) * 0.28 : 0;
            const livePos = new Vector3(ghostAt.x + retreat, ghostAt.y - retreat * 0.45, ghostAt.z);
            this.apparition.ground = () => livePos.y;
            this.apparition.follow(dt, livePos, g.camera.globalPosition.subtract(livePos), true);
            this.apparition.setPresence(env * 0.86);
            this.apparition.watch(g.camera.globalPosition);
            this.updateApparitionLights(livePos, env * 1.0, g.camera.globalPosition);
            desiredWick = Math.min(desiredWick, 1 - 0.56 * env);
          } else {
            this.apparition.setPresence(0);
            this.updateApparitionLights(ghostAt, 0, g.camera.globalPosition);
            this.yaymeyHauntActive = false;
          }
        }
      } else if (t >= 5.8) {
        this.yaymeyHauntActive = false;
      }
    }

    // 5. Attic: camera-gated Rafter Stalker haunt — waits until Sora faces the attic rafters so she clearly sees her!
    const inAttic = feet.y > 4.65;
    if (!postSeal && inAttic && this.atticHauntArmed && !this.atticHauntActive) {
      this.atticHauntWait += dt;
      const rafterLookPoint = new Vector3(2.4, 6.2, -17.7);
      if (this.facingSpot(rafterLookPoint, 0.35) || this.atticHauntWait >= 4.0) {
        this.atticHauntArmed = false;
        if (this.atticDummyNode && !this.atticDummyTurned) {
          this.atticDummyTurned = true;
          const dummyPos = this.atticDummyNode.getAbsolutePosition();
          this.atticDummyNode.rotation.y = Math.atan2(feet.x - dummyPos.x, feet.z - dummyPos.z);
          this.playFoley("collarTurn", dummyPos, 0.92, "threat");
        }
        g.atmosphere.scare();
        this.beginAtticRafterHaunt();
      }
    }
    if (this.atticHauntActive) {
      if (!inAttic) {
        this.atticHauntActive = false;
        this.apparition?.setPresence(0);
        this.updateApparitionLights(Vector3.Zero(), 0, feet);
      } else {
        const moveSpeed =
          dt > 1e-4
            ? Math.hypot(feet.x - this.atticLastPlayerPos.x, feet.z - this.atticLastPlayerPos.z) /
              dt
            : 0;
        this.atticLastPlayerPos.copyFrom(feet);

        const lampOpen = this.vigil.lamp.state === "open";
        const quietAndDark = !lampOpen && moveSpeed < 0.55;
        const start = new Vector3(1.4, 5.27, -17.35);
        const end = new Vector3(4.95, 5.27, -18.55);

        // Suspense beat: pauses briefly at mid-rafter (~55%) listening in the dark before moving on
        const listeningPause =
          quietAndDark && this.atticHauntProgress > 0.52 && this.atticHauntProgress < 0.62;
        if (listeningPause && !this.atticPausedListen) {
          this.atticPausedListen = true;
          this.villageAudio?.play("preayBreath", Vector3.Lerp(start, end, 0.56), 1.02, 0.9);
        }

        if (quietAndDark) {
          this.atticExposedAccum = Math.max(0, this.atticExposedAccum - dt * 1.5);
          this.atticHauntProgress += dt / (listeningPause ? 12.0 : 6.4);
        } else {
          this.atticExposedAccum += dt;
          this.atticHauntProgress += dt / 14.0;
          desiredWick = Math.min(desiredWick, 0.22);
          if (this.atticExposedAccum >= 1.15) {
            this.atticExposedAccum = 0;
            this.atticHauntProgress = Math.max(0.15, this.atticHauntProgress - 0.18);
            const gPos = this.apparition?.position ?? end;
            this.villageAudio?.play("ghostRattle", gPos, 0.95, 0.98);
            this.villageAudio?.play("preayBreath", gPos, 1.05, 1.04);
            g.hints.show("note.atticRafterCaught", 5);
          }
        }

        const t = Math.min(1, this.atticHauntProgress);
        const curPos = Vector3.Lerp(start, end, t);
        if (this.apparition) {
          const lookAtTarget = listeningPause || !quietAndDark ? feet : end;
          const dir = lookAtTarget.subtract(curPos);
          this.apparition.follow(dt, curPos, dir, true);
          this.apparition.watch(listeningPause || !quietAndDark ? g.camera.globalPosition : null);
          const fade = t > 0.82 ? Math.max(0, (1 - t) / 0.18) : Math.min(1, t / 0.12);
          this.apparition.setPresence(fade * 0.82);
          this.updateApparitionLights(curPos, fade * 0.95, feet);
        }

        this.atticStepTimer -= dt;
        if (this.atticStepTimer <= 0 && !listeningPause) {
          this.atticStepTimer = 4.6;
          this.villageAudio?.play("ghostStepsHouse", curPos, quietAndDark ? 1.05 : 1.18, 1.0);
        }

        if (this.atticHauntProgress >= 1) {
          this.atticHauntActive = false;
          this.apparition?.setPresence(0);
          this.updateApparitionLights(Vector3.Zero(), 0, feet);
          this.progress.markAtticHauntSurvived();
          this.villageAudio?.play("preayBreath", end, 0.85, 0.86);
          g.hints.show("note.atticRafterCleared", 5.5);
          void this.saveProgress();
        }
      }
    }

    // 6. Brick Village Well: deep shaft splashes before appeasement + Silent Appeasement Apparition
    if (!this.progress.appeased && !postSeal) {
      const wellDist = Math.hypot(
        feet.x - CHANTHOU_SPOTS.wellMemorial[0],
        feet.z - CHANTHOU_SPOTS.wellMemorial[2],
      );
      if (wellDist < 5.0 && feet.y < 1.5) {
        this.wellSplashCooldown -= dt;
        if (this.wellSplashCooldown <= 0) {
          this.wellSplashCooldown = 13.5 + Math.random() * 4.0;
          this.villageAudio?.play("wellSplash", new Vector3(-9.5, -0.4, 33.0), 0.66, 0.78);
        }
      }
    }
    if (this.wellFarewellActive && this.apparition) {
      this.wellApparitionTimer += dt;
      const [gx, , gz] = CHANTHOU_SPOTS.wellGhost;
      const gPos = new Vector3(gx, this.groundAt(gx, gz), gz);

      // Gently frame the brick well, glowing incense stick, and Chanthou across the rim
      const eye = g.camera.globalPosition;
      const dx = gx - eye.x;
      const dz = gz - eye.z;
      const dy = gPos.y + 1.18 - eye.y;
      const targetYaw = Math.atan2(dx, dz);
      const targetPitch = -Math.atan2(dy, Math.max(0.4, Math.hypot(dx, dz)));
      const yawDiff = Math.atan2(
        Math.sin(targetYaw - g.player.yaw),
        Math.cos(targetYaw - g.player.yaw),
      );
      const k = Math.min(1, dt * 2.4);
      g.player.yaw += yawDiff * k;
      g.player.pitch += (targetPitch - g.player.pitch) * k;

      let liftY = 0;
      if (this.wellFarewellFading) {
        this.wellFarewellFadeT += dt;
        const u = Math.min(1, this.wellFarewellFadeT / 3.6);
        // Smooth peaceful ascension: gently glides upward and dissolves evenly to 0 like passing to the next life
        this.wellApparitionPresence = 0.92 * Math.pow(1 - u, 1.75);
        liftY = Math.pow(u, 1.35) * 0.92;
        for (const m of this.wellAscendMotes) {
          const t = this.wellFarewellFadeT;
          const a = m.angle + t * 0.55;
          const r = m.radius * (1 + u * 0.35);
          m.mesh.position.set(
            gx + Math.cos(a) * r,
            gPos.y + m.baseY + t * m.speed,
            gz + Math.sin(a) * r,
          );
          const pulse = 0.72 + 0.28 * Math.sin(t * 4.2 + m.phase);
          const fadeIn = Math.min(1, u * 4.5);
          const fadeOut = Math.pow(Math.max(0, 1 - u), 1.3);
          m.mat.alpha = fadeIn * fadeOut * 0.82 * pulse;
        }
      } else {
        this.wellApparitionPresence = Math.min(0.92, this.wellApparitionPresence + dt * 0.45);
        for (const m of this.wellAscendMotes) {
          const t = this.wellApparitionTimer;
          const a = m.angle + t * 0.22;
          m.mesh.position.set(
            gx + Math.cos(a) * m.radius,
            gPos.y + m.baseY + Math.sin(t * 1.4 + m.phase) * 0.08,
            gz + Math.sin(a) * m.radius,
          );
          m.mat.alpha = Math.min(0.28, this.wellApparitionPresence * 0.26);
        }
      }
      this.apparition.watch(this.wellFarewellFading ? null : g.camera.globalPosition);
      this.apparition.standStill(dt);
      if (liftY > 0) {
        this.apparition.root.position.y = gPos.y + liftY;
      }
      this.apparition.setPresence(this.wellApparitionPresence);
      this.updateApparitionLights(
        new Vector3(gx, gPos.y + liftY, gz),
        this.wellApparitionPresence,
        feet,
        true,
      );
    }

    // Drift delicate vertical incense smoke wisps & amber ember glow once appeased
    if (this.progress.appeased && this.wellSolvedGroup?.isEnabled()) {
      this.wellSmokeTime += dt;
      for (const r of this.wellSmokeRibbons) {
        r.mesh.rotation.y = this.wellSmokeTime * 0.55 + r.phase;
        r.mesh.position.x = r.baseX + Math.sin(this.wellSmokeTime * 1.1 + r.phase) * 0.005;
        r.mesh.position.z = r.baseZ + Math.cos(this.wellSmokeTime * 0.9 + r.phase) * 0.005;
      }
      if (this.wellEmberLight) {
        this.wellEmberLight.intensity = 0.45 + 0.07 * Math.sin(this.wellSmokeTime * 7.1);
      }
    }

    // Apply lamp wick chill cleanly without overwriting other horror directors when dormant
    if (this.lights) {
      if (desiredWick < 0.995) {
        this.lights.wick = Math.min(this.lights.wick, desiredWick);
        this.wasChillingWick = true;
      } else if (this.wasChillingWick) {
        this.lights.wick = 1;
        this.wasChillingWick = false;
      }
    }

    // Flush pending sketchbook discoveries silently into the notebook without yanking the book open
    if (this.pendingEntries.length && this.handsFree && !g.inspecting && !g.subtitles.active) {
      const next = this.pendingEntries.shift()!;
      if (!g.sketchbook?.written.has(next)) g.sketchbook?.record(next);
    }
  }

  /**
   * Stops active Foley sounds/haunts/documents and re-syncs all 6 puzzle props, interactions,
   * and the loom-web physics collider to `game.flags` after an in-place checkpoint rollback.
   */
  resetForRetry(): void {
    const g = this.game;
    const p = this.progress;

    if (this.activeReader) {
      this.activeReader.close();
      this.activeReader = null;
    }
    if (this.ritualModalOpen) {
      this.ritualView.hide();
      this.ritualModalOpen = false;
    }
    this.wellFarewellActive = false;
    this.wellFarewellFading = false;
    this.clearWellAscendMotes();
    for (const s of this.liveSounds) {
      s.stop();
      s.dispose();
    }
    this.liveSounds.clear();

    // Halt all transient haunts, apparitions & wick chills
    this.washGlimpsePending = false;
    this.washGlimpseCueTimer = 0;
    this.washGlimpseTimer = 0;
    this.washGlimpsePlayed = false;
    this.washPrintShown = 0;
    for (const fp of this.washFootprints) fp.visibility = 0;

    this.loomClackPlayed = false;
    this.loomClackTimer = 0;
    this.loomStairGhostPending = false;
    this.loomStairGhostWait = 0;
    this.loomStairGhostTimer = 0;
    this.loomStairGhostPlaced = false;
    this.loomStairStepped = false;

    this.yaymeyHauntActive = false;
    this.yaymeyHauntTimer = 0;
    this.yaymeyKnockPlayed = false;
    this.yaymeyWindowSeenAt = -1;
    if (this.yaymeyDoorMesh && this.yaymeyDoorBasePos) {
      this.yaymeyDoorMesh.position.copyFrom(this.yaymeyDoorBasePos);
    }

    this.atticHauntArmed = false;
    this.atticHauntActive = false;
    this.atticHauntProgress = 0;
    this.atticExposedAccum = 0;
    this.atticPausedListen = false;
    this.atticDummyTurned = false;
    if (this.atticDummyNode) this.atticDummyNode.rotation.y = 0;

    this.wellApparitionActive = false;
    this.wellApparitionTimer = 0;
    this.apparition?.setPresence(0);
    if (this.ghostKey) this.ghostKey.intensity = 0;
    if (this.ghostRim) this.ghostRim.intensity = 0;
    if (this.lights && this.wasChillingWick) {
      this.lights.wick = 1;
      this.wasChillingWick = false;
    }
    this.pendingEntries.length = 0;

    // 1. Tailor slip
    this.tailorNode?.setEnabled(!p.tailorTaken);
    g.interaction.remove("interact_tailor_slip");
    if (!p.tailorTaken && this.tailorInteractMeshes.length) {
      g.interaction.add(
        "interact_tailor_slip",
        this.tailorInteractMeshes,
        this.tailorGlowMeshes,
        0.45,
      );
    }

    // 2. Wash room damp silk sash & brass key
    // Re-seat the bundle for the checkpoint's own story state (force one full sync).
    this.funeralBundleShown = !(!p.washSashTaken && this.bundleLeft());
    this.syncFuneralBundle();
    this.atticCombNode?.setEnabled(!p.atticCombTaken);
    g.interaction.remove("interact_attic_trunk");
    if (!p.atticCombTaken && this.atticCombMeshes.length) {
      const trunk = this.atticCombNode?.parent;
      const meshes =
        trunk instanceof TransformNode ? trunk.getChildMeshes(false) : this.atticCombMeshes;
      g.interaction.add("interact_attic_trunk", meshes, this.atticCombMeshes, 0.45);
    }

    // 3. Loom room red-cord attic stair barrier & physics collider
    if (p.loomWebCleared) {
      this.clearLoomWebPhysical();
    } else {
      this.loomWebRoot?.setEnabled(true);
      this.ensureLoomWebCollider();
      g.interaction.remove("interact_loom_web");
      if (this.loomWebInteractMeshes.length) {
        g.interaction.add(
          "interact_loom_web",
          this.loomWebInteractMeshes,
          this.loomWebGlowMeshes,
          0.34,
        );
      }
    }

    // 4. Yay Mey's oxblood lacquer box & padlock
    this.yaymeyLidAngle = p.yaymeyBoxOpened ? 1.65 : 0;
    if (this.yaymeyLidPivot) this.yaymeyLidPivot.rotation.x = this.yaymeyLidAngle;
    this.yaymeyPadlock?.setEnabled(!p.yaymeyBoxOpened);

    // 5. Attic hairpin on dressmaker's dummy
    this.atticHairpinNode?.setEnabled(!p.atticDummyTaken);

    // 6. Brick Village Well curb memorial
    this.wellSolvedGroup?.setEnabled(p.appeased);
    this.wellEmberLight?.setEnabled(p.appeased);
    g.interaction.remove("interact_well_memorial");
    if (!p.appeased && this.wellSlabMesh) {
      g.interaction.add("interact_well_memorial", [this.wellSlabMesh], undefined, 0.45);
    }
  }

  dispose(): void {
    if (this.activeReader) {
      this.activeReader.close();
      this.activeReader = null;
      this.game.cutscene = false;
      this.game.gated.holdStill = false;
      this.game.gated.holdLook = false;
    }
    this.ritualView.hide();
    this.ritualView.panel.remove();
    this.ritualModalOpen = false;
    this.wellFarewellActive = false;
    this.wellFarewellFading = false;
    this.clearWellAscendMotes();
    this.clearLoomWebPhysical();
    if (this.lights && this.wasChillingWick) {
      this.lights.wick = 1;
      this.wasChillingWick = false;
    }
    for (const s of this.liveSounds) s.dispose();
    this.liveSounds.clear();
    this.foleyBuffers.clear();
    this.apparition?.dispose();
    this.apparition = null;
    this.ghostKey?.dispose();
    this.ghostRim?.dispose();
    this.wellEmberLight?.dispose();
    this.root.dispose(false, true);
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    for (const dt of this.dynTextures) dt.dispose();
  }
}
