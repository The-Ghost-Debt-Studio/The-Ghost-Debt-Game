import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { loadCachedGlb, realiseInstances } from "@/core/areaLoader";
import type { Game } from "@/core/Game";
import { lampDies, scissorSnip } from "@/audio/sounds/shopSounds";
import { type Blow, creepingStrings, scareBlow } from "@/audio/sounds/scareSounds";
import { seededRandom } from "@/audio/synth";
import { MocapFigure } from "@/shared/entities/MocapFigure";
import { gutter } from "@/shared/motion/flicker";
import { easeBetween } from "@/shared/motion/spring";
import { Notice } from "@/shared/notice";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import {
  BARBER,
  BARBER_TIMES,
  BARBER_TOO_NEAR,
  BROWNOUT_DURATION,
  CREEP,
  GATE_CLUES,
  JUNCTION_LAMP,
  LAMPS,
  ROAD_FROM_Z,
  SHOPS,
  SURGE_DIES,
  Stalk,
  TAILOR,
  barberInside,
  barberNear,
  barberWatched,
  blackoutShopAt,
  brownoutLevel,
  darkOrder,
  dyingLamp,
  shopAt,
  snipsBetween,
  surgingLamp,
} from "../data/shopHaunts";
import { HUT_LAMP, HUT_LAMP_FLAME, hauntFlag, type VillageHauntId } from "../data/villageHaunts";
import { keepFaces } from "./LevelParts";
import { LAMP_ONLY, ShadowThrow, inkOf } from "./ShadowThrow";

/** What gives off light in a shop, by its material: each shop's own copy ends in `_shopN`. */
const SHOP_GLOW =
  /^M_vroad_(shop_(bulb|fluoro|window_glow|win_glow|noodle_glow|crt)|goods_(dial_glow|led_red|crt_static))/;
/** Natural warm kerosene-wick amber (avoids flat neon-orange cartoon blowout on wood planks). */
const FLAME = new Color3(1, 0.64, 0.3);
/** Photographic kerosene oil-lamp brightness: reveals wood grain and hair strands naturally. */
const OIL_LAMP = 58;
/** Warm ambient oil-lamp bounce on the chairs, counter, mirror, and wooden floor around it. */
const OIL_GLOW = 2.4;
/** Enough for strings, and half the work of making them. */
const SCORE_RATE = 32000;
/** Slight uncanny lean closer to the flame while her backwards head locks onto Sora. */
const BARBER_LEANS = new Vector3(12.11, 0.455, 43.26);
/** Violent surge close to the oil lamp: towering 4.5x shadow across the wall without near-plane clipping. */
const BARBER_LOOMS = new Vector3(11.68, 0.34, 43.16);

/**
 * Gives each shop's bulbs, tubes and lit panes a material of their own, so that the barber's
 * fluorescent tube can sputter down independently while the oil lamp casts its shadow.
 */
export function wireShopLamps(container: AssetContainer): void {
  const copies = new Map<string, PBRMaterial>();
  for (const mesh of container.meshes) {
    const material = mesh.material;
    if (!(material instanceof PBRMaterial) || !SHOP_GLOW.test(material.name)) continue;
    if (!mesh.getTotalVertices()) continue;
    mesh.computeWorldMatrix(true);
    const at = mesh.getBoundingInfo().boundingBox.centerWorld;
    if (at.z < ROAD_FROM_Z - 1) continue;
    // The lane's own lamp, by the gate, is nobody's shop.
    const name = `${material.name}_shop${Math.abs(at.x - 4.3) < 1.5 && at.z < 49 ? "N" : shopAt(at)}`;
    let copy = copies.get(name);
    if (!copy) {
      copy = material.clone(name);
      copies.set(name, copy);
      container.materials.push(copy);
    }
    mesh.material = copy;
  }
}

/** The tailor's bamboo blind, kept for level mesh compatibility (tailor haunt removed). */
const BLIND_MESH = "vroad_shop_7_blind";
export const SHOP_KEPT = [BLIND_MESH];

/** Parts the blind mesh cleanly from the front wall geometry if present. */
export function partTailorBlind(container: AssetContainer): void {
  const wall = container.meshes.find((m) => m.name === "vroad_shop_7_bamboo_wall");
  if (!(wall instanceof Mesh)) return;
  const { blind, width, height } = TAILOR;
  const ofBlind = (c: Vector3) =>
    Math.abs(c.z - blind.z) < 0.16 &&
    Math.abs(c.x - blind.x) < width / 2 + 0.1 &&
    Math.abs(c.y - blind.y) < height / 2 + 0.1;
  const own = wall.clone(BLIND_MESH, wall.parent);
  own.makeGeometryUnique();
  if (!keepFaces(own, ofBlind)) {
    own.dispose();
    return;
  }
  container.meshes.push(own);
  keepFaces(wall, (c) => !ofBlind(c));
}

