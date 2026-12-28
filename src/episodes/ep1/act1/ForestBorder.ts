import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Material } from "@babylonjs/core/Materials/material";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import type { Node } from "@babylonjs/core/node";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsShapeBox, PhysicsShapeContainer } from "@babylonjs/core/Physics/v2/physicsShape";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";
import { mendFaces } from "@/render/mendFaces";
import type { QualityPreset } from "@/render/qualityPresets";
import { foliageKind } from "@/render/FoliageWind";
import { footOf, plantPhase, type PlantSite, type TreeVoice } from "@/render/plantHeights";
import {
  GROUND_TILE,
  GROW_FOREST,
  PLAY,
  ROAD_Z,
  TERRAIN,
  WATER_Y,
  borderHeight,
  inBund,
  layoutBorder,
  onOuterRoad,
  outside,
  type Card,
  type Layer,
  type Plant,
  type Species,
} from "../data/forestBorder";
import type { ForestPlant } from "../data/oldForest";
import { FENCE_GAP, forestDistance } from "../data/oldForestPath";
import { CARD_COLUMNS, CARD_ROWS, paintForestCards } from "@/render/forestCards";
import { layoutShopForestBackdrop } from "../data/shopForestBackdrop";

/** One material's geometry from a village plant, its foot at the origin. */
export interface Part {
  material: Material;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array | null;
  indices: Uint32Array;
  receiveShadows: boolean;
}

/** The scanned forest trees: cut down, their roots curl under and gape above the soil. */
export const ROOTED = /forest_(tree_gn|banyan)/;
/** How much deeper than their scanned foot they are set, so the soil closes on them (m). */
export const ROOT_DEPTH = 0.45;

/** A plant as it was grown: its geometry's copy and where it stands. */
export interface Grown {
  plant: ForestPlant;
  template: Template;
  y: number;
}

/** How a stand of plants is cut into cells, and how far off each layer is drawn (m). */
export type StandCells = Record<Layer, { size: number; lod: number }>;

export interface Template {
  name: string;
  parts: Part[];
  /** Local bounds: x/z extents and top, for logs and colliders. */
  size: Vector3;
}

/**
 * Village nodes copied as templates before batching merges them. The broadleaf
 * trees are the forest's own authored trees; each placement gets its own turn
 * and size, so no copy reads as a repeat. Foot points come from their colliders.
 */
const TEMPLATES: Record<Species, string[][]> = {
  broadleaf: [["tree_0"], ["tree_3"], ["tree_12"], ["tree_301"], ["tree_305"], ["tree_311"]],
  fig: [["banyan"]],
  young: [["tree_10"], ["tree_11"], ["tree_317"]],
  sugarPalm: [["palm_0"], ["palm_3"], ["palm_6"]],
  coconut: [["coco_0"], ["coco_3"]],
  bamboo: [["bamboo_0"], ["bamboo_3"], ["bamboo_7"]],
  banana: [["banana_1"], ["banana_5"], ["banana_13"]],
  dead: [["dead_3"], ["dead_6"]],
  pachira: ["a", "c", "d"].map((v) => [
    `pachira_aquatica_01_bark_${v}.001`,
    `pachira_aquatica_01_leaves_${v}.001`,
  ]),
  // (No shrub_02: its leggy stalks read as toys, the user, Nov 26, 2026.)
  shrub: [["shrub_03_a.001"], ["shrub_03_c.001"], ["shrub_03_d.001"]],
  fern: [["fern_02_a.001"], ["fern_02_b.001"], ["fern_02_c.001"], ["fern_02_d.001"]],
};
/**
 * The user's scanned plants (tools/areas/village_nature.py exports one of each as
 * `tpl_<scan>`, hidden): the forest within a few metres of the walls at full detail,
 * past them the lighter LOD. Where a file predates them the village's own trees serve.
 */
const SCANNED: Partial<Record<Species, { near: string; far: string }>> = {
  broadleaf: { near: "tpl_forest_tree_gn_lod1", far: "tpl_forest_tree_gn_lod2" },
  fig: { near: "tpl_forest_banyan_lod2", far: "tpl_forest_banyan_lod2" },
  young: { near: "tpl_forest_tree_gn_lod2", far: "tpl_forest_tree_gn_lod2" },
  sugarPalm: { near: "tpl_sugar_palm_lod1", far: "tpl_sugar_palm_lod2" },
  coconut: { near: "tpl_sugar_palm_lod1", far: "tpl_sugar_palm_lod2" },
  banana: { near: "tpl_banana_clump_lod1", far: "tpl_banana_clump_lod2" },
  // No leafless trees (the user, Nov 19): a "dead" plant is drawn as a living giant.
  dead: { near: "tpl_forest_tree_gn_lod1", far: "tpl_forest_tree_gn_lod2" },
};
/** Scanned undergrowth set down in the village (floor cover), added to the library's own. */
const UNDER: Partial<Record<Species, RegExp[]>> = {
  shrub: [/^anthurium_botany_01\w*_n(\.\d+)?$/, /^nettle_plant\w*_n(\.\d+)?$/],
  fern: [/^calathea_orbifolia_01\w*_n(\.\d+)?$/, /^periwinkle_plant\w*_n(\.\d+)?$/],
};
/** Beyond this distance outside the walls (m) the forest uses the lighter LODs. */
const FAR = 6;
const LOG = ["dead_tree_trunk.001"];
const POLE = ["telegraph_2"];

/** Trunk half-widths for colliders near where Sora walks (× the plant's scale, palms aside). */
const TRUNK: Partial<Record<Species, number>> = {
  broadleaf: 0.4,
  fig: 0.7,
  young: 0.4,
  sugarPalm: 0.22,
  coconut: 0.18,
  bamboo: 0.65,
  dead: 0.22,
  pachira: 0.1,
};

