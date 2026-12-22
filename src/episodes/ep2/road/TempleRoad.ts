import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Game } from "@/core/Game";
import { loadArea, type Area } from "@/core/areaLoader";
import { warmSceneViews } from "@/render/warmSceneViews";
import { NIGHT_GRADE } from "@/render/nightGrade";
import type { MistPocket } from "@/render/mist";
import { bakePlantHeights, namedRoot, type PlantRules } from "@/render/plantHeights";
import { HOUSE_LOOK, LAMP_OUT, VILLAGE_NIGHT } from "@/episodes/ep1/data/villageLook";
import { LevelParts } from "@/episodes/ep1/village/LevelParts";
import { applyShopPropsPass } from "@/episodes/ep1/village/ShopPropsPass";
import { refineShopMaterials } from "@/episodes/ep1/village/VillageShopUpgrades";
import { looseMotion } from "../pagodaWind";
import { LanternEquipment } from "@/systems/lamp/LanternEquipment";
import { PagodaLights } from "../PagodaLights";
import { PagodaSoundscape } from "../PagodaSoundscape";
import { ROAD_NIGHT } from "../audio/nightPlans";
import { simulationStep } from "../data/balance";
import { Ep2Story } from "../Ep2Story";
import { ROAD } from "../data/scenes";
import { ROAD_NOTES, type RoadNoteId } from "./roadNotes";
import { buildRoadFarForest } from "./roadFarForest";
import { blendRoadGround } from "./roadGround";
import { weldGroundSeams } from "./roadGroundSeams";
import { roadCenterX, roadPoint } from "./roadCurve";
import { captureRoadGrassTemplates, RoadGrass, type RoadGrassTemplates } from "./roadGrass";
import { RoadFlamesAndSmoke } from "./roadFlamesAndSmoke";
import { loadRoadShopHeroes } from "./roadShops";
import { applyEp2SurfacePass } from "../ep2SurfacePass";
import { ROAD_FLOOR, thickenUndergrowth } from "../forestUndergrowth";
import {
  addRoadBrandedProps,
  applyRealBrands,
  paintRoadBanners,
  paintRoadSign,
  paintShopCalendar,
} from "../props/ep2Brands";

function indoors(x: number, y: number, z: number): boolean {
  return ROAD.rooms.some(
    (r) =>
      x > r.minX &&
      x < r.maxX &&
      z > r.minZ &&
      z < r.maxZ &&
      y > ((r as { minY?: number }).minY ?? -1),
  );
}

/**
 * Ground mist: along the curved road's low ruts, through the dark jungle tunnel, round the
 * fallen tree, in the forest hollow, and lying across the hamlet and stream (at most eight).
 */
const MIST: MistPocket[] = [
  { x: roadCenterX(82), z: 82, radiusX: 11, radiusZ: 24, baseY: 0.02, height: 0.82, density: 0.42 },
  { x: roadCenterX(54), z: 54, radiusX: 10, radiusZ: 14, baseY: 0.02, height: 0.78, density: 0.44 },
  { x: roadCenterX(22), z: 22, radiusX: 8, radiusZ: 18, baseY: 0.02, height: 0.86, density: 0.48 },
  { x: 0, z: -8, radiusX: 7, radiusZ: 7, baseY: 0.02, height: 0.92, density: 0.44 },
  {
    x: roadCenterX(-28),
    z: -28,
    radiusX: 6,
    radiusZ: 12,
    baseY: 0.02,
    height: 0.82,
    density: 0.46,
  },
  { x: -23, z: -18, radiusX: 10, radiusZ: 12, baseY: -0.1, height: 1.15, density: 0.54 },
  { x: -20, z: -33, radiusX: 10, radiusZ: 5, baseY: 0.02, height: 0.9, density: 0.45 },
  { x: 12.5, z: -4.5, radiusX: 11, radiusZ: 14, baseY: 0.02, height: 0.96, density: 0.54 },
];

/** Plants whose crowns move in the wind: the scanned trees, palms, bananas and undergrowth. */
const ROAD_PLANTS: PlantRules = {
  rootOf: namedRoot(/^(tree|palm|banana|bamboo|banyan)_\d+(\.\d+)?$/),
  loose: looseMotion,
};

