import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Material } from "@babylonjs/core/Materials/material";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { t } from "@/data/strings";
import type { Game } from "@/core/Game";
import { waitStory } from "@/ui/html/StoryUi";
import type { Area } from "@/core/areaLoader";
import type { LevelMarker } from "@/core/levelBuilder";
import { seededRandom } from "@/audio/synth";
import { drawerOpen, pickUp } from "../audio/prologueSounds";
import { lampWick, matchStrike, pourOil } from "../audio/vigilSounds";
import { Lamp } from "@/systems/lamp/Lamp";
import { Upkeep } from "@/systems/upkeep/Upkeep";
import { BottomScaler, HeldLamp } from "@/player/HeldLamp";
import type { IncenseSmoke, Plume } from "@/shared/IncenseSmoke";
import { CANDLELIT_SMOKE } from "../village/VillageIncense";
import { villageBrandTextureUrl } from "../village/VillageBrandLibrary";
import { BURNER_PARTS, burnerTips } from "./incenseBurners";
import type { VillageLights } from "./VillageLights";
import type { SaveData } from "@/systems/saves/SaveData";
import { SHRINE_PAGE_TAKEN, SHRINE_WARD } from "../data/shrineRite";

/** Episode 1 Beat Sheet, section 5: corner sticks burn down every 10–12 minutes. */
export const INCENSE_SECONDS = 11 * 60;
/** Incense left at the two warnings (A1-10: "the tent dims, whispers rise"). */
const INCENSE_WARNINGS: [number, number] = [0.25, 0.1];
/** Out this long through neglect costs the respect point (Beat Sheet, section 7). */
export const INCENSE_NEGLECT_SECONDS = 60;
const NEGLECT_SECONDS = INCENSE_NEGLECT_SECONDS;
/** Between two reminders to read or fill the lamp: held up, they hid every other prompt. */
const NUDGE_SECONDS = 120;
/** A second box of matches on the kitchen table (Beat Sheet, section 5: "10 + 10"). */
const DRAWER_MATCHES = 10;
/** A match takes this long to strike and catch before the wick lights. */
const STRIKE_SECONDS = 0.55;
/** Where the lamp's light sits, in camera space (m): a little left of and below the eye. */
const LIGHT_AT = new Vector3(-0.06, -0.14, 0.1);

interface Burner {
  marker: LevelMarker;
  sticks: { mesh: AbstractMesh; material: Material | null }[];
  /** Burn each stick down from its tip. */
  heights: BottomScaler[];
  /** The glowing ends ride down with the tips: rest height and the sticks' full length. */
  embers: { mesh: AbstractMesh; y: number; drop: number }[];
  /** Each stick's smoke, and how high its tip stood before it burnt down. */
  plumes: { plume: Plume; y: number }[];
}

/**
 * The vigil's three duties in play (Episode 1, section 6): Sora's lamp burns
 * kerosene and is lit with matches (F), refilled from bottles (left mouse) and
 * read by raising it (right mouse); the four corner incense sticks burn down
 * and are renewed with a bundle from the house altar and a match. Pickups of
 * oil, incense and the spare matches. The thread and the betel tray come with
 * the Act I beats.
 */
export class Vigil {
  readonly lamp: Lamp;
  readonly incense: Upkeep;
  /** Fired right as Sora begins striking a match to relight the corner incense. */
  onIncenseLightingStart: (() => void) | null = null;
  /** Fired the moment fresh corner incense catches flame and restores the vigil boundary. */
  onIncenseRenewed: (() => void) | null = null;
  private held: HeldLamp | null = null;

  /** The lamp in Sora's hand, for lights that must leave it alone. */
  get heldMeshes(): AbstractMesh[] {
    return this.held?.meshes ?? [];
  }
  private readonly burners: Burner[] = [];
  private readonly ash: PBRMaterial;
  private readonly sfx = new Map<string, StaticSound>();
  /** The corner furthest from the bulb: its stick burns down twice as fast (the haunting). */
  private fastCorner = -1;
  /** Corners whose sticks went out by themselves (a mistake), until the incense is renewed. */
  private readonly snuffed = new Set<number>();
  private raising = false;
  private striking = false;
  private retryGen = 0;
  private warming = false;
  private time = 0;
  /** Until the lamp's next reminder (s). */
  private nudgeIn = 0;
  private readonly abort = new AbortController();
  private readonly satchelCleanups: (() => void)[] = [];

