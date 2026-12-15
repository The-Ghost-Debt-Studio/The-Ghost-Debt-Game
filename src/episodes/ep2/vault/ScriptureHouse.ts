import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Game } from "@/core/Game";
import { loadArea, type Area } from "@/core/areaLoader";
import { applyEp2SurfacePass } from "../ep2SurfacePass";
import { VAULT_FLOOR, thickenUndergrowth } from "../forestUndergrowth";
import { encodeSaveCode } from "@/systems/saves/saveCode";
import { warmSceneViews } from "@/render/warmSceneViews";
import { NightVision, type SightZone } from "@/render/NightVision";
import type { MistPocket } from "@/render/mist";
import { bakePlantHeights, namedRoot, type PlantRules } from "@/render/plantHeights";
import { looseMotion } from "../pagodaWind";
import { CheaHands } from "@/player/CheaHands";
import { LanternEquipment } from "@/systems/lamp/LanternEquipment";
import { PagodaLights } from "../PagodaLights";
import { PagodaSoundscape } from "../PagodaSoundscape";
import { VAULT_NIGHT } from "../audio/nightPlans";
import { PagodaCinematics } from "../cinematics/PagodaCinematics";
import { PAGODA_GRADE } from "../pagodaLook";
import { simulationStep } from "../data/balance";
import { Ep2Story } from "../Ep2Story";
import { EP2_SIGHT } from "../ep2Sight";
import { VAULT } from "../data/scenes";
import { ANCESTORS, DAWN, MEMORY, MIRROR_TARGETS, NOTES, type NoteId } from "../data/pagoda";
import { VAULT_NOTES, type VaultNoteId } from "./vaultNotes";
import { addVaultBrandedProps } from "../props/ep2Brands";
import { MEMORY_EAST, VaultCulling, vaultGroup } from "./vaultCulling";

/** The scripture house (raised floor 1.32 m), and the memory clearing far to the east. */
const SIGHT_ZONES: SightZone[] = [
  { minX: -6.5, maxX: 6.5, minZ: -39, maxZ: -20.5, minY: 0.9, space: "indoor" },
  { minX: 7, maxX: 17, minZ: 3, maxZ: 13, space: "indoor" },
  { minX: -26, maxX: 16, minZ: -14, maxZ: 16, space: "open" },
  { minX: 69, maxX: 91, minZ: -16, maxZ: 16, space: "open" },
];

const MIST: MistPocket[] = [
  { x: -12, z: 2, radiusX: 13, radiusZ: 12, baseY: 0.02, height: 0.9, density: 0.46 },
  { x: 6, z: -4, radiusX: 9, radiusZ: 8, baseY: 0.02, height: 0.8, density: 0.4 },
  { x: 0, z: -16, radiusX: 8, radiusZ: 5, baseY: 0.02, height: 0.7, density: 0.36 },
  { x: -24, z: -24, radiusX: 9, radiusZ: 14, baseY: 0.02, height: 1, density: 0.42 },
  { x: 18, z: -24, radiusX: 9, radiusZ: 14, baseY: 0.02, height: 1, density: 0.42 },
  { x: 80, z: 0, radiusX: 11, radiusZ: 16, baseY: 0.02, height: 0.9, density: 0.35 },
];

const VAULT_PLANTS: PlantRules = {
  rootOf: namedRoot(/^(tree|palm|banana|bamboo|banyan)_\d+(\.\d+)?$/),
  loose: looseMotion,
};

/**
 * Scene 3 · The Scripture House. Across the bridge the pagoda's old library stands on its
 * laterite plinth: the reading hall, the mirror hall where three bronze mirrors carry the
 * moonlight to the family cabinet, and the archive behind it (indoors). Outside lies the
 * old cremation ground: rows of ash stupas, the brick cremation tower, the funeral sala and
 * Chea's own stupa where the dawn offering is made (outdoors). The family record opens on
 * Chea's memory, a forest clearing in 1910.
 */
export class ScriptureHouse {
  area!: Area;
  lights!: PagodaLights;
  equipment!: LanternEquipment;
  readonly story: Ep2Story;
  readonly sounds: PagodaSoundscape;
  readonly cinematics: PagodaCinematics;
  readonly cheaHands: CheaHands;
  private sight!: NightVision;
  private culling!: VaultCulling;
  private readonly beams: Mesh[] = [];
  private running = false;

