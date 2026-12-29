import type { Game } from "@/core/Game";
import { dropTransmission, loadCachedGlb, realiseInstances } from "@/core/areaLoader";
import type { Scene } from "@babylonjs/core/scene";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Constants } from "@babylonjs/core/Engines/constants";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { MirrorTexture } from "@babylonjs/core/Materials/Textures/mirrorTexture";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import type { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Plane } from "@babylonjs/core/Maths/math.plane";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import type { MorphTarget } from "@babylonjs/core/Morph/morphTarget";
import {
  drift,
  taxiDriverBody,
  taxiDriverFace,
  taxiSoraBody,
  type DriverBodyPose,
  type DriverFace,
  type SoraBodyPose,
} from "./taxiDriver";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { cacheShadowReadiness } from "@/render/renderSetup";
import { mergeRigidHierarchy, mergeStaticMeshes } from "@/render/staticBatcher";
import { addStaticBox } from "@/core/physics";
import { buildTaxiRoadside, surveyTaxiRoadside } from "./taxiRoadside";
import { StormSky } from "@/render/weather/StormSky";
import { MocapFigure } from "@/shared/entities/MocapFigure";
import { NIGHT_LOOK } from "@/render/nightLook";
import { applyRainWetness } from "@/render/surfaceDetail";
import { TaxiWeather } from "./TaxiWeather";
import { applyFoliageWind } from "@/render/FoliageWind";
import { gradeJungle } from "../act1/jungleGrade";
import { TaxiRain } from "./TaxiRain";
import { resolveTaxiPerfBudget, type TaxiPerfBudget } from "./taxiPerfBudget";
import {
  TAXI_FOREST_START,
  TAXI_GROUND_DROP,
  TAXI_PADDY_END,
  TAXI_PADDY_WATER,
  taxiDistance,
  taxiRoadPoint,
  taxiRoadPose,
  taxiRoadX,
  taxiRouteChunkVisible,
  taxiSpeed,
  taxiWiperAngle,
} from "./taxiMotion";
import {
  TAXI_SCARE_BEATS,
  taxiElectrics,
  taxiFlinch,
  taxiSpiritAt,
  taxiSwerve,
} from "./taxiApparitions";
import {
  GHOST_SHADOW_CHARCOAL,
  ghostDissolveCurves,
  ghostShadowMistTexture,
  wearWhiteGhostLook,
} from "../entities/whiteGhostLook";
import { taxiAnxietyLevel } from "./TaxiSoundscape";
import { TaxiMist } from "./TaxiMist";
import { foliageKind } from "@/render/FoliageWind";
import type { PlantPart, PlantTemplate } from "@/render/plantCopies";
import {
  buildTaxiForest,
  isVillagePlantNode,
  takeTaxiForest,
  type TaxiObstacle,
} from "./taxiForest";
import { buildTaxiFarForest } from "./taxiForestDepth";
import { buildTaxiPaddies } from "./taxiPaddies";
import { TaxiHorizon } from "./taxiHorizon";
import { TaxiScarecrows, taxiScarecrowRoom } from "./taxiScarecrows";
import { buildTaxiVillageShops, isVillageShopNode, roadsideReach } from "./taxiVillageShops";
import { TaxiTallGrass } from "./TaxiTallGrass";
import { ageTaxiCabin } from "./taxiCabinWear";
import { applyTaxiCabinDetailPass } from "./TaxiCabinDetailPass";
import { buildTaxiKhmerProps, type TaxiKhmerPropsResult } from "./TaxiKhmerProps";
import { enhanceTaxiMaterials, installMonsoonNightEnvironment } from "../shared/NightLookCraft";

/** The white-dress woman is built 1.62 m tall; the haunts are placed for a 1.58 m figure. */
const TAXI_GHOST_SCALE = 1.58 / 1.62;
/** Metres ahead that each kind of roadside piece is drawn, whatever the quality allows beyond. */
const REACH_AHEAD = { goods: 40, building: 102, undergrowth: 54, rice: 96 } as const;
/** Leaf materials the headlamps reach, graded to match ep1-refine's deep wet jungle palette. */
const FOLIAGE_IN_THE_LAMPS =
  /^(M_forest_leaf|fern_02|shrub_02|M_bamboo_leaves|M_palm_fan|M_forest_grass|M_taxi_rice|banana_leef|M_ep1_flora_|M_flora_|M_paddy_rice_)/;
const HEADLAMP_LEAF_TINT = new Color3(0.42, 0.5, 0.34);

/**
 * Whether a cabin mesh is visible behind the rear-view mirror (excludes exterior bodywork,
 * fenders, front dashboard/footwell, driver, and Sora to cut mirror RTT cost by ~80%).
 */
function isMirrorCabinMesh(mesh: AbstractMesh): boolean {
  if (
    /taxi_driver|taxi_sora|taxi_charm|mirror|gardeboue|body_lacquer|taxi_steering|taxi_dash_|taxi_meter_|taxi_underdash|taxi_firewall|taxi_trans_|taxi_gear_|taxi_handbrake|taxi_wing_mirror|taxi_wiper_motor|taxi_indicator|taxi_ignition|taxi_key_fob|taxi_rubber_floor|taxi_floor_mat|taxi_tracked_mud|taxi_footwell|taxi_kick_piping|taxi_cowl_vent|taxi_door_sill/.test(
      mesh.name,
    )
  )
    return false;
  if (
    /M_gardeboue|M_taxi_body_lacquer|M_taxi_headlamp|M_taxi_sora|M_taxi_driver|M_cab_radio|M_cab_meter|M_cab_footwell/.test(
      mesh.material?.name ?? "",
    )
  )
    return false;
  mesh.computeWorldMatrix(true);
  return mesh.getBoundingInfo().boundingBox.minimumWorld.z < 0.15;
}

/** Procedural organic radial alpha mask so road puddles feather naturally into wet laterite mud. */
function makePuddleEdgeMask(scene: Scene): RawTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5;
      const v = (y + 0.5) / size - 0.5;
      const ang = Math.atan2(v, u);
      const r = Math.hypot(u, v) * 2;
      // Organic ruffled shoreline edge matching natural rain puddles in wheel ruts
      const edge =
        0.92 +
        0.045 * Math.sin(ang * 5 + 0.8) +
        0.025 * Math.sin(ang * 11 - 1.3) +
        0.015 * Math.cos(ang * 17 + 0.4);
      const t = Math.max(0, Math.min(1, (edge - r) / 0.36));
      const alpha = Math.round(t * t * (3 - 2 * t) * 238);
      const i = (y * size + x) * 4;
      data[i] = alpha;
      data[i + 1] = alpha;
      data[i + 2] = alpha;
      data[i + 3] = alpha;
    }
  }
  const tex = RawTexture.CreateRGBATexture(data, size, size, scene, true, false);
  tex.name = "taxi_puddle_edge_alpha";
  tex.hasAlpha = true;
  tex.wrapU = 0; // CLAMP_ADDRESSMODE
  tex.wrapV = 0;
  return tex;
}

/** Layered raindrop impact concentric rings + monsoon wind micro-ripples normal map. */
function makeRainRippleNormals(scene: Scene): RawTexture {
  const size = 256;
  const heights = new Float32Array(size * size);
  const drops = [
    [0.18, 0.24, 0.13, 1.0],
    [0.64, 0.19, 0.11, 0.85],
    [0.42, 0.58, 0.15, 0.95],
    [0.82, 0.67, 0.12, 0.8],
    [0.21, 0.81, 0.1, 0.75],
    [0.73, 0.41, 0.09, 0.7],
    [0.52, 0.88, 0.11, 0.82],
    [0.08, 0.52, 0.095, 0.72],
    [0.91, 0.14, 0.085, 0.68],
  ] as const;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      let h =
        Math.sin((u * 4 + v * 3) * Math.PI * 2) * 0.16 +
        Math.sin((-u * 6 + v * 5) * Math.PI * 2) * 0.12 +
        Math.cos((u * 9 - v * 8) * Math.PI * 2) * 0.07;
      for (const [cx, cy, rad, amp] of drops) {
        let dx = u - cx;
        let dy = v - cy;
        if (dx > 0.5) dx -= 1;
        if (dx < -0.5) dx += 1;
        if (dy > 0.5) dy -= 1;
        if (dy < -0.5) dy += 1;
        const d = Math.hypot(dx, dy);
        if (d < rad) {
          const k = d / rad;
          const env = (1 - k) * (1 - k) * Math.min(1, k * 6);
          h += Math.sin(k * Math.PI * 5) * env * amp * 0.55;
        }
      }
      heights[y * size + x] = h;
    }
  }
  const normals = new Uint8Array(size * size * 4);
  const strength = 0.55;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      const nx = -(heights[y * size + xp] - heights[y * size + xm]) * strength;
      const ny = -(heights[yp * size + x] - heights[ym * size + x]) * strength;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      normals[i] = Math.round(127.5 + (nx / len) * 127.5);
      normals[i + 1] = Math.round(127.5 + (ny / len) * 127.5);
      normals[i + 2] = Math.round(127.5 + 127.5 / len);
      normals[i + 3] = 255;
    }
  }
  const tex = RawTexture.CreateRGBATexture(normals, size, size, scene, true, false);
  tex.name = "taxi_shallow_water_ripples";
  tex.level = 0.34;
  return tex;
}

const DRIVER_SKIN_PORE_TEX = "taxi_driver_skin_pore_detail";

/**
 * Seamless 256x256 organic human skin-pore & Langer micro-furrow Babylon PBR detailMap
 * (R=albedo, G=normalY, B=neutral roughness 128, A=normalX). Uses smooth jittered cellular
 * pores (~25 texels per cell) and crossed micro-lines so close-ups read as living dermis
 * without Nyquist shimmer, noisy dots, or perturbing the baked anatomical roughness map.
 */
function makeSkinPoreDetail(scene: Scene): RawTexture {
  const existing = scene.textures.find((t) => t.name === DRIVER_SKIN_PORE_TEX);
  if (existing instanceof RawTexture) return existing;
  const size = 256;
  const cells = 10;
  const cellSize = size / cells;
  const hash = (ix: number, iy: number, seed: number) => {
    const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  // Precompute periodic jittered cellular pore centres, radii and depths.
  const px = new Float32Array(cells * cells);
  const py = new Float32Array(cells * cells);
  const pr = new Float32Array(cells * cells);
  const pd = new Float32Array(cells * cells);
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      const idx = cy * cells + cx;
      px[idx] = (cx + 0.18 + hash(cx, cy, 1) * 0.64) * cellSize;
      py[idx] = (cy + 0.18 + hash(cx, cy, 2) * 0.64) * cellSize;
      pr[idx] = 3.6 + hash(cx, cy, 3) * 1.9;
      pd[idx] = 0.52 + hash(cx, cy, 4) * 0.48;
    }
  }
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const uV = (y + 0.5) / size;
    const gcy = Math.floor(y / cellSize);
    for (let x = 0; x < size; x++) {
      const uU = (x + 0.5) / size;
      const gcx = Math.floor(x / cellSize);
      // 1. Organic cellular dermal pores (wrapped 3x3 neighbourhood).
      let pore = 0;
      for (let oy = -1; oy <= 1; oy++) {
        const cy = (gcy + oy + cells) % cells;
        for (let ox = -1; ox <= 1; ox++) {
          const cx = (gcx + ox + cells) % cells;
          const idx = cy * cells + cx;
          let dx = x + 0.5 - px[idx];
          let dy = y + 0.5 - py[idx];
          if (dx > size * 0.5) dx -= size;
          if (dx < -size * 0.5) dx += size;
          if (dy > size * 0.5) dy -= size;
          if (dy < -size * 0.5) dy += size;
          const r = pr[idx];
          const d2 = (dx * dx + dy * dy) / (r * r);
          if (d2 < 2.2) {
            pore -= Math.exp(-d2 * 1.75) * pd[idx];
          }
        }
      }
      // 2. Subtle crossed epidermal Langer micro-lines connecting pores (organic domain warp).
      const warpA = 0.045 * Math.sin((uU * 3 + uV * 2) * Math.PI * 2);
      const warpB = 0.045 * Math.cos((uU * 2 - uV * 3) * Math.PI * 2);
      const lineA = Math.sin((uU * 8 + uV * 5 + warpA) * Math.PI * 2);
      const lineB = Math.sin((uU * 6 - uV * 9 + warpB) * Math.PI * 2);
      const microLine = (lineA * 0.55 + lineB * 0.45) * 0.2;
      // 3. Soft intermediate cellular micro-undulation.
      const pebble =
        Math.sin((uU * 14 + uV * 11) * Math.PI * 2) *
        Math.cos((uU * 11 - uV * 13) * Math.PI * 2) *
        0.12;
      height[y * size + x] = pore * 0.72 + microLine + pebble;
    }
  }
  // Normalize mean to zero so albedo modulation stays strictly tone-neutral around 128.
  let mean = 0;
  for (let i = 0; i < height.length; i++) mean += height[i];
  mean /= height.length;
  for (let i = 0; i < height.length; i++) height[i] -= mean;

  const at = (xx: number, yy: number) => height[((yy + size) % size) * size + ((xx + size) % size)];
  const rgba = new Uint8Array(size * size * 4);
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const strength = 0.85;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = -(at(x + 1, y) - at(x - 1, y)) * strength;
      const ny = -(at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(nx, ny, 1);
      const h = at(x, y);
      const o = (y * size + x) * 4;
      rgba[o] = clampByte(128 + h * 20);
      rgba[o + 1] = clampByte(127.5 + (ny / len) * 127.5);
      // Strictly neutral B=128 so baked cornea/T-zone/cheek/hair roughness stays untouched.
      rgba[o + 2] = 128;
      rgba[o + 3] = clampByte(127.5 + (nx / len) * 127.5);
    }
  }
  const tex = RawTexture.CreateRGBATexture(
    rgba,
    size,
    size,
    scene,
    true,
    false,
    Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
  );
  tex.name = DRIVER_SKIN_PORE_TEX;
  tex.wrapU = tex.wrapV = RawTexture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 8;
  tex.uScale = tex.vScale = 26;
  return tex;
}

/**
 * WebGL2 (GLSL) & WebGPU (WGSL) fragment block for `M_taxi_driver_skin` injected at
 * `CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION`:
 * 1. Replaces Babylon's unmasked `diffuseTransmissionBase` (which otherwise leaks orange-red
 *    through jet-black hair, eyebrows, pupils and dark oral depth) with albedo- & skin-masked
 *    warm dermal scatter.
 * 2. Adds subtle pre-integrated-style warm hemoglobin scatter strictly along the living skin
 *    shadow terminator (zero in deep shadow, zero in bright highlights).
 * 3. Adds subtle warm epidermal vellus-hair grazing wrap strictly on lit living skin.
 * 4. Restores crisp wet tear-film corneal specular catchlights on the eyeball (`roughness < 0.15`)
 *    without adding greasy shine to skin, brows, stubble or hair.
 */
