import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PostProcess } from "@babylonjs/core/PostProcesses/postProcess";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { Scene } from "@babylonjs/core/scene";

/**
 * Layer bit for things only the reading overlay draws: outside the default
 * 0x0fffffff every other camera sees, and clear of the ghost / mirror bit 0x10000000.
 */
export const READING_LAYER = 0x20000000;

/** Foreground props (hands, lamp) that join the overlay while something is read. */
const FOREGROUND_GROUP = 1;

/** Exposure range the paper is shown at: the eye's adaptation, held to a readable band. */
const READING_EXPOSURE = { min: 1.25, max: 1.85 };

/**
 * Tone maps the overlay layer the way the main pipeline does (exposure, ACES,
 * gamma, contrast, the warm desaturated grade) and lays it over the finished
 * frame. The layer's colour is MSAA-resolved and so premultiplied by coverage:
 * it is unpremultiplied before tone mapping and multiplied back after.
 */
const COMPOSITE_SHADER = `
varying vUV: vec2f;
var textureSamplerSampler: sampler;
var textureSampler: texture_2d<f32>;
var readingLayerSampler: sampler;
var readingLayer: texture_2d<f32>;
uniform exposure: f32;
uniform contrast: f32;
uniform saturation: f32;
uniform tint: vec3f;
uniform strength: f32;

const ACES_IN = mat3x3f(
  vec3f(0.59719, 0.07600, 0.02840),
  vec3f(0.35458, 0.90834, 0.13383),
  vec3f(0.04823, 0.01566, 0.83777)
);
const ACES_OUT = mat3x3f(
  vec3f(1.60475, -0.10208, -0.00327),
  vec3f(-0.53108, 1.10813, -0.07276),
  vec3f(-0.07367, -0.00605, 1.07602)
);

fn acesFitted(color: vec3f) -> vec3f {
  let v = ACES_IN * color;
  let a = v * (v + 0.0245786) - 0.000090537;
  let b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(ACES_OUT * (a / b), vec3f(0.0), vec3f(1.0));
}

#define CUSTOM_FRAGMENT_DEFINITIONS
@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  let base = textureSampleLevel(textureSampler, textureSamplerSampler, input.vUV, 0.0);
  if (uniforms.strength <= 0.0) {
    fragmentOutputs.color = base;
    return fragmentOutputs;
  }
  let layer = textureSampleLevel(readingLayer, readingLayerSampler, input.vUV, 0.0);
  let coverage = clamp(layer.a, 0.0, 1.0) * uniforms.strength;
  let linear = max(layer.rgb, vec3f(0.0)) / max(coverage, 1e-4);
  var rgb = acesFitted(linear * uniforms.exposure);
  rgb = pow(rgb, vec3f(1.0 / 2.2));
  let highContrast = rgb * rgb * (3.0 - 2.0 * rgb);
  rgb = mix(rgb, highContrast, uniforms.contrast - 1.0);
  let luma = dot(rgb, vec3f(0.2126, 0.7152, 0.0722));
  rgb = clamp(mix(vec3f(luma), rgb, uniforms.saturation) * uniforms.tint, vec3f(0.0), vec3f(1.0));
  fragmentOutputs.color = vec4f(mix(base.rgb, rgb, coverage), base.a);
}
`;

ShaderStore.ShadersStoreWGSL["readingOverlayPixelShader"] = COMPOSITE_SHADER;

/**
 * Letters and the sketchbook drawn apart from the world's post-processing.
 *
 * The world's chain (TAA jitter and history, FXAA, sharpen, chromatic
 * aberration, grain) is tuned for wood and thatch, and every pass softened
 * handwriting held 30 cm from the eye. While something is read, the paper and
 * the hands holding it render into their own multisampled layer through an
 * un-jittered camera, and that layer is tone mapped and laid over the
 * finished frame by the last post-process. While nothing is read the layer is
 * not drawn and the composite passes the frame through: it stays attached,
 * because attaching or detaching a camera pass rebuilds the chain's GPU
 * pipelines (a ~50 ms hitch each time the letter or the book came up or went down).
 */
export class ReadingOverlay {
  private readonly eye: FreeCamera;
  private readonly layer: RenderTargetTexture;
  private readonly composite: PostProcess;
  private readonly owned = new Set<AbstractMesh>();
  private readonly borrowed: { mesh: AbstractMesh; layerMask: number }[] = [];
  private readonly resizeObserver: Observer<AbstractEngine>;
  private readonly buildObserver: Observer<DefaultRenderingPipeline>;
  private active = false;
  /**
   * The render size while reading (see DynamicResolution.readingSize). The layer is
   * kept at it, not at the frame's size, so the boost never reallocates it mid-raise.
   */
  readingSize: (() => { width: number; height: number }) | null = null;

