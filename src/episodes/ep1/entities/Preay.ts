import type { Scene } from "@babylonjs/core/scene";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { loadCachedGlb, realiseInstances } from "@/core/areaLoader";
import { MocapFigure } from "@/shared/entities/MocapFigure";
import { PREAY_CLIPS } from "../data/preayClips";
import { villageBrandTextureUrl } from "../village/VillageBrandLibrary";

/** Her unhurried gliding pace (m/s), kept aligned with the corridor & hunt brains. */
export const PREAY_WALK_SPEED = PREAY_CLIPS.walk.speed;
/** Her hurried gliding pace (m/s) when chasing under the house. */
export const PREAY_HURRY_SPEED = PREAY_CLIPS.hurry.speed;
/** Height of her eyes above her bare feet (m), matching Studio's 1.72 m white-dress stature. */
export const PREAY_EYE_HEIGHT = 1.62;

const GHOST_SCALE = 1.06; // 1.62 m authored height * 1.06 ≈ 1.72 m (same as StudioGhost)
const GAIT_EASE = 0.42;
const TURN_MOVING = 3.6;
const TURN_STANDING = 1.65;
const MAX_RATE = 1.65;
export const PREAY_TOP_SPEED = PREAY_HURRY_SPEED * MAX_RATE;

/** Range (m) within which her cold aura chills & flickers Sora's kerosene lamp. */
export const PREAY_AURA_RANGE = 8.5;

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
  /** 0–1 brief shudder burst. */
  twitch?: number;
  /** Unused legacy field kept for type compatibility. */
  eyeGlint?: number;
}

/**
 * The Village's White-Dress Apparition — the exact same woman from Sora's studio and the
 * monsoon taxi ride (`white_ghost.glb`, 52k tris rigged with CMU stillness & grief clips).
 *
 * She never breaks her silhouette with stiff leg cycling: standing still she breathes and
 * turns her pale head naturally toward Sora; moving, she smoothly levitates a hand's breadth
 * off the floor and glides with physical inertia (leaning subtly forward into fast sweeps
 * and banking smoothly through turns), matching the Studio & Driving horror aesthetic.
 */
export class Preay {
  readonly figure: MocapFigure;
  /** Called periodically as she glides past floorboards/mud for subtle spatial dread cues. */
  onStep: ((at: Vector3) => void) | null = null;
  /** The ground height under `(x, z)`, where the scene knows it. */
  ground: ((x: number, z: number) => number) | null = null;
  /** Legacy clip selector kept for call-site compatibility (mapped onto `stand` / `grieve`). */
  gaitClip: "walk" | "carry" = "walk";

  private yaw = 0;
  private wantYaw = 0;
  private gait = 0;
  private speed = 0;
  private walkTime = 0;
  private hurryTime = 0;
  private hurry = 0;
  private standTime = 0;
  private look = 0;
  private lookAt: Vector3 | null = null;
  private lastLook: Vector3 | null = null;
  private readonly last = new Vector3();
  private placed = false;
  private override: { clip: "stand" | "grieve"; time: number; loop: boolean } | null = null;

  // Smooth levitation & inertia state
  private hoverLift = 0;
  private leanPitch = 0;
  private leanRoll = 0;
  private floatBoost = 0;

