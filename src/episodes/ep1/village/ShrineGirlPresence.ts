import { Constants } from "@babylonjs/core/Engines/constants";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import type { Figure } from "./OldShrineModel";

export type PresencePhase = "hidden" | "appearing" | "present" | "vanishing";
export type VanishStyle = "scary" | "slip";
export type GirlBehavior = "seated" | "standing" | "passer";

/** Tunable timings and organic motion ranges for the hidden shrine's white-dress girl. */
export const GIRL_PRESENCE = {
  /** Fast, haunting materialization duration (s). */
  appearSeconds: { seated: 0.24, standing: 0.2, passer: 0.36 } as const,
  /** Snappy C2 scary dissolve vs quiet unseen slip fade-out durations (s). */
  vanishScarySeconds: 0.38,
  vanishSlipSeconds: 0.2,
  /** Brief visceral head-snap hold right before vanishing into dark mist (s). */
  vanishHoldSeconds: 0.1,
  /** Cold dark forest shadow-mist lingers briefly after her body reaches 0 alpha (s). */
  mistLingerSeconds: 0.22,
  /** Slow shallow human breathing cycle (rad/s) and vertical heave (m). */
  breathRate: 1.48,
  breathLift: 0.0048,
  /** Distance (m) within which staring freezes her breathing completely dead-still. */
  breathFreezeRange: 3.2,
  /** Eerie receding drift (m) and subtle sinking droop (m) during a scary dissolve. */
  vanishDrift: 0.44,
  vanishSink: 0.05,
  /** Cold presence aura reach (m) that makes Sora's kerosene flame tremble. */
  chillRange: 8.2,
} as const;

export interface PresenceTickInput {
  readonly dt: number;
  readonly time: number;
  /** Whether Sora is actively staring at her (triggers head-lift, over-shoulder turn, tilt). */
  readonly lookedAt: boolean;
  /** Distance from Sora's eye to the girl (m). */
  readonly distance: number;
  /** True when Sora approaches from behind a standing apparition (`|rawYaw| > 1.0`). */
  readonly fromBehind?: boolean;
}

export interface HeadAngles {
  readonly yaw: number;
  readonly pitch: number;
  readonly roll: number;
  /** Subtle coupled upper-body twist (radians) so over-shoulder neck turns stay anatomical. */
  readonly torsoYaw: number;
}

