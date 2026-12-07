import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";
import type { WebGPUCacheBindGroups } from "@babylonjs/core/Engines/WebGPU/webgpuCacheBindGroups";
import type { WebGPUPipelineContext } from "@babylonjs/core/Engines/WebGPU/webgpuPipelineContext";
// Tree-shaken imports leave out WebGPU engine features (multiple render targets
// for the pre-pass, cube render targets for point-light shadows, timestamp
// queries for GPU timing, raw and dynamic textures). Load them all once here.
import "@babylonjs/core/Engines/WebGPU/Extensions";

/**
 * Creates the WebGPU engine. The game requires WebGPU (no WebGL2 fallback);
 * returns null when it is unavailable so the caller can show the requirements page.
 *
 * Canvas multisampling is always disabled: every frame reaches the swapchain as
 * a single full-screen post-process quad (FXAA and TAA smooth geometry earlier),
 * so a 4× MSAA canvas target only wastes VRAM and resolve bandwidth on both
 * desktop and handheld GPUs.
 */
export async function createEngine(
  canvas: HTMLCanvasElement,
  { handheld: _handheld = false }: { handheld?: boolean } = {},
): Promise<WebGPUEngine | null> {
  if (!(await WebGPUEngine.IsSupportedAsync)) return null;

  const engine = new WebGPUEngine(canvas, {
    antialias: false,
    adaptToDeviceRatio: true,
    powerPreference: "high-performance",
    // High-end target: request every adapter feature (timestamp queries for GPU
    // timing, float32 filtering, BC/ASTC texture compression) and the full limits.
    enableAllFeatures: true,
    setMaximumLimits: true,
  });
  await engine.initAsync();
  repairHalfBuiltBindGroups(engine);
  repairMissingVertexAttributes(engine);

  window.addEventListener("resize", () => engine.resize());
  return engine;
}

/**
 * Appends any vertex input attribute declared by the compiled WGSL shader
 * (`availableAttributes`) that the material forgot to list in `attributesNames`,
 * in ascending shader-location order so consecutive attributes sharing a GPU
 * buffer (e.g. `previousWorld0..3`) merge into one `GPUVertexBufferLayout`.
 */
export function appendMissingShaderAttributes(
  attributesNames: string[],
  availableAttributes: Readonly<Record<string, number>> | undefined,
): void {
  if (!availableAttributes) return;
  const present = new Set(attributesNames);
  const missing: [string, number][] = [];
  for (const [name, location] of Object.entries(availableAttributes)) {
    if (typeof location === "number" && location >= 0 && !present.has(name)) {
      missing.push([name, location]);
    }
  }
  if (!missing.length) return;
  missing.sort((a, b) => a[1] - b[1]);
  for (const [name] of missing) attributesNames.push(name);
}

/**
 * Babylon 9.31's `PrepareAttributesForInstances` checks only `PREPASS_VELOCITY`,
 * omitting `PREPASS_VELOCITY_LINEAR` (which `TAARenderingPipeline.reprojectHistory`
 * enables). Meanwhile `instancesDeclaration` / `instancesVertex` WGSL shaders check
 * both defines and emit `@location(N) previousWorld0..3` into `VertexInputs`.
 * Because `WebGPUPipelineContext._fillEffectInformation` only looks up attributes
 * listed in `attributesNames`, `WebGPUCacheRenderPipeline` builds a `VertexState`
 * missing `previousWorld0..3`, causing WebGPU `CreateRenderPipeline` validation to
 * fail and drop the entire frame (blank black screen) whenever any instanced or
 * thin-instanced mesh enters the camera frustum.
 */
function repairMissingVertexAttributes(engine: WebGPUEngine): void {
  const createPipelineContext = engine.createPipelineContext.bind(engine);
  engine.createPipelineContext = (shaderProcessingContext) => {
    const context = createPipelineContext(shaderProcessingContext);
    const gpuContext = context as WebGPUPipelineContext;
    const fill = gpuContext._fillEffectInformation?.bind(gpuContext);
    if (fill) {
      gpuContext._fillEffectInformation = (
        effect,
        uniformBuffersNames,
        uniformsNames,
        uniforms,
        samplerList,
        samplers,
        attributesNames,
        attributes,
      ) => {
        appendMissingShaderAttributes(
          attributesNames,
          gpuContext.shaderProcessingContext?.availableAttributes,
        );
        fill(
          effect,
          uniformBuffersNames,
          uniformsNames,
          uniforms,
          samplerList,
          samplers,
          attributesNames,
          attributes,
        );
      };
    }
    return context;
  };
}

/**
 * Babylon 9.31 puts a new bind-group array in its cache, and on the draw,
 * before filling it. If createBindGroup throws part-way (a texture the effect
 * didn't bind), the half-filled array stays cached and every later draw with
 * the same bindings reuses it: no exception, but a GPU validation error that
 * drops the whole frame, every frame, for good. runRenderLoop survives the
 * throw itself; this rebuilds the half-filled entry the next time it is used.
 */
function repairHalfBuiltBindGroups(engine: WebGPUEngine): void {
  const cache = (engine as unknown as { _cacheBindGroups?: WebGPUCacheBindGroups })
    ._cacheBindGroups;
  if (!cache) {
    console.warn("[render] WebGPU engine internals changed: recheck repairHalfBuiltBindGroups");
    return;
  }
  const origGetBindGroups = cache.getBindGroups.bind(cache);
  const halfBuilt = new WeakSet<GPUBindGroup[]>();
  let hasAnyHalfBuilt = false;
  cache.getBindGroups = function (pipelineContext, drawContext, materialContext) {
    try {
      const bindGroups = origGetBindGroups(pipelineContext, drawContext, materialContext);
      if (!hasAnyHalfBuilt || !halfBuilt.has(bindGroups)) return bindGroups;
      // The cache handed back an entry a throw left half-filled. The cache is
      // keyed by bindings, so the entry can't be removed: build the bind groups
      // again outside the cache, then fill the cached array in place.
      const disabled = this.disabled;
      this.disabled = true;
      let rebuilt: GPUBindGroup[];
      try {
        rebuilt = origGetBindGroups(pipelineContext, drawContext, materialContext);
      } finally {
        this.disabled = disabled;
      }
      bindGroups.splice(0, bindGroups.length, ...rebuilt);
      halfBuilt.delete(bindGroups);
      drawContext.bindGroups = bindGroups;
      return bindGroups;
    } catch (error) {
      // The draw holds the half-filled array too: remember it, and make the
      // draw look its bind groups up again next time instead of reusing it.
      if (drawContext.bindGroups) {
        halfBuilt.add(drawContext.bindGroups);
        hasAnyHalfBuilt = true;
      }
      materialContext.isDirty = true;
      throw error;
    }
  };
}
