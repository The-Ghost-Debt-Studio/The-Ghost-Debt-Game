import type { Scene } from "@babylonjs/core/scene";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { loadCachedGlb, realiseInstances } from "@/core/areaLoader";
import { MocapFigure } from "@/shared/entities/MocapFigure";
import { approach, easeBetween, Spring } from "@/shared/motion/spring";
import { PREAY_CLIPS } from "../data/preayClips";
import { wearWhiteGhostLook } from "./whiteGhostLook";

/** Her unhurried gliding pace (m/s), kept aligned with the corridor & hunt brains. */
export const PREAY_WALK_SPEED = PREAY_CLIPS.walk.speed;
/** Her hurried gliding pace (m/s) when chasing under the house. */
export const PREAY_HURRY_SPEED = PREAY_CLIPS.hurry.speed;
/** Height of her eyes above her bare feet (m), matching Studio's 1.72 m white-dress stature. */
export const PREAY_EYE_HEIGHT = 1.62;

const GHOST_SCALE = 1.06; // 1.62 m authored height * 1.06 ≈ 1.72 m (same as StudioGhost)
const GAIT_EASE = 0.42;
/** The fastest she turns round (radians/s), carried along or standing. */
const TURN_MOVING = 7;
const TURN_STANDING = 2;
/** Seconds she takes to gather speed. */
const LAUNCH = 0.16;
/** Metres over which she slows to a stop. */
const BRAKE = 1.4;
/** How near she passes a place she does not stop at (m). */
const PASSED = 0.7;
/** How far her body may swing wide of the brain that leads her, rounding a corner (m). */
const CORNER = 0.22;
/** When a lasting shudder takes hold of her (s), over and over: it comes in fits. */
const FITS = [0, 2.3, 5.6, 7.4];
const FITS_ROUND = 10.1;
const MAX_RATE = 1.65;
export const PREAY_TOP_SPEED = PREAY_HURRY_SPEED * MAX_RATE;

/** Range (m) within which her cold aura chills & flickers Sora's kerosene lamp. */
export const PREAY_AURA_RANGE = 8.5;

const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));

/** 0–1: how hard she shudders `t` seconds after she appears; never a constant buzz. */
export function shudderAt(t: number): number {
  const at = t % FITS_ROUND;
  const since = at - FITS.reduce((last, fit) => (fit <= at ? fit : last), 0);
  return 0.08 + 0.92 * easeBetween(0, 0.07, since) * (1 - easeBetween(0.3, 0.8, since));
}

const wrap = (a: number) => {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
};

export interface PreayHorrorState {
  /** Subtle sideways head tilt in radians (e.g. 0.25–0.45 for eerie curiosity). */
  neckTilt?: number;
  /** Extra yaw twist (radians; enables slow over-shoulder glances). */
  overShoulder?: number;
  /** 0–1 forward lean / hunch. */
  hunch?: number;
  /** 0–1: how hard she shudders, in fits that come and go. */
  twitch?: number;
  /** Unused legacy field kept for type compatibility. */
  eyeGlint?: number;
}

/**
 * The Village's White-Dress Apparition — the exact same woman from Sora's studio and the
 * monsoon taxi ride (`white_ghost.glb`, 205k tris with her hair, rigged with CMU stillness & grief clips).
 *
 * She never breaks her silhouette with stiff leg cycling: standing still she breathes and
 * turns her pale head naturally toward Sora; moving, she levitates a hand's breadth off the
 * floor and glides. Nothing about her starts or stops at once: she turns, leans, rises and
 * looks round on springs, and her dress and limp arms hang back from the way she is carried,
 * then swing past and settle when she stops.
 */
export class Preay {
  readonly figure: MocapFigure;
  /** Called periodically as she glides past floorboards/mud for subtle spatial dread cues. */
  onStep: ((at: Vector3) => void) | null = null;
  /** The ground height under `(x, z)`, where the scene knows it. */
  ground: ((x: number, z: number) => number) | null = null;
  /** Legacy clip selector kept for call-site compatibility (mapped onto `stand` / `grieve`). */
  gaitClip: "walk" | "carry" = "walk";

