import type { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import "@babylonjs/core/Particles/particleSystemComponent";
import type { Area } from "@/core/areaLoader";
import { seededRandom } from "@/audio/synth";
import { TENT_FLAME_MESH } from "../data/arrival";
import { HALL } from "../data/funeral";
import type { Draught } from "../data/draught";
import { villageBrandTextureUrl } from "../village/VillageBrandLibrary";
import { FuneralFirePot } from "./FuneralFirePot";

/**
 * The candle and lamp flames that waver: the funeral's (under the house; its many
 * candles drawn as one instanced mesh, below), the hall altar's lamp, the rooms' candles.
 */
const FLAMES = new RegExp(
  `${TENT_FLAME_MESH.source}|^hall_altar_lamp_flame$|^house_flame_[\\d_]+$|^(neakta|spirit)_flame_\\d+$`,
);
/** The funeral's candle flames under the house: about seventy, drawn in one call. */
const FUNERAL_CANDLE = /^fu_flame_\d+$/;

/** One flame of an instanced set: where it stands and how it moves. */
interface Wick {
  /** Its own world matrix relative to the set's mesh (the set draws it there). */
  base: Matrix;
  /** The foot of the flame, in world space: it wavers about it. */
  foot: Vector3;
  phase: number;
  rate: number;
  gust: number;
}

interface Flame {
  mesh: AbstractMesh;
  base: Vector3;
  turn: Quaternion;
  phase: number;
  rate: number;
  /** The flame's foot in world space (where the draught is measured). */
  foot: Vector3;
  /** How hard Sora's draught bends it now (eased, 0-1). */
  gust: number;
  /** World to the flame's own axes (its lean is turned in them). */
  inv: Quaternion;
}

/**
 * The hall Sok lies in, alive in its small way (the user, Nov 19, 2026: "make the house
 * feel scary and pressure the smoke of incense and light of candle should be animate").
 *
 * - Every flame wavers on its wick: it stretches and shrinks, narrows as it rises and
 *   leans with the draught, never two in step.
 * - Under the ceiling the smoke has nowhere to go: it gathers in a slow, low haze that
 *   turns over above Sora's head, thickest in the corners the lamps don't reach.
 *
 * The sticks' own smoke is VillageIncense's; the four corner pots burning down (Vigil.ts) dims
 * all of this with the room's lights (`level`, VillageLights.tentLevel).
 */
export class FuneralRoom {
  private readonly flames: Flame[] = [];
  /** The funeral's candles, one thin-instanced mesh, and each wick's flame. */
  private candles: Mesh | null = null;
  private readonly wicks: Wick[] = [];
  private wickMatrices: Float32Array | null = null;
  private prevWickMatrices: Float32Array | null = null;
  private sourceWorld = Matrix.Identity();
  private sourceInverse = Matrix.Identity();
  private readonly haze: ParticleSystem;
  private readonly hazeBaseRate: number;
  private readonly hallCentre: Vector3;
  private readonly texture: Texture;
  private readonly firePot: FuneralFirePot;
  private time = 0;

  constructor(
    scene: Scene,
    area: Area,
    low: boolean,
    firePotBase?: Vector3 | null,
    firePot?: Mesh | null,
  ) {
    const random = seededRandom(6242801);
    this.instanceCandles(area, random);
    for (const mesh of area.container.meshes) {
      if (!FLAMES.test(mesh.name) || mesh === this.candles) continue;
      // Waver from the wick: the pivot at the bottom of the flame, not its middle.
      mesh.computeWorldMatrix(true);
      const box = mesh.getBoundingInfo().boundingBox;
      const middle = box.centerWorld.clone();
      mesh.setPivotPoint(
        new Vector3(
          (box.minimum.x + box.maximum.x) / 2,
          box.minimum.y,
          (box.minimum.z + box.maximum.z) / 2,
        ),
      );
      const turn = mesh.rotationQuaternion?.clone() ?? Quaternion.FromEulerVector(mesh.rotation);
      mesh.rotationQuaternion = turn.clone();
      mesh.computeWorldMatrix(true);
      // A pivot isn't scaled with its mesh, and these flames are scaled down to a fiftieth:
      // unless it is put back, the flame drops a metre below its wick.
      middle.subtractInPlace(mesh.getBoundingInfo().boundingBox.centerWorld);
      if (mesh.parent) {
        const into = mesh.parent.getWorldMatrix().clone().invert();
        Vector3.TransformNormalToRef(middle, into, middle);
      }
      mesh.position.addInPlace(middle);
      mesh.computeWorldMatrix(true);
      const world = mesh.getBoundingInfo().boundingBox;
      this.flames.push({
        mesh,
        base: mesh.scaling.clone(),
        turn,
        phase: random() * 100,
        rate: 0.8 + random() * 0.5,
        foot: new Vector3(world.centerWorld.x, world.minimumWorld.y, world.centerWorld.z),
        gust: 0,
        inv: (mesh.absoluteRotationQuaternion ?? Quaternion.Identity()).clone().conjugate(),
      });
    }

    this.texture = wisp(scene);
    this.hallCentre = new Vector3(
      (HALL.minX + HALL.maxX) / 2,
      HALL.floor + 1.2,
      (HALL.minZ + HALL.maxZ) / 2,
    );
    this.hazeBaseRate = low ? 1.2 : 2.5;
    this.haze = this.ceilingHaze(scene, low);
    this.firePot = new FuneralFirePot(scene, this.texture, firePotBase, low, firePot);
  }

  /** The smoke that has risen and spread under the ceiling, turning over slowly. */
  private ceilingHaze(scene: Scene, low: boolean): ParticleSystem {
    const ps = new ParticleSystem("hall_incense_haze", low ? 20 : 36, scene);
    ps.particleTexture = this.texture;
    // Under the floor joists (2.32 m up), thickest just below them, as the previews'
    // haze was (rising from the ground to 2.3 m).
    const centre = new Vector3(
      (HALL.minX + HALL.maxX) / 2,
      HALL.floor + 1.75,
      (HALL.minZ + HALL.maxZ) / 2,
    );
    ps.emitter = centre;
    const hx = (HALL.maxX - HALL.minX) / 2 - 0.6,
      hz = (HALL.maxZ - HALL.minZ) / 2 - 0.8;
    ps.minEmitBox.set(-hx, -0.55, -hz);
    ps.maxEmitBox.set(hx, 0.3, hz);
    ps.direction1 = new Vector3(-0.3, -0.04, -0.3);
    ps.direction2 = new Vector3(0.3, 0.05, 0.3);
    ps.minEmitPower = 0.02;
    ps.maxEmitPower = 0.07;
    ps.minLifeTime = 16;
    ps.maxLifeTime = 26;
    ps.minSize = 1.3;
    ps.maxSize = 2.6;
    ps.addSizeGradient(0, 0.9);
    ps.addSizeGradient(1, 2.4);
    ps.minAngularSpeed = -0.08;
    ps.maxAngularSpeed = 0.08;
    ps.minInitialRotation = 0;
    ps.maxInitialRotation = Math.PI * 2;
    ps.addColorGradient(0, new Color4(0.2, 0.16, 0.13, 0));
    ps.addColorGradient(0.25, new Color4(0.2, 0.16, 0.13, 0.07));
    ps.addColorGradient(0.75, new Color4(0.18, 0.15, 0.12, 0.055));
    ps.addColorGradient(1, new Color4(0.18, 0.15, 0.12, 0));
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.emitRate = low ? 1.2 : 3;
    ps.preWarmCycles = 600;
    ps.preWarmStepOffset = 10;
    ps.start();
    return ps;
  }

  /**
   * The funeral's candles as one mesh: the first flame draws all of them as thin
   * instances, each at its own wick; the others go (and leave the area's list, so the
   * story's snuffing and relighting find the one that remains).
   */
  private instanceCandles(area: Area, random: () => number): void {
    const meshes = area.container.meshes.filter(
      (m): m is Mesh => FUNERAL_CANDLE.test(m.name) && "thinInstanceSetBuffer" in m,
    );
    if (meshes.length < 2) return;
    const source = meshes[0];
    for (const m of meshes) m.computeWorldMatrix(true);
    const inverse = source.getWorldMatrix().clone().invert();
    for (const m of meshes) {
      const box = m.getBoundingInfo().boundingBox;
      this.wicks.push({
        base: m.getWorldMatrix().multiply(inverse),
        foot: new Vector3(box.centerWorld.x, box.minimumWorld.y, box.centerWorld.z),
        phase: random() * 100,
        rate: 0.8 + random() * 0.5,
        gust: 0,
      });
    }
    this.wickMatrices = new Float32Array(16 * this.wicks.length);
    this.wicks.forEach((w, i) => w.base.copyToArray(this.wickMatrices!, i * 16));
    this.prevWickMatrices = new Float32Array(this.wickMatrices);
    source.thinInstanceSetBuffer("matrix", this.wickMatrices, 16, false);
    source.thinInstanceSetBuffer("previousMatrix", this.prevWickMatrices, 16, false);
    source.thinInstanceRefreshBoundingInfo(false);
    this.sourceWorld = source.getWorldMatrix().clone();
    this.sourceInverse = inverse;
    for (const m of meshes.slice(1)) {
      area.container.meshes.splice(area.container.meshes.indexOf(m), 1);
      m.dispose(false, false);
    }
    this.candles = source;
  }

  private readonly wickA = new Matrix();
  private readonly wickB = new Matrix();
  private readonly wickTurn = new Quaternion();
  private readonly wickScale = new Vector3();

  /** Each candle wavers on its wick as the hall's flames do, out of step with the rest. */
  private updateCandles(t: number, dt: number, draught: Draught | null): void {
    const buffer = this.wickMatrices;
    if (!this.candles || !buffer || !this.candles.isEnabled()) return;
    if (this.prevWickMatrices) {
      this.prevWickMatrices.set(buffer);
      this.candles.thinInstanceBufferUpdated("previousMatrix");
    }
    const a = this.wickA,
      b = this.wickB;
    this.wicks.forEach((w, i) => {
      const p = w.phase,
        r = w.rate;
      w.gust = ease(w.gust, draught ? draught.at(w.foot.x, w.foot.y, w.foot.z) : 0, dt);
      const g = w.gust;
      const swell = 0.5 * Math.sin(t * 2.1 * r + p) + 0.3 * Math.sin(t * 4.7 * r + p * 1.7);
      const tremor = (0.12 + 0.5 * g) * Math.sin(t * 23 * r + p * 3.1) * Math.sin(t * 7.3 + p);
      const gutter = Math.max(0, Math.sin(t * 0.37 * r + p * 0.5) - 0.92) * 6 + 1.4 * g;
      const stretch = Math.max(0.35, 1 + 0.16 * swell + tremor - 0.35 * gutter);
      this.wickScale.set(1 - 0.07 * swell, stretch, 1 - 0.07 * swell);
      lean(t, r, p, gutter, g, draught, w.foot, null, this.wickTurn);
      // About the foot, in world axes: base, then shift to the foot, turn and stretch, back.
      Matrix.ComposeToRef(this.wickScale, this.wickTurn, Vector3.ZeroReadOnly, a);
      Matrix.TranslationToRef(-w.foot.x, -w.foot.y, -w.foot.z, b);
      b.multiplyToRef(a, a);
      a.addTranslationFromFloats(w.foot.x, w.foot.y, w.foot.z);
      // The instance matrices are relative to the source mesh: world_i * inverse(source).
      // The wavering is applied in world space before that.
      w.base.multiplyToRef(this.sourceWorld, b);
      b.multiplyToRef(a, b);
      b.multiplyToRef(this.sourceInverse, b);
      b.copyToArray(buffer, i * 16);
    });
    this.candles.thinInstanceBufferUpdated("matrix");
  }

  private readonly leanTurn = new Quaternion();

  /**
   * `level` is the room's light (1 full, falling as the corner incense burns down);
   * `draught` the air Sora stirs: flames near her lean away and gutter, smoke near her is
   * pushed aside.
   */
  update(
    dt: number,
    level: number,
    draught: Draught | null = null,
    eye?: Vector3,
    hangingLevel = 1,
  ): void {
    this.time += dt;
    const t = this.time;
    this.firePot.update(dt, level, hangingLevel, draught, eye);
    const hallDistSq = eye ? Vector3.DistanceSquared(eye, this.hallCentre) : 0;
    const nearHall = !eye || (hallDistSq < 28 * 28 && eye.y <= 3.2);
    if (nearHall) this.updateCandles(t, dt, draught);
    for (const f of this.flames) {
      if (!f.mesh.isEnabled()) continue;
      if (eye && Vector3.DistanceSquared(eye, f.foot) > 26 * 26) continue;
      const p = f.phase,
        r = f.rate;
      f.gust = ease(f.gust, draught ? draught.at(f.foot.x, f.foot.y, f.foot.z) : 0, dt);
      const g = f.gust;
      // Two slow swells, a quick tremor and, now and then, a gutter; all of it harder in
      // the draught Sora makes passing it.
      const swell = 0.5 * Math.sin(t * 2.1 * r + p) + 0.3 * Math.sin(t * 4.7 * r + p * 1.7);
      const tremor = (0.12 + 0.5 * g) * Math.sin(t * 23 * r + p * 3.1) * Math.sin(t * 7.3 + p);
      const gutter = Math.max(0, Math.sin(t * 0.37 * r + p * 0.5) - 0.92) * 6 + 1.4 * g;
      const stretch = 1 + 0.16 * swell + tremor - 0.35 * gutter;
      f.mesh.scaling.set(
        f.base.x * (1 - 0.07 * swell),
        f.base.y * Math.max(0.35, stretch),
        f.base.z * (1 - 0.07 * swell),
      );
      // The draught from the door and the windows leans it this way and that.
      lean(t, r, p, gutter, g, draught, f.foot, f.inv, this.leanTurn);
      f.turn.multiplyToRef(this.leanTurn, f.mesh.rotationQuaternion!);
    }
    const hazeNear = !eye || (hallDistSq < 24 * 24 && eye.y <= 3.2);
    this.haze.emitRate = hazeNear ? this.hazeBaseRate : 0;
    if (!hazeNear && this.haze.isStarted() && this.haze.getActiveCount() === 0) {
      this.haze.stop();
    } else if (hazeNear && !this.haze.isStarted()) {
      this.haze.start();
    }
  }

  dispose(): void {
    this.firePot.dispose();
    this.haze.dispose();
    this.texture.dispose();
  }
}

/** Eases a gust in quickly and lets it die away slowly (a flame steadies after a draught). */
function ease(current: number, target: number, dt: number): number {
  const k = target > current ? Math.min(1, dt * 9) : Math.min(1, dt * 1.6);
  return current + (target - current) * k;
}

/**
 * A flame's lean: the room's slow draught, its gutter, and Sora's gust bending it away
 * from her along the way she pushes the air (a turn about the axis across that push).
 */
function lean(
  t: number,
  r: number,
  p: number,
  gutter: number,
  gust: number,
  draught: Draught | null,
  foot: Vector3,
  inv: Quaternion | null,
  out: Quaternion,
): void {
  Quaternion.RotationYawPitchRollToRef(
    0,
    0.04 * Math.sin(t * 1.1 * r + p * 2.3),
    0.06 * Math.sin(t * 1.3 * r + p) + 0.1 * gutter,
    out,
  );
  if (!draught || gust < 0.01) return;
  const push = draught.push(foot.x, foot.z);
  const angle = gust * (0.55 + 0.15 * Math.sin(t * 17 * r + p));
  // Tipping the flame's up (+y) toward the push: about the axis up x push.
  AXIS.set(push.z, 0, -push.x);
  if (inv) AXIS.rotateByQuaternionToRef(inv, AXIS);
  Quaternion.RotationAxisToRef(AXIS, angle, GUST);
  GUST.multiplyToRef(out, out);
}

const AXIS = new Vector3();
const GUST = new Quaternion();

/** A torn, curdled puff of smoke (tools/build-funeral-textures.mjs). */
export function wisp(scene: Scene): Texture {
  const texture = new Texture(villageBrandTextureUrl("fu_puff_bc"), scene);
  texture.hasAlpha = true;
  return texture;
}