export interface HeadAngleOptions {
  /** Latched shoulder side (`-1` or `1`) preventing ±π wrap flips while turning over-shoulder. */
  readonly turnSign?: -1 | 1;
  /** 0–1 pre-dissolve micro head-snap & cold nerve-tremor intensity. */
  readonly snap?: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const smoothstep = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
/** C2-continuous quintic ease (zero velocity & acceleration at both ends) for silky fades. */
const smootherstep = (t: number): number => {
  const c = clamp(t, 0, 1);
  return clamp(c * c * c * (c * (c * 6 - 15) + 10), 0, 1);
};

/** Deep dark forest shadow charcoal mixed into her albedo as darkness swallows her silhouette. */
const SHADOW_CHARCOAL = new Color3(0.08, 0.09, 0.11);

/**
 * Computes strictly monotonic, C2-continuous materialization / dissolve opacity (`0–1`),
 * cold dark shadow-mist veil (`0–1`), receding vanish drift (`0–1`), and pre-dissolve micro
 * head-snap envelope (`0–1`) with zero strobing, zero rebounds, and zero piecewise jumps.
 */
export function computePresenceVisuals(
  phase: PresencePhase,
  progress: number,
  vanishStyle: VanishStyle,
  _time = 0,
): {
  readonly alpha: number;
  readonly mist: number;
  readonly drift: number;
  readonly snap: number;
} {
  if (phase === "hidden") return { alpha: 0, mist: 0, drift: 0, snap: 0 };
  if (phase === "present") return { alpha: 1, mist: 0, drift: 0, snap: 0 };

  if (phase === "appearing") {
    const t = clamp(progress, 0, 1);
    const ease = smootherstep(t);
    // Dark mist gathers smoothly as she condenses, then clears cleanly before she solidifies.
    const mist = Math.pow(Math.sin(Math.PI * t), 1.2) * 0.68;
    return { alpha: ease, mist, drift: (1 - ease) * -0.1, snap: 0 };
  }

  // Vanishing
  if (vanishStyle === "slip") {
    const t = clamp(progress, 0, 1);
    return { alpha: 1 - smootherstep(t), mist: 0, drift: 0, snap: 0 };
  }

  // Scary dissolve (100% C2-continuous across hold, dissolve, and lingering mist dissipation):
  // 1) Chilling anticipation hold (`0..vanishHoldSeconds`): dead-still silhouette + micro head-snap.
  // 2) Silky monotonic C2 fade (`hold..totalBody`): smooth alpha melt & receding glide into gloom.
  // 3) Unified C2 shadow-mist bell peaking mid-dissolve and clearing gently through `mistLingerSeconds`.
  const hold = GIRL_PRESENCE.vanishHoldSeconds;
  const fade = GIRL_PRESENCE.vanishScarySeconds;
  const totalBody = hold + fade;
  const total = totalBody + GIRL_PRESENCE.mistLingerSeconds;
  const elapsed = clamp(progress, 0, total);

  const mistPeakTime = hold + fade * 0.45;
  const mist =
    elapsed <= mistPeakTime
      ? smootherstep(elapsed / mistPeakTime) * 0.92
      : (1 - smootherstep((elapsed - mistPeakTime) / (total - mistPeakTime))) * 0.92;

  if (elapsed <= hold) {
    const h = elapsed / hold;
    const snap = smootherstep(Math.min(1, h * 1.35));
    return { alpha: 1, mist, drift: 0, snap };
  }

  const bodyT = clamp((elapsed - hold) / fade, 0, 1);
  const fadeEase = smootherstep(bodyT);
  const alpha = bodyT >= 1 ? 0 : 1 - fadeEase;
  const drift = fadeEase;
  const snap = 1 - fadeEase;

  return { alpha, mist, drift, snap };
}

/**
 * Computes cold lamp-choking chill (`0–1`) emitted by an active white-girl apparition based on
 * her visibility, proximity to Sora, direct eye-contact, and dissolve spike.
 */
export function computeColdChill(
  alpha: number,
  distance: number,
  lookedAt: boolean,
  vanishing = false,
): number {
  if (alpha <= 0.02 || distance >= GIRL_PRESENCE.chillRange) return 0;
  const near = clamp(1 - distance / GIRL_PRESENCE.chillRange, 0, 1);
  const closeBoost = distance < GIRL_PRESENCE.breathFreezeRange && lookedAt ? 1.25 : 1;
  const stareBoost = lookedAt ? 1 : 0.5;
  const dissolveBoost = vanishing ? 1.3 : 1;
  return clamp(alpha * near * near * stareBoost * closeBoost * dissolveBoost * 1.2, 0, 0.96);
}

/**
 * Computes target anatomical neck yaw/pitch/roll & subtle torso twist (radians) in the figure's
 * local frame (`+z` forward, `+y` up) for unsettling Kubrick eye-lock, seated head-lift, and
 * slow-then-snap over-the-shoulder neck turns whenever Sora approaches from behind.
 */
export function computeTargetHeadAngles(
  behavior: GirlBehavior,
  localEye: { readonly x: number; readonly y: number; readonly z: number },
  neckY: number,
  lookedAt: boolean,
  stareTime: number,
  time: number,
  options: HeadAngleOptions = {},
): HeadAngles {
  const horiz = Math.max(0.25, Math.hypot(localEye.x, localEye.z));
  const rawYaw = Math.atan2(localEye.x, localEye.z);
  const rawPitch = -Math.atan2(localEye.y - neckY, horiz);
  const snap = clamp(options.snap ?? 0, 0, 1);

  // Rare uncanny nerve-shiver + crisp cold tremor during pre-dissolve head-snap lock-on.
  const shiverWave = Math.max(0, Math.sin(time * 0.73 + 1.1) - 0.92) / 0.08;
  const shiver = shiverWave * Math.sin(time * 38.0) * 0.018 + snap * Math.sin(time * 47.0) * 0.022;

  if (behavior === "passer") {
    if (!lookedAt && stareTime <= 0.01) {
      // Back turned along the trail: eerie downward stillness facing away from Sora.
      return { yaw: 0.04 * Math.sin(time * 0.55), pitch: 0.1, roll: -0.04, torsoYaw: 0 };
    }
    // Slow-then-snap over-the-shoulder twist (~129°) + crooked chin-tilt locking eyes onto Sora.
    const slow = smoothstep(stareTime / 0.38) * 0.24;
    const accel = smoothstep((stareTime - 0.3) / 0.42) * 0.76;
    const turn = clamp(slow + accel, 0, 1);
    const sign: -1 | 1 = options.turnSign ?? (rawYaw >= 0 ? 1 : -1);
    const targetYaw = Math.min(2.26, Math.abs(rawYaw)) * sign;
    const yaw = targetYaw * turn + shiver;
    // Slight chin-down Kubrick pitch (+0.05) keeps wet eyes peering up beneath dark brows & bangs.
    const pitch = 0.1 * (1 - turn) + (clamp(rawPitch, -0.24, 0.14) + 0.05) * turn;
    const roll = (-sign * 0.22 - sign * 0.08 * snap) * turn + shiver * 1.4;
    const torsoYaw = sign * 0.3 * turn;
    return { yaw, pitch, roll, torsoYaw };
  }

  if (behavior === "seated") {
    if (!lookedAt && stareTime <= 0.01) {
      // Deep inside the open dark shrine before Sora looks round: head bowed low into shadow.
      return { yaw: 0, pitch: 0.34, roll: 0.06, torsoYaw: 0 };
    }
    // Slow deliberate head-lift out of shadow into an unblinking Kubrick stare + crooked neck cock.
    const lift = smoothstep(stareTime / 1.0);
    const cock = smoothstep(Math.max(0, stareTime - 0.42) / 1.45);
    const yaw = clamp(rawYaw, -0.82, 0.82) * lift + shiver;
    // The sculpted pose already carries a downward Kubrick head pitch (~10°); lift slightly (-0.02)
    // so her brow ridge clears Sora's hurricane lamp & eye-level catchlight to ignite wet eye-glints!
    const gazePitch = clamp(rawPitch, -0.36, 0.1) - 0.02;
    const pitch = 0.34 * (1 - lift) + gazePitch * lift;
    const roll = 0.06 + 0.18 * cock + 0.06 * snap + shiver * 1.25;
    return { yaw, pitch, roll, torsoYaw: 0 };
  }

  // Standing in the watcher ring gap:
  // If Sora approaches from behind (`|rawYaw| > 1.0` or latched over-shoulder sign), crank her neck
  // slowly-then-snap over her shoulder (~136° + subtle torso hitch) so she locks wet eyes onto Sora!
  const behind = Math.abs(rawYaw) > 1.0 || options.turnSign !== undefined;
  if (behind) {
    if (!lookedAt && stareTime <= 0.01) {
      return { yaw: 0, pitch: 0.08, roll: -0.05, torsoYaw: 0 };
    }
    const slow = smoothstep(stareTime / 0.28) * 0.25;
    const accel = smoothstep((stareTime - 0.22) / 0.34) * 0.75;
    const turn = clamp(slow + accel, 0, 1);
    const sign: -1 | 1 = options.turnSign ?? (rawYaw >= 0 ? 1 : -1);
    const yaw = sign * 2.38 * turn + shiver;
    const pitch = 0.08 * (1 - turn) + (clamp(rawPitch, -0.28, 0.1) - 0.01) * turn;
    const roll = -0.05 * (1 - turn) + (-sign * 0.24 - sign * 0.09 * snap) * turn + shiver * 1.55;
    const torsoYaw = sign * 0.38 * turn;
    return { yaw, pitch, roll, torsoYaw };
  }

  // Standing face-on: eerie dead stillness, Kubrick eye-lock, deepening crooked neck tilt + snap.
  const engage = lookedAt ? smoothstep(stareTime / 0.52) : 0.45;
  const cock = lookedAt ? smoothstep(stareTime / 1.55) : 0;
  const yaw = clamp(rawYaw, -0.95, 0.95) * engage + shiver;
  const pitch = (clamp(rawPitch, -0.24, 0.14) + 0.05) * engage + 0.08 * (1 - engage);
  const roll = -0.06 - 0.18 * cock - 0.1 * snap + shiver * 1.5;
  return { yaw, pitch, roll, torsoYaw: 0 };
}

/** Pure state machine driving smooth appear/disappear, head-engagement & horror cue timing. */
export class ShrineGirlState {
  phase: PresencePhase = "hidden";
  vanishStyle: VanishStyle = "scary";
  /** Elapsed seconds inside current phase (`appearing` or `vanishing`). */
  phaseTime = 0;
  /** Accumulated seconds Sora has stared at her during the current appearance. */
  stareTime = 0;
  /** True once Sora has spotted her and triggered the head-lift / over-shoulder glance. */
  engaged = false;
  /** Fires once when passer or back-approached standing begins her over-shoulder neck turn. */
  turnCueFired = false;
  /** Fires once when seated begins her crooked neck-cock stare inside the shrine. */
  cockCueFired = false;

  constructor(readonly behavior: GirlBehavior) {}

  get active(): boolean {
    return this.phase !== "hidden";
  }

  get solidOrAppearing(): boolean {
    return this.phase === "appearing" || this.phase === "present";
  }

  appear(instant = false): void {
    this.phase = instant ? "present" : "appearing";
    this.phaseTime = 0;
    this.stareTime = 0;
    this.engaged = false;
    this.turnCueFired = false;
    this.cockCueFired = false;
  }

  vanish(style: VanishStyle = "scary"): void {
    if (this.phase === "hidden") return;
    if (this.phase === "vanishing" && this.vanishStyle === style) return;
    this.phase = "vanishing";
    this.vanishStyle = style;
    this.phaseTime = 0;
  }

  hideInstant(): void {
    this.phase = "hidden";
    this.phaseTime = 0;
    this.stareTime = 0;
    this.engaged = false;
    this.turnCueFired = false;
    this.cockCueFired = false;
  }