/** Episode 1's exact cool indigo-slate night-vision fog ambient (`VILLAGE_NIGHT`). */
const ROAD_FOG_AMBIENT = VILLAGE_NIGHT.fogAmbient;

/**
 * Scene 1 · The Road to Wat Prey Sre. The moto-dop sets Sora down among the last houses of a
 * roadside hamlet (Sok Heng's expanded Khmer coffin shop, Chheang Ly's incense & candle shop,
 * Meng Hour's offerings shop, two stilt houses, the Neak Ta's banyan) and will go no further;
 * she walks the last kilometre over the bridge and up the laterite road in the dark. A tamarind
 * has come down across it.
 * Beside the road stands the ruined wayside temple (Preah Vihear Chas), wrapped in yantra cloth,
 * strangler-fig roots, and peeling Preta murals. The caretaker's damp temple register says Sok
 * came asking for the back gate's key; the brass key still hangs on a red thread by the ancient
 * Buddha altar. Through the broken rear sanctuary door, a footpath winds through the forest to
 * the pagoda's rear wall.
 */
export class TempleRoad {
  area!: Area;
  lights!: PagodaLights;
  equipment!: LanternEquipment;
  readonly story: Ep2Story;
  readonly sounds: PagodaSoundscape;
  private grass!: RoadGrass;
  private flamesAndSmoke!: RoadFlamesAndSmoke;
  private housebound = 0;
  private lampOffAdapt = 0;
  private running = false;

  constructor(private readonly game: Game) {
    this.story = new Ep2Story(game, "road");
    this.sounds = new PagodaSoundscape(game, ROAD_NIGHT);
  }
  get progress() {
    return this.story.progress;
  }
  get active(): boolean {
    return this.running;
  }

