import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { Scene } from "@babylonjs/core/scene";
import type { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import type { UniformBuffer } from "@babylonjs/core/Materials/uniformBuffer";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import type { Color3 } from "@babylonjs/core/Maths/math.color";
import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";

/**
 * The road's ground as one surface (the user, Dec 2026: "Make all of the ground realistic don't
 * make it have straight line like that"): the forest floor, the laterite road, the ditches' wet
 * mud and the yards' trodden earth mixed by a world-space mask that tools/areas/ep2_area_road.py
 * bakes from the same noise it shapes the ground with, so every edge between them frays and the
 * leaf litter lies over the soil where they meet, as Episode 1's village mixes its mud and litter
 * (act1/pathGround.ts). Runtime X east, Z south, metres.
 */

/** ep2_area_road.py MASK_BOUNDS: minX, minZ, width, depth (roadFarForest.ts OUTER). */
export const GROUND_MASK_BOUNDS = { minX: -112, minZ: -156, width: 208, depth: 372 } as const;
/** ep2_area_road.py GROUND_TILE: every ground mesh's UVs are world metres over this. */
export const GROUND_TILE = 2.2;
/** The layers' own texture sizes, metres (ep2_area_road.py materials()). */
const LAYER_TILE = { road: 1.8, ditch: 1.6, yard: 2.2 } as const;
type Layer = keyof typeof LAYER_TILE;
const LAYERS: readonly Layer[] = ["road", "ditch", "yard"];
/** The authored ground's surfaces, by material. */
export const GROUND_MATERIALS = [
  "M_ep2_road_floor",
  "M_ep2_road_road",
  "M_ep2_road_ditch",
  "M_ep2_road_yard",
];

interface LayerMaps {
  readonly albedo: BaseTexture;
  readonly bump: BaseTexture | null;
  readonly color: Color3;
}

const SAMPLER: Record<Layer, readonly [string, string]> = {
  road: ["roadGroundRoad", "roadGroundRoadBump"],
  ditch: ["roadGroundDitch", "roadGroundDitchBump"],
  yard: ["roadGroundYard", "roadGroundYardBump"],
};

class RoadGroundBlend extends MaterialPluginBase {
  constructor(
    material: PBRMaterial,
    private readonly mask: BaseTexture,
    private readonly layers: Record<Layer, LayerMaps>,
    private readonly floorTint: Color3,
  ) {
    super(material, "RoadGroundBlend", 210, { ROADGROUND_BUMP: false });
    this.registerForExtraEvents = true;
    this.doNotSerialize = true;
    this._enable(true);
  }

  override isCompatible(): boolean {
    return true;
  }

  override getClassName(): string {
    return "RoadGroundBlend";
  }

  override isReadyForSubMesh(): boolean {
    return [
      this.mask,
      ...LAYERS.flatMap((l) => [this.layers[l].albedo, this.layers[l].bump]),
    ].every((t) => !t || t.isReady());
  }

  override prepareDefines(defines: Record<string, unknown>): void {
    defines.ROADGROUND_BUMP =
      !!(this._material as PBRMaterial).bumpTexture && LAYERS.every((l) => !!this.layers[l].bump);
  }

  override getSamplers(samplers: string[]): void {
    samplers.push("roadGroundMask", ...LAYERS.flatMap((l) => SAMPLER[l]));
  }

  override getUniforms() {
    return {
      externalUniforms: [
        "roadGroundBounds",
        "roadGroundScales",
        "roadGroundRoadColor",
        "roadGroundDitchColor",
        "roadGroundYardColor",
        "roadGroundFloorTint",
        "roadGroundGamma",
      ],
    };
  }

  override bindForSubMesh(uniformBuffer: UniformBuffer): void {
    uniformBuffer.setTexture("roadGroundMask", this.mask);
    for (const l of LAYERS) {
      uniformBuffer.setTexture(SAMPLER[l][0], this.layers[l].albedo);
      const bump = this.layers[l].bump;
      if (bump) uniformBuffer.setTexture(SAMPLER[l][1], bump);
    }
  }

  override hardBindForSubMesh(
    _buffer: UniformBuffer,
    _scene: Scene,
    _engine: AbstractEngine,
    subMesh: SubMesh,
  ): void {
    const effect = subMesh.effect;
    if (!effect) return;
    const b = GROUND_MASK_BOUNDS;
    effect.setFloat4("roadGroundBounds", b.minX, b.minZ, b.width, b.depth);
    effect.setFloat3(
      "roadGroundScales",
      GROUND_TILE / LAYER_TILE.road,
      GROUND_TILE / LAYER_TILE.ditch,
      GROUND_TILE / LAYER_TILE.yard,
    );
    effect.setColor3("roadGroundRoadColor", this.layers.road.color);
    effect.setColor3("roadGroundDitchColor", this.layers.ditch.color);
    effect.setColor3("roadGroundYardColor", this.layers.yard.color);
    effect.setColor3("roadGroundFloorTint", this.floorTint);
    // A glTF texture in an sRGB buffer reaches the shader linear already (as the material's own
    // albedo does); only one stored as gamma colour is converted.
    effect.setFloat3(
      "roadGroundGamma",
      this.layers.road.albedo.gammaSpace ? 1 : 0,
      this.layers.ditch.albedo.gammaSpace ? 1 : 0,
      this.layers.yard.albedo.gammaSpace ? 1 : 0,
    );
  }

  override getCustomCode(type: string, language: ShaderLanguage) {
    if (type !== "fragment") return null;
    if (language === ShaderLanguage.WGSL)
      return {
        CUSTOM_FRAGMENT_DEFINITIONS: `
          uniform roadGroundBounds: vec4f;
          uniform roadGroundScales: vec3f;
          uniform roadGroundRoadColor: vec3f;
          uniform roadGroundDitchColor: vec3f;
          uniform roadGroundYardColor: vec3f;
          uniform roadGroundFloorTint: vec3f;
          uniform roadGroundGamma: vec3f;
          var roadGroundMaskSampler: sampler;
          var roadGroundMask: texture_2d<f32>;
          var roadGroundRoadSampler: sampler;
          var roadGroundRoad: texture_2d<f32>;
          var roadGroundDitchSampler: sampler;
          var roadGroundDitch: texture_2d<f32>;
          var roadGroundYardSampler: sampler;
          var roadGroundYard: texture_2d<f32>;
          #ifdef ROADGROUND_BUMP
          var roadGroundRoadBumpSampler: sampler;
          var roadGroundRoadBump: texture_2d<f32>;
          var roadGroundDitchBumpSampler: sampler;
          var roadGroundDitchBump: texture_2d<f32>;
          var roadGroundYardBumpSampler: sampler;
          var roadGroundYardBump: texture_2d<f32>;
          #endif
        `,
        CUSTOM_FRAGMENT_UPDATE_ALPHA: `
          let rgMaskUV = (fragmentInputs.vPositionW.xz - uniforms.roadGroundBounds.xy) / uniforms.roadGroundBounds.zw;
          let rgW0 = textureSample(roadGroundMask, roadGroundMaskSampler, rgMaskUV).rgb;
          let rgUV = fragmentInputs.vAlbedoUV;
          let rgRoadT = textureSample(roadGroundRoad, roadGroundRoadSampler, rgUV * uniforms.roadGroundScales.x).rgb;
          let rgDitchT = textureSample(roadGroundDitch, roadGroundDitchSampler, rgUV * uniforms.roadGroundScales.y).rgb;
          let rgYardT = textureSample(roadGroundYard, roadGroundYardSampler, rgUV * uniforms.roadGroundScales.z).rgb;
          let rgRoad = mix(rgRoadT, toLinearSpaceVec3(rgRoadT), uniforms.roadGroundGamma.x) * uniforms.roadGroundRoadColor;
          let rgDitch = mix(rgDitchT, toLinearSpaceVec3(rgDitchT), uniforms.roadGroundGamma.y) * uniforms.roadGroundDitchColor * 0.82;
          let rgYard = mix(rgYardT, toLinearSpaceVec3(rgYardT), uniforms.roadGroundGamma.z) * uniforms.roadGroundYardColor;
          let rgFloor = clamp(1.0 - rgW0.r - rgW0.g - rgW0.b, 0.0, 1.0);
          let rgLum = sqrt(max(dot(surfaceAlbedo / max(uniforms.roadGroundFloorTint, vec3f(0.05)), vec3f(0.3333)), 0.0));
          let rgFloor2 = clamp(rgFloor + (rgLum - 0.4) * 2.4 * rgFloor * (1.0 - rgFloor), 0.0, 1.0);
          let rgW = rgW0 * ((1.0 - rgFloor2) / max(1.0 - rgFloor, 0.0001));
          // World-space macro breakup so laterite and leaf litter never look tiled across 150 m.
          let rgP = fragmentInputs.vPositionW.xz;
          let rgMacro = 0.86 + 0.14 * sin(rgP.x * 0.21 + rgP.y * 0.17) * cos(rgP.x * 0.09 - rgP.y * 0.13)
            + 0.08 * sin(rgP.x * 0.63 - rgP.y * 0.51);
          surfaceAlbedo = (surfaceAlbedo * rgFloor2 + rgRoad * rgW.r + rgDitch * rgW.g + rgYard * rgW.b) * rgMacro;
          #ifdef ROADGROUND_BUMP
          let rgNRoad = perturbNormal(TBN, textureSample(roadGroundRoadBump, roadGroundRoadBumpSampler, rgUV * uniforms.roadGroundScales.x).xyz, uniforms.vBumpInfos.y * 1.35);
          let rgNDitch = perturbNormal(TBN, textureSample(roadGroundDitchBump, roadGroundDitchBumpSampler, rgUV * uniforms.roadGroundScales.y).xyz, uniforms.vBumpInfos.y * 1.25);
          let rgNYard = perturbNormal(TBN, textureSample(roadGroundYardBump, roadGroundYardBumpSampler, rgUV * uniforms.roadGroundScales.z).xyz, uniforms.vBumpInfos.y * 1.25);
          normalW = normalize(normalW * rgFloor2 + rgNRoad * rgW.r + rgNDitch * rgW.g + rgNYard * rgW.b);
          #endif
        `,
        CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `
          // Dry packed laterite earth, dry grass-lined ditch banks, and leafy forest floor stay matte (no standing water sheen on the road).
          let rgWetM = textureSample(roadGroundMask, roadGroundMaskSampler, (fragmentInputs.vPositionW.xz - uniforms.roadGroundBounds.xy) / uniforms.roadGroundBounds.zw);
          let rgDamp = clamp(rgWetM.g * 0.16, 0.0, 0.16);
          metallicRoughness.g = mix(0.94, 0.84, rgDamp);
        `,
      };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        uniform vec4 roadGroundBounds;
        uniform vec3 roadGroundScales;
        uniform vec3 roadGroundRoadColor;
        uniform vec3 roadGroundDitchColor;
        uniform vec3 roadGroundYardColor;
        uniform vec3 roadGroundFloorTint;
        uniform vec3 roadGroundGamma;
        uniform sampler2D roadGroundMask;
        uniform sampler2D roadGroundRoad;
        uniform sampler2D roadGroundDitch;
        uniform sampler2D roadGroundYard;
        #ifdef ROADGROUND_BUMP
        uniform sampler2D roadGroundRoadBump;
        uniform sampler2D roadGroundDitchBump;
        uniform sampler2D roadGroundYardBump;
        #endif
      `,
      CUSTOM_FRAGMENT_UPDATE_ALPHA: `
        vec3 rgW = texture2D(roadGroundMask, (vPositionW.xz - roadGroundBounds.xy) / roadGroundBounds.zw).rgb;
        vec2 rgUV = vAlbedoUV;
        vec3 rgRoadT = texture2D(roadGroundRoad, rgUV * roadGroundScales.x).rgb;
        vec3 rgDitchT = texture2D(roadGroundDitch, rgUV * roadGroundScales.y).rgb;
        vec3 rgYardT = texture2D(roadGroundYard, rgUV * roadGroundScales.z).rgb;
        vec3 rgRoad = mix(rgRoadT, toLinearSpace(rgRoadT), roadGroundGamma.x) * roadGroundRoadColor;
        vec3 rgDitch = mix(rgDitchT, toLinearSpace(rgDitchT), roadGroundGamma.y) * roadGroundDitchColor * 0.82;
        vec3 rgYard = mix(rgYardT, toLinearSpace(rgYardT), roadGroundGamma.z) * roadGroundYardColor;
        float rgFloor = clamp(1.0 - rgW.r - rgW.g - rgW.b, 0.0, 1.0);
        // Leaf litter lies over the soil: where they meet, its brighter leaves win.
        float rgLum = sqrt(max(dot(surfaceAlbedo / max(roadGroundFloorTint, vec3(0.05)), vec3(0.3333)), 0.0));
        float rgFloor2 = clamp(rgFloor + (rgLum - 0.4) * 2.4 * rgFloor * (1.0 - rgFloor), 0.0, 1.0);
        rgW *= (1.0 - rgFloor2) / max(1.0 - rgFloor, 0.0001);
        vec2 rgP = vPositionW.xz;
        float rgMacro = 0.86 + 0.14 * sin(rgP.x * 0.21 + rgP.y * 0.17) * cos(rgP.x * 0.09 - rgP.y * 0.13)
          + 0.08 * sin(rgP.x * 0.63 - rgP.y * 0.51);
        surfaceAlbedo = (surfaceAlbedo * rgFloor2 + rgRoad * rgW.r + rgDitch * rgW.g + rgYard * rgW.b) * rgMacro;
        #ifdef ROADGROUND_BUMP
        vec3 rgNRoad = perturbNormal(TBN, texture2D(roadGroundRoadBump, rgUV * roadGroundScales.x).xyz, vBumpInfos.y * 1.35);
        vec3 rgNDitch = perturbNormal(TBN, texture2D(roadGroundDitchBump, rgUV * roadGroundScales.y).xyz, vBumpInfos.y * 1.25);
        vec3 rgNYard = perturbNormal(TBN, texture2D(roadGroundYardBump, rgUV * roadGroundScales.z).xyz, vBumpInfos.y * 1.25);
        normalW = normalize(normalW * rgFloor2 + rgNRoad * rgW.r + rgNDitch * rgW.g + rgNYard * rgW.b);
        #endif
      `,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `
        vec3 rgWetM = texture2D(roadGroundMask, (vPositionW.xz - roadGroundBounds.xy) / roadGroundBounds.zw).rgb;
        float rgDamp = clamp(rgWetM.g * 0.16, 0.0, 0.16);
        metallicRoughness.g = mix(0.94, 0.84, rgDamp);
      `,
    };
  }
}

/** The mask's URL (written by ep2_area_road.py next to the area's .glb). */
export function groundMaskUrl(): string {
  return `${import.meta.env.BASE_URL}assets/ep2/ep2_road_ground.png`;
}

/**
 * Gives the road's authored ground one blended material in place of its four stepped ones, and
 * returns it (for the far ground past the area's edge), or null when a surface is missing.
 */
export function blendRoadGround(scene: Scene): PBRMaterial | null {
  const floor = scene.getMaterialByName("M_ep2_road_floor");
  if (!(floor instanceof PBRMaterial) || !floor.albedoTexture) {
    console.warn("[RoadGround] the forest floor's material is missing");
    return null;
  }
  const layers = {} as Record<Layer, LayerMaps>;
  for (const l of LAYERS) {
    const material = scene.getMaterialByName(`M_ep2_road_${l}`);
    if (!(material instanceof PBRMaterial) || !material.albedoTexture) {
      console.warn(`[RoadGround] the ${l} material is missing`);
      return null;
    }
    layers[l] = {
      albedo: material.albedoTexture,
      bump: material.bumpTexture,
      color: material.albedoColor.clone(),
    };
  }
  const mask = new Texture(groundMaskUrl(), scene, {
    noMipmap: false,
    invertY: false,
    samplingMode: Texture.TRILINEAR_SAMPLINGMODE,
  });
  mask.name = "T_ep2_road_ground_mask";
  mask.wrapU = mask.wrapV = Texture.CLAMP_ADDRESSMODE;
  const blended = floor.clone("M_ep2_road_ground_blend");
  // The floor's ORM would put its leaves' occlusion and roughness on every surface: one matte
  // ground instead (which also leaves texture units free for the layers). Also clear any
  // detailMap cloned from `floor`: cloning a manually-backed RawTexture view leaves its
  // internal texture null (`isReady() === false` forever), making the entire road invisible.
  blended.detailMap.isEnabled = false;
  blended.detailMap.texture = null;
  blended.metallicTexture = null;
  blended.ambientTexture = null;
  blended.metallic = 0;
  blended.roughness = 0.93;
  new RoadGroundBlend(blended, mask, layers, floor.albedoColor.clone());
  for (const mesh of scene.meshes)
    if (mesh.material && GROUND_MATERIALS.includes(mesh.material.name)) mesh.material = blended;
  return blended;
}
