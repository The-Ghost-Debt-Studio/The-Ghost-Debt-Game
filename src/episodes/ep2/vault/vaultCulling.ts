import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Scene } from "@babylonjs/core/scene";
import type { QualityName } from "@/render/qualityPresets";
import type { FormFactor } from "@/render/DeviceProfile";

/**
 * What the scripture-house scene leaves undrawn. Looking across the stupa yard
 * used to draw 3.4M triangles: the memory clearing 70 m east (a separate place
 * the player is only ever teleported to), ground cover far past what the lamp
 * and night sight reach, and the house's scanned furniture seen through walls.
 * The batches are grouped by these regions when the area loads (`vaultGroup`),
 * so each can be hidden whole.
 */

/** Chea's memory clearing lies east of this x; everything else is the pagoda grounds. */
export const MEMORY_EAST = 50;

const HOUSE = { minX: -6.5, maxX: 6.5, minZ: -39, maxZ: -20.5, maxY: 4.3 };
const TREES = /^M_flora_(forest_|sugar_palm|bamboo|banana_clump|dead_tree)/;
const PLANTS = /^M_flora_/;
/** Small pieces that are part of a building or path, which must stay at any distance. */
const BUILT =
  /tile|brick|laterite|plaster|teak|floor|stone|lacquer|lime|shutter|gilt|stupa_|wall|roof/i;
const SMALL_RADIUS = 0.35;
/** Lamps keep their bodies at any distance: their flames are drawn apart and would float. */
const LIT = /lantern|lamp|diya|candle|wick|wax/i;

/** Distances in metres from a batch's near edge, by quality preset. */
const TREE_DISTANCE: Record<QualityName, number> = { low: 48, medium: 58, high: 76, ultra: 96 };
const COVER_DISTANCE: Record<QualityName, number> = { low: 22, medium: 28, high: 36, ultra: 44 };
const SMALL_DISTANCE: Record<QualityName, number> = { low: 16, medium: 20, high: 26, ultra: 32 };
const INTERIOR_DISTANCE: Record<QualityName, number> = { low: 16, medium: 18, high: 22, ultra: 26 };

/** The batch group for an area mesh before it is merged: its region, and whether it is small clutter. */
export function vaultGroup(mesh: Mesh): string {
  mesh.computeWorldMatrix(true);
  const sphere = mesh.getBoundingInfo().boundingSphere;
  const c = sphere.centerWorld;
  const material = mesh.material?.name ?? "";
  if (c.x > MEMORY_EAST) return "mem";
  if (LIT.test(material) || LIT.test(mesh.name)) return "";
  if (
    !material.startsWith("M_") &&
    c.x > HOUSE.minX &&
    c.x < HOUSE.maxX &&
    c.z > HOUSE.minZ &&
    c.z < HOUSE.maxZ &&
    c.y < HOUSE.maxY
  )
    return "in";
  if (!PLANTS.test(material) && !BUILT.test(material) && sphere.radiusWorld <= SMALL_RADIUS)
    return "small";
  return "";
}

export class VaultCulling {
  private readonly memory: AbstractMesh[] = [];
  private readonly grounds: AbstractMesh[] = [];
  private atMemory: boolean | null = null;
  private applied = false;

  constructor(
    private readonly scene: Scene,
    private readonly meshes: readonly AbstractMesh[],
    private readonly quality: QualityName,
    private readonly form: FormFactor,
  ) {}

  /**
   * Adds the distance cut-offs once the moon's shadow map has drawn its one
   * static frame, so plants and props far from the start still cast shadows
   * when the player walks up to them.
   */
  start(): void {
    let after = -1;
    const wait = this.scene.onAfterRenderObservable.add(() => {
      const map = this.scene.lights
        .map((light) => light.getShadowGenerator()?.getShadowMap())
        .find((m) => m);
      if (map && map.refreshRate !== 0) return;
      if (after < 0) after = 0;
      if (++after < 3) return;
      wait.remove();
      this.apply();
    });
  }

  /** Shows only the region the player stands in (called every frame; cheap when nothing changes). */
  update(x: number): void {
    if (!this.applied) return;
    const atMemory = x > MEMORY_EAST;
    if (atMemory === this.atMemory) return;
    this.atMemory = atMemory;
    for (const mesh of this.memory) mesh.setEnabled(atMemory);
    for (const mesh of this.grounds) mesh.setEnabled(!atMemory);
  }

  private apply(): void {
    const scale = this.form === "phone" ? 0.7 : this.form === "tablet" ? 0.85 : 1;
    const trees = TREE_DISTANCE[this.quality] * scale;
    const cover = COVER_DISTANCE[this.quality] * scale;
    const small = SMALL_DISTANCE[this.quality] * scale;
    const inside = INTERIOR_DISTANCE[this.quality] * scale;
    let culled = 0;
    for (const mesh of this.meshes) {
      if (!(mesh instanceof Mesh) || !/^batch_/.test(mesh.name) || mesh.isDisposed()) continue;
      const group = (mesh.metadata as { batchGroup?: string } | null)?.batchGroup ?? "";
      if (group === "mem") this.memory.push(mesh);
      else this.grounds.push(mesh);
      mesh.computeWorldMatrix(true);
      mesh.freezeWorldMatrix();
      if (mesh.hasLODLevels) continue;
      const material = mesh.material?.name ?? "";
      const radius = mesh.getBoundingInfo().boundingSphere.radiusWorld;
      const cutoff =
        group === "in"
          ? inside
          : group === "small"
            ? small
            : TREES.test(material)
              ? trees
              : PLANTS.test(material)
                ? cover
                : null;
      if (cutoff === null) continue;
      // Babylon measures LOD from the batch's centre; add its radius to measure from the near edge.
      mesh.addLODLevel(cutoff + radius, null);
      culled++;
    }
    this.applied = true;
    console.info(
      `[vault] ${culled} batches drawn by distance (trees ${trees.toFixed(0)} m, cover ${cover.toFixed(0)} m, small ${small.toFixed(0)} m, inside ${inside.toFixed(0)} m)`,
    );
  }
}
