import { Constants } from "@babylonjs/core/Engines/constants";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import type { Scene } from "@babylonjs/core/scene";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { loadCachedGlb, realiseInstances } from "@/core/areaLoader";
import { MocapFigure } from "@/shared/entities/MocapFigure";
import { approach, easeBetween, Spring } from "@/shared/motion/spring";
import { PREAY_CLIPS } from "../data/preayClips";
import {
  GHOST_SHADOW_CHARCOAL,
  ghostDissolveCurves,
  ghostShadowMistTexture,
  wearWhiteGhostLook,
} from "./whiteGhostLook";

interface TrackedPreayMaterial {
  readonly material: PBRMaterial;
  readonly isHair: boolean;
  readonly isFace: boolean;
  readonly baseAlbedo: Color3;
  readonly baseClearCoat: number;
}

/** Distance (m) within which staring freezes her standing breathing dead-still. */
const BREATH_FREEZE_RANGE = 3.2;

const MIST_PLANES_SPEC = [
  { y: 0.42, w: 1.32, h: 1.15, zOff: -0.06, roll: 0.08 },
  { y: 0.95, w: 1.16, h: 1.24, zOff: 0.05, roll: -0.1 },
  { y: 1.34, w: 1.0, h: 1.02, zOff: -0.04, roll: 0.06 },
] as const;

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
  private breathAmp = 1;

  // Unified zero-recompile dissolve, shadow-mist veil & wet-eye catchlight (matching ShrineGirlPresence)
  private readonly scene: Scene;
  private readonly trackedMaterials: TrackedPreayMaterial[] = [];
  private readonly glintLight: PointLight;
  private readonly mistMat: PBRMaterial;
  private readonly mistPlanes: Mesh[];
  private readonly toEyeScratch = new Vector3();
  private readonly sideScratch = new Vector3();
  private _presence = 1;
  private lastPresence = -1;
  private activeMist = 0;
  private bodyExcludedFromPrePass = false;
  private hairExcludedFromPrePass = false;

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
    this.scene = this.figure.root.getScene();
    this.figure.root.scaling.setAll(GHOST_SCALE);
    this.standTime = this.poseTime = standOffset;
    this.figure.pose("stand", standOffset);
    this.setupHorrorLook(name);

    // Dedicated eye-level wet-specular catchlight sculpting ONLY this apparition (zero diffuse washout)
    this.glintLight = new PointLight(`${name}_eye_glint`, Vector3.Zero(), this.scene);
    this.glintLight.diffuse.set(0.025, 0.03, 0.036);
    this.glintLight.specular.set(1.85, 1.9, 2.0);
    this.glintLight.range = 5.5;
    this.glintLight.intensity = 0;
    // Below ghost key/rim lights (priority 10) so diffuse horror lighting always wins slots first.
    this.glintLight.renderPriority = 8;
    this.glintLight.shadowEnabled = false;
    this.glintLight.includedOnlyMeshes = [...this.figure.meshes];

    // Crossed dark forest shadow-mist veil wisps enabled ONLY while condensing or dissolving
    const mistTex = ghostShadowMistTexture(this.scene);
    this.mistMat = new PBRMaterial(`M_${name}_shadow_mist`, this.scene);
    this.mistMat.unlit = true;
    this.mistMat.albedoColor = Color3.Black();
    this.mistMat.emissiveTexture = mistTex;
    this.mistMat.opacityTexture = mistTex;
    this.mistMat.emissiveColor = new Color3(0.05, 0.058, 0.07);
    this.mistMat.alpha = 0;
    this.mistMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.mistMat.alphaMode = Constants.ALPHA_COMBINE;
    this.mistMat.disableDepthWrite = true;
    this.mistMat.backFaceCulling = false;

    this.mistPlanes = MIST_PLANES_SPEC.map((s, idx) => {
      const plane = CreatePlane(
        `${name}_shadow_mist_${idx}`,
        { width: s.w, height: s.h },
        this.scene,
      );
      plane.parent = this.figure.root;
      plane.position.set(0, s.y, s.zOff);
      plane.rotation.z = s.roll;
      plane.material = this.mistMat;
      plane.alphaIndex = 20;
      plane.isPickable = false;
      plane.receiveShadows = false;
      plane.setEnabled(false);
      return plane;
    });

    this.scene.onDisposeObservable.addOnce(() => this.clearPrePassExclusions());
  }

  private setupHorrorLook(name: string): void {
    const seen = new Set<PBRMaterial>();
    for (const mesh of this.figure.meshes) {
      if (!(mesh.material instanceof PBRMaterial)) continue;
      const mat = mesh.material.clone(`${name}_${mesh.material.name}_village`);
      wearWhiteGhostLook(mat);
      mesh.material = mat;
      const isHair = mat.name.includes("hair");
      const isFace = mat.name.includes("face");
      // Deterministic transparent depth sort paired with constant `needDepthPrePass = true`.
      mesh.alphaIndex = isHair ? 16 : isFace ? 12 : 10;
      if (!seen.has(mat)) {
        seen.add(mat);
        this.trackedMaterials.push({
          material: mat,
          isHair,
          isFace,
          baseAlbedo: mat.albedoColor.clone(),
          baseClearCoat: mat.clearCoat.isEnabled ? mat.clearCoat.intensity : 0,
        });
      }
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
    this.clearPrePassExclusions();
    this.trackedMaterials.length = 0;
    this.glintLight.intensity = 0;
    this.applyMist(0);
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
      this.hold,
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

  /** Current materialization presence (0 hidden .. 1 solid). */
  get presence(): number {
    return this._presence;
  }

  /**
   * Silky, zero-recompile C2 dissolve matching `ShrineGirlPresence`:
   * updates only GPU uniforms (`visibility`, `albedoColor`, `clearCoat.intensity`), dark forest
   * shadow-mist veil, wet-eye catchlight, and `PrePassRenderer` fog exclusions. Never mutates
   * `transparencyMode`, `needDepthPrePass`, or `alphaCutOff` at runtime.
   */
  setPresence(value: number, mistOverride?: number): void {
    const curves = ghostDissolveCurves(value);
    this._presence = curves.alpha;
    const mist = mistOverride !== undefined ? Math.max(0, Math.min(1, mistOverride)) : curves.mist;

    const visible = curves.alpha > 0.002;
    const shouldEnable = visible || mist > 0.002;
    const meshesAligned = this.figure.meshes.every((m) => m.isVisible === visible);
    if (
      Math.abs(curves.alpha - this.lastPresence) < 1e-4 &&
      Math.abs(mist - this.activeMist) < 1e-3 &&
      this.figure.root.isEnabled() === shouldEnable &&
      meshesAligned &&
      !(curves.alpha === 0 && this.lastPresence !== 0) &&
      !(curves.alpha === 1 && this.lastPresence !== 1)
    ) {
      return;
    }
    this.lastPresence = curves.alpha;

    const solid = curves.alpha >= 1 - 1e-4;
    this.syncPrePassExclusions(visible && !solid);

    for (const mesh of this.figure.meshes) {
      mesh.isVisible = visible;
      mesh.visibility = solid ? 1 : curves.alpha;
    }
    this.figure.setEnabled(shouldEnable);

    if (!this.isSilhouette) {
      for (const tracked of this.trackedMaterials) {
        const mat = tracked.material;
        if (tracked.isHair && mat.twoSidedLighting) mat.twoSidedLighting = false;
        Color3.LerpToRef(GHOST_SHADOW_CHARCOAL, tracked.baseAlbedo, curves.tone, mat.albedoColor);
        if (!tracked.isHair) {
          // Subtle eerie moonlight silhouette floor (matching StudioGhost) so the pale white dress
          // & face remain physically readable in pitch-dark rooms even with Sora's lamp off.
          const glow = (tracked.isFace ? 0.048 : 0.036) * curves.fadeEase;
          mat.emissiveColor.set(glow * 0.85, glow * 0.94, glow * 1.12);
        }
        if (tracked.baseClearCoat > 0) {
          mat.clearCoat.intensity = tracked.baseClearCoat * curves.coatScale;
        }
      }
    }

    this.applyMist(mist);
    const glintTarget = this.lookAt ?? this.scene.activeCamera?.globalPosition ?? null;
    if (!visible || !glintTarget) {
      this.glintLight.intensity = 0;
    } else {
      this.updateGlintLight(glintTarget, curves.fadeEase);
    }
  }

  /**
   * Deterministically stages this Preay instance into `solid`, `fading`, or `hidden` for
   * zero-hitch WebGPU shader & PrePass warmup (never oscillating per frame).
   */
  setWarmMode(mode: "hidden" | "solid" | "fading"): void {
    if (mode === "hidden") {
      this.lastPresence = -1;
      this.setPresence(0, 0);
      return;
    }
    this.lastPresence = -1;
    if (mode === "solid") {
      this.setPresence(1, 0);
      this.glintLight.position.copyFrom(this.figure.root.getAbsolutePosition());
      this.glintLight.position.y += PREAY_EYE_HEIGHT;
      this.glintLight.intensity = 0.85;
    } else {
      this.setPresence(0.5, 0.65);
      this.glintLight.position.copyFrom(this.figure.root.getAbsolutePosition());
      this.glintLight.position.y += PREAY_EYE_HEIGHT;
      this.glintLight.intensity = 0.45;
    }
  }

  setEnabled(on: boolean): void {
    if (on) {
      if (this._presence <= 0.002) {
        this.lastPresence = -1;
        this.setPresence(1, 0);
      } else {
        this.figure.setEnabled(true);
      }
      return;
    }
    this.syncPrePassExclusions(false);
    this.lastPresence = -1;
    this.glintLight.intensity = 0;
    this.applyMist(0);
    this.figure.setEnabled(false);
  }

  isEnabled(): boolean {
    return this.figure.root.isEnabled();
  }

  dispose(): void {
    this.clearPrePassExclusions();
    this.glintLight.dispose();
    for (const plane of this.mistPlanes) plane.dispose();
    this.mistMat.dispose();
    this.figure.dispose();
  }

  private syncPrePassExclusions(fading: boolean): void {
    const prePass = this.scene.prePassRenderer;
    if (!prePass || this.isSilhouette) return;
    const excluded = prePass.excludedMaterials;

    if (!this.hairExcludedFromPrePass) {
      for (const tracked of this.trackedMaterials) {
        if (tracked.isHair && !excluded.includes(tracked.material)) {
          excluded.push(tracked.material);
        }
      }
      this.hairExcludedFromPrePass = true;
    }

    if (fading === this.bodyExcludedFromPrePass) return;
    this.bodyExcludedFromPrePass = fading;
    for (const tracked of this.trackedMaterials) {
      if (tracked.isHair) continue;
      const idx = excluded.indexOf(tracked.material);
      if (fading) {
        if (idx === -1) excluded.push(tracked.material);
      } else if (idx !== -1) {
        excluded.splice(idx, 1);
      }
    }
  }

  private clearPrePassExclusions(): void {
    const prePass = this.scene.prePassRenderer;
    if (!prePass) return;
    const excluded = prePass.excludedMaterials;
    for (const tracked of this.trackedMaterials) {
      const idx = excluded.indexOf(tracked.material);
      if (idx !== -1) excluded.splice(idx, 1);
    }
    this.bodyExcludedFromPrePass = false;
    this.hairExcludedFromPrePass = false;
  }

  private applyMist(mist: number): void {
    this.activeMist = mist;
    const show = !this.isSilhouette && mist > 0.002;
    this.mistMat.alpha = show ? mist * 0.36 : 0;
    const camPos = this.lookAt ?? this.scene.activeCamera?.globalPosition ?? null;
    const rootPos = this.figure.root.getAbsolutePosition();
    const billboardYaw = camPos
      ? wrap(Math.atan2(camPos.x - rootPos.x, camPos.z - rootPos.z) - this.turn.value)
      : 0;
    for (let i = 0; i < this.mistPlanes.length; i++) {
      const plane = this.mistPlanes[i];
      if (plane.isEnabled() !== show) plane.setEnabled(show);
      if (!show) continue;
      const s = MIST_PLANES_SPEC[i];
      const grow = 0.94 + 0.32 * (1 - mist * 0.4) + 0.04 * Math.sin(this.standTime * 1.4 + i * 2.2);
      plane.scaling.set(grow, grow, 1);
      plane.position.set(
        Math.sin(this.standTime * 0.75 + i * 2.1) * 0.07,
        s.y + (1 - mist) * 0.14,
        s.zOff,
      );
      // Camera-facing yaw billboard (offset gently per layer) eliminates thin edge-on card cuts.
      plane.rotation.y = billboardYaw + (i - 1) * 0.18;
      plane.rotation.z = s.roll + Math.sin(this.standTime * 0.5 + i * 1.9) * 0.14;
    }
  }

  private updateGlintLight(eye: Vector3, fadeEase: number): void {
    if (this.isSilhouette || fadeEase <= 1e-4 || !this.figure.root.isEnabled()) {
      this.glintLight.intensity = 0;
      return;
    }
    const head = this.figure.headNode?.getAbsolutePosition();
    const rootPos = this.figure.root.getAbsolutePosition();
    const hx = head ? head.x : rootPos.x;
    const hy = head ? head.y + 0.06 : rootPos.y + PREAY_EYE_HEIGHT;
    const hz = head ? head.z : rootPos.z;
    this.toEyeScratch.set(eye.x - hx, eye.y - hy, eye.z - hz);
    const len = this.toEyeScratch.length();
    if (len > 1e-3) this.toEyeScratch.scaleInPlace(1 / len);
    else this.toEyeScratch.set(0, 0, 1);
    this.sideScratch.set(-this.toEyeScratch.z, 0, this.toEyeScratch.x);
    const sLen = Math.hypot(this.sideScratch.x, this.sideScratch.z);
    if (sLen > 1e-3) this.sideScratch.scaleInPlace(1 / sLen);
    const reach = Math.min(1.0, Math.max(0.5, len * 0.42));
    this.glintLight.position.set(
      hx + this.toEyeScratch.x * reach - this.sideScratch.x * 0.12,
      hy + 0.02,
      hz + this.toEyeScratch.z * reach - this.sideScratch.z * 0.12,
    );
    const nearBoost = len < BREATH_FREEZE_RANGE ? 1.32 : 1.05;
    this.glintLight.intensity = nearBoost * Math.pow(fadeEase, 1.35);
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
    // Close-range corpse breathing freeze when standing still & locked onto Sora's eyes (< 3.2 m).
    const freezeBreath =
      !moving &&
      this.lookAt !== null &&
      Vector3.Distance(this.lookAt, this.figure.root.getAbsolutePosition()) < BREATH_FREEZE_RANGE;
    this.breathAmp += ((freezeBreath ? 0 : 1) - this.breathAmp) * approach(4.5, dt);
    // Carried fast she is all but still; her own movement slows down and picks up again.
    this.poseTime += dt * (1 - 0.75 * Math.min(1, this.speed / 4.5)) * this.breathAmp;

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
    this.figure.headNode?.computeWorldMatrix(true);

    this.aimGaze(dt, settle);
    const glintTarget = this.lookAt ?? this.scene.activeCamera?.globalPosition ?? null;
    if (glintTarget && this._presence > 0.002) {
      this.updateGlintLight(glintTarget, ghostDissolveCurves(this._presence).fadeEase);
    } else {
      this.glintLight.intensity = 0;
    }
    if (this.activeMist > 0.002) this.applyMist(this.activeMist);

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