  async load(): Promise<void> {
    const g = this.game;
    let grassTemplates: RoadGrassTemplates = { tall: null, low: null };
    this.area = await loadArea(g.scene, "ep2", "ep2_area_road", {
      cellSize: 16,
      keep: [
        /^interact_/,
        /^ep2_brand_/,
        /^ep2_hero_/,
        /^ep2_temple_yantra/,
        /^roadblock_chevron_plank_/,
        "road_sign_face",
        "shop_calendar_face",
      ],
      beforeBatch: (container) => {
        bakePlantHeights(container, ROAD_PLANTS);
        // Extract Episode 2's 2K photogrammetry grass templates before batching!
        grassTemplates = captureRoadGrassTemplates(container);
        // The ground's material seams, cracked apart by the packer's quantizing, closed again.
        weldGroundSeams(container);
        // Episode 1's shop glass, enamelware & woven basket floor upgrades before static batching.
        refineShopMaterials(g.scene, container);
        applyShopPropsPass(new LevelParts(g.scene, container), () => null);
        // Episode 1's grain, threads and pores on every solid surface (ep2SurfacePass.ts).
        applyEp2SurfacePass(g.scene, container);
        // Companions round each fern and aroid, so the floor grows in clumps (forestUndergrowth.ts).
        thickenUndergrowth(g.scene, container, ROAD_FLOOR);
      },
      coarse: { pattern: /leaf|leaves|fern|bark|bamboo|flora/, cellSize: 16 },
    });
    applyRealBrands(g.scene, g.scene.materials);
    paintRoadBanners(g.scene);
    addRoadBrandedProps(g.scene);
    await loadRoadShopHeroes(g.scene, this.area);
    // Small interior shop goods, dense boulders, undergrowth & far canopy vanish in Episode 1's
    // night fog: aggressive distance LODs slash rendered triangles (~11M -> ~2.5M) for 50-60 fps.
    for (const mesh of g.scene.meshes) {
      if (!(mesh instanceof Mesh)) continue;
      const matName = mesh.material?.name ?? "";
      const radius = mesh.getBoundingInfo().boundingSphere.radiusWorld;
      if (matName.startsWith("ep2_road_brand_")) {
        mesh.addLODLevel(26 + radius, null);
      } else if (
        /^M_vroad_goods_|^M_ep2_ritual_packs$|^M_ep2_shop_pbr_|^M_ep2_road_(coffin_|beeswax|candle_|coil_|incense_|joss_|saffron|maroon_|marigold|jasmine|lotus_|banana_|bucket_|bamboo_easel)/.test(
          matName,
        ) ||
        /^vroad_goods_\d+_ph_/.test(mesh.name)
      ) {
        mesh.addLODLevel(28 + radius, null);
      } else if (/grass_medium|grass_bermuda|dandelion_01|celandine_01/i.test(matName)) {
        mesh.addLODLevel(38 + radius, null);
      } else if (
        /boulder_01|single_root|shrub_0|water_jar|bark_debris|dry_branches|wild_grass|fern|calathea|anthurium|nettle|weed/i.test(
          matName,
        )
      ) {
        mesh.addLODLevel(30 + radius, null);
      } else if (
        /^M_flora_(forest_tree_gn|forest_banyan|bamboo_clump|banana_clump|sugar_palm)/i.test(
          matName,
        )
      ) {
        mesh.addLODLevel(50 + radius, null);
      }
    }
    await Promise.all([paintRoadSign(g.scene), paintShopCalendar(g.scene)]);
    // Past the walls the road, its ditches and the forest go on into the haze (Episode 1's
    // village does the same), so neither end of the road is a wall.
    // One ground, its road, ditches, yards and forest floor fraying into each other (roadGround.ts).
    buildRoadFarForest(g.scene, g.wind, blendRoadGround(g.scene));
    this.grass = new RoadGrass(g.scene, g.preset, g.wind, grassTemplates);
    this.flamesAndSmoke = new RoadFlamesAndSmoke(g.scene, g.preset.name === "low");
    g.fallGuard.bounds = ROAD.bounds;
    g.camera.maxZ = 110;
    this.lights = new PagodaLights(g, this.area, MIST, { look: "village" });
    // The road runs 180 m north to south: one moon shadow map over all of it.
    const moon = this.lights.moon;
    if (moon.shadowEnabled) {
      moon.position.set(9.8, 34.6, 5.3);
      moon.orthoLeft = -80;
      moon.orthoRight = 80;
      moon.orthoTop = 80;
      moon.orthoBottom = -80;
      moon.shadowMaxZ = 140;
    }
    const resume = this.game.flags.get("ep2.road.key", false);
    const at = resume ? ROAD.shop : ROAD.spawn;
    g.spawnPlayer(new Vector3(at.x, at.y, at.z), at.yaw);
    this.equipment = new LanternEquipment(
      g,
      this.lights,
      "No matches. The shop must still have a box somewhere.",
    );
    this.story.equipment = this.equipment;
    await this.equipment.load();
    const viewmodel = [...this.equipment.held.meshes, ...g.hands.meshes];
    for (const light of [this.lights.sky, this.lights.moon, ...this.lights.flames])
      light.excludedMeshes.push(...viewmodel);
    this.lights.excludeFromPracticals(viewmodel);
    for (const m of this.area.level.interactables) g.interaction.add(m.name, m.node);
    g.interaction.allow = (id) => this.allowed(id);
    g.bus.on("interact:use", ({ id }) => {
      if (this.story.busy || g.cutscene || !this.allowed(id)) return;
      void this.use(id).catch((error) => {
        console.error("[Episode 2 · road]", error);
        void g.subtitles.say("Sora", "The page is still here. Try the interaction again.", 4);
      });
    });
    g.bus.on("interact:focus", () => g.hints.show("hint.use", 4));
    this.sync();
  }

  async warmup(): Promise<void> {
    const g = this.game;
    const cofEye = roadPoint(76.5, -2.5);
    const cofTgt = roadPoint(76.5, -10.5);
    const incEye = roadPoint(60.5, -2.0);
    const incTgt = roadPoint(60.5, -9.8);
    const offEye = roadPoint(84.5, 2.0);
    const offTgt = roadPoint(84.5, 9.8);
    await warmSceneViews(g.scene, g.camera, [
      {
        eye: new Vector3(ROAD.spawn.x, 1.7, ROAD.spawn.z),
        target: new Vector3(roadCenterX(80), 1.5, 80),
      },
      { eye: new Vector3(cofEye.x, 1.7, cofEye.z), target: new Vector3(cofTgt.x, 1.4, cofTgt.z) },
      { eye: new Vector3(incEye.x, 1.7, incEye.z), target: new Vector3(incTgt.x, 1.4, incTgt.z) },
      { eye: new Vector3(offEye.x, 1.7, offEye.z), target: new Vector3(offTgt.x, 1.4, offTgt.z) },
      { eye: new Vector3(roadCenterX(24), 1.7, 24), target: new Vector3(roadCenterX(10), 1.5, 10) },
      { eye: new Vector3(-2.0, 2.0, 1.8), target: new Vector3(-7.2, 2.2, -0.4) },
      { eye: new Vector3(-9.5, 2.4, -0.4), target: new Vector3(-16.2, 2.2, -0.4) },
      { eye: new Vector3(-22, 1.6, -26), target: new Vector3(ROAD.gate.x, 1.5, ROAD.gate.z) },
    ]);
  }

