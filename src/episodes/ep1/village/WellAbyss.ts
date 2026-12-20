import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";

/** Inner brick shaft radius (metres) matching `tools/areas/village_well.py` (`R_IN = 0.56`). */
export const WELL_SHAFT_RADIUS = 0.56;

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
  lampIntensity = 0;
  emberGlow = 0;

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
        { name: "wellLampIntensity", size: 1, type: "float" },
        { name: "wellEmberGlow", size: 1, type: "float" },
      ],
      fragment: `
        uniform vec3 wellCenter;
        uniform float wellRadius;
        uniform vec3 wellLampPos;
        uniform float wellLampIntensity;
        uniform float wellEmberGlow;
      `,
    };
  }

  override bindForSubMesh(buffer: UniformBuffer): void {
    buffer.updateVector3("wellCenter", this.center);
    buffer.updateFloat("wellRadius", this.radius);
    buffer.updateVector3("wellLampPos", this.lampPos);
    buffer.updateFloat("wellLampIntensity", this.lampIntensity);
    buffer.updateFloat("wellEmberGlow", this.emberGlow);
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

          fn wellAbyssColor(
            fragPos: vec3f,
            viewDirW: vec3f,
            center: vec3f,
            radius: f32,
            lampPos: vec3f,
            lampIntensity: f32,
            emberGlow: f32
          ) -> vec3f {
            let rd = -normalize(viewDirW);
            let o = fragPos.xz - center.xz;
            let d = rd.xz;
            let a = dot(d, d);
            // Looking almost straight down: pure bottomless pitch-black void.
            if (rd.y >= -0.002 || a <= 0.00001) {
              return vec3f(0.0, 0.0, 0.0);
            }
            let b = dot(o, d);
            let c = min(dot(o, o) - radius * radius, 0.0);
            let disc = max(b * b - a * c, 0.0);
            let t = (-b + sqrt(disc)) / a;
            let hit = fragPos + rd * t;
            let depth = max(0.0, center.y - hit.y);

            // Fade smoothly to absolute pitch blackness well before any imagined bottom.
            let abyssCut = 1.0 - smoothstep(2.4, 4.8, depth);
            if (abyssCut <= 0.0005) {
              return vec3f(0.0, 0.0, 0.0);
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

            let hMortar = smoothstep(0.0, 0.11, rowF) * smoothstep(1.0, 0.89, rowF);
            let vMortar = smoothstep(0.0, 0.08, colF) * smoothstep(1.0, 0.92, colF);
            let brickMask = hMortar * vMortar;

            let grain = wellHash21(vec2f(col, row));
            let streak = 0.72 + 0.28 * sin(ang * 7.0 + depth * 1.4 + grain * 4.0);
            let baseBrick = mix(vec3f(0.11, 0.068, 0.052), vec3f(0.19, 0.115, 0.085), grain);
            let mortarCol = vec3f(0.032, 0.026, 0.022);
            let mossAmt = (1.0 - smoothstep(0.0, 0.85, depth)) * smoothstep(0.45, 0.9, sin(ang * 5.0 + 1.2) * 0.5 + 0.5) * 0.42;
            var albedo = mix(mortarCol, baseBrick, brickMask) * streak;
            albedo = mix(albedo, vec3f(0.055, 0.072, 0.042), mossAmt);

            // Inward-facing cylinder normal at the ray hit point.
            let nWall = normalize(vec3f(-rel.x, 0.0, -rel.y));
            // Faint night sky / mouth bounce right at the upper transition.
            let skyFalloff = exp(-depth * 2.35);
            var lit = albedo * vec3f(0.055, 0.068, 0.095) * skyFalloff;

            // Player kerosene lamp grazing down the damp inner brick shaft.
            let toLamp = lampPos - hit;
            let dLamp = max(length(toLamp), 0.25);
            let lDir = toLamp / dLamp;
            let ndl = max(dot(nWall, lDir), 0.0);
            let mouthAccess = smoothstep(0.05, 0.65, lDir.y);
            let lampAtten = lampIntensity * mouthAccess / (1.0 + dLamp * dLamp * 1.35);
            lit = lit + albedo * vec3f(1.35, 0.82, 0.36) * (0.22 + 0.78 * ndl) * lampAtten;

            // Subtle warm ember shimmer on the top wet bricks once the memorial incense burns.
            let emberAtten = emberGlow * exp(-depth * 1.85);
            lit = lit + albedo * vec3f(0.58, 0.32, 0.12) * emberAtten;

            let deepFade = exp(-depth * 0.92) * abyssCut;
            return lit * deepFade;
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
              uniforms.wellLampIntensity,
              uniforms.wellEmberGlow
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

        vec3 wellAbyssColor(
          vec3 fragPos,
          vec3 viewDirW,
          vec3 center,
          float radius,
          vec3 lampPos,
          float lampIntensity,
          float emberGlow
        ) {
          vec3 rd = -normalize(viewDirW);
          vec2 o = fragPos.xz - center.xz;
          vec2 d = rd.xz;
          float a = dot(d, d);
          if (rd.y >= -0.002 || a <= 0.00001) {
            return vec3(0.0);
          }
          float b = dot(o, d);
          float c = min(dot(o, o) - radius * radius, 0.0);
          float disc = max(b * b - a * c, 0.0);
          float t = (-b + sqrt(disc)) / a;
          vec3 hit = fragPos + rd * t;
          float depth = max(0.0, center.y - hit.y);

          float abyssCut = 1.0 - smoothstep(2.4, 4.8, depth);
          if (abyssCut <= 0.0005) {
            return vec3(0.0);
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

          float hMortar = smoothstep(0.0, 0.11, rowF) * smoothstep(1.0, 0.89, rowF);
          float vMortar = smoothstep(0.0, 0.08, colF) * smoothstep(1.0, 0.92, colF);
          float brickMask = hMortar * vMortar;

          float grain = wellHash21(vec2(col, row));
          float streak = 0.72 + 0.28 * sin(ang * 7.0 + depth * 1.4 + grain * 4.0);
          vec3 baseBrick = mix(vec3(0.11, 0.068, 0.052), vec3(0.19, 0.115, 0.085), grain);
          vec3 mortarCol = vec3(0.032, 0.026, 0.022);
          float mossAmt = (1.0 - smoothstep(0.0, 0.85, depth)) * smoothstep(0.45, 0.9, sin(ang * 5.0 + 1.2) * 0.5 + 0.5) * 0.42;
          vec3 albedo = mix(mortarCol, baseBrick, brickMask) * streak;
          albedo = mix(albedo, vec3(0.055, 0.072, 0.042), mossAmt);

          vec3 nWall = normalize(vec3(-rel.x, 0.0, -rel.y));
          float skyFalloff = exp(-depth * 2.35);
          vec3 lit = albedo * vec3(0.055, 0.068, 0.095) * skyFalloff;

          vec3 toLamp = lampPos - hit;
          float dLamp = max(length(toLamp), 0.25);
          vec3 lDir = toLamp / dLamp;
          float ndl = max(dot(nWall, lDir), 0.0);
          float mouthAccess = smoothstep(0.05, 0.65, lDir.y);
          float lampAtten = lampIntensity * mouthAccess / (1.0 + dLamp * dLamp * 1.35);
          lit += albedo * vec3(1.35, 0.82, 0.36) * (0.22 + 0.78 * ndl) * lampAtten;

          float emberAtten = emberGlow * exp(-depth * 1.85);
          lit += albedo * vec3(0.58, 0.32, 0.12) * emberAtten;

          float deepFade = exp(-depth * 0.92) * abyssCut;
          return lit * deepFade;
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
            wellLampIntensity,
            wellEmberGlow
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

  update(lampPos: Vector3, lampOpen: boolean, emberLit: boolean): void {
    this.plugin.lampPos.copyFrom(lampPos);
    this.plugin.lampIntensity = lampOpen ? 1.0 : 0.0;
    this.plugin.emberGlow = emberLit ? 0.55 : 0.0;
  }

  dispose(): void {
    this.portal.dispose();
    this.collar.dispose();
    this.portalMat.dispose();
    this.collarMat.dispose();
    this.root.dispose();
  }
}
