import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector2, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";

/** Inner brick shaft radius (metres) matching `tools/areas/village_well.py` (`R_IN = 0.56`). */
export const WELL_SHAFT_RADIUS = 0.56;

export type WellShaftCue = "scrape" | "hush" | null;

export interface WellShaftSense {
  /** True pre-appeasement and pre-seal (once appeased or at dawn, the shaft rests quiet). */
  readonly active: boolean;
  /** Horizontal distance from Sora to the brick well centre (m). */
  readonly distance: number;
  /** Downward camera pitch cosine (`-forward.y`, > 0.42 looking down into the shaft). */
  readonly lookingDown: number;
  /** Horizontal facing alignment toward well centre (-1..1). */
  readonly facingWell: number;
  /** True when Sora's kerosene lamp is lit. */
  readonly lampOpen: boolean;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/**
 * Pure psychological dread state for the bottomless brick well (NO pop-up ghost):
 * - Approaching within 2.5–6.2 m (without peering in) emits an occasional faint wet scrape /
 *   water stir from deep down the dark shaft.
 * - The moment Sora leans over the brick rim to peer straight down, the sound cuts dead silent
 *   (`"hush"`) and a fleeting pale submerged silk/hair shimmer glints deep in the abyss before
 *   quietly sinking away into pitch blackness if she stares.
 */
export class WellShaftDread {
  /** 0–1 fleeting deep-shaft shimmer intensity fed to the WellAbyss WGSL/GLSL shader. */
  shimmer = 0;
  /** 0–1 subtle kerosene flame cold tremor while peering into the haunted shaft. */
  chill = 0;
  /** 0–1 subtle dread score pressure while peering into the haunted shaft. */
  dread = 0;
  /** True when Sora is leaning over the rim looking into the shaft. */
  peering = false;

  private glimpsePhase: "ready" | "rising" | "holding" | "sinking" | "spent" = "ready";
  private glimpseTime = 0;
  private scrapeCooldown = 5.5;
  private scrapedRecently = false;

  reset(): void {
    this.shimmer = 0;
    this.chill = 0;
    this.dread = 0;
    this.peering = false;
    this.glimpsePhase = "ready";
    this.glimpseTime = 0;
    this.scrapeCooldown = 5.5;
    this.scrapedRecently = false;
  }

