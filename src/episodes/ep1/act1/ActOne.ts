import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Material } from "@babylonjs/core/Materials/material";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Game } from "@/core/Game";
import { t } from "@/data/strings";
import { loadArea, type Area } from "@/core/areaLoader";
import { seededRandom } from "@/audio/synth";
import { dawnBirds, villageRain } from "@/audio/sounds/nightSounds";
import { Soundscape } from "./Soundscape";
import { DreadScore } from "@/audio/DreadScore";
import { RainStreaks } from "@/render/weather/Rain";
import { VillageLights } from "./VillageLights";
import { StormSky } from "@/render/weather/StormSky";
import { ForestBorder } from "./ForestBorder";
import { TallGrass } from "./TallGrass";
import { OldForest } from "./OldForest";
import { OldShrine } from "../village/OldShrine";
import { loadOldShrine } from "../village/OldShrineModel";
import { SHRINE_PAGE_TAKEN } from "../data/shrineRite";
import { Draught } from "../data/draught";
import { TreeOmens } from "./TreeOmens";
import { blendPathGround } from "./pathGround";
import { GROW_FOREST, PLAY } from "../data/forestBorder";
import { FOREST_BOUNDS } from "../data/oldForestPath";
import { ROOFS } from "../data/farmLayout";
import { DAWN_LOOK } from "@/render/nightLook";
import { FUNERAL_LOOK, HOUSE_LOOK, LAMP_OUT, SLATS, VILLAGE_NIGHT } from "../data/villageLook";
import { DAWN_GRADE, NIGHT_GRADE } from "@/render/nightGrade";
import { GROUND_MIST } from "../data/forestAtmosphere";
import { forestMistField, spawnForestWisp } from "./forestMist";
import { LowGroundMist } from "@/render/LowGroundMist";
import { EaveDrips } from "./EaveDrips";
import { warmSceneViews } from "@/render/warmSceneViews";
import { applyFoliageWind } from "@/render/FoliageWind";
import { gradeJungle } from "./jungleGrade";
import { bakePlantHeights, type PlantSite } from "@/render/plantHeights";
import { snapToGround } from "@/render/groundSnap";
import { WindAudio, stingGust } from "../audio/WindAudio";
import { Vigil } from "./Vigil";
import { NightLife } from "./NightLife";
import { NeakTa } from "../entities/NeakTa";
import { Preay } from "../entities/Preay";
import { BetelOffering } from "./BetelOffering";
import { ArrivalModels } from "./ArrivalModels";
import { ActOneBeats, CP2_FEET } from "./ActOneBeats";
import { TENT_FLAME_MESH } from "../data/arrival";
import { inHouseRooms, underFuneralFloor } from "../data/funeral";
import { OfferingModels } from "./OfferingModels";
import { SokRoomModels } from "../act2/SokRoomModels";
import { SokInvestigation } from "../act2/SokInvestigation";
import { WalkerModels } from "../act2/WalkerModels";
import { HallwayWalker } from "../act2/HallwayWalker";
import { CP3_FEET, CP3_YAW } from "../data/walker";
import { DeskModels, moveListeningChair, moveStudyShelves } from "../act2/DeskModels";
import { DeskInvestigation } from "../act2/DeskInvestigation";
import { CP4_FEET, CP4_YAW, FAILING_LAMPS } from "../data/desk";
import { HuntModels } from "../act3/HuntModels";
import { UnderHouseHunt } from "../act3/UnderHouseHunt";
import { CP5_FEET, CP5_YAW } from "../data/hunt";
import { DawnResolution } from "../resolution/DawnResolution";
import { FinalRitual } from "../act3/FinalRitual";
import { CP6_FEET, CP6_YAW } from "../data/ritual";
import { ChestModels, cutChestRecess } from "../act3/ChestModels";
import { CorpseModels } from "../act3/CorpseModels";
import { ChestInvestigation } from "../act3/ChestInvestigation";
import { SavePoint } from "@/systems/saves/SavePoint";
import type { SaveData } from "@/systems/saves/SaveData";
import { PhraPhum } from "./PhraPhum";
import { placeMotoCub } from "../village/MotoCub";
import { KrasueEncounter } from "../entities/KrasueEncounter";
import { KrasueFlyer } from "../entities/KrasueFlyer";
import { DEV_SPOTS } from "../data/devSpots";
import { FuneralRoom } from "./FuneralRoom";
import { VillageHintGuide } from "./VillageHintGuide";
import { applySkyShelter } from "@/render/skyShelter";
import { HOUSE_SHELTER } from "../data/shelter";
import { BarnGate, BARN_GATE_MESH } from "../act3/BarnGate";
import { Trapdoor, TRAPDOOR_MESH } from "./Trapdoor";
import { loadHutComb } from "../village/hutComb";
import { ChanthouClues } from "../village/ChanthouClues";
import { ChanthouPuzzle } from "../village/ChanthouPuzzle";
import { CHANTHOU_FLAGS } from "../data/chanthouPuzzle";
import { buildIncenseBurners } from "./incenseBurners";
import { addKitchenMatches, clearGalleryDoorway } from "./houseAccess";
import { houseBetween } from "../data/houseSight";
import { cullVillageRoad, dressVillageRoad, ROAD_NORTH_EDGE } from "./villageRoadLook";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { leafScreens, type LeafScreen } from "@/shared/sight";
import { VillageAudio, ep1AudioUrls } from "../audio/VillageAudio";
import { VillageVoice } from "../audio/VillageVoice";
import { VillageHorrorDirector } from "../village/VillageHorrorDirector";
import { VigilGhostEncounter } from "../village/VigilGhostEncounter";
import { wireShopLamps } from "../village/ShopHaunts";
import { KrasueObstacles } from "../village/KrasueObstacles";
import { VillagePuzzles } from "../village/VillagePuzzles";
import { openWalkableShopInteriors } from "../village/openShopInteriors";
import {
  buildVillageSolidColliders,
  captureVillageColliderBoxes,
  type ColliderBox,
} from "../village/VillageColliders";
import { buildVillageKhmerProps } from "../village/VillageKhmerProps";
import { buildFuneralCanopy } from "../village/FuneralCanopy";
import { clearOldFuneral, FuneralProps, type FuneralStage } from "../village/FuneralProps";
import { applyVillageDetailPass, uprightLadders } from "../village/VillageDetailPass";
import { HUT_LAMP_FLAME } from "../data/villageHaunts";
import { applyVillagePropsPass, placeMovedFlames } from "../village/VillagePropsPass";
import { tuckSokSuitcasesToWall } from "../village/UnderHouseUpgrades";
import { applyShopDetailPass } from "../village/ShopDetailPass";
import { addYardGateSolids } from "../village/YardGate";
import { refineVillageIncense, VillageIncense, type BurningTip } from "../village/VillageIncense";
import { applyFuneralTextures } from "../village/FuneralTextures";
import { ALTAR_GLOW, refineHallAltar } from "../village/HallAltar";
import { refineShrines } from "../village/ShrineOfferings";
import { applyVillageRealisticUpgrades } from "../village/VillageRealisticUpgrades";
import {
  enhanceVillageMaterials,
  installDawnEnvironment,
  installMonsoonNightEnvironment,
} from "../shared/NightLookCraft";
import { EpisodeClockUi } from "../clock/EpisodeClock";
import { Objectives } from "@/ui/html/StoryUi";
import type { StringKey } from "@/data/strings";
import { villageQuestObjectives } from "./villageObjectives";
import { ChaseMusic } from "../audio/ChaseMusic";
import { SurvivalAudio } from "../audio/SurvivalAudio";
import { ActThreeEscape } from "../act3/ActThreeEscape";
import { SurvivalOverlay } from "@/ui/html/SurvivalOverlay";
import {
  SAVE_SHRINE_POSITION,
  SAVE_SHRINE_LOCATION,
  inSaveShrineClearing,
} from "../data/saveShrine";

const SMALL_PROP_RADIUS = 0.35;
const SMALL_PROP_DISTANCE = 14;
const PLANT_DISTANCE: Record<string, number> = { low: 40, medium: 48, high: 60 };
const FLASH_MIST: readonly [number, number, number] = [0.15, 0.19, 0.29];
const FARM_GRASS = false;
const PLANTS =
  /^(M_(banana|palm|tree_leaves|bamboo|grass|forest_|coconut|wet_bark|flora_|paddy_)|shrub_|fern_|pachira_|grass_medium|moss_01|island_tree)/;
const CONTINUOUS_TIMER_FLAGS = new Set([
  "ep1.act3.seconds",
  "ep1.portrait.seconds",
  "ep1.corpse.unseenSeconds",
]);

/**
 * Episode 1 village: redesigned Asian psychological horror, 4 interconnected village puzzles
 * & obstacles, upgraded Preay & rice-field Krasue, Episode 1 Night Clock, and mastered CC0
 * spatial sound system, carrying cleanly through CP1–CP6 and Dawn.
 */
export class ActOne {
  area!: Area;
  lights!: VillageLights;
  private rain!: RainStreaks;
  private sky!: StormSky;
  border!: ForestBorder;
  /** The old forest behind the farm, its trail and its thread (data/oldForest). */
  forest!: OldForest;
  /** The abandoned spirit house in its clearing, and what it does. */
  oldShrine!: OldShrine;
  funeralRoom!: FuneralRoom;
  private incense!: VillageIncense;
  private firePotBase: Vector3 | null = null;
  private funeralProps!: FuneralProps;
  grass: TallGrass | null = null;
  readonly draught = new Draught();
  omens: TreeOmens | null = null;
  private drips!: EaveDrips;
  vigil!: Vigil;
  night!: NightLife;
  betel!: BetelOffering;
  beats!: ActOneBeats;
  investigation!: SokInvestigation;
  walker!: HallwayWalker;
  desk!: DeskInvestigation;
  clues!: ChanthouClues;
  chanthouPuzzle!: ChanthouPuzzle;
  hunt!: UnderHouseHunt;
  chest!: ChestInvestigation;
  escape!: ActThreeEscape;
  ritual!: FinalRitual;
  resolution!: DawnResolution;
  saveShrine!: PhraPhum;
  krasue!: KrasueEncounter;
  barnGate!: BarnGate;
  trapdoor!: Trapdoor;
  villageAudio!: VillageAudio;
  voice!: VillageVoice;
  survivalAudio!: SurvivalAudio;
  chaseMusic!: ChaseMusic;
  neakTa!: NeakTa;
  horror!: VillageHorrorDirector;
  vigilGhost!: VigilGhostEncounter;
  krasueObstacles!: KrasueObstacles;
  hintGuide!: VillageHintGuide;
  puzzles!: VillagePuzzles;
  clock!: EpisodeClockUi;

  private readonly survivalUi = new SurvivalOverlay();

  private resolutionDelay = 0;
  private preDawnEntered = false;
  private postMemorialDelay = 0;
  private ghostsLaid = false;
  private running = false;
  private lowMist: LowGroundMist | null = null;
  private readonly rainAt = new Vector3();
  private rainSound: StaticSound | null = null;
  private rainTargetVolume = 0;
  private rainFade = 0;
  private rainBaseRate = 2500;
  private score = new DreadScore(null);
  private soundscape!: Soundscape;
  private windAudio!: WindAudio;
  private plantSites: PlantSite[] = [];
  private leafScreens: LeafScreen[] = [];
  private wasFlashing = false;
  private candlelit = 0;
  private housebound = 0;
  private lampOffAdapt = 0;
  private slats = 0;
  private readonly objectives = new Objectives();
  private objectivesVisible = false;
  private objectivesDirty = true;
  private lastWalkerActive = false;
  private lastLowOilBucket = -1;
  private lastIncenseWarning = -1;
  private lastIncenseCountdown = -1;
  private lastVigilGhostActive = false;
  private lastLampBurning: boolean | null = null;
  private saveShrineNoticed = false;
  private readonly thunderTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly upstairsInterior: Mesh[] = [];
  private readonly atticInterior: Mesh[] = [];
  private readonly underHouseInterior: Mesh[] = [];
  private readonly roadZone: Mesh[] = [];
  private readonly outdoorGroundClutter: Mesh[] = [];
  private readonly behindHouseZone: { mesh: Mesh; clutter: boolean }[] = [];
  private upstairsVisible = true;
  private atticVisible = true;
  private underHouseVisible = true;
  private roadVisible = true;
  private outdoorGroundVisible = true;
  private behindHouseMode = 2;
  private warmupAudio: {
    rain: Promise<AudioBuffer | null>;
    village: Promise<void>;
    survival: Promise<void>;
    score: Promise<void>;
    wind: Promise<void>;
    quiet: Promise<void>;
  } | null = null;

  constructor(private readonly game: Game) {}

