import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Game } from "@/core/Game";
import { loadArea, type Area } from "@/core/areaLoader";
import { warmSceneViews } from "@/render/warmSceneViews";
import { NightVision, type SightZone } from "@/render/NightVision";
import type { MistPocket } from "@/render/mist";
import { bakePlantHeights, namedRoot, type PlantRules } from "@/render/plantHeights";
import { looseMotion } from "../pagodaWind";
import { LanternEquipment } from "@/systems/lamp/LanternEquipment";
import { PagodaLights } from "../PagodaLights";
import { PagodaSoundscape } from "../PagodaSoundscape";
import { ROAD_NIGHT } from "../audio/nightPlans";
import { simulationStep } from "../data/balance";
import { Ep2Story } from "../Ep2Story";
import { EP2_SIGHT } from "../ep2Sight";
import { ROAD } from "../data/scenes";
import { ROAD_NOTES, type RoadNoteId } from "./roadNotes";
import { buildRoadFarForest } from "./roadFarForest";
import { blendRoadGround } from "./roadGround";
import { weldGroundSeams } from "./roadGroundSeams";
import { dressRoadPuddles } from "./roadPuddles";
import { applyEp2SurfacePass } from "../ep2SurfacePass";
import { ROAD_FLOOR, thickenUndergrowth } from "../forestUndergrowth";
import {
  addRoadBrandedProps,
  applyRealBrands,
  paintRoadSign,
  paintShopCalendar,
  paintShopSign,
} from "../props/ep2Brands";

/**
 * The road's indoor and open spaces for night vision; the forest either side is canopy. The
 * hamlet's yards south of the bridge lie open to the sky.
 */
const SIGHT_ZONES: SightZone[] = [
  { minX: -4.5, maxX: 4.5, minZ: -44, maxZ: 104, space: "open" },
  { minX: -6, maxX: 6, minZ: 6, maxZ: 16, space: "open" },
  { minX: -9, maxX: 9, minZ: 44, maxZ: 104, space: "open" },
  ...ROAD.rooms.map((r) => ({ ...r, space: "indoor" as const })),
];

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
 * Ground mist: along the road's low ruts, round the fallen tree, in the forest hollow, and
 * lying in the hamlet's road and down the stream (at most eight).
 */
const MIST: MistPocket[] = [
  { x: 0, z: 78, radiusX: 9, radiusZ: 26, baseY: 0.02, height: 0.8, density: 0.4 },
  { x: 0, z: 30, radiusX: 6, radiusZ: 20, baseY: 0.02, height: 0.7, density: 0.42 },
  { x: 0, z: -8, radiusX: 7, radiusZ: 7, baseY: 0.02, height: 0.9, density: 0.4 },
  { x: 0, z: -30, radiusX: 5, radiusZ: 12, baseY: 0.02, height: 0.8, density: 0.45 },
  { x: -24, z: -16, radiusX: 9, radiusZ: 12, baseY: -0.1, height: 1.1, density: 0.5 },
  { x: -20, z: -33, radiusX: 10, radiusZ: 5, baseY: 0.02, height: 0.9, density: 0.42 },
  { x: 14, z: 6, radiusX: 10, radiusZ: 14, baseY: 0.02, height: 0.8, density: 0.34 },
];

/** Plants whose crowns move in the wind: the scanned trees, palms, bananas and undergrowth. */
const ROAD_PLANTS: PlantRules = {
  rootOf: namedRoot(/^(tree|palm|banana|bamboo|banyan)_\d+(\.\d+)?$/),
  loose: looseMotion,
};

/** A moonlit haze for the long road: the near-black pagoda fog made the far road a wall. */
const ROAD_FOG_AMBIENT: [number, number, number] = [0.03, 0.042, 0.05];

/**
 * Scene 1 · The Road to Wat Prey Sre. The moto-dop sets Sora down among the last houses of a
 * roadside hamlet (a coffin shop, a shut stall, two stilt houses, the Neak Ta's banyan) and
 * will go no further; she walks the last kilometre over the bridge and up the laterite road
 * in the dark. A tamarind has come down across it.
 * Beside it stands the shophouse of Ta Saing, the pagoda's achar, shut since he died: the
 * shop below, the family's rooms above. His ledger says Sok came asking for the back gate's
 * key; the key still hangs at the family altar upstairs. The footpath behind the house leads
 * through the forest to the pagoda's rear wall.
 */
