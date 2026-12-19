import type { Game } from "@/core/Game";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { Constants } from "@babylonjs/core/Engines/constants";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import type { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { MistPocket } from "@/render/mist";
import { seededRandom } from "@/audio/synth";
import { TAXI_FOREST_START, taxiRoadPoint } from "./taxiMotion";
import { taxiMistLevel } from "./taxiApparitions";

/**
 * Pitch-dark monsoon storm haze: outside the car's twin volumetric headlight cones
 * and lightning flashes, the night drops into deep wet darkness while drifting ground
 * mist coils knee-to-chest high across the ruts and between the trunks.
 */
const HAZE = {
  /** Per metre; dense humid monsoon air that holds twin golden headlight fog beams. */
  density: 0.036,
  /** Pitch-dark storm night ambient (linear RGB): only headlamps & lightning cut through. */
  ambient: [0.0022, 0.0034, 0.0052],
  /** Over the open fields the haze holds a little of the sky, so that land fades pale, not black. */
  openAmbient: [0.0042, 0.0062, 0.0092],
  heightFalloff: 0.22,
  /** Marched past the modelled trees into the far storm horizon. */
  maxDistance: 72,
} as const;

/** How far ahead of the car a mist bank is laid, and how far behind it is recycled (m). */
const AHEAD = 58;
const BEHIND = 14;

/** Soft distant scatter nodes complementing the real directional SpotLight volumetric cones. */
const BEAM_GLOW = [
  [5.2, 0.62, 6.2, 1.8],
  [12.5, 0.72, 10.5, 1.35],
  [21.0, 0.9, 14.5, 0.85],
] as const;

interface Bank extends MistPocket {
  along: number;
  lateral: number;
  drift: number;
}

/**
 * Analytical soft-edge volumetric headlamp beam plugin (WebGPU WGSL + WebGL GLSL) for the
 * Low graphics preset where ray-marched volumetric fog is disabled.
 *
 * Uses the cone's exact world-space radial normal to feather grazing silhouettes smoothly to zero
 * (eliminating polygonal cylinder edges and flat end caps), fades smoothly in from the lamp bowl
 * and exponentially down the flooded road, and subtly shimmers as monsoon mist crosses the beam.
 */
export class TaxiHeadlightBeamPlugin extends MaterialPluginBase {
  readonly lampPos = new Vector3();
  readonly beamDir = new Vector3(0, 0, 1);
  beamLength = 19;
  coneSlope = 0.11;
  intensity = 0;
  flashTint = 0;
  time = 0;

  constructor(material: PBRMaterial) {
    super(material, "TaxiHeadlightBeam", 210, {}, true, true);
    this.doNotSerialize = true;
  }

  override isCompatible(): boolean {
    return true;
  }

  override getClassName(): string {
    return "TaxiHeadlightBeamPlugin";
  }

  override getUniforms() {
    return {
      ubo: [
        { name: "beamLampPos", size: 3, type: "vec3" },
        { name: "beamDir", size: 3, type: "vec3" },
        { name: "beamLength", size: 1, type: "float" },
        { name: "beamConeSlope", size: 1, type: "float" },
        { name: "beamIntensity", size: 1, type: "float" },
        { name: "beamFlashTint", size: 1, type: "float" },
        { name: "beamTime", size: 1, type: "float" },
      ],
      fragment: `
        uniform vec3 beamLampPos;
        uniform vec3 beamDir;
        uniform float beamLength;
        uniform float beamConeSlope;
        uniform float beamIntensity;
        uniform float beamFlashTint;
        uniform float beamTime;
      `,
    };
  }

  override bindForSubMesh(buffer: UniformBuffer): void {
    buffer.updateVector3("beamLampPos", this.lampPos);
    buffer.updateVector3("beamDir", this.beamDir);
    buffer.updateFloat("beamLength", this.beamLength);
    buffer.updateFloat("beamConeSlope", this.coneSlope);
    buffer.updateFloat("beamIntensity", this.intensity);
    buffer.updateFloat("beamFlashTint", this.flashTint);
    buffer.updateFloat("beamTime", this.time);
  }

  override getCustomCode(type: string, language: ShaderLanguage): Record<string, string> | null {
    if (type !== "fragment") return null;
    if (language === ShaderLanguage.WGSL) {
      return {
        CUSTOM_FRAGMENT_DEFINITIONS: `
          fn taxiBeamShade(
            posW: vec3f,
            eyePos: vec3f,
            lampPos: vec3f,
            dir: vec3f,
            beamLen: f32,
            slope: f32,
            intensity: f32,
            flashTint: f32,
            t: f32
          ) -> vec4f {
            let rel = posW - lampPos;
            let zBeam = dot(rel, dir);
            if (zBeam <= 0.05 || zBeam >= beamLen || intensity <= 0.0005) {
              return vec4f(0.0, 0.0, 0.0, 0.0);
            }
            let radial = rel - dir * zBeam;
            let rLen = length(radial);
            if (rLen <= 0.0001) {
              return vec4f(0.0, 0.0, 0.0, 0.0);
            }
            let rHat = radial / rLen;
            let nCone = normalize(rHat - dir * slope);
            let viewDir = normalize(eyePos - posW);
            let ndv = max(dot(nCone, viewDir), 0.0);

            // Soft volumetric silhouette fade: vanishes cleanly to 0 at every geometric rim.
            let edge = smoothstep(0.0, 0.19, ndv);
            let edgeSoft = edge * edge;

            // Gentle fade-in past the lamp lens and smooth exponential fade long before the open tip.
            let nearFade = smoothstep(0.25, 2.3, zBeam);
            let farFade = exp(-zBeam * 0.175) * (1.0 - smoothstep(beamLen * 0.48, beamLen - 0.5, zBeam));

            // Subtle drifting monsoon mist variation across the warm headlamp rays.
            let waveA = sin(posW.x * 1.45 - t * 2.1 + zBeam * 0.35);
            let waveB = cos(posW.y * 2.1 + t * 1.4 - zBeam * 0.52);
            let mistMod = 0.86 + 0.14 * (waveA * waveB);

            let alpha = clamp(intensity * edgeSoft * nearFade * farFade * mistMod, 0.0, 0.22);
            let col = mix(vec3f(0.95, 0.64, 0.28), vec3f(0.58, 0.74, 1.0), clamp(flashTint, 0.0, 0.65));
            return vec4f(col, alpha);
          }
        `,
        CUSTOM_FRAGMENT_BEFORE_FOG: `
          finalColor = taxiBeamShade(
            fragmentInputs.vPositionW,
            scene.vEyePosition.xyz,
            uniforms.beamLampPos,
            uniforms.beamDir,
            uniforms.beamLength,
            uniforms.beamConeSlope,
            uniforms.beamIntensity,
            uniforms.beamFlashTint,
            uniforms.beamTime
          );
        `,
      };
    }

    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        vec4 taxiBeamShade(
          vec3 posW,
          vec3 eyePos,
          vec3 lampPos,
          vec3 dir,
          float beamLen,
          float slope,
          float intensity,
          float flashTint,
          float t
        ) {
          vec3 rel = posW - lampPos;
          float zBeam = dot(rel, dir);
          if (zBeam <= 0.05 || zBeam >= beamLen || intensity <= 0.0005) {
            return vec4(0.0);
          }
          vec3 radial = rel - dir * zBeam;
          float rLen = length(radial);
          if (rLen <= 0.0001) {
            return vec4(0.0);
          }
          vec3 rHat = radial / rLen;
          vec3 nCone = normalize(rHat - dir * slope);
          vec3 viewDir = normalize(eyePos - posW);
          float ndv = max(dot(nCone, viewDir), 0.0);

          float edge = smoothstep(0.0, 0.19, ndv);
          float edgeSoft = edge * edge;

          float nearFade = smoothstep(0.25, 2.3, zBeam);
          float farFade = exp(-zBeam * 0.175) * (1.0 - smoothstep(beamLen * 0.48, beamLen - 0.5, zBeam));

          float waveA = sin(posW.x * 1.45 - t * 2.1 + zBeam * 0.35);
          float waveB = cos(posW.y * 2.1 + t * 1.4 - zBeam * 0.52);
          float mistMod = 0.86 + 0.14 * (waveA * waveB);

          float alpha = clamp(intensity * edgeSoft * nearFade * farFade * mistMod, 0.0, 0.22);
          vec3 col = mix(vec3(0.95, 0.64, 0.28), vec3(0.58, 0.74, 1.0), clamp(flashTint, 0.0, 0.65));
          return vec4(col, alpha);
        }
      `,
      CUSTOM_FRAGMENT_BEFORE_FOG: `
        finalColor = taxiBeamShade(
          vPositionW,
          vEyePosition.xyz,
          beamLampPos,
          beamDir,
          beamLength,
          beamConeSlope,
          beamIntensity,
          beamFlashTint,
          beamTime
        );
      `,
    };
  }
}

/**
 * Heavy monsoon storm mist on the road: low swirling banks drift across the flooded ruts
 * and jungle verge, the car's twin headlamps carve real directional volumetric fog cones
 * through the pitch-black rain (with soft Fresnel-feathered cone meshes on Low preset), and every
 * lightning strike turns the entire wet mist cold silver-blue.
 */
export class TaxiMist {
  private readonly banks: Bank[] = [];
  private readonly glow: PointLight[] = [];
  private glowDummy: Mesh | null = null;
  private readonly lowCones: {
    mesh: Mesh;
    mat: PBRMaterial;
    plugin: TaxiHeadlightBeamPlugin;
  }[] = [];
  private readonly random = seededRandom(4471);
  private readonly point = new Vector3();

  constructor(
    private readonly game: Game,
    private readonly route: TransformNode,
    private readonly headlamps: readonly SpotLight[] = [],
  ) {
    for (let i = 0; i < 6; i++) this.banks.push(this.lay((i / 6) * (AHEAD + BEHIND) - BEHIND, 0));
  }

  /** A new drifting monsoon mist bank `ahead` metres along from the car at `distance`. */
  private lay(ahead: number, distance: number, bank?: Bank): Bank {
    const r = this.random,
      crossRoad = r() < 0.48;
    const next: Bank = bank ?? {
      x: 0,
      z: 0,
      radiusX: 1,
      radiusZ: 1,
      baseY: -0.35,
      height: 1.2,
      density: 0,
      along: 0,
      lateral: 0,
      drift: 0,
    };
    next.along = distance + ahead;
    next.lateral = crossRoad ? (r() - 0.5) * 4.2 : (r() < 0.5 ? -1 : 1) * (4.5 + r() * 9.0);
    next.radiusX = crossRoad ? 5.5 + r() * 4.5 : 5 + r() * 6;
    next.radiusZ = 6 + r() * 7.5;
    next.height = crossRoad ? 0.85 + r() * 0.65 : 1.1 + r() * 1.1;
    next.density = crossRoad ? 0.14 + r() * 0.1 : 0.18 + r() * 0.14;
    next.drift = (r() - 0.5) * 0.85;
    return next;
  }

  configure(): void {
    const fog = this.game.pipeline?.fog;
    if (fog) {
      if (this.glow.length === 0) {
        const scene = this.game.scene;
        // Fog-only scatter point lights: one hidden mesh keeps them out of surface shading.
        const nothing = new Mesh("taxi_mist_glow_target", scene);
        nothing.isVisible = false;
        this.glowDummy = nothing;
        for (const [z, y, range] of BEAM_GLOW) {
          const light = new PointLight(`taxi_mist_beam_${z}`, new Vector3(0, y, 2.2 + z), scene);
          light.diffuse.set(1, 0.8, 0.46);
          light.range = range;
          light.includedOnlyMeshes = [nothing];
          light.intensity = 0;
          this.glow.push(light);
        }
        fog.lights.push(...this.glow);
      }
      fog.heightFalloff = HAZE.heightFalloff;
      fog.maxDistance = HAZE.maxDistance;
      fog.setMistPockets(this.banks);
      fog.spots.length = 0;
      for (const lamp of this.headlamps) fog.spots.push({ light: lamp, scatter: 0.028 });
      return;
    }
    // Low-preset fallback: soft Fresnel-feathered open volumetric cones on the twin headlamps.
    if (this.lowCones.length === 0 && this.headlamps.length > 0) {
      const scene = this.game.scene;
      const length = 19;
      const nearDiam = 0.24;
      const farDiam = 4.4;
      const coneSlope = ((farDiam - nearDiam) * 0.5) / length;
      this.headlamps.forEach((lamp, i) => {
        const cone = CreateCylinder(
          `taxi_low_fog_cone_${i}`,
          {
            height: length,
            diameterTop: farDiam,
            diameterBottom: nearDiam,
            tessellation: 32,
            subdivisions: 4,
            hasRings: false,
            cap: Mesh.NO_CAP,
          },
          scene,
        );
        const mat = new PBRMaterial(`M_taxi_low_fog_cone_${i}`, scene);
        mat.unlit = true;
        mat.fogEnabled = false;
        mat.albedoColor = Color3.Black();
        mat.roughness = 1;
        mat.metallic = 0;
        mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
        mat.alphaMode = Constants.ALPHA_ADD;
        mat.disableDepthWrite = true;
        mat.backFaceCulling = true;

        const dir = lamp.direction.clone().normalize();
        const plugin = new TaxiHeadlightBeamPlugin(mat);
        plugin.lampPos.copyFrom(lamp.position);
        plugin.beamDir.copyFrom(dir);
        plugin.beamLength = length;
        plugin.coneSlope = coneSlope;

        cone.material = mat;
        cone.isPickable = false;
        cone.position.copyFrom(lamp.position).addInPlace(dir.scale(length * 0.5 + 0.12));
        cone.rotation.x = Math.PI / 2 - Math.asin(dir.y);
        cone.rotation.y = Math.atan2(dir.x, dir.z);
        this.lowCones.push({ mesh: cone, mat, plugin });
      });
    }
  }

  /** `beams` is the headlamps' electrical power, 0–1; `flash` the lightning. */
  update(dt: number, t: number, distance: number, beams: number, flash: number): void {
    const g = this.game,
      fog = g.pipeline.fog;
    // Open paddies keep crisp visibility to roadside shops & posters; jungle tunnel thickens into oppressive mist.
    const open = Math.min(1, Math.max(0, (TAXI_FOREST_START - 8 - distance) / 24)),
      fields = open * open * (3 - 2 * open),
      level = taxiMistLevel(t),
      haze = level * (1 - 0.66 * fields);
    // Storm lightning illuminates every raindrop and drifting mist bank cold silver-blue!
    const lit = flash * 0.085 * level;
    const [r, gr, b] = HAZE.ambient.map((v, i) => v + HAZE.openAmbient[i] * fields);
    if (fog) {
      fog.density = HAZE.density * haze;
      fog.ambient.set(r + lit * 0.78, gr + lit * 0.88, b + lit);
      fog.mistStrength = 0.92 * level;
    } else {
      g.scene.fogDensity = HAZE.density * 0.95 * haze;
      g.scene.fogColor.set(r + lit * 0.78, gr + lit * 0.88, b + lit);
    }
    for (let i = 0; i < this.glow.length; i++) {
      this.glow[i].intensity = BEAM_GLOW[i][3] * beams * (0.75 + 0.35 * level);
    }
    for (const cone of this.lowCones) {
      cone.mesh.isVisible = beams > 0.04;
      cone.plugin.intensity = Math.min(0.15, 0.1 * beams * (0.72 + 0.32 * level));
      cone.plugin.flashTint = flash;
      cone.plugin.time = t;
    }
    if (!fog) return;
    const matrix = this.route.computeWorldMatrix(true),
      wind = g.wind;
    for (const bank of this.banks) {
      if (bank.along < distance - BEHIND - 25 || bank.along > distance + AHEAD + 25)
        this.lay(this.random() * (AHEAD + BEHIND) - BEHIND, distance, bank);
      else if (bank.along < distance - BEHIND)
        this.lay(AHEAD * (0.85 + this.random() * 0.15), distance, bank);
      bank.lateral += (bank.drift + wind.strength * 0.75) * dt;
      const at = taxiRoadPoint(bank.lateral, bank.along);
      Vector3.TransformCoordinatesFromFloatsToRef(at.x, 0, at.z, matrix, this.point);
      bank.x = this.point.x;
      bank.z = this.point.z;
    }
  }

  dispose(): void {
    for (const light of this.glow) light.dispose();
    this.glow.length = 0;
    this.glowDummy?.dispose();
    this.glowDummy = null;
    for (const cone of this.lowCones) {
      cone.mesh.dispose();
      cone.mat.dispose();
    }
    this.lowCones.length = 0;
  }
}