/** How readily each species bends in the wind (FoliageWind reads height × this from uv6). */
const FLEX: Record<Species, number> = {
  broadleaf: 0.85,
  fig: 0.7,
  young: 1.2,
  sugarPalm: 0.75,
  coconut: 0.85,
  bamboo: 1.15,
  banana: 1.1,
  dead: 0.6,
  pachira: 1.1,
  shrub: 1.4,
  fern: 1.5,
};

/** What each species sounds like in the wind; undergrowth is too low to be heard. */
const VOICE: Partial<Record<Species, TreeVoice>> = {
  broadleaf: "leafy",
  fig: "leafy",
  young: "leafy",
  pachira: "leafy",
  sugarPalm: "palm",
  coconut: "palm",
  banana: "palm",
  bamboo: "bamboo",
  dead: "dead",
};

/** Cell sizes (m) and distances past which a layer is not drawn. */
const CELLS: Record<Layer, { group: string; size: number; lod: number | null }> = {
  canopy: { group: "canopy", size: 40, lod: null },
  mid: { group: "under", size: 28, lod: 52 },
  under: { group: "under", size: 28, lod: 52 },
};

interface Bucket {
  name: string;
  material: Material;
  receiveShadows: boolean;
  lod: number | null;
  /** The same, but measured from the cell's near edge instead of its middle (stands). */
  edgeLod: number | null;
  hasUv: boolean;
  /** Plant material: carries height and phase in uv6 for the wind. */
  sways: boolean;
  /** Each placement, with its height scale for the wind (0: rigid) and its phase. */
  items: { part: Part; m: Float32Array; r: Float32Array; reach: number; phase: number }[];
  verts: number;
  indices: number;
}

interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * The forest round the village and the end of Sora's walk (data/forestBorder):
 * ground and road carried on past the authored terrain, the walls' thicket and
 * outer forest modelled from the village's own plants, painted far trees to
 * the storm sky, the compound's belt filled out with a layered understory and
 * puddles, and the walls themselves. Geometry is merged per material in cells,
 * as the area's own plants are, so the forest costs few draw calls and culls.
 */
export class ForestBorder {
  readonly meshes: Mesh[] = [];
  /** The trees of the border, for the sounds the wind draws from them. */
  readonly sites: PlantSite[] = [];
  private readonly templates = new Map<Species, Template[]>();
  /** The lighter versions for the forest past the walls (the same as `templates` where none). */
  private readonly farTemplates = new Map<Species, Template[]>();
  /** The far-forest atlas rendered from the scans (`tpl_far_cards`), if the file has one. */
  private farAtlas: Texture | null = null;
  /** The scanned grass clump (`tpl_grass_clump`) for TallGrass, if the file has one. */
  grassClump: Part | null = null;
  private log: Template | null = null;
  private pole: Template | null = null;
  private readonly obstacles: Box[] = [];
  private readonly wireEnds: { x: number; ends: Vector3[] }[] = [];
  private heights: Float32Array | null = null;
  private materials = new Map<string, Material>();
  private groundShadows = true;
  private body: PhysicsBody | null = null;
  private anchor: TransformNode | null = null;
  private atlas: DynamicTexture | null = null;
  private cardMaterial: PBRMaterial | null = null;
  readonly stats = { plants: 0, cards: 0, triangles: 0, colliders: 0, meshes: 0 };

  constructor(
    private readonly scene: Scene,
    private readonly preset: QualityPreset,
  ) {}

  /** Copies templates, ground heights and obstacles out of the area before it is batched. */
  capture(container: AssetContainer): void {
    const byName = new Map<string, Node>();
    for (const node of [...container.transformNodes, ...container.meshes])
      if (!byName.has(node.name)) byName.set(node.name, node);
    for (const material of container.materials) this.materials.set(material.name, material);

    for (const mesh of container.meshes) {
      if (!mesh.name.startsWith("col_") || mesh.name === "col_ground") continue;
      mesh.computeWorldMatrix(true);
      const box = mesh.getBoundingInfo().boundingBox;
      // A floor the size of a field (the old paddies' wading floor) is ground, not an obstacle.
      const footprint =
        (box.maximumWorld.x - box.minimumWorld.x) * (box.maximumWorld.z - box.minimumWorld.z);
      if (footprint > 400) continue;
      this.obstacles.push({
        minX: box.minimumWorld.x,
        maxX: box.maximumWorld.x,
        minZ: box.minimumWorld.z,
        maxZ: box.maximumWorld.z,
      });
    }
    this.sampleTerrain(container);

    for (const [species, lists] of Object.entries(TEMPLATES) as [Species, string[][]][]) {
      const scan = SCANNED[species];
      const near = scan && this.template(byName, [scan.near]);
      const far = scan && this.template(byName, [scan.far]);
      if (near) {
        this.templates.set(species, [near]);
        this.farTemplates.set(species, [far ?? near]);
        continue;
      }
      const found = lists
        .map((names) => this.template(byName, names))
        .filter((t): t is Template => t !== null);
      for (const pattern of UNDER[species] ?? []) {
        const node = [...byName.keys()].find((name) => pattern.test(name));
        const t = node && this.template(byName, [node]);
        if (t) found.push(t);
      }
      // Banana plants were cleared out of the forest (old growth): any left by the houses serve.
      if (found.length === 0)
        for (const node of byName.values()) {
          if (found.length >= 3 || !new RegExp(`^${species}_\\d+$`).test(node.name)) continue;
          const t = this.template(byName, [node.name]);
          if (t) found.push(t);
        }
      // No bamboo in Episode 1's countryside any more (the user, Nov 19): none expected.
      if (found.length === 0 && species !== "bamboo")
        console.warn(`[ForestBorder] no templates for ${species}`);
      this.templates.set(species, found);
      this.farTemplates.set(species, found);
    }
    // The scanned grass clump for TallGrass, its foot at the origin.
    const grass = byName.get("tpl_grass_clump");
    const grassMesh = grass && this.meshesOf(grass)[0];
    const grassFoot = grass && footOf(grass);
    if (grassMesh && grassFoot) this.grassClump = this.bakePart(grassMesh, grassFoot);
    const cards = byName.get("tpl_far_cards");
    const cardMaterial = cards && this.meshesOf(cards)[0]?.material;
    if (cardMaterial instanceof PBRMaterial && cardMaterial.albedoTexture instanceof Texture)
      this.farAtlas = cardMaterial.albedoTexture;
    // The templates are copied; they never draw where they were exported.
    const template = (node: Node) => /^tpl_/.test(this.placed(node).name);
    for (const mesh of container.meshes.filter(template)) mesh.dispose(false, false);
    container.meshes = container.meshes.filter((mesh) => !template(mesh));
    for (const node of container.transformNodes.filter(template)) node.dispose(false, false);
    container.transformNodes = container.transformNodes.filter((node) => !template(node));
    this.log = this.template(byName, LOG);
    this.pole = this.template(byName, POLE);
    // Where the existing line's end poles hold their wires.
    for (const name of ["telegraph_0", "telegraph_3"]) {
      const node = byName.get(name);
      const glass = node && this.meshesOf(node).find((m) => m.material?.name.startsWith("M_glass"));
      if (glass)
        this.wireEnds.push({
          x: glass.getBoundingInfo().boundingBox.centerWorld.x,
          ends: this.insulators(glass),
        });
    }
  }