  private readonly turn = new Spring(8);
  private wantYaw = 0;
  private gait = 0;
  private speed = 0;
  private walkTime = 0;
  private hurryTime = 0;
  private hurry = 0;
  private standTime = 0;
  private poseTime = 0;
  private lookAt: Vector3 | null = null;
  private readonly look = new Spring(5);
  private readonly gazeYaw = new Spring(8);
  private readonly gazePitch = new Spring(8);
  private readonly gazePoint = new Vector3();
  /** Her head going round ahead of her body when she has nobody to watch. */
  private readonly lead = new Spring(6);
  private readonly last = new Vector3();
  private placed = false;
  /** Just placed: she takes up her pose at once, rather than being seen to move into it. */
  private fresh = true;
  private override: { clip: "stand" | "grieve"; time: number; loop: boolean } | null = null;
  private held = { clip: "stand" as "stand" | "grieve", time: 0, loop: true };
  private readonly hold = new Spring(5);

  // How she is carried: her own velocity (m/s, world), and all that hangs back from it
  private readonly drift = new Vector3();
  private readonly carried = new Vector3();
  private launch = 0;
  private flying = false;
  private floatBoost = 0;
  private readonly hover = new Spring(6);
  private readonly leanPitch = new Spring(6, 0.8);
  private readonly leanRoll = new Spring(6, 0.8);
  private readonly dressBack = new Spring(6.5, 0.42);
  private readonly dressRight = new Spring(6.5, 0.42);
  private readonly armsBack = new Spring(5, 0.38);
  private readonly armsRight = new Spring(5, 0.38);
  private readonly hairBack = new Spring(7.5, 0.3);
  private readonly hairRight = new Spring(7.5, 0.3);

  // Organic posture & horror distortion targets
  private readonly neckTilt = new Spring(5);
  private neckTiltTarget = 0;
  private readonly overShoulder = new Spring(5);
  private overShoulderTarget = 0;
  private readonly hunch = new Spring(5);
  private hunchTarget = 0;
  private twitch = 0;
  private shudder = 0;
  private shudderTime = 0;
  private isSilhouette = false;

  /** Loads the unified white-dress ghost asset once for a scene (shared with Studio & Driving). */
  static async load(scene: Scene): Promise<AssetContainer> {
    const url = `${import.meta.env.BASE_URL}assets/ep1/white_ghost.glb`;
    const asset = await loadCachedGlb(url, scene, "ep1_white_ghost");
    realiseInstances(asset);
    asset.removeAllFromScene();
    for (const material of asset.materials) {
      if (material instanceof PBRMaterial) material.maxSimultaneousLights = 8;
    }
    scene.onDisposeObservable.addOnce(() => asset.dispose());
    return asset;
  }

  constructor(asset: AssetContainer, name: string, standOffset = 0) {
    this.figure = new MocapFigure(asset, name);
    this.figure.root.scaling.setAll(GHOST_SCALE);
    this.standTime = this.poseTime = standOffset;
    this.figure.pose("stand", standOffset);
    this.setupHorrorLook(name);
  }

  private setupHorrorLook(name: string): void {
    for (const mesh of this.figure.meshes) {
      if (!(mesh.material instanceof PBRMaterial)) continue;
      const mat = mesh.material.clone(`${name}_${mesh.material.name}_village`);
      wearWhiteGhostLook(mat);
      mesh.material = mat;
    }
  }

  get root(): TransformNode {
    return this.figure.root;
  }

  get position(): Vector3 {
    return this.figure.root.position;
  }

  get heading(): number {
    return this.turn.value;
  }

  /** Sets procedural posture targets (subtle eerie neck tilt, over-shoulder glance, hunch, shudder). */
  setHorror(state: PreayHorrorState): void {
    if (state.neckTilt !== undefined) this.neckTiltTarget = state.neckTilt;
    if (state.overShoulder !== undefined) this.overShoulderTarget = state.overShoulder;
    if (state.hunch !== undefined) this.hunchTarget = state.hunch;
    if (state.twitch !== undefined) this.twitch = Math.max(0, Math.min(1, state.twitch));
  }