export function driverSkinCraftCode(wgsl: boolean): string {
  const glsl = `#ifndef UNLIT
{
  float ds_luma = dot(surfaceAlbedo, vec3(0.299, 0.587, 0.114));
  float ds_warmth = smoothstep(1.06, 1.42, surfaceAlbedo.r / max(surfaceAlbedo.g, 0.001));
  float ds_skin = smoothstep(0.012, 0.040, ds_luma)
    * ds_warmth
    * smoothstep(0.14, 0.24, roughness)
    * (1.0 - smoothstep(0.76, 0.90, roughness));
  float ds_eye = 1.0 - smoothstep(0.09, 0.15, roughness);
  float ds_diffLum = dot(diffuseBase, vec3(0.299, 0.587, 0.114));
#ifdef SS_TRANSLUCENCY
  vec3 ds_rawTrans = diffuseTransmissionBase * U.vLightingIntensity.x * ambientOcclusionForDirectDiffuse;
  vec3 ds_dermalTrans = ds_rawTrans * (surfaceAlbedo * 2.1 + vec3(0.05, 0.014, 0.006)) * ds_skin;
  finalDiffuse = max(finalDiffuse - ds_rawTrans + ds_dermalTrans, vec3(0.0));
#endif
  float ds_term = smoothstep(0.002, 0.048, ds_diffLum) * (1.0 - smoothstep(0.085, 0.34, ds_diffLum));
  finalDiffuse = finalDiffuse + surfaceAlbedo * vec3(0.24, 0.055, 0.018) * (ds_term * ds_skin * 0.58)
    * U.vLightingIntensity.x * ambientOcclusionForDirectDiffuse;
  float ds_fres = 1.0 - clamp(NdotV, 0.0, 1.0);
  float ds_fres4 = ds_fres * ds_fres * ds_fres * ds_fres;
  float ds_vellus = ds_fres4 * ds_skin * smoothstep(0.008, 0.14, ds_diffLum);
  finalDiffuse = finalDiffuse + vec3(0.11, 0.072, 0.048) * (ds_vellus * 0.52) * aoOut.ambientOcclusionColor;
#ifdef SPECULARTERM
  finalSpecularScaled = finalSpecularScaled * (1.0 + ds_eye * 2.15);
#endif
#ifdef REFLECTION
  finalRadianceScaled = finalRadianceScaled * (1.0 + ds_eye * 1.1);
#endif
}
#endif`;
  if (!wgsl) return glsl.replace(/\bU\./g, "");
  return glsl
    .replace(
      /^(\s*)(float|vec3) (\w+) =/gm,
      (_, indent: string, type: string, name: string) =>
        `${indent}let ${name}: ${type === "float" ? "f32" : "vec3f"} =`,
    )
    .replace(/\bvec3\(/g, "vec3f(")
    .replace(/\bU\./g, "uniforms.");
}

/**
 * Lightweight zero-uniform MaterialPlugin giving `M_taxi_driver_skin` albedo-masked dermal SSS,
 * warm hemoglobin terminator curvature, subtle lit-skin vellus wrap, and wet cornea catchlights
 * identically across WebGL2 and WebGPU.
 */
export class DriverSkinCraftPlugin extends MaterialPluginBase {
  constructor(material: PBRMaterial) {
    super(material, "DriverSkinCraft", 200, {}, true, true);
    this.doNotSerialize = true;
  }

  override isCompatible(): boolean {
    return true;
  }

  override getClassName(): string {
    return "DriverSkinCraftPlugin";
  }

  override getCustomCode(type: string, language: ShaderLanguage): Record<string, string> | null {
    if (type !== "fragment") return null;
    return {
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: driverSkinCraftCode(
        language === ShaderLanguage.WGSL,
      ),
    };
  }
}

/**
 * Tileable 256x256 smooth-yarn Babylon PBR detailMap (R=albedo, G=normalY, B=roughness, A=normalX)
 * with 16 rounded threads per tile (16 texels per yarn — zero Nyquist checkerboard aliasing or
 * moiré at oblique angles). `plain = true` builds crisp plain-weave cotton poplin; `plain = false`
 * builds broken 2/2 herringbone/twill wool tweed for the driver's newsboy flat cap.
 */
function makeClothWeave(scene: Scene, name: string, repeat: number, plain = false): RawTexture {
  const existing = scene.textures.find((t) => t.name === name);
  if (existing instanceof RawTexture) return existing;
  const size = 256;
  const threads = 16;
  const pitch = size / threads;
  const height = new Float32Array(size * size);
  const tone = new Float32Array(size * size);
  const yarnBody = (k: number, axis: number) =>
    0.85 + 0.15 * Math.sin(((k % threads) + 1) * 12.9898 + axis * 78.233);
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / pitch;
    const j = Math.floor(v);
    const dv = v - j;
    const weftArch = Math.sin(Math.PI * dv);
    const weftBody = yarnBody(j, 1);
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / pitch;
      const i = Math.floor(u);
      const du = u - i;
      const warpArch = Math.sin(Math.PI * du);
      const warpBody = yarnBody(i, 0);
      const slub =
        0.08 * Math.sin((u * 1.5 + j * 2.1) * Math.PI) +
        0.08 * Math.cos((v * 1.5 + i * 1.9) * Math.PI);
      const warp = warpArch * warpBody * (1 + slub);
      const weft = weftArch * weftBody * (1 - slub);
      let over: boolean;
      if (plain) {
        over = (i + j) % 2 === 0;
      } else {
        // Classic 2/2 broken herringbone wool tweed reversing every 8 warp threads.
        const chevron = i < threads / 2 ? i + j : threads - 1 - i + j;
        over = chevron % 4 < 2;
      }
      const h = over
        ? Math.max(warp * (0.64 + 0.36 * weftArch), weft * 0.44)
        : Math.max(weft * (0.64 + 0.36 * warpArch), warp * 0.44);
      height[y * size + x] = h;
      tone[y * size + x] = h - 0.55 + slub * 0.5;
    }
  }
  const at = (xx: number, yy: number) => height[((yy + size) % size) * size + ((xx + size) % size)];
  const rgba = new Uint8Array(size * size * 4);
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const strength = plain ? 1.25 : 1.4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = -(at(x + 1, y) - at(x - 1, y)) * strength;
      const ny = -(at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(nx, ny, 1);
      const h = at(x, y);
      const o = (y * size + x) * 4;
      rgba[o] = clampByte(128 + tone[y * size + x] * (plain ? 34 : 44));
      rgba[o + 1] = clampByte(127.5 + (ny / len) * 127.5);
      // Yarn crests slightly smoother, inter-thread valleys slightly rougher around neutral 128.
      rgba[o + 2] = clampByte(136 - h * 18);
      rgba[o + 3] = clampByte(127.5 + (nx / len) * 127.5);
    }
  }
  const tex = RawTexture.CreateRGBATexture(
    rgba,
    size,
    size,
    scene,
    true,
    false,
    Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
  );
  tex.wrapU = tex.wrapV = RawTexture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 8;
  tex.uScale = tex.vScale = repeat;
  tex.name = name;
  return tex;
}

/**
 * Applies calibrated runtime PBR shading for the sculpted taxi driver's 4 hero materials
 * (`M_taxi_driver_skin`, `M_taxi_driver_cloth`, `M_taxi_driver_cap`, `M_taxi_driver_leather`)
 * plus legacy `M_taxi_driver_eye`. Designed to reinforce the Cycles-baked ORM/normal atlases
 * without double-stacking micro-relief, washing out crevice AO, or bleeding SSS onto dark hair/eyes.
 */
export function styleTaxiDriverMaterial(
  material: PBRMaterial,
  scene: Scene,
  clothWeave?: (repeat: number, plain?: boolean) => RawTexture,
): boolean {
  const getWeave =
    clothWeave ??
    ((repeat: number, plain = false) =>
      makeClothWeave(scene, `taxi_cloth_weave_${repeat}_${plain ? "p" : "t"}`, repeat, plain));

  if (material.name === "M_taxi_driver_skin") {
    // Living Khmer human skin + wet corneas + matte brows/stubble/hair sharing one 2K atlas:
    // baked 1K UASTC ORM drives cornea (0.06-0.08), tear-line (0.16-0.22), lips/T-zone/nails
    // (0.26-0.38), satin cheeks/hands (0.46-0.60), and matte brows/stubble/hair (0.72-0.92).
    material.metallic = 0;
    material.roughness = 1;
    material.metallicF0Factor = 0.56;
    material.specularIntensity = 0.44;
    material.environmentIntensity = 0.28;
    material.directIntensity = 1.0;
    material.ambientTextureImpactOnAnalyticalLights = 0.82;
    material.enableSpecularAntiAliasing = true;
    material.clearCoat.isEnabled = false;
    material.sheen.isEnabled = false;
    if (material.bumpTexture) material.bumpTexture.level = 0.85;
    material.subSurface.isTranslucencyEnabled = true;
    material.subSurface.useAlbedoToTintTranslucency = true;
    material.subSurface.translucencyIntensity = 0.098;
    material.subSurface.tintColor = new Color3(0.84, 0.3, 0.16);
    material.subSurface.diffusionDistance = new Color3(0.85, 0.32, 0.18);
    material.subSurface.minimumThickness = 0.5;
    material.subSurface.maximumThickness = 1.0;
    material.detailMap.isEnabled = true;
    material.detailMap.texture = makeSkinPoreDetail(scene);
    material.detailMap.diffuseBlendLevel = 0.09;
    material.detailMap.bumpLevel = 0.118;
    material.detailMap.roughnessBlendLevel = 0;
    if (!material.pluginManager?.getPlugin("DriverSkinCraft")) {
      new DriverSkinCraftPlugin(material);
    }
    return true;
  }

  if (material.name === "M_taxi_driver_cloth") {
    // Woven 1930s Cambodian cotton poplin work shirt + dark drill trousers (with horn/MOP buttons
    // at baked roughness 0.28-0.38 catching subtle glints while cotton stays 0.76-0.94 matte).
    material.metallic = 0;
    material.roughness = 1;
    material.metallicF0Factor = 0.42;
    material.specularIntensity = 0.36;
    material.environmentIntensity = 0.34;
    material.directIntensity = 1.0;
    material.ambientTextureImpactOnAnalyticalLights = 0.85;
    material.enableSpecularAntiAliasing = true;
    material.clearCoat.isEnabled = false;
    material.sheen.isEnabled = true;
    material.sheen.intensity = 0.16;
    material.sheen.roughness = 0.72;
    material.sheen.linkSheenWithAlbedo = true;
    material.sheen.albedoScaling = true;
    material.detailMap.isEnabled = true;
    material.detailMap.texture = getWeave(68, true);
    material.detailMap.diffuseBlendLevel = 0.11;
    material.detailMap.bumpLevel = 0.16;
    material.detailMap.roughnessBlendLevel = 0.05;
    if (material.bumpTexture) material.bumpTexture.level = 0.88;
    return true;
  }

  if (material.name === "M_taxi_driver_cap") {
    // Dedicated weathered charcoal-taupe wool herringbone tweed flat cap (roughness 0.78-0.92,
    // rubbed visor brim 0.74-0.80) with soft albedo-linked fibrous wool grazing sheen.
    material.metallic = 0;
    material.roughness = 1;
    material.metallicF0Factor = 0.38;
    material.specularIntensity = 0.34;
    material.environmentIntensity = 0.4;
    material.directIntensity = 1.0;
    material.ambientTextureImpactOnAnalyticalLights = 0.85;
    material.enableSpecularAntiAliasing = true;
    material.clearCoat.isEnabled = false;
    material.sheen.isEnabled = true;
    material.sheen.intensity = 0.38;
    material.sheen.roughness = 0.76;
    material.sheen.linkSheenWithAlbedo = true;
    material.sheen.albedoScaling = true;
    material.detailMap.isEnabled = true;
    material.detailMap.texture = getWeave(26, false);
    material.detailMap.diffuseBlendLevel = 0.13;
    material.detailMap.bumpLevel = 0.16;
    material.detailMap.roughnessBlendLevel = 0.08;
    if (material.bumpTexture) material.bumpTexture.level = 0.9;
    return true;
  }

  if (material.name === "M_taxi_driver_leather") {
    // Pebbled, creased full-grain belt & boots (baked roughness 0.46-0.76) + brass buckle
    // packed into ORM blue channel (B=0.85 on buckle, 0.0 on leather; enabled whenever ORM
    // occlusionTexture is present so pre-ORM assets stay safely dielectric).
    material.metallic = material.ambientTexture ? 1 : 0;
    material.useMetallnessFromMetallicTextureBlue = true;
    material.roughness = 1;
    material.metallicF0Factor = 0.85;
    material.specularIntensity = 0.78;
    material.environmentIntensity = 0.42;
    material.directIntensity = 1.0;
    material.ambientTextureImpactOnAnalyticalLights = 0.85;
    material.enableSpecularAntiAliasing = true;
    // Never coat creases & stitching in uniform plastic clearcoat: let baked roughness + subtle
    // oiled-leather grazing sheen deliver realistic crease vs grain specular contrast.
    material.clearCoat.isEnabled = false;
    material.sheen.isEnabled = true;
    material.sheen.intensity = 0.09;
    material.sheen.roughness = 0.56;
    material.sheen.linkSheenWithAlbedo = true;
    material.sheen.albedoScaling = true;
    if (material.bumpTexture) material.bumpTexture.level = 0.9;
    return true;
  }

  if (material.name === "M_taxi_driver_eye") {
    material.clearCoat.isEnabled = true;
    material.clearCoat.intensity = 1;
    material.clearCoat.roughness = 0.04;
    return true;
  }

  return false;
}

/**
 * Tileable 256x256 Babylon PBR detailMap (R=albedo, G=normalY, B=roughness, A=normalX)
 * adding crisp close-range laterite gravel grit, mud lumps, and longitudinal tire-tread striations.
 */
function makeRoadDetailTexture(scene: Scene): RawTexture {
  const size = 256;
  const height = new Float32Array(size * size);
  const grit = new Float32Array(size * size);
  const hash = (ix: number, iy: number, seed: number) => {
    const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      // Longitudinal tire tread & rain runoff rills + multi-octave gravel bumps
      const rills =
        Math.sin((u * 14 + Math.sin(v * Math.PI * 4) * 0.35) * Math.PI * 2) * 0.28 +
        Math.sin((u * 29 - Math.cos(v * Math.PI * 6) * 0.2) * Math.PI * 2) * 0.14;
      const pebble =
        (hash(x >> 2, y >> 2, 1) - 0.5) * 0.45 +
        (hash(x >> 1, y >> 1, 2) - 0.5) * 0.35 +
        (hash(x, y, 3) - 0.5) * 0.2;
      height[y * size + x] = rills * 0.45 + pebble * 0.85;
      grit[y * size + x] = pebble;
    }
  }
  const rgba = new Uint8Array(size * size * 4);
  const strength = 1.65;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      const nx = -(height[y * size + xp] - height[y * size + xm]) * strength;
      const ny = -(height[yp * size + x] - height[ym * size + x]) * strength;
      const len = Math.hypot(nx, ny, 1);
      const h = height[y * size + x];
      const g = grit[y * size + x];
      const i = (y * size + x) * 4;
      // R: subtle stone/grit albedo variation around neutral 128
      rgba[i] = Math.max(48, Math.min(208, Math.round(128 + g * 58)));
      // G: normal Y (Babylon detailColor.y)
      rgba[i + 1] = Math.max(0, Math.min(255, Math.round(127.5 + (ny / len) * 127.5)));
      // B: micro-roughness (darker/smoother in wet rills, higher on grit peaks) around neutral 128
      rgba[i + 2] = Math.max(40, Math.min(220, Math.round(128 - h * 42 + g * 34)));
      // A: normal X (Babylon detailColor.w)
      rgba[i + 3] = Math.max(0, Math.min(255, Math.round(127.5 + (nx / len) * 127.5)));
    }
  }
  const tex = RawTexture.CreateRGBATexture(rgba, size, size, scene, true, false);
  tex.name = "taxi_road_detail_micro";
  tex.uScale = tex.vScale = 22;
  return tex;
}

/**
 * A position the cabin GLB marks with an empty (build-taxi.py `anchor`): lamps, glass,
 * wipers, mirror, dials and Sora's eyes, measured from the Rosalie itself.
 */
function anchorAt(scene: Scene, name: string, fallback: Vector3): Vector3 {
  const node = scene.getTransformNodeByName(`taxi_anchor_${name}`);
  if (!node) return fallback;
  node.computeWorldMatrix(true);
  return node.getAbsolutePosition().clone();
}

/** The five period instruments across the Rosalie's cluster: centre, as a fraction of its width. */
const DIALS = [0.115, 0.3, 0.5, 0.7, 0.885] as const;

/** The fog behind the car as the rear-view mirror shows it (linear). */
const MIRROR_FOG = [0.042, 0.062, 0.088] as const;

/** Authored cabin, Act I foliage/materials, physical headlights and the same storm grade. */
const DRIVER_FACE_KEYS: readonly (keyof DriverFace)[] = [
  "talk",
  "look_road",
  "look_sora",
  "nod",
  "grip",
];
const DRIVER_BODY_KEYS: readonly (keyof DriverBodyPose)[] = [
  "steer_left",
  "steer_right",
  "grip_tense",
  "breathe",
  "lean_peer",
];
const SORA_BODY_KEYS: readonly (keyof SoraBodyPose)[] = ["breathe", "tense_grip", "fidget"];