  step(input: PresenceTickInput): {
    readonly alpha: number;
    readonly mist: number;
    readonly drift: number;
    readonly snap: number;
    readonly chill: number;
    readonly shouldPlayTurnCue: boolean;
    readonly shouldPlayCockCue: boolean;
  } {
    const dt = Math.max(0, Math.min(0.1, input.dt));
    let shouldPlayTurnCue = false;
    let shouldPlayCockCue = false;

    if (this.phase === "hidden") {
      return {
        alpha: 0,
        mist: 0,
        drift: 0,
        snap: 0,
        chill: 0,
        shouldPlayTurnCue,
        shouldPlayCockCue,
      };
    }

    if (input.lookedAt && this.solidOrAppearing) {
      if (!this.engaged) {
        this.engaged = true;
        if (
          (this.behavior === "passer" || (this.behavior === "standing" && input.fromBehind)) &&
          !this.turnCueFired
        ) {
          this.turnCueFired = true;
          shouldPlayTurnCue = true;
        }
      } else if (
        this.behavior === "standing" &&
        input.fromBehind &&
        !this.turnCueFired &&
        this.stareTime < 0.35
      ) {
        this.turnCueFired = true;
        shouldPlayTurnCue = true;
      }
      this.stareTime += dt;
      if (this.behavior === "seated" && !this.cockCueFired && this.stareTime >= 0.48) {
        this.cockCueFired = true;
        shouldPlayCockCue = true;
      }
    } else if (this.phase === "vanishing" && this.vanishStyle === "scary" && this.engaged) {
      // Keep advancing stareTime through a scary dissolve so even a fast proximity vanish
      // still completes her terrifying over-the-shoulder lock-on before shadow swallows her.
      this.stareTime += dt * 1.4;
    }

    let progress = 0;
    if (this.phase === "appearing") {
      this.phaseTime += dt;
      const dur = GIRL_PRESENCE.appearSeconds[this.behavior];
      progress = this.phaseTime / dur;
      if (progress >= 1) {
        this.phase = "present";
        this.phaseTime = 0;
        progress = 1;
      }
    } else if (this.phase === "vanishing") {
      this.phaseTime += dt;
      if (this.vanishStyle === "slip") {
        progress = this.phaseTime / GIRL_PRESENCE.vanishSlipSeconds;
        if (progress >= 1) {
          this.hideInstant();
          return {
            alpha: 0,
            mist: 0,
            drift: 0,
            snap: 0,
            chill: 0,
            shouldPlayTurnCue,
            shouldPlayCockCue,
          };
        }
      } else {
        const total =
          GIRL_PRESENCE.vanishHoldSeconds +
          GIRL_PRESENCE.vanishScarySeconds +
          GIRL_PRESENCE.mistLingerSeconds;
        progress = this.phaseTime;
        if (this.phaseTime >= total) {
          this.hideInstant();
          return {
            alpha: 0,
            mist: 0,
            drift: 0,
            snap: 0,
            chill: 0,
            shouldPlayTurnCue,
            shouldPlayCockCue,
          };
        }
      }
    }

    const visuals = computePresenceVisuals(this.phase, progress, this.vanishStyle, input.time);
    const chill = computeColdChill(
      visuals.alpha,
      input.distance,
      input.lookedAt || this.engaged,
      this.phase === "vanishing" && this.vanishStyle === "scary",
    );
    return { ...visuals, chill, shouldPlayTurnCue, shouldPlayCockCue };
  }
}

const COTTON_WEAVE_TEX = "T_old_shrine_girl_cotton_weave";
const COTTON_WEAVE_SIZE = 256;
/** Warp & weft threads per tile (16 threads × 1.25 mm ≈ 2.0 cm physical tile size). */
export const COTTON_WEAVE_TILE_METRES = 0.02;
const COTTON_WEAVE_THREADS = 16;
const COTTON_WEAVE_DEFAULT_TILES = 88;

/**
 * Synchronous procedural 1.25 mm hand-loomed Cambodian cotton weave detail map (red: neutral-centered
 * yarn shade, green: normal Y, blue: micro-roughness variation, alpha: normal X). Replaces coarse
 * burlap `os_cloth` (`hessian_230`) on the white girl's tailored burial attire with fine, subtly
 * irregular homespun plain-woven cotton threads (zero HTTP latency, zero dissolve shader hitches).
 */
export function shrineCottonWeave(scene: Scene): RawTexture {
  const existing = scene.textures.find((t) => t.name === COTTON_WEAVE_TEX);
  if (existing instanceof RawTexture) return existing;
  const size = COTTON_WEAVE_SIZE;
  const height = new Float32Array(size * size);
  const pitch = size / COTTON_WEAVE_THREADS;
  // Subtle hand-loomed Cambodian cotton slub: each thread varies organically in thickness.
  const threadBody = (k: number, axis: number) =>
    0.8 + 0.2 * Math.sin(((k % COTTON_WEAVE_THREADS) + 1) * 12.9898 + axis * 78.233);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / pitch;
      const v = (y + 0.5) / pitch;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const du = u - i;
      const dv = v - j;
      // Gentle slub pulse along each yarn so weave feels authentically hand-spun, never sterile grid.
      const slubU = 0.92 + 0.08 * Math.sin(v * 0.785 + i * 2.1);
      const slubV = 0.92 + 0.08 * Math.sin(u * 0.785 + j * 1.9);
      const warp = Math.sin(Math.PI * du) * threadBody(i, 0) * slubU;
      const weft = Math.sin(Math.PI * dv) * threadBody(j, 1) * slubV;
      const over = (i + j) % 2 === 0;
      height[y * size + x] = over
        ? Math.max(warp * (0.62 + 0.38 * Math.sin(Math.PI * dv)), weft * 0.42)
        : Math.max(weft * (0.62 + 0.38 * Math.sin(Math.PI * du)), warp * 0.42);
    }
  }
  const at = (x: number, y: number) =>
    height[((y + size) % size) * size + ((x + size) % size)] ?? 0;
  const data = new Uint8Array(size * size * 4);
  const byte = (value: number) => Math.round(clamp(value, 0, 1) * 255);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h = at(x, y);
      const nx = (at(x - 1, y) - at(x + 1, y)) * 1.75;
      const ny = (at(x, y - 1) - at(x, y + 1)) * 1.75;
      const len = Math.hypot(nx, ny, 1);
      const o = (y * size + x) * 4;
      // Neutral-centered around 0.5 so detailMap adds crisp yarn contrast without shifting dress tone.
      data[o] = byte(0.41 + 0.18 * h);
      data[o + 1] = byte((ny / len) * 0.5 + 0.5);
      // Slightly smoother on yarn crests, slightly rougher in inter-thread valleys.
      data[o + 2] = byte(0.56 - 0.12 * h);
      data[o + 3] = byte((nx / len) * 0.5 + 0.5);
    }
  }
  const weave = RawTexture.CreateRGBATexture(
    data,
    size,
    size,
    scene,
    true,
    false,
    Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
  );
  weave.name = COTTON_WEAVE_TEX;
  weave.wrapU = Texture.WRAP_ADDRESSMODE;
  weave.wrapV = Texture.WRAP_ADDRESSMODE;
  weave.anisotropicFilteringLevel = 8;
  weave.uScale = COTTON_WEAVE_DEFAULT_TILES;
  weave.vScale = COTTON_WEAVE_DEFAULT_TILES;
  return weave;
}