  constructor(
    private readonly game: Game,
    private readonly area: Area,
    private readonly lights: VillageLights,
    private readonly smoke: IncenseSmoke,
  ) {
    this.ash = new PBRMaterial("M_scripted_incense_ash", game.scene);
    // Over a map of brown pot ash: what stands on a stick is pale and grey, so it is lifted.
    this.ash.albedoColor = new Color3(3.2, 4, 5.8);
    this.ash.albedoTexture = new Texture(villageBrandTextureUrl("fu_ash_bc"), game.scene);
    this.ash.bumpTexture = new Texture(villageBrandTextureUrl("fu_ash_n"), game.scene);
    this.ash.roughness = 1;
    this.ash.maxSimultaneousLights = lights.maxSimultaneousLights;
    const saved = game.savedLamp;
    // CP1 starts with a full lamp, unlit: the darkness at the carriage forces the first match.
    this.lamp = new Lamp(game.bus, saved?.oil ?? 1, saved?.state ?? "out");
    this.lamp.restoreAtLeast(0.5);
    this.incense = new Upkeep(
      "incense",
      { duration: INCENSE_SECONDS, warnings: INCENSE_WARNINGS },
      game.bus,
    );
    this.incense.restore(
      game.flags.get("ep1.incense.remaining", 1),
      game.flags.get("ep1.incense.outFor", 0),
    );
    for (const marker of area.level.interactables)
      if (marker.extras.action === "tend") this.burners.push(this.makeBurner(marker));
    game.bus.on("interact:use", ({ id }) => this.use(id));
    game.bus.on("upkeep:warning", ({ id, stage }) => {
      // Hiding or hunted, she has other worries than where the incense is kept.
      const calm = !game.hiding && !game.threatActive;
      if (id === "incense" && stage === 1 && calm) {
        game.hints.show(
          game.inventory.has("incense") ? "note.incenseLowHeld" : "note.needIncense",
          6,
        );
      }
    });
    const signal = this.abort.signal;
    window.addEventListener("keydown", (e) => this.onKey(e), { signal });
    window.addEventListener("mousedown", (e) => this.onMouse(e, true), { signal });
    window.addEventListener("mouseup", (e) => this.onMouse(e, false), { signal });
    window.addEventListener(
      "contextmenu",
      (e) => {
        if (game.input.pointerLocked) e.preventDefault();
      },
      { signal },
    );

    // Wire live hurricane lamp & kerosene refill actions directly inside Sora's Satchel
    this.satchelCleanups.push(
      game.registerSatchelItemNote("lamp", () => {
        const pct = Math.round(this.lamp.oil * 100);
        const state = this.lamp.burning ? "On" : this.lamp.oil <= 0 ? "Empty" : "Off";
        return `Lamp oil: ${pct}% · ${state}. Hold right mouse to lift the lamp and check the oil.`;
      }),
      game.registerSatchelItemAction("lamp", () => ({
        label: t("satchel.action.toggleLamp"),
        enabled:
          !this.striking &&
          (this.lamp.burning || (this.lamp.oil > 0 && game.inventory.has("matches"))),
        perform: () => {
          if (this.lamp.burning) {
            this.lamp.putOut();
            this.raising = false;
            this.play("wick");
          } else {
            this.lightLamp();
          }
          game.refreshSatchel();
        },
      })),
      game.registerSatchelItemAction("oil", () => ({
        label: this.lamp.oil > 0.9 ? t("satchel.action.lampFull") : t("satchel.action.refill"),
        enabled: this.lamp.oil <= 0.9 && game.inventory.has("oil"),
        perform: () => {
          this.pour();
          game.refreshSatchel();
        },
      })),
    );
  }

