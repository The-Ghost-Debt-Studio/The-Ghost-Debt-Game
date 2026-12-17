import { Constants } from "@babylonjs/core/Engines/constants";
import { ShaderStore } from "@babylonjs/core/Engines/shaderStore";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { PostProcess } from "@babylonjs/core/PostProcesses/postProcess";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { Scene } from "@babylonjs/core/scene";

/**
 * How the eye sees in the dark (Art Bible 4, the darkness rule), applied to the lit
 * scene in linear light, before exposure and tone mapping.
 *
 * Below a few lux the cones give up and the rods take over (mesopic, then scotopic
 * vision), and that changes the image in three ways the game reproduces:
 *
 * - **Colour drains away.** Rods have one pigment: dim places turn grey, with the
 *   faint cold cast the brain gives moonlit scenes. Lamp-lit things keep their colour.
 * - **Reds go dark, blue-greens stay (the Purkinje shift).** Rods peak near 507 nm and
 *   are nearly blind to red, so a red cloth sinks into the dark while leaves hold.
 * - **Detail and certainty go.** Rods pool many cells per nerve: the dark is softer,
 *   and it "boils" faintly, because so few photons arrive.
 *
 * Bright pixels pass through untouched, so daylight, dawn and the lamp's own pool look
 * exactly as before; the effect only grows where the light is genuinely low.
 */
const SHADER = `
varying vUV: vec2f;
var textureSamplerSampler: sampler;
var textureSampler: texture_2d<f32>;
uniform exposure: f32;
uniform adapted: f32;
uniform strength: f32;
uniform texel: vec2f;
uniform blur: f32;
uniform noise: f32;
uniform frame: f32;
uniform rodTint: vec3f;
uniform mesopic: vec2f;

const PHOTOPIC = vec3f(0.2126, 0.7152, 0.0722);
// Rod sensitivity (CIE V'(lambda)) folded onto linear sRGB primaries, normalised so that
// white is 1: almost nothing from red, most from green and blue.
const SCOTOPIC = vec3f(0.04, 0.53, 0.43);

fn hash(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

fn tap(uv: vec2f) -> vec3f {
  return max(textureSampleLevel(textureSampler, textureSamplerSampler, uv, 0.0).rgb, vec3f(0.0));
}

#define CUSTOM_FRAGMENT_DEFINITIONS
@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
  let base = textureSampleLevel(textureSampler, textureSamplerSampler, input.vUV, 0.0);
  if (uniforms.strength <= 0.0) {
    fragmentOutputs.color = base;
    return fragmentOutputs;
  }
  let sharp = max(base.rgb, vec3f(0.0));

  // The rods' pooled, softer image: a small tent around the pixel.
  let o = uniforms.texel * uniforms.blur;
  let edge = tap(input.vUV + vec2f(o.x, 0.0)) + tap(input.vUV - vec2f(o.x, 0.0))
    + tap(input.vUV + vec2f(0.0, o.y)) + tap(input.vUV - vec2f(0.0, o.y));
  let corner = tap(input.vUV + o) + tap(input.vUV - o)
    + tap(input.vUV + vec2f(o.x, -o.y)) + tap(input.vUV + vec2f(-o.x, o.y));
  let soft = sharp * 0.25 + edge * 0.125 + corner * 0.0625;

  // Where the light lands on the cone-to-rod ramp, in stops of what the eye is shown.
  let shown = max(dot(soft, PHOTOPIC) * uniforms.exposure, 1e-6);
  let lo = log2(uniforms.mesopic.x);
  let hi = log2(uniforms.mesopic.y);
  let cones = smoothstep(0.0, 1.0, clamp((log2(shown) - lo) / (hi - lo), 0.0, 1.0));
  // Dim light is colourless whatever the eye has adapted to; full adaptation completes it.
  let rods = (1.0 - cones) * mix(0.6, 1.0, uniforms.adapted) * uniforms.strength;

  // How deep into rod vision this pixel is: detail and certainty go last, in the deepest dark.
  let dark = 1.0 - smoothstep(0.0, 1.0, clamp((log2(shown) - lo) / (hi - lo) + 0.35, 0.0, 1.0));

  // The rod image: a single channel, softer than the cones' only where it is darkest,
  // with a cold cast. (The tint carries the eye's gain: it adapts to the rods' level.)
  let rodLum = dot(mix(sharp, soft, 0.45 * dark), SCOTOPIC);
  var rodColor = uniforms.rodTint * rodLum;

  // Photon noise: few quanta arrive, so the darkest places shimmer a little.
  let cell = floor(input.vUV / uniforms.texel);
  let n = hash(cell + vec2f(uniforms.frame * 17.0, uniforms.frame * 7.0))
    + hash(cell.yx + vec2f(uniforms.frame * 5.0, 3.0)) - 1.0;
  rodColor = rodColor * (1.0 + n * uniforms.noise * dark)
    + uniforms.rodTint * (n * uniforms.noise * 0.0035 * dark / max(uniforms.exposure, 0.1));

  fragmentOutputs.color = vec4f(mix(sharp, max(rodColor, vec3f(0.0)), rods), base.a);
  return fragmentOutputs;
}
`;

