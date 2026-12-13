import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { loadCachedGlb, realiseInstances } from "@/core/areaLoader";
import type { Game } from "@/core/Game";
import { lampDies, scissorSnip, sewingMachine } from "@/audio/sounds/shopSounds";
import { type Blow, creepingStrings, lightsSlam, scareBlow } from "@/audio/sounds/scareSounds";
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
  BEHIND_AGAIN,
  CREEP,
  type EchoStep,
  EchoWalk,
  GATE_CLUES,
  JUNCTION_LAMP,
  LAMPS,
  REST,
  ROAD_FROM_Z,
  SHOPS,
  STEPS,
  Stalk,
  TAILOR,
  TAILOR_TIMES,
  TAILOR_TOO_NEAR,
  barberInside,
  barberNear,
  barberWatched,
  darkAt,
  darkOrder,
  dyingLamp,
  junctionLamp,
  onVeranda,
  shopAt,
  snipsBetween,
  tailorNear,
  turnedRound,
} from "../data/shopHaunts";
import { HUT_LAMP, HUT_LAMP_FLAME, hauntFlag, type VillageHauntId } from "../data/villageHaunts";
import { keepFaces } from "./LevelParts";
import { LAMP_ONLY, ShadowThrow, inkOf } from "./ShadowThrow";
import { boardPrintMaterial } from "./wetMarks";

/** What gives off light in a shop, by its material: each shop's own copy ends in `_shopN`. */
const SHOP_GLOW = /^M_vroad_(shop_(bulb|fluoro|window_glow)|goods_(dial_glow|led_red|crt_static))/;
const FLAME = new Color3(1, 0.62, 0.28);
/** The barber's oil lamp on the boards, and the lamp behind the tailor's blind. */
const OIL_LAMP = 66;
const BLIND_LAMP = 58;
/** The same oil lamp on the chairs round it, and on the floor. */
const OIL_GLOW = 1.5;
/** Enough for strings, and half the work of making them. */
const SCORE_RATE = 32000;
/** Where the shadow in the barber's chair is when it comes: close to the lamp, and so vast. */
const BARBER_LOOMS = new Vector3(11.84, 0.36, 43.12);
const PRINTS = 16;
/** Seconds a wet print takes to dry off the boards. */
const DRIES = 55;

/**
 * Gives each shop's bulbs, tubes and lit panes a material of their own, so that the shops can go
 * dark one at a time. Before the level is batched: the batcher joins what shares a material.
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

/** The tailor's bamboo blind, on its own: in the level it is one mesh with the front wall. */
const BLIND_MESH = "vroad_shop_7_blind";
export const SHOP_KEPT = [BLIND_MESH];

/** Parts the blind from the wall behind it, so that a light can fall on the one and not the other. */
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
 * The road's empty shops, haunted by nobody you can see (data/shopHaunts.ts): her shadow in the
 * barber's chair, and behind the tailor's blind; her wet feet on the verandas; and the lamps going
 * out, once Sora has the gate's last number.
 */
export class ShopHaunts {
  /** Can Sora see this point now? (VillageHorrorDirector.sees) `open`: with no wall between. */
  sees: (point: Vector3, open?: boolean, cone?: number) => boolean = () => true;
  /** Something has just struck. */
  onScare: () => void = () => {};
  /** The barber's radio is knocking out its number: nothing may be laid over that. */
  knocking: () => boolean = () => false;

  private figure: MocapFigure | null = null;
  private barberThrow: ShadowThrow | null = null;
  private barberGlow: PointLight | null = null;
  private barberFlame: AbstractMesh | null = null;
  private tailorThrow: ShadowThrow | null = null;
  private playing: Scenelet | null = null;
  private time = 0;
  private readonly forward = new Vector3();

  /** 0–1 for each shop's electric lamps: put out for good, and sunk for a while. */
  private readonly alight = SHOPS.map(() => 1);
  private readonly sunk = SHOPS.map(() => 1);
  private junction = 1;
  private readonly lamps: { name: string; shop: number }[] = [];
  private readonly glows: { material: PBRMaterial; shop: number; base: Color3 }[] = [];
  private lampsKey = "";