  /** Places her instantaneously in a still apparition posture (Studio/Driving style). */
  strobePose(at: Vector3, yaw: number, neckTilt: number, clip?: string, clipTime = 0): void {
    this.place(at, yaw);
    this.neckTiltTarget = neckTilt;
    this.overShoulderTarget = 0;
    if (clip) this.perform(clip, clipTime, true);
    this.setEnabled(true);
    this.standStill(0);
  }

  /** 0–1 cold presence aura felt by Sora's lantern when the ghost is enabled and nearby. */
  proximityChill(eye: Vector3): number {
    if (!this.isEnabled() || this.isSilhouette) return 0;
    const d = Vector3.Distance(this.position, eye);
    if (d >= PREAY_AURA_RANGE) return 0;
    const t = 1 - d / PREAY_AURA_RANGE;
    return t * t;
  }

  /** Shows her as a flat dark silhouette (shadow projection). */
  silhouette(alpha: number): void {
    this.isSilhouette = true;
    const scene = this.figure.root.getScene();
    const ink = new StandardMaterial(`${this.figure.root.name}_silhouette`, scene);
    ink.disableLighting = true;
    ink.diffuseColor = Color3.Black();
    ink.emissiveColor = Color3.Black();
    ink.specularColor = Color3.Black();
    ink.alpha = alpha;
    ink.backFaceCulling = false;
    for (const mesh of this.figure.meshes) {
      mesh.material = ink;
      mesh.receiveShadows = false;
    }
  }

  /** Puts her somewhere, facing `yaw` (radians; 0 faces +Z), standing still. */
  place(at: Vector3, yaw: number): void {
    this.figure.root.position.copyFrom(at);
    this.last.copyFrom(at);
    this.turn.set(yaw);
    this.wantYaw = yaw;
    this.gait = 0;
    this.speed = 0;
    this.launch = 0;
    this.flying = false;
    this.floatBoost = 0;
    this.shudderTime = 0;
    this.drift.setAll(0);
    for (const spring of [
      this.hover,
      this.leanPitch,
      this.leanRoll,
      this.dressBack,
      this.dressRight,
      this.armsBack,
      this.armsRight,
      this.hairBack,
      this.hairRight,
      this.lead,
    ])
      spring.set(0);
    this.fresh = true;
    this.placed = true;
    this.override = null;
  }

  /** Turns her (over time) to face a point. */
  face(point: Vector3): void {
    const p = this.figure.root.position;
    if (Math.hypot(point.x - p.x, point.z - p.z) > 0.05)
      this.wantYaw = Math.atan2(point.x - p.x, point.z - p.z);
  }

  /** Her head turns naturally to watch a world point (or relaxes with null). */
  watch(point: Vector3 | null): void {
    this.lookAt = point ? (this.lookAt ?? new Vector3()).copyFrom(point) : null;
  }

  /** Holds a stillness clip (`stand` or `grieve`) until `release()`. */
  perform(clip: string, time: number, loop = true): void {
    const mapped: "stand" | "grieve" = clip === "grieve" || clip === "comb" ? "grieve" : "stand";
    this.override = { clip: mapped, time, loop };
  }

  release(): void {
    this.override = null;
  }

  /**
   * Follows a point moved by a brain (HallwayWalker / UnderHouseHunt), smoothly hovering off
   * the floor with natural inertia lean, subtle banking, and organic breathing.
   */
  follow(dt: number, at: Vector3, direction?: Vector3, move = true): void {
    const p = this.figure.root.position;
    if (!this.placed || Math.hypot(at.x - this.last.x, at.z - this.last.z) > 1.8) {
      this.place(move ? at : Vector3.Zero(), this.turn.value);
      this.last.copyFrom(at);
    }
    const dx = at.x - this.last.x;
    const dz = at.z - this.last.z;
    const moved = Math.hypot(dx, dz);
    if (dt > 0) {
      const pace = Math.min(moved / dt, 14) / Math.max(moved, 1e-6);
      this.carry(dx * pace, dz * pace, approach(9, dt));
    }
    this.last.copyFrom(at);
    if (direction && Math.hypot(direction.x, direction.z) > 1e-4)
      this.wantYaw = Math.atan2(direction.x, direction.z);
    else if (moved > 1e-4) this.wantYaw = Math.atan2(dx, dz);
    if (this.fresh) {
      this.turn.set(this.wantYaw);
      this.carried.copyFrom(at);
    }
    if (move) p.copyFrom(at);
    else {
      // The brain turns corners on the spot; she is swept round them.
      const c = this.carried;
      if (dt > 0) Vector3.LerpToRef(c, at, approach(16, dt), c);
      p.set(
        clamp(c.x - at.x, -CORNER, CORNER),
        clamp(c.y - at.y, -CORNER, CORNER),
        clamp(c.z - at.z, -CORNER, CORNER),
      );
    }

    if (this.speed > PREAY_WALK_SPEED * 1.15) this.hunchTarget = Math.max(this.hunchTarget, 0.05);
    this.step(dt, this.speed > 0.12, !move);
  }