  /** Loads the lamp in Sora's hand and places the lamp's light. */
  async load(): Promise<void> {
    const game = this.game;
    this.held = await HeldLamp.load(game.scene, game.camera);
    game.hands.attachLamp(this.held.root, () => this.lamp.burning || this.warming);
    // The light stays just below Sora's eyes, fixed to the camera, not at the wick:
    // from the hand, off to one side and swinging, every turn of the head swept the
    // shadows of leaves and posts across the scene and the mist. From near the eye
    // the shadows fall behind what casts them, and hold still as she looks round.
    this.lights.lamp.parent = game.camera;
    this.lights.lamp.position.copyFrom(LIGHT_AT);
    // Lit from a few centimetres the lamp's own cage and glass would blaze; they glow
    // from their own materials instead (HeldLamp). Viewmodel meshes (renderingGroupId = 1)
    // also skip world clustered practicals so camera-space sleeves never index near-plane slices.
    this.lights.lamp.excludedMeshes.push(...this.held.meshes, ...game.hands.meshes);
    this.lights.excludeFromPracticals([...this.held.meshes, ...game.hands.meshes]);
    await this.makeSounds();
  }

  /** Temporarily displays the lit held lamp and viewmodel hands during scene shader warmup. */
  prepareWarm(): () => void {
    const prevLampFlame = this.lights.lampFlame;
    this.warming = true;
    this.lights.lampFlame = 1;
    this.lights.update(0.016);
    this.held?.update(0.016, 1, this.lamp.oil, false, 0);
    this.game.hands.update(0.016, false, null, 0);
    return () => {
      this.warming = false;
      this.lights.lampFlame = prevLampFlame;
      this.lights.update(0);
      this.held?.update(0, prevLampFlame, this.lamp.oil, false, 0);
      this.game.hands.update(0.016, false, null, 0);
    };
  }

  /** At the carriage: the dark asks for the lamp (A1-01, match tutorial). */
  begin(): void {
    if (!this.lamp.burning)
      setTimeout(() => {
        if (!this.lamp.burning && !this.game.threatActive && !this.game.hiding)
          this.game.hints.show("hint.lamp", 10);
      }, 2500);
  }

  update(dt: number): void {
    const game = this.game;
    const shrineWarded = game.flags.get(SHRINE_PAGE_TAKEN, false);
    this.time += dt;
    this.lamp.update(shrineWarded ? dt * SHRINE_WARD.lampDrain : dt);
    if (!this.lamp.burning) this.raising = false;
    // Pause the vigil burn during cutscenes, close-up puzzles, reading, and active threats so
    // players are never unfairly punished for taking time to read notes or solve a puzzle.
    if (
      game.flags.get("ep1.vigil.started", false) &&
      !game.flags.get("ep1.ritual.coffinRefused", false) &&
      !game.flags.get("ep1.ritual.tokenPlaced", false) &&
      !game.flags.get("ep1.seal1.broken", false) &&
      !game.cutscene &&
      !game.threatActive &&
      !game.paused
    )
      this.incense.update(shrineWarded && this.incense.alive ? dt * SHRINE_WARD.incenseDrain : dt);
    const flame = this.lamp.flame(this.time) * this.lights.wick;
    this.lights.lampFlame = flame;
    this.held?.update(dt, flame, this.lamp.oil, this.raising, game.player.speed);

    this.nudge(dt);

    // The incense: sticks shorten, smoke thins, the tent dims. The darkest corner's stick
    // burns down twice as fast as the others until the forest shrine's nine candles steady it.
    const left = this.incense.alive ? this.incense.fraction : 0;
    if (this.fastCorner < 0) this.fastCorner = this.darkestCorner(new Set());
    const scripted = game.flags.get("ep1.incense.scripted", false);
    for (const [corner, b] of this.burners.entries()) {
      const fast = !shrineWarded && corner === this.fastCorner ? Math.max(0, 2 * left - 1) : left;
      const k = !this.incense.alive && scripted ? 0.9 : 0.15 + 0.85 * fast;
      const lit = this.incense.alive && fast > 0 && !this.snuffed.has(corner);
      // Burnt through by something other than time, the paste still stands: all of it ash.
      for (const { mesh, material } of b.sticks)
        mesh.material = !this.incense.alive && scripted ? this.ash : material;
      for (const height of b.heights) height.set(k);
      for (const e of b.embers) {
        e.mesh.isVisible = lit;
        e.mesh.position.y = e.y - e.drop * (1 - k);
      }
      for (const { plume, y } of b.plumes) {
        plume.at.y = y - (b.embers[0]?.drop ?? 0) * (1 - k);
        plume.strength = lit ? 0.65 + 0.35 * fast : 0;
      }
    }
    const warning = this.incense.alive ? this.incense.warning : 3;
    this.lights.tentLevel = [1, 0.9, 0.72, 0.36][warning];
    if (
      !this.incense.alive &&
      !game.flags.get("ep1.ritual.coffinRefused", false) &&
      !game.flags.get("ep1.ritual.tokenPlaced", false) &&
      !game.flags.get("ep1.incense.scripted", false) &&
      this.incense.outFor >= NEGLECT_SECONDS &&
      !game.flags.get("ep1.incense.neglected", false)
    )
      game.flags.set("ep1.incense.neglected", true);
  }