  update(dt: number, sense: WellShaftSense): WellShaftCue {
    const step = Math.max(0, Math.min(0.1, dt));
    if (!sense.active) {
      this.peering = false;
      this.shimmer = Math.max(0, this.shimmer - step * 1.8);
      this.chill = Math.max(0, this.chill - step * 2.2);
      this.dread = Math.max(0, this.dread - step * 2.2);
      return null;
    }

    const wasPeering = this.peering;
    this.peering = sense.distance < 2.65 && sense.lookingDown > 0.3 && sense.facingWell > 0.45;

    let cue: WellShaftCue = null;

    // Rearm the fleeting glimpse once Sora has walked away from the well (> 5.0 m).
    if (this.glimpsePhase === "spent" && sense.distance > 5.0) {
      this.glimpsePhase = "ready";
      this.glimpseTime = 0;
    }

    if (this.peering) {
      if (!wasPeering && (this.scrapedRecently || this.glimpsePhase === "ready")) {
        cue = "hush";
        this.scrapedRecently = false;
      }
      if (this.glimpsePhase === "ready") {
        this.glimpsePhase = "rising";
        this.glimpseTime = 0;
      }
    } else if (sense.distance >= 2.4 && sense.distance <= 6.2) {
      this.scrapeCooldown -= step;
      if (this.scrapeCooldown <= 0) {
        this.scrapeCooldown = 13.5;
        this.scrapedRecently = true;
        cue = "scrape";
      }
    }

    if (this.glimpsePhase === "rising") {
      this.glimpseTime += step;
      const u = clamp01(this.glimpseTime / 0.55);
      this.shimmer = u * u * (3 - 2 * u) * 0.9;
      if (!this.peering) {
        this.glimpsePhase = "sinking";
        this.glimpseTime = 0;
      } else if (this.glimpseTime >= 0.55) {
        this.glimpsePhase = "holding";
        this.glimpseTime = 0;
      }
    } else if (this.glimpsePhase === "holding") {
      this.glimpseTime += step;
      this.shimmer = 0.94;
      if (!this.peering || this.glimpseTime >= 1.6) {
        this.glimpsePhase = "sinking";
        this.glimpseTime = 0;
      }
    } else if (this.glimpsePhase === "sinking") {
      this.glimpseTime += step;
      const u = clamp01(this.glimpseTime / 1.8);
      this.shimmer = (1 - u * u * (3 - 2 * u)) * 0.94;
      if (this.glimpseTime >= 1.8) {
        this.shimmer = 0;
        this.glimpsePhase = "spent";
      }
    } else {
      this.shimmer = 0;
    }

    const k = 1 - Math.exp(-step * 4.0);
    const chillTarget = this.peering ? (sense.lampOpen ? 0.36 : 0.22) + this.shimmer * 0.14 : 0;
    const dreadTarget = this.peering ? 0.28 + this.shimmer * 0.16 : 0;
    this.chill += (chillTarget - this.chill) * k;
    this.dread += (dreadTarget - this.dread) * k;
    return cue;
  }
}

/**
 * Analytical infinite-shaft parallax plugin (WebGPU WGSL + WebGL GLSL) for the brick village well.
 *
 * The yard terrain runs beneath the well curb, so the GLB originally capped the shaft with shallow
 * water barely 50 cm below the coping. Replacing that cap with this portal disc raytraces an
 * infinitely deep cylindrical brick shaft straight downward from the player's eye — producing true
 * 3D parallax brick courses that shrink and fade into total pitch-black darkness with no visible
 * bottom from any angle or lamp position.
 */
export class WellAbyssPlugin extends MaterialPluginBase {
  readonly center = new Vector3(-9.5, 0.19, 33.0);
  radius = WELL_SHAFT_RADIUS;
  readonly lampPos = new Vector3(-9.5, 1.5, 33.0);
  readonly facingXZ = new Vector2(0, 1);
  lampIntensity = 0;
  emberGlow = 0;
  time = 0;
  dreadShimmer = 0;

  constructor(material: PBRMaterial) {
    super(material, "WellAbyss", 210, {}, true, true);
    this.doNotSerialize = true;
  }

  override isCompatible(): boolean {
    return true;
  }

  override getClassName(): string {
    return "WellAbyssPlugin";
  }

  override getUniforms() {
    return {
      ubo: [
        { name: "wellCenter", size: 3, type: "vec3" },
        { name: "wellRadius", size: 1, type: "float" },
        { name: "wellLampPos", size: 3, type: "vec3" },
        { name: "wellFacingXZ", size: 2, type: "vec2" },
        { name: "wellLampIntensity", size: 1, type: "float" },
        { name: "wellEmberGlow", size: 1, type: "float" },
        { name: "wellTime", size: 1, type: "float" },
        { name: "wellDread", size: 1, type: "float" },
      ],
      fragment: `
        uniform vec3 wellCenter;
        uniform float wellRadius;
        uniform vec3 wellLampPos;
        uniform vec2 wellFacingXZ;
        uniform float wellLampIntensity;
        uniform float wellEmberGlow;
        uniform float wellTime;
        uniform float wellDread;
      `,
    };
  }

  override bindForSubMesh(buffer: UniformBuffer): void {
    buffer.updateVector3("wellCenter", this.center);
    buffer.updateFloat("wellRadius", this.radius);
    buffer.updateVector3("wellLampPos", this.lampPos);
    buffer.updateFloat2("wellFacingXZ", this.facingXZ.x, this.facingXZ.y);
    buffer.updateFloat("wellLampIntensity", this.lampIntensity);
    buffer.updateFloat("wellEmberGlow", this.emberGlow);
    buffer.updateFloat("wellTime", this.time);
    buffer.updateFloat("wellDread", this.dreadShimmer);
  }