  private oilLamp = 1;
  private lastScare = -Infinity;
  private cluesFor = 0;

  private echo = new EchoWalk();
  private readonly trail: Vector3[] = [];
  private readonly walked = new Vector3();
  private readonly prints: Mesh[] = [];
  private printAge: number[] = [];
  private printed = 0;
  private stepsOver = false;
  private behindAgain = 0;

  private readonly snips: StaticSound[] = [];
  private readonly dying: StaticSound[] = [];
  private readonly slams: StaticSound[] = [];
  private readonly blows = new Map<Blow, StaticSound>();
  private strings: StaticSound | null = null;
  private sewing: StaticSound | null = null;
  private readonly unlisten: () => void;

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
    private readonly sound: VillageAudio | null,
  ) {
    this.unlisten = game.bus.on("player:step", ({ surface }) => this.stepped(surface));
    game.scene.onDisposeObservable.addOnce(() => this.unlisten());
  }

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
    this.lightBarber(scene, figure);
    this.lightTailor(scene, figure);
    this.makePrints(scene);
    this.loadSounds();
    if (this.done("shopLamps")) {
      this.alight.fill(0);
      this.applyLamps();
    }
  }

  /** Everything that is first seen in the middle of a scene, seen once while loading. */
  prepareWarm(): () => void {
    for (const p of this.prints) p.setEnabled(true);
    this.figure?.setEnabled(true);
    this.barberThrow?.move();
    this.tailorThrow?.move();
    return () => {
      for (const p of this.prints) p.setEnabled(false);
      this.figure?.setEnabled(false);
      this.barberThrow?.still();
      this.tailorThrow?.still();
    };
  }

  /** One of them has hold of her. (Scissors in an empty shop, a machine down the road: not yet.) */
  get active(): boolean {
    return (
      !!this.playing?.awake() || this.behindAgain > 0 || (this.echo.following && !this.stepsOver)
    );
  }

  // ------------------------------------------------------------------ the night

  /** `paused`: she is in a book or the satchel, and nothing goes on without her. */
  update(dt: number, paused = false): void {
    this.time += dt;
    const feet = this.game.player.feet;
    this.game.camera.getDirectionToRef(Vector3.Forward(), this.forward);
    const here = feet.z > ROAD_FROM_Z - 14;
    if (this.playing && !paused && this.playing.run(dt)) this.leave();
    this.walk(dt, feet);
    this.dryPrints(dt);
    // The tube she was dimming comes back by itself.
    if (this.playing?.id !== "barberShadow") this.sunk[5] = Math.min(1, this.sunk[5] + dt / 1.2);
    this.applyLamps();
    if (this.barberThrow) {
      const oil = this.oilLamp * this.alight[5];
      const flame = 0.93 + 0.05 * Math.sin(this.time * 7.9) + 0.03 * Math.sin(this.time * 13.7);
      this.barberThrow.light.intensity = here ? OIL_LAMP * oil * flame : 0;
      if (this.barberGlow) this.barberGlow.intensity = here ? OIL_GLOW * oil * flame : 0;
      this.barberFlame?.setEnabled(oil > 0.04);
    }
  }

  /** Whatever belongs to where Sora is goes on there. */
  begin(dt: number): void {
    const feet = this.game.player.feet;
    if (!this.figure || this.playing?.awake() || feet.z < ROAD_FROM_Z) return;
    const flags = this.game.flags;
    const clues = GATE_CLUES.filter((id) => flags.get(id, false)).length;
    const rest = this.time - this.lastScare;

    if (
      clues === GATE_CLUES.length &&
      !this.done("shopLamps") &&
      !flags.get("ep1.puzzle.gate.open", false)
    ) {
      this.cluesFor = this.knocking() ? 0 : this.cluesFor + dt;
      if (this.cluesFor >= LAMPS.wait && rest >= REST.lamps && !this.active) {
        this.play(this.lampsOut(feet));
        return;
      }
    }
    if (this.active) return;
    // (With the road dark, its lamp is out too, and there is nothing to throw a shadow.)
    if (!this.done("barberShadow") && this.alight[5] === 1 && barberNear(feet)) {
      if (this.playing?.id !== "barberShadow") this.play(this.barber());
    } else if (
      !this.playing &&
      !this.done("tailorShadow") &&
      this.alight[7] === 1 &&
      clues >= 1 &&
      rest >= REST.tailor &&
      tailorNear(feet)
    )
      this.play(this.tailor());
  }

  /** The steps may fall in behind her now. */
  private get stepsReady(): boolean {
    return (
      !this.playing?.awake() &&
      this.playing?.id !== "barberShadow" &&
      this.time - this.lastScare >= REST.steps
    );
  }

  /** A cutscene, the seal, the morning: whatever is going on has stopped. */
  cancel(): void {
    this.leave();
    this.behindAgain = 0;
    if (this.echo.following) this.stepsOver = true;
  }

  /** Development review: plays one now. */
  stage(id: Place): void {
    this.cancel();
    this.alight.fill(1);
    this.play(
      id === "barberShadow"
        ? this.barber()
        : id === "tailorShadow"
          ? this.tailor()
          : this.lampsOut(this.game.player.feet),
    );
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

  /** It has struck: it has happened, and will not again. */
  private scared(id: VillageHauntId): void {
    this.game.flags.set(hauntFlag(id), true);
    this.lastScare = this.time;
    this.onScare();
  }

  // ------------------------------------------------------------------ the barber

  /**
   * The snip of scissors from an empty shop as Sora comes up to it, the tube failing. On the bare
   * boards the oil lamp throws the shadow of the chair, and of the woman who is not in it, a lock of
   * her hair held out before her. Looked at, or the radio touched, she stops, and her face comes
   * round over her own shoulder. Then it is up to Sora (Stalk): go on looking, or go nearer, and the
   * shadow comes; turn away, or step off the boards, and the lamp is out and the scissors are at her
   * ear. Gone by without a look, nothing has happened.
   */
  private barber(): Scenelet {
    const figure = this.figure!;
    const thrown = this.barberThrow!;
    const T = BARBER_TIMES;
    const notice = new Notice(T.notice, Infinity);
    const stalk = new Stalk();
    const hand = BARBER.seat.add(new Vector3(0, 1.1, -0.25));
    figure.root.position.copyFrom(BARBER.seat);
    figure.root.rotation.set(0, BARBER.yaw, 0);
    figure.setEnabled(true);
    figure.pose("cut", 0);
    thrown.move();
    let cut = 0;
    let since = 0;
    let within = 0;
    let heed = -1;
    let gone = -1;
    let loom = -1;
    // How long after the lamp goes out: her gasp, and the scissors.
    let gasp = 0.25;
    let ear = 0.95;
    const out = () => {
      gone = 0;
      this.lampDown(this.lampAt, 0.55);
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
          // The tube is going, so that only the oil lamp is left to see by.
          const low = easeBetween(0, 2.6, (since += dt));
          this.sunk[5] = 1 - low * (0.82 + 0.1 * (1 - gutter(since, 3)));
        }
        if (heed < 0) {
          const before = cut;
          cut += dt;
          if (snipsBetween(before, cut) && !this.knocking()) this.snip(hand);
          figure.pose("cut", cut);
          if (
            notice.step(dt, looking) ||
            (barberInside(feet) && (this.knocking() || within > T.lingers))
          ) {
            heed = 0;
            // The scissors have stopped, and the night with them.
            this.sound?.triggerVacuum(T.turned + T.stare + 3, 0.04);
            if (!this.knocking()) this.creep(true, 1, T.turned);
            return false;
          }
          return !barberNear(feet);
        }
        if (gone < 0) {
          heed += dt;
          const turn = T.from + T.pace * heed;
          figure.blend("cut", cut, "heed", turn, easeBetween(0, 0.4, heed), true, false);
          if (loom < 0) {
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
            this.sound?.triggerVacuum(3, 0.04);
            this.blow("blade", 1);
            if (does === "comes") loom = 0;
            else {
              gasp = 0.5;
              ear = 0.02;
              out();
            }
            return false;
          }
          loom += dt;
          // Out of the chair and at the lamp: what was on the wall is the wall.
          Vector3.LerpToRef(
            BARBER.seat,
            BARBER_LOOMS,
            easeBetween(0, 0.13, loom),
            figure.root.position,
          );
          if (loom > T.looms) out();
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
        // In the dark, at her ear: the scissors.
        const eye = this.game.camera.globalPosition;
        if (was <= gasp && now > gasp) this.sound?.play("soraGasp", eye, 1);
        if (was <= ear && now > ear) {
          this.sing(this.snips, this.atEar(0.28), 1.5, 0.86);
          this.sound?.playNearEar("preayBreath", eye, this.forward, 1, 0.5, 0.7, 0.9);
        }
        const back = now - T.dark;
        if (back > 0) {
          this.oilLamp = easeBetween(0, T.back, back);
          this.sunk[5] = Math.max(this.sunk[5], easeBetween(0.3, T.back, back));
        }
        return back >= T.back;
      },
      drop: () => {
        this.creep(false);
        this.oilLamp = 1;
        if (figure.root.isEnabled()) {
          figure.setEnabled(false);
          thrown.still();
        }
      },
    };
  }
  private readonly lampAt = BARBER.lamp.add(new Vector3(0, BARBER.flame, 0));

  // ------------------------------------------------------------------ the tailor

  /**
   * A treadle machine at work down the road, and a lamp behind the tailor's bamboo blind: the
   * shadow of a woman bent over her sewing. Under the blind the porch is plainly empty. Looked at,
   * the machine stops dead, and her head comes up and round to the blind; looked away from, the
   * machine starts again. Looked at for long enough, or come near, she is at the blind.
   */
  private tailor(): Scenelet {
    const figure = this.figure!;
    const thrown = this.tailorThrow!;
    const T = TAILOR_TIMES;
    let notice = new Notice(T.notice, Infinity);
    figure.root.position.copyFrom(this.sewsAt);
    figure.root.rotation.set(0, Math.PI / 2, 0);
    figure.setEnabled(true);
    figure.pose("sew", 0);
    thrown.move();
    let sew = 0;
    let lift = -1;
    let bent = 1;
    let unseen = 0;
    let gone = -1;
    let level = 0;
    let loom = -1;
    const run = () => {
      if (!this.sewing) return;
      this.sewing.stop();
      this.sewing.volume = 0;
      this.sewing.play();
    };
    const hush = () => {
      if (!this.sewing) return;
      this.sewing.volume = 0;
      this.sewing.stop();
    };
    run();
    return {
      id: "tailorShadow",
      awake: () => lift >= 0,
      run: (dt) => {
        const feet = this.game.player.feet;
        const near = Vector3.Distance(feet, TAILOR.blind);
        // (The ditch has a wall that only feet can feel.)
        const looking = near < 17 && this.sees(TAILOR.blind, true);
        const here = tailorNear(feet, true);
        const flame = 0.94 + 0.04 * Math.sin(this.time * 6.1) + 0.03 * Math.sin(this.time * 11.3);
        const shine = () => {
          thrown.light.intensity = BLIND_LAMP * easeBetween(0, 1, level) * flame;
        };
        if (gone >= 0) {
          gone += dt;
          level = dyingLamp((gone / T.out) * LAMPS.dies);
          shine();
          return gone >= T.out;
        }
        if (loom >= 0) {
          loom += dt;
          Vector3.LerpToRef(
            this.sewsAt,
            this.sewsLooms,
            easeBetween(0, 0.14, loom),
            figure.root.position,
          );
          shine();
          if (loom > T.looms) {
            gone = 0;
            this.lampDown(TAILOR.machine, 0.5);
            this.sound?.play("soraGasp", this.game.camera.globalPosition, 0.9);
          }
          return false;
        }
        // Out of earshot it fades, and has not happened.
        level = Math.max(0, Math.min(1, level + (here ? dt / T.rise : -dt / 0.8)));
        shine();
        const strike = () => {
          hush();
          this.creep(false);
          lift = Math.max(0, lift);
          loom = 0;
          this.scared("tailorShadow");
          this.sound?.triggerVacuum(2.2, 0.05);
          this.blow("iron", 0.95);
        };
        if (lift < 0) {
          sew += dt;
          bent = Math.min(1, bent + dt / 0.5);
          if (bent < 1) figure.blend("sew", sew, "lift", T.from, 1 - easeBetween(0, 1, bent), true);
          else figure.pose("sew", sew);
          if (this.sewing) this.sewing.volume = level;
          if (near < TAILOR_TOO_NEAR && looking) strike();
          else if (notice.step(dt, looking && level > 0.5)) {
            // Not run down: stopped, between two stitches.
            lift = unseen = 0;
            hush();
            this.sound?.play("lockClick", TAILOR.machine, 0.8, 0.8);
            this.sound?.triggerVacuum(T.turned + T.stare + 1, 0.05);
            this.creep(true, 1.1, T.turned);
          }
          return !here && level <= 0;
        }
        lift += dt;
        bent = 0;
        const raised = T.from + T.pace * lift;
        figure.blend("sew", sew, "lift", raised, easeBetween(0, 0.3, lift), true, false);
        unseen = looking ? 0 : unseen + dt;
        if (unseen > T.away || !here) {
          lift = -1;
          this.creep(false);
          notice = new Notice(T.again, Infinity);
          run();
          return false;
        }
        if (looking && (near < TAILOR_TOO_NEAR || lift >= T.turned + T.stare)) strike();
        return false;
      },
      drop: () => {
        hush();
        this.creep(false);
        thrown.light.intensity = 0;
        figure.setEnabled(false);
        thrown.still();
      },
    };
  }

  // ------------------------------------------------------------------ the lamps

  /** The last number is found, and the road puts out its lights, one shop after another, towards her. */
  private lampsOut(feet: Vector3): Scenelet {
    const order = darkOrder(feet);
    const last = darkAt(order.length - 1);
    const heard = new Set<number>();
    let t = 0;
    let crept = false;
    let struck = 0;
    this.scared("shopLamps");
    this.sound?.triggerVacuum(last + LAMPS.junction + 1, 0.06);
    return {
      id: "shopLamps",
      awake: () => true,
      run: (dt) => {
        t += dt;
        order.forEach((shop, i) => {
          const at = t - darkAt(i);
          this.alight[shop] = dyingLamp(at);
          if (at < 0 || heard.has(shop)) return;
          heard.add(shop);
          const where = SHOPS[shop];
          const at3 = new Vector3(where.x, where.y + 2.4, where.z);
          this.lampDown(at3, 0.7);
          // Each one harder than the last.
          this.sing(this.slams, at3, 0.75 + (0.6 * i) / (order.length - 1), 1 - 0.02 * i);
        });
        if (!crept && t > last - CREEP) {
          crept = true;
          this.creep(true);
        }
        // The gate's sinks with the last of them, holds, goes out: and comes back.
        const j = t - last - LAMPS.dies;
        this.junction = j < 0 ? 1 : junctionLamp(j);
        const eye = this.game.camera.globalPosition;
        if (struck === 0 && j > LAMPS.holds) {
          struck = 1;
          this.scared("shopLamps");
          this.blow("dark", 1);
        }
        if (struck === 1 && j > LAMPS.holds + 0.4) {
          struck = 2;
          this.sound?.play("soraGasp", eye, 1);
          this.sound?.playNearEar("preayBreath", eye, this.forward, -1, 0.5, 0.75, 0.9);
        }
        return j >= LAMPS.junction;
      },
      drop: () => {
        this.creep(false);
        this.alight.fill(0);
        this.junction = 1;
        this.applyLamps();
      },
    };
  }

  private bindLamps(scene: Scene): void {
    for (const light of this.lights.flames) {
      if (light.position.z < ROAD_FROM_Z || light.name === JUNCTION_LAMP) continue;
      if (!light.name.startsWith("vroad_")) continue;
      this.lamps.push({ name: light.name, shop: shopAt(light.position) });
    }
    for (const material of scene.materials) {
      const shop = /_shop(\d)$/.exec(material.name);
      if (!shop || !(material instanceof PBRMaterial) || !SHOP_GLOW.test(material.name)) continue;
      this.glows.push({ material, shop: Number(shop[1]), base: material.emissiveColor.clone() });
    }
  }

  private applyLamps(): void {
    const levels = this.alight.map((a, i) => a * this.sunk[i]);
    const key = `${levels.map((l) => l.toFixed(3)).join()},${this.junction.toFixed(3)}`;
    if (key === this.lampsKey) return;
    this.lampsKey = key;
    for (const { name, shop } of this.lamps) this.lights.setPractical(name, levels[shop]);
    this.lights.setPractical(JUNCTION_LAMP, this.junction);
    for (const { material, shop, base } of this.glows)
      base.scaleToRef(levels[shop], material.emissiveColor);
  }

  // ------------------------------------------------------------------ the steps

  private stepped(surface: string): void {
    if (this.stepsOver || this.done("shopSteps")) return;
    const feet = this.game.player.feet;
    if (surface !== "teak" || !onVeranda(feet)) {
      // Off the boards: one more falls on them behind her, and that is all.
      if (this.echo.echoed > 1) {
        this.fall("extra", feet);
        this.stepsDone();
      } else if (this.echo.following) this.echo = new EchoWalk();
      return;
    }
    if (this.playing?.awake() || this.game.cutscene) return;
    this.echo.step(this.stepsReady);
  }

  private walk(dt: number, feet: Vector3): void {
    if (this.behindAgain > 0) {
      this.behindAgain -= dt;
      if (this.behindAgain <= 0 && !this.game.cutscene) {
        // Nobody; nobody; and then at the back of her neck.
        const eye = this.game.camera.globalPosition;
        const back = eye.subtract(new Vector3(this.forward.x, 0.1, this.forward.z).scale(0.45));
        this.blow("stab", 0.8);
        this.sound?.play("preayBreath", back, 1.1, 1.06);
        this.sound?.play("wetHeel", back.add(new Vector3(0, -1.4, 0)), 1.2, 0.88);
      }
    }
    const last = this.trail.at(-1);
    if (!last || Vector3.DistanceSquared(last, feet) > 0.01) {
      if (last) {
        this.walked.x += (feet.x - last.x - this.walked.x) * 0.3;
        this.walked.z += (feet.z - last.z - this.walked.z) * 0.3;
      }
      this.trail.push(feet.clone());
      if (this.trail.length > 60) this.trail.shift();
    }
    if (this.stepsOver) return;
    const fell = this.echo.update(dt);
    if (fell) this.fall(fell, feet);
    if (!this.echo.following) return;
    if (this.echo.left && this.echo.echoed < 2) {
      // One step, under her own: she cannot have noticed. Another time.
      this.echo = new EchoWalk();
      return;
    }
    const turned = this.echo.echoed > 1 && turnedRound(this.forward, this.walked);
    if (this.echo.done || this.echo.left || !onVeranda(feet) || turned) {
      // Nobody there. The boards are wet.
      this.stepsDone();
      if (turned) {
        this.behindAgain = BEHIND_AGAIN;
        this.sound?.triggerVacuum(BEHIND_AGAIN + 1.2, 0.04);
      }
    }
  }

  private stepsDone(): void {
    this.stepsOver = true;
    this.scared("shopSteps");
  }

  /** One of the others' steps. */
  private fall(step: EchoStep, feet: Vector3): void {
    const at = this.behind(feet, step === "with" ? STEPS.behind : STEPS.nearer);
    // The last one is not hers to explain: nearer, and heavier.
    this.sound?.play("wetHeel", at, step === "with" ? 0.62 : 1, 0.92 + Math.random() * 0.12);
    if (step === "extra") this.sound?.play("woodCreak", at, 0.5, 0.95);
    this.print(at);
    // The rain draws back, so that they can be heard at all.
    this.sound?.triggerVacuum(1.6, 0.3);
  }

  /** The place `metres` back along the way she came. */
  private behind(feet: Vector3, metres: number): Vector3 {
    let left = metres;
    let from = feet;
    for (let i = this.trail.length - 1; i >= 0; i--) {
      const to = this.trail[i];
      const d = Vector3.Distance(from, to);
      if (d >= left && d > 1e-4) return Vector3.Lerp(from, to, left / d);
      left -= d;
      from = to;
    }
    return from.clone();
  }

  private makePrints(scene: Scene): void {
    const material = boardPrintMaterial(scene, "M_shop_wet_footprint");
    for (let i = 0; i < PRINTS; i++) {
      const print = CreateGround(`shop_wet_footprint_${i}`, { width: 0.16, height: 0.3 }, scene);
      print.material = material;
      print.isPickable = false;
      print.setEnabled(false);
      this.prints.push(print);
    }
    this.printAge = this.prints.map(() => DRIES);
  }

  /** A wet bare foot's mark on the boards, left and right in turn, going her way. */
  private print(at: Vector3): void {
    const i = this.printed % PRINTS;
    const print = this.prints[i];
    if (!print) return;
    const side = this.printed % 2 ? 1 : -1;
    const yaw = Math.atan2(this.walked.x, this.walked.z);
    print.position.set(
      at.x + Math.cos(yaw) * 0.09 * side,
      at.y + 0.012,
      at.z - Math.sin(yaw) * 0.09 * side,
    );
    print.rotation.y = yaw + side * 0.1;
    print.scaling.x = side;
    print.visibility = 1;
    print.setEnabled(true);
    this.printAge[i] = 0;
    this.printed++;
  }

  private dryPrints(dt: number): void {
    for (const [i, print] of this.prints.entries()) {
      if (!print.isEnabled()) continue;
      this.printAge[i] += dt;
      print.visibility = 1 - easeBetween(DRIES * 0.3, DRIES, this.printAge[i]);
      if (this.printAge[i] >= DRIES) print.setEnabled(false);
    }
  }

  // ------------------------------------------------------------- lamps and shadows

  /** Her stool, as the blind has it: high enough that the whole of her is on it (there is no stool). */
  private readonly sewsAt = new Vector3(TAILOR.blind.x - 0.22, 1.14, TAILOR.blind.z - 0.9);

  /** And when she comes at the blind: nearer the lamp, her face the whole of it. */
  private readonly sewsLooms = new Vector3(TAILOR.blind.x - 0.1, 1.03, TAILOR.blind.z - 2.35);

  private lightBarber(scene: Scene, figure: MocapFigure): void {
    for (const name of ["hut_lamp_body", "hut_lamp_glass", HUT_LAMP_FLAME]) {
      const mesh = scene.getMeshByName(name);
      const copy = mesh?.clone(name.replace("hut", "barber"), null);
      if (!copy) continue;
      copy.unfreezeWorldMatrix();
      copy.doNotSyncBoundingInfo = false;
      if (name === HUT_LAMP_FLAME) this.barberFlame = copy;
      copy.position.addInPlace(BARBER.lamp.subtract(HUT_LAMP));
      copy.isPickable = false;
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
        angle: 1.35,
        range: 8,
        colour: FLAME,
      },
      onto: [...(wall ? [wall] : []), ...this.piecesAt(scene, BARBER.wall, /^M_vroad_shop_posts/)],
      casts: things,
      // Past the chair it stands in.
      nearest: 0.75,
      farthest: 3.2,
      soft: 10,
    });
    for (const mesh of figure.meshes) this.barberThrow.admit(mesh);

    // On the chairs themselves, the counter and the floor, it only glows.
    const glow = new PointLight("barber_oil_glow", this.lampAt.add(new Vector3(0, 0.1, 0)), scene);
    glow.diffuse = FLAME.clone();
    glow.specular = FLAME.scale(0.25);
    glow.range = 3.4;
    glow.intensity = 0;
    glow.shadowEnabled = false;
    glow.renderPriority = 1.5;
    glow.includedOnlyMeshes = [
      ...things,
      ...this.piecesAt(scene, BARBER.seat, /^M_vroad_(shop_deck|goods_)/),
    ];
    this.barberGlow = glow;
  }

  private lightTailor(scene: Scene, figure: MocapFigure): void {
    const { blind, width, height } = TAILOR;
    // Behind the blind, and out in front of it: the same cone, met in the middle.
    const reach = 1.25;
    const inside = 4;
    const outside = 2.2;
    // Only the blind lets it through.
    const frame: AbstractMesh[] = [];
    for (const [w, h, x, y] of [
      [4, 3, 0, height / 2 + 1.5],
      [4, 3, 0, -height / 2 - 1.5],
      [2, 4, width / 2 + 1, 0],
      [2, 4, -width / 2 - 1, 0],
    ]) {
      const side = CreatePlane("tailor_blind_frame", { width: w, height: h }, scene);
      side.position.set(blind.x + x, blind.y + y, blind.z - 0.02);
      side.material = inkOf(scene);
      side.layerMask = LAMP_ONLY;
      side.isPickable = false;
      frame.push(side);
    }
    this.tailorThrow = new ShadowThrow(scene, "tailor_blind_lamp", {
      lamp: {
        at: blind.add(new Vector3(0, 0, outside)),
        towards: blind,
        angle: 2 * Math.atan(reach / outside),
        range: 4,
        colour: FLAME,
      },
      eye: {
        at: blind.add(new Vector3(0, 0, -inside)),
        towards: blind,
        angle: 2 * Math.atan(reach / inside),
      },
      onto: scene.meshes.filter((m) => m.name === BLIND_MESH),
      casts: frame,
      nearest: 1.5,
      farthest: inside + 0.4,
      soft: 12,
      mirrored: true,
    });
    for (const mesh of figure.meshes) this.tailorThrow.admit(mesh);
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
        minDistance: 1.6,
        maxDistance: 18,
        volume: 0.8,
      }).then((s) => this.snips.push(s));
    void make("tailor_sewing", sewingMachine(rate, seededRandom(29)), TAILOR.machine, {
      minDistance: 3.2,
      maxDistance: 34,
      volume: 0,
      loop: true,
    }).then((s) => (this.sewing = s));
    for (let i = 0; i < 3; i++)
      void make(`shop_lamp_dies_${i}`, lampDies(rate, seededRandom(11 + i)), SHOPS[0], {
        minDistance: 5,
        maxDistance: 60,
        volume: 0.9,
      }).then((s) => this.dying.push(s));
    for (let i = 0; i < 3; i++)
      void make(`shop_lights_slam_${i}`, lightsSlam(rate, seededRandom(41 + i)), SHOPS[0], {
        minDistance: 9,
        maxDistance: 90,
        volume: 1,
      }).then((s) => this.slams.push(s));
    // One at a time, with the loading screen let through between them.
    void (async () => {
      const score = (name: string, sides: Float32Array[]) =>
        audio.sound(name, audio.buffer(sides, SCORE_RATE), "threat", 1);
      this.strings = await score(
        "shop_creep",
        creepingStrings(SCORE_RATE, seededRandom(57), CREEP),
      );
      for (const [i, kind] of (["blade", "iron", "dark", "stab"] as const).entries())
        this.blows.set(
          kind,
          await score(`shop_blow_${kind}`, scareBlow(SCORE_RATE, seededRandom(61 + i), kind)),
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
    this.strings.volume = 0.62;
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
    this.sing(this.snips, at, 0.8, 0.95 + Math.random() * 0.1);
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
    this.stepsOver = true;
    for (const p of this.prints) p.setEnabled(false);
  }
}