  /** Now and then, with nothing else to read: how to check the lamp, or fill it. */
  private nudge(dt: number): void {
    const game = this.game;
    this.nudgeIn = Math.max(0, this.nudgeIn - dt);
    if (this.nudgeIn > 0 || game.interaction.focus || !this.handsFree) return;
    const refill = this.lamp.oil < 0.3 && game.inventory.has("oil");
    if (!refill && !(this.lamp.burning && this.lamp.oil < 0.5)) return;
    this.nudgeIn = NUDGE_SECONDS;
    game.hints.show(refill ? "hint.refill" : "hint.raise", 6);
  }

  /**
   * A corner's stick goes out by itself, the next darkest still burning (a mistake at a
   * ward, the snapped cord, a cursed hour): out until the incense is renewed.
   */
  snuffCorner(): void {
    const taken = new Set([...this.snuffed, this.fastCorner]);
    const corner = this.darkestCorner(taken);
    if (corner >= 0) this.snuffed.add(corner);
  }

  /** The burner furthest from the funeral's bulb, leaving out `skip`. */
  private darkestCorner(skip: Set<number>): number {
    const bulb = this.lights.flames.find((l) => l.name === "fu_bulb")?.position;
    let best = -1;
    let far = -1;
    for (const [corner, b] of this.burners.entries()) {
      if (skip.has(corner)) continue;
      const d = bulb ? Vector3.Distance(b.marker.position, bulb) : corner;
      if (d > far) {
        far = d;
        best = corner;
      }
    }
    return best;
  }

  /** Sora is holding the lamp up (right mouse). */
  get lampRaised(): boolean {
    return this.raising;
  }

  /** Seconds remaining before the four corner incense sticks burn out (0 when out). */
  get incenseRemainingSeconds(): number {
    if (!this.incense.alive) return 0;
    const scale = this.game.flags.get(SHRINE_PAGE_TAKEN, false) ? SHRINE_WARD.incenseDrain : 1;
    return this.incense.remainingSeconds / scale;
  }

  /** Seconds remaining in the 60 s neglect grace window once the corner incense burns out. */
  get incenseGraceRemainingSeconds(): number {
    if (
      this.incense.alive ||
      this.game.flags.get("ep1.incense.scripted", false) ||
      this.game.flags.get("ep1.incense.neglected", false)
    )
      return 0;
    return Math.max(0, NEGLECT_SECONDS - this.incense.outFor);
  }

  /** The lamp for a checkpoint save. */
  toJSON(): ReturnType<Lamp["toJSON"]> {
    return this.lamp.toJSON();
  }

  saveState(): void {
    this.game.flags.set("ep1.incense.remaining", this.incense.fraction);
    this.game.flags.set("ep1.incense.outFor", this.incense.outFor);
  }

  /** A2-09 is authored ash; it never erases earlier neglect or creates a new penalty. */
  scriptedAsh(): void {
    this.game.flags.set("ep1.incense.scripted", true);
    this.incense.extinguish();
    this.saveState();
  }