  /** Builds everything; call once the area is loaded. */
  build(): void {
    const low = this.preset.name === "low";
    const options = {
      nearDepth: low ? 8 : this.preset.name === "medium" ? 14 : 16,
      farDepth: low ? 24 : 44,
      density: low ? 0.55 : this.preset.name === "medium" ? 0.85 : 1,
      walkCanopy: low ? 0.45 : 1,
      clear: (x: number, z: number, r: number) => this.clear(x, z, r),
    };
    // The compound's tree wall is in the area itself (GROW_FOREST): only the ground
    // past the terrain and the walls are made here.
    const layout = GROW_FOREST ? layoutBorder(options) : { plants: [], cards: [] };
    this.buildGround(options.farDepth + 6);
    const buckets = new Map<string, Bucket>();
    const trunks: Box[] = [];
    for (const plant of layout.plants) this.place(plant, buckets, trunks);
    if (GROW_FOREST) {
      this.placeRoadblocks(buckets, trunks);
      this.placeTelegraph(buckets, options.farDepth);
    }
    for (const bucket of buckets.values()) this.bake(bucket);
    const shopForest = layoutShopForestBackdrop({ density: options.density });
    if (shopForest.plants.length) {
      const stand = this.growStand("shop_forest", shopForest.plants, {
        canopy: { size: 32, lod: 96 },
        mid: { size: 24, lod: 68 },
        under: { size: 20, lod: 48 },
      });
      this.sites.push(...stand.sites);
    }
    const allCards = [...layout.cards, ...shopForest.cards];
    if (allCards.length) this.buildCards(allCards);
    // (No puddles in the old forest belt: the countryside's water is the paddies.)
    this.buildColliders(trunks);
    this.stats.plants = layout.plants.length + shopForest.plants.length;
    this.stats.cards = allCards.length;
    this.stats.meshes = this.meshes.length;
    console.info(
      `[ForestBorder] ${this.stats.plants} plants, ${this.stats.cards} far trees, ` +
        `${(this.stats.triangles / 1e6).toFixed(2)} M triangles in ${this.stats.meshes} meshes, ` +
        `${this.stats.colliders} colliders`,
    );
  }

  /**
   * Grows a stand of its own from the village's plants (the old forest behind the farm),
   * cut into cells small enough to cull: returns its meshes and what was grown where.
   */
  growStand(
    name: string,
    plants: readonly ForestPlant[],
    cells: StandCells,
  ): { meshes: Mesh[]; grown: Grown[]; sites: PlantSite[] } {
    const buckets = new Map<string, Bucket>();
    const grown: Grown[] = [];
    const sites: PlantSite[] = [];
    for (const plant of plants) {
      const list = (plant.near ? this.templates : this.farTemplates).get(plant.species);
      if (!list?.length) continue;
      const template = list[Math.min(list.length - 1, Math.floor(plant.pick * list.length))];
      const y = this.groundAt(plant.x, plant.z) - 0.03;
      const flex = FLEX[plant.species];
      this.add(buckets, template, plant.layer, plant.x, y, plant.z, plant.yaw, plant.scale, flex, {
        name,
        cells,
      });
      grown.push({ plant, template, y });
      const voice = VOICE[plant.species];
      if (voice && plant.layer === "canopy")
        sites.push({
          x: plant.x,
          y,
          z: plant.z,
          height: template.size.y * plant.scale,
          voice,
        });
    }
    const meshes = [...buckets.values()].map((bucket) => {
      const mesh = this.bake(bucket);
      const radius = mesh.getBoundingInfo().boundingSphere.radiusWorld;
      if (bucket.edgeLod !== null) mesh.addLODLevel(bucket.edgeLod + radius, null);
      return mesh;
    });
    return { meshes, grown, sites };
  }

  /** Forest floor over the metre squares `drawn` picks, at `height` (the old forest's). */
  floor(
    name: string,
    area: Box,
    height: (x: number, z: number) => number,
    drawn: (cx: number, cz: number) => boolean,
  ): Mesh | null {
    const litter = this.materials.get("M_wet_forest_floor");
    if (!litter) return null;
    const metres = (lo: number, hi: number) =>
      Array.from({ length: Math.round(hi - lo) + 1 }, (_, i) => lo + i);
    return this.grid(
      name,
      litter,
      metres(area.minX, area.maxX),
      metres(area.minZ, area.maxZ),
      height,
      drawn,
    );
  }