  override getCustomCode(type: string, language: ShaderLanguage): Record<string, string> | null {
    if (type !== "fragment") return null;
    if (language === ShaderLanguage.WGSL) {
      return {
        CUSTOM_FRAGMENT_DEFINITIONS: `
          fn wellHash21(p: vec2f) -> f32 {
            let h = dot(p, vec2f(127.1, 311.7));
            return fract(sin(h) * 43758.5453123);
          }

          // Spec-safe descending smoothstep (WGSL smoothstep requires low < high; inverted args are UB/NaN on Metal!).
          fn wellFalloff(low: f32, high: f32, x: f32) -> f32 {
            return 1.0 - smoothstep(low, high, x);
          }

          fn wellWaterColor(
            dpNorm: vec2f,
            facingXZ: vec2f,
            lampIntensity: f32,
            emberGlow: f32,
            wellTime: f32,
            wellDread: f32
          ) -> vec3f {
            let pr = length(dpNorm);
            let meniscus = wellFalloff(0.72, 1.0, pr);
            // Camera-oriented water basis: up2 points away from Sora (screen up), right2 points screen right.
            let fLen = max(length(facingXZ), 0.0001);
            let fUnit = facingXZ / fLen;
            let up2 = -fUnit;
            let right2 = vec2f(up2.y, -up2.x);
            let sx = dot(dpNorm, right2);
            let sy = dot(dpNorm, up2);

            // Subtle dark groundwater ripples + expanding dread tremor rings.
            let w1 = sin(sx * 11.0 + sy * 7.0 + wellTime * 1.35) * 0.5
              + cos(sx * 8.5 - sy * 12.5 - wellTime * 1.1) * 0.5;
            let w2 = sin(pr * 13.5 - wellTime * 2.1 + w1 * 1.15);
            let refractOff = vec2f(
              sin(sy * 13.0 + wellTime * 1.6) * 0.02 + w1 * 0.011,
              cos(sx * 12.0 - wellTime * 1.4) * 0.02 + w2 * 0.009
            );

            // Deep pitch-black groundwater mirror catching a faint warm lantern shimmer.
            let lampDelta = dpNorm - fUnit * 0.14 + refractOff * 2.0;
            let lampGlint = exp(-dot(lampDelta, lampDelta) * 8.5)
              * (0.55 + 0.45 * w2) * (0.055 * lampIntensity + 0.025 * emberGlow);
            var col = vec3f(0.004, 0.006, 0.008) + vec3f(0.95, 0.62, 0.28) * lampGlint;

            if (wellDread > 0.004) {
              // Photorealistic drowned woman's face submerged beneath rippling black groundwater, oriented upright toward camera.
              let p = vec2f(sx, sy - 0.22) + refractOff * (0.68 - 0.18 * wellDread);
              let span = 0.92;
              let faceUv = vec2f(0.5 + p.x / span, 0.5 + p.y / span);
              let edgeMask = wellFalloff(0.4, 0.495, max(abs(faceUv.x - 0.5), abs(faceUv.y - 0.5)));
              var faceCol = vec3f(0.0, 0.0, 0.0);
              #ifdef ALBEDO
              let sampleUv = clamp(faceUv, vec2f(0.002, 0.002), vec2f(0.998, 0.998));
              let raw = textureSampleLevel(albedoSampler, albedoSamplerSampler, sampleUv, 0.0).rgb;
              // Preserve rich dark-water shadow depth (sRGB -> linear) and tint cold beneath murky well water.
              let faceLin = raw * raw;
              let waterShadow = 0.84 + 0.16 * sin(sx * 16.0 - sy * 13.0 + wellTime * 1.45);
              faceCol = faceLin * vec3f(0.88, 0.95, 1.05) * waterShadow * edgeMask * 1.95;
              #endif

              // Delicate glossy surface meniscus ripples floating OVER the submerged face.
              let rw = max(0.0, w2);
              let rw2 = rw * rw;
              let rippleSheen = rw2 * rw2 * rw2 * wellFalloff(0.26, 0.95, pr) * 0.04;
              let lampLift = 0.62 + 0.48 * lampIntensity;
              col = col + (faceCol + vec3f(0.14, 0.19, 0.25) * rippleSheen) * wellDread * lampLift;
            }
            return col * meniscus;
          }

          fn wellAbyssColor(
            fragPos: vec3f,
            viewDirW: vec3f,
            center: vec3f,
            radius: f32,
            lampPos: vec3f,
            facingXZ: vec2f,
            lampIntensity: f32,
            emberGlow: f32,
            wellTime: f32,
            wellDread: f32
          ) -> vec3f {
            let rd = -normalize(viewDirW);
            let o = fragPos.xz - center.xz;
            let d = rd.xz;
            let a = dot(d, d);
            // Water surface sits ~1.25 m below the brick curb so standing players peering over the rim clearly see it.
            let waterDepth = 0.78;

            // Looking straight down: direct intersection with the deep groundwater surface.
            if (rd.y >= -0.002 || a <= 0.00001) {
              let tW = max((center.y - waterDepth - fragPos.y) / min(rd.y, -0.002), 0.0);
              let dpN = (fragPos.xz + rd.xz * tW - center.xz) / max(radius, 0.2);
              return wellWaterColor(dpN, facingXZ, lampIntensity, emberGlow, wellTime, wellDread);
            }

            let b = dot(o, d);
            let c = min(dot(o, o) - radius * radius, 0.0);
            let disc = max(b * b - a * c, 0.0);
            let tWall = (-b + sqrt(disc)) / a;
            let hit = fragPos + rd * tWall;
            let depth = max(0.0, center.y - hit.y);

            // Exact occlusion: only rays passing inside the cylinder down to waterDepth see the water surface.
            if (depth >= waterDepth) {
              let tW = max((center.y - waterDepth - fragPos.y) / min(rd.y, -0.002), 0.0);
              let dpN = (fragPos.xz + rd.xz * tW - center.xz) / max(radius, 0.2);
              return wellWaterColor(dpN, facingXZ, lampIntensity, emberGlow, wellTime, wellDread);
            }

            let rel = hit.xz - center.xz;
            let ang = atan2(rel.y, rel.x);
            let courseH = 0.075;
            let row = floor(depth / courseH);
            let rowF = fract(depth / courseH);
            let stagger = (row - floor(row * 0.5) * 2.0) * 0.5;
            let colRaw = (ang / 6.2831853 + 0.5) * 28.0 + stagger;
            let col = floor(colRaw);
            let colF = fract(colRaw);

            let hMortar = smoothstep(0.0, 0.11, rowF) * wellFalloff(0.89, 1.0, rowF);
            let vMortar = smoothstep(0.0, 0.08, colF) * wellFalloff(0.92, 1.0, colF);
            let brickMask = hMortar * vMortar;

            let grain = wellHash21(vec2f(col, row));
            let streak = 0.72 + 0.28 * sin(ang * 7.0 + depth * 1.4 + grain * 4.0);
            let baseBrick = mix(vec3f(0.11, 0.068, 0.052), vec3f(0.19, 0.115, 0.085), grain);
            let mortarCol = vec3f(0.032, 0.026, 0.022);
            let mossAmt = wellFalloff(0.0, 0.95, depth) * smoothstep(0.42, 0.9, sin(ang * 5.0 + 1.2) * 0.5 + 0.5) * 0.44;
            let wetBand = smoothstep(waterDepth - 0.95, waterDepth, depth);
            var albedo = mix(mortarCol, baseBrick, brickMask) * streak;
            albedo = mix(albedo, vec3f(0.05, 0.068, 0.038), mossAmt);
            albedo = albedo * (1.0 - 0.42 * wetBand);

            let rLen = max(length(rel), 0.0001);
            let nWall = vec3f(-rel.x / rLen, 0.0, -rel.y / rLen);
            let skyFalloff = exp(-depth * 2.35);
            var lit = albedo * vec3f(0.055, 0.068, 0.095) * skyFalloff;

            // Player kerosene lamp grazing down the damp inner brick shaft + subtle wet brick sheen.
            let toLamp = lampPos - hit;
            let dLamp = max(length(toLamp), 0.25);
            let lDir = toLamp / dLamp;
            let ndl = max(dot(nWall, lDir), 0.0);
            let mouthAccess = smoothstep(0.05, 0.65, lDir.y);
            let lampAtten = lampIntensity * mouthAccess / (1.0 + dLamp * dLamp * 1.35);
            let halfSum = lDir + viewDirW;
            let halfV = halfSum / max(length(halfSum), 0.0001);
            let ndh = max(dot(nWall, halfV), 0.0);
            let ndh4 = ndh * ndh * ndh * ndh;
            let wetSpec = ndh4 * ndh4 * ndh4 * (0.08 + 0.22 * wetBand) * brickMask;
            lit = lit + (albedo * (0.22 + 0.78 * ndl) + vec3f(wetSpec)) * vec3f(1.35, 0.82, 0.36) * lampAtten;

            // Delicate fine-grain water caustics grazing the damp bricks right above the waterline.
            let causticBand = smoothstep(waterDepth - 0.85, waterDepth - 0.18, depth) * wellFalloff(waterDepth - 0.05, waterDepth, depth);
            let cs = max(0.0, sin(depth * 18.0 - wellTime * 2.1 + sin(ang * 7.0 + depth * 3.1) * 1.9));
            let caustic = cs * cs * cs * cs * (0.45 + 0.55 * sin(ang * 9.0 - wellTime * 1.4 + depth * 4.2));
            lit = lit + vec3f(0.045, 0.068, 0.095) * max(0.0, caustic) * causticBand * wellDread * (0.45 + 0.55 * lampIntensity);

            // Subtle warm ember shimmer on the top wet bricks once the memorial incense burns.
            let emberAtten = emberGlow * exp(-depth * 1.85);
            lit = lit + albedo * vec3f(0.58, 0.32, 0.12) * emberAtten;

            let wallFade = exp(-depth * 0.82) * wellFalloff(waterDepth - 0.18, waterDepth, depth);
            return lit * wallFade;
          }
        `,
        CUSTOM_FRAGMENT_BEFORE_FOG: `
          finalColor = vec4f(
            wellAbyssColor(
              fragmentInputs.vPositionW,
              normalize(scene.vEyePosition.xyz - fragmentInputs.vPositionW),
              uniforms.wellCenter,
              uniforms.wellRadius,
              uniforms.wellLampPos,
              uniforms.wellFacingXZ,
              uniforms.wellLampIntensity,
              uniforms.wellEmberGlow,
              uniforms.wellTime,
              uniforms.wellDread
            ),
            1.0
          );
        `,
      };
    }

    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        float wellHash21(vec2 p) {
          float h = dot(p, vec2(127.1, 311.7));
          return fract(sin(h) * 43758.5453123);
        }

        float wellFalloff(float low, float high, float x) {
          return 1.0 - smoothstep(low, high, x);
        }

        vec3 wellWaterColor(
          vec2 dpNorm,
          vec2 facingXZ,
          float lampIntensity,
          float emberGlow,
          float wellTime,
          float wellDread
        ) {
          float pr = length(dpNorm);
          float meniscus = wellFalloff(0.72, 1.0, pr);
          float fLen = max(length(facingXZ), 0.0001);
          vec2 fUnit = facingXZ / fLen;
          vec2 up2 = -fUnit;
          vec2 right2 = vec2(up2.y, -up2.x);
          float sx = dot(dpNorm, right2);
          float sy = dot(dpNorm, up2);

          float w1 = sin(sx * 11.0 + sy * 7.0 + wellTime * 1.35) * 0.5
            + cos(sx * 8.5 - sy * 12.5 - wellTime * 1.1) * 0.5;
          float w2 = sin(pr * 13.5 - wellTime * 2.1 + w1 * 1.15);
          vec2 refractOff = vec2(
            sin(sy * 13.0 + wellTime * 1.6) * 0.02 + w1 * 0.011,
            cos(sx * 12.0 - wellTime * 1.4) * 0.02 + w2 * 0.009
          );

          vec2 lampDelta = dpNorm - fUnit * 0.14 + refractOff * 2.0;
          float lampGlint = exp(-dot(lampDelta, lampDelta) * 8.5)
            * (0.55 + 0.45 * w2) * (0.055 * lampIntensity + 0.025 * emberGlow);
          vec3 col = vec3(0.004, 0.006, 0.008) + vec3(0.95, 0.62, 0.28) * lampGlint;

          if (wellDread > 0.004) {
            vec2 p = vec2(sx, sy - 0.22) + refractOff * (0.68 - 0.18 * wellDread);
            float span = 0.92;
            vec2 faceUv = vec2(0.5 + p.x / span, 0.5 + p.y / span);
            float edgeMask = wellFalloff(0.4, 0.495, max(abs(faceUv.x - 0.5), abs(faceUv.y - 0.5)));
            vec3 faceCol = vec3(0.0);
            #ifdef ALBEDO
            vec2 sampleUv = clamp(faceUv, vec2(0.002), vec2(0.998));
            vec3 raw = texture2D(albedoSampler, sampleUv).rgb;
            vec3 faceLin = raw * raw;
            float waterShadow = 0.84 + 0.16 * sin(sx * 16.0 - sy * 13.0 + wellTime * 1.45);
            faceCol = faceLin * vec3(0.88, 0.95, 1.05) * waterShadow * edgeMask * 1.95;
            #endif

            float rw = max(0.0, w2);
            float rw2 = rw * rw;
            float rippleSheen = rw2 * rw2 * rw2 * wellFalloff(0.26, 0.95, pr) * 0.04;
            float lampLift = 0.62 + 0.48 * lampIntensity;
            col += (faceCol + vec3(0.14, 0.19, 0.25) * rippleSheen) * wellDread * lampLift;
          }
          return col * meniscus;
        }

        vec3 wellAbyssColor(
          vec3 fragPos,
          vec3 viewDirW,
          vec3 center,
          float radius,
          vec3 lampPos,
          vec2 facingXZ,
          float lampIntensity,
          float emberGlow,
          float wellTime,
          float wellDread
        ) {
          vec3 rd = -normalize(viewDirW);
          vec2 o = fragPos.xz - center.xz;
          vec2 d = rd.xz;
          float a = dot(d, d);
          float waterDepth = 0.78;

          if (rd.y >= -0.002 || a <= 0.00001) {
            float tW = max((center.y - waterDepth - fragPos.y) / min(rd.y, -0.002), 0.0);
            vec2 dpN = (fragPos.xz + rd.xz * tW - center.xz) / max(radius, 0.2);
            return wellWaterColor(dpN, facingXZ, lampIntensity, emberGlow, wellTime, wellDread);
          }

          float b = dot(o, d);
          float c = min(dot(o, o) - radius * radius, 0.0);
          float disc = max(b * b - a * c, 0.0);
          float tWall = (-b + sqrt(disc)) / a;
          vec3 hit = fragPos + rd * tWall;
          float depth = max(0.0, center.y - hit.y);

          if (depth >= waterDepth) {
            float tW = max((center.y - waterDepth - fragPos.y) / min(rd.y, -0.002), 0.0);
            vec2 dpN = (fragPos.xz + rd.xz * tW - center.xz) / max(radius, 0.2);
            return wellWaterColor(dpN, facingXZ, lampIntensity, emberGlow, wellTime, wellDread);
          }

          vec2 rel = hit.xz - center.xz;
          float ang = atan(rel.y, rel.x);
          float courseH = 0.075;
          float row = floor(depth / courseH);
          float rowF = fract(depth / courseH);
          float stagger = (row - floor(row * 0.5) * 2.0) * 0.5;
          float colRaw = (ang / 6.2831853 + 0.5) * 28.0 + stagger;
          float col = floor(colRaw);
          float colF = fract(colRaw);

          float hMortar = smoothstep(0.0, 0.11, rowF) * wellFalloff(0.89, 1.0, rowF);
          float vMortar = smoothstep(0.0, 0.08, colF) * wellFalloff(0.92, 1.0, colF);
          float brickMask = hMortar * vMortar;

          float grain = wellHash21(vec2(col, row));
          float streak = 0.72 + 0.28 * sin(ang * 7.0 + depth * 1.4 + grain * 4.0);
          vec3 baseBrick = mix(vec3(0.11, 0.068, 0.052), vec3(0.19, 0.115, 0.085), grain);
          vec3 mortarCol = vec3(0.032, 0.026, 0.022);
          float mossAmt = wellFalloff(0.0, 0.95, depth) * smoothstep(0.42, 0.9, sin(ang * 5.0 + 1.2) * 0.5 + 0.5) * 0.44;
          float wetBand = smoothstep(waterDepth - 0.95, waterDepth, depth);
          vec3 albedo = mix(mortarCol, baseBrick, brickMask) * streak;
          albedo = mix(albedo, vec3(0.05, 0.068, 0.038), mossAmt);
          albedo *= (1.0 - 0.42 * wetBand);

          float rLen = max(length(rel), 0.0001);
          vec3 nWall = vec3(-rel.x / rLen, 0.0, -rel.y / rLen);
          float skyFalloff = exp(-depth * 2.35);
          vec3 lit = albedo * vec3(0.055, 0.068, 0.095) * skyFalloff;

          vec3 toLamp = lampPos - hit;
          float dLamp = max(length(toLamp), 0.25);
          vec3 lDir = toLamp / dLamp;
          float ndl = max(dot(nWall, lDir), 0.0);
          float mouthAccess = smoothstep(0.05, 0.65, lDir.y);
          float lampAtten = lampIntensity * mouthAccess / (1.0 + dLamp * dLamp * 1.35);
          vec3 halfSum = lDir + viewDirW;
          vec3 halfV = halfSum / max(length(halfSum), 0.0001);
          float ndh = max(dot(nWall, halfV), 0.0);
          float ndh4 = ndh * ndh * ndh * ndh;
          float wetSpec = ndh4 * ndh4 * ndh4 * (0.08 + 0.22 * wetBand) * brickMask;
          lit += (albedo * (0.22 + 0.78 * ndl) + vec3(wetSpec)) * vec3(1.35, 0.82, 0.36) * lampAtten;

          float causticBand = smoothstep(waterDepth - 0.85, waterDepth - 0.18, depth) * wellFalloff(waterDepth - 0.05, waterDepth, depth);
          float cs = max(0.0, sin(depth * 18.0 - wellTime * 2.1 + sin(ang * 7.0 + depth * 3.1) * 1.9));
          float caustic = cs * cs * cs * cs * (0.45 + 0.55 * sin(ang * 9.0 - wellTime * 1.4 + depth * 4.2));
          lit += vec3(0.045, 0.068, 0.095) * max(0.0, caustic) * causticBand * wellDread * (0.45 + 0.55 * lampIntensity);

          float emberAtten = emberGlow * exp(-depth * 1.85);
          lit += albedo * vec3(0.58, 0.32, 0.12) * emberAtten;

          float wallFade = exp(-depth * 0.82) * wellFalloff(waterDepth - 0.18, waterDepth, depth);
          return lit * wallFade;
        }
      `,
      CUSTOM_FRAGMENT_BEFORE_FOG: `
        finalColor = vec4(
          wellAbyssColor(
            vPositionW,
            normalize(vEyePosition.xyz - vPositionW),
            wellCenter,
            wellRadius,
            wellLampPos,
            wellFacingXZ,
            wellLampIntensity,
            wellEmberGlow,
            wellTime,
            wellDread
          ),
          1.0
        );
      `,
    };
  }
}

/**
 * Replaces the shallow GLB water cap inside Episode 1's brick village well with an analytical
 * pitch-dark bottomless shaft + subtle upper-wall shadow blend ring.
 */
export class WellAbyss {
  private readonly root: TransformNode;
  private readonly portal: Mesh;
  private readonly collar: Mesh;
  private readonly portalMat: PBRMaterial;
  private readonly collarMat: PBRMaterial;
  readonly plugin: WellAbyssPlugin;

  constructor(scene: Scene, fallbackX: number, fallbackY: number, fallbackZ: number) {
    this.root = new TransformNode("well_abyss_root", scene);

    // Measure the GLB's shallow well_water cap before hiding it so the portal aligns to the millimetre.
    let cx = fallbackX;
    let cy = fallbackY + 0.05;
    let cz = fallbackZ;
    let radius = WELL_SHAFT_RADIUS;
    const waterMesh: AbstractMesh | null = scene.getMeshByName("well_water");
    if (waterMesh) {
      waterMesh.computeWorldMatrix(true);
      const bb = waterMesh.getBoundingInfo().boundingBox;
      if (Number.isFinite(bb.centerWorld.x) && Number.isFinite(bb.maximumWorld.y)) {
        cx = bb.centerWorld.x;
        cy = bb.maximumWorld.y + 0.012;
        cz = bb.centerWorld.z;
        const measuredR = Math.max(bb.extendSizeWorld.x, bb.extendSizeWorld.z);
        if (measuredR > 0.35 && measuredR < 0.8) radius = measuredR;
      }
      waterMesh.isVisible = false;
      waterMesh.isPickable = false;
    }
    const slimeMesh = scene.getMeshByName("well_slime");
    if (slimeMesh) {
      slimeMesh.isVisible = false;
      slimeMesh.isPickable = false;
    }

    const portalMat = new PBRMaterial("M_well_abyss_portal", scene);
    portalMat.unlit = true;
    portalMat.fogEnabled = false;
    portalMat.albedoColor = Color3.Black();
    portalMat.roughness = 1;
    portalMat.metallic = 0;
    portalMat.backFaceCulling = false;
    if (typeof document !== "undefined") {
      const faceTex = new Texture(
        `${import.meta.env.BASE_URL}assets/ep1/T_ep1_well_drowned_face_BC.webp`,
        scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      faceTex.wrapU = Texture.CLAMP_ADDRESSMODE;
      faceTex.wrapV = Texture.CLAMP_ADDRESSMODE;
      faceTex.anisotropicFilteringLevel = 8;
      portalMat.albedoTexture = faceTex;
    }
    this.portalMat = portalMat;

    const plugin = new WellAbyssPlugin(portalMat);
    plugin.center.set(cx, cy, cz);
    plugin.radius = radius;
    this.plugin = plugin;

    const portal = CreateDisc(
      "well_abyss_portal",
      { radius: radius + 0.012, tessellation: 48 },
      scene,
    );
    portal.parent = this.root;
    portal.position.set(cx, cy, cz);
    portal.rotation.x = Math.PI / 2;
    portal.material = portalMat;
    portal.isPickable = false;
    this.portal = portal;

    // Soft damp shadow band hugging the lower 20 cm of the real 3D inner brick curb
    // so the join between the 3D brick shaft and the bottomless raytraced abyss is invisible.
    const collarMat = new PBRMaterial("M_well_abyss_collar", scene);
    collarMat.unlit = true;
    collarMat.fogEnabled = false;
    collarMat.albedoColor = Color3.Black();
    collarMat.alpha = 0.52;
    collarMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    collarMat.backFaceCulling = false;
    collarMat.disableDepthWrite = true;
    this.collarMat = collarMat;

    const collar = CreateCylinder(
      "well_abyss_collar",
      {
        diameterTop: radius * 2 - 0.008,
        diameterBottom: radius * 2 - 0.008,
        height: 0.22,
        tessellation: 36,
        hasRings: false,
        cap: Mesh.NO_CAP,
      },
      scene,
    );
    collar.parent = this.root;
    collar.position.set(cx, cy + 0.11, cz);
    collar.material = collarMat;
    collar.isPickable = false;
    this.collar = collar;
  }

  update(lampPos: Vector3, lampOpen: boolean, emberLit: boolean, time = 0, dreadShimmer = 0): void {
    this.plugin.lampPos.copyFrom(lampPos);
    const fx = lampPos.x - this.plugin.center.x;
    const fz = lampPos.z - this.plugin.center.z;
    const flen = Math.hypot(fx, fz);
    if (flen > 0.05) this.plugin.facingXZ.set(fx / flen, fz / flen);
    this.plugin.lampIntensity = lampOpen ? 1.0 : 0.0;
    this.plugin.emberGlow = emberLit ? 0.55 : 0.0;
    this.plugin.time = time;
    this.plugin.dreadShimmer = emberLit ? 0 : Math.max(0, Math.min(1, dreadShimmer));
  }

  dispose(): void {
    this.portal.dispose();
    this.collar.dispose();
    this.portalMat.albedoTexture?.dispose();
    this.portalMat.dispose();
    this.collarMat.dispose();
    this.root.dispose();
  }
}