ShaderStore.ShadersStoreWGSL["darkVisionPixelShader"] = SHADER;

/** The settings of the eye's dark vision; Atmosphere moves the live ones every frame. */
export const DARK_VISION = {
  /** Exposed luminance where the cones begin to fail, and where they see fully. */
  mesopic: [0.006, 0.14] as [number, number],
  /** Cold cast of rod vision (linear RGB, about unit luminance). */
  rodTint: [0.86, 0.96, 1.16] as [number, number, number],
  /**
   * The eye's gain on the rod image. Rods see warm wood and earth darker than cones do
   * (the Purkinje shift). Left at 1 so that darkening stays: a gain to make up for it
   * lit the village enough to cross without the lamp.
   */
  gain: 1,
  /** Rods' lost acuity, in pixels at 1080p. */
  blur: 1.15,
  /** Photon noise in the deepest dark (0 with film grain switched off). */
  noise: 0.22,
};

export class DarkVision {
  readonly pass: PostProcess;
  /** Exposure the frame is shown at. */
  exposure = 1.5;
  /** How far the eyes have adapted to the dark (0 at the lamp, 1 at the cap). */
  adapted = 0;
  /** Overall weight, for scenes that must keep full colour (0 to 1). */
  strength = 1;
  /** Photon noise; Atmosphere turns it off with the grain setting. */
  noise = DARK_VISION.noise;
  private frame = 0;

  constructor(scene: Scene, camera: Camera) {
    const engine = scene.getEngine();
    this.pass = new PostProcess("darkVision", "darkVision", {
      uniforms: [
        "exposure",
        "adapted",
        "strength",
        "texel",
        "blur",
        "noise",
        "frame",
        "rodTint",
        "mesopic",
      ],
      size: 1,
      camera,
      engine,
      // Still scene-referred light: tone mapping comes after.
      textureType: Constants.TEXTURETYPE_HALF_FLOAT,
      shaderLanguage: ShaderLanguage.WGSL,
    });
    this.pass.onApply = (effect) => {
      const w = Math.max(1, this.pass.width);
      const h = Math.max(1, this.pass.height);
      // The noise changes every other frame: at 60 fps a fresh pattern each frame reads as fizz.
      this.frame = (this.frame + 1) % 7200;
      effect.setFloat("exposure", this.exposure);
      effect.setFloat("adapted", Math.min(1, Math.max(0, this.adapted)));
      effect.setFloat("strength", Math.min(1, Math.max(0, this.strength)));
      effect.setFloat2("texel", 1 / w, 1 / h);
      effect.setFloat("blur", DARK_VISION.blur * Math.max(0.75, h / 1080));
      effect.setFloat("noise", this.noise);
      effect.setFloat("frame", Math.floor(this.frame / 2));
      const [tr, tg, tb] = DARK_VISION.rodTint;
      const gain = DARK_VISION.gain;
      effect.setFloat3("rodTint", tr * gain, tg * gain, tb * gain);
      effect.setFloat2("mesopic", ...DARK_VISION.mesopic);
    };
  }

  dispose(camera: Camera): void {
    this.pass.dispose(camera);
  }
}
