import { t } from "@/data/strings";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Game } from "@/core/Game";
import { loadArea, type Area } from "@/core/areaLoader";
import { warmSceneViews } from "@/render/warmSceneViews";
import { NightVision } from "@/render/NightVision";
import { PagodaLights } from "./PagodaLights";
import { PagodaZones, zoneOf } from "./PagodaZones";
import { LanternEquipment } from "@/systems/lamp/LanternEquipment";
import { PagodaSoundscape } from "./PagodaSoundscape";
import { buildFarForest } from "./pagodaFarForest";
import { PagodaCinematics } from "./cinematics/PagodaCinematics";
import { COLLAPSE_KEEP } from "./cinematics/LibraryCollapse";
import { inKuti, simulationStep } from "./data/balance";
import { PagodaGate } from "./PagodaGate";
import { PAGODA_PLANTS } from "./pagodaWind";
import { PagodaWater, waterUvs } from "./PagodaWater";
import { SHORTCUTS, onGardenSide, visitedZone } from "./data/shortcuts";
import { buildBelt, captureBeltTemplates } from "./pagodaForestBelt";
import type { PlantTemplate } from "@/render/plantCopies";
import { bakePlantHeights } from "@/render/plantHeights";
import { applyPagodaRealisticUpgrades } from "./PagodaRealisticUpgrades";
import { applyEp2SurfacePass } from "./ep2SurfacePass";
import { addPagodaBrandedProps } from "./props/pagodaBrandedProps";
import { Ep2Story } from "./Ep2Story";
import { PAGODA_SIGHT, PAGODA_SIGHT_ZONES } from "./ep2Sight";
import { ANCESTORS, ENTRY, KUTI, BOUNDS, NOTES, type NoteId, type Offering } from "./data/pagoda";

/**
 * Scene 2 · The Whispering Pagoda: the stupa garden, the pond and the lost garden outdoors;
 * Sophal's kuti, the prayer hall and the old cloister under a roof. Sophal, the four family
 * offerings, the bell verse and the bronze lock. When the lock opens, the bridge leads to the
 * scripture house (Scene 3, vault/ScriptureHouse.ts).
 *
 * The haunting (the walking dead, the apparitions, the Krasue overhead, the catches) is
 * retired for now while the environment is rebuilt; its systems stay in this folder,
 * unwired, for the horror pass that follows.
 */
export class WhisperingPagoda {
  area!: Area;
  lights!: PagodaLights;
  private zones!: PagodaZones;
  private water!: PagodaWater;
  equipment!: LanternEquipment;
  private gate!: PagodaGate;
  readonly story: Ep2Story;
  readonly sounds: PagodaSoundscape;
  readonly cinematics: PagodaCinematics;
  private sight!: NightVision;
  private running = false;
  private readonly abort = new AbortController();