export class TaxiVisuals {
  readonly route: TransformNode;
  private readonly routeChunks: {
    mesh: AbstractMesh;
    minZ: number;
    maxZ: number;
    active: boolean;
    /** How far ahead it stays on: across the open paddies, all the way to the haze. */
    ahead: number;
  }[] = [];
  private readonly budget: TaxiPerfBudget;
  /** Hanging warm practical bulbs under roadside shops + moonlit clearing fills over the stupa field (pooled — zero shader hitches!). */
  private readonly roadsideLampSpecs: {
    pos: Vector3;
    diffuse: Color3;
    specular: Color3;
    range: number;
    base: number;
    z: number;
    phase: number;
    isShop: boolean;
    side: number;
    noCabinSweep?: boolean;
    steady?: boolean;
    maxDist?: number;
  }[] = [];
  private readonly shopLightPool: PointLight[] = [];
  private readonly pickedIdx: number[] = [];
  private readonly pickedDist: number[] = [];
  /** The left lamp's shadows, and the roadside that may cast into them. */
  private headlampShadow: ShadowGenerator | null = null;
  private shadowCasters = new Set<AbstractMesh>();
  private shadowStretch = Number.NaN;
  private readonly tallGrass: TaxiTallGrass;
  private readonly mist: TaxiMist;
  private readonly khmerProps: TaxiKhmerPropsResult;
  private readonly headlamps: { light: SpotLight; power: number }[] = [];
  private readonly dash: PointLight;
  private readonly domeLight: PointLight;
  private readonly mirrorCabinFill: PointLight;
  private mirrorFillTarget = 0;
  private readonly soraFill: PointLight;
  private readonly footwellLight: PointLight | null;
  private readonly roadBounce: PointLight;
  private readonly cabinShopSweep: PointLight;
  private readonly radioDialMat: PBRMaterial | null = null;
  private readonly domeGlassMat: PBRMaterial | null = null;
  private readonly footwellBulbMat: PBRMaterial | null = null;
  private readonly dials: StandardMaterial;
  /** The sculpted steering wheel pivot and its neutral quaternion, spun live with road turns & swerves. */
  private readonly wheel: TransformNode | null = null;
  private readonly wheelBase: Quaternion | null = null;
  private readonly wheelQuatScratch = new Quaternion();
  private readonly turnScratch = new Vector3();
  private wheelAngle = 0;
  /** The white-dress woman of the studio on the road (white_ghost.glb), on motion capture. */
  private readonly spirit: MocapFigure;
  private readonly spiritTracked: {
    readonly material: PBRMaterial;
    readonly isHair: boolean;
    readonly baseAlbedo: Color3;
    readonly baseClearCoat: number;
  }[] = [];
  private readonly spiritMistMat: PBRMaterial;
  private readonly spiritMistPlanes: Mesh[] = [];
  private spiritBodyExcluded = false;
  private spiritHairExcluded = false;
  private spiritWarmFrame = 0;
  /** Frames left to draw it out of sight below the road, so it compiles before it is needed. */
  private spiritWarm = 4;
  /**
   * Lightning through the windscreen and Sora's glass, falling on its face when it is at
   * the car: the storm's own light comes from above and behind it and leaves only a hole.
   */
  private readonly spiritFill: PointLight;
  private warming = false;
  private readonly wipers: TransformNode[] = [];
  private readonly sky: StormSky;
  private readonly horizon: TaxiHorizon;
  private readonly scarecrows: TaxiScarecrows;
  private readonly flash: DirectionalLight;
  private readonly rain: TaxiWeather;
  private readonly glass: TaxiRain;
  private readonly dialTexture: DynamicTexture;
  private readonly dialCtx: CanvasRenderingContext2D;
  private readonly dialBackdrop: HTMLCanvasElement;
  private readonly dialWidth: number;
  private readonly dialHeight: number;
  private lastPaintedSpeed = Number.NaN;
  private dialIn = 0;
  private readonly mirror: RenderTargetTexture;
  private readonly roadReflection: MirrorTexture;
  private readonly paddyReflection: MirrorTexture;
  private paddyReflectionActive = true;
  private readonly waterRipples: Texture;
  private puddleRipples: Texture | null = null;
  private roadSheenRipples: Texture | null = null;
  private bonnetBeads: Texture | null = null;
  private readonly charm: TransformNode | null;
  private readonly charmSwing = { side: 0, sideRate: 0, pitch: 0, pitchRate: 0 };
  /** The driver's seated body on the sprung seat: roll out of the bends, pitch on the brake. */
  private readonly driverSway = { roll: 0, rollRate: 0, pitch: 0, pitchRate: 0 };
  private readonly driver: TransformNode | null = null;
  private lastYaw = 0;
  private lastSpeed = 6.8;
  private lastT = -1;
  private readonly blinkTargets: MorphTarget[] = [];
  /** The driver's head/face shapes by name, eased towards taxiDriverFace each frame. */
  private readonly faceTargets = new Map<keyof DriverFace, MorphTarget[]>();
  private readonly face: DriverFace = { talk: 0, look_road: 0, look_sora: 0, nod: 0, grip: 0 };
  /** The driver's live skeletal body & steering-wheel morphs (body + cuffs + cuff buttons). */
  private readonly driverBodyTargets = new Map<keyof DriverBodyPose, MorphTarget[]>();
  private readonly driverBody: DriverBodyPose = {
    steer_left: 0,
    steer_right: 0,
    grip_tense: 0,
    breathe: 0,
    lean_peer: 0,
  };
  /** Sora's live skeletal hand, cuff, nail & wristwatch morphs moving in exact lockstep. */
  private readonly soraTargets = new Map<keyof SoraBodyPose, MorphTarget[]>();
  private readonly soraBody: SoraBodyPose = { breathe: 0, tense_grip: 0, fidget: 0 };
  private baseFov = 0.8;
  private fovKick = 0;
  private readonly firedScares = new Set<number>();
  private blinkAt = -10;
  private nextBlink = 1.4;
  private disposed = false;
  private configured = false;
  /** Sora's eyes above the cabin floor. */
  private readonly eyeHeight: number;