/**
 * Restores solid `1.0` alpha to alpha-tested hair strands AFTER `pbrBlockAlbedoOpacity` discards
 * `albedoTexture.a < alphaCutOff` (0.30) and BEFORE `pbrBlockImageProcessing` multiplies by
 * `mesh.visibility`. Under `PBRMATERIAL_ALPHATESTANDBLEND` + `needDepthPrePass = true`:
 * - At `visibility = 1.0` (`solid`): every surviving strand pixel (even mipmapped `0.31..0.55`
 *   alpha strands at 3–5 m) renders at **100% solid jet-black** — bit-for-bit identical to
 *   `PBRMATERIAL_ALPHATEST` lushness (zero grey cobweb/baldness regression!).
 * - At `visibility < 1.0` (`fading`): `finalColor.a === mesh.visibility` (exact 1:1 opacity match
 *   with her face & dress, with `needDepthPrePass` preventing multi-layer hair alpha stacking and
 *   `PrePassRenderer.excludedMaterials` preventing any `PREPASS_DEPTH` fog cutout!).
 */
class ShrineHairSolidFadePlugin extends MaterialPluginBase {
  constructor(material: PBRMaterial) {
    super(material, "ShrineHairSolidFade", 200, {}, true, true);
    this.doNotSerialize = true;
  }

  override isCompatible(): boolean {
    return true;
  }

  override getClassName(): string {
    return "ShrineHairSolidFadePlugin";
  }

  override getCustomCode(type: string, language: ShaderLanguage): Record<string, string> | null {
    if (type !== "fragment") return null;
    if (language === ShaderLanguage.WGSL) {
      return {
        CUSTOM_FRAGMENT_BEFORE_FOG: "finalColor = vec4f(finalColor.rgb, 1.0);",
      };
    }
    return {
      CUSTOM_FRAGMENT_BEFORE_FOG: "finalColor.a = 1.0;",
    };
  }
}

/**
 * Calibrates the realistic human white-girl PBR materials for live WebGPU horror rendering:
 * - Grounded corpse-ivory skin with clammy nocturnal micro-sheen & bruised chiaroscuro (never blown out!)
 * - Razor-sharp glossy wet human corneas catching eerie pinpoint eye-glints inside dark sockets
 * - Damp jet-black anisotropic wet hair with zero chalky back-card glare
 * - Thin damp hand-woven Cambodian white cotton burial attire (fine 1.25 mm weave detailMap,
 *   grazing cotton-fiber sheen along sharp fold ridges, subtle thin-cloth lamplight translucency)
 * - `useRadianceOverAlpha = false` & `useSpecularOverAlpha = false` pre-set upfront so smooth
 *   dissolves melt cleanly into shadow with ZERO glassy ghost sheen and ZERO shader recompiles.
 */