  async load(): Promise<void> {
    const game = this.game;
    const burning: BurningTip[] = [];
    let movedFlames = new Map<string, Vector3>();
    let villageSolidBoxes: ColliderBox[] = [];
    let funeralStage: FuneralStage = { cups: [], rests: [], easelFloor: 0 };
    this.border = new ForestBorder(game.scene, game.preset);
    this.forest = new OldForest(game.scene, game.preset, this.border);
    const structGuard =
      /(wall|roof|floor|ceiling|beam|joist|rafter|stilt|post|pillar|column|plinth|stair|window|shutter|veranda|balcony|porch|eave|gable|truss|gutter|facade|frame|curtain|cloth|ground|track|water|paddy)/i;
    this.area = await loadArea(game.scene, "ep1", "ep1_area_village", {
      cellSize: 48,
      planar: true,
      keep: [
        /^tingmong_\d+$/,
        "neakta_stone_watch",
        "door_sok_padlock",
        "kanha_rocking_chair",
        "shed_padlock",
        TENT_FLAME_MESH,
        /^house_flame_[\d_]+$/,
        /^fu_bulb/,
        // The vigil tips the monks' vases (VigilWrongness).
        /^fu_monks_(flowers_|things_fu_lacquer_vase)/,
        "well_bowl",
        HUT_LAMP_FLAME,
        "well_cloth",
        "well_apron",
        BARN_GATE_MESH,
        TRAPDOOR_MESH,
        /^door_back_(leaf|nail)/,
        /^door_yaymey/,
        /^sok_desk(?:$|_|\.)/,
        "portrait_sok",
        /^coffin_(body|band|lid|ridge|finial|cloth|garland|lamp)/,
        /^main_burner/,
        "prop_chinese_armchair",
        /^ward_altar_/,
        /^ward_solved_/,
        "r6_servants_torn_crate",
        ...FAILING_LAMPS.map((lamp) => lamp.mesh),
      ],
      coarse: { pattern: PLANTS, cellSize: 30 },
      group: (mesh) => {
        mesh.computeWorldMatrix(true);
        const box = mesh.getBoundingInfo().boundingBox;
        // Isolate village road meshes south of the farm gate so cullVillageRoad never merges
        // road shops with farm compound architecture.
        if (box.minimumWorld.z >= ROAD_NORTH_EDGE) return "road";
        const c = box.centerWorld;
        const label = `${mesh.name} ${mesh.material?.name ?? ""}`;
        // Separate enclosed upstairs/attic room decor into its own batch group so
        // syncInteriorZones can toggle whole upstairs room batches off when outside.
        if (
          c.y >= 2.52 &&
          !PLANTS.test(mesh.material?.name ?? "") &&
          (/shelf/i.test(mesh.name) || !structGuard.test(label)) &&
          ((Math.abs(c.x) < 5.95 && c.z > -21.95 && c.z < -11.55) ||
            (Math.abs(c.x) < 7.95 && c.z > -33.95 && c.z <= -21.95))
        ) {
          return c.y > 5.05 ? "attic" : "up";
        }
        return "yard";
      },
      cellSizeFor: (mesh) => {
        if (mesh.getBoundingInfo().boundingBox.minimumWorld.z < ROAD_NORTH_EDGE) return undefined;
        return /^M_vroad_(goods_|shop_ph_)/.test(mesh.material?.name ?? "") ? 18 : 42;
      },
      beforeBatch: (container) => {
        cutChestRecess(container);
        clearGalleryDoorway(game.scene);
        this.border.capture(container);
        this.forest.clearWay(container);
        uprightLadders(container);
        const grounded = snapToGround(container, (x, z) => this.border.terrainAt(x, z));
        if (grounded.length)
          console.info(`[ActOne] ${grounded.length} objects set down on the ground`);
        tuckSokSuitcasesToWall(container);
        moveListeningChair(game.scene);
        villageSolidBoxes = captureVillageColliderBoxes(container);
        this.plantSites = bakePlantHeights(container);
        for (const mesh of container.meshes) {
          if (!/^(banana_\d+|fern_|shrub_|grass_)/.test(mesh.name)) continue;
          mesh.computeWorldMatrix(true);
          const box = mesh.getBoundingInfo().boundingBox;
          const centre = box.centerWorld;
          const radius = Math.min(2.5, Math.max(box.extendSizeWorld.x, box.extendSizeWorld.z));
          if (!inSaveShrineClearing(centre.x, centre.z, radius)) continue;
          mesh.isVisible = false;
          mesh.isPickable = false;
          mesh.setEnabled(false);
        }
        this.leafScreens = leafScreens(
          container.meshes,
          /^M_(flora_banana_clump_Leaf|banana_leaf)/,
        );
        moveStudyShelves(game.scene, container.meshes);
        buildFuneralCanopy(game.scene, container);
        applyFuneralTextures(game.scene, container);
        const realisticUpgrades = applyVillageRealisticUpgrades(
          game.scene,
          container,
          game.device.formFactor === "phone" ||
            (game.device.formFactor === "tablet" && game.preset.name === "low")
            ? 6
            : 8,
        );
        this.firePotBase = realisticUpgrades.firePotBase;
        applyVillageDetailPass(game.scene, container);
        movedFlames = applyVillagePropsPass(game.scene, container);
        const shopDetail = applyShopDetailPass(game.scene, container);
        console.info(`[ActOne] ${shopDetail} shop materials given their detail`);
        wireShopLamps(container);
        burning.push(...refineVillageIncense(game.scene, container));
        refineHallAltar(game.scene, container);
        refineShrines(game.scene, container);
        funeralStage = clearOldFuneral(game.scene, container, (x, z) =>
          this.border.terrainAt(x, z),
        );
        game.scene.onDisposeObservable.addOnce(() => realisticUpgrades.dispose());
      },
    });
    placeMovedFlames(this.area.level.flames.values(), movedFlames);
    addYardGateSolids(game.scene);
    const openedShops = openWalkableShopInteriors(game.scene);
    game.scene.onDisposeObservable.addOnce(() => openedShops.dispose());
    const villageSolids = buildVillageSolidColliders(game.scene, villageSolidBoxes);
    game.scene.onDisposeObservable.addOnce(() => villageSolids.dispose());
    console.info(
      `[ActOne] ${openedShops.openedCount} roadside shop interiors opened, ${villageSolids.count} physical object colliders built`,
    );
    // Dispose original GLB `col_*` placeholder meshes now that Havok bodies live on `col_*_body`
    // TransformNodes and `openWalkableShopInteriors` has read its shop bounds (~620 fewer scene meshes).
    let prunedCols = 0;
    for (const mesh of game.scene.meshes.slice()) {
      if (
        mesh.name.startsWith("col_") &&
        !mesh.name.endsWith("_shape") &&
        !mesh.physicsBody &&
        mesh.getChildren().length === 0
      ) {
        mesh.dispose(false, false);
        prunedCols++;
      }
    }
    if (prunedCols)
      console.info(`[ActOne] ${prunedCols} static collider placeholder meshes pruned`);
    this.border.build();
    this.forest.build();
    this.grass = FARM_GRASS
      ? new TallGrass(
          game.scene,
          game.preset,
          game.wind,
          (x, z) => this.border.groundAt(x, z),
          (x, z, r) => this.border.clear(x, z, r),
          this.border.grassClump,
        )
      : null;
    if (GROW_FOREST) {
      this.omens = new TreeOmens(game.scene, game.wind, (x, z) => this.border.groundAt(x, z));
      this.omens.build(this.plantSites);
    }
    game.fallGuard.bounds = [PLAY, FOREST_BOUNDS];

    const [neakTaAsset, , , preay, wardrobes, , hutComb, funeralProps, shrine] = await Promise.all([
      NeakTa.load(game.scene),
      PhraPhum.prepare(game.scene),
      KrasueFlyer.prepare(game.scene),
      Preay.load(game.scene),
      WalkerModels.loadWardrobes(game.scene),
      placeMotoCub(game.scene),
      loadHutComb(game.scene),
      FuneralProps.load(game.scene, this.area, funeralStage),
      loadOldShrine(game.scene),
    ]);
    this.funeralProps = funeralProps;
    this.oldShrine = new OldShrine(
      game,
      shrine,
      (x, z) => this.border.groundAt(x, z),
      this.forest.floor,
      this.forest.threadEnd,
      this.forest,
      () => this.beats.saveProgress(),
      (id) => {
        const written = new Set(
          game.flags.get("sketchbook.written", "").split(",").filter(Boolean),
        ).add(id);
        game.flags.set("sketchbook.written", [...written].join(","));
        if (game.sketchbook && !game.sketchbook.written.has(id)) game.sketchbook.record(id);
        void this.beats.saveProgress();
      },
      (id, options) => void this.voice.say(id, options),
      () => this.vigil?.lamp.burning ?? false,
    );
    this.area.level.flames.set(this.oldShrine.lamp.name, this.oldShrine.lamp);

    const offeringModels = new OfferingModels(game.scene);
    offeringModels.replacePickups(this.area);
    const sokModels = new SokRoomModels(game.scene, this.area);
    const walkerModels = new WalkerModels(game.scene, this.area, preay, wardrobes);
    const deskModels = new DeskModels(game.scene, this.area);
    const huntModels = new HuntModels(game.scene, this.area, preay, (x, z) =>
      this.border.groundAt(x, z),
    );
    const chestModels = new ChestModels(game.scene, this.area);
    const corpseModels = await CorpseModels.load(game.scene, this.area);
    const arrivalModels = new ArrivalModels(game.scene);
    this.sky = new StormSky(game.scene);
    this.funeralRoom = new FuneralRoom(
      game.scene,
      this.area,
      game.preset.name === "low",
      this.firePotBase,
      funeralProps.firePot,
    );
    game.scene.onDisposeObservable.addOnce(() => this.funeralRoom.dispose());
    this.incense = new VillageIncense(
      game.scene,
      this.area,
      burning,
      game.preset.name === "low" || game.device.formFactor === "phone",
    );
    game.scene.onDisposeObservable.addOnce(() => this.incense.dispose());
    const isPhone = game.device.formFactor === "phone";
    const isTablet = game.device.formFactor === "tablet";
    const isLow = game.preset.name === "low";
    // Every village mesh is lit by six lights: the lamp, night sight, the lightning, the moon,
    // the sky and the practicals (all the candles and shop lights in one clustered slot).
    // The ritual fire and the props' small lights (yard lamp, radio, ward altars, shrine)
    // reach only their own few metres (VillageLights.scopeLocalLights) and the Krasue's glow
    // only her body, so a seventh or eighth slot is used only near one of them. A shader
    // holds only the lights its mesh has: the cap costs nothing where there are fewer. Low
    // and phones keep six, as before: the small lights go there. With six for all and the
    // dark fire and glow lighting everything, the sky and every candle lost their slot on
    // most of the village (December 2026).
    const maxLights = isLow || isPhone ? 6 : 8;
    this.lights = new VillageLights(
      game.scene,
      this.area,
      game.camera,
      game.preset.clusteredLights,
      maxLights,
    );
    this.lights.draught = this.draught;
    // The old shrine's own candlelight falls on it, and throws its shadows.
    this.lights.excludeFromPracticals(this.oldShrine.candlelit);
    gradeJungle(game.scene.materials);
    sheerNets(game.scene.materials);
    // Disable the west panel of Yay Mey's mosquito net: it runs right down Sora's walkway toward the barred
    // window above the dowry cabinet, creating a hard vertical milky split seam across the haunt.
    game.scene.getMeshByName("dress_yaymey_net_side_2")?.setEnabled(false);
    const { floor, floorArea } = this.forest;
    blendPathGround(game.scene, floor ? [{ mesh: floor, area: floorArea }] : []);
    applyFoliageWind(game.scene.materials, game.wind);
    this.windAudio = new WindAudio(game, game.wind, {
      sites: [...this.plantSites, ...this.border.sites, ...this.forest.sites],
      voices: isLow ? 2 : 4,
    });

    const isMedium = game.preset.name === "medium";
    const rainCapacity = isPhone ? 800 : isTablet || isLow || isMedium ? 1050 : 1800;
    const rainRate = isPhone ? 1000 : isTablet || isLow || isMedium ? 1350 : 2200;
    this.rainBaseRate = rainRate;
    this.rain = new RainStreaks(game.scene, rainCapacity, rainRate);
    this.rain.system.minSize = isPhone || isTablet || isMedium ? 0.015 : 0.013;
    this.rain.system.maxSize = isPhone || isTablet || isMedium ? 0.022 : 0.02;
    this.rain.system.emitter = this.rainAt;
    this.rain.system.minEmitBox.set(-9, 0, -9);
    this.rain.system.maxEmitBox.set(9, 0, 9);
    this.rain.shelter(ROOFS);
    this.drips = new EaveDrips(
      game.scene,
      this.area,
      isPhone || isTablet || isLow || game.preset.name === "medium",
    );

    const spawn = this.area.level.spawns.get("player");
    const actTwo = game.flags.get("ep1.act2.started", false);
    const cp3 = game.resumedSave?.checkpoint === "CP3";
    const cp4 = game.resumedSave?.checkpoint === "CP4";
    const cp5 = game.resumedSave?.checkpoint === "CP5";
    const cp6 = game.resumedSave?.checkpoint === "CP6";
    game.spawnPlayer(
      cp6
        ? CP6_FEET
        : cp5
          ? CP5_FEET
          : cp4
            ? CP4_FEET
            : cp3
              ? CP3_FEET
              : actTwo
                ? CP2_FEET
                : spawn?.position,
      cp6
        ? CP6_YAW
        : cp5
          ? CP5_YAW
          : cp4
            ? CP4_YAW
            : cp3
              ? CP3_YAW
              : actTwo
                ? Math.PI
                : (spawn?.yaw ?? 0),
    );
    const devAt = import.meta.env.DEV ? new URLSearchParams(location.search).get("at") : null;
    const devSpot = devAt ? DEV_SPOTS[devAt] : undefined;
    if (devSpot) {
      game.player.teleport(new Vector3(...devSpot.feet), devSpot.yaw);
      if (devSpot.pitch !== undefined) game.player.pitch = devSpot.pitch;
      game.fallGuard.reset(game.player.feet);
    }
    for (const ladder of this.area.level.ladders) game.player.addLadder(ladder);
    const saved = game.resumedSave;
    if (saved && saved.flags["checkpoint.spawn.cp"] === saved.checkpoint) {
      const p = ["x", "y", "z", "yaw"].map((axis) => saved.flags[`checkpoint.spawn.${axis}`]);
      if (p.every((v) => typeof v === "number" && Number.isFinite(v))) {
        game.player.teleport(
          new Vector3(p[0] as number, p[1] as number, p[2] as number),
          p[3] as number,
        );
        game.fallGuard.reset(game.player.feet);
      }
    }
    buildIncenseBurners(game.scene, this.area, (x, z) => this.border.groundAt(x, z));
    addKitchenMatches(game.scene, this.area);
    for (const { name, node } of this.area.level.interactables) {
      if (game.flags.get(`ep1.pickup.${name}`, false)) node.setEnabled(false);
      else if (name === "interact_altar") game.interaction.add(name, node, undefined, ALTAR_GLOW);
      else game.interaction.add(name, node);
    }
    // Forgiving E-press assist for small offerings/props (matches studio packing UX)
    // and prevent the parlour-side wall clock hitbox from piercing the solid X = -2.97
    // partition wall into the Main Hall and stealing focus from the brass lime pot.
    game.interaction.pressAssistDegrees = 12;
    game.interaction.allow = (id) => {
      if (id === "interact_hall_clock" && game.camera.globalPosition.x > -2.97) return false;
      return true;
    };
    game.interaction.obstructed = houseBetween;
    game.scene.onDisposeObservable.addOnce(() => {
      game.interaction.pressAssistDegrees = 0;
      game.interaction.allow = () => true;
      game.interaction.obstructed = () => false;
    });

    this.villageAudio = new VillageAudio(game.audio);
    this.voice = new VillageVoice(game, this.villageAudio);
    this.barnGate = new BarnGate(game, this.area, () => this.beats.saveProgress());
    this.trapdoor = new Trapdoor(game, this.area, (x, z) => this.border.groundAt(x, z));
    this.vigil = new Vigil(game, this.area, this.lights, this.incense.smoke);
    await this.vigil.load();

    this.night = new NightLife(game, this.area, () =>
      Math.max(
        this.saveShrine?.silence ?? 0,
        this.villageAudio?.silence ?? 0,
        this.krasueHush(),
        this.oldShrine?.processionSilence ?? 0,
        // Nothing sings in the old forest: the frogs fall away behind her as she goes in.
        this.forest.depth * 0.9,
      ),
    );
    this.soundscape = new Soundscape(game, () =>
      Math.max(this.night.threatSilence, this.villageAudio?.silence ?? 0),
    );

    this.clock = new EpisodeClockUi(
      game.flags,
      () =>
        this.running &&
        !game.paused &&
        !game.cutscene &&
        !this.puzzles?.uiOpen &&
        !this.betel?.uiOpen &&
        !game.satchel.isOpen &&
        !game.sketchbook?.isOpen,
      (glitched) => {
        this.villageAudio.play(
          glitched ? "clockChimeLow" : "clockChime",
          game.camera.globalPosition.add(new Vector3(0, 6, -12)),
          0.65,
        );
      },
      () => this.villageAudio.play("clockTick", game.camera.globalPosition, 0.5),
    );
    game.scene.onDisposeObservable.addOnce(() => {
      for (const timer of this.thunderTimers) clearTimeout(timer);
      this.thunderTimers.clear();
      this.clock.dispose();
      this.objectives.dispose();
      this.survivalUi.dispose();
      this.survivalAudio?.dispose();
      this.chaseMusic?.dispose();
      this.voice?.dispose();
      this.vigil?.dispose();
      this.drips?.dispose();
      this.rain?.dispose();
      this.night?.dispose();
      this.betel?.dispose();
      game.player.staminaEnabled = false;
      game.player.onExhausted = null;
    });
    const markObjectivesDirty = () => {
      this.objectivesDirty = true;
    };
    game.bus.on("flag:changed", ({ key, value }) => {
      if (!CONTINUOUS_TIMER_FLAGS.has(key)) this.objectivesDirty = true;
      if (value === true && this.running && !game.threatActive && this.beats) {
        if (key === "ep1.betel.done") this.markSafeMilestone("Hall · Mother’s offering");
        else if (key === SHRINE_PAGE_TAKEN) this.markSafeMilestone("Forest · Abandoned shrine");
        else if (key === "ep1.chanthou.appeased")
          this.markSafeMilestone("Village · Wellside memorial");
      }
    });
    game.bus.on("inventory:changed", markObjectivesDirty);
    game.bus.on("lamp:state", markObjectivesDirty);
    game.bus.on("upkeep:warning", markObjectivesDirty);
    game.bus.on("upkeep:expired", markObjectivesDirty);
    game.bus.on("interact:focus", ({ id }) => this.showFocusHint(id));
    game.bus.on("player:caught", ({ by }) => {
      this.voice?.stop(true);
      if (by === "krasue") return;
      this.villageAudio.playScare("caught", game.camera.globalPosition);
      game.atmosphere.scare();
    });

    this.survivalAudio = new SurvivalAudio(game.audio);
    this.chaseMusic = new ChaseMusic(game.audio);
    game.player.staminaEnabled = true;
    game.player.resetStamina();
    game.player.onExhausted = () => this.survivalAudio.playGasp(0.82);

    this.neakTa = new NeakTa(neakTaAsset);
    this.horror = new VillageHorrorDirector(
      game,
      this.lights,
      this.villageAudio,
      preay,
      hutComb,
      this.neakTa,
      (x, z) => this.border.groundAt(x, z),
      this.night,
      this.vigil,
      this.voice,
      this.leafScreens,
    );
    await this.horror.load();
    this.vigilGhost = new VigilGhostEncounter(
      game,
      this.vigil,
      this.lights,
      this.night,
      this.villageAudio,
      this.survivalAudio,
      preay,
      (x, z) => this.border.groundAt(x, z),
    );

    this.betel = new BetelOffering(game, this.area, offeringModels, this.voice);
    this.beats = new ActOneBeats(
      game,
      this.area,
      this.lights,
      this.vigil,
      this.betel,
      this.night,
      arrivalModels,
      this.voice,
      this.villageAudio,
    );

    if (!actTwo && !game.flags.has("ep1.village.puzzlesActive")) {
      game.flags.set("ep1.village.puzzlesActive", true);
    }
    this.horror.shops.knocking = () => this.puzzles.knocking;
    this.puzzles = new VillagePuzzles(
      game,
      this.vigil,
      this.villageAudio,
      (x, z) => this.border.groundAt(x, z),
      () => this.beats.saveProgress(),
      {
        // A mistake no longer sets her on Sora: the night gets worse, and stays worse.
        onWellTugStart: () => {
          this.lights.flickerBurst(0.5);
        },
        onWellTugFailed: () => {
          this.lights.flickerBurst(0.65);
          game.player.jolt?.(0.22);
        },
        onWardMistake: (_at, station) => this.horror.mistake("ward", station),
        onClockCursed: () => this.horror.mistake("clock"),
        onMilestoneClock: (time, label) => this.clock.announce(time, label, true),
      },
      this.voice,
    );

    this.investigation = new SokInvestigation(
      game,
      sokModels,
      () => this.beats.saveProgress(),
      this.voice,
      this.villageAudio,
    );
    // Never allow ambient/triggered speech or Sora gasps to overlap Uncle Sok's gramophone or active voice lines.
    this.voice.isBlocked = () => this.investigation.playingMessage;
    this.villageAudio.suppressVoiceSfx = () =>
      this.voice.speaking || this.investigation.playingMessage;
    this.night.isVoiceActive = () => this.voice.speaking || this.investigation.playingMessage;
    this.night.getSpeakerPower = () => this.horror.vigilWrong.speakerPower;
    this.walker = new HallwayWalker(
      game,
      walkerModels,
      this.vigil,
      this.investigation,
      () => this.beats.saveProgress(),
      this.villageAudio,
      this.survivalAudio,
      this.voice,
    );
    this.walker.trapdoorOpen = () => this.trapdoor.isOpen;
    this.desk = new DeskInvestigation(
      game,
      this.area,
      deskModels,
      this.vigil,
      this.lights,
      () => this.beats.saveProgress(),
      this.voice,
    );
    this.clues = new ChanthouClues(
      game,
      this.horror.sightings,
      deskModels,
      walkerModels,
      () => this.beats.saveProgress(),
      this.voice,
    );
    this.chanthouPuzzle = new ChanthouPuzzle(
      game,
      this.vigil,
      (x, z) => this.border.groundAt(x, z),
      () => this.beats.saveProgress(),
      this.villageAudio,
      this.lights,
      preay,
      this.voice,
    );
    game.scene.onDisposeObservable.addOnce(() => this.chanthouPuzzle.dispose());
    this.hunt = new UnderHouseHunt(
      game,
      huntModels,
      this.vigil,
      () => this.beats.captureProgress(),
      () => this.beats.saveProgress(),
      this.villageAudio,
      this.voice,
    );
    this.chest = new ChestInvestigation(
      game,
      chestModels,
      corpseModels,
      () => {
        this.hunt.refreshCheckpoint();
        return this.beats.saveProgress();
      },
      this.voice,
    );
    this.escape = new ActThreeEscape(
      game,
      preay,
      this.neakTa,
      this.lights,
      this.vigil,
      this.villageAudio,
      this.survivalAudio,
      (x, z) => this.border.groundAt(x, z),
      () => this.beats.saveProgress(),
      this.voice,
    );
    this.hunt.hiding = this.walker.hiding;
    this.hunt.yankWardrobe = (id) => this.walker.models.yankWardrobe(id);
    this.escape.trapdoorOpen = () => this.trapdoor.isOpen;
    this.escape.hiding = this.walker.hiding;
    this.escape.yankWardrobe = (id) => this.walker.models.yankWardrobe(id);
    this.walker.extraHunted = () =>
      this.hunt.brain.active ||
      this.krasue.brain.obstacleMode === "barnAmbush" ||
      this.escape.brain.active ||
      ((game.flags.get("ep1.chest.bronze_token.taken", false) ||
        game.flags.get("ep1.ritual.ready", false)) &&
        !game.flags.get("ep1.seal1.broken", false));
    this.walker.extraInspecting = () =>
      this.hunt.inspectingWardrobe || this.escape.inspectingWardrobe;
    this.resolution = new DawnResolution(
      game,
      () => this.beats.captureProgress(),
      () => this.dawn(),
      this.voice,
      (x, z) => this.border.groundAt(x, z),
      this.beats.dawnPhone,
    );
    this.ritual = new FinalRitual(
      game,
      this.area,
      this.lights,
      () => this.beats.saveProgress(),
      this.neakTa,
      this.voice,
      (x, z) => this.border.groundAt(x, z),
    );
    this.krasue = new KrasueEncounter(game, this.vigil, this.villageAudio, this.voice);
    // Her light on the stupas, when she is behind them (KrasueFeast.ts). They are meshes of their
    // own, and have just the one slot to spare.
    this.krasue.model.lightAround(game.scene.meshes.filter((m) => /^ng_chedei/.test(m.name)));
    this.krasueObstacles = new KrasueObstacles(
      game,
      this.krasue,
      this.villageAudio,
      (x, z) => this.border.groundAt(x, z),
      () => this.beats.saveProgress(),
    );
    this.hintGuide = new VillageHintGuide(
      game,
      this.lights,
      () => ({
        lampBurning: this.vigil.lamp.burning,
        lampOil: this.vigil.lamp.oil,
        incenseWarning: this.vigil.incense.alive ? this.vigil.incense.warning : 3,
        incenseSecondsLeft: this.vigil.incenseRemainingSeconds,
        incenseGraceLeft: this.vigil.incenseGraceRemainingSeconds,
        vigilGhostActive: this.vigilGhost.haunting,
        walkerActive: this.walker.active,
      }),
      (idle) =>
        this.running &&
        !this.resolution.active &&
        !game.cutscene &&
        !game.paused &&
        !this.puzzles.uiOpen &&
        !this.betel.uiOpen &&
        !this.chanthouPuzzle.modalOpen &&
        !this.investigation.puzzleOpen &&
        !game.satchel.isOpen &&
        !(game.sketchbook?.isOpen ?? false) &&
        !game.notebook.isOpen &&
        // Under threat nothing pops up by itself, but H still answers: that is when the
        // player most needs to know what hides her or which jars are left.
        // Nor while she works at something close up, such as Sok’s gramophone.
        !(idle && (game.threatActive || game.inspecting)) &&
        !game.hiding,
    );
    game.scene.onDisposeObservable.addOnce(() => this.hintGuide.dispose());
    this.hunt.onJarOpened = (jar) => {
      // Obstacle #2: opening J5 inside the West Rice Barn triggers the Krasue doorway ambush
      // (J6 triggers the barn floor roamer after the loft-climb grace period so the two don't clash).
      if (jar.id === "J5" && !game.flags.get("ep1.krasue.barnCleared", false)) {
        this.krasue.summonBarnAmbush();
      }
    };

    this.saveShrine = new PhraPhum(game, SAVE_SHRINE_POSITION);
    for (const { at } of this.saveShrine.burning) this.incense.add(at);
    new SavePoint(
      game,
      "interact_save_courtyard",
      SAVE_SHRINE_POSITION,
      "COURTYARD",
      async () => {
        const data = this.beats.captureProgress();
        const feet = game.player.feet;
        Object.assign(data.flags, {
          "checkpoint.spawn.cp": data.checkpoint,
          "checkpoint.spawn.x": feet.x,
          "checkpoint.spawn.y": feet.y,
          "checkpoint.spawn.z": feet.z,
          "checkpoint.spawn.yaw": game.player.yaw,
        });
        await game.checkpoints.mark(data, SAVE_SHRINE_LOCATION);
      },
      () => !game.hiding && !game.flags.get("ep1.seal1.broken", false),
      this.saveShrine,
    );

    const khmerProps = buildVillageKhmerProps(game.scene, deskModels.desk, maxLights);
    game.scene.onDisposeObservable.addOnce(() => khmerProps.dispose());

    // Collapse multi-part non-interactable decorative assemblies into 1 draw call per material.
    for (const name of [
      "yard_lamp_post_assembly",
      "fu_wreath_flowers",
      "hall_slathor",
      "hall_altar_brassware",
    ]) {
      const node = game.scene.getTransformNodeByName(name) ?? game.scene.getMeshByName(name);
      if (node) {
        mergeRigidHierarchy(node, {
          skip: (m) => m.material?.name === "M_flame" || /flame|bulb|glow/i.test(m.name),
        });
      }
    }

    const roadDressed = dressVillageRoad(game.scene.materials);
    const roadLimited = cullVillageRoad(game.scene.meshes);
    installMonsoonNightEnvironment(game.scene, 0.42);
    const crafted = enhanceVillageMaterials(game.scene, isPhone || isTablet ? 4 : 8);
    console.info(
      `[ActOne] ${roadDressed} village road materials dressed, ${roadLimited} road meshes drawn only near, ${crafted} materials crafted`,
    );
    this.cullSmallProps();
    this.cullFarPlants();
    this.optimizeStaticBatches();
    this.unpickDecor();
    const sheltered = applySkyShelter(game.scene.materials, HOUSE_SHELTER);
    console.info(`[ActOne] ${sheltered} materials sheltered from the sky in the house`);
    for (const material of game.scene.materials) {
      if (/^M_paddy_rice_/.test(material.name) && material instanceof PBRMaterial) {
        material.alphaCutOff = 0.34;
        // Rice cards carry authored upward dome normals; twoSidedLighting flips them straight down
        // on backfaces so half the crossed stalks catch zero lamp/moonlight and render pitch black.
        material.backFaceCulling = false;
        material.twoSidedLighting = false;
        material.roughness = 0.72;
        material.specularIntensity = 0.22;
      }
    }
    // Last, with every prop built and batched: which meshes each small light reaches.
    const scoped = this.lights.scopeLocalLights(game.scene);
    this.ritual.scopeLight();
    console.info(`[ActOne] ${scoped} small lights limited to the meshes they reach`);
  }

