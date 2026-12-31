import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Constants } from "@babylonjs/core/Engines/constants";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { registerBuiltInLoaders } from "@babylonjs/loaders/dynamic";
import { NO_AUTO_ANIMATION, realiseInstances } from "@/core/areaLoader";
import { fetchCachedAsset } from "@/core/assetCache";
import { keepGltfNodes, type GltfNodeTree } from "@/core/glbSubset";
import { DREAM_SHRINE_ORIGIN, clamp01, smootherstep } from "../data/studioDream";
import { modelSpace } from "../village/OldShrineModel";

/** Natural adult Cambodian mother stature (m), scaled cleanly from the 1.488 m authored figure. */
const KANHA_HEIGHT = 1.62;
const AUTHORED_HEIGHT = 1.488;
const KANHA_SCALE = KANHA_HEIGHT / AUTHORED_HEIGHT;

/** glTF-space neck pivot & horizontal body center of `ting_mong_offering_standing`. */
const NECK_PIVOT_GLTF = {
  x: 0.0036525826435536146,
  y: 1.2680459022521973,
  z: 0.09147439897060394,
} as const;
const BODY_CENTER_GLTF = { x: 0.004, z: 0.105 } as const;

/** World-space anchor of the hidden shrine's 40+ flickering candles (matching `StudioDreamShrine.ts`). */
const SHRINE_CANDLE_WORLD = new Vector3(
  DREAM_SHRINE_ORIGIN.x + 0.24,
  DREAM_SHRINE_ORIGIN.y + 0.92,
  DREAM_SHRINE_ORIGIN.z + 1.15,
);

/** Distance threshold (m^2) within which Kanha is staged inside the hidden forest shrine pocket. */
const SHRINE_PROXIMITY_SQ = 30 * 30;

/** Subtle dark shadow-smoke & ankle-incense wisps (zero bright cartoon halo ring!). */
const SMOKE_WISPS = [
  { y: 0.24, w: 1.05, h: 0.62, zOff: 0.06, roll: 0.04, baseAlpha: 0.26, fadePeak: 0.22 },
  { y: 0.66, w: 0.94, h: 0.92, zOff: -0.05, roll: -0.07, baseAlpha: 0.16, fadePeak: 0.26 },
  { y: 1.18, w: 0.86, h: 0.88, zOff: 0.04, roll: 0.06, baseAlpha: 0.08, fadePeak: 0.34 },
] as const;

const SMOKE_TEX_NAME = "T_studio_dream_kanha_smoke";

/** Minimal glTF subset shape needed during `onParsed` pruning before GPU upload. */
interface PrunableGltf extends GltfNodeTree {
  meshes?: {
    name?: string;
    primitives?: { material?: number }[];
  }[];
  materials?: {
    name?: string;
    pbrMetallicRoughness?: {
      baseColorFactor?: number[];
      baseColorTexture?: unknown;
      metallicFactor?: number;
      roughnessFactor?: number;
      metallicRoughnessTexture?: unknown;
    };
    normalTexture?: unknown;
    occlusionTexture?: unknown;
    emissiveTexture?: unknown;
    extensions?: unknown;
  }[];
}

const KEPT_STANDING_NODES = new Set([
  "ting_mong_offering_standing_body",
  "ting_mong_offering_standing_head",
  "ting_mong_offering_standing_hair",
]);

const DROPPED_PRIMITIVE_MATS = new Set([
  "M_ting_mong_offering_hair",
  "M_ting_mong_offering_brows",
  "M_ting_mong_offering_teeth",
]);

const KEEP_NORMAL_MATS = new Set([
  "M_ting_mong_offering_standing_body",
  "M_ting_mong_offering_face",
  "M_ting_mong_offering_hair_base",
]);

let loadersReady = false;

/**
 * Photorealistic volumetric charcoal-shadow & directional candlelight Fresnel plugin
 * (WebGPU WGSL + WebGL GLSL) for Sora's late mother Kanha.
 *
 * Keeps real 3D PBR lighting and cloth/facial normal relief inside a deep velvet-charcoal
 * shadow core (never bright white Chanthou attire, never a flat cartoon outline), kisses
 * ONLY grazing surfaces facing the shrine candles or doorway light with warm flickering
 * Fresnel illumination, carves a cold momentary storm-lightning edge on thunder bursts,
 * and organically dissolves her lower sampot hem & silhouette into curling shadow mist.
 */
class KanhaShadowApparitionPlugin extends MaterialPluginBase {
  readonly origin = new Vector3();
  readonly rimDir = new Vector3(0.7, 0.12, -0.7);
  readonly moonDir = new Vector3(-0.35, 0.72, -0.6);
  presence = 0;
  candle = 1;
  lightning = 0;
  time = 0;
  height = KANHA_HEIGHT;
  faceVeil = 0;
  rimGain = 1;

  constructor(material: PBRMaterial, faceVeil = 0, rimGain = 1) {
    super(material, "KanhaShadowApparition", 215, {}, true, true);
    this.faceVeil = faceVeil;
    this.rimGain = rimGain;
    this.doNotSerialize = true;
  }

  override isCompatible(): boolean {
    return true;
  }

  override getClassName(): string {
    return "KanhaShadowApparitionPlugin";
  }

  override getUniforms() {
    return {
      ubo: [
        { name: "kanhaOrigin", size: 3, type: "vec3" },
        { name: "kanhaRimDir", size: 3, type: "vec3" },
        { name: "kanhaMoonDir", size: 3, type: "vec3" },
        { name: "kanhaPresence", size: 1, type: "float" },
        { name: "kanhaCandle", size: 1, type: "float" },
        { name: "kanhaLightning", size: 1, type: "float" },
        { name: "kanhaTime", size: 1, type: "float" },
        { name: "kanhaHeight", size: 1, type: "float" },
        { name: "kanhaFaceVeil", size: 1, type: "float" },
        { name: "kanhaRimGain", size: 1, type: "float" },
      ],
      fragment: `
        uniform vec3 kanhaOrigin;
        uniform vec3 kanhaRimDir;
        uniform vec3 kanhaMoonDir;
        uniform float kanhaPresence;
        uniform float kanhaCandle;
        uniform float kanhaLightning;
        uniform float kanhaTime;
        uniform float kanhaHeight;
        uniform float kanhaFaceVeil;
        uniform float kanhaRimGain;
      `,
    };
  }

  override bindForSubMesh(buffer: UniformBuffer): void {
    buffer.updateVector3("kanhaOrigin", this.origin);
    buffer.updateVector3("kanhaRimDir", this.rimDir);
    buffer.updateVector3("kanhaMoonDir", this.moonDir);
    buffer.updateFloat("kanhaPresence", this.presence);
    buffer.updateFloat("kanhaCandle", this.candle);
    buffer.updateFloat("kanhaLightning", this.lightning);
    buffer.updateFloat("kanhaTime", this.time);
    buffer.updateFloat("kanhaHeight", this.height);
    buffer.updateFloat("kanhaFaceVeil", this.faceVeil);
    buffer.updateFloat("kanhaRimGain", this.rimGain);
  }