  private constructor(
    private readonly game: Game,
    private readonly cabinMeshes: AbstractMesh[],
    route: TransformNode,
    landscape: Mesh[],
    spiritAsset: AssetContainer,
    grassClump: PlantPart | null,
    obstacles: readonly TaxiObstacle[],
    scarecrow: PlantTemplate | null,
  ) {
    const scene = game.scene;
    const budget = resolveTaxiPerfBudget(game.device, game.preset.name);
    this.budget = budget;
    this.route = route;
    // Old growth is not a row of trees: carry the forest on past the modelled ranks with far
    // tree cards, rendered from the same scans.
    const ground = scene.getMaterialByName("M_wet_forest_floor");
    const forest: AbstractMesh[] = [
      ...landscape,
      ...buildTaxiFarForest(scene, route, game.wind, ground),
      ...buildTaxiPaddies(
        scene,
        route,
        game.wind,
        [...obstacles, ...taxiScarecrowRoom()],
        budget.riceDensity,
      ),
    ];
    this.scarecrows = new TaxiScarecrows(scene, route, scarecrow, budget.maxLightsRoad);
    forest.push(...this.scarecrows.meshes);
    const horizonKeep =
      /(ground|track|laterite|wet_mud|puddle|ditch|paddy|rice|dike|forest_floor|far_forest|far_tree|stupa|palm|Wash_|Wahs_|sugar_palm|forest_leaf|wet_bark|sky)/i;
    for (const mesh of forest) {
      mesh.computeWorldMatrix(true);
      const box = mesh.getBoundingInfo().boundingBox;
      const radius = mesh.getBoundingInfo().boundingSphere.radiusWorld;
      const matName = mesh.material?.name ?? "";
      const label = `${mesh.name} ${matName}`;
      const baseAhead =
        box.minimumWorld.z < TAXI_PADDY_END + 10 ? budget.paddyCullAhead : budget.forestCullAhead;
      // Fog density 0.034 hides the shops' goods (pots, baskets, bottles, stools) and the
      // forest floor well before 45 m, while buildings, roofs, posters & horizon trees stay far.
      const reach = roadsideReach(mesh);
      const ahead = reach
        ? Math.min(baseAhead, REACH_AHEAD[reach])
        : horizonKeep.test(label)
          ? baseAhead
          : matName.startsWith("M_taxi_poster")
            ? Math.min(baseAhead, radius < 1.35 ? 48 : 102)
            : radius < 4.5
              ? Math.min(baseAhead, 62)
              : baseAhead;
      // Do not set doNotSyncBoundingInfo here: `this.route` translates every frame so
      // forest and stupa chunks must keep their world bounding boxes updated for frustum culling.
      this.routeChunks.push({
        mesh,
        minZ: box.minimumWorld.z,
        maxZ: box.maximumWorld.z,
        active: true,
        ahead,
      });
    }
    const materials = new Set(landscape.map((mesh) => mesh.material));
    // The roadside was painted before the old-growth palette: grade all of it.
    gradeJungle(
      [...materials].filter((m) => m !== null),
      false,
    );
    const pbrMaterials = [...materials].filter((m): m is PBRMaterial => m instanceof PBRMaterial);
    for (const plugin of applyFoliageWind(pbrMaterials, game.wind)) {
      const owner = pbrMaterials.find((m) => m.pluginManager?.getPlugin("FoliageWind") === plugin);
      if (owner?.name.startsWith("M_paddy_rice_")) plugin.ground = TAXI_PADDY_WATER - 0.08;
      else if (owner?.name.startsWith("M_flora_")) plugin.ground = -0.39;
    }
    // Under headlamps and lightning a few metres off, pale leaf tints burn to flat pastel
    // cards. Wet old-growth leaves stay a deep, glossy dark green.
    for (const material of materials) {
      if (!(material instanceof PBRMaterial)) continue;
      if (FOLIAGE_IN_THE_LAMPS.test(material.name)) {
        if (material.name.startsWith("M_flora_") || material.name.startsWith("M_ep1_flora_")) {
          // ep1-refine scanned forest_tree_gn, banana_clump, sugar_palm & grass_clump materials:
          // preserve deep wet tropical green and bark palette, never washing out in headlamps!
          const isGrass = /grass/i.test(material.name);
          const isLeaf = foliageKind(material.name) !== "bark";
          material.albedoColor.multiplyInPlace(
            isGrass
              ? new Color3(0.26, 0.34, 0.2)
              : isLeaf
                ? new Color3(0.58, 0.7, 0.5)
                : new Color3(0.54, 0.5, 0.46),
          );
          material.directIntensity = isGrass ? 0.3 : isLeaf ? 0.68 : 0.56;
          material.roughness = isGrass ? 0.78 : isLeaf ? 0.42 : 0.68;
          material.specularIntensity = isGrass ? 0.1 : isLeaf ? 0.28 : 0.16;
          if (material.transparencyMode === PBRMaterial.PBRMATERIAL_ALPHABLEND)
            material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        } else if (material.name.startsWith("M_paddy_rice_")) {
          // ep1-refine transplanted flooded rice hills (green & ripening golden-green):
          const isRipe = material.name.includes("ripe");
          material.albedoColor.multiplyInPlace(
            isRipe ? new Color3(0.95, 0.9, 0.65) : new Color3(0.8, 1.0, 0.68),
          );
          material.roughness = 0.56;
          material.specularIntensity = 0.24;
          material.directIntensity = 0.92;
          material.backFaceCulling = false;
          material.twoSidedLighting = false;
          if (material.transparencyMode === PBRMaterial.PBRMATERIAL_ALPHABLEND)
            material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        } else {
          material.albedoColor.multiplyInPlace(HEADLAMP_LEAF_TINT);
          if (/^(fern_02|shrub_02|M_forest_leaf)(\.\d+)?$/.test(material.name)) {
            material.directIntensity = 0.62;
            material.roughness = 0.44;
            material.specularIntensity = 0.25;
          }
        }
      }
      if (material.name === "M_forest_grass") {
        // Deep wet night-time grass blades so close twin headlamps never turn median tufts neon-green.
        material.albedoColor.set(0.008, 0.014, 0.007);
        material.directIntensity = 0.3;
        material.roughness = 0.92;
        material.specularIntensity = 0.02;
        material.clearCoat.isEnabled = false;
      }
    }
    // The village's hanging moss and liana strands are a flat pale grey; wet, at night,
    // they are near black, and must not hang in the lamps like white rods.
    const moss = scene.getMaterialByName("M_forest_moss");
    if (moss instanceof PBRMaterial) {
      moss.albedoColor.set(0.03, 0.036, 0.026);
      moss.roughness = 0.8;
    }
    // Young rice in flooded fields: rich wet Cambodian paddy green matching ep1-refine without specular sparks.
    const rice = scene.getMaterialByName("M_taxi_rice");
    if (rice instanceof PBRMaterial) {
      rice.albedoColor.multiplyInPlace(new Color3(0.54, 0.72, 0.42));
      rice.roughness = 0.68;
      rice.specularIntensity = 0.14;
      rice.directIntensity = 0.65;
    }
    // Deep moody monsoon storm night matching ep1-refine's VILLAGE_NIGHT cool blue-slate mist & canopy bounce:
    // silhouettes of sugar palms, banana groves, and old-growth crowns separate cleanly against the blue-grey mist!
    const hemi = new HemisphericLight("taxi_storm_bounce", new Vector3(0.2, 1, -0.3), scene);
    hemi.diffuse.set(0.38, 0.46, 0.62);
    hemi.groundColor.set(0.06, 0.08, 0.11);
    hemi.specular.set(0.02, 0.026, 0.038);
    hemi.intensity = NIGHT_LOOK.skyIntensity * 0.46;
    hemi.renderPriority = 4;
    const moon = new DirectionalLight("taxi_moonlight", new Vector3(-0.25, -0.45, -0.85), scene);
    moon.diffuse = Color3.FromHexString("#7A9AD4");
    moon.specular.set(0.06, 0.08, 0.12);
    moon.intensity = NIGHT_LOOK.moonIntensity * 0.28;
    this.flash = new DirectionalLight("taxi_storm_flash", new Vector3(0.4, -1, 0.5), scene);
    this.flash.diffuse.set(0.68, 0.78, 1);
    this.flash.intensity = 0;
    this.flash.renderPriority = 7;
    this.sky = new StormSky(scene);
    // The dome stands at 50 m and hides what is behind it: out here the fields run on past that.
    const skyRadius = budget.cameraMaxZ * 0.95;
    this.sky.dome.scaling.setAll(skyRadius / 50);
    this.horizon = new TaxiHorizon(scene, skyRadius);
    const roadReflection = new MirrorTexture(
      "taxi_standing_water_reflection",
      budget.roadReflectionSize,
      scene,
      false,
    );
    roadReflection.mirrorPlane = new Plane(0, 1, 0, 0.058 - TAXI_GROUND_DROP);
    roadReflection.refreshRate = budget.roadReflectionRate;
    // Stagger RTT refresh phases so mirror, reflections & shadow map never collide on the same frame.
    (roadReflection as unknown as { _currentRefreshId: number })._currentRefreshId = 1;
    roadReflection.level = 0.52;
    if (budget.roadReflectionBlur > 0) roadReflection.blurKernel = budget.roadReflectionBlur;
    roadReflection.noPrePassRenderer = true;
    roadReflection.renderParticles = false;
    // At night the ruts' water shows the storm sky and the dark line of the crowns
    // against it, not the trunks: the far cards stand in for the forest, at a fraction
    // of its cost (the full roadside here doubled the frame every third frame).
    roadReflection.renderList = [
      ...forest.filter(
        (m) => m.name.startsWith("taxi_far_forest") && !m.name.startsWith("taxi_far_forest_floor"),
      ),
      this.sky.dome,
    ];
    this.roadReflection = roadReflection;
    // The flood over the paddies holds the storm sky, the distant palms and family stupas;
    // exclude tiny roadside shop props, posters, mud & puddles so draw calls stay low and FPS stays high!
    const paddyReflection = new MirrorTexture(
      "taxi_paddy_flood_reflection",
      budget.paddyReflectionSize,
      scene,
      false,
    );
    paddyReflection.mirrorPlane = new Plane(0, 1, 0, -TAXI_PADDY_WATER);
    paddyReflection.refreshRate = budget.paddyReflectionRate;
    (paddyReflection as unknown as { _currentRefreshId: number })._currentRefreshId = 3;
    paddyReflection.level = 2.2;
    if (budget.paddyReflectionBlur > 0) paddyReflection.blurKernel = budget.paddyReflectionBlur;
    paddyReflection.noPrePassRenderer = true;
    paddyReflection.renderParticles = false;
    paddyReflection.renderList = [
      ...forest.filter((m) => {
        const mn = m.material?.name ?? "";
        // Allowlist ONLY tall silhouettes that read in the blurry flooded-paddy reflections
        // (soaring palms, the stupas on their mounds, far treeline) -> cuts ~350 mirror draw calls!
        if (
          !/^(M_palm_trunk|M_palm_fan|Wash_|Wahs_|M_flora_sugar_palm_|M_taxi_palm_card|M_wet_bark|M_forest_leaf)/.test(
            mn,
          ) &&
          !/stupa|far_forest/.test(m.name)
        )
          return false;
        return m.getBoundingInfo().boundingBox.minimumWorld.z < TAXI_FOREST_START + 30;
      }),
      this.sky.dome,
      ...this.horizon.meshes,
    ];
    this.paddyReflection = paddyReflection;
    this.waterRipples = makeRainRippleNormals(scene);
    const roadDetail = makeRoadDetailTexture(scene);
    const roadSheenRipples = this.waterRipples.clone();
    roadSheenRipples.uScale = roadSheenRipples.vScale = 8.5;
    roadSheenRipples.level = 0.38;
    this.roadSheenRipples = roadSheenRipples;
    const puddleMask = makePuddleEdgeMask(scene);
    const puddleRipples = this.waterRipples.clone();
    puddleRipples.uScale = puddleRipples.vScale = 4.6;
    puddleRipples.level = 0.72;
    this.puddleRipples = puddleRipples;
    const dressedRoadMats = new Set<string>();
    for (const mesh of landscape) {
      if (!(mesh.material instanceof PBRMaterial)) continue;
      const mat = mesh.material;
      if (mat.name === "M_puddle") {
        // Deep dark rainwater reflecting storm sky & headlamp glints with soft feathered mud edges!
        // Disable radiance/specular-over-alpha & depth write so shorelines blend seamlessly into wet mud!
        mat.reflectionTexture = roadReflection;
        mat.bumpTexture = puddleRipples;
        mat.opacityTexture = puddleMask;
        mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
        mat.useRadianceOverAlpha = false;
        mat.useSpecularOverAlpha = false;
        mat.forceDepthWrite = false;
        mat.needDepthPrePass = false;
        mat.albedoColor.set(0.005, 0.007, 0.009);
        mat.roughness = 0.024;
        mat.specularIntensity = 1.0;
        mat.directIntensity = 0.85;
        mat.alpha = 0.94;
      } else if (mat.name === "M_taxi_laterite" || mat.name === "M_wet_mud") {
        if (!dressedRoadMats.has(mat.name)) {
          dressedRoadMats.add(mat.name);
          const isMud = mat.name === "M_wet_mud";
          mat.detailMap.isEnabled = true;
          mat.detailMap.texture = roadDetail;
          mat.detailMap.diffuseBlendLevel = 0.38;
          mat.detailMap.bumpLevel = 0.65;
          mat.detailMap.roughnessBlendLevel = 0.4;
          mat.clearCoat.isEnabled = true;
          mat.clearCoat.intensity = isMud ? 0.46 : 0.34;
          mat.clearCoat.roughness = isMud ? 0.22 : 0.26;
          mat.clearCoat.bumpTexture = roadSheenRipples;
          mat.roughness = isMud ? 0.44 : 0.52;
          mat.specularIntensity = isMud ? 0.48 : 0.4;
        }
      } else if (mat.name === "M_ditch_water") {
        mesh.material.reflectionTexture = roadReflection;
        mesh.material.bumpTexture = this.waterRipples;
        mesh.material.albedoColor.set(0.008, 0.01, 0.011);
        mesh.material.roughness = 0.05;
        mesh.material.specularIntensity = 0.72;
        mesh.material.directIntensity = 0.42;
      } else if (mesh.material.name === "M_taxi_paddy_water") {
        mesh.material.reflectionTexture = paddyReflection;
        mesh.material.bumpTexture = this.waterRipples;
        mesh.material.albedoColor.set(0.012, 0.016, 0.02);
        mesh.material.roughness = 0.08;
        mesh.material.directIntensity = 0.55;
      }
    }
    // The sugar palms' scanned trunks are grey-black, not the Mexican palm's silver; their
    // leaves are cut out, never blended, so they sort against the rain.
    for (const material of materials)
      if (material instanceof PBRMaterial && /^Wash_|^Wahs_/.test(material.name)) {
        if (/trunk|fur|cut_stalk|crownshaft/.test(material.name))
          material.albedoColor.scaleInPlace(0.42);
        if (material.transparencyMode === PBRMaterial.PBRMATERIAL_ALPHABLEND)
          material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
      }
    // Warm flickering practical bulbs under roadside wooden shops and Khmer 90s poster boards:
    // keep all 24 specs as lightweight data and drive them with a small fixed pool of always-enabled
    // PointLights (2 on mobile/tablet, 3 on desktop) so ZERO lights toggle setEnabled() mid-drive!
    for (const node of scene.transformNodes) {
      const shopMatch = /^taxi_road_anchor_(shop|poster|shop_int)_lamp_(\d+)$/.exec(node.name);
      if (!shopMatch) continue;
      const kind = shopMatch[1];
      const isShop = kind === "shop" || kind === "shop_int";
      const idx = Number(shopMatch[2]);
      // On mobile/tablet, prioritise primary shop lanterns (skips secondary poster fill lights).
      if (budget.tier !== "desktop" && kind === "poster") continue;
      node.computeWorldMatrix(true);
      const pos = node.getAbsolutePosition().clone();
      let diffuse: Color3;
      let specular: Color3;
      let range: number;
      if (kind === "shop_int") {
        // Authentic 90s rural Cambodian contrast: cool-white 4ft fluorescent tube inside Barber/Dentist/Moto
        // shops (1, 2, 4) vs warm golden tungsten bulbs inside Noodle, TV, Grocery, Salon & Outpost shops!
        if (idx === 1 || idx === 2 || idx === 4) {
          diffuse = new Color3(0.82, 0.94, 1);
          specular = new Color3(0.24, 0.28, 0.32);
        } else {
          diffuse = new Color3(1, 0.72, 0.34);
          specular = new Color3(0.3, 0.22, 0.1);
        }
        range = 8.8;
      } else if (kind === "shop") {
        diffuse = new Color3(1, 0.66, 0.28);
        specular = new Color3(0.28, 0.18, 0.09);
        range = 11.8;
      } else {
        diffuse = new Color3(1, 0.74, 0.38);
        specular = new Color3(0.18, 0.14, 0.08);
        range = 6.5;
      }
      const base = kind === "shop" ? 10.6 : kind === "shop_int" ? 10.2 : 2.8;
      this.roadsideLampSpecs.push({
        pos,
        diffuse,
        specular,
        range,
        base,
        z: pos.z,
        phase: idx * 2.17 + (kind === "shop" ? 0.5 : kind === "shop_int" ? 1.8 : 3.9),
        isShop,
        side: pos.x < taxiRoadX(pos.z) ? -1 : 1,
      });
    }
    // Open-sky silver-blue moonlit clearing fills over the long ancient stupa field (z = 258..362 m):
    // reuses the existing idle shopLightPool (zero extra lights!) so the pale weathered chedei spires
    // gleam unmistakably through the rain mist on both sides of the road without washing out the cabin!
    for (const [z, lateral, base, range] of [
      [268, 12.2, 22.0, 36],
      [284, -11.5, 18.0, 32],
      [294, 12.8, 24.0, 38],
      [314, -11.5, 19.0, 32],
      [322, 12.8, 24.0, 38],
      [344, -11.2, 18.0, 32],
      [350, 12.2, 22.0, 36],
    ] as const) {
      const pt = taxiRoadPoint(lateral, z);
      this.roadsideLampSpecs.push({
        pos: new Vector3(pt.x, 6.4, pt.z),
        diffuse: new Color3(0.64, 0.78, 1.0),
        specular: new Color3(0.14, 0.18, 0.24),
        range,
        base,
        z: pt.z,
        phase: 0,
        isShop: false,
        side: Math.sign(lateral),
        noCabinSweep: true,
        steady: true,
        maxDist: 56,
      });
    }
    for (let i = 0; i < budget.shopPoolSize; i++) {
      const light = new PointLight(`taxi_shop_pool_${i}`, Vector3.Zero(), scene);
      light.parent = route;
      light.diffuse.set(1, 0.68, 0.3);
      light.specular.set(0.24, 0.18, 0.09);
      light.intensity = 0;
      light.range = 11.8;
      light.excludedMeshes = [...cabinMeshes];
      this.shopLightPool.push(light);
    }
    // The bonnet's old lacquer under running rain: a hard wet clear coat, beaded and moving.
    // Clone one shared normal texture so multiple lacquer materials never leak orphaned clones.
    const lacquerMats = scene.materials.filter(
      (m): m is PBRMaterial => m instanceof PBRMaterial && m.name.startsWith("M_taxi_body_lacquer"),
    );
    if (lacquerMats.length) {
      const beads = this.waterRipples.clone();
      beads.uScale = beads.vScale = 7;
      beads.level = 0.5;
      this.bonnetBeads = beads;
      for (const lacquer of lacquerMats) {
        lacquer.clearCoat.isEnabled = true;
        lacquer.clearCoat.intensity = 1;
        lacquer.clearCoat.roughness = 0.06;
        lacquer.clearCoat.bumpTexture = beads;
      }
    }
    this.eyeHeight = anchorAt(scene, "sora_eye", new Vector3(0.27, 1.065, -0.06)).y;
    const winMin = anchorAt(scene, "windscreen_min", new Vector3(-0.485, 0.875, 0.49));
    const winMax = anchorAt(scene, "windscreen_max", new Vector3(0.485, 1.115, 0.45));
    // Mount top-hung wiper pivots squarely on the header chrome shafts just above the upper glass rim
    const glassSlopeZ = (winMin.z - winMax.z) / Math.max(1e-4, winMax.y - winMin.y);
    const pivotY = winMax.y + 0.009; // 1.124 m, visibly below interior header rail & flush on shaft
    const wiperPivots = ["l", "r"].map((side) => {
      const a = anchorAt(
        scene,
        `wiper_${side}`,
        new Vector3(side === "l" ? -0.23 : 0.23, 1.112, 0.455),
      );
      const glassZ = winMax.z - (pivotY - winMax.y) * glassSlopeZ;
      return new Vector3(a.x, pivotY, glassZ + 0.0014);
    });
    this.glass = new TaxiRain(
      scene,
      {
        min: winMin,
        max: winMax,
        wipers: wiperPivots,
        blade: 0.23,
      },
      budget,
    );
    for (const light of this.shopLightPool) light.excludedMeshes.push(this.glass.glass);
    const sideGlass = scene.materials.find((m) => m.name === "M_taxi_window_glass");
    if (sideGlass instanceof PBRMaterial) {
      sideGlass.albedoTexture = this.glass.sideTexture;
      sideGlass.emissiveTexture = this.glass.sideTexture;
      sideGlass.useAlphaFromAlbedoTexture = true;
      sideGlass.alpha = 0.65;
      sideGlass.emissiveColor.set(0.13, 0.17, 0.21);
    }

    // Warm practicals inside the dark cabin: cluster & valve radio glow, soft headlamp road bounce
    // across the wheel and driver, plus a warm amber sweep whenever the cab passes a roadside shop.
    // Exclude solid interior cabin surfaces from outdoor moonlight so it cannot pierce the steel
    // roof or consume a simultaneous-light slot, and set explicit renderPriority so the driver's
    // key lights (dash, roadBounce, domeLight, cabinShopSweep, flash) never get dropped by maxLightsCabin.
    const cabinSolid = cabinMeshes.filter((m) => m.material?.name !== "M_taxi_window_glass");
    const interiorCabinMeshes = cabinSolid.filter(
      (m) => !/M_taxi_body_lacquer|M_external|M_gardeboue/.test(m.material?.name ?? ""),
    );
    moon.excludedMeshes = interiorCabinMeshes;
    const cluster = anchorAt(scene, "dials", new Vector3(0, 0.72, 0.508));
    const dash = new PointLight(
      "taxi_dashboard_glow",
      cluster.add(new Vector3(0.06, -0.01, -0.13)),
      scene,
    );
    dash.diffuse.set(0.98, 0.74, 0.4);
    dash.specular.set(0.14, 0.1, 0.05);
    dash.intensity = budget.consolidateCabinFill ? 0.24 : 0.18;
    dash.range = budget.consolidateCabinFill ? 1.55 : 1.25;
    dash.renderPriority = 8;
    dash.includedOnlyMeshes = cabinSolid;
    this.dash = dash;

    // Warm 1933 Art Deco ceiling dome lamp illuminating the tufted rear cabin, luggage & driver rim
    // (sputters and dies together with the headlamps whenever a ghost closes in!).
    const domeLight = new PointLight("taxi_cabin_dome_light", new Vector3(0, 1.21, -0.54), scene);
    domeLight.diffuse.set(1, 0.78, 0.46);
    domeLight.specular.set(0.055, 0.042, 0.022);
    domeLight.intensity = 0.36;
    domeLight.range = 2.75;
    domeLight.renderPriority = 7;
    domeLight.includedOnlyMeshes = cabinSolid;
    this.domeLight = domeLight;

    // Soft natural interior bounce over Sora's cream blouse, hands on her thighs, satchel & shoes.
    const soraFill = new PointLight("taxi_sora_lap_fill", new Vector3(0.24, 0.94, 0.24), scene);
    soraFill.diffuse.set(0.9, 0.8, 0.64);
    soraFill.specular.set(0.025, 0.02, 0.015);
    soraFill.intensity = 0.11;
    soraFill.range = 1.4;
    soraFill.renderPriority = 4;
    soraFill.includedOnlyMeshes = cabinSolid;
    this.soraFill = soraFill;

    // Subtle shielded warm tungsten under-dash courtesy lamp (folded into dash glow on phones/low-tier tablets).
    // Excludes the seated driver upper mesh so all 8 primary cabin/ambient lights fit cleanly on the driver.
    const footwellMeshes = cabinSolid.filter((m) => !/taxi_driver_body_scan/.test(m.name));
    if (!budget.consolidateCabinFill) {
      const footwellLight = new PointLight(
        "taxi_underdash_footwell_glow",
        new Vector3(0.01, 0.51, 0.48),
        scene,
      );
      footwellLight.diffuse.set(1, 0.72, 0.38);
      footwellLight.specular.set(0.14, 0.1, 0.05);
      footwellLight.intensity = 0.24;
      footwellLight.range = 1.45;
      footwellLight.renderPriority = 5;
      footwellLight.includedOnlyMeshes = footwellMeshes;
      this.footwellLight = footwellLight;
    } else {
      this.footwellLight = null;
    }

    const domeMat = scene.getMaterialByName("M_cab_dome_glass");
    if (domeMat instanceof PBRMaterial) this.domeGlassMat = domeMat;
    const footBulbMat = scene.getMaterialByName("M_cab_footwell_bulb");
    if (footBulbMat instanceof PBRMaterial) this.footwellBulbMat = footBulbMat;

    const roadBounce = new PointLight(
      "taxi_headlamp_cabin_bounce",
      new Vector3(-0.14, 1.04, 0.72),
      scene,
    );
    roadBounce.diffuse.set(0.9, 0.76, 0.54);
    roadBounce.specular.set(0.22, 0.18, 0.12);
    roadBounce.intensity = 0.16;
    roadBounce.range = 2.4;
    roadBounce.renderPriority = 8;
    roadBounce.includedOnlyMeshes = cabinSolid;
    this.roadBounce = roadBounce;

    const cabinShopSweep = new PointLight(
      "taxi_cabin_shop_sweep",
      new Vector3(-0.9, 1.05, 0.4),
      scene,
    );
    cabinShopSweep.diffuse.set(1, 0.68, 0.28);
    cabinShopSweep.specular.set(0.16, 0.11, 0.055);
    cabinShopSweep.intensity = 0;
    cabinShopSweep.range = 2.6;
    cabinShopSweep.renderPriority = 7;
    cabinShopSweep.includedOnlyMeshes = cabinSolid;
    this.cabinShopSweep = cabinShopSweep;

    const radioMat = scene.getMaterialByName("M_cab_radio_dial");
    if (radioMat instanceof PBRMaterial) this.radioDialMat = radioMat;

    for (const side of ["l", "r"]) {
      const x = side === "l" ? -0.6 : 0.6;
      const headlamp = new SpotLight(
        `taxi_headlight_${side}`,
        // In the Rosalie's own lamp bowls, either side of the radiator shell.
        anchorAt(scene, `headlamp_${side}`, new Vector3(x * 0.72, 0.485, 1.74)),
        new Vector3(x < 0 ? -0.075 : 0.075, -0.085, 1).normalize(),
        1.06,
        1.85,
        scene,
      );
      headlamp.diffuse.set(1, 0.82, 0.5);
      headlamp.specular.set(0.55, 0.45, 0.28);
      headlamp.intensity = x < 0 ? 1750 : 2400;
      headlamp.range = 48;
      headlamp.renderPriority = 8;
      headlamp.excludedMeshes = [...cabinMeshes, this.glass.glass];
      this.headlamps.push({ light: headlamp, power: headlamp.intensity });
      if (x < 0) {
        const shadow = new ShadowGenerator(budget.shadowSize, headlamp);
        shadow.usePercentageCloserFiltering = true;
        shadow.filteringQuality = budget.shadowLowQuality
          ? ShadowGenerator.QUALITY_LOW
          : ShadowGenerator.QUALITY_MEDIUM;
        shadow.bias = 0.001;
        shadow.normalBias = 0.025;
        // Cache caster shader-define readiness once per second (same fix as Studio renderSetup.ts!).
        cacheShadowReadiness(shadow, scene);
        // Only vertical roadside structures/trees in the beam cast shadows (skip flat ground, mud,
        // puddles, grass and pebbles to cut shadow-map triangle cost by >60%!).
        this.shadowCasters = new Set(
          landscape.filter((mesh) => {
            const reach = roadsideReach(mesh);
            if (reach === "goods" || reach === "undergrowth") return false;
            const matName = mesh.material?.name ?? "";
            if (
              /^(M_wet_forest_floor|M_wet_mud|M_taxi_laterite|M_puddle|M_ditch_water|M_taxi_paddy_water|M_taxi_dike_earth|M_forest_grass|M_taxi_rice)$/.test(
                matName,
              )
            )
              return false;
            return !/pebble|median_grass|rut_water|ditch_water|muddy_track|laterite_track|road_ground/.test(
              mesh.name,
            );
          }),
        );
        this.headlampShadow = shadow;
      }
    }
    const metal =
      scene.materials.find((m) => m.name === "M_cab_aged_chrome") ??
      scene.materials.find((m) => m.name === "M_taxi_aged_nickel") ??
      new PBRMaterial("taxi_wiper_nickel", scene);
    const rubber = scene.materials.find((m) => m.name === "M_taxi_rubber") ?? metal;
    // Authentic 1933 Citroën Rosalie header-mounted vacuum wipers: build metal parts in pivot-local
    // space with NO parent before MergeMeshes (prevents double-applying the pivot transform), then
    // attach the merged nickel arm + squeegee blade to the pivot flush on the windscreen plane.
    const glassSlopeAngle = -Math.atan2(winMin.z - winMax.z, winMax.y - winMin.y);
    for (const [i, at] of wiperPivots.entries()) {
      const pivot = new TransformNode(`taxi_wiper_pivot_${i}`, scene);
      pivot.position.set(at.x, at.y, at.z);
      pivot.rotation.x = glassSlopeAngle;

      // Chrome acorn nut & pivot socket gripping the exterior header shaft (at local origin y=0, z=0)
      const cap = CreateCylinder(
        `taxi_wiper_pivot_cap_${i}`,
        { diameter: 0.014, height: 0.011, tessellation: 14 },
        scene,
      );
      cap.rotation.x = Math.PI / 2;
      cap.position.set(0, 0, 0.0028);

      const collar = CreateBox(
        `taxi_wiper_collar_${i}`,
        { width: 0.0072, height: 0.022, depth: 0.0052 },
        scene,
      );
      collar.position.set(0, -0.01, 0.0058);

      // Slender flat stamped-nickel spring arm sloping gently inward toward the blade saddle
      const arm = CreateBox(
        `taxi_wiper_sprung_arm_${i}`,
        { width: 0.0038, height: 0.138, depth: 0.0024 },
        scene,
      );
      arm.rotation.x = 0.018;
      arm.position.set(0, -0.076, 0.0052);

      // Centre hinged saddle clip connecting arm to wiper blade spine
      const saddle = CreateBox(
        `taxi_wiper_saddle_${i}`,
        { width: 0.0064, height: 0.016, depth: 0.0046 },
        scene,
      );
      saddle.position.set(0, -0.142, 0.004);

      // Sleek tapered nickel spine + upper/lower claw clips gripping the rubber blade
      const spine = CreateBox(
        `taxi_wiper_spine_${i}`,
        { width: 0.0032, height: 0.168, depth: 0.0034 },
        scene,
      );
      spine.position.set(0, -0.142, 0.003);

      const metalParts: Mesh[] = [cap, collar, arm, saddle, spine];
      for (const cy of [-0.078, -0.206]) {
        const claw = CreateBox(
          `taxi_wiper_claw_${i}_${cy}`,
          { width: 0.0048, height: 0.007, depth: 0.0042 },
          scene,
        );
        claw.position.set(0, cy, 0.0026);
        metalParts.push(claw);
      }
      const mergedMetal = Mesh.MergeMeshes(metalParts, true, true);
      if (mergedMetal) {
        mergedMetal.name = `taxi_wiper_frame_${i}`;
        mergedMetal.parent = pivot;
        mergedMetal.material = metal;
        mergedMetal.isPickable = false;
      }

      // Razor-thin black rubber squeegee blade pressed cleanly against the wet exterior glass
      const blade = CreateBox(
        `taxi_wiper_rubber_blade_${i}`,
        { width: 0.002, height: 0.174, depth: 0.0038 },
        scene,
      );
      blade.parent = pivot;
      blade.material = rubber;
      blade.isPickable = false;
      blade.position.set(0, -0.142, 0.0012);
      this.wipers.push(pivot);
    }
    this.dialWidth = budget.dialWidth;
    this.dialHeight = budget.dialHeight;
    this.dialTexture = new DynamicTexture(
      "taxi_analogue_gauges",
      { width: this.dialWidth, height: this.dialHeight },
      scene,
      false,
    );
    this.dialTexture.hasAlpha = true;
    this.dialCtx = this.dialTexture.getContext() as CanvasRenderingContext2D;
    this.dialBackdrop = this.buildDialBackdrop();
    const dials = new StandardMaterial("taxi_instrument_glass_and_print", scene);
    dials.diffuseTexture = this.dialTexture;
    dials.emissiveTexture = this.dialTexture;
    dials.useAlphaFromDiffuseTexture = true;
    dials.emissiveColor.set(0.32, 0.25, 0.14);
    dials.disableLighting = true;
    dials.specularColor = Color3.Black();
    this.dials = dials;
    // Recessed cleanly inside the 5 3D chrome gauge bezels in front of taxi_dash_cluster_plate.
    const instruments = CreatePlane("taxi_instrument_face", { width: 0.33, height: 0.082 }, scene);
    instruments.position.set(cluster.x, cluster.y, cluster.z - 0.0135);
    instruments.material = dials;
    instruments.isPickable = false;
    this.paintDials(6.8);
    // The rear-view mirror, as the driver set it: angled cleanly across the tufted rear bench
    // and storm-lit rear window.
    const glassAt = anchorAt(scene, "mirror", new Vector3(0, 1.102, 0.398));
    const mirrorEye = new FreeCamera(
      "taxi_rear_view_eye",
      glassAt.add(new Vector3(0, 0, -0.02)),
      scene,
    );
    mirrorEye.setTarget(new Vector3(0.05, 0.89, -1.15));
    // Vertical field: frames both the tufted rear seatback and the rear window clouds.
    mirrorEye.fov = 0.42;
    mirrorEye.minZ = 0.05;
    mirrorEye.maxZ = 120;
    // Only the RTT renders through it; it must not take part in input or the main view.
    mirrorEye.inputs.clear();
    mirrorEye.layerMask = 0x0fffffff;
    this.mirror = new RenderTargetTexture(
      "taxi_rear_view",
      { width: budget.mirrorWidth, height: budget.mirrorHeight },
      scene,
    );
    this.mirror.activeCamera = mirrorEye;
    // Through the rear and side glass: dark storm night (sky dome supplies the real clouds & flashes).
    this.mirror.clearColor = new Color4(...MIRROR_FOG, 1);
    // A plain colour pass: the SSAO pre-pass belongs to the player's camera only.
    this.mirror.noPrePassRenderer = true;
    scene.customRenderTargets.push(this.mirror);
    this.mirror.level = 2.85;
    this.mirror.refreshRate = budget.mirrorRateIdle;
    this.mirror.renderParticles = false;
    // Render ONLY rear-visible cabin interior meshes + storm sky dome (~85% fewer mirror tris!).
    const rearCabinMeshes = cabinMeshes.filter((m) => {
      const g = (m.metadata as { batchGroup?: string } | null)?.batchGroup;
      if (g) return g.startsWith("rear|");
      return isMirrorCabinMesh(m);
    });
    this.mirror.renderList = [...rearCabinMeshes, this.sky.dome];
    // Mirror-only rear-cabin fill light: turned ON exclusively during the rear-view mirror RTT pass
    // (and turned off right after) so forward headlamp auto-exposure never crushes the mirror glass
    // to black while keeping Sora's direct look-back rear cabin view 100% moody and natural!
    const mirrorCabinFill = new PointLight(
      "taxi_mirror_rear_bench_fill",
      new Vector3(0.05, 1.06, -0.78),
      scene,
    );
    mirrorCabinFill.diffuse.set(0.95, 0.84, 0.68);
    mirrorCabinFill.specular.set(0.08, 0.07, 0.05);
    mirrorCabinFill.intensity = 0;
    mirrorCabinFill.range = 2.8;
    mirrorCabinFill.renderPriority = 10;
    mirrorCabinFill.includedOnlyMeshes = rearCabinMeshes.filter(
      (m) => m.material?.name !== "M_taxi_window_glass",
    );
    this.mirrorCabinFill = mirrorCabinFill;
    this.mirror.onBeforeRenderObservable.add(() => {
      this.mirrorCabinFill.intensity = this.mirrorFillTarget;
    });
    this.mirror.onAfterRenderObservable.add(() => {
      this.mirrorCabinFill.intensity = 0;
    });
    // The same shape as the glass (its projection follows the target's size), mirrored left to right.
    this.mirror.uScale = -1;
    this.mirror.uOffset = 1;
    this.mirror.vScale = 1;
    this.mirror.vOffset = 0;
    // Unlit: the glass shows the back seat as the camera there sees it, and the
    // player's camera grades it with the rest of the night.
    const mirrorMaterial = new StandardMaterial("taxi_mirror_silver", scene);
    // (Unlit, a standard material shows emissive × its diffuse texture.)
    mirrorMaterial.diffuseTexture = this.mirror;
    mirrorMaterial.emissiveColor.set(0.96, 0.98, 0.97);
    mirrorMaterial.specularColor = Color3.Black();
    mirrorMaterial.disableLighting = true;
    // The authored glass is wound away from the cabin; show it from Sora's side.
    mirrorMaterial.backFaceCulling = false;
    const face = cabinMeshes.find((m) => m.name.includes("taxi_mirror_surface"));
    if (face) {
      // gltfpack strips TEXCOORD_0 from taxi_mirror_surface because its source material is untextured
      // nickel; rebuild exact world-aligned [0..1] planar UVs so the live rear-view RTT maps cleanly!
      const positions = face.getVerticesData(VertexBuffer.PositionKind);
      if (positions && positions.length >= 9) {
        face.computeWorldMatrix(true);
        const world = face.getWorldMatrix();
        const count = positions.length / 3;
        const wx = new Float32Array(count);
        const wy = new Float32Array(count);
        let minX = Infinity,
          maxX = -Infinity,
          minY = Infinity,
          maxY = -Infinity;
        const tmp = new Vector3();
        for (let i = 0; i < count; i++) {
          Vector3.TransformCoordinatesFromFloatsToRef(
            positions[i * 3],
            positions[i * 3 + 1],
            positions[i * 3 + 2],
            world,
            tmp,
          );
          wx[i] = tmp.x;
          wy[i] = tmp.y;
          if (tmp.x < minX) minX = tmp.x;
          if (tmp.x > maxX) maxX = tmp.x;
          if (tmp.y < minY) minY = tmp.y;
          if (tmp.y > maxY) maxY = tmp.y;
        }
        const spanX = Math.max(1e-5, maxX - minX);
        const spanY = Math.max(1e-5, maxY - minY);
        const uvs = new Float32Array(count * 2);
        for (let i = 0; i < count; i++) {
          uvs[i * 2] = (wx[i] - minX) / spanX;
          uvs[i * 2 + 1] = (wy[i] - minY) / spanY;
        }
        face.setVerticesData(VertexBuffer.UVKind, uvs, false);
      }
      face.material = mirrorMaterial;
    }
    this.rain = new TaxiWeather(scene, budget);
    // The studio's white-dress woman (build-white-ghost.py): her white dress is what the lamps find.
    this.spirit = new MocapFigure(spiritAsset, "taxi_white_ghost");
    this.spirit.root.parent = route;
    this.spirit.root.scaling.setAll(TAXI_GHOST_SCALE);
    this.spiritFill = new PointLight("taxi_spirit_flash_fill", new Vector3(0.5, 1.05, 0.2), scene);
    this.spiritFill.diffuse.set(0.76, 0.82, 0.98);
    this.spiritFill.specular.set(0.02, 0.02, 0.03);
    this.spiritFill.range = 3.2;
    this.spiritFill.intensity = 0;
    this.spiritFill.includedOnlyMeshes = this.spirit.meshes.filter((m) => m.getTotalVertices() > 0);
    // Shown once, behind the black of the opening, so its shaders are compiled before it is needed.
    this.spirit.pose("stand", 0);
    this.spirit.root.position.set(0, -50, 0);

    const spiritMistTex = ghostShadowMistTexture(scene);
    this.spiritMistMat = new PBRMaterial("M_taxi_spirit_shadow_mist", scene);
    this.spiritMistMat.unlit = true;
    this.spiritMistMat.albedoColor = Color3.Black();
    this.spiritMistMat.emissiveTexture = spiritMistTex;
    this.spiritMistMat.opacityTexture = spiritMistTex;
    this.spiritMistMat.emissiveColor = new Color3(0.045, 0.055, 0.068);
    this.spiritMistMat.alpha = 0;
    this.spiritMistMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.spiritMistMat.alphaMode = Constants.ALPHA_COMBINE;
    this.spiritMistMat.disableDepthWrite = true;
    this.spiritMistMat.backFaceCulling = false;
    for (const [idx, s] of (
      [
        { y: 0.45, w: 1.35, h: 1.15, zOff: -0.05 },
        { y: 1.0, w: 1.18, h: 1.24, zOff: 0.05 },
      ] as const
    ).entries()) {
      const plane = CreatePlane(
        `taxi_spirit_shadow_mist_${idx}`,
        { width: s.w, height: s.h },
        scene,
      );
      plane.billboardMode = Mesh.BILLBOARDMODE_Y;
      plane.parent = this.spirit.root;
      plane.position.set(0, s.y, s.zOff);
      plane.material = this.spiritMistMat;
      plane.alphaIndex = 20;
      plane.isPickable = false;
      plane.receiveShadows = false;
      plane.setEnabled(false);
      this.spiritMistPlanes.push(plane);
    }

    this.tallGrass = new TaxiTallGrass(scene, route, game.wind, budget, grassClump);
    this.mist = new TaxiMist(
      game,
      route,
      this.headlamps.map((h) => h.light),
    );
    ageTaxiCabin(scene);
    this.khmerProps = buildTaxiKhmerProps(scene, budget.maxLightsCabin);
    installMonsoonNightEnvironment(scene, 0.5);
    enhanceTaxiMaterials(scene, budget.tier === "phone" ? 4 : 8);
    cabinMeshes.push(...this.khmerProps.allMeshes);
    cabinSolid.push(...this.khmerProps.allMeshes);
    interiorCabinMeshes.push(...this.khmerProps.allMeshes);
    footwellMeshes.push(...this.khmerProps.allMeshes);
    for (const lamp of this.headlamps) lamp.light.excludedMeshes.push(...this.khmerProps.allMeshes);
    for (const light of this.shopLightPool) light.excludedMeshes.push(...this.khmerProps.allMeshes);
    this.mirror.renderList.push(...this.khmerProps.rearMeshes);
    if (this.mirrorCabinFill.includedOnlyMeshes) {
      this.mirrorCabinFill.includedOnlyMeshes.push(...this.khmerProps.rearMeshes);
    }
    this.charm = scene.getTransformNodeByName("taxi_mirror_charm_pivot");
    if (this.charm) this.charm.rotationQuaternion ??= Quaternion.Identity();
    this.wheel = scene.getTransformNodeByName("taxi_steering_wheel_pivot");
    if (this.wheel) {
      this.wheel.rotationQuaternion ??= Quaternion.Identity();
      this.wheelBase = this.wheel.rotationQuaternion.clone();
    }
    // The driver's body as one piece, pivoting at his hips on the seat: the scanned body
    // gives the seat height (his own head is only head and neck).
    const anatomy =
      cabinMeshes.find((m) => m.name.includes("taxi_driver_body_scan")) ??
      cabinMeshes.find((m) => m.name.includes("taxi_driver_anatomy"));
    if (anatomy) {
      const box = anatomy.getBoundingInfo().boundingBox;
      const pivot = new TransformNode("taxi_driver_pivot", scene);
      pivot.position.set(box.centerWorld.x, box.minimumWorld.y + 0.42, box.centerWorld.z - 0.1);
      for (const mesh of cabinMeshes) if (/taxi_driver/.test(mesh.name)) mesh.setParent(pivot);
      this.driver = pivot;
      for (const mesh of cabinMeshes)
        if (/taxi_driver/.test(mesh.name) && mesh.morphTargetManager)
          for (let i = 0; i < mesh.morphTargetManager.numTargets; i++) {
            const target = mesh.morphTargetManager.getTarget(i);
            if (target.name === "blink") this.blinkTargets.push(target);
            else if (target.name in this.face) {
              const list = this.faceTargets.get(target.name as keyof DriverFace) ?? [];
              list.push(target);
              this.faceTargets.set(target.name as keyof DriverFace, list);
            } else if (target.name in this.driverBody) {
              const list = this.driverBodyTargets.get(target.name as keyof DriverBodyPose) ?? [];
              list.push(target);
              this.driverBodyTargets.set(target.name as keyof DriverBodyPose, list);
            }
          }
    }
    // Collect Sora's live passenger morphs (`breathe`, `tense_grip`, `fidget`) across her body,
    // cuffs, cuff buttons, fingernails, and all 6 Art Deco wristwatch meshes so they animate in lockstep!
    for (const mesh of cabinMeshes)
      if (/taxi_sora/.test(mesh.name) && mesh.morphTargetManager)
        for (let i = 0; i < mesh.morphTargetManager.numTargets; i++) {
          const target = mesh.morphTargetManager.getTarget(i);
          if (target.name in this.soraBody) {
            const list = this.soraTargets.get(target.name as keyof SoraBodyPose) ?? [];
            list.push(target);
            this.soraTargets.set(target.name as keyof SoraBodyPose, list);
          }
        }
    // Tight simultaneous-light caps per zone (cuts per-pixel fragment work dramatically on phones & tablets!).
    const cabinMats = new Set(cabinMeshes.map((m) => m.material));
    for (const material of scene.materials)
      if (material instanceof PBRMaterial) {
        material.maxSimultaneousLights = cabinMats.has(material)
          ? budget.maxLightsCabin
          : budget.maxLightsRoad;
      }
    // Keep clean simultaneous-light headroom and deeply matte hair/cloth shading on the ghost figure.
    const seenSpiritMat = new Set<PBRMaterial>();
    for (const mesh of this.spirit.meshes) {
      if (mesh.material instanceof PBRMaterial) {
        const mat = mesh.material;
        const isHair = mat.name.includes("hair");
        const isFace = mat.name.includes("face");
        mesh.alphaIndex = isHair ? 16 : isFace ? 12 : 10;
        mat.maxSimultaneousLights = 8;
        mat.roughness = 0.96;
        mat.specularIntensity = 0.02;
        mat.environmentIntensity = 0.16;
        // Prevents close 2400-intensity twin headlamps & lightning from turning her white dress into HDR bloom.
        mat.directIntensity = 0.28;
        if (!seenSpiritMat.has(mat)) {
          seenSpiritMat.add(mat);
          this.spiritTracked.push({
            material: mat,
            isHair,
            baseAlbedo: mat.albedoColor.clone(),
            baseClearCoat: mat.clearCoat.isEnabled ? mat.clearCoat.intensity : 0,
          });
        }
      }
    }
    // Freeze world matrices on static cabin & Khmer prop meshes (checking ancestors instead of
    // `!mesh.parent`, since glTF meshes sit under `__root__` and props under `taxi_khmer_props_root`).
    const dynamicCabin =
      /taxi_driver|taxi_sora|taxi_charm|taxi_steering_wheel|taxi_wiper|taxi_mirror_charm/;
    const isDynamicCabinMesh = (mesh: AbstractMesh): boolean => {
      if (mesh.morphTargetManager || dynamicCabin.test(mesh.name)) return true;
      let p = mesh.parent;
      while (p) {
        if (dynamicCabin.test(p.name)) return true;
        p = p.parent;
      }
      return false;
    };
    for (const mesh of cabinMeshes) {
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      if (!isDynamicCabinMesh(mesh)) {
        mesh.computeWorldMatrix(true);
        mesh.freezeWorldMatrix();
        mesh.doNotSyncBoundingInfo = true;
      }
    }
    scene.onDisposeObservable.addOnce(() => this.dispose());
  }
  static async load(game: Game): Promise<TaxiVisuals> {
    const scene = game.scene,
      base = `${import.meta.env.BASE_URL}assets/ep1/`;
    const [cabin, roadside, village, spiritAsset] = await Promise.all([
      loadCachedGlb(`${base}ep1_taxi_cabin.glb`, scene, "ep1_taxi_cabin"),
      loadCachedGlb(`${base}ep1_taxi_roadside.glb`, scene, "ep1_taxi_roadside"),
      // The village's own forest and shops, straight from the village's file.
      loadCachedGlb(
        `${base}ep1_area_village.glb`,
        scene,
        "ep1_taxi_village",
        (name) => isVillagePlantNode(name) || isVillageShopNode(name),
      ),
      loadCachedGlb(`${base}white_ghost.glb`, scene, "ep1_white_ghost"),
    ]);
    realiseInstances(spiritAsset);
    spiritAsset.removeAllFromScene();
    scene.onDisposeObservable.addOnce(() => spiritAsset.dispose());
    for (const material of spiritAsset.materials)
      if (material instanceof PBRMaterial) wearWhiteGhostLook(material);
    const clothWeaveCache = new Map<string, RawTexture>();
    const clothWeave = (repeat: number, plain = false): RawTexture => {
      const key = `${repeat}|${plain ? 1 : 0}`;
      let tex = clothWeaveCache.get(key);
      if (!tex) {
        tex = makeClothWeave(
          scene,
          `taxi_cloth_weave_${repeat}_${plain ? "p" : "t"}`,
          repeat,
          plain,
        );
        clothWeaveCache.set(key, tex);
      }
      return tex;
    };
    cabin.addAllToScene();
    applyTaxiCabinDetailPass(scene, cabin);
    for (const material of cabin.materials) {
      if (!(material instanceof PBRMaterial)) continue;
      if (material.name === "M_taxi_dashboard_walnut") {
        // Aged satin French-polish walnut: warm wood grain without blinding mirror glare in corners.
        material.albedoColor.scaleInPlace(1.45);
        material.clearCoat.isEnabled = true;
        material.clearCoat.intensity = 0.32;
        material.clearCoat.roughness = 0.34;
      }
      if (styleTaxiDriverMaterial(material, scene, clothWeave)) continue;
      if (
        /^M_taxi_(driver_hands_scan|sora_skin_scan|driver_head_scan|driver_neck_skin)$/.test(
          material.name,
        )
      ) {
        // Living human subsurface scattering & supple skin oil/specular matching face -> neck -> hands
        material.subSurface.isTranslucencyEnabled = true;
        material.subSurface.translucencyIntensity =
          material.name === "M_taxi_driver_head_scan" || material.name === "M_taxi_driver_neck_skin"
            ? 0.2
            : material.name === "M_taxi_sora_skin_scan"
              ? 0.24
              : 0.22;
        // Blood under brown skin, not the old orange glow.
        material.subSurface.tintColor =
          material.name === "M_taxi_sora_skin_scan"
            ? new Color3(0.86, 0.46, 0.34)
            : new Color3(0.78, 0.36, 0.28);
        if (material.name === "M_taxi_driver_head_scan") {
          material.specularIntensity = 0.26;
        } else if (material.name === "M_taxi_driver_neck_skin") {
          material.roughness = 0.52;
          material.specularIntensity = 0.26;
        } else if (material.name === "M_taxi_sora_skin_scan") {
          material.roughness = 0.48;
          material.specularIntensity = 0.28;
        } else if (material.name === "M_taxi_driver_hands_scan") {
          // Work-worn hands: drier than the face, so the cabin light never glints off them.
          material.roughness = 0.62;
          material.specularIntensity = 0.16;
        } else {
          material.roughness = 0.52;
          material.specularIntensity = 0.26;
        }
        material.metallic = 0;
      }
      if (
        /^M_taxi_(driver_clothes_scan|driver_shirt_scan|sora_trousers_scan|sora_blouse_scan)$/.test(
          material.name,
        ) ||
        /^M_cab_(driver_cap|driver_krama|driver_cuff_cotton|sora_cuff_linen)$/.test(material.name)
      ) {
        // Woven wool tweed, cotton & linen fabric: micro-sheen grazing highlights with soft matte weave body
        material.metallic = 0;
        material.roughness = material.name === "M_cab_driver_cap" ? 0.9 : 0.88;
        material.specularIntensity = 0.06;
        material.sheen.isEnabled = true;
        material.sheen.intensity = material.name === "M_cab_driver_cap" ? 0.28 : 0.24;
        material.sheen.roughness = 0.7;
        material.sheen.color.set(0.85, 0.82, 0.76);
        // Woven cotton drill up close (the shirt, waistcoat, collar and cuffs, not the felt cap).
        if (material.name !== "M_cab_driver_cap" && material.name !== "M_cab_driver_krama") {
          material.detailMap.isEnabled = true;
          material.detailMap.texture = clothWeave(
            // Whole-body scan atlases need a finer repeat than the cotton parts with their own UVs.
            /_scan$/.test(material.name) ? 52 : 11,
          );
          material.detailMap.diffuseBlendLevel = 0.22;
          material.detailMap.bumpLevel = 0.55;
          material.detailMap.roughnessBlendLevel = 0.25;
        }
      }
      if (material.name === "M_taxi_sora_nails") {
        material.metallic = 0;
        material.roughness = 0.26;
        material.clearCoat.isEnabled = true;
        material.clearCoat.intensity = 0.45;
        material.clearCoat.roughness = 0.18;
      }
      if (material.name === "M_taxi_sora_watch_gold") {
        material.metallic = 0.94;
        material.roughness = 0.24;
      }
      if (material.name === "M_taxi_sora_watch_strap") {
        material.metallic = 0;
        material.roughness = 0.48;
      }
      if (material.name === "M_taxi_sora_watch_crystal") {
        material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
        material.alpha = 0.08;
        material.metallic = 0;
        material.roughness = 0.04;
        material.specularIntensity = 0.55;
        material.clearCoat.isEnabled = true;
        material.clearCoat.intensity = 0.75;
        material.clearCoat.roughness = 0.04;
        material.forceDepthWrite = false;
      }
      if (material.name === "M_cab_gauge_crystal") {
        material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
        material.alpha = 0.12;
        material.metallic = 0;
        material.roughness = 0.04;
        material.specularIntensity = 0.9;
        material.forceDepthWrite = false;
      }
      if (material.name === "M_cab_walnut_polished") {
        material.clearCoat.isEnabled = true;
        material.clearCoat.intensity = 0.72;
        material.clearCoat.roughness = 0.14;
      }
      if (material.name === "M_cab_prayer_bead") {
        material.clearCoat.isEnabled = true;
        material.clearCoat.intensity = 0.65;
        material.clearCoat.roughness = 0.2;
      }
      if (material.name === "M_cab_takrut_bronze") {
        material.metallic = 0.88;
        material.roughness = 0.34;
      }
      if (material.name === "M_cab_leather_black" || material.name === "M_cab_leather_satchel") {
        material.metallic = 0;
        material.roughness = 0.56;
      }
      if (material.name === "M_cab_pillar_leatherette") {
        material.metallic = 0;
        material.roughness = 0.88;
        material.specularIntensity = 0.05;
      }
    }
    for (const material of cabin.materials)
      if (material instanceof PBRMaterial && material.name === "M_taxi_window_glass")
        material.specularIntensity = 0.03;
    realiseInstances(cabin);
    // Remove the entire rear offering tray assembly (tray, leaf, lotus, incense, thread skein)
    // BEFORE merging static trim so ZERO parts get baked into a merged batch!
    const removedRearOffering =
      /^taxi_rear_(offering_tray|banana_leaf|lotus_bud|lotus_calyx|lotus_stem|incense|blessing_skein)/;
    for (const m of cabin.meshes) {
      if (removedRearOffering.test(m.name)) {
        m.isVisible = false;
        m.isPickable = false;
        m.setEnabled(false);
      }
    }
    // Six hundred small authored parts would each be drawn twice (scene and mirror):
    // batch the static trim by material, keeping apart what moves or is re-textured.
    // Keep apart what moves, animates via morph targets (driver + Sora + watch), or is re-textured.
    const apart =
      /taxi_driver|taxi_sora|taxi_charm|taxi_mirror_surface|taxi_instrument_face|taxi_side_glass_sora|taxi_steering_wheel|taxi_dash_radio_dial|taxi_cabin_dome_glass/;
    const trim = cabin.meshes.filter(
      (m): m is Mesh =>
        m instanceof Mesh &&
        m.getTotalVertices() > 0 &&
        !apart.test(m.name) &&
        !removedRearOffering.test(m.name) &&
        !m.morphTargetManager,
    );
    const batched = mergeStaticMeshes(trim, {
      cellSize: 100,
      group: (mesh) =>
        `${isMirrorCabinMesh(mesh) ? "rear" : "front"}|${mesh.getVerticesDataKinds().sort().join(",")}`,
    });
    // Merge the swinging mirror charm's ~10 tiny beads/talisman parts by material under its pivot.
    const charmPivot = scene.getTransformNodeByName("taxi_mirror_charm_pivot");
    const charmBatches = charmPivot ? mergeRigidHierarchy(charmPivot) : [];
    const cabinMeshes = [
      ...batched,
      ...charmBatches,
      ...cabin.meshes.filter(
        (m) =>
          m.getTotalVertices() > 0 &&
          !m.isDisposed() &&
          !removedRearOffering.test(m.name) &&
          !trim.includes(m as Mesh),
      ),
    ];
    for (const material of roadside.materials)
      if (material instanceof PBRMaterial) {
        material.maxSimultaneousLights = 8;
        if (material.name === "M_taxi_khmer_posters") {
          // Real hand-painted Khmer 90s shop signs & posters: weathered rain-soaked patina with subtle damp sheen!
          material.albedoColor.set(0.58, 0.56, 0.52);
          material.metallic = 0;
          material.roughness = 0.6;
          material.clearCoat.isEnabled = true;
          material.clearCoat.intensity = 0.16;
          material.clearCoat.roughness = 0.3;
        } else if (/^stupa_.*_stone/.test(material.name)) {
          // Weathered pale Khmer lime-plaster stupas: preserve silhouette contrast under moonlight & lightning.
          material.albedoColor.set(1.18, 1.15, 1.08);
          material.roughness = 0.72;
          material.specularIntensity = 0.22;
          material.directIntensity = 1.35;
          material.environmentIntensity = 0.9;
        } else {
          applyRainWetness(material);
        }
      }
    const budget = resolveTaxiPerfBudget(game.device, game.preset.name);
    const { obstacles, decks } = surveyTaxiRoadside(roadside);
    realiseInstances(village);
    dropTransmission(scene, village);
    const forest = takeTaxiForest(village);
    village.addAllToScene();
    // The file's few stalks of rice and its dikes give way to the village's fields (taxiPaddies.ts).
    for (const mesh of roadside.meshes.filter(
      (m) => m.material?.name.startsWith("M_paddy_rice_") || m.name.startsWith("taxi_paddy_dike"),
    ))
      mesh.dispose(true, false);
    roadside.meshes = roadside.meshes.filter((m) => !m.isDisposed());
    const { root: route, landscape } = buildTaxiRoadside(roadside, scene);
    landscape.push(
      ...(await buildTaxiVillageShops(scene, village, decks, route, budget.maxLightsRoad)),
      ...buildTaxiForest(scene, forest, obstacles, route, budget.skipUnderstoreyClones ? 0.5 : 1),
    );
    const floor = CreateBox("taxi_seated_floor", { width: 1.7, height: 0.1, depth: 2.7 }, scene);
    floor.position.y = -0.05;
    floor.isVisible = false;
    floor.isPickable = false;
    addStaticBox(floor, "teak");
    const eye = anchorAt(scene, "sora_eye", new Vector3(0.27, 1.065, -0.06));
    game.spawnPlayer(new Vector3(eye.x, 0, eye.z));
    game.player.config.standEyeHeight = eye.y;
    game.player.config.crouchEyeHeight = eye.y;
    game.player.headBobEnabled = false;
    game.player.pitch = 0.025;
    game.player.yaw = -0.12;
    scene.clearColor = new Color4(0.007, 0.01, 0.014, 1);
    // Phones and low-end machines keep the drawn blades: the scan has five times the triangles.
    const grass =
      game.preset.name === "low" ? null : (forest.templates.get("grass")?.parts[0] ?? null);
    return new TaxiVisuals(
      game,
      cabinMeshes,
      route,
      landscape,
      spiritAsset,
      grass,
      obstacles,
      forest.scarecrow,
    );
  }
  configure(): void {
    if (this.configured) return;
    this.configured = true;
    const g = this.game;
    g.atmosphere.baseExposure = NIGHT_LOOK.baseExposure;
    g.atmosphere.maxExposure = NIGHT_LOOK.maxExposure;
    // Keep the cabin realistically dark and moody while giving dashboard gauges, walnut trim,
    // stitched leather, amulet charm, and small Khmer props Studio-grade close readability.
    g.atmosphere.nightSightIntensity = 0.15;
    g.atmosphere.nightSight.range = 3.1;
    // Under the cab's roof: the night sight stays at Sora's eyes, not up through the roof.
    g.atmosphere.nightSightLift = 0.12;
    g.atmosphere.nightSightBack = 0.05;
    g.atmosphere.nightSight.excludedMeshes.push(this.glass.glass);
    // Sora's eyes adjust to the cabin; outside is lit only by the lamps and the sky, so the
    // ferns at her window stay dark until the headlamps or the lightning find them.
    g.atmosphere.nightSight.includedOnlyMeshes = this.cabinMeshes.filter(
      (m) => m !== this.glass.glass && m.material?.name !== "M_taxi_window_glass",
    );
    // Far enough for the far tree cards on both sides; tightened on phones/tablets where fog hides distance.
    g.camera.maxZ = this.budget.cameraMaxZ;
    this.baseFov = g.camera.fov;
    if (g.pipeline.fog) {
      g.pipeline.fog.density = 0.034;
      g.pipeline.fog.heightFalloff = 0.22;
      // Cool blue-slate monsoon mist matching ep1-refine's VILLAGE_NIGHT farmstead renders!
      g.pipeline.fog.ambient.set(0.015, 0.02, 0.029);
    } else {
      g.scene.fogDensity = 0.034;
      g.scene.fogColor.set(0.015, 0.02, 0.029);
    }
    this.mist.configure();
  }
  update(dt: number, t: number, flash: number): void {
    const g = this.game,
      angle = taxiWiperAngle(t),
      distance = taxiDistance(t),
      speed = taxiSpeed(t),
      livePlay = dt > 0 && this.lastT >= 0 && t > this.lastT && t - this.lastT < 0.35;
    if (this.lastT >= 0 && t < this.lastT - 0.5) this.firedScares.clear();
    for (const chunk of this.routeChunks) {
      const active = taxiRouteChunkVisible(chunk.minZ, chunk.maxZ, distance, chunk.ahead);
      if (active !== chunk.active) {
        chunk.mesh.setEnabled(active);
        chunk.active = active;
      }
    }
    // The car's electrics fail when something is close: compute early so shadows, rain & lights all sync.
    const power = taxiElectrics(t);
    // Disable paddy water mirror reflection once deep inside the dark jungle (> 165 m).
    const needPaddyMirror = distance < TAXI_PADDY_END + 25;
    if (needPaddyMirror !== this.paddyReflectionActive) {
      this.paddyReflectionActive = needPaddyMirror;
      this.paddyReflection.refreshRate = needPaddyMirror
        ? this.budget.paddyReflectionRate
        : RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
    }
    // The lamps' shadows come from the 40 m of vertical roadside structures in front of the car.
    const stretch = Math.floor(distance / 6);
    if (this.headlampShadow) {
      const shadowMap = this.headlampShadow.getShadowMap();
      if (shadowMap) {
        // Babylon's refreshRate setter unconditionally resets the refresh counter, forcing a full
        // shadow render every frame if re-assigned blindly. Only write on state transitions.
        const wantShadowRate =
          power > 0.05 ? this.budget.shadowRate : RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
        if (shadowMap.refreshRate !== wantShadowRate) {
          shadowMap.refreshRate = wantShadowRate;
        }
        if (stretch !== this.shadowStretch) {
          this.shadowStretch = stretch;
          const list = shadowMap.renderList!;
          list.length = 0;
          for (const chunk of this.routeChunks)
            if (
              chunk.maxZ > distance - 2 &&
              chunk.minZ < distance + 28 &&
              this.shadowCasters.has(chunk.mesh)
            )
              list.push(chunk.mesh);
        }
      }
    }
    // A swerve turns the car, so the world turns about the passenger instead of the route origin.
    const pose = taxiRoadPose(distance),
      swerve = taxiSwerve(t),
      c = Math.cos(swerve),
      s = Math.sin(swerve);
    this.route.rotation.y = pose.yaw + swerve;
    this.route.position.set(pose.x * c + pose.z * s, 0, -pose.x * s + pose.z * c);
    // Storm lightning tuned for high-contrast moody silver-blue highlights (never washes foliage to flat pastel).
    this.flash.intensity = flash * 2.15;
    // Pooled roadside shop & poster practicals: reposition the 2-3 always-enabled pool lights onto the
    // nearest shops with smooth distance fade (ZERO setEnabled shader recompiles mid-drive!).
    let bestSweep = 0;
    let sweepZ = 0;
    let sweepSide = -1;
    const poolCount = this.shopLightPool.length;
    const pickedIdx = this.pickedIdx;
    const pickedDist = this.pickedDist;
    pickedIdx.length = 0;
    pickedDist.length = 0;
    for (let i = 0; i < this.roadsideLampSpecs.length; i++) {
      const spec = this.roadsideLampSpecs[i];
      const dz = spec.z - distance;
      const adz = Math.abs(dz);
      const maxDist = spec.maxDist ?? 40;
      if (adz >= maxDist) continue;
      if (!spec.noCabinSweep) {
        const closeness = Math.exp(-((dz / 6.5) ** 2)) * (spec.isShop ? 1 : 0.4);
        if (closeness > bestSweep) {
          bestSweep = closeness;
          sweepZ = dz * 0.14;
          sweepSide = spec.side;
        }
      }
      // Keep the `poolCount` nearest practicals (tiny insertion sort, N <= 3, zero allocations).
      let pos = pickedIdx.length;
      while (pos > 0 && adz < pickedDist[pos - 1]) pos--;
      if (pos < poolCount) {
        pickedIdx.splice(pos, 0, i);
        pickedDist.splice(pos, 0, adz);
        if (pickedIdx.length > poolCount) {
          pickedIdx.pop();
          pickedDist.pop();
        }
      }
    }
    for (let slot = 0; slot < poolCount; slot++) {
      const light = this.shopLightPool[slot];
      if (slot < pickedIdx.length) {
        const spec = this.roadsideLampSpecs[pickedIdx[slot]];
        const maxDist = spec.maxDist ?? 40;
        const fade = Math.max(0, Math.min(1, (maxDist - pickedDist[slot]) / 12));
        const flutter = spec.steady
          ? 1
          : 0.88 +
            0.07 * Math.sin(t * 11.3 + spec.phase) +
            0.05 * Math.sin(t * 27.1 + spec.phase * 1.7);
        light.position.copyFrom(spec.pos);
        light.diffuse.copyFrom(spec.diffuse);
        light.specular.copyFrom(spec.specular);
        light.range = spec.range;
        light.intensity = spec.base * flutter * fade;
      } else {
        light.intensity = 0;
      }
    }
    this.cabinShopSweep.intensity = bestSweep * 0.42;
    this.cabinShopSweep.position.set(sweepSide * 1.05, 1.05, Math.max(-0.8, Math.min(1.1, sweepZ)));
    this.sky.update(flash, g.pipeline.main.imageProcessing.exposure, dt);
    this.horizon.update(t, distance, this.route.rotation.y, flash);
    this.scarecrows.update(dt, g.camera);
    for (const wiper of this.wipers) wiper.rotation.z = angle;
    this.glass.update(dt, angle, flash, power);
    this.waterRipples.uOffset = t * 0.011;
    this.waterRipples.vOffset = t * 0.008;
    if (this.puddleRipples) {
      this.puddleRipples.uOffset = t * 0.032;
      this.puddleRipples.vOffset = -t * 0.024;
    }
    if (this.roadSheenRipples) {
      this.roadSheenRipples.uOffset = t * 0.015;
      this.roadSheenRipples.vOffset = -t * 0.012;
    }
    // Rain running back along the bonnet in the wind of the car's speed.
    if (this.bonnetBeads) this.bonnetBeads.vOffset = -t * 0.05 * (speed / 6.8);
    this.rain.update(t, speed, flash);
    for (const lamp of this.headlamps) lamp.light.intensity = lamp.power * power;
    this.dash.intensity = (this.budget.consolidateCabinFill ? 0.24 : 0.18) * (0.12 + 0.88 * power);
    this.domeLight.intensity = 0.36 * (0.06 + 0.94 * power);
    this.domeLight.diffuse.set(1, 0.78, 0.46);
    this.mirrorFillTarget = 2.8 * (0.12 + 0.88 * power) + flash * 1.6;
    this.mirrorCabinFill.intensity = 0;
    this.soraFill.diffuse.set(0.9, 0.8, 0.64);
    this.soraFill.intensity = 0.11 * (0.14 + 0.86 * power) + flash * 0.12;
    if (this.footwellLight)
      this.footwellLight.intensity = 0.24 * (0.08 + 0.92 * power) + flash * 0.1;
    this.roadBounce.intensity = 0.16 * power + flash * 0.28;
    this.roadBounce.diffuse.set(
      0.9 * (1 - flash * 0.32) + 0.65 * flash * 0.32,
      0.76 * (1 - flash * 0.32) + 0.78 * flash * 0.32,
      0.54 * (1 - flash * 0.5) + 1.0 * flash * 0.5,
    );
    this.dials.emissiveColor.set(0.58, 0.46, 0.25).scaleInPlace(0.12 + 0.88 * power);
    if (this.radioDialMat) this.radioDialMat.emissiveIntensity = 0.15 + 1.55 * power;
    if (this.domeGlassMat) this.domeGlassMat.emissiveIntensity = 0.08 + 1.35 * power;
    if (this.footwellBulbMat) this.footwellBulbMat.emissiveIntensity = 0.1 + 2.1 * power;
    this.updateSpirit(t, flash);
    const [fr, fg, fb] = MIRROR_FOG;
    this.mirror.clearColor.set(fr + flash * 0.1, fg + flash * 0.13, fb + flash * 0.17, 1);
    this.tallGrass.update(distance);
    this.mist.update(dt, t, distance, power, flash);
    this.updateCabinLife(dt, t, speed, flash);
    const prevT = this.lastT;
    this.lastT = t;
    // Small suspension movement + visceral shock micro-jolt + smooth adrenaline FOV punch & Atmosphere fear!
    const bump = (Math.sin(t * 5.6) * 0.0028 + Math.sin(t * 9.9 + 0.7) * 0.0012) * (speed / 6.8);
    const flinch = taxiFlinch(t);
    const anxiety = taxiAnxietyLevel(t);
    if (livePlay) {
      for (const [idx, beat] of TAXI_SCARE_BEATS.entries()) {
        if (!this.firedScares.has(idx) && prevT < beat && t >= beat) {
          this.firedScares.add(idx);
          g.atmosphere.scare();
          if (g.player.scareShake) this.fovKick = idx === 0 ? 0.022 : 0.018;
        }
      }
    }
    this.fovKick *= Math.exp(-dt * 4.4);
    if (this.fovKick < 1e-5) this.fovKick = 0;
    const nextFov = this.baseFov + this.fovKick;
    if (Math.abs(g.camera.fov - nextFov) > 1e-5) g.camera.fov = nextFov;
    g.atmosphere.mood.fear = Math.min(1, anxiety * 0.78 + flinch * 0.42);
    const shake = g.player.scareShake ? flinch : 0;
    const tremor = shake * Math.sin(t * 48) * 0.0055;
    g.camera.position.y = g.player.feet.y + this.eyeHeight + bump - shake * 0.018 + tremor;
    g.camera.rotation.z =
      (Math.sin(t * 1.15) * 0.003 + Math.sin(t * 3.1) * 0.001) * (speed / 6.8) +
      (g.player.scareShake ? swerve * 0.3 : 0) +
      shake * Math.sin(t * 34) * 0.012;
    this.dialIn -= dt;
    if (this.dialIn <= 0) {
      this.dialIn = 0.1;
      this.paintDials(speed);
    }
    g.atmosphere.update(dt, 0.22 + flash * 0.3);
  }
  /** Where the clockwork meter sits on the dash, for its ticking. */
  meterPosition(): Vector3 {
    const meter = this.game.scene.meshes.find((m) => m.name.startsWith("taxi_meter_case"));
    meter?.computeWorldMatrix(true);
    return meter
      ? meter.getBoundingInfo().boundingBox.centerWorld.clone()
      : new Vector3(0.27, 1.17, 1.13);
  }