  private showFocusHint(id: string): void {
    const game = this.game;
    if (!this.running || game.cutscene || this.puzzles?.uiOpen || this.betel?.uiOpen) return;
    const direct: Record<string, StringKey> = {
      interact_arrival_note: "hint.village.arrivalNote",
      interact_arrival_phone: "hint.village.arrivalPhone",
      interact_blessed_matches: "hint.village.blessedMatches",
      interact_thread: "hint.village.thread",
      interact_sewing_box: "hint.village.sewingBox",
      interact_shed_door: "hint.village.shedDoor",
      interact_door_sok: "hint.village.sokDoor",
      interact_kanha_drawing: "hint.village.kanhaDrawing",
      interact_altar: "hint.village.altar",
      interact_trapdoor: "hint.village.trapdoor",
      interact_thorny_bamboo_yard: "hint.village.thornyBamboo",
      interact_thorny_bamboo_barn: "hint.village.thornyBamboo",
      interact_krasue_thorn_post: "hint.village.thornPost",
      interact_barn_thorn_post: "hint.village.thornPost",
    };
    // Arranged already: E only looks at it now.
    if (id === "interact_altar" && this.betel.done) {
      game.hints.show("hint.village.altarDone", 4);
      return;
    }
    // Answered already: nothing left to pick up.
    if (id === "interact_arrival_phone" && this.beats.phoneAnswered) return;
    if (direct[id]) {
      game.hints.show(direct[id], 4);
      return;
    }
    const marker = this.area.level.interactables.find((m) => m.name === id);
    if (!marker) return;
    const { action, item } = marker.extras;
    if (action === "tend") game.hints.show("hint.incense", 4);
    else if (action === "pickup" && item === "oil") game.hints.show("hint.village.oil", 4);
    else if (action === "pickup" && item === "incense")
      game.hints.show("hint.village.incensePickup", 4);
    else if (action === "open" && item === "matches")
      game.hints.show("hint.village.drawerMatches", 4);
    else if (action === "pickup" && typeof item === "string") {
      const betelHints: Record<string, StringKey> = {
        betel_tray: "hint.village.betelTray",
        betel: "hint.village.betelLeaves",
        areca: "hint.village.arecaNut",
        lime: "hint.village.limePot",
        candle: "hint.village.altarCandle",
      };
      if (betelHints[item]) game.hints.show(betelHints[item], 4);
    }
  }

