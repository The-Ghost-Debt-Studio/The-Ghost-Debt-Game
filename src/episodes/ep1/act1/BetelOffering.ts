import { showKanhaDrawing } from "../village/VillageRealisticUpgrades";
import { ALTAR_GLOW } from "../village/HallAltar";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Game } from "@/core/Game";
import type { Area } from "@/core/areaLoader";
import type { LevelMarker } from "@/core/levelBuilder";
import { seededRandom } from "@/audio/synth";
import type { StringKey } from "@/ui/html/StoryUi";
import { clockStop, pickUp } from "../audio/prologueSounds";
import { language, t } from "@/data/strings";
import {
  BETEL_ENTRIES,
  BETEL_LINES,
  checkTray,
  JUDGE_DELAY,
  KANHA_LAYOUT,
  OFFERINGS,
  SLOT_OFFSETS,
  SLOTS,
  type Offering,
  type Slot,
  type Tray,
} from "../data/betel";
import { villageSpeakerName, type VillageLine, type VillageLineId } from "../data/villageDialogue";
import type { VillageVoice } from "../audio/VillageVoice";
import { BetelTrayScreen } from "./BetelTrayScreen";
import type { OfferingModels } from "./OfferingModels";

/** Placed offering visual scale on the lacquer tray so every piece reads crisply without crowding. */
const TRAY_ITEM_SCALE: Record<Offering, number> = {
  betel: 1.15,
  areca: 1.32,
  lime: 1.32,
  candle: 1.28,
  incense: 1.12,
};

/** Surface of the turned lacquer tray, from OfferingModels.tray. */
const trayTop = (r: number) => 0.018 + 0.014 * Math.min(1, r / 0.2) ** 5 + 0.001;
/** The leaves turn black once the tray has been left unwatched this long after completion (s). */
const BLACKEN_AFTER = 90;
const BLACKEN_UNSEEN = 20;

/** Sora follows Kanha’s drawing after Mak Yey’s phone instructions.
 * The prepared blessed matches are a separate, persistent pickup at the altar.
 */
