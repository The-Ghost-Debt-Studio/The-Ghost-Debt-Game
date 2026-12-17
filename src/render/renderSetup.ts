import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { ClusteredLightContainer } from "@babylonjs/core/Lights/Clustered/clusteredLightContainer";
import { SSAO2RenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline";
import { TAARenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/taaRenderingPipeline";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
import { ColorCurves } from "@babylonjs/core/Materials/colorCurves";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Scene } from "@babylonjs/core/scene";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { SubMesh } from "@babylonjs/core/Meshes/subMesh";
import type { Material } from "@babylonjs/core/Materials/material";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import type { QualityPreset } from "./qualityPresets";
import { VolumetricFog } from "./VolumetricFog";
import { DarkVision } from "./DarkVision";
import { LOOK } from "./look";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import "@babylonjs/core/Lights/Clustered/clusteredLightingSceneComponent";
import "@babylonjs/core/Rendering/prePassRendererSceneComponent";
import "@babylonjs/core/Rendering/geometryBufferRendererSceneComponent";
import "@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent";

/** Kerosene lamp and flame colour from the Art Bible (#FF9A3C). */
export const FLAME_COLOR = Color3.FromHexString("#FF9A3C");

/**
 * A point light that casts soft shadows. Point lights render a cube map (six
 * views), so each one only draws casters within its range, re-checked every
 * frame as the light or the casters move.
 *
 * The caster list is one array updated in place by index. Babylon watches
 * render lists: when one goes from empty to non-empty it marks every mesh in the
 * scene light-dirty, so every material rebuilds its shader setup. Refilling a
 * list each frame (as `renderListPredicate` does) did exactly that and cost
 * ~120 MB/s of garbage and a GC stall every second (Spike S2).
 */
export function createShadowedPointLight(
  scene: Scene,
  name: string,
  position: Vector3,
  range: number,
  mapSize: number,
  isCaster: (mesh: AbstractMesh) => boolean,
): { light: PointLight; shadows: ShadowGenerator } {
  const light = new PointLight(name, position, scene);
  light.diffuse = FLAME_COLOR.clone();
  light.range = range;

  const shadows = new ShadowGenerator(mapSize, light);
  // Point lights fall back from PCF to Poisson sampling on cube maps; it is soft and cheap.
  shadows.usePoissonSampling = true;
  shadows.bias = 0.004;
  shadows.normalBias = 0.02;
  shadows.darkness = 0;

  const map = shadows.getShadowMap();
  if (map) {
    const casters: AbstractMesh[] = [];
    let lastUpdatedFrame = -1;
    const update = () => {
      const frame = scene.getFrameId();
      if (frame === lastUpdatedFrame) return;
      lastUpdatedFrame = frame;
      const origin = light.getAbsolutePosition();
      let count = 0;
      for (const mesh of scene.meshes) {
        if (!isCaster(mesh)) continue;
        const sphere = mesh.getBoundingInfo().boundingSphere;
        const reach = range + sphere.radiusWorld;
        if (Vector3.DistanceSquared(sphere.centerWorld, origin) < reach * reach) {
          casters[count++] = mesh; // index writes and length changes don't trigger the watcher
        }
      }
      casters.length = count;
    };
    update();
    map.renderList = casters;
    // Only rescan casters on frames when this shadow map actually renders
    // (skips per-frame full-scene scans for REFRESHRATE_RENDER_ONCE lights).
    map.onBeforeRenderObservable.add(update);
  }
  cacheShadowReadiness(shadows, scene);
  return { light, shadows };
}

/**
 * ShadowGenerator.isReady() rebuilds and joins its shader define strings for
 * every caster on every cube face, every frame: the largest remaining source of
 * garbage after the render-list fix. Once a caster is ready for a render pass
 * the answer rarely changes, so re-check each caster/pass once a second.
 */
export function cacheShadowReadiness(shadows: ShadowGenerator, scene: Scene): void {
  const original = shadows.isReady.bind(shadows);
  const internal = shadows as unknown as { _opacityTexture: BaseTexture | null };
  const readyAt = new Map<
    number,
    WeakMap<SubMesh, { frame: number; opacity: BaseTexture | null }>
  >();
  const engine = scene.getEngine();
  shadows.isReady = (subMesh, useInstances, isTransparent) => {
    const pass = engine.currentRenderPassId;
    let perPass = readyAt.get(pass);
    if (!perPass) readyAt.set(pass, (perPass = new WeakMap()));
    const frame = scene.getFrameId();
    const cached = perPass.get(subMesh);
    if (cached !== undefined && frame - cached.frame < 60) {
      // ShadowGenerator._renderSubMeshForShadowMap reads `_opacityTexture` set by isReady()
      // to bind `diffuseSampler` on alpha-tested shadow casters and skips it when null.
      if (!cached.opacity || cached.opacity.isReady()) {
        internal._opacityTexture = cached.opacity;
        return true;
      }
    }
    const ready = original(subMesh, useInstances, isTransparent);
    if (ready) perPass.set(subMesh, { frame, opacity: internal._opacityTexture ?? null });
    return ready;
  };
}

/**
 * Limits a light that never moves to the meshes its range reaches (plus any
 * moving meshes). Pixels on other meshes then skip its shading and shadow
 * lookups entirely, instead of computing a zero contribution. With static
 * batching in 3 m cells, most batches end up lit by one or two flames, not four.
 */
export function limitLightToRange(
  light: PointLight,
  staticMeshes: readonly AbstractMesh[],
  movingMeshes: readonly AbstractMesh[] = [],
): void {
  const position = light.getAbsolutePosition();
  const reached = staticMeshes.filter((mesh) => {
    const sphere = mesh.getBoundingInfo().boundingSphere;
    const reach = light.range + sphere.radiusWorld;
    return Vector3.DistanceSquared(sphere.centerWorld, position) < reach * reach;
  });
  light.includedOnlyMeshes = [...reached, ...movingMeshes];
}

/** Small unshadowed lights (candles, embers, incense) handled by clustered lighting. */
export function createClusteredLights(
  scene: Scene,
  positions: Vector3[],
  range: number,
  intensity: number,
): { container: ClusteredLightContainer; lights: PointLight[] } {
  const lights = positions.map((p, i) => {
    const light = new PointLight(`candle_${i}`, p, scene);
    light.diffuse = FLAME_COLOR.clone();
    light.range = range;
    light.intensity = intensity;
    light.shadowEnabled = false;
    return light;
  });
  const container = new ClusteredLightContainer("candles", lights, scene);
  return { container, lights };
}

/**
 * SSAO2 (Babylon 9.31) hands its SSAO pass the camera only when the pipeline's
 * first pass, a copy of the scene colour, draws, and without a camera the SSAO
 * pass never binds its noise texture. Shaders load asynchronously in no fixed
 * order: when the SSAO shader is ready a frame before the copy's, its first draw
 * throws in createBindGroup, the exception ends Babylon's render loop and the
 * screen stays black (about 1 load in 4 of the Phase 2 studio). The camera is
 * known now, so set it up front.
 */
function giveSsaoItsCamera(ssao: SSAO2RenderingPipeline, camera: Camera): void {
  const internals = ssao as unknown as {
    _thinSSAORenderingPipeline?: { camera: Camera | null };
  };
  const thin = internals._thinSSAORenderingPipeline;
  if (thin) thin.camera = camera;
  else console.warn("[render] SSAO2 internals changed: recheck giveSsaoItsCamera");
}

export interface PostPipeline {
  ssao: SSAO2RenderingPipeline | null;
  fog: VolumetricFog | null;
  taa: TAARenderingPipeline | null;
  /** The eye's dark vision: rods taking over from the cones in low light. */
  dark: DarkVision;
  main: DefaultRenderingPipeline;
  dispose(): void;
}

/**
 * Builds the post-processing chain, in order: SSAO → volumetric fog → TAA →
 * dark vision → bloom, chromatic aberration, grain, vignette, tone mapping and the 1930s grade.
 * Creation order is the order the effects run.
 */
export function createPostPipeline(
  scene: Scene,
  camera: Camera,
  preset: QualityPreset,
  /** Switch effects off on top of the preset (spikes use this to measure costs). */
  overrides: { ssao?: boolean; fog?: boolean } = {},
): PostPipeline {
  let ssao: SSAO2RenderingPipeline | null = null;
  if (preset.ssao && overrides.ssao !== false) {
    ssao = new SSAO2RenderingPipeline(
      "ssao",
      scene,
      { ssaoRatio: preset.ssaoRatio, blurRatio: preset.ssaoRatio },
      [camera],
      false,
      Constants.TEXTURETYPE_HALF_FLOAT,
    );
    ssao.samples = preset.ssaoSamples;
    // Contact-scale occlusion: a metre-wide radius blackened entire fern beds.
    ssao.radius = 0.45;
    ssao.totalStrength = 0.65;
    ssao.maxZ = 40;
    ssao.expensiveBlur = preset.ssaoRatio >= 1;
    giveSsaoItsCamera(ssao, camera);
  }

  let fog: VolumetricFog | null = null;
  if (overrides.fog !== false) {
    if (preset.volumetricFog) {
      fog = new VolumetricFog(scene, camera, { ratio: preset.fogRatio, steps: preset.fogSteps });
    } else {
      // Low: classic exponential fog in the materials. No glow around the lamp,
      // but distance still disappears into darkness the same way.
      scene.fogMode = Scene.FOGMODE_EXP2;
      scene.fogDensity = 0.06;
      scene.fogColor = new Color3(0.012, 0.011, 0.012);
    }
  }

  let taa: TAARenderingPipeline | null = null;
  if (preset.taa) {
    // These passes precede exposure/tone mapping. Their default 8-bit targets
    // quantized dark foliage and clipped flame highlights before ACES saw them.
    taa = new TAARenderingPipeline("taa", scene, [camera], Constants.TEXTURETYPE_HALF_FLOAT);
    taa.samples = 8;
    taa.reprojectHistory = true;
    taa.clampHistory = true;
    // Off while the view moves: without motion vectors for everything (the lamp in
    // Sora's hand is drawn apart) the history smeared ghost trails behind each turn.
    taa.disableOnCameraMove = true;
  }

  // After TAA (its noise must not enter the history) and before exposure and tone mapping,
  // so it works on the light itself. The pipeline re-appends its own passes when it
  // rebuilds, which keeps this one ahead of them.
  const dark = new DarkVision(scene, camera);

  const main = new DefaultRenderingPipeline("main", true, scene, [camera]);
  // FXAA always: it is what smooths edges while TAA stands aside on camera moves.
  main.fxaaEnabled = true;
  // Light edge sharpen recovers fine wood grain, cloth weave, labels, and small prop detail
  // softened by TAA/FXAA (skipped on Low/mobile to save a full-screen pass).
  const wantSharpen = preset.taa || preset.name === "medium";
  main.sharpenEnabled = wantSharpen;
  if (wantSharpen) {
    main.sharpen.edgeAmount = preset.taa ? 0.22 : 0.14;
    main.sharpen.colorAmount = 1;
  }
  main.bloomEnabled = true;
  main.bloomThreshold = 1.2;
  main.bloomWeight = 0.16;
  main.bloomKernel = preset.name === "low" || preset.name === "medium" ? 20 : 32;
  main.bloomScale = preset.name === "low" || preset.name === "medium" ? 0.25 : 0.5;
  main.chromaticAberrationEnabled = true;
  main.chromaticAberration.aberrationAmount = LOOK.aberration;
  main.chromaticAberration.radialIntensity = 1;
  main.grainEnabled = true;
  main.grain.intensity = LOOK.grain;
  main.grain.animated = false;

  const ip = main.imageProcessing;
  // Isolate the post-process from `scene.imageProcessingConfiguration` so per-frame
  // exposure/vignette updates in Atmosphere never fire `onUpdateParameters` on scene or
  // detached AssetContainer materials (which otherwise scan all 3,000+ meshes every tick).
  scene.imageProcessingConfiguration.applyByPostProcess = true;
  const postConfig = new ImageProcessingConfiguration();
  postConfig.applyByPostProcess = true;
  ip.imageProcessingConfiguration = postConfig;
  ip.toneMappingEnabled = true;
  ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  ip.exposure = 1.5;
  ip.contrast = 1.05;
  ip.vignetteEnabled = true;
  ip.vignetteWeight = LOOK.vignette;
  ip.vignetteColor.set(0.05, 0.03, 0.02, 0);
  // Warm, slightly desaturated 1930s grade (Art Bible, colour script).
  const curves = new ColorCurves();
  curves.globalSaturation = -25;
  curves.highlightsHue = 35;
  curves.highlightsDensity = 25;
  curves.shadowsHue = 210;
  curves.shadowsDensity = 15;
  ip.colorCurvesEnabled = true;
  ip.colorCurves = curves;
  detachMaterialsFromGrade(scene);

  return {
    ssao,
    fog,
    taa,
    dark,
    main,
    dispose() {
      main.dispose();
      dark.dispose(camera);
      taa?.dispose();
      fog?.dispose();
      ssao?.dispose();
    },
  };
}

/**
 * The atmosphere moves exposure, vignette and grain every frame (Art Bible 4),
 * and materials listen to the scene's image-processing settings: each change
 * re-checked every material's shader (and `_markAllSubMeshesAsDirty` scanned
 * the entire `scene.meshes` array per attached material — 11 leaked Sketchbook
 * materials × 3,903 Village meshes = 14 ms/frame). When the post-process applies
 * the grade, materials get a fixed configuration of their own.
 *
 * `onNewMaterialAddedObservable` fires inside `Material`'s base constructor before
 * `PBRBaseMaterial` / `StandardMaterial` calls `_attachImageProcessingConfiguration(null)`,
 * so detaching synchronously there gets immediately overwritten by the subclass
 * constructor. Queue newly added materials and flush them first on `onBeforeRender`
 * (and sweep any detached-container observers) so zero material observers remain.
 */
function detachMaterialsFromGrade(scene: Scene): void {
  if (!scene.imageProcessingConfiguration.applyByPostProcess) return;
  const fixed = new ImageProcessingConfiguration();
  fixed.applyByPostProcess = true;
  const detach = (material: Material) => {
    const graded = material as Material & {
      imageProcessingConfiguration?: ImageProcessingConfiguration;
    };
    if (graded.imageProcessingConfiguration && graded.imageProcessingConfiguration !== fixed) {
      graded.imageProcessingConfiguration = fixed;
    }
  };
  scene.materials.forEach(detach);
  const pending = new Set<Material>();
  scene.onNewMaterialAddedObservable.add((material) => pending.add(material));
  scene.onMaterialRemovedObservable.add((material) => pending.delete(material));
  // Run BEFORE Atmosphere.update() so materials constructed since last frame (e.g. Sketchbook)
  // are detached before ip.exposure triggers scene.imageProcessingConfiguration.onUpdateParameters.
  scene.onBeforeRenderObservable.add(
    () => {
      if (pending.size === 0) return;
      for (const material of pending) detach(material);
      pending.clear();
    },
    undefined,
    true,
  );
}
