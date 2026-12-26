import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { Game } from "@/core/Game";
import { gutter } from "@/shared/motion/flicker";
import { easeBetween } from "@/shared/motion/spring";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import {
  BROWNOUT_DURATION,
  GATE_CLUES,
  JUNCTION_LAMP,
  ROAD_FROM_Z,
  SHOPS,
  SURGE_DIES,
  blackoutShopAt,
  brownoutLevel,
  darkOrder,
  shopAt,
  surgingLamp,
} from "../data/shopHaunts";
import { hauntFlag, type VillageHauntId } from "../data/villageHaunts";

/** What gives off light in a shop, by its material: each shop's own copy ends in `_shopN`. */
const SHOP_GLOW =
  /^M_vroad_(shop_(bulb|fluoro|window_glow|win_glow|noodle_glow|crt)|goods_(dial_glow|led_red|crt_static))/;

/**
 * Gives each shop's bulbs, tubes and lit panes a material of their own, so every roadside shop
 * can arc-surge and black out independently during the village road electricity failure.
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

interface Scenelet {
  id: Place;
  /** Runs it on; true once it is over. */
  run(dt: number): boolean;
  /** Puts everything back, now. */
  drop(): void;
  /** It has started and controls the road lamps until it ends. */
  awake(): boolean;
}
type Place = "shopLamps";

/**
 * Roadside village electricity failure (all individual shop haunts removed — only the rolling
 * street power outage and echoing unseen scream remain):
 * 1. Sudden village-wide voltage brownout stutter across all shops + junction streetlamp.
 * 2. All 8 roadside shops surge and snap dark one by one from farthest toward Sora with loud
 *    spatial electrical breaker/ballast power-cut SFX.
 * 3. The overhead junction pole transformer trips into pitch darkness, snuffing Sora's lamp.
 * 4. Out of the empty pitch dark erupts the echoing ghostly scream & Khmer curse.
 * 5. Once the echoing scream fades, only the gate streetlamp weakly sputters back on.
 */
export class ShopHaunts {
  /** Something has just struck. */
  onScare: () => void = () => {};
  /** The rolling roadside electricity failure has just started (hush dogs, clear ambience). */
  onRoadBlackoutStart: () => void = () => {};
  /** Total road pitch-darkness reached: fire the echoing unseen horror scream & curse SFX. */
  onRoadBlackoutScream: () => void = () => {};
  /** The barber's radio is knocking out its number: wait until it finishes before blacking out. */
  knocking: () => boolean = () => false;

  private playing: Scenelet | null = null;
  private roadWalkDist = 0;
  private readonly lastRoadFeet = new Vector3(NaN, NaN, NaN);

  /** 0–1 for each shop's electric lamps, plus the lane junction lamp by the gate. */
  private readonly sunk = SHOPS.map(() => 1);
  private junctionLevel = 1;
  private junctionPos = new Vector3(4.3, 3.6, 46.5);
  private readonly lamps: { name: string; shop: number }[] = [];
  private readonly glows: { material: PBRMaterial; shop: number; base: Color3 }[] = [];
  private readonly junctionGlows: { material: PBRMaterial; base: Color3 }[] = [];
  private lampsKey = "";

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
    private readonly sound: VillageAudio | null,
  ) {}

  load(): Promise<void> {
    this.bindLamps(this.game.scene);
    if (this.done("shopLamps")) {
      this.sunk.fill(0);
      this.applyLamps();
    }
    return Promise.resolve();
  }

  /** No runtime shop shadow rigs remain to warm up. */
  prepareWarm(): () => void {
    return () => {};
  }

  /** True while the rolling road blackout & scream sequence is playing. */
  get active(): boolean {
    return !!this.playing?.awake();
  }

  // ------------------------------------------------------------------ the night

  /** `paused`: she is in a book or the satchel, and nothing goes on without her. */
  update(dt: number, paused = false): void {
    const feet = this.game.player.feet;
    if (!paused && feet.z >= ROAD_FROM_Z && !this.game.flags.get("ep1.puzzle.gate.open", false)) {
      if (Number.isFinite(this.lastRoadFeet.x)) {
        const step = Math.hypot(feet.x - this.lastRoadFeet.x, feet.z - this.lastRoadFeet.z);
        if (step < 4) this.roadWalkDist += step;
      }
      this.lastRoadFeet.copyFrom(feet);
    }
    if (this.playing && !paused && this.playing.run(dt)) this.leave();
    this.applyLamps();
  }

  /** Runs the pre-gate rolling road electricity blackout + echoing scream sequence. */
  begin(_dt: number): void {
    const feet = this.game.player.feet;
    if (this.playing?.awake() || feet.z < ROAD_FROM_Z) return;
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
    }
  }

  /** A cutscene, the seal, the morning: whatever is going on has stopped. */
  cancel(): void {
    this.leave();
  }

  /** Development review: stages the rolling road blackout now. */
  stage(id: Place): void {
    this.cancel();
    if (id === "shopLamps") this.play(this.roadBlackout());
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

  private scared(id: VillageHauntId): void {
    this.game.flags.set(hauntFlag(id), true);
    this.onScare();
  }

  // ------------------------------------------------------------------ the road blackout

  private roadBlackout(): Scenelet {
    const order = darkOrder(this.game.player.feet);
    const struck = new Array<boolean>(order.length).fill(false);
    const jolted = new Array<boolean>(order.length).fill(false);
    const lastShopOut = blackoutShopAt(order.length - 1) + SURGE_DIES + 0.1;
    const lampSnuffAt = lastShopOut + 0.32;
    // Let the pole-transformer cutout settle into dead silent darkness before the echoing scream!
    const screamAt = lastShopOut + 2.05;
    const junctionBackStart = screamAt + 7.25;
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
            const nearProgress = i / Math.max(1, order.length - 1);
            this.sound?.play(
              "powerCut",
              at,
              0.52 + 0.34 * nearProgress,
              0.94 + Math.random() * 0.12,
            );
          }
          if (!jolted[i] && i >= order.length - 3 && t - start >= 0.21) {
            jolted[i] = true;
            const nearRank = i - (order.length - 3);
            this.game.player.jolt?.(0.05 + nearRank * 0.035);
          }
          this.sunk[shop] = surgingLamp(t - start);
        }

        // Beat 2: Overhead junction pole transformer trips cleanly, plunging the whole road into dark.
        if (t >= lastShopOut && !transformerBlown) {
          transformerBlown = true;
          this.sound?.play("transformerDown", this.junctionPos, 0.86, 1.0);
          this.sound?.triggerVacuum(10.5, 0.02);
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

        // Beat 3: In total silent darkness, trigger the echoing horror scream & Khmer curse.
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

  /** Re-syncs roadside shop lamps and blackout state to rolled-back checkpoint flags. */
  resetForRetry(): void {
    this.cancel();
    this.roadWalkDist = 0;
    this.lastRoadFeet.set(NaN, NaN, NaN);
    const out = this.done("shopLamps");
    this.sunk.fill(out ? 0 : 1);
    this.junctionLevel = out ? 0.95 : 1;
    this.lampsKey = "";
    this.applyLamps();
  }

  /** The morning: the shops stay as they are. */
  stop(): void {
    this.cancel();
  }
}