  override getCustomCode(type: string, language: ShaderLanguage): Record<string, string> | null {
    if (type !== "fragment") return null;
    if (language === ShaderLanguage.WGSL) {
      return {
        CUSTOM_FRAGMENT_DEFINITIONS: `
          fn kanhaShadowShade(
            litRgb: vec3f,
            posW: vec3f,
            nRaw: vec3f,
            vRaw: vec3f,
            origin: vec3f,
            rimDir: vec3f,
            moonDir: vec3f,
            presence: f32,
            candle: f32,
            lightning: f32,
            t: f32,
            figHeight: f32,
            faceVeil: f32,
            rimGain: f32
          ) -> vec4f {
            let nW = normalize(nRaw);
            let vW = normalize(vRaw);
            let ndv = clamp(abs(dot(nW, vW)), 0.0, 1.0);
            let relY = posW.y - origin.y;
            let hNorm = clamp(relY / max(figHeight, 0.5), 0.0, 1.0);

            // Slow rising 3D world-space smoke turbulence softening hem & silhouette edges.
            let w1 = sin(posW.x * 5.2 + posW.z * 4.3 + sin(posW.y * 3.8 - t * 0.92) * 1.35 + t * 0.42);
            let w2 = cos(posW.x * 8.7 - posW.z * 7.1 + posW.y * 5.4 - t * 1.2);
            let wisp = 0.5 + 0.5 * (w1 * 0.62 + w2 * 0.38);

            // Deep velvet-charcoal shadow core keeping sculpted cloth & facial plane relief.
            let coreShade = litRgb * mix(0.62, 0.32, faceVeil);
            let shadowFloor = vec3f(0.0042, 0.004, 0.0056) * (0.45 + 0.55 * (1.0 - ndv));

            // Directional grazing Fresnel rim (never a uniform cartoon outline ring).
            let fresTight = pow(1.0 - ndv, 3.0);
            let fresWide = pow(1.0 - ndv, 1.8);
            let rimAlign = smoothstep(-0.35, 0.85, dot(nW, rimDir));
            let upperBody = smoothstep(0.08, 0.56, hNorm);
            let breakup = 0.78 + 0.22 * wisp;

            let warmRim = vec3f(0.56, 0.24, 0.065)
              * candle
              * (fresTight * (0.10 + 0.90 * rimAlign) + fresWide * 0.14 * rimAlign)
              * (0.45 + 0.55 * upperBody)
              * breakup
              * rimGain;

            let moonAlign = smoothstep(-0.25, 0.85, dot(nW, moonDir));
            let coolRim = vec3f(0.052, 0.082, 0.145)
              * fresTight * (0.18 + 0.82 * moonAlign) * upperBody * breakup;

            let boltRim = vec3f(0.44, 0.56, 0.84)
              * lightning
              * (fresTight * (0.35 + 0.65 * moonAlign) + fresWide * 0.16 * moonAlign);

            // Organic ankle-to-hem mist dissolve + wispy volumetric presence fade.
            let hemLow = 0.04 + 0.08 * wisp;
            let hemHigh = hemLow + 0.23;
            let hemDissolve = smoothstep(hemLow, hemHigh, relY);
            let edgeSoft = smoothstep(0.02, 0.24, ndv);
            let dissolve = clamp(
              (presence - (1.0 - wisp) * 0.24 * (1.0 - presence)) / max(0.76, 0.76 + 0.24 * presence),
              0.0,
              1.0
            );
            let outAlpha = clamp(0.94 * hemDissolve * (0.72 + 0.28 * edgeSoft) * dissolve, 0.0, 0.95);
            let outRgb = coreShade + shadowFloor + (warmRim + coolRim + boltRim) * hemDissolve * presence;
            return vec4f(outRgb, outAlpha);
          }
        `,
        CUSTOM_FRAGMENT_BEFORE_FOG: `
          finalColor = kanhaShadowShade(
            finalColor.rgb,
            fragmentInputs.vPositionW,
            normalW,
            viewDirectionW,
            uniforms.kanhaOrigin,
            uniforms.kanhaRimDir,
            uniforms.kanhaMoonDir,
            uniforms.kanhaPresence,
            uniforms.kanhaCandle,
            uniforms.kanhaLightning,
            uniforms.kanhaTime,
            uniforms.kanhaHeight,
            uniforms.kanhaFaceVeil,
            uniforms.kanhaRimGain
          );
        `,
      };
    }

    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        vec4 kanhaShadowShade(
          vec3 litRgb,
          vec3 posW,
          vec3 nRaw,
          vec3 vRaw,
          vec3 origin,
          vec3 rimDir,
          vec3 moonDir,
          float presence,
          float candle,
          float lightning,
          float t,
          float figHeight,
          float faceVeil,
          float rimGain
        ) {
          vec3 nW = normalize(nRaw);
          vec3 vW = normalize(vRaw);
          float ndv = clamp(abs(dot(nW, vW)), 0.0, 1.0);
          float relY = posW.y - origin.y;
          float hNorm = clamp(relY / max(figHeight, 0.5), 0.0, 1.0);

          float w1 = sin(posW.x * 5.2 + posW.z * 4.3 + sin(posW.y * 3.8 - t * 0.92) * 1.35 + t * 0.42);
          float w2 = cos(posW.x * 8.7 - posW.z * 7.1 + posW.y * 5.4 - t * 1.2);
          float wisp = 0.5 + 0.5 * (w1 * 0.62 + w2 * 0.38);

          vec3 coreShade = litRgb * mix(0.62, 0.32, faceVeil);
          vec3 shadowFloor = vec3(0.0042, 0.004, 0.0056) * (0.45 + 0.55 * (1.0 - ndv));

          float fresTight = pow(1.0 - ndv, 3.0);
          float fresWide = pow(1.0 - ndv, 1.8);
          float rimAlign = smoothstep(-0.35, 0.85, dot(nW, rimDir));
          float upperBody = smoothstep(0.08, 0.56, hNorm);
          float breakup = 0.78 + 0.22 * wisp;

          vec3 warmRim = vec3(0.56, 0.24, 0.065)
            * candle
            * (fresTight * (0.10 + 0.90 * rimAlign) + fresWide * 0.14 * rimAlign)
            * (0.45 + 0.55 * upperBody)
            * breakup
            * rimGain;

          float moonAlign = smoothstep(-0.25, 0.85, dot(nW, moonDir));
          vec3 coolRim = vec3(0.052, 0.082, 0.145)
            * fresTight * (0.18 + 0.82 * moonAlign) * upperBody * breakup;

          vec3 boltRim = vec3(0.44, 0.56, 0.84)
            * lightning
            * (fresTight * (0.35 + 0.65 * moonAlign) + fresWide * 0.16 * moonAlign);

          float hemLow = 0.04 + 0.08 * wisp;
          float hemHigh = hemLow + 0.23;
          float hemDissolve = smoothstep(hemLow, hemHigh, relY);
          float edgeSoft = smoothstep(0.02, 0.24, ndv);
          float dissolve = clamp(
            (presence - (1.0 - wisp) * 0.24 * (1.0 - presence)) / max(0.76, 0.76 + 0.24 * presence),
            0.0,
            1.0
          );
          float outAlpha = clamp(0.94 * hemDissolve * (0.72 + 0.28 * edgeSoft) * dissolve, 0.0, 0.95);
          vec3 outRgb = coreShade + shadowFloor + (warmRim + coolRim + boltRim) * hemDissolve * presence;
          return vec4(outRgb, outAlpha);
        }
      `,
      CUSTOM_FRAGMENT_BEFORE_FOG: `
        finalColor = kanhaShadowShade(
          finalColor.rgb,
          vPositionW,
          normalW,
          viewDirectionW,
          kanhaOrigin,
          kanhaRimDir,
          kanhaMoonDir,
          kanhaPresence,
          kanhaCandle,
          kanhaLightning,
          kanhaTime,
          kanhaHeight,
          kanhaFaceVeil,
          kanhaRimGain
        );
      `,
    };
  }
}

/**
 * Ensures triangle winding matches outward normals in Babylon's left-handed coordinate system
 * (where `VertexData.ComputeNormals` evaluates `(v1 - v2) × (v3 - v2)`).
 */
function ensureOutwardWinding(
  positions: readonly number[],
  indices: number[],
  outwardAt: (px: number, py: number, pz: number) => readonly [number, number, number],
): void {
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const i1 = indices[t] * 3;
    const i2 = indices[t + 1] * 3;
    const i3 = indices[t + 2] * 3;
    const v1x = positions[i1];
    const v1y = positions[i1 + 1];
    const v1z = positions[i1 + 2];
    const v2x = positions[i2];
    const v2y = positions[i2 + 1];
    const v2z = positions[i2 + 2];
    const v3x = positions[i3];
    const v3y = positions[i3 + 1];
    const v3z = positions[i3 + 2];
    const p1p2x = v1x - v2x;
    const p1p2y = v1y - v2y;
    const p1p2z = v1z - v2z;
    const p3p2x = v3x - v2x;
    const p3p2y = v3y - v2y;
    const p3p2z = v3z - v2z;
    const nx = p1p2y * p3p2z - p1p2z * p3p2y;
    const ny = p1p2z * p3p2x - p1p2x * p3p2z;
    const nz = p1p2x * p3p2y - p1p2y * p3p2x;
    const [ox, oy, oz] = outwardAt(
      (v1x + v2x + v3x) / 3,
      (v1y + v2y + v3y) / 3,
      (v1z + v2z + v3z) / 3,
    );
    if (nx * ox + ny * oy + nz * oz < 0) {
      const tmp = indices[t + 1];
      indices[t + 1] = indices[t + 2];
      indices[t + 2] = tmp;
    }
  }
}

/**
 * Builds Kanha's sculpted 1920s Cambodian hair sweep & low nape chignon bun (`សក់បួង`)
 * directly in Babylon positive-scale `neckPivot` local space (`+Z` forward, `-X` her left).
 */
function buildCambodianChignonMeshes(
  scene: Scene,
  parent: TransformNode,
  material: PBRMaterial,
): Mesh[] {
  const created: Mesh[] = [];

  // 1. Sleek parted hair sweep hugging the skull and tapering smoothly behind the ears to the nape
  {
    const segU = 36;
    const segV = 20;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const phi = v * Math.PI * 0.69;
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const theta = u * Math.PI * 2;
        const frontness = Math.max(0, Math.cos(theta));
        const backness = Math.max(0, -Math.cos(theta));
        const sideness = Math.abs(Math.sin(theta));
        const phiEff = phi * (1 - 0.58 * Math.pow(frontness, 1.25));
        const partDip =
          -0.0024 * Math.exp(-Math.pow(Math.sin(theta) * 5, 2)) * (1 - v) * (0.4 + 0.6 * frontness);
        const strands = 0.0014 * Math.sin(theta * 18 + v * 3.5) * Math.sin(v * Math.PI);
        const sideSweep = 0.0046 * sideness * Math.sin(v * Math.PI) * (1 - frontness * 0.5);
        const napeGather = 0.0075 * backness * Math.sin(v * Math.PI * 0.86);
        const rx = 0.077 + sideSweep + strands;
        const ry = 0.09 + partDip;
        const rz = 0.089 + napeGather + strands;
        const sp = Math.sin(phiEff);
        const cp = Math.cos(phiEff);
        const taper = 1 - 0.065 * Math.pow(v, 3);
        // Map glTF (+X left) -> Babylon (-X left)
        const bx = -Math.sin(theta) * sp * rx * taper;
        const by = 0.13 + cp * ry - 0.022 * backness * v * v;
        const bz = 0.073 + Math.cos(theta) * sp * rz * taper;
        positions.push(bx, by, bz);
        uvs.push(u, v);
      }
    }
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * (segU + 1) + iu;
        const b = a + 1;
        const c = a + segU + 1;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    ensureOutwardWinding(positions, indices, (px, py, pz) => [px, py - 0.12, pz - 0.073]);
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const mesh = new Mesh("studio_dream_kanha_hair_sweep", scene);
    const vd = new VertexData();
    vd.positions = positions;
    vd.indices = indices;
    vd.normals = normals;
    vd.uvs = uvs;
    vd.applyToMesh(mesh);
    mesh.parent = parent;
    mesh.material = material;
    created.push(mesh);
  }

  // 2. Classic 1920s Cambodian low chignon bun nestled softly at her left-rear nape
  {
    const segU = 30;
    const segV = 18;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const cx = -0.022; // Babylon -X = her left side
    const cy = 0.071;
    const cz = -0.006;
    const cyB = Math.cos(-0.32);
    const syB = Math.sin(-0.32);
    const cpB = Math.cos(0.2);
    const spB = Math.sin(0.2);
    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const phi = v * Math.PI;
      const sp = Math.sin(phi);
      const cp = Math.cos(phi);
      for (let iu = 0; iu <= segU; iu++) {
        const u = iu / segU;
        const theta = u * Math.PI * 2;
        const twist =
          1 + 0.055 * Math.sin(theta * 3 + phi * 2.2) + 0.025 * Math.cos(theta * 6 - phi * 2.6);
        const ux = Math.cos(theta) * sp * 0.046 * twist;
        const uy = cp * 0.038 * twist;
        const uz = Math.sin(theta) * sp * 0.04 * twist;
        const x1 = ux * cyB + uz * syB;
        const z1 = -ux * syB + uz * cyB;
        const y2 = uy * cpB - z1 * spB;
        const z2 = uy * spB + z1 * cpB;
        positions.push(cx + x1, cy + y2, cz + z2);
        uvs.push(u, v);
      }
    }
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * (segU + 1) + iu;
        const b = a + 1;
        const c = a + segU + 1;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    ensureOutwardWinding(positions, indices, (px, py, pz) => [px - cx, py - cy, pz - cz]);
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const mesh = new Mesh("studio_dream_kanha_chignon", scene);
    const vd = new VertexData();
    vd.positions = positions;
    vd.indices = indices;
    vd.normals = normals;
    vd.uvs = uvs;
    vd.applyToMesh(mesh);
    mesh.parent = parent;
    mesh.material = material;
    created.push(mesh);
  }

  return created;
}

/**
 * Builds a twist-free sculpted traditional Cambodian `sbai` mourning sash draped diagonally
 * across her fitted blouse, resting smoothly over her left shoulder, and trailing down her back
 * in Babylon positive-scale `bodyCenter` space (`+Z` forward, `-X` her left).
 */
function buildDrapedSbaiMesh(scene: Scene, parent: TransformNode, material: PBRMaterial): Mesh {
  const segLen = 36;
  const segWid = 12;
  // Control points in glTF coordinates: [x, y, z, halfWidth, wx, wy, wz]; converted to Babylon (-x) below.
  const spine: readonly (readonly [number, number, number, number, number, number, number])[] = [
    [-0.088, 0.87, 0.208, 0.042, 0.76, 0.52, 0.38],
    [-0.045, 0.99, 0.226, 0.056, 0.8, 0.46, 0.38],
    [0.015, 1.11, 0.226, 0.062, 0.84, 0.38, 0.38],
    [0.07, 1.21, 0.194, 0.058, 0.88, 0.22, 0.42],
    [0.104, 1.265, 0.125, 0.054, 0.96, -0.18, 0.22],
    [0.114, 1.238, 0.05, 0.058, 0.95, -0.22, -0.22],
    [0.124, 1.115, 0.004, 0.066, 0.92, -0.1, -0.38],
    [0.132, 0.935, -0.022, 0.074, 0.9, -0.04, -0.43],
    [0.136, 0.72, -0.036, 0.082, 0.88, 0, -0.47],
    [0.138, 0.47, -0.046, 0.086, 0.86, 0, -0.51],
  ];

  const sample = (t: number): number[] => {
    const f = t * (spine.length - 1);
    const i = Math.min(spine.length - 2, Math.floor(f));
    const u = f - i;
    const p0 = spine[Math.max(0, i - 1)];
    const p1 = spine[i];
    const p2 = spine[i + 1];
    const p3 = spine[Math.min(spine.length - 1, i + 2)];
    return p1.map(
      (_, k) =>
        0.5 *
        (2 * p1[k] +
          (-p0[k] + p2[k]) * u +
          (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u +
          (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u * u * u),
    );
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let il = 0; il <= segLen; il++) {
    const t = il / segLen;
    const c = sample(t);
    const cN = sample(Math.min(1, t + 0.01));
    const cP = sample(Math.max(0, t - 0.01));
    let tx = cN[0] - cP[0];
    let ty = cN[1] - cP[1];
    let tz = cN[2] - cP[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl;
    ty /= tl;
    tz /= tl;

    let wx = c[4];
    let wy = c[5];
    let wz = c[6];
    const dotWT = wx * tx + wy * ty + wz * tz;
    wx -= dotWT * tx;
    wy -= dotWT * ty;
    wz -= dotWT * tz;
    const wl = Math.hypot(wx, wy, wz) || 1;
    wx /= wl;
    wy /= wl;
    wz /= wl;

    let ox = wy * tz - wz * ty;
    let oy = wz * tx - wx * tz;
    let oz = wx * ty - wy * tx;
    const ol = Math.hypot(ox, oy, oz) || 1;
    ox /= ol;
    oy /= ol;
    oz /= ol;
    if (ox * c[0] + oy * (c[1] - 1.05) + oz * (c[2] - 0.1) < 0) {
      ox = -ox;
      oy = -oy;
      oz = -oz;
    }

    const hw = c[3];
    for (let iw = 0; iw <= segWid; iw++) {
      const u = iw / segWid;
      const s = u * 2 - 1;
      const pleat = 0.004 * Math.sin(s * Math.PI * 2.5 + t * 4.5) * (0.35 + 0.65 * t);
      const hug = -0.009 * s * s * (1 - 0.5 * t);
      const hemWave =
        t > 0.75 ? -0.016 * Math.pow((t - 0.75) / 0.25, 1.5) * Math.sin(s * Math.PI) : 0;
      const gx = c[0] + wx * s * hw + ox * (pleat + hug + 0.006);
      const gy = c[1] + wy * s * hw + oy * (pleat + hug + 0.006) + hemWave;
      const gz = c[2] + wz * s * hw + oz * (pleat + hug + 0.006);
      // Map glTF X -> Babylon -X
      positions.push(-gx, gy, gz);
      uvs.push(u, t);
    }
  }

  for (let il = 0; il < segLen; il++) {
    for (let iw = 0; iw < segWid; iw++) {
      const a = il * (segWid + 1) + iw;
      const b = a + 1;
      const c = a + segWid + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  ensureOutwardWinding(positions, indices, (px, py, pz) => [px, py - 1.05, pz - 0.1]);
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);

  const mesh = new Mesh("studio_dream_kanha_sbai", scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.applyToMesh(mesh);
  mesh.parent = parent;
  mesh.material = material;
  return mesh;
}

/**
 * Fallback sculpted 3D female silhouette built solely via `VertexData` if `ting_mong.glb` is
 * unavailable (e.g., headless Vitest `NullEngine` or offline failure), keeping graceful 3D
 * Cambodian proportions, head, low chignon bun, shoulders, and wrapped sampot skirt.
 */
function buildProceduralFallbackBody(
  scene: Scene,
  bodyParent: TransformNode,
  neckParent: TransformNode,
  bodyMat: PBRMaterial,
  faceMat: PBRMaterial,
): Mesh[] {
  const created: Mesh[] = [];

  // Lofted elliptical 3D torso, fitted blouse, waist & wrapped sampot skirt (y = 0.05..1.29 m)
  const rings: readonly (readonly [number, number, number, number])[] = [
    // [y, rx, rz, zOffset]
    [0.05, 0.155, 0.125, 0.095],
    [0.24, 0.152, 0.122, 0.098],
    [0.48, 0.16, 0.128, 0.102],
    [0.72, 0.175, 0.132, 0.104],
    [0.86, 0.145, 0.108, 0.108],
    [0.98, 0.138, 0.104, 0.11],
    [1.12, 0.178, 0.118, 0.112],
    [1.23, 0.195, 0.098, 0.104],
    [1.275, 0.11, 0.072, 0.098],
    [1.305, 0.048, 0.052, 0.095],
  ];
  const segU = 32;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let ir = 0; ir < rings.length; ir++) {
    const [y, rx, rz, zOff] = rings[ir];
    const v = ir / (rings.length - 1);
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const a = u * Math.PI * 2;
      const pleat = y < 0.85 ? 0.004 * Math.sin(a * 7 + y * 5) : 0;
      positions.push(Math.cos(a) * (rx + pleat), y, zOff + Math.sin(a) * (rz + pleat));
      uvs.push(u, v);
    }
  }
  for (let ir = 0; ir < rings.length - 1; ir++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = ir * (segU + 1) + iu;
      const b = a + 1;
      const c = a + segU + 1;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  ensureOutwardWinding(positions, indices, (px, _py, pz) => [px, 0, pz - 0.105]);
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const body = new Mesh("studio_dream_kanha_fallback_body", scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.applyToMesh(body);
  body.parent = bodyParent;
  body.material = bodyMat;
  created.push(body);

  // Sculpted 3D head egg in neckParent space
  const hPos: number[] = [];
  const hUvs: number[] = [];
  const hIdx: number[] = [];
  const hU = 28;
  const hV = 18;
  for (let iv = 0; iv <= hV; iv++) {
    const v = iv / hV;
    const phi = v * Math.PI;
    const sp = Math.sin(phi);
    const cp = Math.cos(phi);
    for (let iu = 0; iu <= hU; iu++) {
      const u = iu / hU;
      const theta = u * Math.PI * 2;
      const jawNarrow = cp < 0 ? 1 + 0.18 * cp : 1;
      hPos.push(
        Math.cos(theta) * sp * 0.072 * jawNarrow,
        0.125 + cp * 0.098,
        0.072 + Math.sin(theta) * sp * 0.086 * jawNarrow,
      );
      hUvs.push(u, v);
    }
  }
  for (let iv = 0; iv < hV; iv++) {
    for (let iu = 0; iu < hU; iu++) {
      const a = iv * (hU + 1) + iu;
      const b = a + 1;
      const c = a + hU + 1;
      const d = c + 1;
      hIdx.push(a, b, c, b, d, c);
    }
  }
  ensureOutwardWinding(hPos, hIdx, (px, py, pz) => [px, py - 0.125, pz - 0.072]);
  const hNor: number[] = [];
  VertexData.ComputeNormals(hPos, hIdx, hNor);
  const head = new Mesh("studio_dream_kanha_fallback_head", scene);
  const hvd = new VertexData();
  hvd.positions = hPos;
  hvd.indices = hIdx;
  hvd.normals = hNor;
  hvd.uvs = hUvs;
  hvd.applyToMesh(head);
  head.parent = neckParent;
  head.material = faceMat;
  created.push(head);

  return created;
}

/**
 * Procedural dark organic smoke-wisp texture (`RawTexture`, zero DOM dependency so it runs
 * identically in WebGPU browsers and headless Vitest `NullEngine`).
 */
function createShadowSmokeTexture(scene: Scene): RawTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const lobes: readonly (readonly [number, number, number, number])[] = [
    [0.5, 0.54, 0.44, 0.58],
    [0.34, 0.46, 0.28, 0.38],
    [0.66, 0.48, 0.29, 0.36],
    [0.48, 0.72, 0.34, 0.45],
    [0.54, 0.32, 0.24, 0.26],
  ];
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const edgeDist = Math.hypot(u - 0.5, v - 0.5);
      const edgeFade = edgeDist >= 0.49 ? 0 : 1 - Math.max(0, (edgeDist - 0.28) / 0.21) ** 2;
      let alpha = 0;
      if (edgeFade > 0) {
        for (const [cx, cy, r, peak] of lobes) {
          const d = Math.hypot(u - cx, v - cy) / r;
          if (d >= 1) continue;
          const w = 1 - d;
          const contrib = peak * w * w * (3 - 2 * w);
          alpha = 1 - (1 - alpha) * (1 - contrib);
        }
        const curl = 0.84 + 0.16 * Math.sin(u * 13 + Math.cos(v * 10.5) * 1.45);
        alpha = clamp01(alpha * edgeFade * curl);
      }
      const o = (y * size + x) * 4;
      const shade = 0.42 + 0.58 * alpha;
      data[o] = Math.round(118 * shade);
      data[o + 1] = Math.round(114 * shade);
      data[o + 2] = Math.round(126 * shade);
      data[o + 3] = Math.round(alpha * 255);
    }
  }
  const tex = RawTexture.CreateRGBATexture(
    data,
    size,
    size,
    scene,
    true,
    false,
    Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
  );
  tex.name = SMOKE_TEX_NAME;
  tex.hasAlpha = true;
  tex.wrapU = Texture.CLAMP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  return tex;
}

/**
 * Photorealistic 3D apparition of Sora's late mother Kanha for Episode 1's opening dream
 * (both inside the candlelit hidden forest shrine and as a fleeting fading echo in the
 * Studio bedroom doorway):
 *
 * - Real anatomical 3D Southeast Asian female mesh in a tailored traditional 1920s Cambodian
 *   `Av Dai Veng` blouse & wrapped `Sampot` skirt (pruned subset of cached `ting_mong.glb`,
 *   with zero white Chanthou textures and zero wild hanging hair strands), completed with a
 *   sculpted 3D swept-back hairstyle, low nape chignon bun (`សក់បួង`), and draped `sbai`
 *   shoulder sash.
 * - Dark velvet-charcoal PBR materials augmented by `KanhaShadowApparitionPlugin` (WGSL + GLSL)
 *   for genuine directional candlelight / doorway Fresnel grazing rim, momentary storm-lightning
 *   rim, and wispy ankle-to-hem mist dissolution (zero cartoon 2D cutout, zero neon halo ring).
 * - Constant `PBRMATERIAL_ALPHABLEND` + `needDepthPrePass = true` + PrePass fog exclusion so
 *   materialization and dissolve run in a single WebGPU pipeline with zero runtime shader hitches.
 */
export class KanhaDreamPresence {
  readonly root: TransformNode;
  private readonly bodyPivot: TransformNode;
  private readonly bodyCenter: TransformNode;
  private readonly neckPivot: TransformNode;
  private readonly neckModelSpace: TransformNode;
  private readonly _meshes: AbstractMesh[] = [];
  private readonly ownedMeshes: Mesh[] = [];
  private readonly ownedMaterials: PBRMaterial[] = [];
  private readonly plugins: KanhaShadowApparitionPlugin[] = [];
  private readonly smokePlanes: Mesh[] = [];
  private readonly smokeMat: PBRMaterial;
  private readonly smokeTex: RawTexture;
  private asset: AssetContainer | null = null;
  private readonly rimDirScratch = new Vector3();
  private readonly moonDirScratch = new Vector3();
  private readonly awayScratch = new Vector3();
  private loaded = false;
  private disposed = false;
  private prePassRegistered = false;

  constructor(private readonly scene: Scene) {
    this.root = new TransformNode("studio_dream_kanha_presence", scene);
    this.bodyPivot = new TransformNode("studio_dream_kanha_body_pivot", scene);
    this.bodyPivot.parent = this.root;
    this.bodyPivot.scaling.setAll(KANHA_SCALE);

    // Center the authored figure cleanly over (0, 0, 0) with feet flush on y = 0.
    this.bodyCenter = new TransformNode("studio_dream_kanha_center", scene);
    this.bodyCenter.parent = this.bodyPivot;
    this.bodyCenter.position.set(BODY_CENTER_GLTF.x, 0, -BODY_CENTER_GLTF.z);

    // Anatomical neck pivot in positive-scale Babylon space (+Z forward, -X her left).
    this.neckPivot = new TransformNode("studio_dream_kanha_neck_pivot", scene);
    this.neckPivot.parent = this.bodyCenter;
    this.neckPivot.position.set(-NECK_PIVOT_GLTF.x, NECK_PIVOT_GLTF.y, NECK_PIVOT_GLTF.z);

    this.neckModelSpace = modelSpace("studio_dream_kanha_neck_ms", this.neckPivot, scene);

    // Three ultra-subtle dark shadow-smoke & ankle-incense wisps (NO bright orange halo ring).
    this.smokeTex = createShadowSmokeTexture(scene);
    this.smokeMat = new PBRMaterial("M_studio_dream_kanha_smoke", scene);
    this.smokeMat.unlit = true;
    this.smokeMat.albedoColor = Color3.Black();
    this.smokeMat.emissiveTexture = this.smokeTex;
    this.smokeMat.opacityTexture = this.smokeTex;
    this.smokeMat.emissiveColor = new Color3(0.032, 0.028, 0.038);
    this.smokeMat.alpha = 0;
    this.smokeMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.smokeMat.alphaMode = Constants.ALPHA_COMBINE;
    this.smokeMat.disableDepthWrite = true;
    this.smokeMat.backFaceCulling = false;

    for (let i = 0; i < SMOKE_WISPS.length; i++) {
      const spec = SMOKE_WISPS[i];
      const plane = CreatePlane(
        `studio_dream_kanha_smoke_${i}`,
        { width: spec.w, height: spec.h },
        scene,
      );
      plane.parent = this.root;
      plane.position.set(0, spec.y, spec.zOff);
      plane.rotation.z = spec.roll;
      plane.material = this.smokeMat;
      plane.alphaIndex = 16;
      plane.isPickable = false;
      plane.receiveShadows = false;
      plane.alwaysSelectAsActiveMesh = true;
      plane.isVisible = false;
      plane.setEnabled(false);
      this.smokePlanes.push(plane);
    }

    scene.onDisposeObservable.addOnce(() => this.clearPrePassExclusions());
    this.root.setEnabled(false);
  }

  /** True once `load()` has finished building the 3D apparition and it has not been disposed. */
  get isReady(): boolean {
    return this.loaded && !this.disposed;
  }

  /**
   * All PBR-lit 3D figure meshes (body, face, combed hair crown, sculpted chignon bun, and
   * draped `sbai` sash) so `StudioDreamShrine` can include them in its `dreamLights`.
   */
  get meshes(): readonly AbstractMesh[] {
    return this._meshes;
  }

  /**
   * Loads the pruned standing female subset from cached `ting_mong.glb` (zero white textures,
   * zero wild hair ribbons), adds her 1920s Cambodian hair sweep, chignon bun & draped `sbai`,
   * and binds her dark velvet-charcoal PBR + directional Fresnel rim shader plugin.
   */
  async load(): Promise<void> {
    if (this.loaded || this.disposed || this.scene.isDisposed) return;

    const bodyClothMat = this.createShadowMaterial("M_studio_dream_kanha_cloth", {
      albedo: new Color3(0.026, 0.023, 0.028),
      roughness: 0.84,
      sheenIntensity: 0.16,
      sheenColor: new Color3(0.28, 0.19, 0.12),
      twoSided: true,
      faceVeil: 0,
      rimGain: 1.0,
    });
    const sculptedClothMat = this.createShadowMaterial("M_studio_dream_kanha_drape", {
      albedo: new Color3(0.024, 0.021, 0.026),
      roughness: 0.85,
      sheenIntensity: 0.14,
      sheenColor: new Color3(0.26, 0.18, 0.12),
      twoSided: true,
      faceVeil: 0.08,
      rimGain: 0.96,
    });
    const faceMat = this.createShadowMaterial("M_studio_dream_kanha_face", {
      albedo: new Color3(0.024, 0.021, 0.024),
      roughness: 0.78,
      sheenIntensity: 0.06,
      sheenColor: new Color3(0.22, 0.16, 0.12),
      twoSided: false,
      faceVeil: 0.88,
      rimGain: 0.92,
    });
    const hairBaseMat = this.createShadowMaterial("M_studio_dream_kanha_hair_crown", {
      albedo: new Color3(0.015, 0.015, 0.019),
      roughness: 0.68,
      sheenIntensity: 0.22,
      sheenColor: new Color3(0.32, 0.22, 0.14),
      twoSided: false,
      faceVeil: 0.25,
      rimGain: 1.08,
    });
    const sculptedHairMat = this.createShadowMaterial("M_studio_dream_kanha_chignon", {
      albedo: new Color3(0.015, 0.015, 0.019),
      roughness: 0.7,
      sheenIntensity: 0.2,
      sheenColor: new Color3(0.3, 0.2, 0.13),
      twoSided: false,
      faceVeil: 0.35,
      rimGain: 1.05,
    });

    const loadedGlb = await this.tryLoadStandingWomanSubset(
      bodyClothMat,
      sculptedClothMat,
      faceMat,
      hairBaseMat,
      sculptedHairMat,
    );
    if (this.disposed || this.scene.isDisposed) {
      this.dispose();
      return;
    }

    if (!loadedGlb) {
      const fallbackMeshes = buildProceduralFallbackBody(
        this.scene,
        this.bodyCenter,
        this.neckPivot,
        sculptedClothMat,
        faceMat,
      );
      for (const m of fallbackMeshes) {
        this.configureFigureMesh(m, 14);
        this.ownedMeshes.push(m);
      }
    }

    // Add sculpted 1920s Cambodian swept hair, low nape chignon bun & draped sbai shoulder sash
    for (const hairPiece of buildCambodianChignonMeshes(
      this.scene,
      this.neckPivot,
      sculptedHairMat,
    )) {
      this.configureFigureMesh(hairPiece, 15);
      this.ownedMeshes.push(hairPiece);
    }
    const sbaiMesh = buildDrapedSbaiMesh(this.scene, this.bodyCenter, sculptedClothMat);
    this.configureFigureMesh(sbaiMesh, 14);
    this.ownedMeshes.push(sbaiMesh);

    this.registerPrePassExclusions();
    this.loaded = true;
    this.hide();
  }

  /**
   * Updates world position (`at`, feet on floor), subtle 3/4 stance & gentle maternal gaze toward
   * `eye`, C2 presence (`0..1`), living breathing (`time`), `reducedMotion`, flickering shrine or
   * bedroom doorway warm rim (`candleGlow`), and storm lightning burst (`lightning`).
   */
  update(
    at: Vector3,
    eye: Vector3,
    presence: number,
    time: number,
    reducedMotion: boolean,
    candleGlow = 1,
    lightning = 0,
  ): void {
    if (this.disposed || !this.loaded) return;
    const p = clamp01(presence);
    if (p <= 0.003) {
      this.hide();
      return;
    }

    if (!this.root.isEnabled()) this.root.setEnabled(true);
    for (const mesh of this._meshes) {
      if (!mesh.isVisible) mesh.isVisible = true;
    }

    // Place feet flush on `at` and adopt a natural cinematic 3/4 maternal stance facing `eye` (+Z).
    this.root.position.copyFrom(at);
    const dxEye = eye.x - at.x;
    const dzEye = eye.z - at.z;
    const yawToEye = Math.atan2(dxEye, dzEye);
    const inShrine = Vector3.DistanceSquared(at, DREAM_SHRINE_ORIGIN) < SHRINE_PROXIMITY_SQ;
    const bodyStanceOffset = inShrine ? -0.24 : -0.14;
    this.root.rotationQuaternion = null;
    this.root.rotation.set(0, yawToEye + bodyStanceOffset, 0);

    // Living calm breathing, micro-sway, and gentle sorrowful head gaze toward Sora's eye.
    const breathe = reducedMotion ? 0 : Math.sin(time * 1.12);
    const sway = reducedMotion ? 0 : Math.sin(time * 0.56 + 0.4);
    const listen = reducedMotion ? 0 : Math.sin(time * 0.48 + 1.1);
    const flicker = reducedMotion
      ? 1
      : 0.9 + 0.065 * Math.sin(time * 7.4 + 0.6) + 0.035 * Math.sin(time * 16.3 + 1.9);

    this.bodyPivot.scaling.set(KANHA_SCALE, KANHA_SCALE * (1 + breathe * 0.0045), KANHA_SCALE);
    this.bodyPivot.rotation.set(reducedMotion ? 0 : 0.008 * Math.cos(time * 0.42), 0, sway * 0.009);

    const eyeDistHoriz = Math.max(0.5, Math.hypot(dxEye, dzEye));
    const headY = at.y + 1.44;
    const lookPitch = Math.max(
      -0.18,
      Math.min(0.22, Math.atan2(headY - eye.y, eyeDistHoriz) * 0.45),
    );
    // Turn her head smoothly back from the 3/4 torso stance to meet Sora's eyes with maternal warmth.
    this.neckPivot.rotation.set(
      0.045 + lookPitch + breathe * 0.012,
      -bodyStanceOffset * 0.88 + listen * 0.024,
      -0.026 + sway * 0.018,
    );

    // Compute dynamic directional rim vector (actual shrine candles in dream; doorway backlight in bedroom).
    if (inShrine) {
      this.rimDirScratch.set(
        SHRINE_CANDLE_WORLD.x - at.x,
        SHRINE_CANDLE_WORLD.y - (at.y + 0.98),
        SHRINE_CANDLE_WORLD.z - at.z,
      );
      if (this.rimDirScratch.lengthSquared() < 1e-4) this.rimDirScratch.set(0.7, 0.1, -0.7);
      else this.rimDirScratch.normalize();

      this.moonDirScratch.set(
        DREAM_SHRINE_ORIGIN.x + 0.55 - at.x,
        5.2 - (at.y + 1.2),
        DREAM_SHRINE_ORIGIN.z - 2.5 - at.z,
      );
      if (this.moonDirScratch.lengthSquared() < 1e-4) this.moonDirScratch.set(0.2, 0.7, -0.68);
      else this.moonDirScratch.normalize();
    } else {
      // Studio bedroom doorway echo: warm hallway backlight spilling from behind/beside her silhouette.
      this.awayScratch.set(at.x - eye.x, 0, at.z - eye.z);
      const len = this.awayScratch.length();
      if (len > 1e-4) this.awayScratch.scaleInPlace(1 / len);
      else this.awayScratch.set(0, 0, -1);
      const sideX = -this.awayScratch.z;
      const sideZ = this.awayScratch.x;
      this.rimDirScratch.set(
        this.awayScratch.x * 0.68 + sideX * 0.58,
        0.26,
        this.awayScratch.z * 0.68 + sideZ * 0.58,
      );
      this.rimDirScratch.normalize();
      this.moonDirScratch.set(
        this.awayScratch.x * 0.5 - sideX * 0.55,
        0.66,
        this.awayScratch.z * 0.5 - sideZ * 0.55,
      );
      this.moonDirScratch.normalize();
    }

    const soft = smootherstep(p);
    const glow = clamp01(candleGlow) * flicker * (inShrine ? 1 : 0.78);
    const bolt = clamp01(lightning);

    for (const plugin of this.plugins) {
      plugin.origin.copyFrom(at);
      plugin.rimDir.copyFrom(this.rimDirScratch);
      plugin.moonDir.copyFrom(this.moonDirScratch);
      plugin.presence = soft;
      plugin.candle = glow;
      plugin.lightning = bolt;
      plugin.time = reducedMotion ? 0 : time;
    }

    // Subtle dark shadow-smoke & ankle-incense wisps (peaking softly while dissolving/materializing).
    const transitionVeil = Math.pow(Math.sin(Math.PI * p), 1.15);
    const smokeColor = inShrine ? glow : glow * 0.6;
    this.smokeMat.emissiveColor.set(
      0.026 + 0.036 * smokeColor + 0.045 * bolt,
      0.022 + 0.022 * smokeColor + 0.052 * bolt,
      0.03 + 0.012 * smokeColor + 0.072 * bolt,
    );
    this.smokeMat.alpha = Math.min(
      0.42,
      (0.24 * soft + 0.28 * transitionVeil) * Math.min(1, p * 2.2),
    );
    const showSmoke = this.smokeMat.alpha > 0.004;
    const localBillboardYaw = -bodyStanceOffset + Math.PI;
    for (let i = 0; i < this.smokePlanes.length; i++) {
      const plane = this.smokePlanes[i];
      const spec = SMOKE_WISPS[i];
      if (plane.isEnabled() !== showSmoke) plane.setEnabled(showSmoke);
      if (plane.isVisible !== showSmoke) plane.isVisible = showSmoke;
      if (!showSmoke) continue;
      const driftX = reducedMotion ? 0 : Math.sin(time * (0.48 + i * 0.14) + i * 2.1) * 0.055;
      const driftY = reducedMotion ? 0 : Math.cos(time * (0.36 + i * 0.11) + i * 1.4) * 0.03;
      const expand = 0.96 + 0.22 * (1 - soft) + 0.03 * Math.sin(time * 0.9 + i * 1.9);
      const layerVis = clamp01(spec.baseAlpha * soft + spec.fadePeak * transitionVeil) / 0.34;
      plane.position.set(driftX, spec.y + driftY + (1 - soft) * 0.08, spec.zOff);
      plane.scaling.set(expand, expand, 1);
      plane.rotation.y = localBillboardYaw + (i - 1) * 0.16;
      plane.rotation.z = spec.roll + (reducedMotion ? 0 : Math.sin(time * 0.38 + i * 1.7) * 0.08);
      plane.visibility = clamp01(layerVis);
    }
  }

  /**
   * Deterministic shader/pipeline warmup helper for `Prologue.warmup()` behind the black
   * loading curtain so WebGPU compiles the apparition shader once upfront (zero first-frame hitch).
   */
  setWarmMode(mode: "hidden" | "visible", at?: Vector3, eye?: Vector3): void {
    if (this.disposed || !this.loaded) return;
    if (mode === "hidden") {
      this.hide();
      return;
    }
    const targetAt =
      at ?? new Vector3(DREAM_SHRINE_ORIGIN.x - 0.84, 0.02, DREAM_SHRINE_ORIGIN.z + 2.45);
    const targetEye =
      eye ?? new Vector3(DREAM_SHRINE_ORIGIN.x + 0.24, 1.38, DREAM_SHRINE_ORIGIN.z + 5.95);
    this.update(targetAt, targetEye, 0.72, 0.5, true, 1, 0);
  }

  /** Hides Kanha cleanly without mutating materials or light lists. */
  hide(): void {
    if (this.disposed) return;
    for (const plugin of this.plugins) {
      plugin.presence = 0;
      plugin.lightning = 0;
    }
    this.smokeMat.alpha = 0;
    for (const plane of this.smokePlanes) {
      plane.isVisible = false;
      plane.setEnabled(false);
    }
    for (const mesh of this._meshes) mesh.isVisible = false;
    this.root.setEnabled(false);
  }

  /** Disposes all GPU resources, pruned GLB asset container, materials, textures, and nodes. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loaded = false;
    this.clearPrePassExclusions();

    for (const plane of this.smokePlanes) {
      if (!plane.isDisposed()) plane.dispose();
    }
    this.smokePlanes.length = 0;
    this.smokeMat.dispose();
    this.smokeTex.dispose();

    for (const mesh of this.ownedMeshes) {
      if (!mesh.isDisposed()) mesh.dispose(false, false);
    }
    this.ownedMeshes.length = 0;
    this._meshes.length = 0;

    for (const mat of this.ownedMaterials) mat.bumpTexture = null;
    this.asset?.dispose();
    this.asset = null;

    for (const mat of this.ownedMaterials) mat.dispose(true, false);
    this.ownedMaterials.length = 0;
    this.plugins.length = 0;

    if (!this.neckModelSpace.isDisposed()) this.neckModelSpace.dispose();
    if (!this.neckPivot.isDisposed()) this.neckPivot.dispose();
    if (!this.bodyCenter.isDisposed()) this.bodyCenter.dispose();
    if (!this.bodyPivot.isDisposed()) this.bodyPivot.dispose();
    if (!this.root.isDisposed()) this.root.dispose();
  }

  private createShadowMaterial(
    name: string,
    opts: {
      albedo: Color3;
      roughness: number;
      sheenIntensity: number;
      sheenColor: Color3;
      twoSided: boolean;
      faceVeil: number;
      rimGain: number;
    },
  ): PBRMaterial {
    const mat = new PBRMaterial(name, this.scene);
    mat.albedoColor = opts.albedo;
    mat.emissiveColor = Color3.Black();
    mat.metallic = 0;
    mat.roughness = opts.roughness;
    mat.metallicF0Factor = 0.14;
    mat.specularIntensity = 0.55;
    mat.environmentIntensity = 0.08;
    mat.enableSpecularAntiAliasing = true;
    mat.maxSimultaneousLights = 8;
    mat.backFaceCulling = !opts.twoSided;
    mat.twoSidedLighting = opts.twoSided;
    // Constant alpha-blend + depth prepass: ONE WebGPU pipeline across 0..1 presence with
    // zero X-ray internal overlap and zero runtime shader recompiles.
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    mat.alphaMode = Constants.ALPHA_COMBINE;
    mat.needDepthPrePass = true;
    mat.useRadianceOverAlpha = false;
    mat.useSpecularOverAlpha = false;
    if (opts.sheenIntensity > 0) {
      mat.sheen.isEnabled = true;
      mat.sheen.intensity = opts.sheenIntensity;
      mat.sheen.roughness = 0.72;
      mat.sheen.color.copyFrom(opts.sheenColor);
    }
    const plugin = new KanhaShadowApparitionPlugin(mat, opts.faceVeil, opts.rimGain);
    this.plugins.push(plugin);
    this.ownedMaterials.push(mat);
    return mat;
  }

  private configureFigureMesh(mesh: AbstractMesh, alphaIndex: number): void {
    mesh.isPickable = false;
    mesh.receiveShadows = false;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.alphaIndex = alphaIndex;
    mesh.visibility = 1;
    this._meshes.push(mesh);
  }

  private async tryLoadStandingWomanSubset(
    bodyClothMat: PBRMaterial,
    sculptedClothMat: PBRMaterial,
    faceMat: PBRMaterial,
    hairBaseMat: PBRMaterial,
    sculptedHairMat: PBRMaterial,
  ): Promise<boolean> {
    if (typeof fetch === "undefined") return false;
    try {
      if (!loadersReady) {
        registerBuiltInLoaders();
        loadersReady = true;
      }
      const url = `${import.meta.env.BASE_URL}assets/ep1/ting_mong.glb`;
      const bytes = await fetchCachedAsset(url, undefined, { foreground: true });
      if (this.disposed || this.scene.isDisposed) return false;

      const container = await LoadAssetContainerAsync(bytes, this.scene, {
        pluginExtension: ".glb",
        name: "ep1_dream_kanha.glb",
        pluginOptions: {
          gltf: {
            ...NO_AUTO_ANIMATION.gltf,
            onParsed: (data) => {
              const gltf = data.json as PrunableGltf;
              keepGltfNodes(gltf, (name) => KEPT_STANDING_NODES.has(name));
              const mats = gltf.materials ?? [];
              for (const mesh of gltf.meshes ?? []) {
                if (!mesh.primitives) continue;
                mesh.primitives = mesh.primitives.filter((prim) => {
                  const matName =
                    prim.material !== undefined ? (mats[prim.material]?.name ?? "") : "";
                  return !DROPPED_PRIMITIVE_MATS.has(matName);
                });
              }
              for (const mat of mats) {
                const name = mat.name ?? "";
                if (!name.includes("offering")) continue;
                if (mat.pbrMetallicRoughness) {
                  delete mat.pbrMetallicRoughness.baseColorTexture;
                  delete mat.pbrMetallicRoughness.metallicRoughnessTexture;
                  mat.pbrMetallicRoughness.baseColorFactor = [0.022, 0.02, 0.025, 1];
                  mat.pbrMetallicRoughness.metallicFactor = 0;
                  mat.pbrMetallicRoughness.roughnessFactor = 0.85;
                }
                delete mat.occlusionTexture;
                delete mat.emissiveTexture;
                delete mat.extensions;
                if (!KEEP_NORMAL_MATS.has(name)) {
                  delete mat.normalTexture;
                }
              }
            },
          },
        },
      });

      if (this.disposed || this.scene.isDisposed) {
        container.dispose();
        return false;
      }

      this.asset = container;
      realiseInstances(container);
      container.addAllToScene();

      for (const rootNode of container.rootNodes) {
        if (rootNode.name === "__root__") {
          rootNode.parent = this.bodyCenter;
        }
      }

      // Re-parent head & combed hair base under `neckModelSpace` so rotating `neckPivot`
      // turns her head, combed crown, and sculpted Cambodian chignon cleanly together.
      for (const node of container.getNodes()) {
        if (
          node instanceof TransformNode &&
          (node.name === "ting_mong_offering_standing_head" ||
            node.name === "ting_mong_offering_standing_hair")
        ) {
          node.parent = this.neckModelSpace;
          node.position.set(0, 0, 0);
        }
      }

      // Bind our dark charcoal-ink PBR + Fresnel materials, preserving the kept cloth/face/hair normal maps.
      let boundAny = false;
      for (const mesh of container.meshes) {
        if (!(mesh instanceof Mesh) || mesh.getTotalVertices() === 0) continue;
        const srcMat = mesh.material instanceof PBRMaterial ? mesh.material : null;
        const srcName = srcMat?.name ?? "";

        const adoptNormal = (target: PBRMaterial, level: number): void => {
          if (!srcMat?.bumpTexture || target.bumpTexture) return;
          target.bumpTexture = srcMat.bumpTexture;
          target.bumpTexture.level = level;
          target.invertNormalMapX = srcMat.invertNormalMapX;
          target.invertNormalMapY = srcMat.invertNormalMapY;
          target.useObjectSpaceNormalMap = srcMat.useObjectSpaceNormalMap;
        };

        if (srcName.includes("hair_base")) {
          adoptNormal(hairBaseMat, 1.1);
          mesh.material = hairBaseMat;
          this.configureFigureMesh(mesh, 15);
        } else if (srcName.includes("face")) {
          adoptNormal(faceMat, 0.95);
          mesh.material = faceMat;
          this.configureFigureMesh(mesh, 14);
        } else if (srcName.includes("eyes")) {
          mesh.material = sculptedHairMat;
          this.configureFigureMesh(mesh, 14);
        } else if (srcName.includes("standing_body")) {
          adoptNormal(bodyClothMat, 1.25);
          mesh.material = bodyClothMat;
          this.configureFigureMesh(mesh, 14);
        } else {
          mesh.material = sculptedClothMat;
          this.configureFigureMesh(mesh, 14);
        }
        boundAny = true;
      }

      return boundAny;
    } catch (error) {
      console.warn("[KanhaDreamPresence] falling back to procedural 3D silhouette", error);
      return false;
    }
  }

  private registerPrePassExclusions(): void {
    const prePass = this.scene.prePassRenderer;
    if (!prePass || this.prePassRegistered) return;
    const excluded = prePass.excludedMaterials;
    for (const mat of this.ownedMaterials) {
      if (!excluded.includes(mat)) excluded.push(mat);
    }
    this.prePassRegistered = true;
  }

  private clearPrePassExclusions(): void {
    const prePass = this.scene.prePassRenderer;
    if (!prePass) return;
    const excluded = prePass.excludedMaterials;
    for (const mat of this.ownedMaterials) {
      const idx = excluded.indexOf(mat);
      if (idx !== -1) excluded.splice(idx, 1);
    }
    this.prePassRegistered = false;
  }
}