  private syncObjectives(): void {
    const game = this.game;
    const shouldShow =
      this.running &&
      !this.resolution.active &&
      !game.cutscene &&
      !game.paused &&
      !this.puzzles.uiOpen &&
      !this.betel.uiOpen &&
      !game.satchel.isOpen &&
      !(game.sketchbook?.isOpen ?? false) &&
      !game.notebook.isOpen;
    if (!shouldShow) {
      if (this.objectivesVisible) {
        this.objectives.hide();
        this.objectivesVisible = false;
      }
      return;
    }
    const lowOil = this.vigil.lamp.oil > 0 && this.vigil.lamp.oil < 0.25;
    const lowOilBucket = lowOil ? Math.round(this.vigil.lamp.oil * 40) : -1;
    const lowOilChanged = lowOilBucket !== this.lastLowOilBucket;
    const walkerActive = this.walker.active;
    const incenseWarning = this.vigil.incense.alive ? this.vigil.incense.warning : 3;
    const incenseSecondsLeft = this.vigil.incenseRemainingSeconds;
    const incenseGraceLeft = this.vigil.incenseGraceRemainingSeconds;
    const vigilGhostActive = this.vigilGhost.haunting;
    const incenseCountdown =
      incenseWarning >= 3
        ? Math.ceil(incenseGraceLeft)
        : incenseWarning >= 1
          ? Math.ceil(incenseSecondsLeft)
          : -1;
    const lampBurning = this.vigil.lamp.burning;
    if (
      walkerActive !== this.lastWalkerActive ||
      incenseWarning !== this.lastIncenseWarning ||
      incenseCountdown !== this.lastIncenseCountdown ||
      vigilGhostActive !== this.lastVigilGhostActive ||
      lampBurning !== this.lastLampBurning
    ) {
      this.lastWalkerActive = walkerActive;
      this.lastIncenseWarning = incenseWarning;
      this.lastIncenseCountdown = incenseCountdown;
      this.lastVigilGhostActive = vigilGhostActive;
      this.lastLampBurning = lampBurning;
      this.objectivesDirty = true;
    }
    if (!this.objectivesVisible || this.objectivesDirty || lowOilChanged) {
      this.objectivesDirty = false;
      this.objectivesVisible = true;
      this.lastLowOilBucket = lowOilBucket;
      this.objectives.show(
        villageQuestObjectives(game.flags, game.inventory, {
          lampBurning,
          lampOil: this.vigil.lamp.oil,
          incenseWarning,
          incenseSecondsLeft,
          incenseGraceLeft,
          vigilGhostActive,
          walkerActive,
        }),
        { minimal: true, hintCue: t("objective.hintCue") },
      );
    }
  }

  /** The frogs and insects fall quiet under the Krasue as it passes over the fields. */
  private krasueHush(): number {
    const brain = this.krasue?.brain;
    if (!brain || brain.hidden) return 0;
    const d = Vector3.Distance(this.game.player.feet, brain.position);
    return Math.max(0, Math.min(1, (34 - d) / 18));
  }

  private candlelitSight(dt: number): void {
    if (this.resolution?.active) return;
    const atmosphere = this.game.atmosphere;
    const sight = atmosphere.nightSight;
    const feet = this.game.player.feet;
    const inside = underFuneralFloor(feet) ? 1 : 0;
    this.candlelit += (inside - this.candlelit) * Math.min(1, dt * 1.5);
    const rooms = inHouseRooms(feet) ? 1 : 0;
    this.housebound += (rooms - this.housebound) * Math.min(1, dt * 1.2);
    const lampOffTarget = this.lights.lampFlame < 0.08 ? 1 : 0;
    this.lampOffAdapt += (lampOffTarget - this.lampOffAdapt) * Math.min(1, dt * 1.35);

    const k = this.candlelit;
    const h = this.housebound * (1 - k);
    const indoors = Math.max(k, h);
    const lampOff = this.lampOffAdapt;
    const mix = (night: number, funeral: number, house: number) =>
      night + (funeral - night) * k + (house - night) * h;
    // Under the old forest's canopy the sky and the moon reach in about as little.
    this.lights.indoors = Math.max(indoors, 0.6 * this.forest.depth);

    // Her night eyes: a cool rim about the lamp's pool, shrinking to arm's reach (LAMP_OUT)
    // when the lamp goes out. Without it the village is as black as it ought to be.
    sight.diffuse.set(
      0.58 + 0.2 * k * (1 - lampOff * 0.72) + 0.05 * lampOff,
      0.67 + 0.02 * k + 0.06 * lampOff,
      0.83 - 0.26 * k * (1 - lampOff * 0.72) + 0.07 * lampOff,
    );
    const out = (lit: number, dark: number) => lit + (dark - lit) * lampOff;
    atmosphere.nightSightFloor = out(0.23, 0.94);
    atmosphere.nightSightIntensity =
      VILLAGE_NIGHT.nightSightIntensity *
      out(mix(1, FUNERAL_LOOK.nightSight, HOUSE_LOOK.nightSight), LAMP_OUT.sight);
    sight.range = out(VILLAGE_NIGHT.nightSightRange, LAMP_OUT.sightRange);

    // In a wardrobe her eyes settle on what shows between the slats (its own boards stay black).
    const peering = this.walker?.hiding.inside ? 1 : 0;
    this.slats += (peering - this.slats) * Math.min(1, dt * 1.6);
    if (this.slats > 0.001) {
      sight.range += (SLATS.sightRange - sight.range) * this.slats;
      atmosphere.nightSightIntensity *= 1 + (SLATS.sight - 1) * this.slats;
    }

    const standoffDark = Math.max(0, Math.min(1, this.lights.standoffDarkness));
    const eye = out(1, LAMP_OUT.exposure) * (1 + (SLATS.exposure - 1) * this.slats);
    atmosphere.nightSightIntensity *= 1 - 0.9 * standoffDark;
    atmosphere.nightSightFloor *= 1 - 0.92 * standoffDark;
    atmosphere.baseExposure =
      eye * mix(VILLAGE_NIGHT.baseExposure, FUNERAL_LOOK.baseExposure, HOUSE_LOOK.baseExposure);
    atmosphere.maxExposure =
      eye * mix(VILLAGE_NIGHT.maxExposure, FUNERAL_LOOK.maxExposure, HOUSE_LOOK.maxExposure);
    if (h > k) atmosphere.blendGrade(NIGHT_GRADE, HOUSE_LOOK.grade, h);
    else atmosphere.blendGrade(NIGHT_GRADE, FUNERAL_LOOK.grade, k);
    this.game.scene.environmentIntensity =
      (0.36 - 0.12 * indoors) * (1 - 0.35 * lampOff) * (1 - 0.88 * standoffDark);
  }

  private unpickDecor(): void {
    const decor =
      /(offering|phra_phum_|^M_fo_|^M_hr_|shroud|^M_cp_|^M_rk_|^M_flora_|^M_vroad_(goods_|shop_ph_)|incense|flame|marigold|jasmine|beeswax|^M_funeral_petal|^M_rice$)/i;
    const decorMesh = /^(forest_|far_tree|omen_)/;
    let n = 0;
    for (const mesh of this.game.scene.meshes) {
      if (!mesh.isPickable) continue;
      const matName = mesh.material?.name ?? "";
      if (!decor.test(matName) && !PLANTS.test(matName) && !decorMesh.test(mesh.name)) continue;
      let used = false;
      for (let p = mesh.parent; p && !used; p = p.parent) used = /^interact_/.test(p.name);
      if (used || /^interact_/.test(mesh.name)) continue;
      mesh.isPickable = false;
      n++;
    }
    console.info(`[ActOne] ${n} decorative meshes left out of the interaction ray`);
  }

  private cullFarPlants(): void {
    const base = PLANT_DISTANCE[this.game.preset.name];
    if (!base) return;
    const form = this.game.device.formFactor;
    const distance =
      form === "phone" ? Math.min(base, 44) : form === "tablet" ? Math.min(base, 64) : base;
    const lowFoliage =
      /^(M_(banana|grass|paddy_|flora_banana)|shrub_|fern_|pachira_|grass_medium|moss_01)/;
    const lowDistance = Math.min(distance, this.game.preset.name === "high" ? 44 : 34);
    let culled = 0;
    for (const mesh of this.game.scene.meshes) {
      if (!(mesh instanceof Mesh) || !/^batch_/.test(mesh.name) || mesh.hasLODLevels) continue;
      const matName = mesh.material?.name ?? "";
      if (!PLANTS.test(matName)) continue;
      mesh.computeWorldMatrix(true);
      const radius = mesh.getBoundingInfo().boundingSphere.radiusWorld;
      const cutoff = lowFoliage.test(matName) ? lowDistance : distance;
      // Add bounding-sphere radius so Babylon's center-based LOD checks from the batch's near edge.
      mesh.addLODLevel(cutoff + radius, null);
      culled++;
    }
    console.info(
      `[ActOne] ${culled} plant batches drawn within ${distance} m (${lowDistance} m low foliage)`,
    );
  }

  private cullSmallProps(): void {
    const form = this.game.device.formFactor;
    const distance = form === "phone" ? 10 : form === "tablet" ? 12 : SMALL_PROP_DISTANCE;
    let culled = 0;
    for (const mesh of this.game.scene.meshes) {
      if (
        !(mesh instanceof Mesh) ||
        mesh.skeleton ||
        mesh.getTotalVertices() === 0 ||
        mesh.renderingGroupId !== 0
      )
        continue;
      if (/^batch/.test(mesh.name) || mesh.material?.name === "M_flame") continue;
      if (mesh.hasLODLevels) continue;
      mesh.computeWorldMatrix(true);
      if (mesh.getBoundingInfo().boundingSphere.radiusWorld > SMALL_PROP_RADIUS) continue;
      mesh.addLODLevel(distance, null);
      culled++;
    }
    console.info(`[ActOne] ${culled} small props drawn only within ${distance} m`);
  }