  // Organic posture & horror distortion targets
  private neckTilt = 0;
  private neckTiltTarget = 0;
  private overShoulder = 0;
  private overShoulderTarget = 0;
  private hunch = 0;
  private hunchTarget = 0;
  private twitch = 0;
  private twitchTimer = 0;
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
    this.standTime = standOffset;
    this.figure.pose("stand", standOffset);
    this.setupHorrorLook(name);
  }

  private setupHorrorLook(name: string): void {
    // Damp weathered grave-stained ivory shroud & wet dark hair: blends naturally into
    // monsoon darkness (never glowing like a bright cyan sticker) and catches warm lantern
    // specular & rain sheen organically.
    const scene = this.figure.root.getScene();
    const clothBump =
      typeof document !== "undefined"
        ? new Texture(
            villageBrandTextureUrl("aged_cotton_linen_n"),
            scene,
            false,
            true,
            Texture.TRILINEAR_SAMPLINGMODE,
          )
        : null;
    if (clothBump) {
      clothBump.uScale = 3.5;
      clothBump.vScale = 3.5;
      clothBump.level = 0.72;
    }
    for (const mesh of this.figure.meshes) {
      if (!(mesh.material instanceof PBRMaterial)) continue;
      const mat = mesh.material.clone(`${name}_${mesh.material.name}_village`);
      mat.albedoColor = new Color3(0.47, 0.46, 0.42);
      mat.emissiveColor = Color3.Black();
      mat.metallic = 0.01;
      mat.roughness = 0.92;
      mat.environmentIntensity = 0.14;
      mat.enableSpecularAntiAliasing = true;
      mat.maxSimultaneousLights = 8;
      mat.backFaceCulling = true;
      if (clothBump && !mat.bumpTexture) mat.bumpTexture = clothBump;
      // Subtle monsoon dampness catches lantern & lightning highlights on wet hair and dress folds.
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = 0.18;
      mat.clearCoat.roughness = 0.38;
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
    return this.yaw;
  }

  /** Sets procedural posture targets (subtle eerie neck tilt, over-shoulder glance, hunch, shudder). */
  setHorror(state: PreayHorrorState): void {
    if (state.neckTilt !== undefined) this.neckTiltTarget = state.neckTilt;
    if (state.overShoulder !== undefined) this.overShoulderTarget = state.overShoulder;
    if (state.hunch !== undefined) this.hunchTarget = state.hunch;
    if (state.twitch !== undefined) this.twitch = Math.max(0, Math.min(1, state.twitch));
  }

  /** Fires a brief violent head/shoulder shudder lasting `seconds`. */
  triggerTwitch(strength = 1, seconds = 0.3): void {
    this.twitch = Math.max(this.twitch, Math.min(1, strength));
    this.twitchTimer = Math.max(this.twitchTimer, seconds);
  }

  /** Places her instantaneously in a still apparition posture (Studio/Driving style). */
  strobePose(at: Vector3, yaw: number, neckTilt: number, clip?: string, clipTime = 0): void {
    this.place(at, yaw);
    this.neckTilt = this.neckTiltTarget = neckTilt;
    this.overShoulder = this.overShoulderTarget = 0;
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
    this.yaw = this.wantYaw = yaw;
    this.gait = 0;
    this.speed = 0;
    this.hoverLift = 0;
    this.leanPitch = 0;
    this.leanRoll = 0;
    this.floatBoost = 0;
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
      const yaw = !this.placed && direction ? Math.atan2(direction.x, direction.z) : this.yaw;
      this.place(move ? at : Vector3.Zero(), yaw);
      this.last.copyFrom(at);
    }
    const dx = at.x - this.last.x;
    const dz = at.z - this.last.z;
    const moved = Math.hypot(dx, dz);
    const pace = dt > 0 ? Math.min(moved / dt, 14) : 0;
    this.speed += (pace - this.speed) * (1 - Math.exp(-dt * 9));
    if (move) p.copyFrom(at);
    this.last.copyFrom(at);
    if (direction && Math.hypot(direction.x, direction.z) > 1e-4)
      this.wantYaw = Math.atan2(direction.x, direction.z);
    else if (moved > 1e-4) this.wantYaw = Math.atan2(dx, dz);

    if (this.speed > PREAY_WALK_SPEED * 1.15) this.hunchTarget = Math.max(this.hunchTarget, 0.05);
    this.step(dt, this.speed > 0.12, !move);
  }

  /**
   * Glides smoothly and rapidly toward `target` at `speed` m/s (hovering above the ground/floor
   * like Driving's white-dress apparition, with smooth ease-in/out acceleration & natural lean).
   * Returns true once she reaches `target`.
   */
  glideTowards(dt: number, target: Vector3, speed: number, faceAt?: Vector3): boolean {
    const p = this.figure.root.position;
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const left = Math.hypot(dx, dz);
    if (left < 0.08) {
      this.standStill(dt);
      return true;
    }
    const moveYaw = Math.atan2(dx, dz);
    if (faceAt) {
      this.wantYaw = Math.atan2(faceAt.x - p.x, faceAt.z - p.z);
      this.watch(faceAt);
    } else {
      this.wantYaw = moveYaw;
    }
    // Smooth acceleration up to cruising float speed and gentle deceleration near destination
    const brake = Math.min(1, left / 1.4);
    const goal = speed * Math.max(0.22, brake);
    this.speed += (goal - this.speed) * (1 - Math.exp(-dt * 11));
    this.floatBoost = Math.min(1, this.speed / 4.5);
    const step = Math.min(left, this.speed * dt);
    p.x += (dx / left) * step;
    p.z += (dz / left) * step;
    const floor = this.ground ? this.ground(p.x, p.z) : target.y;
    const targetY = floor + this.computeHoverOffset();
    p.y += (targetY - p.y) * (1 - Math.exp(-dt * 12));
    this.last.copyFrom(p);
    this.step(dt, true, false);
    return false;
  }

  /** Glides toward `target` at a scaled pace (keeps compatibility with legacy callers). */
  walkTowards(dt: number, target: Vector3, pace = 1): boolean {
    return this.glideTowards(dt, target, Math.max(0.8, pace * 4.5));
  }

  /** Stands in place breathing naturally, smoothly tracking Sora when watched. */
  standStill(dt: number): void {
    this.speed += (0 - this.speed) * (1 - Math.exp(-dt * 7));
    this.floatBoost += (0 - this.floatBoost) * (1 - Math.exp(-dt * 6));
    this.last.copyFrom(this.figure.root.position);
    this.step(dt, false, false);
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

  private computeHoverOffset(): number {
    const bob =
      0.022 * Math.sin(this.standTime * 1.85) + 0.01 * Math.sin(this.standTime * 3.1 + 0.9);
    return this.hoverLift + (this.hoverLift > 0.02 ? bob * (this.hoverLift / 0.15) : 0);
  }

  private step(dt: number, movingNow = false, relativeRoot = false): void {
    const turn = wrap(this.wantYaw - this.yaw);
    const moving = this.speed > 0.08 || movingNow;
    const gaitGoal = moving ? 1 : 0;
    this.gait +=
      Math.sign(gaitGoal - this.gait) * Math.min(Math.abs(gaitGoal - this.gait), dt / GAIT_EASE);
    const rate = moving ? TURN_MOVING + Math.min(4, this.speed * 0.45) : TURN_STANDING;
    const yawDelta = Math.sign(turn) * Math.min(Math.abs(turn), rate * dt);
    this.yaw = wrap(this.yaw + yawDelta);

    // Smooth levitation height: hovers 0.13–0.18 m off the floor when gliding
    const wantLift = moving ? 0.13 + Math.min(0.06, this.speed * 0.008) : 0;
    const ease = dt > 0 ? 1 - Math.exp(-dt * 7.5) : 1;
    this.hoverLift += (wantLift - this.hoverLift) * ease;

    // Subtle physical inertia pitch (leans gently into speed) and roll (banks softly into turns)
    const wantPitch = moving ? Math.min(0.06, this.speed * 0.007) : 0;
    const yawRate = dt > 1e-4 ? yawDelta / dt : 0;
    const wantRoll = moving ? Math.max(-0.05, Math.min(0.05, -yawRate * 0.02)) : 0;
    this.leanPitch += (wantPitch - this.leanPitch) * ease;
    this.leanRoll += (wantRoll - this.leanRoll) * ease;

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

    // Ease organic horror posture targets cleanly
    this.neckTilt += (this.neckTiltTarget - this.neckTilt) * ease;
    this.overShoulder += (this.overShoulderTarget - this.overShoulder) * ease;
    this.hunch += (this.hunchTarget - this.hunch) * ease;
    if (this.twitchTimer > 0) {
      this.twitchTimer -= dt;
      if (this.twitchTimer <= 0) this.twitch = 0;
    }

    const root = this.figure.root;
    // When parented to a brain-driven wrapper (`WalkerModels`/`HuntModels`), apply smooth vertical hover locally
    if (relativeRoot) {
      root.position.y = this.computeHoverOffset();
    }
    root.rotationQuaternion = null;
    root.rotation.set(this.leanPitch, this.yaw, this.leanRoll);

    // Drive real CMU stillness/grief mocap (white_ghost.glb ships `stand` and `grieve`)
    if (this.override) {
      this.figure.pose(this.override.clip, this.override.time, this.override.loop);
    } else if (this.floatBoost > 0.35) {
      // Fast supernatural float: dead-still upright white-dress silhouette (like Driving's crossing)
      this.figure.pose("stand", 1.2 + Math.sin(this.standTime * 0.8) * 0.15, true);
    } else {
      this.figure.pose("stand", this.standTime, true);
    }
    root.computeWorldMatrix(true);

    // Smooth human head tracking (cervical chain turns naturally to follow Sora's eyes)
    const target = this.lookAt;
    this.look += ((target ? 1 : 0) - this.look) * (dt > 0 ? 1 - Math.exp(-dt * 3.4) : 1);
    if (target && this.look > 0.01) this.figure.lookAt(target, this.look * 0.96, 1.45);
    else if (!target && this.look > 0.01 && this.lastLook)
      this.figure.lookAt(this.lastLook, this.look * 0.96, 1.45);
    if (target) (this.lastLook ??= new Vector3()).copyFrom(target);

    this.figure.distortHorror({
      neckRoll: this.neckTilt,
      neckYaw: this.overShoulder,
      hunch: this.hunch,
      twitch: this.twitch,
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