  /** Where the dashboard valve radio sits, for its static and AM broadcast. */
  radioPosition(): Vector3 {
    const dial = this.game.scene.meshes.find((m) => m.name.startsWith("taxi_dash_radio_dial"));
    dial?.computeWorldMatrix(true);
    return dial
      ? dial.getBoundingInfo().boundingBox.centerWorld.clone()
      : new Vector3(0, 0.76, 0.56);
  }

  /**
   * The Preay where the ride clock puts it, on the frame of its motion capture the clock
   * gives, its head turning to keep Sora in view. Condenses and dissolves smoothly through
   * monsoon shadow-mist with zero 1-frame road pops or GPU shader recompiles.
   */
  private updateSpirit(t: number, flash: number): void {
    const pose = taxiSpiritAt(t),
      form = this.spirit;
    const presence = pose && pose.visible ? pose.presence : 0;
    const fadeEase = ghostDissolveCurves(presence).fadeEase;
    if (pose?.kind === "crossing") {
      this.spiritFill.position.set(0, 1.15, 4.8);
      this.spiritFill.range = 9.5;
      this.spiritFill.intensity = flash * 1.25 * fadeEase;
    } else if (pose?.kind === "stander") {
      // Soft headlamp + cold storm fill positioned just road-side of the standing ghost so her
      // white dress & pale staring face read unmistakably among the wet roadside trunks!
      Vector3.TransformCoordinatesFromFloatsToRef(
        pose.x,
        pose.y + 1.32,
        pose.z,
        this.route.computeWorldMatrix(true),
        this.turnScratch,
      );
      const dist = Math.max(1.5, Math.hypot(this.turnScratch.x, this.turnScratch.z));
      const pull = 1.25 / dist;
      this.spiritFill.position.set(
        this.turnScratch.x * (1 - pull),
        this.turnScratch.y + 0.1,
        this.turnScratch.z * (1 - pull),
      );
      this.spiritFill.range = 8.0;
      this.spiritFill.intensity = (0.42 + flash * 1.55) * fadeEase;
    } else {
      this.spiritFill.intensity = 0;
    }
    if (this.warming) {
      this.applySpiritPresence(Math.floor(this.spiritWarmFrame++ / 3) % 2 ? 1 : 0.5);
      return;
    }
    if (this.spiritWarm > 0 && !pose) {
      this.spiritWarm--;
      this.applySpiritPresence(this.spiritWarm % 2 ? 1 : 0.5);
      return;
    }
    this.applySpiritPresence(presence);
    if (!pose || !pose.visible || presence <= 0.002) return;
    form.root.position.set(pose.x, pose.y, pose.z);
    form.root.rotation.set(0, pose.heading, 0);
    form.pose(pose.clip, pose.clipTime, true);
    // Carried to her own left: she is still, and only her dress and limp arms stream behind.
    if (pose.kind === "crossing")
      form.trail({
        dressBack: 0,
        dressRight: 0.3,
        armsBack: 0,
        armsRight: 0.2,
        hairBack: 0,
        hairRight: 0.15,
        aloft: 1,
        ripple: 0.04,
        time: t,
      });
    form.root.computeWorldMatrix(true);
    form.lookAt(this.game.camera.globalPosition, pose.look);
    // Held dead still (a fixed clock), or breathing and swaying where she stands.
    form.distortHorror({ hunch: pose.hunch, neckRoll: pose.neckRoll, time: pose.alive ?? 0 });
  }