  /** Height of the ground (authored or extended) at a point. */
  groundAt(x: number, z: number): number {
    if (outside(TERRAIN, x, z) < 0 && !inBund(x, z)) return this.terrainAt(x, z);
    return borderHeight(x, z, (a, b) => this.terrainAt(a, b));
  }

  dispose(): void {
    for (const mesh of this.meshes) mesh.dispose();
    this.meshes.length = 0;
    this.body?.dispose();
    this.anchor?.dispose();
    this.atlas?.dispose();
    this.cardMaterial?.dispose();
  }

  // ------------------------------------------------------------- capture

  /** The object a mesh belongs to: its ancestor just below the file's root. */
  private placed(node: Node): Node {
    let n = node;
    while (n.parent && n.parent.name !== "__root__") n = n.parent;
    return n;
  }

  private meshesOf(node: Node): Mesh[] {
    const all = node instanceof Mesh ? [node] : [];
    for (const child of node.getChildMeshes(false)) if (child instanceof Mesh) all.push(child);
    return all.filter((m) => m.getTotalVertices() > 0 && m.material);
  }

  /** The authored terrain's 1 m height grid, read from its mesh. */
  private sampleTerrain(container: AssetContainer): void {
    const nx = TERRAIN.maxX - TERRAIN.minX + 1;
    const nz = TERRAIN.maxZ - TERRAIN.minZ + 1;
    const heights = new Float32Array(nx * nz).fill(Number.NaN);
    for (const mesh of container.meshes) {
      if (mesh.name !== "ground" && !mesh.name.startsWith("ground_primitive")) continue;
      if (mesh.material?.name === "M_wet_forest_floor") this.groundShadows = mesh.receiveShadows;
      const world = mesh.computeWorldMatrix(true);
      const positions = mesh.getVerticesData("position");
      if (!positions) continue;
      const p = new Vector3();
      for (let i = 0; i < positions.length; i += 3) {
        Vector3.TransformCoordinatesFromFloatsToRef(
          positions[i],
          positions[i + 1],
          positions[i + 2],
          world,
          p,
        );
        const ix = Math.round(p.x - TERRAIN.minX);
        const iz = Math.round(p.z - TERRAIN.minZ);
        if (ix >= 0 && ix < nx && iz >= 0 && iz < nz) heights[ix + iz * nx] = p.y;
      }
    }
    let missing = 0;
    for (let i = 0; i < heights.length; i++)
      if (Number.isNaN(heights[i])) {
        heights[i] = 0;
        missing++;
      }
    if (missing) console.warn(`[ForestBorder] ${missing} terrain heights missing`);
    this.heights = heights;
  }

  terrainAt(x: number, z: number): number {
    const h = this.heights;
    if (!h) return 0;
    const nx = TERRAIN.maxX - TERRAIN.minX + 1;
    const fx = Math.max(0, Math.min(nx - 1.0001, x - TERRAIN.minX));
    const fz = Math.max(0, Math.min(TERRAIN.maxZ - TERRAIN.minZ - 0.0001, z - TERRAIN.minZ));
    const ix = Math.floor(fx),
      iz = Math.floor(fz);
    const tx = fx - ix,
      tz = fz - iz;
    const at = (i: number, j: number) => h[i + j * nx];
    return (
      (at(ix, iz) * (1 - tx) + at(ix + 1, iz) * tx) * (1 - tz) +
      (at(ix, iz + 1) * (1 - tx) + at(ix + 1, iz + 1) * tx) * tz
    );
  }

