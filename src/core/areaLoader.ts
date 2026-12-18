import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import type { Node } from "@babylonjs/core/node";
import { mergeStaticMeshes } from "@/render/staticBatcher";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Scene } from "@babylonjs/core/scene";
import { registerBuiltInLoaders } from "@babylonjs/loaders/dynamic";
import type { GLTFLoaderAnimationStartMode } from "@babylonjs/loaders/glTF/glTFFileLoader.pure";
import { fetchCachedAsset } from "./assetCache";
import { keepGltfNodes } from "./glbSubset";
import { buildLevel, type Level } from "./levelBuilder";

let loadersRegistered = false;

/**
 * glTF loader options that start no animation on load (GLTFLoaderAnimationStartMode.NONE,
 * typed only so the loader stays out of the main bundle). A figure clones the clips it
 * plays; a clip left running on a container's detached nodes ticks every frame for nothing.
 */
export const NO_AUTO_ANIMATION = {
  gltf: { animationStartMode: 0 as GLTFLoaderAnimationStartMode.NONE },
};

export interface AreaLoadProgress {
  areaId: string;
  stage: "downloading" | "preparing";
  loaded: number;
  total: number | null;
  cached: boolean;
}

let progressListener: ((progress: AreaLoadProgress) => void) | null = null;

/** Registers a listener for area GLB download/preparation progress updates. */
export function setAreaLoadProgressListener(
  listener: ((progress: AreaLoadProgress) => void) | null,
): void {
  progressListener = listener;
}

/**
 * Fetches a `.glb` through browser Cache Storage and parses it into an AssetContainer. With
 * `keepNode`, only the nodes whose names pass it (and what hangs under them) are built.
 */
export async function loadCachedGlb(
  url: string,
  scene: Scene,
  areaId: string,
  keepNode?: (name: string) => boolean,
): Promise<AssetContainer> {
  if (!loadersRegistered) {
    registerBuiltInLoaders();
    loadersRegistered = true;
  }
  const bytes = await fetchCachedAsset(
    url,
    (progress) => progressListener?.({ areaId, stage: "downloading", ...progress }),
    { foreground: true },
  );
  progressListener?.({
    areaId,
    stage: "preparing",
    loaded: bytes.byteLength,
    total: bytes.byteLength,
    cached: false,
  });
  return LoadAssetContainerAsync(bytes, scene, {
    pluginExtension: ".glb",
    name: `${areaId}.glb`,
    pluginOptions: keepNode
      ? {
          gltf: {
            ...NO_AUTO_ANIMATION.gltf,
            onParsed: (data) => void keepGltfNodes(data.json, keepNode),
          },
        }
      : NO_AUTO_ANIMATION,
  });
}

export interface Area {
  id: string;
  container: AssetContainer;
  level: Level;
  dispose(): void;
}

/**
 * Loads an area's optimised .glb (`public/assets/<episode>/<id>.glb`), adds it
 * to the scene and builds its colliders, spawns and interactables from the
 * Blender names (Technical Design Document, sections 3 and 7).
 */
export interface AreaOptions {
  /** Nodes a script finds or moves (e.g. "window_glass", /^letter_/), kept out of batching. */
  keep?: (string | RegExp)[];
  /** Batching cell size in metres (default 3): larger for open areas with scattered props. */
  cellSize?: number;
  /** A larger cell size for meshes whose material name matches (scattered plants). */
  coarse?: { pattern: RegExp; cellSize: number };
  /** A cell size for other meshes that want one (checked after `coarse`). */
  cellSizeFor?: (mesh: Mesh) => number | undefined;
  /** Keeps meshes apart while batching, so a script can show or hide a whole group. */
  group?: (mesh: Mesh) => string;
  /** Batch in 2D (x, z) columns instead of 3D cubes. */
  planar?: boolean;
  /** Reads the loaded meshes before batching merges them (e.g. to copy plants as templates). */
  beforeBatch?: (container: AssetContainer) => void;
}

export async function loadArea(
  scene: Scene,
  episode: string,
  id: string,
  options: AreaOptions = {},
): Promise<Area> {
  const url = `${import.meta.env.BASE_URL}assets/${episode}/${id}.glb`;
  const container = await loadCachedGlb(url, scene, id);
  container.addAllToScene();
  dropTransmission(scene, container);
  realiseInstances(container);
  const level = buildLevel(scene, [...container.transformNodes, ...container.meshes]);
  for (const warning of level.warnings) console.warn(`[area ${id}] ${warning}`);
  options.beforeBatch?.(container);
  batchStatics(
    container,
    options.keep ?? [],
    options.cellSize ?? 3,
    options.coarse,
    options.group,
    options.cellSizeFor,
    options.planar,
  );
  return {
    id,
    container,
    level,
    dispose() {
      container.removeAllFromScene();
      container.dispose();
    },
  };
}