  constructor(private readonly game: Game) {
    this.story = new Ep2Story(game, "vault");
    this.sounds = new PagodaSoundscape(game, VAULT_NIGHT);
    this.cinematics = new PagodaCinematics(game, this.sounds);
    this.cheaHands = new CheaHands(game);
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

  async load(): Promise<void> {
    const g = this.game;
    this.area = await loadArea(g.scene, "ep2", "ep2_area_vault", {
      cellSize: 16,
      keep: [/^mirror_disc_/, /^interact_/, "vault_family_cabinet_doors"],
      beforeBatch: (container) => {
        bakePlantHeights(container, VAULT_PLANTS);
        applyEp2SurfacePass(g.scene, container);
        // Companions round each fern and aroid, so the floor grows in clumps (forestUndergrowth.ts).
        thickenUndergrowth(g.scene, container, VAULT_FLOOR);
      },
      coarse: { pattern: /leaf|leaves|fern|bark|bamboo|flora/, cellSize: 24 },
      group: vaultGroup,
    });
    this.culling = new VaultCulling(
      g.scene,
      this.area.container.meshes,
      g.preset.name,
      g.device.formFactor,
    );
    g.camera.maxZ = 120;
    addVaultBrandedProps(g.scene);
    this.lights = new PagodaLights(g, this.area, MIST);
    this.spawn();
    this.equipment = new LanternEquipment(g, this.lights);
    this.story.equipment = this.equipment;
    await this.equipment.load();
    await Promise.all([this.cinematics.load(), this.cheaHands.load()]);
    this.cinematics.keepOnlyEastOf(MEMORY_EAST);
    for (const light of [this.lights.sky, this.lights.moon, ...this.lights.flames])
      light.excludedMeshes.push(...this.equipment.held.meshes, ...g.hands.meshes);
    for (const m of this.area.level.interactables) g.interaction.add(m.name, m.node);
    g.interaction.allow = (id) => this.allowed(id);
    g.bus.on("interact:use", ({ id }) => {
      if (this.story.busy || g.cutscene || !this.allowed(id)) return;
      void this.use(id).catch((error) => {
        console.error("[Episode 2 · vault]", error);
        void g.subtitles.say("Sora", "The page is still here. Try the interaction again.", 4);
      });
    });
    g.bus.on("interact:focus", ({ id }) =>
      g.hints.show(
        id.includes("mirror")
          ? "ep2.hint.mirror"
          : id.includes("stupa")
            ? "ep2.hint.stupa"
            : "hint.use",
        4,
      ),
    );
    this.makeBeams();
    this.sync();
  }

  private node(name: string): TransformNode | null {
    return this.game.scene.getTransformNodeByName(name) ?? this.game.scene.getMeshByName(name);
  }

  private spawn(): void {
    const stage = this.progress.stage;
    const at = stage === "memory" ? MEMORY : stage === "library" ? VAULT.spawn : DAWN;
    this.game.spawnPlayer(new Vector3(at.x, at.y, at.z), at.yaw);
    this.game.fallGuard.bounds =
      stage === "memory" ? { minX: 69, maxX: 91, minZ: -16, maxZ: 16 } : VAULT.bounds;
  }

  async warmup(): Promise<void> {
    const g = this.game;
    await warmSceneViews(g.scene, g.camera, [
      { eye: new Vector3(0, 3, -23), target: new Vector3(0, 2.2, -33) },
      { eye: new Vector3(0, 1.7, -14), target: new Vector3(-12, 1.2, 6) },
      { eye: new Vector3(DAWN.x, 1.66, DAWN.z), target: new Vector3(-12, 1, 6) },
      { eye: new Vector3(MEMORY.x, 1.66, MEMORY.z), target: new Vector3(80, 1, -7) },
    ]);
  }

  async begin(): Promise<void> {
    const g = this.game,
      p = this.progress;
    this.lights.begin();
    this.cinematics.begin();
    this.sight = new NightVision(() => g.atmosphere, EP2_SIGHT, SIGHT_ZONES, "canopy");
    const feet = g.player.feet;
    this.sight.reset(feet.x, feet.y, feet.z);
    g.atmosphere.nightSight.excludedMeshes.push(...this.equipment.held.meshes, ...g.hands.meshes);
    g.cutscene = true;
    g.scene.onBeforeRenderObservable.add(() => this.update(g.deltaSeconds));
    this.culling.start();
    if (import.meta.env.DEV) (window as unknown as { vault: ScriptureHouse }).vault = this;
    await g.fade.to(1, 0);
    await g.fade.waitForEnter(
      () => {
        void g.input.lockPointer();
        void g.audio?.unlock();
      },
      { scene: "pagoda" },
    );
    await this.sounds.load();
    if (!g.flags.get("ep2.scene.vault", false)) {
      g.flags.set("ep2.scene.vault", true);
      document.exitPointerLock();
      await g.fade.show({
        title: "Scene III · The Scripture House",
        body: "Across the pond · 2:15 AM",
        button: "Go in",
      });
      g.fade.hideCard();
      await this.story.persist("Scripture house · Reading hall");
    }
    this.running = true;
    g.cutscene = false;
    await g.fade.to(0, 2);
    if (p.stage === "complete") {
      await this.story.persist();
      void this.ending();
      return;
    }
    if (p.stage === "memory") {
      this.memoryLook();
      if (!g.flags.get("ep2.cinematic.harvest", false)) await this.playHarvest();
      else this.cinematics.setMemory("famine");
      this.story.message("Chea", "No grain left. No medicine. The shrine is ahead.");
    } else if (p.stage === "escape") {
      // The library chase is retired: an old save mid-escape wakes at the cremation ground.
      p.escape();
      this.sync();
    } else if (p.stage === "dawn")
      this.story.message("Sora", "The bell. Four o’clock. Chea’s stupa, among the ash stupas.");
    else
      this.story.message(
        "Sora",
        "The scripture house. Moonlight through the broken roof, and three bronze mirrors.",
      );
    this.equipment.introduce("ep2.hint.controls");
  }

  private allowed(id: string): boolean {
    const s = this.progress.stage;
    if (id.startsWith("interact_lore_library")) return s === "library";
    if (id.startsWith("interact_mirror_") || id === "interact_archive") return s === "library";
    if (id === "interact_memory_shrine") return s === "memory";
    if (id === "interact_stupa_chea") return s === "dawn";
    return s !== "memory" && id.replace("interact_", "") in VAULT_NOTES;
  }

  private async use(id: string): Promise<void> {
    const g = this.game,
      p = this.progress,
      story = this.story;
    if (id.startsWith("interact_lore_library")) {
      const note = id.replace("interact_lore_", "") as NoteId;
      await story.dialog(async () => {
        if (!p.read(note)) return;
        await this.view.show(NOTES[note].title, [NOTES[note].text], ["Copy into the sketchbook"]);
        await story.persist();
      });
      return;
    }
    if (id.startsWith("interact_mirror_")) {
      const index = Number(id.at(-1));
      const turn = p.rotateMirror(index);
      if (turn < 0) return;
      story.message(
        "Sora",
        `Mirror ${index + 1}: ${turn} quarter turns. ${p.mirrorsAligned ? "The moonlight reaches the silver lock." : "The silver line catches the moonlight."}`,
      );
      await story.saveProgress();
      this.sync();
      return;
    }
    if (id === "interact_archive") {
      if (!p.mirrorsAligned) {
        story.message(
          "Sora",
          "The cabinet stays locked. Three mirrors must carry the moonlight here.",
        );
        return;
      }
      await story.dialog(async () => {
        p.openArchive();
        g.flags.set("ep2.checkpoint", "CP3");
        await story.persist("Memory · The forest shrine");
        await this.view.show(
          "The family record",
          [
            "The silver lock lifts. Inside lie Chea’s record and his betel box, still heavy with earth.",
            "“A harvest. Laughter beside the fire. My children dancing. And then…”",
            "The page smells of smoke. The room is gone.",
          ],
          ["Enter Chea’s memory"],
        );
        await g.fade.to(1, 1);
        g.player.teleport(new Vector3(MEMORY.x, MEMORY.y, MEMORY.z), MEMORY.yaw);
        g.fallGuard.bounds = { minX: 69, maxX: 91, minZ: -16, maxZ: 16 };
        g.fallGuard.reset(g.player.feet);
        this.memoryLook();
        this.sync();
        this.view.hide();
        await this.cinematics.harvest();
        g.flags.set("ep2.cinematic.harvest", true);
        await story.persist("Memory · The forest shrine");
      });
      story.message("Chea", "No grain left. No medicine. The shrine is ahead.");
      return;
    }
    if (id === "interact_memory_shrine") {
      await story.dialog(async () => {
        this.view.hide();
        await this.cinematics.bargain();
        const choice = await this.view.show(
          "What did you ask for?",
          [
            "The box weighs almost nothing in my hands. Behind me, the village is hungry.",
            "A voice like grinding stone: “What do you want, Chea?”",
          ],
          [
            "Take what you will. Only save my children.",
            "Give us land and riches, and our line is yours.",
            "Save my children… and let us never be poor again.",
          ],
        );
        p.remember(choice);
        p.escape();
        g.flags.set("ep2.checkpoint", "CP4");
        await story.persist("Cremation ground · Chea’s stupa");
        await this.view.show(
          "Chea · 1910",
          [
            choice === 2
              ? "The memory holds steady. Both wishes. Both spoken beneath the tree."
              : "The memory flickers. Somewhere between the family’s story and the village’s story, another wish went unspoken.",
            "The silver box grows heavy. When I lift its lid, it is filled with earth.",
          ],
          ["Return to the night"],
        );
        await g.fade.to(1, 1);
        this.presentLook();
        g.player.teleport(new Vector3(DAWN.x, DAWN.y, DAWN.z), DAWN.yaw);
        g.fallGuard.reset(g.player.feet);
        this.view.hide();
        this.sync();
        await g.fade.to(0, 1.5);
        this.sounds.dawnBell();
      });
      story.message("Sora", "The bell. Four o’clock. I must return the earth to Chea’s stupa.");
      return;
    }
    if (id === "interact_stupa_chea") {
      await this.dawnOffering();
      return;
    }
    const note = id.replace("interact_", "") as VaultNoteId;
    if (!(note in VAULT_NOTES)) return;
    const entry: { title: string; text: readonly string[] } = VAULT_NOTES[note];
    await story.dialog(async () => {
      g.flags.set("lore.ep2.vault." + note, true);
      await this.view.show(entry.title, [...entry.text], ["Copy into the sketchbook"]);
      await story.persist();
    });
  }

  private memoryLook(): void {
    const g = this.game;
    g.atmosphere.mood.memory = true;
    g.player.config.walkSpeed = 0.85;
    g.player.config.hurrySpeed = 0.85;
    g.player.config.crouchSpeed = 0.65;
    this.sight.enabled = false;
    g.atmosphere.setGrade({
      ...PAGODA_GRADE,
      saturation: -0.45,
      midtones: { tint: [1, 0.72, 0.43], strength: 0.4 },
    });
    g.handsHidden = true;
    this.cheaHands.active = true;
    this.equipment.memory = true;
  }

  private presentLook(): void {
    const g = this.game;
    g.atmosphere.setGrade(PAGODA_GRADE);
    g.atmosphere.mood.memory = false;
    g.player.config.walkSpeed = 1.6;
    g.player.config.hurrySpeed = 3.4;
    g.player.config.crouchSpeed = 0.9;
    g.handsHidden = false;
    this.cheaHands.active = false;
    this.equipment.memory = false;
    this.cinematics.setMemory("hidden");
    g.fallGuard.bounds = VAULT.bounds;
    this.sight.enabled = true;
    const feet = g.player.feet;
    this.sight.reset(feet.x, feet.y, feet.z);
  }

  private async playHarvest(): Promise<void> {
    await this.story.dialog(async () => {
      await this.cinematics.harvest();
      this.game.flags.set("ep2.cinematic.harvest", true);
      await this.story.persist("Memory · The forest shrine");
    });
  }

  private async dawnOffering(): Promise<void> {
    const g = this.game,
      p = this.progress,
      story = this.story;
    await story.dialog(async () => {
      if (!g.inventory.has("silver_betel_box")) return;
      if (!g.flags.get("ep2.cinematic.dawn", false)) {
        this.view.hide();
        await this.cinematics.dawn();
        g.flags.set("ep2.cinematic.dawn", true);
        await story.persist("Cremation ground · Chea’s stupa");
      }
      await this.view.show(
        "4:00 AM · Chea’s stupa",
        [
          "The bell travels through the mist over the ash stupas. I pour the old earth at the foot of Chea’s stupa. Sophal’s incense catches.",
          "Four ancestors. The order is written in the sketchbook: Chea, his wife, Chhun, Kanha.",
        ],
        ["Speak their names"],
      );
      const names: string[] = [];
      for (let i = 0; i < 4; i++) {
        const choices = ANCESTORS.filter((a) => !names.includes(a.id));
        const answer = await this.view.show(
          "The dawn offering",
          [
            `Name ${i + 1} of four. ${names.length ? "Remembered: " + names.map((id) => ANCESTORS.find((a) => a.id === id)!.name).join(", ") : "Begin with the one who made the bargain."}`,
          ],
          choices.map((a) => a.name),
        );
        names.push(choices[answer].id);
      }
      if (!p.finish(names)) {
        await this.view.show(
          "The silver holds",
          [
            "The names have fallen out of order. The inscription and the sketchbook remember them. The earth is still here; I can begin again.",
          ],
          ["Return to the stupa"],
        );
        return;
      }
      g.flags.set("ep2.checkpoint", "CP5");
      await story.persist("Cremation ground · Second seal broken");
      this.sync();
    });
    if (p.stage === "complete") void this.ending();
  }

  private async ending(): Promise<void> {
    const g = this.game,
      p = this.progress,
      story = this.story;
    await story.dialog(async () => {
      this.lights.dawn();
      this.sight.enabled = false;
      this.sounds.dawn();
      if (!g.flags.get("ep2.cinematic.photograph", false)) {
        this.view.hide();
        await this.cinematics.photograph();
        g.flags.set("ep2.cinematic.photograph", true);
        await story.persist();
      }
      await this.view.show(
        "The second seal",
        [
          "The silver inlay comes loose in my hand. The mist draws back between the ash stupas.",
          "A photograph slips from the box’s lining. Tonle Sap clinic, 1920. Uncle Sok stands in a physician’s white coat. Beside him is my mother. She is pregnant.",
          "Blood seeps from the photograph onto the map. The second mark darkens. I fill the fourth circle.",
        ],
        ["Three nights remain"],
      );
      while (true) {
        const action = await this.view.show(
          "The Ghost Debt",
          [
            "Episode 2 · The Whispering Pagoda",
            "Second seal broken · Night 4 of 7",
            `Lore found: ${p.lore.length} / 5 · Respect carried forward: ${g.flags.get("series.respect", 0)}`,
            "The silver inlay and Sophal’s white thread are saved for the last night.",
            "Next: Episode 3 · The Drowned Village",
            "Created by Rithy Bondeth. Babylon.js · Havok. Full third-party credits are on the title screen.",
          ],
          ["Continue to Episode 3", "Return to title", "Export completion save"],
        );
        if (action === 0) {
          await g.saves.save("episode2", story.capture());
          location.assign(`${import.meta.env.BASE_URL}?episode=3`);
          return;
        }
        if (action === 1) {
          location.assign(import.meta.env.BASE_URL);
          return;
        }
        const code = await encodeSaveCode(story.capture());
        const url = URL.createObjectURL(new Blob([code], { type: "text/plain" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = "the-ghost-debt-episode-2.save.txt";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    });
  }

  private sync(): void {
    const p = this.progress;
    p.mirrors.forEach((turn, i) => {
      const node = this.node("interact_mirror_" + i);
      if (!node) return;
      // Only the disc turns, so the bronze stand stays planted.
      const disc = node.getChildMeshes().find((m) => m.name.startsWith("mirror_disc_"));
      if (disc) {
        disc.rotationQuaternion = null;
        disc.rotation.y = (turn * Math.PI) / 2;
      }
    });
    this.beams.forEach((beam, i) =>
      beam.setEnabled(
        p.stage === "library" &&
          (i === 0 || p.mirrors.slice(0, i).every((v, k) => v === MIRROR_TARGETS[k])),
      ),
    );
    this.node("vault_family_cabinet_doors")?.setEnabled(p.stage === "library");
  }

  /** The moonbeam from the roof's broken tiles, mirror to mirror to the family cabinet. */
  private makeBeams(): void {
    const g = this.game;
    const material = new StandardMaterial("vault_moonbeam", g.scene);
    material.disableLighting = true;
    material.emissiveColor = new Color3(0.4, 0.5, 0.65);
    material.alpha = 0.2;
    const points = [
      new Vector3(-2, 5.6, -29.8),
      new Vector3(-2, 2.45, -29.8),
      new Vector3(1.6, 2.45, -31),
      new Vector3(-1, 2.45, -33),
      new Vector3(0, 2.1, -35),
    ];
    for (let i = 0; i < points.length - 1; i++) {
      const mesh = CreateTube(
        "vault_moonlight_" + i,
        { path: [points[i], points[i + 1]], radius: 0.025, tessellation: 8 },
        g.scene,
      );
      mesh.material = material;
      mesh.isPickable = false;
      this.beams.push(mesh);
    }
  }

  private update(dt: number): void {
    if (!this.running) return;
    const g = this.game,
      p = this.progress,
      feet = g.player.feet;
    const simDt = simulationStep(dt);
    this.sight.update(dt, feet.x, feet.y, feet.z, this.equipment.visibleFlame);
    this.culling.update(feet.x);
    this.equipment.update(simDt);
    this.cheaHands.update(dt, this.equipment);
    this.cinematics.update(document.hidden || this.cinematics.director.isPaused ? 0 : dt);
    this.sounds.update(dt, [], false, false);
    const inside = feet.x > -6.5 && feet.x < 6.5 && feet.z > -39 && feet.z < -20.5;
    this.sounds.haunt(
      dt,
      {
        x: feet.x,
        z: feet.z,
        yaw: g.player.yaw,
        stage: p.stage,
        safe: inside,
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