  /**
   * Freezes world matrices & adds fog-horizon LOD cutoffs on static Village batches so
   * distant shop goods, lanterns, foliage, and interior clutter hidden behind walls & night
   * monsoon fog consume zero draw calls or vertex work (lifts Village FPS toward Studio levels).
   */
  private optimizeStaticBatches(): void {
    const keepAlways =
      /(ground|vroad_road|vroad_gravel|sky|water|paddy|forest|border|sugar_palm|stilt|post|plank|roof|gable|wall|floor|veranda|stair|rail|beam|joist|rafter|truss|shutter|window|door|gate|shrine|stupa|fence|porch|eave|facade|colonial_terracotta|colonial_plaster|colonial_wood|colonial_trim)/i;
    const smallDetail =
      /(vroad_goods|Lantern_01|wreath|petal|bottle|book|brand|khmer|prop|cloth|krama|mat|bowl|mug|pot|tin|soap|candle|incense|sew|basket|broom|jar|cup|stool|cushion|bucket|plate|tray|dish|pillow)/i;
    const dynamicAncestor =
      /^(interact_|krasue|bat_|village_white_ghost|vigil_incense_ghost|chanthou_|neak_ta|hallway_walker|under_house_roamer|ep1_escape_pursuer|sok_funeral_body|coffin_|door_|gate_|well_|clock_|sok_gramophone|sok_record|sok_tonearm|sok_speed|sok_plank|sok_locking_drawer|sok_animated_portrait|altar_hinged_panel|sok_desk_key|sok_lifted_floorboards|chest_|hunt_jar_|ritual_|ward_|broken_thread|thread_frayed|protective_thread|monks_cup|monks_cushion|funeral_side_cloth|funeral_fire_pot_realistic|barn_gate|trapdoor|arrival_receiver|hut_comb|hut_wet_hair_tangle|road_echo_footprints|corridor_haunt_photo|corridor_photo_shards|hall_haunt_bowl|hall_haunt_bowl_spill|phra_phum_|old_shrine_(watcher_\d+_neck|parted_|gate_|altar|passer|follower|sitting|standing))/i;
    const dynamicMesh =
      /(flame|incense|ember|_cord|well_bowl|well_wet_bricks|wet_footprint|road_echo_footprint|shadow_mist|fu_bulb|hanging_lamp|lantern|sway|pendulum|lid|door|gate|cloth|cushion|thread|padlock|wing)/i;
    const zoneSkipAncestor =
      /^(krasue|bat_|village_white_ghost|vigil_incense_ghost|chanthou_|neak_ta|hallway_walker|under_house_roamer|ep1_escape_pursuer|sok_funeral_body|coffin_close_grip|sok_desk_key|sok_journal_b|broken_thread|thread_frayed|ritual_|ward_solved_|bronze_token|sok_folded_map|sok_sealed_slip|interact_thorny_bamboo|interact_krasue_thorn_post|interact_barn_thorn_post|corridor_haunt_photo|corridor_photo_shards|hall_haunt_bowl|hall_haunt_bowl_spill|well_wet_footprints|road_echo_footprints|hut_wet_hair_tangle)/i;
    const zoneSkipName =
      /(flame|fu_bulb|coffin_lid|coffin_close|sok_funeral_body|wall|roof|floor|ceiling|beam|joist|rafter|stilt|post|stair|window|shutter|veranda|balcony|porch|eave|gable|truss|gutter|facade|frame|curtain)/i;
    let frozen = 0;
    let lodCulled = 0;

    for (const mesh of this.game.scene.meshes) {
      if (
        !(mesh instanceof Mesh) ||
        mesh.infiniteDistance ||
        mesh.skeleton ||
        mesh.morphTargetManager ||
        mesh.getTotalVertices() === 0 ||
        mesh.renderingGroupId !== 0 ||
        mesh.thinInstanceCount > 0 ||
        /^(sky_dome|sky|moon|sun)/i.test(mesh.name)
      )
        continue;
      const isBatch = /^batch_/.test(mesh.name);
      let hasDynamicAnc = false;
      let hasZoneSkipAnc = false;
      for (let p = mesh.parent; p; p = p.parent) {
        if (!hasDynamicAnc && dynamicAncestor.test(p.name)) hasDynamicAnc = true;
        if (!hasZoneSkipAnc && zoneSkipAncestor.test(p.name)) hasZoneSkipAnc = true;
      }

      if (
        isBatch ||
        (!mesh.isWorldMatrixFrozen &&
          !dynamicMesh.test(mesh.name) &&
          !hasDynamicAnc &&
          !dynamicAncestor.test(mesh.name))
      ) {
        mesh.computeWorldMatrix(true);
        mesh.freezeWorldMatrix();
        mesh.doNotSyncBoundingInfo = true;
        frozen++;
      } else {
        mesh.computeWorldMatrix(true);
      }

      const bi = mesh.getBoundingInfo();
      const bs = bi.boundingSphere;
      const bb = bi.boundingBox;
      const radius = bs.radiusWorld;
      const c = bs.centerWorld;
      const maxZ = bb.maximumWorld.z;
      const outsideHouseFar =
        bb.minimumWorld.z > 10 ||
        bb.maximumWorld.z < -42 ||
        bb.maximumWorld.x < -24 ||
        bb.minimumWorld.x > 24;
      const matName = mesh.material?.name ?? "";
      const label = `${mesh.name} ${matName}`;

      // Fog-horizon LODs on unbatched distant treewall/grove meshes invisible past the fog bank.
      if (
        !mesh.hasLODLevels &&
        !isBatch &&
        /^(treewall_|fs_grove_|vroad_jungle_palm_)/.test(mesh.name)
      ) {
        const isBanana = /banana/i.test(mesh.name);
        mesh.addLODLevel((isBanana ? 42 : 58) + radius, null);
        lodCulled++;
      }

      // Edge-measured fog-horizon LODs strictly for tiny/small decorative clutter — never for
      // buildings, shops, walls, fences, poles, trees, or large terrain/foliage batches.
      if (
        !mesh.hasLODLevels &&
        !keepAlways.test(label) &&
        !PLANTS.test(matName) &&
        !/^M_vroad_shop_(?!ph_)/.test(matName) &&
        matName !== "M_flame" &&
        !hasZoneSkipAnc &&
        !zoneSkipAncestor.test(mesh.name)
      ) {
        if (radius <= 0.35) {
          mesh.addLODLevel(16 + radius, null);
          lodCulled++;
        } else if (smallDetail.test(label) && radius <= 1.2) {
          mesh.addLODLevel(26 + radius, null);
          lodCulled++;
        } else if (
          /(Lantern_01|phra_phum_beeswax|lambert1|hemp_rope)/i.test(matName) &&
          radius <= 5
        ) {
          mesh.addLODLevel(34 + radius, null);
          lodCulled++;
        } else if (
          !isBatch &&
          radius <= 3.5 &&
          c.y < 3.6 &&
          !zoneSkipName.test(mesh.name) &&
          !/(pole|power|board|sign|banner|flag|banyan|tree|shed|barn|hut|house|tent|altar|coffin|road|shop|culvert|transformer|track)/i.test(
            label,
          )
        ) {
          mesh.addLODLevel(38 + radius, null);
          lodCulled++;
        }
      }

      // Track grouped road/upstairs/attic batches and enclosed interior singletons for zone culling.
      if (isBatch && mesh.isEnabled()) {
        if (mesh.name.includes("|road|")) {
          this.roadZone.push(mesh);
        } else if (mesh.name.includes("|attic|")) {
          this.atticInterior.push(mesh);
        } else if (mesh.name.includes("|up|")) {
          this.upstairsInterior.push(mesh);
        } else if (
          !PLANTS.test(matName) &&
          !/(ground|sky|water|paddy|forest|border|sugar_palm)/i.test(label) &&
          (maxZ < -21.5 ||
            (maxZ < 5 &&
              bb.maximumWorld.y < 2.35 &&
              radius < 16 &&
              !keepAlways.test(label) &&
              !zoneSkipName.test(label)))
        ) {
          const clutter =
            bb.maximumWorld.y < 2.35 &&
            radius < 12 &&
            !keepAlways.test(label) &&
            !zoneSkipName.test(label);
          this.behindHouseZone.push({ mesh, clutter });
        } else if (
          /^M_(flora_banana_clump_|paddy_rice_)/.test(matName) ||
          (PLANTS.test(matName) && outsideHouseFar) ||
          (bb.maximumWorld.y < 2.35 &&
            radius < 12 &&
            !PLANTS.test(matName) &&
            !keepAlways.test(label) &&
            !zoneSkipName.test(label))
        ) {
          this.outdoorGroundClutter.push(mesh);
        }
      } else if (
        mesh.isEnabled() &&
        /^(vroad_jungle|treewall_sugar|fs_grove)/.test(mesh.name) &&
        outsideHouseFar
      ) {
        this.outdoorGroundClutter.push(mesh);
      } else if (
        mesh.isEnabled() &&
        matName !== "M_flame" &&
        !hasZoneSkipAnc &&
        !zoneSkipAncestor.test(mesh.name) &&
        !zoneSkipName.test(label)
      ) {
        const inFrontPlan = Math.abs(c.x) < 5.95 && c.z > -21.95 && c.z < -11.55;
        const inBackPlan = Math.abs(c.x) < 7.95 && c.z > -33.95 && c.z <= -21.95;
        const isInteriorDoor = /^(H[12]_door|interact_door_(sok|yaymey))/.test(mesh.name);
        if (radius < 2.8 && (!keepAlways.test(label) || isInteriorDoor)) {
          if (c.y > 5.05 && inFrontPlan) {
            this.atticInterior.push(mesh);
          } else if (c.y >= 2.52 && c.y <= 4.95 && (inFrontPlan || inBackPlan)) {
            this.upstairsInterior.push(mesh);
          } else if (
            c.y >= -0.1 &&
            c.y < 2.25 &&
            (inFrontPlan || inBackPlan) &&
            !isInteriorDoor &&
            !/^interact_/.test(mesh.name)
          ) {
            this.underHouseInterior.push(mesh);
          } else if (
            maxZ < 5 &&
            c.y < 3.6 &&
            !PLANTS.test(matName) &&
            !isInteriorDoor &&
            !(inFrontPlan || inBackPlan) &&
            !/(pole|power|board|sign|banner|flag|banyan|tree|shed|barn|hut|house|tent|altar|coffin|road|shop|culvert|transformer|track)/i.test(
              label,
            )
          ) {
            this.behindHouseZone.push({ mesh, clutter: bb.maximumWorld.y < 2.35 });
          } else if (
            bb.maximumWorld.y < 2.35 &&
            !PLANTS.test(matName) &&
            !isInteriorDoor &&
            !(inFrontPlan || inBackPlan)
          ) {
            this.outdoorGroundClutter.push(mesh);
          }
        } else if (
          radius <= 10 &&
          maxZ < 5 &&
          c.y < 3.6 &&
          !PLANTS.test(matName) &&
          !keepAlways.test(label) &&
          !(inFrontPlan || inBackPlan) &&
          !/(pole|power|board|sign|banner|flag|banyan|tree|shed|barn|hut|house|tent|altar|coffin|road|shop|culvert|transformer|track)/i.test(
            label,
          )
        ) {
          this.behindHouseZone.push({ mesh, clutter: bb.maximumWorld.y < 2.35 });
        }
      }
    }
    console.info(
      `[ActOne] ${frozen} static meshes frozen, ${lodCulled} fog-horizon LODs, zones(up=${this.upstairsInterior.length}, attic=${this.atticInterior.length}, under=${this.underHouseInterior.length}, road=${this.roadZone.length}, yard=${this.outdoorGroundClutter.length}, back=${this.behindHouseZone.length})`,
    );
  }

  private syncInteriorZones(feet: Vector3): void {
    const wantUpstairs = feet.y > 0.85 && feet.z < -7.0 && Math.abs(feet.x) < 11.5;
    if (wantUpstairs !== this.upstairsVisible) {
      this.upstairsVisible = wantUpstairs;
      for (let i = 0; i < this.upstairsInterior.length; i++) {
        this.upstairsInterior[i].setEnabled(wantUpstairs);
      }
    }
    // Attic floor sits at y = 5.05 m (reached via ladder from the y = 2.5 m upstairs floor).
    const wantAttic = feet.y > 3.6;
    if (wantAttic !== this.atticVisible) {
      this.atticVisible = wantAttic;
      for (let i = 0; i < this.atticInterior.length; i++) {
        this.atticInterior[i].setEnabled(wantAttic);
      }
    }
    const insideUpper = inHouseRooms(feet);
    // Under-house props (z = -34..-12) are occluded indoors and beyond the front yard (z > 22).
    const wantUnder = !insideUpper && feet.z < 22;
    if (wantUnder !== this.underHouseVisible) {
      this.underHouseVisible = wantUnder;
      for (let i = 0; i < this.underHouseInterior.length; i++) {
        this.underHouseInterior[i].setEnabled(wantUnder);
      }
    }
    // Village road shops (z >= 45.5) are occluded indoors and past fog/tree screen from the house yard.
    const wantRoad = !insideUpper && feet.z >= 2;
    if (wantRoad !== this.roadVisible) {
      this.roadVisible = wantRoad;
      for (let i = 0; i < this.roadZone.length; i++) {
        this.roadZone[i].setEnabled(wantRoad);
      }
    }
    const wantOutdoorGround = !insideUpper;
    if (wantOutdoorGround !== this.outdoorGroundVisible) {
      this.outdoorGroundVisible = wantOutdoorGround;
      for (let i = 0; i < this.outdoorGroundClutter.length; i++) {
        this.outdoorGroundClutter[i].setEnabled(wantOutdoorGround);
      }
    }
    // Non-plant structures & props completely behind the front stilt house (maxZ < -21.5) are
    // > 45 m away and occluded behind the house + monsoon fog from the well/gate (z > 24).
    // mode: 0 = outer yard/well/road (all hidden), 1 = inside upper rooms (clutter hidden), 2 = all visible.
    const behindMode = feet.z > 24 ? 0 : insideUpper ? 1 : 2;
    if (behindMode !== this.behindHouseMode) {
      this.behindHouseMode = behindMode;
      for (let i = 0; i < this.behindHouseZone.length; i++) {
        const entry = this.behindHouseZone[i];
        entry.mesh.setEnabled(behindMode === 2 || (behindMode === 1 && !entry.clutter));
      }
    }
  }