interface Scenelet {
  id: Place;
  /** Runs it on; true once it is over. */
  run(dt: number): boolean;
  /** Puts everything back, now. */
  drop(): void;
  /** It has noticed her; before that it only goes on, and may be left at any moment. */
  awake(): boolean;
}
type Place = "barberShadow" | "tailorShadow" | "shopLamps";

/**
 * The road's barber shop haunt (Shop 5 only — all other shop haunts removed):
 * an empty barber chair bathed in a trembling kerosene oil lamp, throwing a razor-sharp 2048px
 * silhouette of a long-haired woman snipping locks of her own hair onto the bare wooden wall.
 * When Sora looks, the scissors drop, her head twists unnaturally backwards with a dry neck crack,
 * her shadow subtly leans closer, then lunges across the entire wall as the flame dies and the
 * scissors snap right behind Sora's ear in the dark.
 */
export class ShopHaunts {
  /** Can Sora see this point now? (VillageHorrorDirector.sees) `open`: with no wall between. */
  sees: (point: Vector3, open?: boolean, cone?: number) => boolean = () => true;
  /** Something has just struck. */
  onScare: () => void = () => {};
  /** The rolling roadside electricity failure has just started (hush dogs, clear ambience). */
  onRoadBlackoutStart: () => void = () => {};
  /** Total road pitch-darkness reached: fire the unseen horror scream & curse SFX. */
  onRoadBlackoutScream: () => void = () => {};
  /** The barber's radio is knocking out its number: nothing may be laid over that. */
  knocking: () => boolean = () => false;

  private figure: MocapFigure | null = null;
  private barberThrow: ShadowThrow | null = null;
  private barberGlow: PointLight | null = null;
  private barberFlame: AbstractMesh | null = null;
  private playing: Scenelet | null = null;
  private time = 0;
  private roadWalkDist = 0;
  private readonly lastRoadFeet = new Vector3(NaN, NaN, NaN);
  private readonly forward = new Vector3();
  private readonly swayVec = new Vector3();

  /** 0–1 for each shop's electric lamps, plus the lane junction lamp by the gate. */
  private readonly sunk = SHOPS.map(() => 1);
  private junctionLevel = 1;
  private junctionPos = new Vector3(4.3, 3.6, 46.5);
  private readonly lamps: { name: string; shop: number }[] = [];
  private readonly glows: { material: PBRMaterial; shop: number; base: Color3 }[] = [];
  private readonly junctionGlows: { material: PBRMaterial; base: Color3 }[] = [];
  private lampsKey = "";

  private oilLamp = 1;
  private flamePanic = 0;
  private penumbraScale = 1;