  /**
   * Glides toward `target` at `speed` m/s (hovering above the ground/floor like Driving's
   * white-dress apparition), gathering speed and slowing to a stop there; with `through` she
   * sweeps on past it at full speed instead. Returns true once she reaches `target`.
   */
  glideTowards(
    dt: number,
    target: Vector3,
    speed: number,
    faceAt?: Vector3,
    through = false,
  ): boolean {
    const p = this.figure.root.position;
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const left = Math.hypot(dx, dz);
    if (left < 0.08) {
      this.standStill(dt);
      return true;
    }
    if (faceAt) {
      this.face(faceAt);
      this.watch(faceAt);
    } else {
      this.wantYaw = Math.atan2(dx, dz);
    }
    this.launch = Math.min(1, this.launch + dt / LAUNCH);
    const brake = through ? 1 : Math.max(0.12, Math.min(1, left / BRAKE));
    const goal = (speed * brake * easeBetween(0, 1, this.launch)) / left;
    if (dt > 0) this.carry(dx * goal, dz * goal, approach(16, dt));
    this.floatBoost = Math.min(1, this.speed / 4.5);
    this.flying = true;
    if (!through && this.speed * dt >= left) {
      p.x = target.x;
      p.z = target.z;
    } else {
      p.x += this.drift.x * dt;
      p.z += this.drift.z * dt;
    }
    this.settleHeight(dt, target.y);
    this.last.copyFrom(p);
    this.step(dt, true, false);
    return through && Math.hypot(target.x - p.x, target.z - p.z) < PASSED;
  }

  /** Glides toward `target` at a scaled pace (keeps compatibility with legacy callers). */
  walkTowards(dt: number, target: Vector3, pace = 1): boolean {
    return this.glideTowards(dt, target, Math.max(0.8, pace * 4.5));
  }

  /** Stands in place breathing naturally, smoothly tracking Sora when watched. */
  standStill(dt: number): void {
    const p = this.figure.root.position;
    if (dt > 0) {
      this.carry(0, 0, approach(18, dt));
      // Out of a glide, she drifts the last hand's breadth and comes down to the floor.
      if (this.flying) {
        p.x += this.drift.x * dt;
        p.z += this.drift.z * dt;
        if (this.ground) this.settleHeight(dt, p.y);
      }
      this.floatBoost += (0 - this.floatBoost) * approach(6, dt);
      if (this.speed < 0.3) this.launch = 0;
    }
    this.last.copyFrom(p);
    this.step(dt, false, false, dt <= 0);
  }

  setPresence(value: number): void {
    const v = Math.max(0, Math.min(1, value));
    for (const mesh of this.figure.meshes) mesh.visibility = v;
    this.setEnabled(v > 0.01);
  }

  setEnabled(on: boolean): void {
    this.figure.setEnabled(on);
  }

  isEnabled(): boolean {
    return this.figure.root.isEnabled();
  }

  dispose(): void {
    this.figure.dispose();
  }

  /** Eases her velocity towards `(vx, vz)`. */
  private carry(vx: number, vz: number, share: number): void {
    this.drift.x += (vx - this.drift.x) * share;
    this.drift.z += (vz - this.drift.z) * share;
    this.speed = Math.hypot(this.drift.x, this.drift.z);
  }