  async begin(): Promise<void> {
    const game = this.game;
    this.lights.fogLights = game.pipeline.fog?.lights ?? null;
    game.atmosphere.baseExposure = VILLAGE_NIGHT.baseExposure;
    game.atmosphere.maxExposure = VILLAGE_NIGHT.maxExposure;
    game.atmosphere.nightSightIntensity = VILLAGE_NIGHT.nightSightIntensity;
    game.atmosphere.nightSight.range = VILLAGE_NIGHT.nightSightRange;

    const fog = game.pipeline.fog;
    if (fog) {
      fog.density = VILLAGE_NIGHT.fogDensity;
      fog.heightFalloff = 0.09;
      fog.ambient.set(...VILLAGE_NIGHT.fogAmbient);
      fog.setMistPockets(GROUND_MIST);
      fog.setMistField(forestMistField(game.scene));
    } else {
      game.scene.fogDensity = VILLAGE_NIGHT.fogDensity;
      game.scene.fogColor.set(...VILLAGE_NIGHT.fogAmbient);
      const mistCount =
        game.device.formFactor === "phone" ? 70 : game.device.formFactor === "tablet" ? 100 : 150;
      this.lowMist = new LowGroundMist(game.scene, GROUND_MIST, spawnForestWisp, mistCount);
    }

    game.wind.base = 0.42;
    // Subtle, calm leaf breathing without heavy swinging trunks.
    game.wind.sway = 0.14;
    game.scene.onDisposeObservable.addOnce(() => (game.wind.sway = 1));
    game.scene.onBeforeRenderObservable.add(() => this.update(game.deltaSeconds));
    if (import.meta.env.DEV) (window as unknown as { act: ActOne }).act = this;

    // Reuse audio buffers already pre-warmed behind the loading screen (or kick off if warmup was skipped).
    const pre = this.warmupAudio ?? this.startPrewarmAudio();
    void this.voice.preloadIds([
      "E1-V08-NEAKTA-SHOUT",
      "E1-V08-NEAKTA",
      "E1-G08-WHY-KILL",
      "E1-G09-ROAD-BLACKOUT",
      "E1-G09-ROAD-SORA",
    ]);
    void this.voice.preload("arrival");
    void this.voice.preload("act1");

    game.cutscene = true;
    await game.fade.to(1, 0);
    await game.fade.waitForEnter(
      () => {
        void game.input.lockPointer();
        void game.audio?.unlock();
      },
      { scene: "village" },
    );
    // Start revealing the village immediately upon Enter while audio loads in parallel waves
    // so the player never stares at a black screen with ambience already playing.
    void game.audio?.unlock().catch(() => undefined);
    void game.fade.to(0, 1.1);
    game.cutscene = false;
    this.running = true;
    this.syncInteriorZones(game.player.feet);
    game.retryHandler = (saved) => this.retryCheckpointInPlace(saved);
    game.scene.onDisposeObservable.addOnce(() => {
      if (game.retryHandler) game.retryHandler = null;
    });
    this.vigil.begin();
    this.clock.announce(this.clock.state.rawTime, undefined, false);
    this.objectivesDirty = true;
    this.syncObjectives();
    void this.makeSounds(pre);
    await this.beats.begin();
  }

  /** Whoever is after Sora now, the nearest of them. */
  private hunter(eye: Vector3): { from: Vector3 | null; distance: number; hush: boolean } {
    let from: Vector3 | null = null;
    let distance = Infinity;
    const after = (hunting: boolean, at: Vector3) => {
      const d = Vector3.Distance(eye, at);
      if (hunting && d < distance) [from, distance] = [at, d];
    };
    after(this.walker.brain.hunting, this.walker.brain.position);
    after(this.hunt.brain.state === "chasing", this.hunt.brain.position);
    after(this.escape.brain.active, this.escape.brain.position);
    after(this.vigilGhost.brain.state === "advancing", this.vigilGhost.position);
    after(
      this.krasue.brain.hunting || this.krasue.brain.state === "approaching",
      this.krasue.brain.position,
    );
    // Gone into the dark, or feeling for Sora in it: the music holds its breath too.
    const krasue = this.krasue.brain;
    const hush =
      from === krasue.position &&
      (krasue.unseen || krasue.hunt.phase === "search") &&
      krasue.hunting;
    return { from, distance, hush };
  }

  private startPrewarmAudio(): NonNullable<ActOne["warmupAudio"]> {
    const audio = this.game.audio;
    this.score = new DreadScore(audio);
    this.score.onSting = (kind, volume) =>
      stingGust(this.game.wind, kind, volume, this.score.lead(kind));
    this.saveShrine.score = this.score;
    this.oldShrine.score = this.score;
    this.horror.score = this.score;
    this.chanthouPuzzle.score = this.score;
    this.beats.onHauntImpact = (kind, volume) => this.score.sting(kind, volume);
    const pre = {
      rain: audio
        ? audio.load(ep1AudioUrls("amb_ep1_village_rain")).catch(() => null)
        : Promise.resolve(null),
      village: this.villageAudio.load().catch(() => undefined),
      survival: this.survivalAudio.load().catch(() => undefined),
      score: this.score.load(ep1AudioUrls("amb_ep1_village_dread")).catch(() => undefined),
      wind: this.windAudio.makeSounds().catch(() => undefined),
      quiet: this.makeQuietSounds().catch(() => undefined),
    };
    this.warmupAudio = pre;
    return pre;
  }

  /**
   * The act's sounds that play nothing when made (stand-ins synthesised on the main thread:
   * the Krasue's cries, the Phra Phum, the walkers, the ritual). Built behind the loading
   * screen: made after Enter, they stalled the village's first seconds by up to ~100 ms a
   * frame (December 2026). Each one is made in its own task.
   */
  private async makeQuietSounds(): Promise<void> {
    if (!this.game.audio) return;
    const tasks: (() => Promise<unknown>)[] = [
      () => this.beats.makeSounds(),
      () => this.betel.makeSounds(),
      () => this.saveShrine.makeSounds(),
      () => this.oldShrine.makeSounds(),
      () => this.krasue.makeSounds(),
      () => this.investigation.makeSounds(),
      () => this.walker.makeSounds(),
      () => this.desk.makeSounds(),
      () => this.hunt.makeSounds(),
      () => this.escape.makeSounds(),
      () => this.chest.makeSounds(),
      () => this.ritual.makeSounds(),
      () => this.vigilGhost.load(),
    ];
    for (const task of tasks) {
      await new Promise<void>((done) => setTimeout(done, 0));
      if (this.game.scene.isDisposed) return;
      await task().catch(() => undefined);
    }
  }

  async warmup(): Promise<void> {
    const pre = this.startPrewarmAudio();
    // Before anything is drawn: which lights reach a mesh is part of its shader.
    this.game.atmosphere.nightSight.excludedMeshes.push(
      ...this.vigil.heldMeshes,
      ...this.game.hands.meshes,
    );
    const spacesWarm =
      this.game.audio?.prewarmSpaces(["outdoors", "tent", "house", "underHouse", "wardrobe"]) ??
      Promise.resolve();
    const actors = [this.walker.models.walker, this.hunt.models.roamer, this.escape.root].map(
      (node) => ({
        node,
        position: node.position.clone(),
        rotation: node.rotation.clone(),
        enabled: node.isEnabled(),
      }),
    );
    this.walker.models.pose(new Vector3(0, 2.5, -14.5), new Vector3(0, 0, -1), 0);
    this.walker.models.walker.setEnabled(true);
    this.hunt.models.pose(new Vector3(2.6, 0, -26.5), new Vector3(0, 0, -1), 0, 1);
    this.escape.root.position.set(0, 2.5, -18);
    this.escape.root.setEnabled(true);
    const restoreHorror = this.horror.prepareWarm();
    const restoreVigilGhost = this.vigilGhost.prepareWarm();
    const restoreChanthou = this.chanthouPuzzle.prepareWarm();
    const restoreNeakTa = this.neakTa.prepareWarm(new Vector3(-1.6, 0, -13.2), {
      x: -2.4,
      z: -11.4,
    });
    const restoreCorpse = this.chest.body.prepareWarm();
    const restoreLamp = this.vigil.prepareWarm();
    const krasueWas = this.krasue.model.root.isEnabled();
    this.krasue.model.applyPresence(1, 0);
    this.krasue.model.pose(new Vector3(-1, 2.2, 34), new Vector3(0, 1.58, 46), 0, false);
    let krasueWarmFrame = 0;
    const krasueWarmObs = this.game.scene.onBeforeRenderObservable.add(() => {
      this.krasue.model.applyPresence(Math.floor(krasueWarmFrame++ / 3) % 2 ? 1 : 0.5);
    });
    const compact = this.game.preset.name === "low" || this.game.device.formFactor !== "desktop";
    const views = compact
      ? [
          { eye: new Vector3(0, 1.58, 46), target: new Vector3(-1, 1.3, 30), everything: true },
          { eye: new Vector3(0, 1.58, 0), target: new Vector3(0, 1.8, -12) },
          { eye: new Vector3(-2.4, 1.58, -11.4), target: new Vector3(-1.2, 1.0, -19) },
          { eye: new Vector3(-2.2, 4.12, -12.1), target: new Vector3(0.6, 3.4, -17.4) },
          { eye: new Vector3(14.5, 1.7, -6.5), target: new Vector3(24, 3.2, -19) },
        ]
      : [
          { eye: new Vector3(0, 1.58, 46), target: new Vector3(-1, 1.3, 30), everything: true },
          { eye: new Vector3(0, 1.58, 28), target: new Vector3(5, 1.4, 20) },
          { eye: new Vector3(1, 1.58, 18), target: new Vector3(0.5, 1.3, 2) },
          { eye: new Vector3(0, 1.58, 0), target: new Vector3(0, 1.8, -12) },
          { eye: new Vector3(1.25, 1.58, -9.5), target: new Vector3(0, 0.9, -17) },
          { eye: new Vector3(-2.4, 1.58, -11.4), target: new Vector3(-1.2, 1.0, -19) },
          {
            eye: SAVE_SHRINE_POSITION.add(new Vector3(0, 1.58, 3)),
            target: SAVE_SHRINE_POSITION.add(new Vector3(0, 1.6, 0)),
          },
          { eye: new Vector3(-2.2, 4.12, -12.1), target: new Vector3(0.6, 3.4, -17.4) },
          {
            eye: new Vector3(3.5, 4.08, -13.2),
            target: new Vector3(-4, 3.3, -14.5),
            everything: true,
          },
          { eye: new Vector3(-0.15, 4.1, -22.55), target: new Vector3(0, 3.6, -34) },
          { eye: new Vector3(0, 1.58, -22), target: new Vector3(0, 1.6, -34) },
        ];
    try {
      await Promise.all([
        warmSceneViews(this.game.scene, this.game.camera, views),
        this.oldShrine.grainReady,
        spacesWarm,
        pre.rain,
        pre.village,
        pre.survival,
        pre.score,
        pre.wind,
        pre.quiet,
      ]);
      // Deterministically compile BOTH solid and alpha-blended dissolve + dark-mist WebGPU
      // pipelines for the shrine white girl at the actual clearing (after `keepSurfaceDetail`
      // & `layShrineGrain` finish, with zero oscillation across the 11 village views!).
      const shrineView = this.oldShrine.warmView;
      this.oldShrine.setWarmMode("solid");
      await warmSceneViews(this.game.scene, this.game.camera, [shrineView]);
      this.oldShrine.setWarmMode("fading");
      await warmSceneViews(this.game.scene, this.game.camera, [shrineView]);
    } finally {
      this.oldShrine.setWarmMode("hidden");
      restoreLamp();
      restoreHorror();
      restoreVigilGhost();
      restoreChanthou();
      restoreNeakTa();
      restoreCorpse();
      this.game.scene.onBeforeRenderObservable.remove(krasueWarmObs);
      if (krasueWas) this.krasue.model.applyPresence(1, 0);
      else this.krasue.model.hideInstant();
      for (const actor of actors) {
        actor.node.position.copyFrom(actor.position);
        actor.node.rotation.copyFrom(actor.rotation);
        actor.node.setEnabled(actor.enabled);
      }
    }
  }