  async begin(): Promise<void> {
    const g = this.game;
    this.lights.begin();
    if (g.pipeline.fog) g.pipeline.fog.ambient.set(...ROAD_FOG_AMBIENT);
    else g.scene.fogColor.set(...ROAD_FOG_AMBIENT);
    const feet = g.player.feet;
    this.housebound = indoors(feet.x, feet.y, feet.z) ? 1 : 0;
    this.lampOffAdapt = this.equipment.visibleFlame < 0.08 ? 1 : 0;
    this.villageNightSight(0);
    g.atmosphere.nightSight.excludedMeshes.push(...this.equipment.held.meshes, ...g.hands.meshes);
    g.cutscene = true;
    g.scene.onBeforeRenderObservable.add(() => this.update(g.deltaSeconds));
    if (import.meta.env.DEV) (window as unknown as { road: TempleRoad }).road = this;
    await g.fade.to(1, 0);
    await g.fade.waitForEnter(
      () => {
        void g.input.lockPointer();
        void g.audio?.unlock();
      },
      { scene: "pagoda" },
    );
    await this.sounds.load();
    if (!g.flags.get("ep2.started", false)) {
      g.flags.set("ep2.started", true);
      document.exitPointerLock();
      await g.fade.show({
        title: "The Whispering Pagoda",
        body: "Episode II · Scene I · The Road to Wat Prey Sre · The last night of Pchum Ben · 11:20 PM",
        button: "Walk the last kilometre",
      });
      g.fade.hideCard();
      await this.story.persist("Road · Fallen tamarind");
    }
    this.running = true;
    g.cutscene = false;
    await g.fade.to(0, 2);
    if (this.story.leaving) {
      await this.story.travel("Pagoda · Naga gate");
      return;
    }
    this.story.message(
      "Sora",
      g.flags.get("ep2.road.key", false)
        ? "The key to the back gate. The footpath behind the old temple."
        : "The moto wouldn't go past the last houses. One kilometre, Sok's map says. Over the bridge, up this road.",
    );
    this.equipment.introduce("ep2.hint.controls");
  }

  private allowed(id: string): boolean {
    if (this.progress.stage !== "road") return false;
    if (id === "interact_caretaker_key") return !this.game.flags.get("ep2.road.key", false);
    if (id === "interact_back_gate") return true;
    return id.replace("interact_", "") in ROAD_NOTES;
  }

  private async use(id: string): Promise<void> {
    const g = this.game,
      story = this.story;
    if (id === "interact_caretaker_key") {
      g.flags.set("ep2.road.key", true);
      g.inventory.add("caretaker_key");
      this.sync();
      story.message(
        "Sora",
        "An old brass key on a red thread. Its tag says ទ្វារក្រោយ: the back gate.",
      );
      await story.saveProgress("Road · The old temple");
      return;
    }
    if (id === "interact_back_gate") {
      if (!g.inventory.has("caretaker_key")) {
        story.message(
          "Sora",
          "A chain and an old Chinese padlock. The caretaker kept the key inside the old wayside temple back by the road.",
        );
        return;
      }
      await story.dialog(async () => {
        await story.view.show(
          "The back gate",
          [
            "The brass key is stiff with rust, then the lock gives all at once. The chain slides off the bars into the leaves.",
            "Beyond the wall the forest is thinner. A lamp is burning somewhere among the stupas. Somewhere a monk is chanting the last night of Pchum Ben.",
          ],
          ["Go into the pagoda"],
        );
      });
      g.inventory.remove("caretaker_key");
      this.progress.finishRoad();
      g.flags.set("ep2.checkpoint", "CP0");
      await story.travel("Pagoda · Naga gate");
      return;
    }
    const note = id.replace("interact_", "") as RoadNoteId;
    if (!(note in ROAD_NOTES)) return;
    const entry: { title: string; text: readonly string[]; button?: string } = ROAD_NOTES[note];
    await story.dialog(async () => {
      g.flags.set("lore.ep2.road." + note, true);
      await story.view.show(
        entry.title,
        [...entry.text],
        [entry.button ?? "Copy into the sketchbook"],
      );
      await story.persist();
    });
  }