export class TempleRoad {
  area!: Area;
  lights!: PagodaLights;
  equipment!: LanternEquipment;
  readonly story: Ep2Story;
  readonly sounds: PagodaSoundscape;
  private sight!: NightVision;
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
    this.area = await loadArea(g.scene, "ep2", "ep2_area_road", {
      cellSize: 16,
      keep: [/^interact_/, "road_sign_face", "shop_sign_face"],
      beforeBatch: (container) => {
        bakePlantHeights(container, ROAD_PLANTS);
        // The rain in the ruts as water, its shore fading into the mud (roadPuddles.ts).
        dressRoadPuddles(g.scene, container);
        // The ground's material seams, cracked apart by the packer's quantizing, closed again.
        weldGroundSeams(container);
        // Episode 1's grain, threads and pores on every solid surface (ep2SurfacePass.ts).
        applyEp2SurfacePass(g.scene, container);
        // Companions round each fern and aroid, so the floor grows in clumps (forestUndergrowth.ts).
        thickenUndergrowth(g.scene, container, ROAD_FLOOR);
      },
      coarse: { pattern: /leaf|leaves|fern|bark|bamboo|flora/, cellSize: 24 },
    });
    applyRealBrands(g.scene, g.scene.materials);
    addRoadBrandedProps(g.scene);
    // The labelled bottles and tins are a hand's size: past 30 m (the road runs 150 m) they
    // are a few pixels each, so they drop out instead of costing a draw each.
    for (const mesh of g.scene.meshes) {
      if (!(mesh instanceof Mesh) || !mesh.material?.name.startsWith("ep2_road_brand_")) continue;
      mesh.addLODLevel(30 + mesh.getBoundingInfo().boundingSphere.radiusWorld, null);
    }
    await Promise.all([paintRoadSign(g.scene), paintShopSign(g.scene), paintShopCalendar(g.scene)]);
    // Past the walls the road, its ditches and the forest go on into the haze (Episode 1's
    // village does the same), so neither end of the road is a wall.
    // One ground, its road, ditches, yards and forest floor fraying into each other (roadGround.ts).
    buildRoadFarForest(g.scene, g.wind, blendRoadGround(g.scene));
    g.fallGuard.bounds = ROAD.bounds;
    g.camera.maxZ = 110;
    this.lights = new PagodaLights(g, this.area, MIST);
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
    for (const light of [this.lights.sky, this.lights.moon, ...this.lights.flames])
      light.excludedMeshes.push(...this.equipment.held.meshes, ...g.hands.meshes);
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
    await warmSceneViews(g.scene, g.camera, [
      {
        eye: new Vector3(ROAD.spawn.x, 1.7, ROAD.spawn.z),
        target: new Vector3(0, 1.5, -10),
      },
      { eye: new Vector3(-8.5, 1.7, -0.5), target: new Vector3(-10.4, 1.2, -0.4) },
      { eye: new Vector3(-13.5, 4.5, 0), target: new Vector3(-15.6, 3.5, 0.5) },
      { eye: new Vector3(-22, 1.6, -26), target: new Vector3(ROAD.gate.x, 1.5, ROAD.gate.z) },
      { eye: new Vector3(-6.2, 1.7, 69.6), target: new Vector3(-11.5, 1.1, 69.5) },
      { eye: new Vector3(2, 1.7, 84), target: new Vector3(12, 2, 72) },
      { eye: new Vector3(0, 1.7, 50), target: new Vector3(0, 1.5, 100) },
    ]);
  }

  async begin(): Promise<void> {
    const g = this.game;
    this.lights.begin();
    if (g.pipeline.fog) g.pipeline.fog.ambient.set(...ROAD_FOG_AMBIENT);
    else g.scene.fogColor.set(...ROAD_FOG_AMBIENT);
    this.sight = new NightVision(() => g.atmosphere, EP2_SIGHT, SIGHT_ZONES, "canopy");
    const feet = g.player.feet;
    this.sight.reset(feet.x, feet.y, feet.z);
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
        ? "The key to the back gate. The footpath behind the shop."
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
      await story.saveProgress("Road · Ta Saing’s shophouse");
      return;
    }
    if (id === "interact_back_gate") {
      if (!g.inventory.has("caretaker_key")) {
        story.message(
          "Sora",
          "A chain and an old Chinese padlock. The achar kept the key. His shop is back by the road.",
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

  private update(dt: number): void {
    if (!this.running) return;
    const g = this.game,
      feet = g.player.feet;
    const simDt = simulationStep(dt);
    this.sight.update(dt, feet.x, feet.y, feet.z, this.equipment.visibleFlame);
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