  private update(dt: number): void {
    if (!this.running) {
      // Keep the village sky, lanterns, rain, and night adaptation softly alive behind the entry veil.
      const eye = this.game.camera.globalPosition;
      this.candlelitSight(dt);
      this.lights.update(dt);
      this.rainAt.set(eye.x, eye.y + 7, eye.z);
      this.rain.light(this.lights.storm.level, 0, 0.55);
      this.sky.update(
        this.lights.storm.level,
        this.game.pipeline.main.imageProcessing.exposure,
        dt,
      );
      this.game.atmosphere.update(dt, this.lights.lightAtEye(eye));
      return;
    }
    const game = this.game;
    const eye = game.camera.globalPosition;
    this.forest.update(dt, game.player.feet);
    this.syncInteriorZones(game.player.feet);
    if (this.rainSound && this.rainFade < 1 && !this.resolution.active) {
      this.rainFade = Math.min(1, this.rainFade + dt / 0.85);
      this.rainSound.volume = this.rainTargetVolume * this.rainFade;
    }
    this.windAudio.update(dt);
    this.villageAudio.update(dt);
    this.clock.update(dt);
    this.draught.update(dt, game.player.feet);
    this.funeralRoom.update(dt, this.lights.tentLevel, this.draught, eye, this.lights.hangingLevel);
    this.funeralProps.update(dt, eye);
    this.incense.update(
      dt,
      this.lights.tentLevel,
      this.draught,
      eye,
      this.vigil.lamp.burning,
      (ward) => game.flags.get(`ep1.puzzle.ward.${ward}`, false),
    );
    if (!this.resolution.active) this.candlelitSight(dt);
    this.grass?.update(dt, eye);

    if (this.resolution.active) {
      this.beats.updateDawnPhone();
      this.lights.update(dt);
      this.sky.update(0, DAWN_LOOK.baseExposure, dt);
      game.atmosphere.update(dt, this.lights.lightAtEye(eye));
      this.syncObjectives();
      return;
    }
    if (game.flags.get("ep1.seal1.broken", false)) {
      this.layGhosts();
      if (game.flags.get("ep1.resolution.started", false)) {
        void this.resolution.begin();
        return;
      }
      const wantsPreDawnWell =
        game.flags.get("ep1.village.puzzlesActive", false) &&
        !game.flags.get(CHANTHOU_FLAGS.appeased, false);
      if (wantsPreDawnWell) {
        this.resolutionDelay += dt;
        const alreadyPreDawn = game.flags.get("ep1.predawn.active", false);
        if (!this.preDawnEntered && (alreadyPreDawn || this.resolutionDelay >= 9.5)) {
          this.enterPreDawn(alreadyPreDawn);
        }
      } else if (this.preDawnEntered) {
        if (this.chanthouPuzzle.preDawnApparitionDone) {
          this.postMemorialDelay += dt;
          if (this.postMemorialDelay >= 1.8) {
            void this.resolution.begin();
            return;
          }
        }
      } else {
        this.resolutionDelay += dt;
        if (this.resolutionDelay >= 12) {
          void this.resolution.begin();
          return;
        }
      }
    }

    this.vigil.update(dt);
    this.syncObjectives();
    this.barnGate.update(dt);
    this.trapdoor.update(dt);
    this.puzzles.update(dt);
    this.betel.update(dt);
    this.beats.update(dt);
    this.investigation.update(dt);
    if (!this.ghostsLaid) this.walker.update(dt);
    this.desk.update(dt);
    this.clues.update();
    const modalOpen =
      this.puzzles.uiOpen ||
      this.betel.uiOpen ||
      this.chanthouPuzzle.modalOpen ||
      this.investigation.puzzleOpen;
    this.chanthouPuzzle.update(
      dt,
      modalOpen ||
        this.walker.active ||
        this.hunt.brain.active ||
        this.escape.active ||
        this.vigilGhost.active ||
        this.horror.active ||
        this.krasue.brain.engaged ||
        this.oldShrine.active,
    );
    if (
      this.escape.active ||
      game.flags.get("ep1.ritual.ready", false) ||
      game.flags.get("ep1.chest.bronze_token.taken", false) ||
      game.inventory.has("bronze_token")
    ) {
      this.hunt.layToRest();
    } else if (!this.ghostsLaid) {
      this.hunt.update(dt);
    }
    // Introduce the Phra Phum save shrine clearly as soon as Sora enters the front yard past the gate
    if (
      !this.saveShrineNoticed &&
      !game.flags.get("ep1.saveShrine.introduced", false) &&
      !game.cutscene &&
      !game.threatActive &&
      game.flags.get("ep1.puzzle.gate.open", false) &&
      (game.player.feet.z < 36.5 || Vector3.Distance(game.player.feet, SAVE_SHRINE_POSITION) < 9.5)
    ) {
      this.saveShrineNoticed = true;
      game.flags.set("ep1.saveShrine.introduced", true);
      game.hints.show("note.saveShrineIntro", 9);
    }
    this.chest.update(dt);
    this.escape.update(dt);
    this.ritual.update(dt);

    const anyModal = modalOpen || this.chanthouPuzzle.modalOpen;
    if (!this.ghostsLaid) {
      this.vigilGhost.update(
        dt,
        anyModal ||
          this.walker.active ||
          this.hunt.brain.active ||
          this.escape.active ||
          this.krasue.brain.engaged ||
          this.horror.active ||
          this.oldShrine.active ||
          this.chanthouPuzzle.active,
      );
      this.horror.update(
        dt,
        anyModal ||
          this.walker.active ||
          this.hunt.brain.active ||
          this.escape.active ||
          this.krasue.brain.engaged ||
          this.vigilGhost.active ||
          this.oldShrine.active ||
          this.chanthouPuzzle.active,
      );
      this.krasue.update(
        dt,
        this.horror.active ||
          anyModal ||
          this.escape.active ||
          this.vigilGhost.active ||
          this.oldShrine.active ||
          this.chanthouPuzzle.active ||
          this.ritual.progress.coffinRefused ||
          this.ritual.progress.placed,
        anyModal,
      );
    }
    // The first seal takes the fire, and the forest knows.
    this.oldShrine.heedToken(this.ritual.progress.broken, this.villageAudio);
    this.oldShrine.update(
      dt,
      this.lights,
      this.villageAudio,
      anyModal ||
        this.ghostsLaid ||
        game.threatActive ||
        !!game.cutscene ||
        game.hiding ||
        this.escape.active ||
        this.horror.active ||
        this.krasue.brain.engaged ||
        this.vigilGhost.active ||
        this.chanthouPuzzle.active,
    );
    this.hintGuide.update(
      dt,
      !this.horror.active &&
        !this.krasue.brain.hunting &&
        !this.vigilGhost.active &&
        !this.chanthouPuzzle.active,
    );
    this.soundscape.update(dt);

    // Cold lamp-choking aura when Preay (village haunt, vigil ghost, Chanthou room haunt,
    // hallway walker, roamer, escape pursuer, old shrine procession, or well abyss) draws near
    const walkerChill = this.walker.brain.active
      ? Math.max(0, 1 - Vector3.Distance(eye, this.walker.brain.position) / 8.5) ** 2
      : 0;
    const huntChill = this.hunt.brain.active
      ? Math.max(0, 1 - Vector3.Distance(eye, this.hunt.brain.position) / 8.5) ** 2
      : 0;
    const escapeChill = this.escape.brain.active
      ? Math.max(0, 1 - Vector3.Distance(eye, this.escape.brain.position) / 9.5) ** 2
      : 0;
    this.lights.coldAura = Math.max(
      this.horror.preayChill,
      this.vigilGhost.chill,
      this.oldShrine.chill,
      this.chanthouPuzzle.chill,
      this.puzzles.wellChill,
      walkerChill,
      huntChill,
      escapeChill,
    );

    const activeDanger = Math.max(
      this.krasue.danger,
      this.walker.danger,
      this.hunt.danger,
      this.escape.danger,
      this.vigilGhost.danger,
    );
    const uiPaused = game.paused || game.cutscene || modalOpen || this.resolution.active;
    game.player.chaseAdrenaline = activeDanger;
    const hunter = this.hunter(eye);
    this.chaseMusic.update(dt, { ...hunter, paused: uiPaused });
    this.survivalAudio.update(
      dt,
      activeDanger,
      game.player.stamina,
      game.player.exhausted,
      this.walker.hiding.holdingBreath,
      uiPaused,
    );
    this.survivalUi.update({
      stamina: game.player.stamina,
      exhausted: game.player.exhausted,
      sprinting: game.player.sprinting,
      inWardrobe: !!this.walker.hiding.wardrobe,
      wardrobeDanger: this.walker.inspectingWardrobe || this.escape.inspectingWardrobe,
      holdingBreath: this.walker.hiding.holdingBreath,
      breath: this.walker.hiding.breath,
      danger: activeDanger,
      pulse: this.survivalAudio.pulse,
      reducedMotion: game.player.reducedMotion,
      banner: this.escape.banner ?? this.krasue.banner,
      touchEnabled: game.input.touchEnabled,
      hidden: uiPaused,
      // The open satchel shows both, and its button sits under this panel on a narrow window.
      lampOil: game.satchel.isOpen ? undefined : this.vigil.lamp.oil,
      lampState: this.vigil.lamp.state,
      matchesLeft: game.inventory.count("matches"),
      matchesUsed: this.vigil.matchesUsed,
    });

    const pressure = Math.max(
      this.horror.dread * 0.78,
      this.chanthouPuzzle.dread * 0.86,
      this.oldShrine.chill * 0.82,
      this.oldShrine.processionDread * 0.88,
      this.puzzles.wellDreadPressure * 0.75,
      this.night.threatSilence * 0.45,
      this.villageAudio.silence * 0.5,
      (this.saveShrine?.silence ?? 0) * 0.4,
      this.krasue.brain.active ? 0.65 : 0,
      walkerChill * 0.85,
      huntChill * 0.9,
      activeDanger,
    );
    this.score.pressure(pressure);
    // Sora's fear narrows sight; keep camera rotation completely steady during all Krasue
    // encounters (no involuntary tremor/roll fighting mouse look), reserving subtle tremor
    // only for close non-Krasue pursuits.
    const fearTarget = Math.min(1, pressure * 0.65);
    game.atmosphere.mood.fear += (fearTarget - game.atmosphere.mood.fear) * Math.min(1, dt * 1.5);
    const tremorDanger = Math.max(this.walker.danger, this.hunt.danger, this.escape.danger);
    game.player.dreadTremor = tremorDanger > 0.55 ? (tremorDanger - 0.55) * 0.8 : 0;
    game.wind.calm = Math.max(
      this.night.threatSilence,
      this.villageAudio.silence,
      this.saveShrine?.silence ?? 0,
    );
    game.wind.tension = Math.max(pressure, this.horror.dread * 0.65);
    this.score.update(dt);
    this.night.update(dt);
    this.lights.lookingAt = game.interaction.distance;
    this.lights.update(dt);

    const wind = game.wind;
    const slant = wind.at(eye.x, eye.z) * 0.32;
    this.rain.system.direction1.set(wind.dirX * slant - 0.05, -1, wind.dirZ * slant + 0.02);
    this.rain.system.direction2.set(wind.dirX * slant + 0.01, -1, wind.dirZ * slant + 0.08);
    this.rainAt.set(eye.x - wind.dirX * slant * 4, eye.y + 7, eye.z - wind.dirZ * slant * 4);
    // Throttle outdoor CPU rain emission indoors where only shutter slivers are visible
    this.rain.system.emitRate =
      this.housebound > 0.85 ? Math.round(this.rainBaseRate * 0.3) : this.rainBaseRate;
    this.rain.light(this.lights.storm.level, this.lights.lampFlame * 0.25, 0.55);

    const mist = game.pipeline.fog;
    const standoffDark = Math.max(0, Math.min(1, this.lights.standoffDarkness));
    if (mist && !this.resolution.active) {
      // Deep beneath the old forest's dense canopy, storm flashes never wash out the shrine clearing.
      const canopyShade = 1 - 0.65 * this.forest.depth;
      const f = this.lights.storm.level * (1 - 0.84 * standoffDark) * canopyShade;
      const own =
        (1 +
          (FUNERAL_LOOK.mist - 1) * this.candlelit +
          (HOUSE_LOOK.mist - 1) * this.housebound * (1 - this.candlelit)) *
        (1 - 0.28 * this.forest.depth) *
        (1 - 0.94 * standoffDark);
      const [r, g, b] = VILLAGE_NIGHT.fogAmbient;
      mist.ambient.set(
        r * own + f * FLASH_MIST[0],
        g * own + f * FLASH_MIST[1],
        b * own + f * FLASH_MIST[2],
      );
    }
    const playerFeet = game.player.feet;
    const dripsNear =
      !inHouseRooms(playerFeet) &&
      (playerFeet.x * playerFeet.x + (playerFeet.z + 14) * (playerFeet.z + 14) < 38 * 38 ||
        (playerFeet.z > 40 && Math.abs(playerFeet.x) < 28));
    this.drips.setActive(dripsNear);
    if (dripsNear) this.drips.light(this.lights.storm.level);
    this.sky.update(
      this.lights.storm.level * (1 - 0.78 * standoffDark),
      game.pipeline.main.imageProcessing.exposure,
      dt,
    );
    game.atmosphere.update(dt, this.lights.lightAtEye(eye));

    const flashing = this.lights.flashing;
    if (flashing && !this.wasFlashing) {
      const timer = setTimeout(
        () => {
          this.thunderTimers.delete(timer);
          if (this.resolution.active || this.game.scene.isDisposed) return;
          const a = Math.random() * Math.PI * 2;
          const far = 25 + Math.random() * 55;
          const at = new Vector3(
            eye.x + Math.cos(a) * far,
            eye.y + 20 + far * 0.3,
            eye.z + Math.sin(a) * far,
          );
          this.villageAudio.play("thunder", at, 0.58, 1.08 - (far / 80) * 0.22);
        },
        1400 + Math.random() * 2400,
      );
      this.thunderTimers.add(timer);
    }
    this.wasFlashing = flashing;
  }

  /**
   * The first seal is broken and the night is over: every ghost is gone at once, and none is seen
   * again in the morning (the user, December 2026).
   */
  private layGhosts(): void {
    if (this.ghostsLaid) return;
    this.ghostsLaid = true;
    this.krasue.stop();
    this.escape.stop();
    this.walker.layToRest();
    this.hunt.layToRest();
    this.horror.layToRest();
    this.vigilGhost.layToRest();
    this.chanthouPuzzle.stopHostileHaunts();
    this.neakTa.setEnabled(false);
  }