  private readonly snips: StaticSound[] = [];
  private readonly dying: StaticSound[] = [];
  private readonly blows = new Map<Blow, StaticSound>();
  private strings: StaticSound | null = null;

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
    private readonly sound: VillageAudio | null,
  ) {}

  async load(): Promise<void> {
    const scene = this.game.scene;
    const url = `${import.meta.env.BASE_URL}assets/ep1/shop_shadow.glb`;
    const asset = await loadCachedGlb(url, scene, "ep1_shop_shadow");
    realiseInstances(asset);
    asset.removeAllFromScene();
    scene.onDisposeObservable.addOnce(() => asset.dispose());
    const figure = new MocapFigure(asset, "shop_shadow");
    for (const mesh of figure.meshes) {
      mesh.material = inkOf(scene);
      mesh.layerMask = LAMP_ONLY;
      mesh.receiveShadows = false;
    }
    figure.setEnabled(false);
    this.figure = figure;
    this.bindLamps(scene);
    if (this.done("shopLamps")) {
      this.sunk.fill(0);
      this.applyLamps();
    }
    this.lightBarber(scene, figure);
    this.loadSounds();
  }

  /** Warm up the barber shadow rig and 2048px RTT during scene load so the first reveal never hitches. */
  prepareWarm(): () => void {
    this.figure?.setEnabled(true);
    this.barberThrow?.move();
    return () => {
      this.figure?.setEnabled(false);
      this.barberThrow?.still();
    };
  }

  /** True once the barber shadow has noticed Sora and locked into its stare/loom sequence. */
  get active(): boolean {
    return !!this.playing?.awake();
  }

  // ------------------------------------------------------------------ the night

  /** `paused`: she is in a book or the satchel, and nothing goes on without her. */
  update(dt: number, paused = false): void {
    this.time += dt;
    const feet = this.game.player.feet;
    this.game.camera.getDirectionToRef(Vector3.Forward(), this.forward);
    const here = feet.z > ROAD_FROM_Z - 14;
    if (!paused && feet.z >= ROAD_FROM_Z && !this.game.flags.get("ep1.puzzle.gate.open", false)) {
      if (Number.isFinite(this.lastRoadFeet.x)) {
        const step = Math.hypot(feet.x - this.lastRoadFeet.x, feet.z - this.lastRoadFeet.z);
        if (step < 4) this.roadWalkDist += step;
      }
      this.lastRoadFeet.copyFrom(feet);
    }
    if (this.playing && !paused && this.playing.run(dt)) this.leave();
    // The barber shop's overhead fluorescent recovers smoothly only if the road still has power.
    if (this.playing?.id !== "barberShadow") {
      if (!this.done("shopLamps") && this.playing?.id !== "shopLamps") {
        this.sunk[5] = Math.min(1, this.sunk[5] + dt / 1.2);
      }
      this.flamePanic = Math.max(0, this.flamePanic - dt * 2.5);
      this.penumbraScale = 1;
    }
    this.applyLamps();
    if (this.barberThrow) {
      const oil = this.oilLamp;
      const panic = this.flamePanic;
      const calmFlicker =
        0.93 +
        0.045 * Math.sin(this.time * 7.9) +
        0.03 * Math.sin(this.time * 13.7) +
        0.018 * Math.sin(this.time * 23.1);
      const dreadFlicker =
        0.84 +
        0.16 * Math.sin(this.time * 29.3) * Math.cos(this.time * 17.1) +
        0.1 * Math.sin(this.time * 43.7);
      const flame = calmFlicker * (1 - panic) + dreadFlicker * panic;
      // Living kerosene-flame micro-dance + convective heat shimmer & dynamic penumbra softness.
      this.barberThrow.setOptical(this.time, this.penumbraScale + panic * 0.14);
      if (here && oil > 0.02) {
        const amp = 0.011 + panic * 0.022;
        this.swayVec.set(
          Math.sin(this.time * 6.3) * amp * 0.45,
          (Math.sin(this.time * 9.7) * 0.6 + Math.cos(this.time * 19.3) * 0.4) * amp,
          (Math.cos(this.time * 7.1) * 0.65 + Math.sin(this.time * 15.8) * 0.35) * amp,
        );
        this.barberThrow.sway(this.swayVec);
      }
      this.barberThrow.light.intensity = here ? OIL_LAMP * oil * Math.max(0.2, flame) : 0;
      if (this.barberGlow)
        this.barberGlow.intensity = here ? OIL_GLOW * oil * Math.max(0.2, flame) : 0;
      this.barberFlame?.setEnabled(oil > 0.04);
    }
  }

  /** Runs the Barber Shop shadow and the pre-gate rolling road electricity blackout haunt. */
  begin(_dt: number): void {
    const feet = this.game.player.feet;
    if (!this.figure || this.playing?.awake() || feet.z < ROAD_FROM_Z) return;
    if (this.active) return;

    const gateOpen = this.game.flags.get("ep1.puzzle.gate.open", false);
    const onOpenRoad = feet.z >= 46.5 && feet.z <= 57.5 && Math.abs(feet.x) <= 22;
    const cluesFound = GATE_CLUES.filter((k) => this.game.flags.get(k, false)).length;
    if (
      !gateOpen &&
      !this.done("shopLamps") &&
      !this.knocking() &&
      onOpenRoad &&
      (this.roadWalkDist >= 12 || (cluesFound >= 1 && this.roadWalkDist >= 5))
    ) {
      if (this.playing?.id !== "shopLamps") this.play(this.roadBlackout());
      return;
    }

    if (!this.done("barberShadow") && barberNear(feet)) {
      if (this.playing?.id !== "barberShadow") this.play(this.barber());
    }
  }

  /** A cutscene, the seal, the morning: whatever is going on has stopped. */
  cancel(): void {
    this.leave();
  }

  /** Development review: stages the Barber shadow or rolling road blackout haunt now. */
  stage(id: Place): void {
    this.cancel();
    if (id === "barberShadow") this.play(this.barber());
    else if (id === "shopLamps") this.play(this.roadBlackout());
  }

  private done(id: VillageHauntId): boolean {
    return this.game.flags.get(hauntFlag(id), false);
  }

  private play(scenelet: Scenelet): void {
    this.leave();
    this.playing = scenelet;
  }

  private leave(): void {
    const over = this.playing;
    this.playing = null;
    over?.drop();
  }

  /** It has struck: it has happened, and will not again (pure SFX horror, zero shop voice/subtitle). */
  private scared(id: VillageHauntId): void {
    this.game.flags.set(hauntFlag(id), true);
    this.onScare();
  }

  // ------------------------------------------------------------------ the barber

  /**
   * The snip of scissors from an empty barber shop as Sora comes up to it, the overhead tube
   * sputtering down to near-black. On the bare boards a trembling kerosene oil lamp projects a
   * razor-sharp 2048px silhouette of the chair and a long-haired woman cutting locks of her hair.
   * Looked at (or once the radio is touched), the scissors freeze and drop; her head twists 163°
   * backwards over her own shoulder with a dry neck crack, leans closer in dead silence, then
   * surges violently across the entire wall before the lamp dies and scissors snap twice right
   * behind Sora's right ear.
   */
  private barber(): Scenelet {
    const figure = this.figure!;
    const thrown = this.barberThrow!;
    const T = BARBER_TIMES;
    const notice = new Notice(T.notice, Infinity);
    const stalk = new Stalk();
    const hand = BARBER.seat.add(new Vector3(0, 1.1, -0.25));
    const headAt = BARBER.seat.add(new Vector3(0, 1.32, 0));
    figure.root.position.copyFrom(BARBER.seat);
    figure.root.rotation.set(0, BARBER.yaw, 0);
    figure.setEnabled(true);
    figure.pose("cut", 0);
    thrown.move();
    let cut = 0;
    let since = 0;
    let within = 0;
    let heed = -1;
    let neckCracked = false;
    let gone = -1;
    let loom = -1;
    let earSecondSnip = false;
    // How long after the lamp goes out: her gasp, and the scissors behind her ear.
    let gasp = 0.22;
    let ear = 0.72;
    const out = () => {
      gone = 0;
      this.flamePanic = 0;
      this.lampDown(this.lampAt, 0.65);
    };
    return {
      id: "barberShadow",
      awake: () => heed >= 0,
      run: (dt) => {
        const feet = this.game.player.feet;
        // (A whole wall: not only the middle of her view.)
        const looking = barberWatched(feet) && this.sees(BARBER.wall, false, 0.68);
        if (barberInside(feet)) within += dt;
        if (gone < 0) {
          // Sputter the fluorescent tube down to ~10% so the warm oil lamp dominates while preserving wood grain.
          const low = easeBetween(0, 1.65, (since += dt));
          this.sunk[5] = Math.max(0.1, 1 - low * (0.86 + 0.08 * (1 - gutter(since, 4.2))));
        }
        if (heed < 0) {
          this.flamePanic = 0.08;
          this.penumbraScale = 1.0;
          const before = cut;
          cut += dt;
          if (snipsBetween(before, cut) && !this.knocking()) this.snip(hand);
          figure.pose("cut", cut);
          figure.distortHorror({ time: this.time, hunch: 0.03, twitch: 0.04 });
          if (
            notice.step(dt, looking) ||
            (barberInside(feet) && (this.knocking() || within > T.lingers))
          ) {
            heed = 0;
            // The scissors stop dead, and the monsoon night drops into a cold vacuum.
            this.sound?.triggerVacuum(T.turned + T.stare + 3.2, 0.04);
            if (!this.knocking()) this.creep(true, 1.05, T.turned + 0.3);
            return false;
          }
          return !barberNear(feet);
        }
        if (gone < 0) {
          heed += dt;
          const turn = T.from + T.pace * heed;
          figure.blend("cut", cut, "heed", turn, easeBetween(0, 0.35, heed), true, false);
          // Dry, unnatural neck crack as her shadow head rotates past human limits over her shoulder.
          if (!neckCracked && heed >= 1.15 && !this.knocking()) {
            neckCracked = true;
            this.sound?.play("preayNeck", headAt, 0.85, 0.86);
          }
          if (loom < 0) {
            // Flame trembles nervously while her shadow subtly leans closer toward the lamp during the stare.
            const leanK = easeBetween(T.turned * 0.72, T.turned + T.stare, heed);
            this.flamePanic = 0.28 + leanK * 0.45;
            this.penumbraScale = 1.0 + leanK * 0.38;
            Vector3.LerpToRef(BARBER.seat, BARBER_LEANS, leanK, figure.root.position);
            // Organic neck-crack shudder + subtle creeping spine lean make the shadow feel alive.
            const crackTwitch =
              heed >= 1.15 && heed < 1.55 ? 0.42 * (1 - (heed - 1.15) / 0.4) : 0.14;
            figure.distortHorror({
              time: this.time,
              hunch: 0.04 + leanK * 0.14,
              twitch: Math.max(0.12, crackTwitch),
            });
            const does = stalk.step(dt, {
              looking,
              inside: barberInside(feet),
              close: Vector3.Distance(feet, BARBER.wall) < BARBER_TOO_NEAR,
              held: this.knocking(),
            });
            if (!does) return false;
            this.creep(false);
            if (does === "gone") return true;
            this.scared("barberShadow");
            this.sound?.triggerVacuum(3.2, 0.04);
            this.blow("blade", 1);
            this.snip(hand);
            this.game.player.jolt(0.34);
            if (does === "comes") {
              loom = 0;
              this.flamePanic = 1;
            } else {
              gasp = 0.48;
              ear = 0.04;
              out();
            }
            return false;
          }
          loom += dt;
          this.flamePanic = 1;
          // Surge straight up to the kerosene lamp: shadow swells & softens optically across the whole wall.
          const surge = easeBetween(0, 0.24, loom);
          this.penumbraScale = 1.38 + surge * 1.12;
          Vector3.LerpToRef(BARBER_LEANS, BARBER_LOOMS, surge, figure.root.position);
          figure.distortHorror({
            time: this.time,
            hunch: 0.2 + surge * 0.22,
            twitch: 0.85,
          });
          // Subtle frantic shudder right before the flame slams out.
          this.oilLamp = 1 + 0.18 * Math.sin(loom * 55);
          if (loom > T.looms + 0.04) out();
          return false;
        }
        const was = gone - T.out;
        gone += dt;
        const now = gone - T.out;
        this.oilLamp = dyingLamp((gone / T.out) * LAMPS.dies);
        if (now >= 0 && figure.root.isEnabled()) {
          figure.setEnabled(false);
          thrown.still();
        }
        // In pitch darkness, right behind Sora's right ear: cold breath + sharp double scissor-snip.
        const eye = this.game.camera.globalPosition;
        if (was <= gasp && now > gasp) this.sound?.play("soraGasp", eye, 1);
        if (was <= ear && now > ear) {
          this.sing(this.snips, this.atEar(0.24), 1.55, 0.88);
          this.sound?.playNearEar("preayBreath", eye, this.forward, 1, 0.45, 0.85, 0.92);
        }
        if (!earSecondSnip && now > ear + 0.26) {
          earSecondSnip = true;
          this.sing(this.snips, this.atEar(0.2), 1.35, 0.96);
        }
        const back = now - T.dark;
        if (back > 0) {
          this.oilLamp = easeBetween(0, T.back, back);
          if (!this.done("shopLamps")) {
            this.sunk[5] = Math.max(this.sunk[5], easeBetween(0.3, T.back, back));
          }
        }
        return back >= T.back;
      },
      drop: () => {
        this.creep(false);
        this.oilLamp = 1;
        this.flamePanic = 0;
        this.penumbraScale = 1;
        if (figure.root.isEnabled()) {
          figure.setEnabled(false);
          thrown.still();
        }
      },
    };
  }
  // ------------------------------------------------------------------ the road blackout

  /**
   * Pre-gate roadside electricity failure (pure unseen psychological horror — ZERO visible ghost):
   * 1. Sudden village-wide voltage brownout stutter across all shops + junction streetlamp.
   * 2. All 8 roadside shops surge and snap dark one by one from farthest toward Sora with loud
   *    spatial electrical breaker/ballast power-cut SFX and escalating near-shop tension jolts.
   * 3. The overhead junction pole transformer arcs and collapses into total pitch darkness
   *    (even snuffing Sora's handheld lamp into dead silent vacuum).
   * 4. Out of the empty pitch dark comes the unseen cinema horror scream & curse
   *    ("ទីបំផុត ជំនាន់ទីបួនមកដល់ហើយ… ឯងនឹងស្លាប់!").
   * 5. Once the scream fades, only the gate streetlamp weakly sputters back on while the shops stay dark.
   */
  private roadBlackout(): Scenelet {
    const order = darkOrder(this.game.player.feet);
    const struck = new Array<boolean>(order.length).fill(false);
    const jolted = new Array<boolean>(order.length).fill(false);
    const lastShopOut = blackoutShopAt(order.length - 1) + SURGE_DIES + 0.1;
    const lampSnuffAt = lastShopOut + 0.32;
    // Let the 1.89s pole-transformer cutout settle into dead silent darkness before the voice speaks!
    const screamAt = lastShopOut + 2.05;
    const junctionBackStart = screamAt + 6.15;
    const junctionRecover = 2.2;
    const totalEnd = junctionBackStart + junctionRecover;
    let t = 0;
    let brownoutSound = false;
    let transformerBlown = false;
    let lampSnuffed = false;
    let screamTriggered = false;
    let junctionRecoverSound = false;
    this.scared("shopLamps");
    this.onRoadBlackoutStart();

    return {
      id: "shopLamps",
      awake: () => true,
      run: (dt) => {
        t += dt;

        // Beat 0: Immediate village-wide voltage brownout stutter so Sora notices the grid failing.
        if (t < BROWNOUT_DURATION) {
          if (!brownoutSound) {
            brownoutSound = true;
            this.sound?.play("powerCut", this.junctionPos, 0.45, 0.86);
          }
          const dip = brownoutLevel(t);
          for (let s = 0; s < this.sunk.length; s++) this.sunk[s] = dip;
          this.junctionLevel = dip;
          return false;
        }

        // Beat 1: All 8 roadside shops surge-flash and cut dead one by one from farthest to nearest.
        for (let i = 0; i < order.length; i++) {
          const shop = order[i];
          const start = blackoutShopAt(i);
          if (t < start) {
            this.sunk[shop] = 1;
            continue;
          }
          if (!struck[i]) {
            struck[i] = true;
            const at = SHOPS[shop];
            // Single clean spatial breaker snap — softly distant at first, growing clearer as darkness closes in.
            const nearProgress = i / Math.max(1, order.length - 1);
            this.sound?.play(
              "powerCut",
              at,
              0.52 + 0.34 * nearProgress,
              0.94 + Math.random() * 0.12,
            );
          }
          // Escalating subtle tension jolt as the final 3 nearest shops snap dark right beside Sora.
          if (!jolted[i] && i >= order.length - 3 && t - start >= 0.21) {
            jolted[i] = true;
            const nearRank = i - (order.length - 3);
            this.game.player.jolt?.(0.05 + nearRank * 0.035);
          }
          this.sunk[shop] = surgingLamp(t - start);
        }

        // Beat 2: Overhead junction pole transformer trips cleanly, plunging the whole road into silent dark.
        if (t >= lastShopOut && !transformerBlown) {
          transformerBlown = true;
          this.sound?.play("transformerDown", this.junctionPos, 0.86, 1.0);
          this.sound?.triggerVacuum(9.8, 0.02);
        }

        if (t < lastShopOut) {
          this.junctionLevel = 1;
        } else if (t < junctionBackStart) {
          this.junctionLevel = surgingLamp(t - lastShopOut) * 1.18;
        } else {
          if (!junctionRecoverSound) {
            junctionRecoverSound = true;
            this.sound?.play("bulbFlicker", this.junctionPos, 0.42, 0.94);
          }
          const u = easeBetween(0, junctionRecover, t - junctionBackStart);
          this.junctionLevel = u >= 1 ? 0.95 : u * 0.95 * (0.68 + 0.32 * gutter(t, 3.1));
        }

        // Snuff Sora's handheld lamp and dim exposure right as the transformer groans dead.
        if (t >= lampSnuffAt && !screamTriggered) {
          if (!lampSnuffed) {
            lampSnuffed = true;
            this.lights.blackout(0.42);
            this.game.player.jolt?.(0.24);
          }
          const k = easeBetween(lampSnuffAt, screamAt, t);
          this.lights.wick = 1 - 0.96 * k;
          this.game.atmosphere.dim = 1 - 0.78 * k;
        }

        // Beat 3: In total silent darkness, trigger the unseen horror scream & Khmer curse (zero ghost model).
        if (t >= screamAt && !screamTriggered) {
          screamTriggered = true;
          this.onRoadBlackoutScream();
        }

        return t >= totalEnd;
      },
      drop: () => {
        this.sunk.fill(0);
        this.junctionLevel = 0.95;
        this.applyLamps();
        if (!screamTriggered) {
          this.lights.wick = 1;
          this.game.atmosphere.dim = 1;
        }
      },
    };
  }

  private readonly lampAt = BARBER.lamp.add(new Vector3(0, BARBER.flame, 0));

  private bindLamps(scene: Scene): void {
    for (const light of this.lights.flames) {
      if (light.position.z < ROAD_FROM_Z) continue;
      if (light.name === JUNCTION_LAMP) {
        this.junctionPos.copyFrom(light.position);
        continue;
      }
      if (!light.name.startsWith("vroad_")) continue;
      this.lamps.push({ name: light.name, shop: shopAt(light.position) });
    }
    for (const material of scene.materials) {
      if (!(material instanceof PBRMaterial) || !SHOP_GLOW.test(material.name)) continue;
      if (material.name.endsWith("_shopN")) {
        this.junctionGlows.push({ material, base: material.emissiveColor.clone() });
        continue;
      }
      const shop = /_shop(\d)$/.exec(material.name);
      if (!shop) continue;
      this.glows.push({ material, shop: Number(shop[1]), base: material.emissiveColor.clone() });
    }
  }

  private applyLamps(): void {
    const key = `${this.sunk.map((v) => v.toFixed(2)).join(",")}|${this.junctionLevel.toFixed(2)}`;
    if (key === this.lampsKey) return;
    this.lampsKey = key;
    for (const { name, shop } of this.lamps) this.lights.setPractical(name, this.sunk[shop]);
    for (const { material, shop, base } of this.glows)
      base.scaleToRef(this.sunk[shop], material.emissiveColor);
    this.lights.setPractical(JUNCTION_LAMP, this.junctionLevel);
    for (const { material, base } of this.junctionGlows)
      base.scaleToRef(this.junctionLevel, material.emissiveColor);
  }

  // ------------------------------------------------------------- oil lamp and razor shadow

  private lightBarber(scene: Scene, figure: MocapFigure): void {
    for (const name of ["hut_lamp_body", "hut_lamp_glass", HUT_LAMP_FLAME]) {
      const mesh = scene.getMeshByName(name);
      const copy = mesh?.clone(name.replace("hut", "barber"), null);
      if (mesh) {
        // Remove the oil lamp at the servants' hut door once cloned for the barber shop.
        mesh.isVisible = false;
        mesh.isPickable = false;
        mesh.setEnabled(false);
      }
      if (!copy) continue;
      copy.unfreezeWorldMatrix();
      copy.doNotSyncBoundingInfo = false;
      if (name === HUT_LAMP_FLAME) this.barberFlame = copy;
      copy.position.addInPlace(BARBER.lamp.subtract(HUT_LAMP));
      copy.isPickable = false;
      copy.isVisible = true;
      copy.setEnabled(true);
      copy.computeWorldMatrix(true);
    }
    const chair = BARBER.seat.add(new Vector3(0, 0.7, 0));
    const wall = scene.getMeshByName("vroad_shop_5_walls");
    const things = this.piecesAt(scene, chair, /^M_r7_/);
    this.barberThrow = new ShadowThrow(scene, "barber_oil_lamp", {
      lamp: {
        at: this.lampAt,
        towards: BARBER.wall,
        angle: 1.52,
        range: 9,
        colour: FLAME,
        exponent: 2.2,
      },
      onto: [...(wall ? [wall] : []), ...this.piecesAt(scene, BARBER.wall, /^M_vroad_shop_posts/)],
      casts: things,
      // Past the lamp's chair edge while never clipping her face/hands/scissors during the loom surge.
      nearest: 0.46,
      farthest: 3.3,
      // Realistic kerosene-flame optical penumbra (soft outer halo + detailed 2048px umbra core + wood bounce).
      soft: 5.5,
      ambientFloor: 0.11,
    });
    for (const mesh of figure.meshes) this.barberThrow.admit(mesh);

    // Warm kerosene glow across the barber chairs, counter, and floorboards.
    const glow = new PointLight("barber_oil_glow", this.lampAt.add(new Vector3(0, 0.1, 0)), scene);
    glow.diffuse = FLAME.clone();
    glow.specular = FLAME.scale(0.3);
    glow.range = 3.8;
    glow.intensity = 0;
    glow.shadowEnabled = false;
    glow.renderPriority = 1.5;
    glow.includedOnlyMeshes = [
      ...things,
      ...this.piecesAt(scene, BARBER.seat, /^M_vroad_(shop_deck|goods_)/),
    ];
    this.barberGlow = glow;
  }

  /** The level's pieces of a kind that reach this place. */
  private piecesAt(scene: Scene, at: Vector3, kind: RegExp): AbstractMesh[] {
    return scene.meshes.filter((mesh) => {
      if (!mesh.isEnabled() || !mesh.getTotalVertices()) return false;
      if (!kind.test(mesh.material?.name ?? "")) return false;
      const { minimumWorld: lo, maximumWorld: hi } = mesh.getBoundingInfo().boundingBox;
      const e = 0.3;
      return (
        at.x > lo.x - e &&
        at.x < hi.x + e &&
        at.y > lo.y - e &&
        at.y < hi.y + e &&
        at.z > lo.z - e &&
        at.z < hi.z + e
      );
    });
  }

  // ------------------------------------------------------------------ the sounds

  private loadSounds(): void {
    const audio = this.game.audio;
    if (!audio) return;
    const rate = 44100;
    const make = async (
      name: string,
      samples: Float32Array,
      at: Vector3,
      options: { minDistance: number; maxDistance: number; volume: number; loop?: boolean },
    ) =>
      audio.spatialSound(name, audio.buffer(samples, rate), "sfx", at, {
        panning: "HRTF",
        ...options,
      });
    const chair = BARBER.seat.add(new Vector3(0, 1.1, -0.25));
    for (let i = 0; i < 3; i++)
      void make(`barber_snip_${i}`, scissorSnip(rate, seededRandom(71 + i)), chair, {
        minDistance: 1.8,
        maxDistance: 20,
        volume: 0.88,
      }).then((s) => this.snips.push(s));
    for (let i = 0; i < 3; i++)
      void make(`shop_lamp_dies_${i}`, lampDies(rate, seededRandom(11 + i)), this.lampAt, {
        minDistance: 6,
        maxDistance: 65,
        volume: 0.95,
      }).then((s) => this.dying.push(s));
    void (async () => {
      const score = (name: string, sides: Float32Array[]) =>
        audio.sound(name, audio.buffer(sides, SCORE_RATE), "threat", 1);
      this.strings = await score(
        "shop_creep",
        creepingStrings(SCORE_RATE, seededRandom(57), CREEP),
      );
      this.blows.set(
        "blade",
        await score("shop_blow_blade", scareBlow(SCORE_RATE, seededRandom(61), "blade")),
      );
    })();
  }

  /**
   * The creeping strings: begun so as to stop dead in `seconds`, or cut. `rate` above 1: quicker,
   * and higher.
   */
  private creep(on: boolean, rate = 1, seconds: number = CREEP): void {
    if (!this.strings) return;
    this.strings.stop();
    if (!on) return;
    this.strings.playbackRate = rate;
    this.strings.volume = 0.68;
    this.strings.play({ startOffset: Math.max(0, CREEP - seconds * rate) });
  }

  private blow(kind: Blow, volume: number): void {
    const blow = this.blows.get(kind);
    if (!blow) return;
    blow.stop();
    blow.volume = volume;
    blow.play();
  }

  /** Just behind her right ear. */
  private atEar(metres: number): Vector3 {
    const side = new Vector3(this.forward.z, 0, -this.forward.x).normalize();
    return this.game.camera.globalPosition
      .add(side.scaleInPlace(metres))
      .subtract(new Vector3(this.forward.x, 0, this.forward.z).scale(metres * 0.5));
  }

  private snip(at: Vector3): void {
    this.sing(this.snips, at, 0.88, 0.95 + Math.random() * 0.1);
  }

  private lampDown(at: Vector3, volume: number): void {
    this.sing(this.dying, at, 0.9 * volume, 0.92 + Math.random() * 0.16);
  }

  private sing(voices: StaticSound[], at: Vector3, volume: number, rate: number): void {
    const voice = voices.shift();
    if (!voice) return;
    voices.push(voice);
    voice.spatial.position = at.clone();
    voice.spatial.update();
    voice.volume = volume;
    voice.playbackRate = rate;
    voice.play();
  }

  /** The morning: the shops stay as they are. */
  stop(): void {
    this.cancel();
  }
}