  restoreCheckpoint(save: SaveData): void {
    this.retryGen++;
    this.lamp.restore(save.lamp);
    this.lamp.restoreAtLeast(0.5);
    this.incense.restore(
      Number(save.flags["ep1.incense.remaining"] ?? 1),
      Number(save.flags["ep1.incense.outFor"] ?? 0),
    );
    this.raising = false;
    this.striking = false;
    this.snuffed.clear();
    this.fastCorner = -1;
    // Re-sync world supply pickups (oil bottles, incense bundles, kitchen matchbox) to rolled-back flags.
    for (const marker of this.area.level.interactables) {
      const action = marker.extras.action;
      const item = typeof marker.extras.item === "string" ? marker.extras.item : "";
      const isSupply =
        (action === "pickup" && (item === "oil" || item === "incense")) ||
        (action === "open" && item === "matches");
      if (!isSupply) continue;
      const taken = this.game.flags.get(`ep1.pickup.${marker.name}`, false);
      marker.node.setEnabled(!taken);
      this.game.interaction.remove(marker.name);
      if (!taken) this.game.interaction.add(marker.name, marker.node);
    }
  }

  // ------------------------------------------------------------- the lamp

  private get handsFree(): boolean {
    const game = this.game;
    return (
      !game.paused &&
      !game.cutscene &&
      !game.threatActive &&
      !game.hiding &&
      !game.inspecting &&
      !game.gated.reading &&
      !(game.sketchbook?.isOpen ?? false) &&
      !game.satchel.isOpen
    );
  }

  private onKey(e: KeyboardEvent): void {
    if (
      e.repeat ||
      this.game.paused ||
      this.game.cutscene ||
      this.game.satchel.isOpen ||
      this.game.sketchbook?.isOpen
    )
      return;
    // Explicit R key refills the lamp (matching Episodes 2 & 3; never triggered accidentally by left-click).
    if (e.code === "KeyR") {
      if (this.handsFree) this.pour();
      return;
    }
    // Extinguishing a wick is the hiding action; the threat gate only prevents
    // striking a new match or handling resources during an encounter.
    if (e.code !== "KeyF") return;
    if (this.lamp.burning) {
      this.lamp.putOut();
      this.raising = false;
      this.play("wick");
      return;
    }
    if (this.handsFree) this.lightLamp();
  }

  private onMouse(e: MouseEvent, down: boolean): void {
    if (!this.game.input.pointerLocked) return;
    if (e.button === 2) {
      this.raising = down && this.handsFree && this.lamp.burning;
      if (this.raising) this.game.hints.performed("hint.raise");
    }
  }

  /** Total ordinary matches struck so far to light the lamp or incense. */
  get matchesUsed(): number {
    return Number(this.game.flags.get("ep1.matches.used", 0));
  }

  /** Light the lamp with F — brings up only the left hand carrying the lamp directly, like Studio. */
  private lightLamp(): void {
    const game = this.game;
    if (this.striking) return;
    if (this.lamp.oil <= 0) return game.hints.show("note.lampDry", 4);
    if (!game.inventory.remove("matches")) return game.hints.show("note.noMatches", 4);
    game.flags.set("ep1.matches.used", this.matchesUsed + 1);
    this.play("match");
    this.lamp.light();
    this.play("wick");
    game.hints.performed("hint.lamp");
  }

  /** Strikes one ordinary match; false if there are none or interrupted by retry. */
  private async strikeMatch(): Promise<boolean> {
    const game = this.game;
    if (!game.inventory.remove("matches")) {
      game.hints.show("note.noMatches", 4);
      return false;
    }
    const gen = this.retryGen;
    game.flags.set("ep1.matches.used", this.matchesUsed + 1);
    this.striking = true;
    game.hands?.animate("strike");
    this.play("match");
    await waitStory(STRIKE_SECONDS);
    if (gen !== this.retryGen || game.scene.isDisposed) return false;
    this.striking = false;
    return true;
  }

  private pour(): void {
    const game = this.game;
    if (!game.inventory.has("oil")) return;
    if (this.lamp.oil > 0.9) return game.hints.show("note.lampFull", 3);
    game.inventory.remove("oil");
    this.lamp.refill(1);
    game.hands?.animate("pour");
    this.play("pour");
    game.hints.performed("hint.refill");
  }

  // ---------------------------------------------------------- using things