  constructor(
    private readonly scene: Scene,
    private readonly camera: Camera,
    private readonly main: DefaultRenderingPipeline,
  ) {
    const engine = scene.getEngine();
    this.eye = new FreeCamera("reading_eye", Vector3.Zero(), scene, false);
    this.eye.parent = camera;
    this.eye.inputs.clear();
    this.eye.layerMask = READING_LAYER;
    this.eye.minZ = 0.02;
    this.eye.maxZ = 4;

    this.layer = new RenderTargetTexture(
      "reading_layer",
      { width: engine.getRenderWidth(), height: engine.getRenderHeight() },
      scene,
      {
        generateMipMaps: false,
        type: Constants.TEXTURETYPE_HALF_FLOAT,
        samplingMode: Texture.BILINEAR_SAMPLINGMODE,
        samples: 4,
      },
    );
    this.layer.activeCamera = this.eye;
    this.layer.clearColor = new Color4(0, 0, 0, 0);
    this.layer.renderParticles = false;
    this.layer.renderSprites = false;
    this.layer.wrapU = this.layer.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.layer.renderList = [];
    // Like the mirrors: without this Babylon gives the layer a prepass target of its own,
    // rebuilding the scene's prepass under `eye` (no passes), which blacks out SSAO and fog.
    this.layer.noPrePassRenderer = true;

    this.composite = new PostProcess("readingOverlay", "readingOverlay", {
      uniforms: ["exposure", "contrast", "saturation", "tint", "strength"],
      samplers: ["readingLayer"],
      size: 1,
      camera: null,
      engine,
      textureType: Constants.TEXTURETYPE_UNSIGNED_BYTE,
      shaderLanguage: ShaderLanguage.WGSL,
    });
    this.composite.onApply = (effect) => {
      const ip = this.main.imageProcessing;
      const exposure = Math.min(
        READING_EXPOSURE.max,
        Math.max(READING_EXPOSURE.min, ip?.exposure ?? 1.5),
      );
      effect.setTexture("readingLayer", this.layer);
      effect.setFloat("exposure", exposure);
      effect.setFloat("contrast", 1.06);
      effect.setFloat("saturation", 0.84);
      effect.setFloat3("tint", 1.0, 0.985, 0.95);
      effect.setFloat("strength", this.active ? 1 : 0);
    };
    camera.attachPostProcess(this.composite);

    // Fitted only while something is read: the multisampled layer is large (~120 MB at
    // 1440p), and re-allocating it each time the reading boost changed the render size
    // stalled the GPU for a frame or more. Idle, it keeps the reading size it last had.
    this.resizeObserver = engine.onResizeObservable.add(() => {
      if (this.active) this.fitLayer();
    });
    // Rebuilding the pipeline (grain or aberration toggled by fear) re-appends its passes.
    this.buildObserver = main.onBuildObservable.add(() => this.keepCompositeLast());
  }

  /** Meshes that only ever show while being read (the letter, the sketchbook). */
  own(meshes: readonly AbstractMesh[]): void {
    for (const mesh of meshes) {
      this.owned.add(mesh);
      mesh.layerMask = READING_LAYER;
      if (this.active) this.layer.renderList?.push(mesh);
    }
  }

  get isActive(): boolean {
    return this.active;
  }

  /** Turns the overlay on while anything is read, and off (one pass-through blit) after. */
  setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    const targets = this.scene.customRenderTargets;
    if (active) {
      this.borrowForeground();
      this.fitLayer();
      if (!targets.includes(this.layer)) targets.push(this.layer);
      this.keepCompositeLast();
    } else {
      const index = targets.indexOf(this.layer);
      if (index >= 0) targets.splice(index, 1);
      this.returnForeground();
    }
  }

  /** Keeps the overlay camera's lens matched to the player's before each frame. */
  update(): void {
    // Checked every frame (cheap), so starting to read never has to re-attach it.
    this.keepCompositeLast();
    if (!this.active) return;
    this.eye.fov = this.camera.fov;
    this.eye.fovMode = this.camera.fovMode;
  }

  dispose(): void {
    this.setActive(false);
    this.camera.detachPostProcess(this.composite);
    this.scene.getEngine().onResizeObservable.remove(this.resizeObserver);
    this.buildObserver.remove();
    this.composite.dispose();
    this.layer.dispose();
    this.eye.dispose();
  }

  /** Hands and any foreground prop join the layer, so the paper never covers a thumb. */
  private borrowForeground(): void {
    const list: AbstractMesh[] = [...this.owned];
    for (const mesh of this.scene.meshes) {
      if (this.owned.has(mesh) || mesh.renderingGroupId !== FOREGROUND_GROUP) continue;
      this.borrowed.push({ mesh, layerMask: mesh.layerMask });
      mesh.layerMask = READING_LAYER;
      list.push(mesh);
    }
    this.layer.renderList = list;
  }

  private returnForeground(): void {
    for (const { mesh, layerMask } of this.borrowed)
      if (!mesh.isDisposed()) mesh.layerMask = layerMask;
    this.borrowed.length = 0;
    this.layer.renderList = [];
  }

  private fitLayer(): void {
    const engine = this.scene.getEngine();
    const { width, height } = this.readingSize?.() ?? {
      width: engine.getRenderWidth(),
      height: engine.getRenderHeight(),
    };
    const size = this.layer.getSize();
    if (width > 0 && height > 0 && (size.width !== width || size.height !== height))
      this.layer.resize({ width, height });
  }

  /** The composite must be the very last pass, after the grade, grain and vignette. */
  private keepCompositeLast(): void {
    const passes = (this.camera as Camera & { _postProcesses: (PostProcess | null)[] })
      ._postProcesses;
    let last = passes.length - 1;
    while (last >= 0 && !passes[last]) last--;
    if (passes[last] === this.composite) return;
    this.camera.detachPostProcess(this.composite);
    this.camera.attachPostProcess(this.composite);
  }
}