  private sync(): void {
    const taken = this.game.flags.get("ep2.road.key", false);
    const key = this.area.level.interactables.find((m) => m.name === "interact_caretaker_key");
    key?.node.setEnabled(!taken);
  }

  /**
   * Episode 1's exact night-vision curve (`ActOne.candlelitSight` + `VILLAGE_NIGHT` / `HOUSE_LOOK`
   * / `LAMP_OUT`): cool moonlit indigo rim around the lamp's warm amber pool, shrinking to arm's
   * reach (`3.2 m`) when Sora's lantern is out so dark-vision and shop glows match Episode 1.
   */
  private villageNightSight(dt: number): void {
    const g = this.game;
    const atmosphere = g.atmosphere;
    const sight = atmosphere.nightSight;
    const feet = g.player.feet;
    const insideTarget = indoors(feet.x, feet.y, feet.z) ? 1 : 0;
    const lampOffTarget = this.equipment.visibleFlame < 0.08 ? 1 : 0;
    if (dt > 0) {
      this.housebound += (insideTarget - this.housebound) * Math.min(1, dt * 1.2);
      this.lampOffAdapt += (lampOffTarget - this.lampOffAdapt) * Math.min(1, dt * 1.35);
    }
    const h = this.housebound;
    const lampOff = this.lampOffAdapt;
    this.lights.indoors = h;

    const mix = (night: number, house: number) => night + (house - night) * h;
    const out = (lit: number, dark: number) => lit + (dark - lit) * lampOff;

    sight.diffuse.set(0.58 + 0.05 * lampOff, 0.67 + 0.06 * lampOff, 0.83 + 0.07 * lampOff);
    atmosphere.nightSightFloor = out(0.23, 0.94);
    atmosphere.nightSightIntensity =
      VILLAGE_NIGHT.nightSightIntensity * out(mix(1, HOUSE_LOOK.nightSight), LAMP_OUT.sight);
    sight.range = out(VILLAGE_NIGHT.nightSightRange, LAMP_OUT.sightRange);

    const eye = out(1, LAMP_OUT.exposure);
    atmosphere.baseExposure = eye * mix(VILLAGE_NIGHT.baseExposure, HOUSE_LOOK.baseExposure);
    atmosphere.maxExposure = eye * mix(VILLAGE_NIGHT.maxExposure, HOUSE_LOOK.maxExposure);
    atmosphere.blendGrade(NIGHT_GRADE, HOUSE_LOOK.grade, h);
    g.scene.environmentIntensity = (0.36 - 0.12 * h) * (1 - 0.35 * lampOff);
    if (g.pipeline.fog) {
      const mist = mix(1, HOUSE_LOOK.mist);
      g.pipeline.fog.ambient.set(
        ROAD_FOG_AMBIENT[0] * mist,
        ROAD_FOG_AMBIENT[1] * mist,
        ROAD_FOG_AMBIENT[2] * mist,
      );
    }
  }

  private update(dt: number): void {
    const g = this.game;
    if (!this.running) {
      this.villageNightSight(dt);
      this.lights.update(dt, this.equipment.visibleFlame);
      return;
    }
    const feet = g.player.feet;
    const simDt = simulationStep(dt);
    this.grass.update(dt, feet.x, feet.z);
    this.flamesAndSmoke.update(dt, g.camera.globalPosition, this.equipment.visibleFlame);
    this.lights.scare = 0;
    this.villageNightSight(dt);
    this.equipment.update(simDt);
    this.sounds.update(dt, [], false, false);
    const inside = indoors(feet.x, feet.y, feet.z);
    this.sounds.haunt(
      dt,
      {
        x: feet.x,
        z: feet.z,
        yaw: g.player.yaw,
        stage: "arrival",
        safe: inside,
        // Indoors the chant from the pagoda falls away behind the walls.
        inHall: inside,
        fear: 0,
        moving: g.player.speed > 0.2,
      },
      false,
    );
    g.threatActive = false;
    g.atmosphere.mood.fear = 0;
  }
}