export function styleShrineGirlMaterial(material: PBRMaterial): void {
  const name = material.name;
  material.emissiveColor = Color3.Black();
  material.metallic = 0;
  material.roughness = 1;
  material.enableSpecularAntiAliasing = true;
  material.useRadianceOverAlpha = false;
  material.useSpecularOverAlpha = false;
  // Clear glTF's explicit `PBRMATERIAL_OPAQUE` (`0`) so Babylon's `needAlphaBlendingForMesh()`
  // engages hardware alpha blending automatically whenever `mesh.visibility < 1.0`, while staying
  // 100% opaque in `_opaqueSubMeshes` (full VolumetricFog PrePass depth) at `visibility === 1.0`.
  material.transparencyMode = null;
  material.useAlphaFromAlbedoTexture = false;
  material.maxSimultaneousLights = 8;

  if (/_(face|skin)$/.test(name)) {
    // Grounded corpse-ivory Southeast Asian skin: preserves gaunt cheekbones & bruised sockets
    // under Sora's hurricane lamp with clammy nocturnal sweat micro-sheen (never plastic/chalky).
    const isFace = /_face$/.test(name);
    material.albedoColor.set(0.8, 0.81, 0.82);
    material.metallicF0Factor = 0.56;
    material.specularIntensity = 1.05;
    material.environmentIntensity = 0.18;
    material.ambientTextureImpactOnAnalyticalLights = 0.92;
    if (material.bumpTexture) material.bumpTexture.level = isFace ? 1.32 : 1.18;
    material.subSurface.isTranslucencyEnabled = true;
    material.subSurface.translucencyIntensity = 0.055;
    material.subSurface.tintColor.set(0.56, 0.48, 0.48);
    material.clearCoat.isEnabled = true;
    material.clearCoat.intensity = isFace ? 0.16 : 0.11;
    material.clearCoat.roughness = 0.36;
    material.clearCoat.indexOfRefraction = 1.38;
    material.sheen.isEnabled = true;
    material.sheen.intensity = 0.045;
    material.sheen.roughness = 0.72;
    material.sheen.color.set(0.7, 0.73, 0.76);
    return;
  }

  if (/_eyes$/.test(name)) {
    // Glossy wet human cornea: keep `roughness = 1` so the texture's 0.03 ORM channel isn't
    // crushed to a sub-pixel Dirac spike (0.08 * 0.03 = 0.0024), and tune clearCoat roughness
    // to 0.055 (disable specular AA) so razor-sharp 1–2 px wet pinpoint glints hit reliably at 2–5 m!
    material.albedoColor.set(0.96, 0.96, 0.97);
    material.roughness = 1;
    material.metallicF0Factor = 0.95;
    material.specularIntensity = 1.95;
    material.environmentIntensity = 0.78;
    material.enableSpecularAntiAliasing = false;
    material.clearCoat.isEnabled = true;
    material.clearCoat.intensity = 1.0;
    material.clearCoat.roughness = 0.055;
    material.clearCoat.indexOfRefraction = 1.55;
    return;
  }

  if (/_hair_base$/.test(name)) {
    // Sculpted combed wet hair crown volume catching faint damp monsoon specular bands.
    material.albedoColor.set(0.92, 0.92, 0.94);
    material.metallicF0Factor = 0.26;
    material.specularIntensity = 0.85;
    material.environmentIntensity = 0.24;
    if (material.bumpTexture) material.bumpTexture.level = 1.25;
    material.anisotropy.isEnabled = true;
    material.anisotropy.intensity = 0.78;
    material.anisotropy.direction.set(0, 1);
    material.clearCoat.isEnabled = true;
    material.clearCoat.intensity = 0.18;
    material.clearCoat.roughness = 0.28;
    return;
  }

  if (/_hair$/.test(name)) {
    // Wet jet-black Asian hair ribbons: `PBRMATERIAL_ALPHATESTANDBLEND` + `ShrineHairSolidFadePlugin`
    // discards transparent margins (`alphaCutOff = 0.30` on `albedoTexture.a`), restores surviving
    // strands to full `1.0` alpha before `pbrBlockImageProcessing` multiplies by `mesh.visibility`
    // -> 100% lush solid jet-black hair at `visibility = 1` AND exact 1:1 smooth GPU alpha blend
    // from `1.0 -> 0.0` with zero pipeline flip, zero early cutoff, and zero shader recompiles!
    material.albedoColor.set(0.92, 0.92, 0.94);
    material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATESTANDBLEND;
    material.useAlphaFromAlbedoTexture = true;
    material.alphaCutOff = 0.3;
    material.backFaceCulling = false;
    material.twoSidedLighting = false;
    material.metallicF0Factor = 0.28;
    material.specularIntensity = 0.92;
    material.environmentIntensity = 0.26;
    if (material.bumpTexture) material.bumpTexture.level = 1.15;
    material.anisotropy.isEnabled = true;
    material.anisotropy.intensity = 0.82;
    material.anisotropy.direction.set(0, 1);
    if (!material.pluginManager?.getPlugin("ShrineHairSolidFade")) {
      new ShrineHairSolidFadePlugin(material);
    }
    return;
  }

  if (/_(lashes|brows)$/.test(name)) {
    // Real 3D tapered individual brow & lash micro-hairs (opaque geometry, zero sticker cutout!).
    material.albedoColor = Color3.White();
    material.metallicF0Factor = 0.16;
    material.environmentIntensity = 0.16;
    return;
  }

  if (/_teeth$/.test(name)) {
    material.albedoColor.set(0.55, 0.5, 0.48);
    material.metallicF0Factor = 0.32;
    material.environmentIntensity = 0.12;
    return;
  }

  if (/_cord$/.test(name)) {
    material.albedoColor.set(0.48, 0.17, 0.16);
    material.metallicF0Factor = 0.04;
    material.environmentIntensity = 0.16;
    material.ambientTextureImpactOnAnalyticalLights = 0.94;
    if (material.bumpTexture) material.bumpTexture.level = 1.45;
    return;
  }

  if (/_buttons$/.test(name)) {
    // Tiny aged rural Cambodian shell/bone blouse buttons: subtle warm pearlescent specular glint.
    material.albedoColor.set(0.76, 0.72, 0.65);
    material.metallicF0Factor = 0.48;
    material.specularIntensity = 1.05;
    material.environmentIntensity = 0.28;
    material.clearCoat.isEnabled = true;
    material.clearCoat.intensity = 0.28;
    material.clearCoat.roughness = 0.24;
    return;
  }

  if (/_(body|skirt|trim)$/.test(name)) {
    // Thin damp hand-woven Cambodian white mourning cotton (Av Dai Veng blouse + wrapped Sampot):
    // fine 1.25 mm cotton weave detailMap (replaces coarse burlap `os_cloth`), crisp grazing sheen
    // along sharp cloth fold ridges, subtle thin-fabric lamplight translucency, and grounded
    // bone-cotton albedo so tailoring seams, wet shoulders, and deep fold shadows pop cleanly!
    material.albedoColor.set(0.7, 0.7, 0.69);
    material.backFaceCulling = false;
    material.twoSidedLighting = true;
    material.metallicF0Factor = 0.22;
    material.specularIntensity = 0.85;
    material.environmentIntensity = 0.18;
    material.ambientTextureImpactOnAnalyticalLights = 0.92;
    if (material.bumpTexture) material.bumpTexture.level = 1.3;
    material.sheen.isEnabled = true;
    material.sheen.intensity = 0.26;
    material.sheen.roughness = 0.68;
    material.sheen.albedoScaling = true;
    material.sheen.color.set(0.86, 0.87, 0.88);
    material.subSurface.isTranslucencyEnabled = true;
    material.subSurface.translucencyIntensity = 0.075;
    material.subSurface.useAlbedoToTintTranslucency = true;
    material.detailMap.texture = shrineCottonWeave(material.getScene());
    material.detailMap.diffuseBlendLevel = 0.28;
    material.detailMap.bumpLevel = 0.6;
    material.detailMap.roughnessBlendLevel = 0.16;
    material.detailMap.isEnabled = true;
  }
}

const MIST_TEX_NAME = "T_old_shrine_girl_shadow_mist";