  /**
   * Quiet Pre-Dawn interlude (~05:15 AM) right after breaking the First Seal:
   * rain eases, thunder stops, every hostile haunt is gone, and Sora walks out in peace
   * to lay the girl in white’s sash, keepsake, and one stick of incense beside the brick well.
   */
  private enterPreDawn(restoring = false): void {
    if (this.preDawnEntered) return;
    this.preDawnEntered = true;
    const g = this.game;
    g.flags.set("ep1.predawn.active", true);
    g.flags.set("ep1.clock", "05:15");
    this.rainBaseRate = 0;
    this.rain.system.stop();
    this.drips.stop();
    this.rainSound?.stop();
    this.score.pressure(0);
    this.survivalAudio.stop();
    this.chaseMusic.stop();
    this.lights.storm.hold = 0;
    g.wind.base = 0.14;
    g.wind.calm = 0;
    g.wind.tension = 0;
    this.clock.announce("05:15", t("clock.label.predawn"), !restoring);
    const hasAllOfferings =
      g.inventory.has("white_silk_sash") &&
      g.inventory.has("servant_hairpin") &&
      g.inventory.has("wooden_comb");
    g.hints.show(hasAllOfferings ? "note.preDawnWell" : "note.preDawnAttic", 8);
    if (!restoring) {
      const well = new Vector3(-9.5, 1.2, 33.0);
      const fromFeet = well.subtract(g.player.feet);
      const far = fromFeet.length();
      // Keep Chanthou's soft pre-dawn voice clearly directional even from the old forest clearing.
      const callAt =
        far > 16 ? g.player.feet.add(fromFeet.scale(16 / far)).add(new Vector3(0, 1.2, 0)) : well;
      void this.voice
        .say("E1-CH-PREDAWN-CALL", {
          position: callAt,
          delaySeconds: 1.6,
          volume: 0.9,
        })
        .then(() => this.voice.say("E1-CH-PREDAWN-SORA"));
    }
    this.objectivesDirty = true;
    if (!restoring) void this.beats.saveProgress();
  }

  private dawn(): void {
    const g = this.game;
    this.layGhosts();
    this.chanthouPuzzle.stopForDawn();
    this.rain.system.stop();
    this.drips.stop();
    this.rainSound?.stop();
    this.score.pressure(0);
    this.voice.stop(true);
    void this.voice.preload("dawn");
    this.villageAudio.stopAll();
    g.wind.base = 0.16;
    g.wind.calm = 0;
    g.wind.tension = 0;
    this.night.stopForDawn();
    this.soundscape.stop();
    this.survivalAudio.stop();
    this.chaseMusic.stop();
    this.survivalUi.update({
      stamina: 1,
      exhausted: false,
      sprinting: false,
      inWardrobe: false,
      wardrobeDanger: false,
      holdingBreath: false,
      breath: 1,
      danger: 0,
      pulse: 0,
      reducedMotion: true,
      hidden: true,
    });
    this.horror.stop();
    this.lowMist?.stop();
    // Rich golden-hour sunrise sky dome, warm morning PBR IBL & dawn color grade (never flat grey void!)
    this.sky.setDawn();
    this.lights.dawn();
    installDawnEnvironment(g.scene, 0.88);
    g.atmosphere.setGrade(DAWN_GRADE);
    this.clock.announce("05:30", "Dawn", false);
    g.scene.clearColor.set(...DAWN_LOOK.clearColor, 1);
    g.atmosphere.baseExposure = DAWN_LOOK.baseExposure;
    g.atmosphere.maxExposure = DAWN_LOOK.maxExposure;
    g.atmosphere.nightSightFloor = 0;
    g.atmosphere.nightSightIntensity = DAWN_LOOK.nightSightIntensity;
    g.atmosphere.nightSight.range = DAWN_LOOK.nightSightRange;
    g.pipeline.main.imageProcessing.exposure = DAWN_LOOK.baseExposure;
    if (g.pipeline.fog) {
      g.pipeline.fog.mistStrength = 0;
      g.pipeline.fog.fieldStrength = 0.22;
      g.pipeline.fog.density = DAWN_LOOK.fogDensity;
      g.pipeline.fog.ambient.set(...DAWN_LOOK.fogAmbient);
    } else {
      g.scene.fogDensity = DAWN_LOOK.fogDensity;
      g.scene.fogColor.set(...DAWN_LOOK.fogAmbient);
    }
    this.lights.update(0);
    this.sky.update(0, DAWN_LOOK.baseExposure, 0);
    g.atmosphere.update(0, 1);
    this.chest.body.pose(0);
    this.chest.body.setLid(0);
    const audio = g.audio;
    if (audio) {
      const rate = audio.context.sampleRate;
      const birds = dawnBirds(rate, seededRandom(5));
      void audio
        .spatialSound("dawn_birds", audio.buffer(birds, rate), "ambience", new Vector3(10, 4, 8), {
          loop: true,
          minDistance: 10,
          volume: 0.2,
        })
        .then((sound) => sound.play())
        .catch(() => undefined);
    }
  }

  /** Records an automatic safe Act I checkpoint at major story milestones without interrupting play. */
  private markSafeMilestone(location: string): void {
    const game = this.game;
    const data = this.beats.captureProgress();
    const feet = game.player.feet;
    Object.assign(data.flags, {
      "checkpoint.spawn.cp": data.checkpoint,
      "checkpoint.spawn.x": feet.x,
      "checkpoint.spawn.y": feet.y,
      "checkpoint.spawn.z": feet.z,
      "checkpoint.spawn.yaw": game.player.yaw,
    });
    void game.checkpoints.mark(data, location).catch(() => undefined);
  }

  /**
   * Restores the last safe Episode 1 checkpoint in-place (< 0.6 s) without reloading the page
   * or re-downloading the village GLB/textures. Falls back cleanly to a full reload if the save
   * belongs to another episode or the studio prologue (CP0).
   */
  private async retryCheckpointInPlace(saved: SaveData): Promise<boolean> {
    if (saved.episode !== 1 || saved.checkpoint === "CP0") return false;
    const g = this.game;

    // 1. Stop every active chase, haunt, puzzle, music, voice, subtitle & spatial cue immediately
    this.chaseMusic.stop();
    this.survivalAudio.stop();
    this.villageAudio.stopAll();
    this.voice.stop(true);
    g.subtitles.hide();
    g.hints.hide();
    this.investigation.audio.stop();
    this.score.pressure(0);
    // Reset (not stop!) so Krasue and VillageHorrorDirector remain active on checkpoint retry.
    this.krasue.resetForRetry();
    this.escape.stop(true);
    this.horror.cancelTransient();
    this.vigilGhost.reset();
    this.ritual.resetActive();
    this.resolutionDelay = 0;
    this.preDawnEntered = false;
    this.postMemorialDelay = 0;
    this.ghostsLaid = false;

    // 2. Restore durable flags, inventory, sketchbook, lamp, incense & clock from checkpoint snapshot
    g.resumedSave = structuredClone(saved);
    g.flags.load(saved.flags);
    g.flags.set("ep1.checkpoint", saved.checkpoint);
    g.flags.set("ep1.clock", saved.clock);
    g.inventory.load(saved.inventory);
    this.vigil.restoreCheckpoint(saved);
    g.sketchbook?.restore(
      String(saved.flags["sketchbook.written"] ?? "")
        .split(",")
        .filter(Boolean),
    );
    this.clock.announce(saved.clock, undefined, false);

    // 3. Re-sync every live puzzle, prop, collider, door, and spatial audio controller to rolled-back flags
    this.horror.resetForRetry();
    this.beats.resetForRetry();
    this.betel.resetForRetry();
    this.puzzles.resetForRetry();
    this.chanthouPuzzle.resetForRetry();
    this.krasueObstacles.resetForRetry();
    this.trapdoor.resetForRetry();
    this.investigation.resetForRetry();
    this.desk.resetForRetry();
    this.chest.resetForRetry();
    this.barnGate.resetForRetry();
    this.oldShrine.resetForRetry();
    this.walker.resetForRetry(saved);
    this.hunt.resetForRetry(saved);

    // 4. Reset lighting & atmosphere gates cleanly
    this.lights.wick = 1;
    this.lights.standoffDarkness = 0;
    this.lights.coldAura = 0;
    this.lights.storm.hold = null;
    g.atmosphere.dim = 1;

    // 4. Resolve exact checkpoint spawn coordinates (authored shrine/manual spawn or CP1–CP6 default)
    const spawn = this.area.level.spawns.get("player");
    const cp = saved.checkpoint;
    const actTwo = g.flags.get("ep1.act2.started", false);
    let feet =
      cp === "CP6"
        ? CP6_FEET.clone()
        : cp === "CP5"
          ? CP5_FEET.clone()
          : cp === "CP4"
            ? CP4_FEET.clone()
            : cp === "CP3"
              ? CP3_FEET.clone()
              : actTwo
                ? CP2_FEET.clone()
                : (spawn?.position.clone() ?? Vector3.Zero());
    let yaw =
      cp === "CP6"
        ? CP6_YAW
        : cp === "CP5"
          ? CP5_YAW
          : cp === "CP4"
            ? CP4_YAW
            : cp === "CP3"
              ? CP3_YAW
              : actTwo
                ? Math.PI
                : (spawn?.yaw ?? 0);
    if (saved.flags["checkpoint.spawn.cp"] === cp) {
      const p = ["x", "y", "z", "yaw"].map((axis) => saved.flags[`checkpoint.spawn.${axis}`]);
      if (p.every((v) => typeof v === "number" && Number.isFinite(v))) {
        feet = new Vector3(p[0] as number, p[1] as number, p[2] as number);
        yaw = p[3] as number;
      }
    }

    // 5. Teleport player, restore stamina/controls, and sync visible interior zones
    g.player.teleport(feet, yaw);
    g.player.pitch = 0;
    g.player.resetStamina?.();
    g.fallGuard.reset(feet);
    this.syncInteriorZones(feet);
    this.objectivesDirty = true;
    this.syncObjectives();

    // 6. Release UI & fade cleanly back into the village (< 0.6s total!)
    g.fade.hideCard();
    g.input.clear();
    g.cutscene = false;
    g.threatActive = false;
    g.hiding = false;
    g.gated.holdStill = false;
    g.gated.holdLook = false;
    g.gated.hiding = false;
    g.gated.notebook = false;
    this.survivalUi.update({
      stamina: 1,
      exhausted: false,
      sprinting: false,
      inWardrobe: false,
      wardrobeDanger: false,
      holdingBreath: false,
      breath: 1,
      danger: 0,
      pulse: 0,
      reducedMotion: false,
      hidden: true,
    });
    await g.fade.to(0, 0.52);
    void g.input.lockPointer();
    return true;
  }

  /** Loads the redesigned mastered CC0 Village soundscape and SFX pools in paced waves. */
  private async makeSounds(pre?: NonNullable<ActOne["warmupAudio"]>): Promise<void> {
    const audio = this.game.audio;
    if (!audio) {
      await this.investigation.makeSounds();
      return;
    }
    const disposed = () => this.game.scene.isDisposed || this.resolution.active;
    const rate = audio.context.sampleRate;

    const loadRain = async () => {
      const recRain = pre ? await pre.rain : await audio.load(ep1AudioUrls("amb_ep1_village_rain"));
      if (disposed()) return;
      // Keep outdoor monsoon rain soft and misty so speech, footsteps and haunted cues stand out clearly.
      this.rainTargetVolume = recRain ? 0.13 : 0.085;
      this.rainFade = 0;
      const rain = await audio.sound(
        "village_rain",
        recRain ??
          audio.buffer(
            [villageRain(rate, seededRandom(3)), villageRain(rate, seededRandom(5))],
            rate,
          ),
        "ambience",
        0,
      );
      if (disposed()) return;
      this.rainSound = rain;
      this.rainSound.loop = true;
      this.rainSound.play();
    };

    if (!pre) {
      this.score = new DreadScore(audio);
      this.score.onSting = (kind, volume) =>
        stingGust(this.game.wind, kind, volume, this.score.lead(kind));
      this.saveShrine.score = this.score;
      this.oldShrine.score = this.score;
    }

    const yieldFrame = () => new Promise<void>((done) => setTimeout(done, 24));
    const runPaced = async (tasks: (() => Promise<unknown>)[]) => {
      for (const task of tasks) {
        if (disposed()) return;
        await task().catch(() => undefined);
        await yieldFrame();
      }
    };

    const wave1Tasks: (() => Promise<unknown>)[] = [
      () => loadRain(),
      () => pre?.score ?? this.score.load(ep1AudioUrls("amb_ep1_village_dread")),
      () => pre?.village ?? this.villageAudio.load(),
      () => pre?.survival ?? this.survivalAudio.load(),
      () => this.chaseMusic.load(),
      () => this.night.makeSounds(),
      () => this.soundscape.makeSounds(),
      () => pre?.wind ?? this.windAudio.makeSounds(),
      () => this.puzzles.makeSounds(),
      () => this.voice.preload("act1"),
    ];

    const wave2Tasks: (() => Promise<unknown>)[] = [
      () => pre?.quiet ?? this.makeQuietSounds(),
      () => this.voice.preload("act2"),
      () => this.voice.preload("act3"),
      () => this.voice.preload("dawn"),
    ];

    // Pace audio synthesis/decoding across frames so neither Wave 1 nor Wave 2 ever
    // stalls the main thread with back-to-back procedural DSP loops during gameplay.
    await runPaced(wave1Tasks);
    if (disposed()) return;
    await runPaced(wave2Tasks);
  }
}

function sheerNets(materials: readonly Material[]): void {
  for (const material of materials) {
    if (!(material instanceof PBRMaterial) || !/mosquito_net/.test(material.name)) continue;
    material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    material.useAlphaFromAlbedoTexture = false;
    material.albedoColor = Color3.FromHexString("#524c44").toLinearSpace();
    material.alpha = 0.12;
    material.disableDepthWrite = true;
    material.directIntensity = 0.55;
    material.backFaceCulling = false;
  }
}