  private applySpiritPresence(value: number): void {
    const curves = ghostDissolveCurves(value);
    const showBody = curves.alpha > 0.002;
    const showMist = curves.mist > 0.002;
    const shouldEnable = showBody || showMist;
    const solid = curves.alpha >= 1 - 1e-4;

    this.syncSpiritPrePass(showBody && !solid);
    for (const mesh of this.spirit.meshes) {
      mesh.isVisible = showBody;
      mesh.visibility = solid ? 1 : curves.alpha;
    }
    for (const tracked of this.spiritTracked) {
      Color3.LerpToRef(
        GHOST_SHADOW_CHARCOAL,
        tracked.baseAlbedo,
        curves.tone,
        tracked.material.albedoColor,
      );
      if (tracked.baseClearCoat > 0) {
        tracked.material.clearCoat.intensity = tracked.baseClearCoat * curves.coatScale;
      }
    }
    this.spiritMistMat.alpha = showMist ? curves.mist * 0.34 : 0;
    for (const plane of this.spiritMistPlanes) {
      if (plane.isEnabled() !== showMist) plane.setEnabled(showMist);
      if (showMist) {
        const grow = 0.94 + 0.32 * (1 - curves.mist * 0.4);
        plane.scaling.set(grow, grow, 1);
      }
    }
    this.spirit.setEnabled(shouldEnable);
  }