/**
 * Turns instanced meshes into ordinary meshes that share the original's
 * geometry. Identical objects arrive as instances (the asset pipeline merges
 * them, and Blender's linked duplicates do the same), and TAA's pre-pass
 * builds an invalid WebGPU pipeline for them (vertex slot 9 missing), which
 * renders the whole frame black (Phase 2 studio). Revisit with thin instances
 * if a crowded area needs instancing for speed.
 */
export function realiseInstances(container: AssetContainer): void {
  for (const instance of container.meshes.filter((m) => m instanceof InstancedMesh)) {
    const source = instance.sourceMesh;
    const mesh: Mesh = source.clone(instance.name, instance.parent, true);
    mesh.position.copyFrom(instance.position);
    if (instance.rotationQuaternion) mesh.rotationQuaternion = instance.rotationQuaternion.clone();
    else mesh.rotation.copyFrom(instance.rotation);
    mesh.scaling.copyFrom(instance.scaling);
    mesh.metadata = instance.metadata as unknown;
    mesh.isVisible = instance.isVisible;
    container.meshes.splice(container.meshes.indexOf(instance), 1, mesh);
    instance.dispose();
  }
}

/**
 * Some library models arrive with KHR_materials_transmission (Poly Haven's
 * Lantern_01, even on its brass). Babylon then re-renders every opaque mesh into
 * a texture each frame for the refraction: in the village 600 extra draws a
 * frame, 18 ms of CPU instead of 8. By lamplight, glass and brass look the same
 * without it, so refraction is turned off and the helper that rendered it goes.
 *
 * Call it after every load of such a model, at once: the helper also takes up any
 * translucent cloth in sight. Sora's own lamp brought it back unseen, and the house,
 * with the funeral canopy before it, ran at 22 fps instead of 45 (December 2026).
 */
export function dropTransmission(scene: Scene, container: AssetContainer): void {
  let found = false;
  for (const material of container.materials) {
    if (material instanceof PBRMaterial && material.subSurface.isRefractionEnabled) {
      material.subSurface.isRefractionEnabled = false;
      found = true;
    }
  }
  const internals = scene as unknown as {
    _transmissionHelper?: { dispose(): void; getOpaqueTarget(): BaseTexture | null };
  };
  const helper = internals._transmissionHelper;
  if (!found || !helper) return;
  // A material still holding the picture would go on having it rendered.
  const picture = helper.getOpaqueTarget();
  for (const material of scene.materials) {
    if (
      material instanceof PBRMaterial &&
      picture &&
      material.subSurface.refractionTexture === picture
    )
      material.subSurface.refractionTexture = null;
  }
  helper.dispose();
  internals._transmissionHelper = undefined;
}

/** Is this node, or one of its parents, something the game moves or uses? */
function isDynamic(node: Node, keep: readonly (string | RegExp)[]): boolean {
  for (let n: Node | null = node; n; n = n.parent) {
    const name = n.name;
    if (keep.some((k) => (typeof k === "string" ? k === name : k.test(name)))) return true;
    if (/^(interact|col|ladder|trigger|hide|spawn|marker)_/.test(name)) return true;
  }
  return false;
}

/**
 * Merges the area's static meshes by material in grid cells (S2: one draw call
 * per batch instead of one per object). The Phase 2 studio had 1,810 draw calls
 * from hundreds of small props and trim pieces; the village's scattered plants
 * and posts each sat alone in a 3 m cell (2,260 calls), so it uses 8 m cells.
 */
function batchStatics(
  container: AssetContainer,
  keep: readonly (string | RegExp)[],
  cellSize: number,
  coarse?: { pattern: RegExp; cellSize: number },
  group?: (mesh: Mesh) => string,
  cellSizeFor?: (mesh: Mesh) => number | undefined,
  planar?: boolean,
): void {
  const statics = container.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh && m.isVisible && m.getTotalVertices() > 0 && !isDynamic(m, keep),
  );
  const batches = mergeStaticMeshes(statics, {
    cellSize,
    cellSizeFor: (mesh) =>
      coarse && coarse.pattern.test(mesh.material?.name ?? "")
        ? coarse.cellSize
        : cellSizeFor?.(mesh),
    group,
    planar,
  });
  const merged = new Set(statics.filter((m) => m.isDisposed()));
  container.meshes = [
    ...container.meshes.filter((m) => !merged.has(m as Mesh)),
    ...batches.filter((b) => !container.meshes.includes(b)),
  ];
}