  private settleHeight(dt: number, fallback: number): void {
    const p = this.figure.root.position;
    const floor = this.ground ? this.ground(p.x, p.z) : fallback;
    if (dt > 0) p.y += (floor + this.computeHoverOffset() - p.y) * approach(12, dt);
  }

  private computeHoverOffset(): number {
    const bob =
      0.022 * Math.sin(this.standTime * 1.85) + 0.01 * Math.sin(this.standTime * 3.1 + 0.9);
    return Math.max(0, this.hover.value) * (1 + bob / 0.15);
  }

  /**
   * Turns her gaze to `lookAt`, as a bearing from her own body: her head swings round, and when
   * what she watches passes behind her it does not flick from one shoulder to the other.
   */
  private aimGaze(dt: number, settle: boolean): void {
    const head = this.figure.headNode?.getAbsolutePosition();
    if (!head) return;
    const target = this.lookAt;
    if (target) {
      const dx = target.x - head.x;
      const dz = target.z - head.z;
      const flat = Math.hypot(dx, dz);
      if (flat > 0.05) {
        let yaw = wrap(Math.atan2(dx, dz) - this.turn.value);
        if (!settle && Math.abs(yaw) > 2.2 && yaw * this.gazeYaw.value < 0)
          yaw = Math.sign(this.gazeYaw.value) * Math.abs(yaw);
        yaw = clamp(yaw, -1.35, 1.35);
        const pitch = clamp(Math.atan2(target.y - head.y, flat), -0.6, 0.6);
        if (settle) {
          this.gazeYaw.set(yaw);
          this.gazePitch.set(pitch);
        } else {
          this.gazeYaw.step(yaw, dt);
          this.gazePitch.step(pitch, dt);
        }
      }
    }
    if (settle) this.look.set(target ? 1 : 0);
    else this.look.step(target ? 1 : 0, dt);
    const weight = clamp(this.look.value, 0, 1);
    if (weight < 0.01) return;
    const yaw = this.turn.value + this.gazeYaw.value;
    this.gazePoint.set(
      head.x + Math.sin(yaw) * 4,
      head.y + Math.tan(this.gazePitch.value) * 4,
      head.z + Math.cos(yaw) * 4,
    );
    this.figure.lookAt(this.gazePoint, weight * 0.96, 1.45);
  }