  private syncSpiritPrePass(fading: boolean): void {
    const prePass = this.game.scene.prePassRenderer;
    if (!prePass) return;
    const excluded = prePass.excludedMaterials;
    if (!this.spiritHairExcluded) {
      for (const tracked of this.spiritTracked) {
        if (tracked.isHair && !excluded.includes(tracked.material)) excluded.push(tracked.material);
      }
      this.spiritHairExcluded = true;
    }
    if (fading === this.spiritBodyExcluded) return;
    this.spiritBodyExcluded = fading;
    for (const tracked of this.spiritTracked) {
      if (tracked.isHair) continue;
      const idx = excluded.indexOf(tracked.material);
      if (fading) {
        if (idx === -1) excluded.push(tracked.material);
      } else if (idx !== -1) {
        excluded.splice(idx, 1);
      }
    }
  }

  private clearSpiritPrePass(): void {
    const prePass = this.game.scene.prePassRenderer;
    if (!prePass) return;
    const excluded = prePass.excludedMaterials;
    for (const tracked of this.spiritTracked) {
      const idx = excluded.indexOf(tracked.material);
      if (idx !== -1) excluded.splice(idx, 1);
    }
    this.spiritBodyExcluded = false;
    this.spiritHairExcluded = false;
  }

  /**
   * The cabin is not a still life: the charm on the mirror swings with every bend,
   * bump and stab of the brake, and the driver breathes, then flinches.
   */
  private updateCabinLife(dt: number, t: number, speed: number, flash: number): void {
    if (dt <= 0) return;
    const yaw = this.route.rotation.y,
      turnRate = (yaw - this.lastYaw) / dt,
      braking = (speed - this.lastSpeed) / dt;
    this.lastYaw = yaw;
    this.lastSpeed = speed;
    if (this.charm?.rotationQuaternion) {
      // A short pendulum (about 0.15 m) pushed by the car's turning and braking.
      const k = 64,
        damping = 1.4,
        swing = this.charmSwing,
        jolt = Math.sin(t * 9.9 + 0.7) * 0.6 * (speed / 6.8);
      swing.sideRate +=
        (-k * swing.side - damping * swing.sideRate - turnRate * speed * 4 + jolt) * dt;
      swing.side += swing.sideRate * dt;
      swing.pitchRate += (-k * swing.pitch - damping * swing.pitchRate + braking * 4) * dt;
      swing.pitch += swing.pitchRate * dt;
      swing.side = Math.max(-0.6, Math.min(0.6, swing.side));
      swing.pitch = Math.max(-0.5, Math.min(0.5, swing.pitch));
      Quaternion.FromEulerAnglesToRef(swing.pitch, 0, swing.side, this.charm.rotationQuaternion);
    }
    // Live steering wheel turn following road curvature & emergency swerves (bounded cleanly to +-0.16 rad
    // to match our 1:1 lockstep `steer_left` / `steer_right` skeletal hand arcs with zero rim slip!)
    if (this.wheel?.rotationQuaternion && this.wheelBase) {
      const targetAngle = Math.max(
        -0.16,
        Math.min(
          0.16,
          // The bends and the swerves, and the small slow corrections a driver's hands
          // make all the time on a rutted road (never a buzz).
          turnRate * 0.62 + taxiSwerve(t) * 1.95 + drift(t * 1.1, 21) * 0.014 * (speed / 6.8),
        ),
      );
      this.wheelAngle += (targetAngle - this.wheelAngle) * (1 - Math.exp(-dt * 14));
      Quaternion.RotationAxisToRef(Vector3.UpReadOnly, this.wheelAngle, this.wheelQuatScratch);
      this.wheelBase.multiplyToRef(this.wheelQuatScratch, this.wheel.rotationQuaternion);
    }
    const flinch = taxiFlinch(t);
    const sway = this.driverSway;
    // Spring-damped road pitch & lateral lean response: routed strictly through hand-pinned morph
    // targets (`breathe`, `lean_peer`, `nod`, `look_road`, `look_sora`) instead of rigidly tilting
    // `this.driver.rotation`, keeping both hands locked on the fixed wheel rim with zero clipping.
    const lateral = turnRate * speed,
      ruts = (Math.sin(t * 9.9 + 0.7) * 0.6 + Math.sin(t * 15.3 + 2.1) * 0.3) * (speed / 6.8),
      stiffness = 38,
      damping = 9;
    sway.rollRate +=
      (-stiffness * sway.roll - damping * sway.rollRate + lateral * 3 + ruts * 0.35) * dt;
    sway.roll = Math.max(-0.06, Math.min(0.06, sway.roll + sway.rollRate * dt));
    sway.pitchRate +=
      (-stiffness * sway.pitch - damping * sway.pitchRate - braking * 0.9 + ruts * 0.5) * dt;
    sway.pitch = Math.max(-0.05, Math.min(0.06, sway.pitch + sway.pitchRate * dt));
    // He blinks every few seconds, twice in quick succession now and then, and
    // screws his eyes half shut when something crosses the road.
    if (t < this.blinkAt) this.blinkAt = t - 1;
    if (t - this.blinkAt > this.nextBlink) {
      this.blinkAt = t;
      const beat = Math.sin(t * 12.9898) * 43758.5453;
      this.nextBlink = beat - Math.floor(beat) < 0.2 ? 0.32 : 2.2 + (beat - Math.floor(beat)) * 3.4;
    }
    const since = t - this.blinkAt,
      lid = since < 0.07 ? since / 0.07 : since < 0.22 ? 1 - (since - 0.07) / 0.15 : 0;
    for (const target of this.blinkTargets) target.influence = Math.max(lid, flinch * 0.55);
    // Lips, glances, nods & cap follow the conversation; snappy opening/closing on spoken Khmer syllables!
    const baseFace = taxiDriverFace(t),
      want: DriverFace = {
        talk: baseFace.talk,
        look_road: Math.min(1, baseFace.look_road + Math.max(0, -sway.roll) * 1.2),
        look_sora: Math.min(1, baseFace.look_sora + Math.max(0, sway.roll) * 1.0 * (1 - flinch)),
        nod: Math.min(
          1,
          baseFace.nod + Math.max(0, sway.pitch) * 1.4 + flinch * 0.22 + flash * 0.08,
        ),
        grip: baseFace.grip,
      },
      follow = 1 - Math.exp(-dt / 0.12),
      talkOpen = 1 - Math.exp(-dt / 0.028),
      talkClose = 1 - Math.exp(-dt / 0.055);
    for (let k = 0; k < DRIVER_FACE_KEYS.length; k++) {
      const name = DRIVER_FACE_KEYS[k];
      const rate =
        name === "talk" ? (want.talk > this.face.talk ? talkOpen : talkClose) : follow * 0.6;
      this.face[name] += (want[name] - this.face[name]) * rate;
      const targets = this.faceTargets.get(name);
      if (targets) for (let i = 0; i < targets.length; i++) targets[i].influence = this.face[name];
    }
    const baseBody = taxiDriverBody(t, this.wheelAngle),
      wantBody: DriverBodyPose = {
        steer_left: baseBody.steer_left,
        steer_right: baseBody.steer_right,
        grip_tense: baseBody.grip_tense,
        breathe: Math.min(1, baseBody.breathe + Math.max(0, sway.pitch) * 1.5),
        lean_peer: Math.min(1, baseBody.lean_peer + Math.max(0, -sway.pitch) * 2.8 + flash * 0.1),
      },
      bodyFollow = 1 - Math.exp(-dt / 0.085);
    for (let k = 0; k < DRIVER_BODY_KEYS.length; k++) {
      const name = DRIVER_BODY_KEYS[k];
      // `this.wheelAngle` is already smoothly filtered above; track `steer_left`/`steer_right` 1:1
      // so both hands stay locked on the rotating steering-wheel rim without double-filter lag.
      const rate = name === "steer_left" || name === "steer_right" ? 1 : bodyFollow;
      this.driverBody[name] += (wantBody[name] - this.driverBody[name]) * rate;
      const targets = this.driverBodyTargets.get(name);
      if (targets)
        for (let i = 0; i < targets.length; i++) targets[i].influence = this.driverBody[name];
    }
    // Sora's live passenger hands, sleeves, nails & Art Deco watch breathe, fidget & clench in terror!
    const wantSora = taxiSoraBody(t),
      soraFollow = 1 - Math.exp(-dt / 0.09);
    for (let k = 0; k < SORA_BODY_KEYS.length; k++) {
      const name = SORA_BODY_KEYS[k];
      const rate = name === "tense_grip" ? Math.min(1, soraFollow * 1.65) : soraFollow * 0.7;
      this.soraBody[name] += (wantSora[name] - this.soraBody[name]) * rate;
      const targets = this.soraTargets.get(name);
      if (targets)
        for (let i = 0; i < targets.length; i++) targets[i].influence = this.soraBody[name];
    }
    if (this.driver) {
      // Lock the rigid hip pivot to zero so driver hands never shear into the fixed steering-wheel rim.
      this.driver.rotation.set(0, 0, 0);
    }
  }