/** Organic multi-lobed dark forest shadow-smoke veil shared across all three apparitions. */
function getMistTexture(scene: Scene): DynamicTexture {
  const existing = scene.textures.find((t) => t.name === MIST_TEX_NAME);
  if (existing instanceof DynamicTexture) return existing;
  const size = 128;
  const tex = new DynamicTexture(MIST_TEX_NAME, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, size, size);
  const lobes: readonly (readonly [number, number, number, number])[] = [
    [0.5, 0.52, 0.45, 0.62],
    [0.36, 0.44, 0.3, 0.42],
    [0.64, 0.46, 0.28, 0.38],
    [0.48, 0.68, 0.34, 0.48],
    [0.55, 0.34, 0.24, 0.3],
  ];
  for (const [cx, cy, r, peak] of lobes) {
    const g = ctx.createRadialGradient(size * cx, size * cy, 3, size * cx, size * cy, size * r);
    g.addColorStop(0, `rgba(148, 156, 168, ${peak})`);
    g.addColorStop(0.5, `rgba(110, 118, 130, ${peak * 0.46})`);
    g.addColorStop(1, "rgba(74, 80, 90, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  tex.hasAlpha = true;
  tex.update();
  return tex;
}

interface TrackedMaterial {
  readonly material: PBRMaterial;
  readonly isHair: boolean;
  readonly isEyes: boolean;
  readonly baseAlbedo: Color3;
  readonly baseClearCoat: number;
}

/**
 * Runtime controller for one white-girl apparition (`seated`, `standing`, or `passer`):
 * - Zero-hitch WebGPU materialization & silky C2 hardware-blended dissolve (never mutates
 *   `alphaCutOff`, `transparencyMode`, or `needDepthPrePass` at runtime; pre-warms both solid &
 *   fading WebGPU pipelines via `setWarmMode()`)
 * - Deterministic `alphaIndex` depth-prepass ordering so inner cavities (teeth, eyeball backs,
 *   back hair behind shoulders) are Z-culled with zero bleed-through at mid-alpha
 * - Dedicated low-diffuse, crisp-specular horror catchlight so wet corneas glint inside shadow
 * - Dark organic forest shadow-mist veil during appear & vanish (zero bright blue sci-fi glow!)
 * - Dead-still close-range breathing freeze, deliberate seated Kubrick head-lift & crooked neck
 *   tilt, and slow-then-snap over-the-shoulder neck turns whenever Sora approaches from behind
 * - Emits proximity/stare cold chill (`0–1`) to make Sora's kerosene flame tremble organically
 */
export class ShrineGirlPresence {
  readonly state: ShrineGirlState;
  chill = 0;

  private readonly scene: Scene;
  private readonly materials: TrackedMaterial[];
  private readonly mistMat: PBRMaterial;
  private readonly mistPlanes: Mesh[];
  private readonly mistBaseY: number[];
  private readonly mistBaseRotY: number[];
  private readonly glintLight: PointLight;
  private readonly bodyBasePos: Vector3;
  private readonly headBasePos: Vector3;
  private readonly invRoot = new Matrix();
  private readonly localEye = new Vector3();
  private readonly headWorld = new Vector3();
  private readonly toEye = new Vector3();
  private readonly sideVec = new Vector3();
  private headYaw = 0;
  private headPitch = 0;
  private headRoll = 0;
  private torsoYaw = 0;
  private breathAmp = 1;
  private overShoulderSign: -1 | 1 | null = null;
  private lastAlpha = -1;
  private bodyExcludedFromPrePass = false;
  private hairExcludedFromPrePass = false;

  constructor(
    scene: Scene,
    readonly figure: Figure,
    behavior: GirlBehavior,
  ) {
    this.scene = scene;
    this.state = new ShrineGirlState(behavior);
    this.bodyBasePos = figure.body.position.clone();
    this.headBasePos = figure.head.position.clone();

    const seen = new Set<PBRMaterial>();
    this.materials = [];
    for (const mesh of figure.meshes) {
      const mat = mesh.material;
      if (mat instanceof PBRMaterial) {
        const matName = mat.name;
        // Deterministic transparent sort order paired with constant `needDepthPrePass = true`:
        // outer shell (face/skin/dress) writes depth FIRST so interior cavities (eyeball backs,
        // teeth behind lips, back hair behind shoulders) are Z-culled with zero bleed-through.
        if (/_hair$/.test(matName)) mesh.alphaIndex = 16;
        else if (/_teeth$/.test(matName)) mesh.alphaIndex = 14;
        else if (/_(eyes|brows|lashes|hair_base)$/.test(matName)) mesh.alphaIndex = 12;
        else mesh.alphaIndex = 10;

        if (!seen.has(mat)) {
          seen.add(mat);
          // Keep `needDepthPrePass` CONSTANT upfront on ALL offering materials (including `_hair`
          // in `PBRMATERIAL_ALPHATESTANDBLEND`) so dissolves never bleed back-faces or trigger
          // synchronous WebGPU depth-prepass pipeline compiles!
          mat.needDepthPrePass = true;
          this.materials.push({
            material: mat,
            isHair: /_hair$/.test(matName),
            isEyes: /_eyes$/.test(matName),
            baseAlbedo: mat.albedoColor.clone(),
            baseClearCoat: mat.clearCoat.isEnabled ? mat.clearCoat.intensity : 0,
          });
        }
      }
    }

    // Dedicated eye-level wet-specular catchlight sculpting ONLY this figure (always enabled at
    // intensity 0 when hidden for zero shader toggles): near-zero diffuse (never spotlights crown
    // parting or washes out skin!) + blazing crisp specular catching her glossy wet corneas.
    this.glintLight = new PointLight(`old_shrine_${behavior}_glint`, Vector3.Zero(), scene);
    this.glintLight.diffuse.set(0.025, 0.03, 0.036);
    this.glintLight.specular.set(1.85, 1.9, 2.0);
    this.glintLight.range = 5.5;
    this.glintLight.intensity = 0;
    this.glintLight.renderPriority = 9;
    this.glintLight.shadowEnabled = false;
    this.glintLight.includedOnlyMeshes = [...figure.meshes];

    // Crossed dark forest shadow-mist wisps that curl off her ONLY during appear & vanish.
    const mistTex = getMistTexture(scene);
    this.mistMat = new PBRMaterial(`M_old_shrine_${behavior}_mist`, scene);
    this.mistMat.unlit = true;
    this.mistMat.albedoColor = Color3.Black();
    this.mistMat.emissiveTexture = mistTex;
    this.mistMat.opacityTexture = mistTex;
    // Deep cold charcoal night-smoke (ZERO bright glowing blue sci-fi aura!)
    this.mistMat.emissiveColor = new Color3(0.055, 0.062, 0.072);
    this.mistMat.alpha = 0;
    this.mistMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.mistMat.alphaMode = Constants.ALPHA_COMBINE;
    this.mistMat.disableDepthWrite = true;
    this.mistMat.backFaceCulling = false;

    const specs =
      behavior === "seated"
        ? [
            { y: 0.36, w: 0.94, h: 0.88, rotY: 0.15 },
            { y: 0.58, w: 0.84, h: 0.8, rotY: 1.15 },
          ]
        : [
            { y: 0.42, w: 1.22, h: 1.08, rotY: 0.1 },
            { y: 0.94, w: 1.08, h: 1.18, rotY: 1.1 },
            { y: 1.28, w: 0.94, h: 0.98, rotY: -0.95 },
          ];
    this.mistBaseY = specs.map((s) => s.y);
    this.mistBaseRotY = specs.map((s) => s.rotY);
    this.mistPlanes = specs.map((s, idx) => {
      const plane = CreatePlane(
        `old_shrine_${behavior}_mist_${idx}`,
        { width: s.w, height: s.h },
        scene,
      );
      plane.parent = figure.root;
      plane.position.set(0, s.y, 0.04);
      plane.rotation.y = s.rotY;
      plane.material = this.mistMat;
      plane.alphaIndex = 20;
      plane.isPickable = false;
      plane.receiveShadows = false;
      plane.setEnabled(false);
      return plane;
    });

    this.hideInstant();
    scene.onDisposeObservable.addOnce(() => this.clearPrePassExclusions());
  }

  get active(): boolean {
    return this.state.active;
  }

  /** True while her body is appearing, present, or still visibly dissolving (before mist-only linger). */
  get bodyVisible(): boolean {
    return this.state.active && (this.state.phase !== "vanishing" || this.lastAlpha > 0.02);
  }

  /**
   * Re-locks wet hair single-sided lighting & smooth-cornea specular AA off after `keepSurfaceDetail`
   * flushes its initial scene-material pass.
   */
  enforceMaterialFlags(): void {
    for (const tracked of this.materials) {
      if (tracked.isHair && tracked.material.twoSidedLighting) {
        tracked.material.twoSidedLighting = false;
      }
      if (tracked.isEyes && tracked.material.enableSpecularAntiAliasing) {
        tracked.material.enableSpecularAntiAliasing = false;
      }
    }
  }

  /**
   * Deterministically poses this apparition into a static warmup state (`solid`, `fading`, or
   * `hidden`) for dedicated shrine-clearing `warmSceneViews` passes (ZERO per-frame oscillation!).
   */
  setWarmMode(mode: "hidden" | "solid" | "fading"): void {
    if (mode === "hidden") {
      this.hideInstant();
      return;
    }
    this.enforceMaterialFlags();
    this.figure.root.setEnabled(true);
    this.figure.root.computeWorldMatrix(true);
    this.glintLight.position.copyFrom(this.figure.root.getAbsolutePosition());
    this.glintLight.position.y += 1.3;
    this.glintLight.intensity = mode === "solid" ? 1.0 : 0.55;
    this.lastAlpha = -1;
    if (mode === "solid") {
      this.applyOpacity(1);
      this.applyMist(0, 0, 0);
    } else {
      this.applyOpacity(0.5);
      this.applyMist(0.65, 1.0, 0);
    }
  }

  appear(instant = false): void {
    this.state.appear(instant);
    this.headYaw = 0;
    this.headPitch = this.state.behavior === "seated" ? 0.34 : 0.1;
    this.headRoll = this.state.behavior === "seated" ? 0.06 : -0.05;
    this.torsoYaw = 0;
    this.breathAmp = 1;
    this.overShoulderSign = null;
    this.figure.head.rotation.set(this.headPitch, this.headYaw, this.headRoll);
    this.figure.body.position.copyFrom(this.bodyBasePos);
    this.figure.body.rotation.set(0, 0, 0);
    this.figure.head.position.copyFrom(this.headBasePos);
    this.figure.root.setEnabled(true);
    this.lastAlpha = -1;
    this.applyOpacity(instant ? 1 : 0);
  }

  vanish(style: VanishStyle = "scary"): void {
    if (!this.state.active) return;
    this.state.vanish(style);
  }

  hideInstant(): void {
    this.state.hideInstant();
    this.chill = 0;
    this.headYaw = 0;
    this.headPitch = 0;
    this.headRoll = 0;
    this.torsoYaw = 0;
    this.breathAmp = 1;
    this.overShoulderSign = null;
    this.glintLight.intensity = 0;
    this.figure.head.rotation.set(0, 0, 0);
    this.figure.body.position.copyFrom(this.bodyBasePos);
    this.figure.body.rotation.set(0, 0, 0);
    this.figure.head.position.copyFrom(this.headBasePos);
    this.lastAlpha = -1;
    this.applyOpacity(0);
    this.applyMist(0, 0, 0);
    this.figure.root.setEnabled(false);
  }

  /**
   * Advances materialization, flame-synced dissolve, close-range breath freeze, eye-lock /
   * over-shoulder neck tracking, dedicated wet-eye catchlight, and cold dark shadow-mist veil.
   */
  update(
    dt: number,
    time: number,
    eye: Vector3,
    lookedAt: boolean,
  ): { readonly shouldPlayTurnCue: boolean; readonly shouldPlayCockCue: boolean } {
    if (!this.state.active) {
      this.chill = 0;
      this.glintLight.intensity = 0;
      return { shouldPlayTurnCue: false, shouldPlayCockCue: false };
    }

    const rootWorld = this.figure.root.computeWorldMatrix(true);
    const rootPos = this.figure.root.getAbsolutePosition();
    const distance = Vector3.Distance(eye, rootPos);
    rootWorld.invertToRef(this.invRoot);
    Vector3.TransformCoordinatesToRef(eye, this.invRoot, this.localEye);

    const rawYaw = Math.atan2(this.localEye.x, this.localEye.z);
    const fromBehind =
      this.state.behavior === "passer" ||
      (this.state.behavior === "standing" &&
        (Math.abs(rawYaw) > 1.0 || this.overShoulderSign !== null));

    const step = this.state.step({ dt, time, lookedAt, distance, fromBehind });
    this.chill = step.chill;

    if (!this.state.active) {
      this.hideInstant();
      return { shouldPlayTurnCue: false, shouldPlayCockCue: false };
    }

    // Latch over-shoulder turn side once engaged from behind so slight player sidesteps
    // across ±π never helicopter-flip her head through her chest! For back-approached `standing`
    // in the clearing, always turn over her LEFT shoulder (`-1`) so her face and glinting wet
    // eyes sweep screen-left straight into Sora's left-held hurricane lamp beam!
    if (fromBehind && (lookedAt || this.state.engaged) && this.overShoulderSign === null) {
      this.overShoulderSign =
        this.state.behavior === "standing" ? -1 : this.localEye.x > 1.8 ? 1 : -1;
    }

    this.applyOpacity(step.alpha);

    // Dead-still corpse breathing freeze when Sora stares closely (< 3.2 m), otherwise slow shallow breath.
    const freezeTarget =
      (lookedAt || this.state.engaged) && distance < GIRL_PRESENCE.breathFreezeRange ? 0 : 1;
    this.breathAmp += (freezeTarget - this.breathAmp) * (1 - Math.exp(-dt * 4.5));
    const breathPhase =
      time * GIRL_PRESENCE.breathRate + (this.state.behavior === "seated" ? 0.8 : 0);
    const breath = Math.sin(breathPhase) * this.breathAmp;
    const liftY = breath * GIRL_PRESENCE.breathLift;
    const swayZ = Math.sin(breathPhase * 0.5) * 0.007 * this.breathAmp;

    // Always drift AWAY from Sora into the shadows during scary dissolve (never toward the camera!).
    const driftDir =
      this.state.behavior === "passer"
        ? 1
        : this.state.behavior === "standing" && this.localEye.z < 0
          ? 1
          : -1;
    const driftZ = driftDir * step.drift * GIRL_PRESENCE.vanishDrift;
    const sinkY = -step.drift * GIRL_PRESENCE.vanishSink;
    const leanX =
      this.state.behavior === "standing" && this.state.engaged && !fromBehind
        ? 0.038 * smoothstep(this.state.stareTime / 1.3)
        : 0;

    // Smooth anatomical neck & coupled torso tracking toward Sora's eyes.
    const target = computeTargetHeadAngles(
      this.state.behavior,
      this.localEye,
      this.headBasePos.y,
      lookedAt || this.state.engaged,
      this.state.stareTime,
      time,
      {
        turnSign: this.overShoulderSign ?? undefined,
        snap: step.snap,
      },
    );
    const neckSpeed =
      step.snap > 0.1
        ? 14.0
        : fromBehind && this.state.stareTime > 0.3
          ? 7.8
          : this.state.behavior === "seated"
            ? 3.8
            : 4.8;
    const damp = 1 - Math.exp(-dt * neckSpeed);
    this.headYaw += (target.yaw - this.headYaw) * damp;
    this.headPitch += (target.pitch - this.headPitch) * damp;
    this.headRoll += (target.roll - this.headRoll) * damp;
    this.torsoYaw += (target.torsoYaw - this.torsoYaw) * (1 - Math.exp(-dt * 5.2));

    this.figure.body.position.set(
      this.bodyBasePos.x,
      this.bodyBasePos.y + liftY + sinkY,
      this.bodyBasePos.z + driftZ,
    );
    this.figure.body.rotation.set(leanX + breath * 0.005, this.torsoYaw, swayZ);

    // Rotate head pivot offset by the exact same `torsoYaw` so neck stays 0 mm locked to the collar!
    const cosT = Math.cos(this.torsoYaw);
    const sinT = Math.sin(this.torsoYaw);
    const hx = this.headBasePos.x * cosT + this.headBasePos.z * sinT;
    const hz = -this.headBasePos.x * sinT + this.headBasePos.z * cosT;
    this.figure.head.position.set(hx, this.headBasePos.y + liftY * 1.12 + sinkY, hz + driftZ);
    this.figure.head.rotation.set(this.headPitch, this.headYaw, this.headRoll);

    this.updateGlintLight(eye, step.alpha, lookedAt || this.state.engaged);
    this.applyMist(step.mist, time, driftZ);
    return {
      shouldPlayTurnCue: step.shouldPlayTurnCue,
      shouldPlayCockCue: step.shouldPlayCockCue,
    };
  }

  private updateGlintLight(eye: Vector3, alpha: number, stared: boolean): void {
    if (alpha <= 1e-4) {
      this.glintLight.intensity = 0;
      return;
    }
    this.figure.head.computeWorldMatrix(true);
    this.headWorld.copyFrom(this.figure.head.getAbsolutePosition());
    // Eye height sits ~0.10 m above the neck pivot; place the specular catchlight slightly BELOW
    // eye level (cheek/lower-lid height, matching Sora's held lamp & shrine embers) so it shines
    // underneath her shadowed brow ridge straight onto both wet corneas without hitting her scalp!
    this.headWorld.y += 0.1;
    this.toEye.set(eye.x - this.headWorld.x, eye.y - this.headWorld.y, eye.z - this.headWorld.z);
    const len = this.toEye.length();
    if (len > 1e-3) this.toEye.scaleInPlace(1 / len);
    else this.toEye.set(0, 0, 1);
    // `-sideVec` points screen-left (toward Sora's left-held hurricane lamp).
    this.sideVec.set(-this.toEye.z, 0, this.toEye.x);
    const sLen = Math.hypot(this.sideVec.x, this.sideVec.z);
    if (sLen > 1e-3) this.sideVec.scaleInPlace(1 / sLen);

    const reach = Math.min(1.05, Math.max(0.55, len * 0.45));
    this.glintLight.position.set(
      this.headWorld.x + this.toEye.x * reach - this.sideVec.x * 0.14,
      this.headWorld.y - 0.03,
      this.headWorld.z + this.toEye.z * reach - this.sideVec.z * 0.14,
    );
    const base = this.state.behavior === "seated" ? 1.25 : 1.05;
    const stareBoost = stared ? 1.0 : 0.72;
    // Wet eye-glint fades smoothly in C2 harmony with her silhouette before darkness claims her.
    this.glintLight.intensity = base * stareBoost * Math.pow(smootherstep(alpha), 1.35);
  }

  private applyOpacity(alpha: number): void {
    const a = clamp(alpha, 0, 1);
    if (
      Math.abs(a - this.lastAlpha) < 1e-4 &&
      !(a === 0 && this.lastAlpha !== 0) &&
      !(a === 1 && this.lastAlpha !== 1)
    ) {
      return;
    }
    this.lastAlpha = a;

    const visible = a > 1e-4;
    const solid = a >= 1 - 1e-4;

    this.syncPrePassExclusions(visible && !solid);

    for (const mesh of this.figure.meshes) {
      mesh.isVisible = visible;
      mesh.visibility = solid ? 1 : a;
    }

    // 100% zero-dirty-flag GPU uniform updates ONLY! NEVER mutate `alphaCutOff`,
    // `transparencyMode`, `needDepthPrePass`, `environmentIntensity`, or `specularIntensity`
    // during dissolve. `transparencyMode = null` on opaque parts + `PBRMATERIAL_ALPHATESTANDBLEND`
    // on `_hair` (with constant `needDepthPrePass = true`) engage hardware alpha blending cleanly
    // from `mesh.visibility` with zero shader recompiles, while in-place `Color3.LerpToRef` and
    // `clearCoat.intensity` gently draw her color and wet sheen into forest darkness.
    const fadeEase = solid ? 1 : smootherstep(a);
    const tone = solid ? 1 : 0.16 + 0.84 * fadeEase;
    const coatScale = solid ? 1 : fadeEase * fadeEase;
    const eyeCoatScale = solid ? 1 : Math.pow(fadeEase, 1.35);

    for (const tracked of this.materials) {
      const mat = tracked.material;
      if (tracked.isHair && mat.twoSidedLighting) mat.twoSidedLighting = false;
      if (tracked.isEyes && mat.enableSpecularAntiAliasing) mat.enableSpecularAntiAliasing = false;
      Color3.LerpToRef(SHADOW_CHARCOAL, tracked.baseAlbedo, tone, mat.albedoColor);
      if (tracked.baseClearCoat > 0) {
        mat.clearCoat.intensity =
          tracked.baseClearCoat * (tracked.isEyes ? eyeCoatScale : coatScale);
      }
    }
  }

  /**
   * Prevents VolumetricFog `PREPASS_DEPTH` cutouts during dissolve:
   * - `_hair` (`PBRMATERIAL_ALPHATESTANDBLEND`) is ALWAYS excluded from `PrePassRenderer` MRT depth
   *   writes because Babylon's `pbrBlockPrePass` hardcodes `writeGeometryInfo = 1.0` under
   *   `#ifdef ALPHATEST`, which otherwise punches a solid pitch-black hair cutout through night fog
   *   even at 3% opacity! Solid skull/face/dress (`_hair_base`, `_face`, `_body`) still write
   *   depth while she is solid (`alpha = 1`).
   * - Non-hair offering materials are excluded whenever `0 < alpha < 1` (appearing or vanishing) so
   *   Babylon's `finalColor.a > 0.40` prepass threshold never causes a single-frame mid-fade fog
   *   jump; `setWarmMode("solid" | "fading")` pre-warms both `[true, true]` and `[true, false]`
   *   WebGPU attachment states with zero runtime pipeline hitches.
   */
  private syncPrePassExclusions(fading: boolean): void {
    const prePass = this.scene.prePassRenderer;
    if (!prePass) return;
    const excluded = prePass.excludedMaterials;

    if (!this.hairExcludedFromPrePass) {
      for (const tracked of this.materials) {
        if (tracked.isHair && !excluded.includes(tracked.material)) {
          excluded.push(tracked.material);
        }
      }
      this.hairExcludedFromPrePass = true;
    }

    if (fading === this.bodyExcludedFromPrePass) return;
    this.bodyExcludedFromPrePass = fading;
    for (const tracked of this.materials) {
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
    for (const tracked of this.materials) {
      const idx = excluded.indexOf(tracked.material);
      if (idx !== -1) excluded.splice(idx, 1);
    }
    this.bodyExcludedFromPrePass = false;
    this.hairExcludedFromPrePass = false;
  }

  private applyMist(mist: number, time: number, driftZ: number): void {
    const show = mist > 0.002;
    // Dark smoky shadow veil via ALPHA_COMBINE (zero bright blue halo!).
    this.mistMat.alpha = show ? mist * 0.22 : 0;
    for (let i = 0; i < this.mistPlanes.length; i++) {
      const plane = this.mistPlanes[i];
      if (plane.isEnabled() !== show) plane.setEnabled(show);
      if (!show) continue;
      const grow = 0.92 + 0.34 * (1 - mist * 0.4) + 0.04 * Math.sin(time * 1.4 + i * 2.2);
      plane.scaling.set(grow, grow, 1);
      plane.position.set(
        Math.sin(time * 0.85 + i * 2.1) * 0.08,
        this.mistBaseY[i] + (1 - mist) * 0.16,
        0.04 + driftZ,
      );
      plane.rotation.y = this.mistBaseRotY[i] + time * 0.16 * (i % 2 === 0 ? 1 : -1);
    }
  }
}