  constructor(private readonly game: Game) {
    this.story = new Ep2Story(game, "pagoda");
    this.sounds = new PagodaSoundscape(game);
    this.cinematics = new PagodaCinematics(game, this.sounds);
  }
  get progress() {
    return this.story.progress;
  }
  get view() {
    return this.story.view;
  }
  get active(): boolean {
    return this.running;
  }
  get paused(): boolean {
    const g = this.game;
    return (
      this.story.busy ||
      g.cutscene ||
      g.satchel.isOpen ||
      !!g.sketchbook?.isVisible ||
      g.notebook.isOpen ||
      document.hidden ||
      !g.input.pointerLocked
    );
  }
  async load(): Promise<void> {
    const g = this.game;
    let beltTemplates: { trees: PlantTemplate[]; undergrowth: PlantTemplate[] } = {
      trees: [],
      undergrowth: [],
    };
    this.area = await loadArea(g.scene, "ep2", "ep2_area_pagoda", {
      // The pagoda is draw-call bound, not fill or vertex bound: 16 m cells (24 m in the
      // garden zones) cut its frame from about 39 ms to 28 ms on an M1 Pro.
      cellSize: 16,
      keep: [/^mirror_disc_/, /^bridge_symbol_/, "hall_chain", /^bridge_plank/, ...COLLAPSE_KEEP],
      beforeBatch: (container) => {
        // The fully authored seated monk replaces the first-pass sculpt, and the shrouds
        // built into older area exports stay hidden with the rest of the haunting.
        for (const mesh of container.meshes)
          if (/^(sophal_|pret_shroud_)/.test(mesh.name)) {
            mesh.isVisible = false;
            mesh.setEnabled(false);
          }
        // The dolls and red cord bound round the garden's trees belong to the haunting.
        for (const mesh of container.meshes)
          if (/^(garden_tree_doll_|hanging_doll|red_string_web)/.test(mesh.name)) {
            mesh.isVisible = false;
            mesh.setEnabled(false);
          }
        bakePlantHeights(container, PAGODA_PLANTS);
        beltTemplates = captureBeltTemplates(container);
        waterUvs(container);
        const realisticUpgrades = applyPagodaRealisticUpgrades(g.scene, container);
        applyEp2SurfacePass(g.scene, container);
        g.scene.onDisposeObservable.addOnce(() => realisticUpgrades.dispose());
      },
      coarse: { pattern: /leaf|leaves|fern|bark|bamboo/, cellSize: 24 },
      group: zoneOf,
      cellSizeFor: (mesh) => (zoneOf(mesh) ? 24 : undefined),
    });
    g.fallGuard.bounds = BOUNDS;
    g.camera.maxZ = 130;
    this.lights = new PagodaLights(g, this.area);
    buildFarForest(g.scene, g.wind, g.scene.getMaterialByName("M_ep2_earth"));
    buildBelt(g.scene, beltTemplates);
    this.water = new PagodaWater(g);
    this.zones = new PagodaZones(this.area.container.meshes);
    // Real, branded everyday things in the kuti and on the supply tables (props/).
    const branded = addPagodaBrandedProps(g.scene);
    g.scene.onDisposeObservable.addOnce(() => branded.dispose());
    this.spawn();
    this.equipment = new LanternEquipment(g, this.lights);
    this.story.equipment = this.equipment;
    await this.equipment.load();
    await this.cinematics.load();
    for (const light of [this.lights.sky, this.lights.moon, ...this.lights.flames])
      if (light !== this.lights.lamp)
        light.excludedMeshes.push(...this.equipment.held.meshes, ...g.hands.meshes);
    for (let i = 0; i < 4; i++) this.node("bridge_symbol_" + i)?.setEnabled(false);
    const gateMarker = this.area.level.interactables.find((m) => m.name === "interact_bridge_lock");
    if (!gateMarker) throw new Error("Missing bridge lock marker");
    gateMarker.node.setEnabled(false);
    gateMarker.node.name = "retired_bridge_lock_block";
    this.gate = new PagodaGate(g.scene);
    gateMarker.node = this.gate.root;
    for (const m of this.area.level.interactables) {
      if (m.name.startsWith("interact_stupa_")) {
        // The turned bronze shell is hollow; its solid inner floor must catch the
        // ordinary interaction ray when Sora looks down into the offering bowl.
        const bowl = m.node.getChildMeshes()[0];
        const bronze =
          bowl?.material instanceof PBRMaterial ? bowl.material.clone(m.name + "_bronze") : null;
        if (bronze) for (const part of m.node.getChildMeshes()) part.material = bronze;
        const floor = CreateCylinder(
          m.name + "_inner_floor",
          { diameter: 0.33, height: 0.016, tessellation: 32 },
          g.scene,
        );
        floor.parent = m.node;
        floor.setAbsolutePosition(m.position.add(new Vector3(0, 0.012, 0.05)));
        floor.material = bronze ?? bowl?.material ?? null;
      }
      // The empty bowls were a lure for the dead; with the haunting retired they stay put.
      if (m.name === "interact_pickup_bowls") continue;
      g.interaction.add(m.name, m.node);
    }
    g.interaction.allow = (id) => this.allowed(id);
    g.bus.on("interact:use", ({ id }) => {
      if (this.story.busy || g.cutscene || !this.allowed(id)) return;
      void this.use(id).catch((error) => {
        console.error("[Episode 2]", error);
        void g.subtitles.say("Sora", "The page is still here. Try the interaction again.", 4);
      });
    });
    g.bus.on("interact:focus", ({ id }) => this.focus(id));
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.code === "Space" && g.input.pointerLocked) e.preventDefault();
      },
      { signal: this.abort.signal },
    );
    g.scene.onDisposeObservable.addOnce(() => this.abort.abort());
    this.sync();
  }
  private node(name: string): TransformNode | null {
    return this.game.scene.getTransformNodeByName(name) ?? this.game.scene.getMeshByName(name);
  }
  private spawn(): void {
    const at =
      !this.game.flags.get("ep2.monk.met", false) || this.game.resumedSave?.checkpoint === "CP0"
        ? ENTRY
        : KUTI;
    this.game.spawnPlayer(new Vector3(at.x, at.y, at.z), at.yaw);
    this.game.fallGuard.bounds = BOUNDS;
  }

  /** Pre-renders key pagoda areas behind the black load fade so shaders never stall. */
  async warmup(): Promise<void> {
    const g = this.game;
    await warmSceneViews(g.scene, g.camera, [
      { eye: new Vector3(ENTRY.x, ENTRY.y + 1.58, ENTRY.z), target: new Vector3(0, 1.8, 0) },
      { eye: new Vector3(KUTI.x, KUTI.y + 1.58, KUTI.z), target: new Vector3(0, 1.8, -10) },
      { eye: new Vector3(-12, 1.6, 8.5), target: new Vector3(-42, 1.4, -36) },
      { eye: new Vector3(20, 1.6, 12), target: new Vector3(22, 3, -1) },
    ]);
  }

  async begin(): Promise<void> {
    const g = this.game;
    this.lights.begin();
    this.cinematics.begin();
    this.sight = new NightVision(() => g.atmosphere, PAGODA_SIGHT, PAGODA_SIGHT_ZONES, "canopy");
    const feet = g.player.feet;
    this.sight.reset(feet.x, feet.y, feet.z);
    g.atmosphere.nightSight.excludedMeshes.push(...this.equipment.held.meshes, ...g.hands.meshes);
    g.cutscene = true;
    g.scene.onBeforeRenderObservable.add(() => this.update(g.deltaSeconds));
    if (import.meta.env.DEV) (window as unknown as { pagoda: WhisperingPagoda }).pagoda = this;
    await g.fade.to(1, 0);
    await g.fade.waitForEnter(
      () => {
        void g.input.lockPointer();
        void g.audio?.unlock();
      },
      { scene: "pagoda" },
    );
    await this.sounds.load();
    if (!g.flags.get("ep2.scene.pagoda", false)) {
      g.flags.set("ep2.scene.pagoda", true);
      document.exitPointerLock();
      await g.fade.show({
        title: "Scene II · The Whispering Pagoda",
        body: "The naga gate · 11:45 PM",
        button: t("ep2.card.button"),
      });
      g.fade.hideCard();
      await this.story.persist("Pagoda · Naga gate");
    }
    this.running = true;
    g.cutscene = false;
    await g.fade.to(0, 2);
    // The bridge lock opened in an earlier session: carry on into the scripture house.
    if (this.story.leaving) {
      await this.story.travel("Scripture house · Reading hall");
      return;
    }
    this.message(
      "Sora",
      this.progress.stage === "arrival"
        ? "The pagoda. A lamp is still burning in the kuti, to the left."
        : "The silver flowers. Four family stupas, four offerings.",
    );
    this.equipment.introduce("ep2.hint.controls");
  }
  private allowed(id: string): boolean {
    const s = this.progress.stage;
    if (!id.startsWith("interact_")) return false;
    if (id === "interact_monk" || id === "interact_supplies" || id === "interact_lore_monk")
      return s === "arrival" || s === "garden";
    if (id.startsWith("interact_stupa_")) return s === "garden";
    if (id === "interact_pickup_bowls") return false;
    if (id.startsWith("interact_pickup_"))
      return (
        s === "garden" &&
        !this.game.flags.get("ep2.pickup." + id.replace("interact_pickup_", ""), false)
      );
    if (id.startsWith("interact_bell")) return s === "garden";
    if (id.startsWith("interact_lore_hall"))
      return s === "garden" && this.game.flags.get("ep2.hall.open", false);
    if (id === "interact_bridge_lock") return s === "garden";
    for (const way of SHORTCUTS)
      if (id === "interact_shortcut_" + way.id)
        return (
          !this.game.flags.get("ep2.shortcut." + way.id, false) &&
          onGardenSide(way, this.game.player.feet)
        );
    return false;
  }
  private focus(id: string): void {
    const key = id.includes("stupa")
      ? "ep2.hint.stupa"
      : id.includes("bell_") && id !== "interact_bell_verse"
        ? "ep2.hint.bell"
        : "hint.use";
    this.game.hints.show(key, 4);
  }
  private message(speaker: string, text: string): void {
    this.story.message(speaker, text);
  }
  private async use(id: string): Promise<void> {
    const g = this.game,
      p = this.progress,
      story = this.story;
    if (id === "interact_monk") {
      await story.dialog(
        async () => {
          if (!g.flags.get("ep2.cinematic.sophal", false)) {
            this.view.hide();
            await this.cinematics.sophal();
            g.flags.set("ep2.cinematic.sophal", true);
          }
          await this.view.show(
            "Venerable Sophal",
            [
              "The white thread lies across his open palm. Four silver flowers mark the family stupas. Oil and matches wait on the table.",
              "Nothing for the dead is kept here any more, he says. Rice is still left at the village's old spirit house in the grove, beyond the north wall. A lotus grows only in the sunken tank, past the western lanes. Sanctified water stands before the images at the end of the ruined gallery, east beyond the clearing.",
              "When the four are fed, the bronze lock on the pond bridge will open. The scripture house is on the far side.",
            ],
            ["Receive the white thread"],
          );
          p.meetMonk();
          g.flags.set("ep2.checkpoint", "CP1");
          await story.persist("Pagoda · Sophal’s kuti");
        },
        () => this.sync(),
      );
      return;
    }
    if (id === "interact_supplies") {
      await story.dialog(async () => {
        g.inventory.add("matches", Math.max(0, 10 - g.inventory.count("matches")));
        g.inventory.add("oil", Math.max(0, 2 - g.inventory.count("oil")));
        await this.view.show(
          "Sophal’s table",
          [
            "A tin of kerosene and a dry matchbox. Take what you need.",
            "F lights or extinguishes the lamp. X slides its shutter without using a match. R refills the tank. With the shutter closed, my eyes slowly learn the dark.",
          ],
          ["Close the matchbox"],
        );
        await story.persist();
      });
      return;
    }
    if (id.startsWith("interact_shortcut_")) {
      const way = SHORTCUTS.find((w) => id === "interact_shortcut_" + w.id);
      if (!way) return;
      g.flags.set("ep2.shortcut." + way.id, true);
      this.message("Sora", way.opened);
      this.sounds.throw(this.game.player.feet);
      await story.saveProgress();
      this.sync();
      return;
    }
    if (id.startsWith("interact_pickup_")) {
      const item = id.replace("interact_pickup_", "") as Offering;
      if (p.collect(item)) {
        this.message(
          "Sora",
          item === "rice"
            ? "Two portions of rice. Chea, and Kanha."
            : item === "lotus"
              ? "A lotus bud. For the one who tended the pond."
              : "Sanctified water. For Chhun.",
        );
        await story.saveProgress();
        this.sync();
      }
      return;
    }
    if (id.startsWith("interact_stupa_")) {
      const ancestor = ANCESTORS.find((a) => id === "interact_stupa_" + a.id);
      if (!ancestor) return;
      await story.dialog(
        async () => {
          if (p.offered(ancestor.id)) {
            await this.view.show(
              ancestor.name,
              [ancestor.inscription, "The offering rests undisturbed."],
              ["Leave it in peace"],
            );
            return;
          }
          const choice = await this.view.show(
            ancestor.name,
            [
              ancestor.inscription,
              "The silver five-petalled flower matches the emblem in Sok’s journal.",
            ],
            ["Offer rice balls", "Offer a lotus bud", "Offer sanctified water", "Leave the stupa"],
          );
          if (choice === 3) return;
          const result = p.offer(ancestor.id, (["rice", "lotus", "water"] as const)[choice]);
          if (result !== "placed") {
            await this.view.show(
              ancestor.name,
              [
                result === "wrong"
                  ? "The inscription remembers a different kindness. I should keep this offering."
                  : result === "missing"
                    ? "I have not gathered that offering yet. The trays stand along the garden’s outer paths."
                    : "The offering is already placed.",
              ],
              ["Read the inscription again"],
            );
            return;
          }
          await story.persist("Pagoda · Sophal’s kuti");
        },
        () => this.sync(),
      );
      return;
    }
    if (id === "interact_bell_verse") {
      g.flags.set("ep2.verse.read", true);
      await story.dialog(() =>
        this.view.show(
          "The bell verse",
          [
            "First the deepest voice calls the earth. Then the smallest voice calls the sky. Last the middle voice carries us home.",
            "The bells are large, small, and middle in that order. Their sound will carry across the garden.",
          ],
          ["Remember the verse"],
        ),
      );
      return;
    }
    if (/^interact_bell_[0-2]$/.test(id)) {
      const bell = Number(id.at(-1));
      this.sounds.ring(bell);
      const open = p.ring(bell);
      this.message("Sora", open ? "The chains have fallen." : "The bronze is still ringing.");
      await story.saveProgress();
      this.sync();
      return;
    }
    if (id.startsWith("interact_lore_")) {
      const note = id.replace("interact_lore_", "") as NoteId;
      if (!(note in NOTES)) return;
      await story.dialog(async () => {
        if (!p.read(note)) return;
        await this.view.show(NOTES[note].title, [NOTES[note].text], ["Copy into the sketchbook"]);
        await story.persist();
      });
      return;
    }
    if (id === "interact_bridge_lock") {
      if (p.offerings < 4) {
        this.message(
          "Sora",
          `${p.offerings} of the four flowers answer. The others are still dark.`,
        );
        return;
      }
      p.openBridge();
      g.flags.set("ep2.checkpoint", "CP2");
      this.sync();
      this.message("Sora", "Four offerings. The bronze lock has opened. The scripture house.");
      await story.travel("Scripture house · Reading hall");
    }
  }
  private sync(): void {
    const g = this.game,
      p = this.progress;
    const bridge = p.flags.get("ep2.bridge.open", false),
      hall = p.flags.get("ep2.hall.open", false);
    this.gate.sync(p);
    this.node("hall_chain")?.setEnabled(!hall);
    for (const name of ["bridge_lock", "hall_chain"])
      if (name === "bridge_lock" ? bridge : hall)
        g.scene.getTransformNodeByName("col_" + name + "_body")?.dispose();
    for (const way of SHORTCUTS) {
      const open = g.flags.get("ep2.shortcut." + way.id, false);
      this.node("interact_shortcut_" + way.id)?.setEnabled(!open);
      if (open) g.scene.getTransformNodeByName("col_shortcut_" + way.id + "_body")?.dispose();
    }
    for (const item of ["rice", "lotus", "water"])
      this.node("interact_pickup_" + item)?.setEnabled(!p.flags.get("ep2.pickup." + item, false));
    for (const a of ANCESTORS) {
      const mat = this.node("interact_stupa_" + a.id)?.getChildMeshes()[0]?.material;
      if (mat instanceof PBRMaterial)
        mat.emissiveColor = p.offered(a.id) ? new Color3(0.08, 0.055, 0.02) : Color3.Black();
    }
  }
  private update(dt: number): void {
    if (!this.running) {
      this.water.update(dt);
      return;
    }
    const g = this.game,
      p = this.progress;
    const simDt = simulationStep(dt);
    const feet = g.player.feet;
    this.zones.update(feet);
    this.water.update(dt);
    // The notebook's map draws each part of the lost garden once Sora has been there.
    const visited = visitedZone(feet);
    if (visited && !g.flags.get("ep2.visited." + visited, false))
      g.flags.set("ep2.visited." + visited, true);
    this.sight.update(dt, feet.x, feet.y, feet.z, this.equipment.visibleFlame);
    this.equipment.update(simDt);
    this.cinematics.update(document.hidden || this.cinematics.director.isPaused ? 0 : dt);
    this.sounds.update(dt, [], false, false);
    this.sounds.haunt(
      dt,
      {
        x: feet.x,
        z: feet.z,
        yaw: g.player.yaw,
        stage: p.stage,
        safe: inKuti(feet),
        inHall: feet.x > 17.6 && feet.x < 26.4 && feet.z > -8.4 && feet.z < 6.4,
        fear: 0,
        moving: g.player.speed > 0.2,
      },
      false,
    );
    g.threatActive = false;
    g.atmosphere.mood.fear = 0;
  }
}