  /** Pre-renders the 5 static gauge faces + 4 fixed needles once; only the speedometer moves. */
  private buildDialBackdrop(): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = this.dialWidth;
    canvas.height = this.dialHeight;
    const c = canvas.getContext("2d")!;
    const sx = this.dialWidth / 1024;
    const sy = this.dialHeight / 256;
    c.save();
    c.scale(sx, sy);
    const r = 74;
    const needle = (cx: number, a: number, length: number) => {
      // Soft drop shadow behind tapered black-steel Jaeger pointer
      c.save();
      c.strokeStyle = "rgba(18, 12, 6, 0.42)";
      c.lineWidth = 4.2;
      c.beginPath();
      c.moveTo(cx - Math.cos(a) * 14 + 1.5, 128 - Math.sin(a) * 14 + 2);
      c.lineTo(cx + Math.cos(a) * length + 1.5, 128 + Math.sin(a) * length + 2);
      c.stroke();
      c.fillStyle = "#140e08";
      const px = -Math.sin(a),
        py = Math.cos(a);
      c.beginPath();
      c.moveTo(cx - Math.cos(a) * 14 + px * 3.2, 128 - Math.sin(a) * 14 + py * 3.2);
      c.lineTo(cx - Math.cos(a) * 14 - px * 3.2, 128 - Math.sin(a) * 14 - py * 3.2);
      c.lineTo(cx + Math.cos(a) * length - px * 0.9, 128 + Math.sin(a) * length - py * 0.9);
      c.lineTo(cx + Math.cos(a) * length + px * 0.9, 128 + Math.sin(a) * length + py * 0.9);
      c.closePath();
      c.fill();
      c.restore();
    };
    for (const [i, u] of DIALS.entries()) {
      const cx = u * 1024;
      // Aged gunmetal inner bezel ring + recessed dark shadow lip
      c.fillStyle = "#2b2822";
      c.beginPath();
      c.arc(cx, 128, r + 6, 0, Math.PI * 2);
      c.fill();
      // Tea-stained aged 1933 Citroën Jaeger parchment-ivory dial with warm vignette
      const face = c.createRadialGradient(cx - 14, 112, 6, cx, 128, r);
      face.addColorStop(0, "#b8a67c");
      face.addColorStop(0.68, "#94815b");
      face.addColorStop(0.92, "#6c5b3d");
      face.addColorStop(1, "#3c311f");
      c.fillStyle = face;
      c.beginPath();
      c.arc(cx, 128, r, 0, Math.PI * 2);
      c.fill();
      // Concentric Art Deco outer & inner calibration track rings
      c.strokeStyle = "#20170e";
      c.lineWidth = 2.2;
      c.beginPath();
      c.arc(cx, 128, r - 4, 0, Math.PI * 2);
      c.stroke();
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(cx, 128, r - 15, 0, Math.PI * 2);
      c.stroke();

      c.strokeStyle = "#1c130b";
      c.fillStyle = "#1c130b";
      c.textAlign = "center";
      c.textBaseline = "middle";
      const ticks = i === 4 ? 12 : 20;
      for (let k = 0; k <= ticks; k++) {
        const a = i === 4 ? (k / 12) * Math.PI * 2 : Math.PI * 0.75 + (k / ticks) * Math.PI * 1.5;
        const major = i === 4 ? k % 3 === 0 : k % 4 === 0;
        const mid = i !== 4 && k % 2 === 0;
        const inner = r - (major ? 16 : mid ? 12 : 8);
        c.lineWidth = major ? 2.6 : 1.4;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * (r - 4), 128 + Math.sin(a) * (r - 4));
        c.lineTo(cx + Math.cos(a) * inner, 128 + Math.sin(a) * inner);
        c.stroke();
      }
      // Authentic 1933 Citroën French dial typography + JAEGER micro-brand
      c.font = "bold 12px Georgia";
      const label = ["ESSENCE", "AMPÈRES", "km/h", "HUILE", "JAEGER"][i];
      if (label) c.fillText(label, cx, 128 + r * (i === 4 ? 0.36 : 0.46));
      c.font = "9px Georgia";
      c.fillStyle = "rgba(32, 22, 12, 0.72)";
      if (i !== 4) c.fillText("JAEGER", cx, 128 - r * 0.32);
      c.fillStyle = "#1c130b";

      if (i === 2) {
        c.font = "bold 13px Georgia";
        for (let k = 0; k <= 10; k += 2) {
          const a = Math.PI * 0.75 + (k / 10) * Math.PI * 1.5;
          c.fillText(String(k * 10), cx + Math.cos(a) * (r - 27), 128 + Math.sin(a) * (r - 27));
        }
        // Subtle odometer roller window inside speedometer face
        c.fillStyle = "#1b1813";
        c.fillRect(cx - 20, 128 + 14, 40, 12);
        c.fillStyle = "#c8bea2";
        c.font = "9px monospace";
        c.fillText("48291", cx, 128 + 20);
        continue;
      }
      if (i === 4) {
        // Roman/Arabic quarter numerals on clock stopped at 8:20
        c.font = "bold 12px Georgia";
        for (const [num, hr] of [
          ["12", 0],
          ["3", 3],
          ["6", 6],
          ["9", 9],
        ] as const) {
          const a = -Math.PI / 2 + (hr / 12) * Math.PI * 2;
          c.fillText(num, cx + Math.cos(a) * (r - 25), 128 + Math.sin(a) * (r - 25));
        }
        needle(cx, -Math.PI / 2 + (8.33 / 12) * Math.PI * 2, r * 0.46);
        needle(cx, -Math.PI / 2 + (20 / 60) * Math.PI * 2, r * 0.68);
      } else {
        const value = i === 0 ? 0.31 : i === 1 ? 0.56 : 0.42;
        needle(cx, Math.PI * 0.75 + Math.min(1, value) * Math.PI * 1.5, r - 17);
      }
      // Turned brass center pivot cap
      const cap = c.createRadialGradient(cx - 2, 126, 1, cx, 128, 7);
      cap.addColorStop(0, "#b69554");
      cap.addColorStop(1, "#332614");
      c.fillStyle = cap;
      c.beginPath();
      c.arc(cx, 128, 6.5, 0, Math.PI * 2);
      c.fill();
      // Subtle curved crystal glare crescent across upper-left quadrant
      c.strokeStyle = "rgba(255, 246, 224, 0.14)";
      c.lineWidth = 4;
      c.beginPath();
      c.arc(cx, 128, r - 8, Math.PI * 1.08, Math.PI * 1.48);
      c.stroke();
    }
    c.restore();
    return canvas;
  }

  /**
   * The cluster's five instruments as a 1930s French car carried them, ivory faces gone
   * the colour of tea: blits the static backdrop and redraws only the live speedometer needle.
   */
  private paintDials(speed: number): void {
    if (Math.abs(speed - this.lastPaintedSpeed) < 0.03) return;
    this.lastPaintedSpeed = speed;
    const c = this.dialCtx;
    const sx = this.dialWidth / 1024;
    const sy = this.dialHeight / 256;
    c.clearRect(0, 0, this.dialWidth, this.dialHeight);
    c.drawImage(this.dialBackdrop, 0, 0);
    c.save();
    c.scale(sx, sy);
    const cx = DIALS[2] * 1024;
    const r = 74;
    const a = Math.PI * 0.75 + Math.min(1, (speed * 3.6) / 100) * Math.PI * 1.5;
    c.strokeStyle = "#1a120a";
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(cx - Math.cos(a) * 12, 128 - Math.sin(a) * 12);
    c.lineTo(cx + Math.cos(a) * (r - 16), 128 + Math.sin(a) * (r - 16));
    c.stroke();
    c.fillStyle = "#1a120a";
    c.beginPath();
    c.arc(cx, 128, 6, 0, Math.PI * 2);
    c.fill();
    c.restore();
    this.dialTexture.update();
  }

  /** Enable ghost behind the loading fade so its GPU pipelines compile before play. */
  setWarmupVisibility(active: boolean): void {
    this.warming = active;
    this.spiritWarmFrame = 0;
    this.applySpiritPresence(active ? 1 : 0);
    if (active) {
      this.spirit.root.position.set(0, -40, 0);
      this.spirit.pose("stand", 0, true);
      this.mirror.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME;
      this.roadReflection.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME;
      this.paddyReflection.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME;
      this.spiritWarm = 0;
    } else {
      this.mirror.refreshRate = this.budget.mirrorRateIdle;
      this.roadReflection.refreshRate = this.budget.roadReflectionRate;
      this.paddyReflection.refreshRate = this.budget.paddyReflectionRate;
      (this.roadReflection as unknown as { _currentRefreshId: number })._currentRefreshId = 1;
      (this.paddyReflection as unknown as { _currentRefreshId: number })._currentRefreshId = 3;
      this.mirror.resetRefreshCounter();
      this.shadowStretch = Number.NaN;
      this.firedScares.clear();
      this.lastT = -1;
    }
  }

  /** Release all RTTs, dynamic textures, particle systems and shadow maps (important for iOS Safari WebGPU RAM). */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearSpiritPrePass();
    for (const plane of this.spiritMistPlanes) plane.dispose();
    this.spiritMistMat.dispose();
    const scene = this.game.scene;
    const idx = scene.customRenderTargets.indexOf(this.mirror);
    if (idx >= 0) scene.customRenderTargets.splice(idx, 1);
    this.mirror.dispose();
    this.roadReflection.dispose();
    this.paddyReflection.dispose();
    this.glass.dispose();
    this.rain.dispose();
    this.tallGrass.dispose();
    this.mist.dispose();
    this.horizon.dispose();
    this.scarecrows.dispose();
    this.khmerProps.dispose();
    this.dialTexture.dispose();
    this.waterRipples.dispose();
    this.puddleRipples?.dispose();
    this.roadSheenRipples?.dispose();
    this.bonnetBeads?.dispose();
    this.headlampShadow?.dispose();
    this.headlampShadow = null;
  }
}