  private use(id: string): void {
    const marker = this.area.level.interactables.find((m) => m.name === id);
    if (!marker || !this.handsFree) return;
    const { action, item } = marker.extras;
    const game = this.game;
    if (action === "pickup" && item === "oil") {
      game.inventory.add("oil");
      this.take(marker);
      game.hints.show("note.oil", 3);
      if (this.lamp.oil < 0.9) game.hints.show("hint.refill", 6);
    } else if (action === "pickup" && item === "incense") {
      // The altar's bundle can be taken again whenever it has been used.
      if (game.inventory.has("incense")) return game.hints.show("note.haveIncense", 3);
      game.inventory.add("incense");
      this.play("pickup");
      game.hints.show("note.incense", 3);
    } else if (action === "open" && item === "matches") {
      const alreadyTaken = game.flags.get("ep1.drawer.matches", false);
      if (alreadyTaken) {
        // Zero-softlock safeguard: if Sora runs completely out of ordinary matches, a spare
        // emergency stub box is always found beside the first on the kitchen table.
        if (game.inventory.count("matches") > 0) {
          game.hints.show("note.drawerEmpty", 3);
          return;
        }
        game.inventory.add("matches", 5);
        this.play("drawer");
        game.hints.show("note.spareMatches", 4);
        return;
      }
      game.flags.set("ep1.drawer.matches", true);
      game.inventory.add("matches", DRAWER_MATCHES);
      this.play("drawer");
      game.hints.show("note.matches", 3);
    } else if (action === "tend") void this.tendIncense();
  }

  /** One bundle and one match renew all four corner sticks. */
  private async tendIncense(): Promise<void> {
    const game = this.game;
    if (this.striking) return;
    if (this.incense.alive && this.incense.fraction > 0.5)
      return game.hints.show("note.stillBurning", 3);
    if (!game.inventory.has("incense")) return game.hints.show("note.needIncense", 4);
    this.onIncenseLightingStart?.();
    if (!(await this.strikeMatch())) return;
    game.inventory.remove("incense");
    this.incense.renew();
    this.snuffed.clear();
    game.flags.set("ep1.incense.scripted", false);
    this.onIncenseRenewed?.();
    game.hints.performed("hint.incense");
  }

  private take(marker: LevelMarker): void {
    this.game.flags.set(`ep1.pickup.${marker.name}`, true);
    this.game.interaction.remove(marker.name);
    marker.node.setEnabled(false);
    this.play("pickup");
  }

  // --------------------------------------------------------- the incense

  private makeBurner(marker: LevelMarker): Burner {
    const meshes = marker.node.getChildMeshes(false);
    const sticks = meshes.filter((m) => m.name === BURNER_PARTS.coat);
    const embers = meshes.filter((m) => m.name === BURNER_PARTS.tip);
    const length = sticks.reduce((most, m) => {
      const box = m.getBoundingInfo().boundingBox;
      return Math.max(most, m.scaling.y * (box.maximum.y - box.minimum.y));
    }, 0);
    return {
      marker,
      sticks: sticks.map((mesh) => ({ mesh, material: mesh.material })),
      heights: sticks.map((s) => new BottomScaler(s)),
      embers: embers.map((mesh) => ({ mesh, y: mesh.position.y, drop: length })),
      plumes: burnerTips(marker.node).map((at) => ({
        plume: this.smoke.add(at, CANDLELIT_SMOKE),
        y: at.y,
      })),
    };
  }

  // ------------------------------------------------------------- sounds

  private async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const eye = this.game.camera.globalPosition;
    const make = async (name: string, samples: Float32Array) =>
      this.sfx.set(
        name,
        await audio.spatialSound(name, audio.buffer(samples, rate), "sfx", eye, { minDistance: 2 }),
      );
    await Promise.all([
      make("match", matchStrike(rate, seededRandom(21))),
      make("wick", lampWick(rate, seededRandom(22))),
      make("pour", pourOil(rate, seededRandom(23))),
      make("pickup", pickUp(rate, seededRandom(24))),
      make("drawer", drawerOpen(rate, seededRandom(25))),
    ]);
  }

  /** Sora's own sounds come from where she stands. */
  private play(name: string): void {
    const sound = this.sfx.get(name);
    if (!sound) return;
    sound.spatial.position = this.game.camera.globalPosition.clone();
    sound.spatial.update?.();
    sound.play();
  }

  dispose(): void {
    for (const cleanup of this.satchelCleanups) cleanup();
    this.satchelCleanups.length = 0;
    this.abort.abort();
    this.held?.dispose();
  }
}