  private template(byName: Map<string, Node>, names: string[]): Template | null {
    const nodes = names.map((n) => byName.get(n));
    if (nodes.some((n) => !n)) return null;
    const meshes = nodes.flatMap((n) => this.meshesOf(n!));
    if (meshes.length === 0) return null;
    // The foot: the trunk's collider if it has one, else the base of its bounds.
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const mesh of meshes) {
      mesh.computeWorldMatrix(true);
      const box = mesh.getBoundingInfo().boundingBox;
      min.minimizeInPlace(box.minimumWorld);
      max.maximizeInPlace(box.maximumWorld);
    }
    const collider = byName.get(`col_${names[0]}`);
    // The foot is the plant's lowest point, so each copy stands on the ground it is
    // placed on, whatever height the original stood at; a scan's foot is its origin
    // (its roots run on below the ground).
    const foot = new Vector3((min.x + max.x) / 2, min.y, (min.z + max.z) / 2);
    const scanFoot = footOf(nodes[0]!);
    if (scanFoot) foot.copyFrom(scanFoot);
    else if (collider instanceof Mesh) {
      collider.computeWorldMatrix(true);
      const c = collider.getBoundingInfo().boundingBox.centerWorld;
      foot.set(c.x, min.y, c.z);
    }
    if (ROOTED.test(names[0])) foot.y += ROOT_DEPTH;
    const parts = meshes.map((mesh) => this.bakePart(mesh, foot));
    const size = new Vector3(max.x - min.x, max.y - foot.y, max.z - min.z);
    return { name: names[0], parts, size };
  }

  /**
   * World-space copy of a mesh's geometry relative to `foot`, wound the way a new mesh is: a
   * plant that is lit from both sides would otherwise be lit from the far one, and black by
   * the lantern. The loader's meshes say which way they are wound, and a mirrored node turns it.
   */
  private bakePart(mesh: Mesh, foot: Vector3): Part {
    const world = mesh.computeWorldMatrix(true);
    const normalMatrix = world.clone().invert().transpose();
    const positions = Float32Array.from(mesh.getVerticesData("position") ?? []);
    const normals = Float32Array.from(
      mesh.getVerticesData("normal") ?? new Float32Array(positions.length),
    );
    const uv = mesh.getVerticesData("uv");
    const source = mesh.getIndices() ?? [];
    const indices = Uint32Array.from(source);
    const p = new Vector3();
    for (let i = 0; i < positions.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(
        positions[i],
        positions[i + 1],
        positions[i + 2],
        world,
        p,
      );
      positions[i] = p.x - foot.x;
      positions[i + 1] = p.y - foot.y;
      positions[i + 2] = p.z - foot.z;
      Vector3.TransformNormalFromFloatsToRef(
        normals[i],
        normals[i + 1],
        normals[i + 2],
        normalMatrix,
        p,
      );
      p.normalize();
      normals[i] = p.x;
      normals[i + 1] = p.y;
      normals[i + 2] = p.z;
    }
    const mirrored = world.determinant() < 0;
    const turned = mesh.sideOrientation === Material.ClockWiseSideOrientation;
    if (mirrored !== turned)
      for (let i = 0; i < indices.length; i += 3) {
        const t = indices[i + 1];
        indices[i + 1] = indices[i + 2];
        indices[i + 2] = t;
      }
    const faces = { positions, normals, uvs: uv ? Float32Array.from(uv) : null, indices };
    return {
      material: mesh.material!,
      ...(/bark|cortex/i.test(mesh.material?.name ?? "") ? mendFaces(faces) : faces),
      receiveShadows: mesh.receiveShadows,
    };
  }

  /** The two wire points of a crossarm: the ends of its insulators' long axis. */
  private insulators(glass: Mesh): Vector3[] {
    glass.computeWorldMatrix(true);
    const box = glass.getBoundingInfo().boundingBox;
    const c = box.centerWorld;
    const e = box.extendSizeWorld;
    const alongX = e.x > e.z;
    const reach = Math.max(e.x, e.z) - 0.04;
    return [-1, 1].map(
      (s) =>
        new Vector3(
          c.x + (alongX ? s * reach : 0),
          box.maximumWorld.y - 0.02,
          c.z + (alongX ? 0 : s * reach),
        ),
    );
  }

  // ------------------------------------------------------------- layout

  /** No authored building, prop or collider stands within `r` of this point. */
  clear(x: number, z: number, r: number): boolean {
    for (const o of this.obstacles)
      if (x > o.minX - r && x < o.maxX + r && z > o.minZ - r && z < o.maxZ + r) return false;
    return true;
  }

  private place(plant: Plant, buckets: Map<string, Bucket>, trunks: Box[]): void {
    const far = outside(PLAY, plant.x, plant.z) > FAR;
    const list = (far ? this.farTemplates : this.templates).get(plant.species);
    if (!list?.length) return;
    const template = list[Math.min(list.length - 1, Math.floor(plant.pick * list.length))];
    const y = this.groundAt(plant.x, plant.z) - 0.03;
    this.add(
      buckets,
      template,
      plant.layer,
      plant.x,
      y,
      plant.z,
      plant.yaw,
      plant.scale,
      FLEX[plant.species],
    );
    const voice = VOICE[plant.species];
    if (voice && plant.layer !== "under")
      this.sites.push({
        x: plant.x,
        y,
        z: plant.z,
        height: template.size.y * plant.scale,
        voice,
      });
    const half = TRUNK[plant.species];
    if (half && plant.layer !== "under" && (plant.solid || outside(PLAY, plant.x, plant.z) < 1.5)) {
      const fixed =
        plant.species === "sugarPalm" || plant.species === "coconut" || plant.species === "dead";
      // (A scan's trunk scales with it; the old palms' trunks did not.)
      const w = half * (fixed ? 1 : plant.scale);
      trunks.push({ minX: plant.x - w, maxX: plant.x + w, minZ: plant.z - w, maxZ: plant.z + w });
    }
  }

  private add(
    buckets: Map<string, Bucket>,
    template: Template,
    layer: Layer,
    x: number,
    y: number,
    z: number,
    yaw: number,
    scale: number,
    flex = 0,
    stand?: { name: string; cells: StandCells },
  ): void {
    const rotation = Matrix.RotationY(yaw);
    const phase = plantPhase(x, z);
    const matrix = Matrix.Scaling(scale, scale, scale)
      .multiply(rotation)
      .multiply(Matrix.Translation(x, y, z));
    const cell = stand ? { group: layer, ...stand.cells[layer] } : CELLS[layer];
    const key = `${Math.floor(x / cell.size)},${Math.floor(z / cell.size)}`;
    for (const part of template.parts) {
      const id = `${cell.group}|${part.material.uniqueId}|${key}|${part.uvs ? 1 : 0}`;
      let bucket = buckets.get(id);
      if (!bucket) {
        bucket = {
          name: `${stand?.name ?? "forest_border"}_${cell.group}_${part.material.name}_${key}`,
          material: part.material,
          receiveShadows: part.receiveShadows,
          lod: stand ? null : cell.lod,
          edgeLod: stand ? cell.lod : null,
          hasUv: part.uvs !== null,
          sways: part.uvs !== null && foliageKind(part.material.name) !== null,
          items: [],
          verts: 0,
          indices: 0,
        };
        buckets.set(id, bucket);
      }
      bucket.items.push({
        part,
        m: Float32Array.from(matrix.m),
        r: Float32Array.from(rotation.m),
        reach: scale * flex,
        phase,
      });
      bucket.verts += part.positions.length / 3;
      bucket.indices += part.indices.length;
    }
  }

  /**
   * The road at both ends of the walk is blocked by a tree the storm brought
   * down, in brush, so the road can run on into the fog behind it.
   */
  private placeRoadblocks(buckets: Map<string, Bucket>, trunks: Box[]): void {
    const log = this.log;
    if (!log) return;
    const alongX = log.size.x > log.size.z;
    const length = Math.max(log.size.x, log.size.z);
    const scale = Math.min(2.2, Math.max(1, 8 / length));
    const random = seededRandom(6242031);
    for (const side of [-1, 1]) {
      const x = side * (PLAY.maxX - 1.4);
      const yaw = (alongX ? Math.PI / 2 : 0) + (random() - 0.5) * 0.3;
      this.add(buckets, log, "canopy", x, this.groundAt(x, ROAD_Z) - 0.05, ROAD_Z, yaw, scale);
      const half = (length * scale) / 2;
      trunks.push({ minX: x - 0.7, maxX: x + 0.7, minZ: ROAD_Z - half, maxZ: ROAD_Z + half });
      // Its broken crown and the brush grown up round it.
      const brush: [Species, number, number, number][] = [
        ["broadleaf", 2.6, 4.2, 0.55],
        ["shrub", 1.2, 1.6, 1.5],
        ["shrub", 2, -1.8, 1.8],
        ["fern", 0.6, -0.4, 1.3],
        ["shrub", 3.2, 0.8, 1.6],
        ["banana", 3.6, -3.8, 0.9],
      ];
      for (const [species, dx, dz, s] of brush) {
        const list = this.templates.get(species);
        if (!list?.length) continue;
        const bx = x + side * dx,
          bz = ROAD_Z + dz;
        this.add(
          buckets,
          list[Math.floor(random() * list.length)],
          species === "broadleaf" || species === "bamboo" ? "canopy" : "under",
          bx,
          this.groundAt(bx, bz) - 0.03,
          bz,
          random() * Math.PI * 2,
          s,
          FLEX[species],
        );
      }
    }
  }

  /** The telegraph line runs on along the road, as far as can be seen. */
  private placeTelegraph(buckets: Map<string, Bucket>, depth: number): void {
    const pole = this.pole;
    if (!pole) return;
    const glass = pole.parts.find((p) => p.material.name.startsWith("M_glass"));
    const reach = (() => {
      if (!glass) return null;
      let minX = Infinity,
        maxX = -Infinity,
        minZ = Infinity,
        maxZ = -Infinity,
        top = -Infinity;
      for (let i = 0; i < glass.positions.length; i += 3) {
        minX = Math.min(minX, glass.positions[i]);
        maxX = Math.max(maxX, glass.positions[i]);
        top = Math.max(top, glass.positions[i + 1]);
        minZ = Math.min(minZ, glass.positions[i + 2]);
        maxZ = Math.max(maxZ, glass.positions[i + 2]);
      }
      const alongX = maxX - minX > maxZ - minZ;
      const r = Math.max(maxX - minX, maxZ - minZ) / 2 - 0.04;
      const c = new Vector3((minX + maxX) / 2, top - 0.02, (minZ + maxZ) / 2);
      return [-1, 1].map((s) => c.add(new Vector3(alongX ? s * r : 0, 0, alongX ? 0 : s * r)));
    })();
    const wires: Vector3[][] = [];
    for (const start of this.wireEnds) {
      const dir = Math.sign(start.x);
      let previous = start.ends;
      for (let x = start.x + dir * 22; Math.abs(x) < TERRAIN.maxX + depth; x += dir * 22) {
        const z = 61;
        const y = this.groundAt(x, z) - 0.05;
        this.add(buckets, pole, "canopy", x, y, z, 0, 1);
        if (!reach) continue;
        const ends = reach.map((p) => p.add(new Vector3(x, y, z)));
        for (let k = 0; k < 2; k++) wires.push(this.sag(previous[k], ends[k]));
        previous = ends;
      }
    }
    const iron = this.materials.get("M_iron");
    if (!wires.length || !iron) return;
    const tubes = wires.map((path, i) =>
      CreateTube(`forest_border_wire_${i}`, { path, radius: 0.007, tessellation: 4 }, this.scene),
    );
    const merged = Mesh.MergeMeshes(tubes, true, true);
    if (!merged) return;
    merged.name = "forest_border_wires";
    merged.material = iron;
    merged.isPickable = false;
    merged.freezeWorldMatrix();
    this.stats.triangles += merged.getTotalIndices() / 3;
    this.meshes.push(merged);
  }

  private sag(a: Vector3, b: Vector3): Vector3[] {
    const points: Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      points.push(Vector3.Lerp(a, b, t).addInPlaceFromFloats(0, -4 * 0.45 * t * (1 - t), 0));
    }
    return points;
  }

  // ------------------------------------------------------------- geometry

  private bake(bucket: Bucket): Mesh {
    const positions = new Float32Array(bucket.verts * 3);
    const normals = new Float32Array(bucket.verts * 3);
    const uvs = bucket.hasUv ? new Float32Array(bucket.verts * 2) : null;
    const heights = bucket.sways ? new Float32Array(bucket.verts * 2) : null;
    const indices = new Uint32Array(bucket.indices);
    let vo = 0,
      io = 0;
    for (const { part, m, r, reach, phase } of bucket.items) {
      const p = part.positions,
        n = part.normals;
      const count = p.length / 3;
      for (let i = 0; i < count; i++) {
        const x = p[i * 3],
          y = p[i * 3 + 1],
          z = p[i * 3 + 2];
        const o = (vo + i) * 3;
        positions[o] = x * m[0] + y * m[4] + z * m[8] + m[12];
        positions[o + 1] = x * m[1] + y * m[5] + z * m[9] + m[13];
        positions[o + 2] = x * m[2] + y * m[6] + z * m[10] + m[14];
        const nx = n[i * 3],
          ny = n[i * 3 + 1],
          nz = n[i * 3 + 2];
        normals[o] = nx * r[0] + ny * r[4] + nz * r[8];
        normals[o + 1] = nx * r[1] + ny * r[5] + nz * r[9];
        normals[o + 2] = nx * r[2] + ny * r[6] + nz * r[10];
        if (heights) {
          heights[(vo + i) * 2] = Math.max(0, y) * reach;
          heights[(vo + i) * 2 + 1] = phase;
        }
      }
      if (uvs && part.uvs) uvs.set(part.uvs, vo * 2);
      for (let k = 0; k < part.indices.length; k++) indices[io + k] = part.indices[k] + vo;
      vo += count;
      io += part.indices.length;
    }
    const mesh = this.mesh(bucket.name, bucket.material, positions, normals, uvs, indices);
    if (heights) mesh.setVerticesData("uv6", heights, false, 2);
    mesh.receiveShadows = bucket.receiveShadows;
    if (bucket.lod !== null) mesh.addLODLevel(bucket.lod, null);
    return mesh;
  }

  private mesh(
    name: string,
    material: Material,
    positions: Float32Array,
    normals: Float32Array,
    uvs: Float32Array | null,
    indices: Uint32Array,
  ): Mesh {
    const mesh = new Mesh(name, this.scene);
    const data = new VertexData();
    data.positions = positions;
    data.normals = normals;
    if (uvs) data.uvs = uvs;
    data.indices = indices;
    data.applyToMesh(mesh, false);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = true;
    this.stats.triangles += indices.length / 3;
    this.meshes.push(mesh);
    return mesh;
  }

  /**
   * Forest floor beyond the terrain (and up the paddies' bunds), meeting the
   * authored ground exactly at its edge; the road continues as mud. Floor UVs
   * use the terrain's own world mapping, so the textures run on unbroken.
   */
  private buildGround(depth: number): void {
    const floor = this.materials.get("M_wet_forest_floor");
    const mud = this.materials.get("M_wet_mud");
    if (!floor || !mud) return;
    const steps = (lo: number, hi: number, fineLo: number, fineHi: number) => {
      const out: number[] = [];
      for (let v = lo; v < fineLo; v += 3) out.push(v);
      for (let v = fineLo; v < fineHi; v += 1) out.push(v);
      for (let v = fineHi; v < hi; v += 3) out.push(v);
      out.push(hi);
      return out;
    };
    const height = (x: number, z: number) => borderHeight(x, z, (a, b) => this.terrainAt(a, b));
    const xs = steps(
      TERRAIN.minX - depth,
      TERRAIN.maxX + depth,
      TERRAIN.minX - 6,
      TERRAIN.maxX + 6,
    );
    const zs = steps(
      TERRAIN.minZ - depth,
      TERRAIN.maxZ + depth,
      TERRAIN.minZ - 6,
      TERRAIN.maxZ + 6,
    );
    const drawn = (cx: number, cz: number) =>
      // (The old forest lays its own, finer floor: OldForest.)
      forestDistance(cx, cz) > 12 &&
      (outside(TERRAIN, cx, cz) > 0 || (inBund(cx, cz) && Math.abs(cz - ROAD_Z) > 2.7)) &&
      !onOuterRoad(cx, cz);
    // The countryside past the walls: litter under the tree line and the hamlets, the
    // paddies' mud under their water.
    const wet = (cx: number, cz: number) => height(cx, cz) < WATER_Y + 0.02;
    this.grid(
      "forest_border_ground",
      floor,
      xs,
      zs,
      height,
      (cx, cz) => drawn(cx, cz) && !wet(cx, cz),
    );
    this.grid(
      "forest_border_paddy_floor",
      mud,
      xs,
      zs,
      height,
      (cx, cz) => drawn(cx, cz) && wet(cx, cz),
    );
    const flood = this.materials.get("M_flood_water");
    if (flood) {
      const lowest = (cx: number, cz: number) =>
        Math.min(
          height(cx - 0.5, cz - 0.5),
          height(cx + 0.5, cz - 0.5),
          height(cx, cz),
          height(cx - 0.5, cz + 0.5),
          height(cx + 0.5, cz + 0.5),
        );
      this.grid(
        "forest_border_water",
        flood,
        xs,
        zs,
        () => WATER_Y,
        (cx, cz) =>
          outside(TERRAIN, cx, cz) > 0 && !onOuterRoad(cx, cz) && lowest(cx, cz) < WATER_Y - 0.004,
      ).receiveShadows = true;
    }
    const road: number[] = [];
    for (let z = ROAD_Z - 2.5; z <= ROAD_Z + 2.5 + 1e-6; z += 0.25) road.push(z);
    const outer = (cx: number) => Math.abs(cx) > TERRAIN.maxX;
    this.grid("forest_border_road", mud, xs, road, height, (cx) => outer(cx));
  }

  private grid(
    name: string,
    material: Material,
    xs: number[],
    zs: number[],
    height: (x: number, z: number) => number,
    drawn: (cx: number, cz: number) => boolean,
  ): Mesh {
    const nx = xs.length;
    const positions: number[] = [];
    const uvs: number[] = [];
    for (const z of zs)
      for (const x of xs) {
        positions.push(x, height(x, z), z);
        uvs.push(-x / GROUND_TILE, z / GROUND_TILE + 1);
      }
    const indices: number[] = [];
    for (let j = 0; j + 1 < zs.length; j++)
      for (let i = 0; i + 1 < nx; i++) {
        if (!drawn((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)) continue;
        const a = i + j * nx,
          b = i + (j + 1) * nx,
          c = i + 1 + (j + 1) * nx,
          d = i + 1 + j * nx;
        indices.push(a, c, b, a, d, c);
      }
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const mesh = this.mesh(
      name,
      material,
      Float32Array.from(positions),
      Float32Array.from(normals),
      Float32Array.from(uvs),
      Uint32Array.from(indices),
    );
    mesh.receiveShadows = this.groundShadows;
    return mesh;
  }

  /** Far trees: two crossed painted cards each, merged in large cells. */
  private buildCards(cards: Card[]): void {
    const material = new PBRMaterial("M_forest_far_cards", this.scene);
    // The atlas rendered from the scanned trees, where the file has it: the far tree
    // line is the same forest as the near one (skip painting the procedural 1024px fallback).
    if (this.farAtlas) {
      this.farAtlas.hasAlpha = true;
      material.albedoTexture = this.farAtlas;
    } else {
      const cell = 256;
      const texture = new DynamicTexture(
        "T_forest_far_cards",
        { width: cell * CARD_COLUMNS, height: cell * CARD_ROWS },
        this.scene,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      paintForestCards(
        texture.getContext() as unknown as CanvasRenderingContext2D,
        cell,
        seededRandom(6242040),
      );
      texture.hasAlpha = true;
      texture.update();
      this.atlas = texture;
      material.albedoTexture = texture;
    }
    material.useAlphaFromAlbedoTexture = true;
    material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
    material.alphaCutOff = 0.45;
    material.metallic = 0;
    material.roughness = 1;
    material.backFaceCulling = false;
    const leaf = this.materials.get("M_forest_leaf");
    if (leaf instanceof PBRMaterial) {
      material.environmentIntensity = leaf.environmentIntensity;
      material.directIntensity = leaf.directIntensity;
    }
    this.cardMaterial = material;

    const cells = new Map<string, Card[]>();
    for (const card of cards) {
      const key = `${Math.floor(card.x / 48)},${Math.floor(card.z / 48)}`;
      let list = cells.get(key);
      if (!list) cells.set(key, (list = []));
      list.push(card);
    }
    for (const [key, list] of cells) {
      const positions = new Float32Array(list.length * 8 * 3);
      const normals = new Float32Array(list.length * 8 * 3);
      const uvs = new Float32Array(list.length * 8 * 2);
      const heights = new Float32Array(list.length * 8 * 2);
      const indices = new Uint32Array(list.length * 12);
      list.forEach((card, k) => {
        const phase = plantPhase(card.x, card.z);
        const y = this.groundAt(card.x, card.z) - 0.25;
        const col = card.variant % CARD_COLUMNS;
        const row = Math.floor(card.variant / CARD_COLUMNS);
        const u0 = col / CARD_COLUMNS,
          u1 = (col + 1) / CARD_COLUMNS;
        const vTop = 1 - row / CARD_ROWS,
          vBottom = 1 - (row + 1) / CARD_ROWS;
        for (let q = 0; q < 2; q++) {
          const a = card.yaw + (q * Math.PI) / 2;
          const dx = Math.cos(a) * (card.width / 2),
            dz = Math.sin(a) * (card.width / 2);
          const v = k * 8 + q * 4;
          const corners = [
            [-1, 0, u0, vBottom],
            [1, 0, u1, vBottom],
            [1, 1, u1, vTop],
            [-1, 1, u0, vTop],
          ];
          corners.forEach(([side, up, u, vv], c) => {
            const o = (v + c) * 3;
            positions[o] = card.x + side * dx;
            positions[o + 1] = y + up * card.height;
            positions[o + 2] = card.z + side * dz;
            // Rounded normals: the card shades like a crown, not a board.
            const n = new Vector3(
              side * Math.cos(a) * 0.7,
              0.35 + 0.65 * up,
              side * Math.sin(a) * 0.7,
            ).normalize();
            normals[o] = n.x;
            normals[o + 1] = n.y;
            normals[o + 2] = n.z;
            uvs[(v + c) * 2] = u;
            uvs[(v + c) * 2 + 1] = vv;
            heights[(v + c) * 2] = up * card.height;
            heights[(v + c) * 2 + 1] = phase;
          });
          indices.set([v, v + 2, v + 1, v, v + 3, v + 2], k * 12 + q * 6);
        }
      });
      const mesh = this.mesh(
        `forest_border_far_${key}`,
        material,
        positions,
        normals,
        uvs,
        indices,
      );
      mesh.setVerticesData("uv6", heights, false, 2);
      mesh.receiveShadows = false;
    }
  }

  /**
   * Trunks near the walk, and the walls: deep in the thicket, past the last
   * place the forest could plausibly be pushed through, and beyond the felled
   * trees across the road.
   */
  private buildColliders(trunks: Box[]): void {
    const anchor = new TransformNode("forest_border_body", this.scene);
    anchor.metadata = { surface: "leaves" };
    const body = new PhysicsBody(anchor, PhysicsMotionType.STATIC, false, this.scene);
    const shape = new PhysicsShapeContainer(this.scene);
    const box = (
      minX: number,
      maxX: number,
      minY: number,
      maxY: number,
      minZ: number,
      maxZ: number,
    ) => {
      const child = new PhysicsShapeBox(
        new Vector3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2),
        Quaternion.Identity(),
        new Vector3(maxX - minX, maxY - minY, maxZ - minZ),
        this.scene,
      );
      child.material = { friction: 0.8 };
      shape.addChild(child);
      this.stats.colliders++;
    };
    for (const t of trunks) box(t.minX, t.maxX, -1, 3, t.minZ, t.maxZ);
    const wall = 1;
    const reach = 12;
    box(PLAY.maxX, PLAY.maxX + wall, -4, 9, PLAY.minZ - reach, PLAY.maxZ + reach);
    // Open at the gap in the farm's west fence, where the trail goes in (OldForest).
    box(PLAY.minX - wall, PLAY.minX, -4, 9, PLAY.minZ - reach, FENCE_GAP.minZ);
    box(PLAY.minX - wall, PLAY.minX, -4, 9, FENCE_GAP.maxZ, PLAY.maxZ + reach);
    box(PLAY.minX - reach, PLAY.maxX + reach, -4, 9, PLAY.maxZ, PLAY.maxZ + wall);
    box(PLAY.minX - reach, PLAY.maxX + reach, -4, 9, PLAY.minZ - wall, PLAY.minZ);
    body.shape = shape;
    this.body = body;
    this.anchor = anchor;
  }
}
