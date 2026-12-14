import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Matrix, Vector2 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { BlurPostProcess } from "@babylonjs/core/PostProcesses/blurPostProcess";
import { PostProcess } from "@babylonjs/core/PostProcesses/postProcess";
import type { Scene } from "@babylonjs/core/scene";

/** Only a lamp sees what is on this layer: never Sora (her camera's mask is 0x0FFFFFFF). */
export const LAMP_ONLY = 0x10000000;

/**
 * Dual-zone kerosene-flame optical shader:
 * - Combines a detailed inner umbra core (keeping hair strands, fingers, and shears legible)
 *   with a wide, velvety physical penumbra halo that expands dynamically as the figure looms.
 * - Lifts pure #000000 black to a realistic warm/cool room ambient fill so the wooden wall
 *   planks and grain show organically through the shadow (never a flat cartoon ink cutout).
 * - Adds subtle convective kerosene-chimney heat shimmer and radial glass vignette falloff.
 */
const OPTICAL_GLSL = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform float time;
uniform float penumbra;
uniform float ambientFloor;

void main(void) {
  float wave = sin(vUV.y * 28.0 - time * 6.5) * 0.00052 * penumbra
             + cos(vUV.y * 15.0 - time * 3.8) * 0.00028 * penumbra;
  vec2 uv = clamp(vUV + vec2(wave, 0.0), vec2(0.002), vec2(0.998));

  float core = texture2D(textureSampler, uv).r;
  float r = 0.0046 * penumbra;
  float r2 = r * 0.7071;
  float halo = (
    texture2D(textureSampler, clamp(uv + vec2( r,  0.0), vec2(0.002), vec2(0.998))).r +
    texture2D(textureSampler, clamp(uv + vec2(-r,  0.0), vec2(0.002), vec2(0.998))).r +
    texture2D(textureSampler, clamp(uv + vec2(0.0,  r ), vec2(0.002), vec2(0.998))).r +
    texture2D(textureSampler, clamp(uv + vec2(0.0, -r ), vec2(0.002), vec2(0.998))).r +
    texture2D(textureSampler, clamp(uv + vec2( r2,  r2), vec2(0.002), vec2(0.998))).r +
    texture2D(textureSampler, clamp(uv + vec2(-r2,  r2), vec2(0.002), vec2(0.998))).r +
    texture2D(textureSampler, clamp(uv + vec2( r2, -r2), vec2(0.002), vec2(0.998))).r +
    texture2D(textureSampler, clamp(uv + vec2(-r2, -r2), vec2(0.002), vec2(0.998))).r
  ) * 0.125;

  float blend = clamp(0.42 + 0.18 * (penumbra - 1.0), 0.42, 0.72);
  float shadow = mix(core, halo, blend);
  shadow = smoothstep(0.04, 0.96, shadow);

  // Realistic room bounce fill inside the umbra + subtle cool-shadow / warm-flame color split.
  float lit = mix(ambientFloor, 1.0, shadow);
  vec3 tint = mix(vec3(0.80, 0.85, 0.95), vec3(1.0, 0.98, 0.93), shadow);

  // Organic kerosene-chimney radial falloff (replaces hard projector rectangle borders).
  vec2 centered = (vUV - 0.5) * vec2(1.88, 2.02);
  float dist = length(centered);
  float vignette = 1.0 - smoothstep(0.42, 1.04, dist);
  float chimney = 0.85 + 0.15 * (1.0 - smoothstep(0.0, 0.9, abs(vUV.y - 0.48) * 2.0));

  vec3 col = tint * (lit * vignette * chimney);
  gl_FragColor = vec4(col, 1.0);
}
`;

const OPTICAL_WGSL = `
varying vUV: vec2f;
var textureSamplerSampler: sampler;
var textureSampler: texture_2d<f32>;
uniform time: f32;
uniform penumbra: f32;
uniform ambientFloor: f32;

fn sampleShadow(p: vec2f) -> f32 {
  let c = clamp(p, vec2f(0.002), vec2f(0.998));
  return textureSampleLevel(textureSampler, textureSamplerSampler, c, 0.0).r;
}