export class BetelOffering {
  private readonly tray: Tray = {};
  private trayScreen: BetelTrayScreen | null = null;
  /** The pickup each offering is copied from to sit on the tray. */
  private readonly sources = new Map<Offering | "betel_tray", TransformNode>();
  private readonly slotDiscs = new Map<Slot, Mesh>();
  private readonly shown = new Map<Slot, TransformNode>();
  private readonly toWrite: string[] = [];
  private readonly sfx = new Map<string, StaticSound>();
  private readonly ring: DynamicTexture;
  private readonly trayAt: Vector3 | null;
  private trayOriginPos: Vector3 | null = null;
  private trayOriginScale: Vector3 | null = null;
  private asked = false;
  private placed = false;
  /** The tray matches Kanha’s drawing: nothing is left to arrange. */
  done = false;
  private mistakes = 0;
  private judgeAt = -1;
  private completedAt = -1;
  private unseen = 0;
  private leavesBlack = false;
  private leavesNoticed = false;
  private time = 0;
  private readonly reducedMotion =
    typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(
    private readonly game: Game,
    private readonly area: Area,
    private readonly models: OfferingModels,
    private readonly voice: VillageVoice | null = null,
  ) {
    const level = area.level;
    showKanhaDrawing(game.scene, game.flags.get("ep1.betel.drawingJoined", false));
    this.ring = new DynamicTexture("T_offering_focus_ring", 128, game.scene, true);
    const ctx = this.ring.getContext();
    ctx.clearRect(0, 0, 128, 128);
    ctx.strokeStyle = "#e0cfa9";
    ctx.shadowColor = "rgba(224, 207, 169, 0.6)";
    ctx.shadowBlur = 6;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(64, 64, 59, 0, Math.PI * 2);
    ctx.stroke();
    this.ring.hasAlpha = true;
    this.ring.update();
    const markerPos = level.markers.get("betel_tray")?.position.clone() ?? null;
    if (markerPos) {
      // Seat the lacquer tray cleanly on the front open surface of `offering_stand` so it
      // and all 5 offerings clear the ancestral altar cabinet and key recess behind it.
      const standMeshes = area.container.meshes.filter((m) =>
        /^offering_stand(_primitive\d+)?$/.test(m.name),
      );
      const cabinetMeshes = area.container.meshes.filter((m) =>
        /^(hall_altar_cabinet|altar_key_recess)(_primitive\d+)?$/.test(m.name),
      );
      if (standMeshes.length > 0) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        let maxY = -Infinity;
        for (const m of standMeshes) {
          m.computeWorldMatrix(true);
          const b = m.getBoundingInfo().boundingBox;
          minX = Math.min(minX, b.minimumWorld.x);
          maxX = Math.max(maxX, b.maximumWorld.x);
          minZ = Math.min(minZ, b.minimumWorld.z);
          maxZ = Math.max(maxZ, b.maximumWorld.z);
          maxY = Math.max(maxY, b.maximumWorld.y);
        }
        let cabinetFrontZ = -Infinity;
        for (const m of cabinetMeshes) {
          m.computeWorldMatrix(true);
          cabinetFrontZ = Math.max(cabinetFrontZ, m.getBoundingInfo().boundingBox.maximumWorld.z);
        }
        markerPos.x = (minX + maxX) * 0.5;
        markerPos.y = maxY + 0.002;
        const standFrontSeatZ = maxZ - 0.2;
        markerPos.z = Math.max((minZ + maxZ) * 0.5 + 0.04, standFrontSeatZ, cabinetFrontZ + 0.215);
      }
    }
    this.trayAt = markerPos;
    for (const m of level.interactables) {
      const item = m.extras.item as Offering | "betel_tray" | undefined;
      if (
        m.extras.action === "pickup" &&
        item &&
        (item === "betel_tray" || OFFERINGS.includes(item))
      )
        if (!this.sources.has(item)) this.sources.set(item, m.node);
    }
    const traySrc = this.sources.get("betel_tray");
    if (traySrc) {
      this.trayOriginPos = traySrc.getAbsolutePosition().clone();
      this.trayOriginScale = traySrc.scaling.clone();
    }
    game.bus.on("interact:use", ({ id }) => this.use(id));
    this.asked = game.flags.get("ep1.betel.asked", false);
    this.mistakes = game.flags.get("ep1.betel.mistakes", 0);
    // Restore consumed offerings as well as the empty stand after any Act I autosave.
    if (game.flags.get("ep1.betel.trayPlaced", false) && !game.flags.get("ep1.betel.done", false)) {
      this.placeTray(true);
      for (const slot of SLOTS) {
        const offering = game.flags.get(`ep1.betel.slot.${slot}`, "");
        if (OFFERINGS.includes(offering as Offering)) {
          this.tray[slot] = offering as Offering;
          this.show(slot, offering as Offering);
        }
      }
      if (checkTray(this.tray).complete) this.judgeAt = JUDGE_DELAY;
    }
    // CP2 resumes with a completed offering.
    if (game.flags.get("ep1.betel.done", false)) {
      this.placeTray(true);
      for (const slot of SLOTS) {
        this.tray[slot] = KANHA_LAYOUT[slot];
        this.show(slot, KANHA_LAYOUT[slot]);
      }
      this.done = true;
      this.finishTray();
      this.completedAt = 0;
      if (game.flags.get("ep1.betel.blackened", false)) this.blackenLeaves();
      this.leavesNoticed = game.flags.get("ep1.betel.blackSeen", false);
    }
  }

  get pendingEntries(): readonly string[] {
    return this.toWrite;
  }

  get uiOpen(): boolean {
    return this.trayScreen !== null;
  }

  saveState(): void {
    for (const slot of SLOTS) this.game.flags.set(`ep1.betel.slot.${slot}`, this.tray[slot] ?? "");
  }

  async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const make = async (name: string, samples: Float32Array) =>
      this.sfx.set(
        name,
        await audio.spatialSound(name, audio.buffer(samples, rate), "sfx", Vector3.Zero(), {
          minDistance: 2,
        }),
      );
    await make("pickup", pickUp(rate, seededRandom(81)));
    await make("knock", clockStop(rate, seededRandom(82)));
  }

  update(dt: number): void {
    this.time += dt;
    const game = this.game;
    const eye = game.camera.globalPosition;
    for (const [slot, disc] of this.slotDiscs) {
      if (!disc.material) continue;
      const target = game.interaction.focus === slotId(slot) ? 0.85 : 0;
      const next =
        disc.material.alpha +
        (target - disc.material.alpha) * (this.reducedMotion ? 1 : 1 - Math.exp(-dt / 0.06));
      if (Math.abs(next - disc.material.alpha) > 1e-4) disc.material.alpha = next;
    }
    // Record quietly in the notebook without interrupting gameplay by popping the book open.
    const book = game.sketchbook;
    if (this.toWrite.length && book && !book.isBusy && !game.cutscene) {
      const id = this.toWrite.shift() as string;
      if (!book.written.has(id)) book.record(id);
    }
    if (this.judgeAt >= 0 && this.time >= this.judgeAt) {
      this.judgeAt = -1;
      this.judge();
    }
    if (this.done) this.watchLeaves(dt, eye);
  }

  // ------------------------------------------------------------ the beats

  /** A1-05 and A1-06: the duties and the offering, as Vuthy relays them from Grandma. */
  async ask(repeat = false, tight = false): Promise<void> {
    if (this.asked && !repeat) return;
    this.asked = true;
    this.game.flags.set("ep1.betel.asked", true);
    this.toWrite.push(BETEL_ENTRIES.duties, BETEL_ENTRIES.request);
    await this.say(BETEL_LINES.request, tight);
  }

  private get handsFree(): boolean {
    const g = this.game;
    return (
      !g.cutscene &&
      !g.threatActive &&
      !g.hiding &&
      !g.satchel.isOpen &&
      !g.sketchbook?.isOpen &&
      !g.sketchbook?.isBusy
    );
  }

  private use(id: string): void {
    if (!this.handsFree) return;
    const game = this.game;
    const slot = SLOTS.find((s) => id === slotId(s));
    if (slot) {
      if (this.placed && !this.done) this.openArrangeUi();
      return;
    }
    const marker = this.marker(id);
    if (!marker) return;
    const action = marker.extras.action;
    const item = typeof marker.extras.item === "string" ? marker.extras.item : "";
    if (
      action === "pickup" &&
      (item === "betel_tray" || (item !== "incense" && OFFERINGS.includes(item as Offering)))
    ) {
      // The altar's incense is the vigil's (it can be taken again); everything else is taken once.
      game.inventory.add(item);
      game.flags.set(`ep1.pickup.${id}`, true);
      game.interaction.remove(marker.name);
      marker.node.setEnabled(false);
      this.play("pickup");
      game.hints.show(`note.${item === "betel_tray" ? "tray" : item}` as StringKey, 3);
    } else if (action === "examine" && id === "interact_kanha_drawing") {
      const hasHalf = game.flags.get("ep1.betel.tornHalfFound", false);
      if (hasHalf && !game.flags.get("ep1.betel.drawingJoined", false)) {
        // Edge to edge: the half from the servants' hut goes back where it was torn from.
        game.flags.set("ep1.betel.drawingJoined", true);
        game.inventory.remove("torn_drawing_half");
        showKanhaDrawing(game.scene, true);
        this.play("pickup");
        game.hints.show("puzzle.betel.tornRestored", 6);
      } else game.hints.show(hasHalf ? "note.drawing" : "note.drawingTorn", 4.5);
      game.flags.set("ep1.betel.drawingSeen", true);
      this.toWrite.push(BETEL_ENTRIES.drawing);
    } else if (action === "place" && id === "interact_altar") {
      if (this.done) return this.inspectTray();
      if (this.placed) return this.openArrangeUi();
      if (!this.asked) return game.hints.show("note.yayWaiting", 4);
      if (game.inventory.has("betel_tray")) this.placeTray();
      else if (this.asked && !this.done) game.hints.show("note.needTray", 3);
    } else if (action === "knock" && id === "interact_door_yaymey") {
      this.play("knock", marker.position);
      setTimeout(() => this.play("knock", marker.position), 260);
      game.hints.show(this.done ? "note.letHerRest" : "note.yayResting", 3);
    }
  }

  /** The empty tray goes on the stand before the altar; its five places become usable. */
  private placeTray(restoring = false): void {
    const game = this.game;
    const node = this.sources.get("betel_tray");
    if (!node || !this.trayAt) return;
    if (!restoring) game.inventory.remove("betel_tray");
    node.setEnabled(true);
    // Disable pickup-only hitbox and locator halo before seating the tray on the stand so they
    // never inflate bounds or show as floating pickup rings on the altar.
    for (const m of node.getChildMeshes(false)) {
      if (m.name.endsWith("_pickup_hit") || m.name.endsWith("_pickup_halo")) {
        m.isPickable = false;
        m.setEnabled(false);
      }
    }
    sitOn(node, this.trayAt);
    this.placed = true;
    game.flags.set("ep1.betel.trayPlaced", true);
    if (!restoring) this.play("pickup", this.trayAt);
    for (const slot of SLOTS) {
      const disc = CreateDisc(slotId(slot), { radius: 0.04, tessellation: 20 }, game.scene);
      disc.rotation.x = Math.PI / 2;
      disc.position.copyFrom(this.slotPosition(slot, 0.002));
      const mat = new StandardMaterial(`M_${slotId(slot)}`, game.scene);
      // Invisible interaction patches: the lacquer stays a real, unmarked object.
      mat.disableLighting = true;
      mat.diffuseTexture = this.ring;
      mat.useAlphaFromDiffuseTexture = true;
      mat.diffuseColor = Color3.Black();
      mat.emissiveTexture = this.ring;
      mat.emissiveColor = new Color3(0.82, 0.74, 0.57);
      mat.alpha = 0;
      disc.material = mat;
      this.slotDiscs.set(slot, disc);
      game.interaction.add(slotId(slot), [disc]);
    }
    if (!restoring) this.openArrangeUi();
  }

  private openArrangeUi(): void {
    const game = this.game;
    if (this.done || this.trayScreen !== null) return;
    this.judgeAt = -1;
    game.stopInspecting();
    game.satchel.close();
    game.sketchbook?.close();
    game.cutscene = true;
    game.gated.holdStill = true;
    game.gated.holdLook = true;
    document.exitPointerLock();

    this.trayScreen = new BetelTrayScreen(game.scene.getEngine(), {
      getTray: () => this.tray,
      hasInSatchel: (offering) => game.inventory.has(offering),
      drawingSeen: game.flags.get("ep1.betel.drawingSeen", false),
      tornHalfFound: game.flags.get("ep1.betel.tornHalfFound", false),
      show: (scene) => game.showCloseUp(scene),
      onPlace: (slot, offering) => this.placeOfferingInSlot(slot, offering),
      onRemove: (slot) => this.removeOfferingFromSlot(slot),
      onClearAll: () => this.clearAllSlots(),
      onCheck: () => this.checkAndCommitFromUi(),
      onClose: () => {
        this.trayScreen = null;
        game.cutscene = false;
        game.gated.holdStill = false;
        game.gated.holdLook = false;
      },
    });
  }

  /** Moves or places an offering cleanly into `slot`, syncing satchel, 3D plate, and flags. */
  private placeOfferingInSlot(slot: Slot, offering: Offering): void {
    const game = this.game;
    if (this.done) return;
    const prevSlot = SLOTS.find((s) => this.tray[s] === offering);
    if (prevSlot === slot) return;
    const displaced = this.tray[slot];

    if (prevSlot) {
      if (displaced) {
        this.tray[prevSlot] = displaced;
        this.show(prevSlot, displaced);
      } else {
        delete this.tray[prevSlot];
        this.show(prevSlot, null);
      }
    } else {
      if (!game.inventory.has(offering)) return;
      game.inventory.remove(offering);
      if (displaced) game.inventory.add(displaced);
    }
    this.tray[slot] = offering;
    this.show(slot, offering);
    this.saveState();
    this.play("pickup", this.slotPosition(slot));
  }

  private removeOfferingFromSlot(slot: Slot): void {
    const game = this.game;
    if (this.done) return;
    const current = this.tray[slot];
    if (!current) return;
    delete this.tray[slot];
    game.inventory.add(current);
    this.show(slot, null);
    this.saveState();
    this.play("pickup", this.slotPosition(slot));
  }

  private clearAllSlots(): void {
    const game = this.game;
    if (this.done) return;
    let cleared = false;
    for (const slot of SLOTS) {
      const current = this.tray[slot];
      if (!current) continue;
      delete this.tray[slot];
      game.inventory.add(current);
      this.show(slot, null);
      cleared = true;
    }
    if (cleared) {
      this.saveState();
      this.play("pickup", this.trayAt ?? game.camera.globalPosition);
    }
  }

  private checkAndCommitFromUi(): { ok: boolean; wrong: Slot[]; message: string } {
    const { complete, wrong } = checkTray(this.tray);
    if (!complete) {
      return { ok: false, wrong: [], message: t("puzzle.betel.incomplete") };
    }
    if (wrong.length > 0) {
      this.mistakes += wrong.length;
      this.game.flags.set("ep1.betel.mistakes", this.mistakes);
      void this.say(BETEL_LINES.wrong);
      return {
        ok: false,
        wrong,
        message: t("puzzle.betel.wrongCount", { n: wrong.length }),
      };
    }
    this.completeOffering();
    return { ok: true, wrong: [], message: "" };
  }

  private inspectTray(): void {
    if (this.trayAt) this.game.inspectObject(this.trayAt.add(new Vector3(0, 0.035, 0)));
  }

  /** Puts a copy of the offering on its place on the tray (or clears it). */
  private show(slot: Slot, offering: Offering | null): void {
    const game = this.game;
    this.shown.get(slot)?.dispose();
    this.shown.delete(slot);
    const disc = this.slotDiscs.get(slot);
    const meshes: Mesh[] = disc ? [disc] : [];
    if (offering) {
      const model = this.models.make(offering);
      model.scaling.setAll(TRAY_ITEM_SCALE[offering]);
      model.position.copyFrom(this.slotPosition(slot));
      this.shown.set(slot, model);
      meshes.push(...model.getChildMeshes<Mesh>(false));
      // Fixed flame lights have mesh whitelists built when the area loads.
      // New tray contents need to join the nearby lights, too.
      for (const id of this.area.level.flames.keys()) {
        const light = game.scene.getLightByName(id);
        if (!(light instanceof PointLight) || !light.includedOnlyMeshes.length) continue;
        const list = light.includedOnlyMeshes.filter((m) => !m.isDisposed());
        if (Vector3.Distance(light.getAbsolutePosition(), model.position) < light.range + 0.1)
          list.push(...model.getChildMeshes<Mesh>(false));
        light.includedOnlyMeshes = list;
      }
    }
    // The offering is part of its place, so looking at it still focuses the place.
    game.interaction.add(slotId(slot), meshes);
  }

  /** Sora checks a full tray against Kanha’s drawing. */
  private judge(): void {
    const game = this.game;
    const { complete, wrong } = checkTray(this.tray);
    if (!complete) return;
    if (wrong.length) {
      // Each offering out of place is a small mark against respect (section 6.1).
      this.mistakes += wrong.length;
      game.flags.set("ep1.betel.mistakes", this.mistakes);
      void this.say(BETEL_LINES.wrong);
      return;
    }
    this.completeOffering();
  }

  /** A1-09: offering completed. Flags ep1.betel.done and ep1.betel.firstTry (respect +1). */
  private completeOffering(): void {
    const game = this.game;
    this.done = true;
    this.finishTray();
    game.flags.set("ep1.betel.firstTry", this.mistakes === 0);
    game.flags.set("ep1.betel.done", true);
    void this.say(BETEL_LINES.right);
    game.stopInspecting();

    this.completedAt = this.time;
  }

  /**
   * After completion, once the tray has gone unwatched a while, the betel leaves
   * on it are black: the debt does not accept the offering. Sora notices the next
   * time she is close.
   */
  private watchLeaves(dt: number, eye: Vector3): void {
    if (this.completedAt < 0) return;
    const leaves = this.shown.get("left");
    if (!leaves || !this.trayAt) return;
    const inView = leaves.getChildMeshes(false).some((m) => this.game.camera.isInFrustum(m));
    if (!this.leavesBlack) {
      if (this.time - this.completedAt < BLACKEN_AFTER) return;
      this.unseen = inView ? 0 : this.unseen + dt;
      if (this.unseen < BLACKEN_UNSEEN) return;
      this.blackenLeaves();
      this.game.flags.set("ep1.betel.blackened", true);
    } else if (!this.leavesNoticed && inView && Vector3.Distance(eye, this.trayAt) < 3) {
      this.leavesNoticed = true;
      this.game.flags.set("ep1.betel.blackSeen", true);
      this.game.hints.show("note.leavesBlack", 4);
    }
  }

  // -------------------------------------------------------------- helpers

  private finishTray(): void {
    for (const slot of SLOTS) this.game.interaction.remove(slotId(slot));
    for (const disc of this.slotDiscs.values()) disc.isVisible = false;
    // Once arranged, E only inspects the offering tray on the low stand. Keeping the
    // whole altar cabinet bound to `interact_altar` would steal focus from the inset key
    // panel, open key recess, and upper-shelf pickups behind the tray.
    const tray = (this.sources.get("betel_tray")?.getChildMeshes<Mesh>(false) ?? []).filter(
      (m) => m.isEnabled() && !m.name.endsWith("_pickup_hit") && !m.name.endsWith("_pickup_halo"),
    );
    const offerings = [...this.shown.values()].flatMap((node) => node.getChildMeshes<Mesh>(false));
    const completed = [...tray, ...offerings];
    const fallback = this.marker("interact_altar")?.node.getChildMeshes<Mesh>(false) ?? [];
    this.game.interaction.add(
      "interact_altar",
      completed.length ? completed : fallback,
      undefined,
      ALTAR_GLOW,
    );
  }

  private blackenLeaves(): void {
    this.leavesBlack = true;
    for (const mesh of this.shown.get("left")?.getChildMeshes(false) ?? []) {
      if (!(mesh.material instanceof PBRMaterial)) continue;
      const black = mesh.material.clone(`${mesh.material.name}_black`);
      black.albedoColor = new Color3(0.03, 0.03, 0.025);
      black.roughness = 0.95;
      mesh.material = black;
    }
  }

  private marker(name: string): LevelMarker | undefined {
    return this.area.level.interactables.find((m) => m.name === name);
  }

  /** A place on the tray, `lift` metres above its surface. */
  private slotPosition(slot: Slot, lift = 0): Vector3 {
    const [dx, dy] = SLOT_OFFSETS[slot];
    // Blender (x east, y north) to Babylon (x west, z south).
    const top = trayTop(Math.hypot(dx, dy));
    return (this.trayAt ?? Vector3.Zero()).add(new Vector3(-dx, top + lift, -dy));
  }

  private say(line: VillageLine, tight = false): Promise<void> {
    if (this.voice) return this.voice.say(line.id as VillageLineId, tight ? { tight: true } : {});
    const speaker = villageSpeakerName(line.speaker, language);
    const text = language === "km" ? line.km : line.text;
    return this.game.subtitles.say(speaker, text, line.seconds);
  }

  private play(name: string, at = this.game.camera.globalPosition): void {
    const sound = this.sfx.get(name);
    if (!sound) return;
    sound.spatial.position = at.clone();
    sound.spatial.update?.();
    sound.play();
  }

  /** Closes tray UI, stops SFX, and re-syncs betel pickups & altar tray to rolled-back flags. */
  resetForRetry(): void {
    const game = this.game;
    this.trayScreen?.close();
    this.trayScreen = null;
    for (const s of this.sfx.values()) s.stop();
    this.toWrite.length = 0;
    this.judgeAt = -1;
    this.completedAt = -1;
    this.unseen = 0;
    this.leavesBlack = false;
    this.leavesNoticed = false;

    for (const slot of SLOTS) {
      delete this.tray[slot];
      this.shown.get(slot)?.dispose();
      this.shown.delete(slot);
      this.slotDiscs.get(slot)?.dispose();
      this.slotDiscs.delete(slot);
      game.interaction.remove(slotId(slot));
    }

    // Re-sync all 6 betel pickups in the house & kitchen to saved pickup flags
    for (const m of this.area.level.interactables) {
      const item = m.extras.item as Offering | "betel_tray" | undefined;
      if (
        m.extras.action !== "pickup" ||
        !item ||
        (item !== "betel_tray" && !OFFERINGS.includes(item))
      )
        continue;
      const taken = game.flags.get(`ep1.pickup.${m.name}`, false);
      if (item === "betel_tray" && this.trayOriginPos && this.trayOriginScale) {
        m.node.scaling.copyFrom(this.trayOriginScale);
        m.node.setAbsolutePosition(this.trayOriginPos);
        for (const child of m.node.getChildMeshes(false)) {
          if (child.name.endsWith("_pickup_hit") || child.name.endsWith("_pickup_halo")) {
            child.isPickable = !taken;
            child.setEnabled(!taken);
          }
        }
      }
      m.node.setEnabled(!taken);
      game.interaction.remove(m.name);
      if (!taken) game.interaction.add(m.name, m.node);
    }

    // Re-restore altar interaction & tray placement from flags
    const altarMarker = this.marker("interact_altar");
    if (altarMarker) {
      game.interaction.remove("interact_altar");
      game.interaction.add("interact_altar", altarMarker.node, undefined, ALTAR_GLOW);
    }
    showKanhaDrawing(game.scene, game.flags.get("ep1.betel.drawingJoined", false));
    this.asked = game.flags.get("ep1.betel.asked", false);
    this.mistakes = game.flags.get("ep1.betel.mistakes", 0);
    this.placed = false;
    this.done = false;

    if (game.flags.get("ep1.betel.done", false)) {
      this.placeTray(true);
      for (const slot of SLOTS) {
        this.tray[slot] = KANHA_LAYOUT[slot];
        this.show(slot, KANHA_LAYOUT[slot]);
      }
      this.done = true;
      this.finishTray();
      this.completedAt = 0;
      if (game.flags.get("ep1.betel.blackened", false)) this.blackenLeaves();
      this.leavesNoticed = game.flags.get("ep1.betel.blackSeen", false);
    } else if (game.flags.get("ep1.betel.trayPlaced", false)) {
      this.placeTray(true);
      for (const slot of SLOTS) {
        const offering = game.flags.get(`ep1.betel.slot.${slot}`, "");
        if (OFFERINGS.includes(offering as Offering)) {
          this.tray[slot] = offering as Offering;
          this.show(slot, offering as Offering);
        }
      }
      if (checkTray(this.tray).complete) this.judgeAt = JUDGE_DELAY;
    }
  }

  dispose(): void {
    this.trayScreen?.close();
    for (const node of this.shown.values()) node.dispose();
    for (const disc of this.slotDiscs.values()) disc.dispose();
  }
}

const slotId = (slot: Slot) => `betel_slot_${slot}`;

/**
 * Moves `node` so the middle of its underside rests on `at`, first scaling it
 * down (never up) so it is no wider than `width` metres.
 */
function sitOn(node: TransformNode, at: Vector3, width = Infinity): void {
  node.computeWorldMatrix(true);
  let { min, max } = node.getHierarchyBoundingVectors(true);
  const across = Math.max(max.x - min.x, max.z - min.z);
  if (across > width) {
    node.scaling.scaleInPlace(width / across);
    node.computeWorldMatrix(true);
    ({ min, max } = node.getHierarchyBoundingVectors(true));
  }
  const base = new Vector3((min.x + max.x) / 2, min.y, (min.z + max.z) / 2);
  node.setAbsolutePosition(node.getAbsolutePosition().add(at.subtract(base)));
}