  private step(dt: number, movingNow = false, relativeRoot = false, settle = false): void {
    settle ||= this.fresh;
    this.fresh = false;
    const moving = this.speed > 0.08 || movingNow;
    const gaitGoal = moving ? 1 : 0;
    this.gait +=
      Math.sign(gaitGoal - this.gait) * Math.min(Math.abs(gaitGoal - this.gait), dt / GAIT_EASE);

    const left = wrap(this.wantYaw - this.turn.value);
    this.turn.step(
      this.turn.value + left,
      dt,
      moving ? 8 : 3.6,
      moving ? TURN_MOVING : TURN_STANDING,
    );
    const yaw = this.turn.value;

    // Off the floor a hand's breadth only while actively gliding (0 when standing still)
    this.hover.step(moving ? 0.13 + Math.min(0.06, this.speed * 0.008) : 0, dt);

    // The way she is carried, against the way she faces: she leans into it, and all that is
    // loose on her hangs back from it.
    const ahead = this.drift.x * Math.sin(yaw) + this.drift.z * Math.cos(yaw);
    const aside = this.drift.x * Math.cos(yaw) - this.drift.z * Math.sin(yaw);
    const bank = moving ? this.turn.velocity * 0.012 : 0;
    this.leanPitch.step(clamp(ahead * 0.014, -0.06, 0.1), dt);
    this.leanRoll.step(clamp(-aside * 0.012 - bank, -0.1, 0.1), dt);
    this.dressBack.step(clamp(ahead * 0.045, -0.16, 0.34), dt);
    this.dressRight.step(clamp(-aside * 0.04, -0.3, 0.3), dt);
    this.armsBack.step(clamp(ahead * 0.035, -0.14, 0.26), dt);
    this.armsRight.step(clamp(-aside * 0.025, -0.2, 0.2), dt);
    // Her hair lags her head as it comes round, too; it has her chest behind it, so it swings
    // freely only from side to side.
    const swing = this.turn.velocity + this.gazeYaw.velocity;
    this.hairBack.step(clamp(ahead * 0.01, -0.06, 0.05), dt);
    this.hairRight.step(clamp(-aside * 0.03 - swing * 0.05, -0.17, 0.17), dt);

    const low = PREAY_WALK_SPEED * 1.25;
    const high = PREAY_HURRY_SPEED * 1.25;
    const hurryGoal = Math.max(0, Math.min(1, (this.speed - low) / (high - low)));
    this.hurry +=
      Math.sign(hurryGoal - this.hurry) *
      Math.min(Math.abs(hurryGoal - this.hurry), dt / GAIT_EASE);

    const before = this.walkTime;
    const beforeHurry = this.hurryTime;
    const cadence = moving ? Math.min(MAX_RATE, Math.max(0.4, this.speed / PREAY_WALK_SPEED)) : 0;
    this.walkTime += dt * cadence;
    this.hurryTime += dt * Math.max(0.5, Math.min(MAX_RATE, this.speed / PREAY_HURRY_SPEED));
    this.standTime += dt;
    // Carried fast she is all but still; her own movement slows down and picks up again.
    this.poseTime += dt * (1 - 0.75 * Math.min(1, this.speed / 4.5));

    for (const [spring, goal] of [
      [this.neckTilt, this.neckTiltTarget],
      [this.overShoulder, this.overShoulderTarget],
      [this.hunch, this.hunchTarget],
      [this.hold, this.override ? 1 : 0],
    ] as const) {
      if (settle) spring.set(goal);
      else spring.step(goal, dt);
    }
    this.lead.step(this.lookAt ? 0 : clamp(left * 0.45, -0.5, 0.5), dt);
    this.shudderTime += dt;
    this.shudder += (this.twitch * shudderAt(this.shudderTime) - this.shudder) * approach(30, dt);

    const root = this.figure.root;
    // When parented to a brain-driven wrapper (`WalkerModels`/`HuntModels`), apply smooth vertical hover locally
    if (relativeRoot) root.position.y += this.computeHoverOffset();
    root.rotationQuaternion = null;
    root.rotation.set(this.leanPitch.value, yaw, this.leanRoll.value);

    // Standing (CMU mocap), and into whatever she has been told to hold and back out of it
    if (this.override) Object.assign(this.held, this.override);
    else this.held.time += dt;
    const { clip, time, loop } = this.held;
    this.figure.blend("stand", this.poseTime, clip, time, this.hold.value, true, loop);
    this.figure.trail({
      dressBack: this.dressBack.value,
      dressRight: this.dressRight.value,
      armsBack: this.armsBack.value,
      armsRight: this.armsRight.value,
      hairBack: this.hairBack.value,
      hairRight: this.hairRight.value + 0.014 * Math.sin(this.standTime * 1.3 + 0.5),
      aloft: clamp(this.hover.value / 0.15, 0, 1),
      ripple: 0.035 * Math.min(1, this.speed / 5),
      time: this.standTime,
    });
    root.computeWorldMatrix(true);

    this.aimGaze(dt, settle);

    this.figure.distortHorror({
      neckRoll: this.neckTilt.value,
      neckYaw: this.overShoulder.value + this.lead.value,
      hunch: clamp(this.hunch.value, 0, 1),
      twitch: this.shudder,
      walkBlend: this.floatBoost * 0.5,
      time: this.standTime,
    });

    if (this.onStep && this.gait > 0.45 && this.floatBoost < 0.5) {
      if (this.hurry > 0.5) this.strikes("hurry", beforeHurry, this.hurryTime);
      else this.strikes("walk", before, this.walkTime);
    }
  }

  private strikes(clip: "walk" | "hurry", from: number, to: number): void {
    const cycle = PREAY_CLIPS[clip].seconds;
    const a = ((from % cycle) + cycle) % cycle;
    const span = to - from;
    for (const s of PREAY_CLIPS[clip].strikes) {
      let d = s - a;
      if (d < 0) d += cycle;
      if (d <= span) {
        const p = this.figure.root.getAbsolutePosition();
        this.onStep?.(new Vector3(p.x, p.y + 0.05, p.z));
      }
    }
  }
}