#define CUSTOM_FRAGMENT_DEFINITIONS
@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  let uv0 = input.vUV;
  let pen = uniforms.penumbra;
  let wave = sin(uv0.y * 28.0 - uniforms.time * 6.5) * 0.00052 * pen
           + cos(uv0.y * 15.0 - uniforms.time * 3.8) * 0.00028 * pen;
  let uv = clamp(uv0 + vec2f(wave, 0.0), vec2f(0.002), vec2f(0.998));

  let core = sampleShadow(uv);
  let r = 0.0046 * pen;
  let r2 = r * 0.7071;
  let halo = (
    sampleShadow(uv + vec2f( r,  0.0)) +
    sampleShadow(uv + vec2f(-r,  0.0)) +
    sampleShadow(uv + vec2f(0.0,  r )) +
    sampleShadow(uv + vec2f(0.0, -r )) +
    sampleShadow(uv + vec2f( r2,  r2)) +
    sampleShadow(uv + vec2f(-r2,  r2)) +
    sampleShadow(uv + vec2f( r2, -r2)) +
    sampleShadow(uv + vec2f(-r2, -r2))
  ) * 0.125;

  let blend = clamp(0.42 + 0.18 * (pen - 1.0), 0.42, 0.72);
  let raw = mix(core, halo, blend);
  let shadow = smoothstep(0.04, 0.96, raw);

  // Realistic room bounce fill inside the umbra + subtle cool-shadow / warm-flame color split.
  let lit = mix(uniforms.ambientFloor, 1.0, shadow);
  let tint = mix(vec3f(0.80, 0.85, 0.95), vec3f(1.0, 0.98, 0.93), shadow);

  // Organic kerosene-chimney radial falloff (replaces hard projector rectangle borders).
  let centered = (uv0 - vec2f(0.5)) * vec2f(1.88, 2.02);
  let dist = length(centered);
  let vignette = 1.0 - smoothstep(0.42, 1.04, dist);
  let chimney = 0.85 + 0.15 * (1.0 - smoothstep(0.0, 0.9, abs(uv0.y - 0.48) * 2.0));

  let col = tint * (lit * vignette * chimney);
  fragmentOutputs.color = vec4f(col, 1.0);
}
`;

ShaderStore.ShadersStore["shadowOpticalFragmentShader"] = OPTICAL_GLSL;
ShaderStore.ShadersStoreWGSL["shadowOpticalPixelShader"] = OPTICAL_WGSL;

/** Flat black, both sides: how anything looks from behind its own shadow. */
export function inkOf(scene: Scene): StandardMaterial {
  const ready = scene.getMaterialByName("M_shadow_ink");
  if (ready instanceof StandardMaterial) return ready;
  const ink = new StandardMaterial("M_shadow_ink", scene);
  ink.disableLighting = true;
  ink.emissiveColor = Color3.Black();
  ink.diffuseColor = Color3.Black();
  ink.specularColor = Color3.Black();
  ink.backFaceCulling = false;
  ink.fogEnabled = false;
  return ink;
}

interface View {
  at: Vector3;
  towards: Vector3;
  /** The whole angle it takes in (radians). */
  angle: number;
}

export interface ThrowOptions {
  /** The lamp whose light falls on the wall. */
  lamp: View & { range: number; colour: Color3; exponent?: number };
  /** Where the shadow is drawn from: the lamp itself, unless the light comes through from behind. */
  eye?: View;
  /** What the light falls on. */
  onto: readonly AbstractMesh[];
  /** What stands in it. */
  casts: readonly AbstractMesh[];
  nearest: number;
  farthest: number;
  /** How soft its edges are, in texels. */
  soft: number;
  /** Ambient fill inside the shadow core (0 = pure digital black, 0.11 = realistic wood bounce). */
  ambientFloor?: number;
  /** Through a blind: seen from the other side, left is right. */
  mirrored?: boolean;
}

const SIZE = 2048;
const FLIPPED = false;

/**
 * A real kerosene lamp's physical shadow, of things that are there and of someone who is not.
 * Renders the 1,500-strand silhouette + chair into a 2048px multisampled RTT, passes it through
 * a dual-zone umbra/penumbra + chimney vignette + heat-shimmer optical shader, and projects it
 * onto the wooden wall through a soft-falloff spotlight (`projectionTexture`).
 */
export class ShadowThrow {
  readonly light: SpotLight;
  private readonly picture: RenderTargetTexture;
  private readonly camera: FreeCamera;
  private readonly baseLightAt: Vector3;
  private readonly baseEyeAt: Vector3;
  private readonly baseTarget: Vector3;
  private readonly ambientFloor: number;
  private opticalTime = 0;
  private opticalPenumbra = 1;
  private moving = false;

  constructor(
    private readonly scene: Scene,
    name: string,
    options: ThrowOptions,
  ) {
    const { lamp, eye = lamp } = options;
    this.baseLightAt = lamp.at.clone();
    this.baseEyeAt = eye.at.clone();
    this.baseTarget = eye.towards.clone();
    this.ambientFloor = options.ambientFloor ?? 0.11;
    const active = scene.activeCamera;
    this.camera = new FreeCamera(`${name}_eye`, eye.at.clone(), scene, false);
    scene.activeCamera = active;
    this.camera.setTarget(eye.towards.clone());
    this.camera.fov = eye.angle;
    this.camera.minZ = options.nearest;
    this.camera.maxZ = options.farthest;
    this.camera.layerMask = 0xffffffff;
    // The spotlight reads its picture from the bottom up; and from behind, left is right.
    const turned = Matrix.Scaling(options.mirrored ? -1 : 1, FLIPPED ? -1 : 1, 1);
    this.camera.freezeProjectionMatrix(
      Matrix.PerspectiveFovLH(
        eye.angle,
        1,
        options.nearest,
        options.farthest,
        scene.getEngine().isNDCHalfZRange,
      ).multiply(turned),
    );

    const engine = scene.getEngine();
    const picture = new RenderTargetTexture(`T_${name}`, SIZE, scene, { samples: 4 });
    picture.activeCamera = this.camera;
    // Only black on white: not the occlusion and motion buffers the main view fills.
    picture.noPrePassRenderer = true;
    picture.renderParticles = false;
    picture.clearColor = new Color4(1, 1, 1, 1);
    picture.wrapU = picture.wrapV = Texture.CLAMP_ADDRESSMODE;
    picture.renderList = [...options.casts];
    picture.setMaterialForRendering([...options.casts], inkOf(scene));
    if (options.soft > 0) {
      for (const [axis, x, y] of [
        ["x", 1, 0],
        ["y", 0, 1],
      ] as const)
        picture.addPostProcess(
          new BlurPostProcess(
            `${name}_soft_${axis}`,
            new Vector2(x, y),
            options.soft,
            1,
            null,
            Texture.BILINEAR_SAMPLINGMODE,
            engine,
          ),
        );
    }
    const optical = new PostProcess(`${name}_optical`, "shadowOptical", {
      uniforms: ["time", "penumbra", "ambientFloor"],
      size: 1,
      camera: null,
      samplingMode: Texture.BILINEAR_SAMPLINGMODE,
      engine,
      shaderLanguage: engine.isWebGPU ? ShaderLanguage.WGSL : ShaderLanguage.GLSL,
    });
    optical.onApply = (effect) => {
      effect.setFloat("time", this.opticalTime);
      effect.setFloat("penumbra", this.opticalPenumbra);
      effect.setFloat("ambientFloor", this.ambientFloor);
    };
    picture.addPostProcess(optical);

    this.picture = picture;
    scene.customRenderTargets.push(picture);

    const light = new SpotLight(
      name,
      lamp.at.clone(),
      lamp.towards.subtract(lamp.at).normalize(),
      lamp.angle,
      lamp.exponent ?? 2.2,
      scene,
    );
    light.diffuse = lamp.colour.clone();
    light.specular = lamp.colour.scale(0.24);
    light.range = lamp.range;
    light.intensity = 0;
    light.shadowEnabled = false;
    // After the village's own lamps (2) and before what is merely near (VillageLights).
    light.renderPriority = 1.6;
    light.projectionTexture = picture;
    light.projectionTextureLightNear = 0.1;
    light.projectionTextureLightFar = lamp.range;
    light.includedOnlyMeshes = [...options.onto];
    this.light = light;
    this.still();
  }

  /** Updates convective heat-shimmer clock and dynamic optical penumbra width (1 = chair, ~2.4 = loom). */
  setOptical(time: number, penumbra: number): void {
    this.opticalTime = time;
    this.opticalPenumbra = Math.max(0.7, Math.min(3.0, penumbra));
  }

  /** Moves the lamp and shadow camera slightly (e.g. a real kerosene flame trembling in a draft). */
  sway(offset: Vector3): void {
    this.baseLightAt.addToRef(offset, this.light.position);
    this.baseEyeAt.addToRef(offset, this.camera.position);
    this.camera.setTarget(this.baseTarget);
    this.baseTarget.subtractToRef(this.light.position, this.light.direction);
    this.light.direction.normalize();
  }

  /** Someone moves in the light: it is drawn anew every frame. */
  move(): void {
    if (this.moving) return;
    this.moving = true;
    this.picture.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME;
  }

  /** Nobody does: drawn once more as it stands, and kept. */
  still(): void {
    this.moving = false;
    this.picture.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
    this.picture.resetRefreshCounter();
  }

  /** Adds someone to what stands in the light. */
  admit(mesh: AbstractMesh): void {
    this.picture.renderList?.push(mesh);
    this.picture.setMaterialForRendering(mesh, inkOf(this.scene));
  }

  dispose(): void {
    const i = this.scene.customRenderTargets.indexOf(this.picture);
    if (i >= 0) this.scene.customRenderTargets.splice(i, 1);
    this.light.dispose();
    this.picture.dispose();
    this.camera.dispose();
  }
}
