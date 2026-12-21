import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Node } from "@babylonjs/core/node";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import {
  PhysicsShapeBox,
  PhysicsShapeContainer,
  PhysicsShapeMesh,
} from "@babylonjs/core/Physics/v2/physicsShape";
import { Quaternion } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";
import {
  footOf,
  measureTrunk,
  trunkRadius,
  type PlantSite,
  type TrunkProfile,
} from "@/render/plantHeights";
import type { QualityPreset } from "@/render/qualityPresets";
import { keepFaces } from "../village/LevelParts";
import { TERRAIN, borderHeight, outside, type Rect } from "../data/forestBorder";
import {
  CLEARED_TREES,
  GATE_TREE,
  OLD_SHRINE,
  THREAD_WALL_TREES,
  forestWalls,
  layoutOldForest,
} from "../data/oldForest";
import {
  FENCE_GAP,
  FOREST_BOUNDS,
  FOREST_REACH,
  forestDepth,
  forestDistance,
} from "../data/oldForestPath";
import type { ForestBorder, Grown, StandCells } from "./ForestBorder";
import { lay, twisted, type ForestPost, type ThreadGap } from "../village/shrineStrings";
import type { tube } from "./TreeOmens";

/** The outer fence along the farm's west side, whose one long collider the gap cuts. */
const WEST_FENCE = "col_fs_fence_outer_e_0_body";
const FENCE = { minX: -44.1, maxX: -43.9, minZ: -58.1, maxZ: 40.1, minY: -0.6, maxY: 1.7 };

/** How far round the forest Sora may be and still have it drawn (m): past it the mist has closed. */
const SIGHT = 34;

/** How high the thread is tied (m above each tree's foot). */
const TIED = 1.22;
/** How far from the shrine its own cords reach, and how high up the trees they go (m). */
const STRUNG = { from: 3, to: 11, high: 2.9 } as const;

/** The floor's metre squares, west and north of the authored terrain. */
const FLOOR: Rect = {
  minX: FOREST_BOUNDS.minX,
  maxX: FOREST_BOUNDS.maxX,
  minZ: FOREST_BOUNDS.minZ,
  maxZ: FOREST_BOUNDS.maxZ,
};

interface Tie {
  trunk: TrunkProfile;
  /** Ground at the tree's foot. */
  y: number;
}

/**
 * The old forest behind the farm (data/oldForest, Dec 2026): the way out through the broken
 * fence, the ground and the trees along the trail to the clearing, the red thread led
 * from tree to tree, and the walls that keep Sora to it. Its shrine is OldShrine's.
 */
export class OldForest {
  readonly meshes: Mesh[] = [];
  /** The forest floor, for the mud and litter to be blended over (blendPathGround). */
  floor: Mesh | null = null;
  readonly floorArea = FLOOR;
  /** The forest's trees, for the sounds the wind draws from them. */
  readonly sites: PlantSite[] = [];
  /** Where the thread ends: the tree behind the shrine it is led on from. */
  threadEnd: Vector3 | null = null;
  /** Each length of it from one tree to the next, and the trunks that stand round the clearing. */
  readonly led: ThreadGap[] = [];
  /** The thread; the shrine, whose cord it is, gives it its look once that has loaded. */
  thread: Mesh | null = null;
  readonly posts: ForestPost[] = [];
  /** 0-1: how deep in the trees Sora is, smoothed. */
  depth = 0;
  private readonly standing: { x: number; z: number }[] = [];
  /** Where the tree taken from the shrine's gate stood: the forest still grows round it. */
  private readonly felled: { x: number; z: number }[] = [];
  private readonly wallTies = new Map<string, Tie>();
  private readonly bodies: { body: PhysicsBody; anchor: TransformNode }[] = [];
  private shown = true;

  constructor(
    private readonly scene: Scene,
    private readonly preset: QualityPreset,
    private readonly border: ForestBorder,
  ) {}

  /**
   * Opens the way before the statics are merged: the two rails still nailed across the gap
   * come off, the bananas that grew in it go, and the farm's own trees by the trail are
   * measured for the thread and for their trunks.
   */
  clearWay(container: AssetContainer): void {
    const inGap = (c: Vector3) =>
      Math.abs(c.x - FENCE_GAP.x) < 0.4 && c.z > FENCE_GAP.minZ && c.z < FENCE_GAP.maxZ;
    for (const mesh of container.meshes)
      if (mesh instanceof Mesh && /^fs_fence_rk_planks/.test(mesh.name) && mesh.getTotalVertices())
        keepFaces(mesh, (c) => !inGap(c));

    const atGate = [...container.transformNodes, ...container.meshes].find(
      (n) => n.name === GATE_TREE,
    );
    const stood = atGate && footOf(atGate);
    if (stood) this.felled.push({ x: stood.x, z: stood.z });
    const gone = (node: Node) => {
      for (let n: Node | null = node; n; n = n.parent)
        if (n.name === GATE_TREE || CLEARED_TREES.includes(n.name)) return true;
      return false;
    };
    const meshes = container.meshes.filter(gone);
    const nodes = container.transformNodes.filter(gone);
    container.meshes = container.meshes.filter((m) => !meshes.includes(m));
    container.transformNodes = container.transformNodes.filter((n) => !nodes.includes(n));
    for (const mesh of meshes) mesh.dispose(false, false);
    for (const node of nodes) node.dispose(false, false);

    for (const node of [...container.transformNodes, ...container.meshes]) {
      if (!/^treewall_/.test(node.name)) continue;
      const foot = footOf(node);
      if (!foot || forestDistance(foot.x, foot.z) > FOREST_REACH) continue;
      this.standing.push({ x: foot.x, z: foot.z });
      if (!THREAD_WALL_TREES.includes(node.name)) continue;
      const trunk = this.measure(
        [node, ...node.getChildMeshes(false)].filter(
          (m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0,
        ),
        foot,
      );
      if (trunk) this.wallTies.set(node.name, { trunk, y: foot.y });
    }
  }

  build(): void {
    const { name } = this.preset;
    this.floor = this.border.floor(
      "old_forest_floor",
      FLOOR,
      (x, z) => {
        const edge = Math.max(0, Math.min(1, (forestDistance(x, z) - 10.5) / 4));
        // Its rim dips under the fields' coarser ground, so no seam shows between them.
        return borderHeight(x, z, (a, b) => this.border.terrainAt(a, b)) - 0.16 * edge;
      },
      (cx, cz) => outside(TERRAIN, cx, cz) > 0 && forestDistance(cx, cz) < FOREST_REACH - 0.7,
    );
    if (this.floor) this.meshes.push(this.floor);

    const cells: StandCells = {
      canopy: { size: 13, lod: name === "low" ? 24 : 32 },
      mid: { size: 12, lod: name === "low" ? 16 : 24 },
      under: { size: 9, lod: name === "low" ? 9 : name === "medium" ? 14 : 18 },
    };
    const stand = this.border.growStand(
      "old_forest",
      layoutOldForest({
        density: name === "low" ? 0.4 : name === "medium" ? 0.85 : 1,
        standing: [...this.standing, ...this.felled],
      }),
      cells,
    );
    this.meshes.push(...stand.meshes);
    this.sites.push(...stand.sites);
    this.buildThread(stand.grown);
    this.measurePosts(stand.grown);
    this.buildWalls(stand.grown);
    this.buildFloorBody();
    const triangles = this.meshes.reduce((n, m) => n + m.getTotalIndices() / 3, 0);
    console.info(
      `[OldForest] ${stand.grown.length} plants in ${this.meshes.length} meshes, ` +
        `${(triangles / 1e6).toFixed(2)} M triangles`,
    );
  }

  /** Each frame: how deep in the trees she is, and whether any of it could be seen. */
  update(dt: number, feet: Vector3): void {
    const target = forestDepth(feet.x, feet.z);
    this.depth += (target - this.depth) * Math.min(1, dt * 0.8);
    const near = forestDistance(feet.x, feet.z) < FOREST_REACH + SIGHT && feet.y < 2.2;
    if (near === this.shown) return;
    this.shown = near;
    for (const mesh of this.meshes) mesh.setEnabled(near);
  }

  dispose(): void {
    for (const mesh of this.meshes) if (!mesh.isDisposed()) mesh.dispose();
    for (const { body, anchor } of this.bodies) {
      body.dispose();
      anchor.dispose();
    }
  }

  // ------------------------------------------------------------- the thread

  /** A trunk's outline where the thread goes round it. */
  private measure(meshes: readonly Mesh[], foot: Vector3): TrunkProfile | null {
    const bark = meshes.filter((m) => /cortex|bark/i.test(m.material?.name ?? ""));
    const points: number[] = [];
    const p = new Vector3();
    for (const mesh of bark.length ? bark : meshes) {
      const positions = mesh.getVerticesData("position");
      if (!positions) continue;
      const world = mesh.computeWorldMatrix(true);
      for (let i = 0; i < positions.length; i += 3) {
        Vector3.TransformCoordinatesFromFloatsToRef(
          positions[i],
          positions[i + 1],
          positions[i + 2],
          world,
          p,
        );
        if (Math.hypot(p.x - foot.x, p.z - foot.z) < 1.2) points.push(p.x, p.y, p.z);
      }
    }
    return this.profile(points, foot.y);
  }

  private profile(points: readonly number[], y: number, high = TIED): TrunkProfile | null {
    // The scans' trunks have few rings: widen the band until one is caught.
    for (const half of [0.2, 0.4, 0.7, 1.1]) {
      const trunk = measureTrunk(points, y + high - half, y + high + half, 1.1);
      if (trunk) return trunk;
    }
    return null;
  }

  private tieOf(grown: Grown, high = TIED): Tie | null {
    const { plant, template, y } = grown;
    const bark = template.parts.filter((p) => /cortex|bark/i.test(p.material.name));
    const points: number[] = [];
    const [c, s] = [Math.cos(plant.yaw) * plant.scale, Math.sin(plant.yaw) * plant.scale];
    for (const part of bark.length ? bark : template.parts)
      for (let i = 0; i < part.positions.length; i += 3) {
        const [px, py, pz] = [part.positions[i], part.positions[i + 1], part.positions[i + 2]];
        // Babylon's RotationY: x' = x cos + z sin, z' = z cos − x sin.
        const [dx, dz] = [px * c + pz * s, pz * c - px * s];
        if (Math.hypot(dx, dz) < 1.2) points.push(plant.x + dx, y + py * plant.scale, plant.z + dz);
      }
    const trunk = this.profile(points, y, high);
    return trunk && { trunk, y };
  }

  /** The trunks round the clearing, for the cords that go out to them from the shrine. */
  private measurePosts(grown: readonly Grown[]): void {
    for (const one of grown) {
      const { x, z, layer, species } = one.plant;
      const far = Math.hypot(x - OLD_SHRINE.x, z - OLD_SHRINE.z);
      if (layer !== "canopy" || species === "fig" || far < STRUNG.from || far > STRUNG.to) continue;
      const tie = this.tieOf(one, STRUNG.high);
      if (!tie) continue;
      const { trunk, y } = tie;
      this.posts.push({ x: trunk.x, z: trunk.z, y, radius: (a) => trunkRadius(trunk, a) });
    }
  }

  /**
   * Red thread, the kind that is tied round a wrist to keep a soul in: a twisted cord led
   * from the fence post to the first tree and on, twice round each trunk and away to the
   * next. Whoever wound it was shutting something in, or marking the way for themself.
   */
  private buildThread(grown: readonly Grown[]): void {
    const ties: Tie[] = [];
    for (const name of THREAD_WALL_TREES) {
      const tie = this.wallTies.get(name);
      if (tie) ties.push(tie);
    }
    const tied = grown
      .filter((g) => g.plant.thread !== undefined)
      .sort((a, b) => a.plant.thread! - b.plant.thread!);
    for (const g of tied) {
      const tie = this.tieOf(g);
      if (tie) ties.push(tie);
    }
    if (!ties.length) return;
    const random = seededRandom(1221);
    const out = { positions: [], normals: [], uvs: [], wind: [], indices: [] } as Parameters<
      typeof tube
    >[0];
    const strand = (path: Vector3[]) => lay(out, path, 0.0042, 5);
    const at = (tie: Tie, angle: number, y: number) => {
      const r = trunkRadius(tie.trunk, angle) + 0.008;
      return new Vector3(
        tie.trunk.x + Math.cos(angle) * r,
        tie.y + y,
        tie.trunk.z + Math.sin(angle) * r,
      );
    };
    // From a paling post at the gap.
    const post = new Vector3(FENCE_GAP.x + 0.02, 0, FENCE_GAP.minZ - 0.08);
    let from = new Vector3(post.x, this.border.terrainAt(post.x, post.z) + 1.18, post.z);
    for (let turn = 0; turn < 4; turn++) {
      const path: Vector3[] = [];
      for (let i = 0; i <= 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        path.push(
          new Vector3(
            post.x + Math.cos(a) * 0.092,
            from.y + turn * 0.011 + i * 0.0007,
            post.z + Math.sin(a) * 0.092,
          ),
        );
      }
      strand(path);
    }
    from = from.add(new Vector3(-0.09, 0.02, 0));
    ties.forEach((tie, n) => {
      const next = ties[n + 1]?.trunk ?? OLD_SHRINE;
      const enter = Math.atan2(from.z - tie.trunk.z, from.x - tie.trunk.x);
      const leave = Math.atan2(next.z - tie.trunk.z, next.x - tie.trunk.x);
      const y = TIED + (random() - 0.5) * 0.16;
      const sag = 0.03 + 0.05 * random();
      this.led.push({ from, to: at(tie, enter, y), sag });
      twisted(out, from, at(tie, enter, y), sag, 0.0042);
      // Twice and a bit round the bark, each turn lying a little over the last.
      let sweep = leave - enter;
      while (sweep < 0) sweep += Math.PI * 2;
      const total = sweep + Math.PI * 4;
      for (let k = 0; k < 3; k++) {
        const path: Vector3[] = [];
        const steps = Math.ceil(total / 0.2);
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          path.push(
            at(
              tie,
              enter + total * t,
              y + (t - 0.5) * 0.07 * Math.sin(Math.PI * t) + k * 0.011 + 0.02 * Math.sin(t * 9 + k),
            ),
          );
        }
        strand(path);
      }
      from = at(tie, leave, y);
    });
    this.threadEnd = from;

    const mesh = new Mesh("old_forest_thread", this.scene);
    const data = new VertexData();
    data.positions = out.positions;
    data.normals = out.normals;
    data.uvs = out.uvs;
    data.indices = out.indices;
    data.applyToMesh(mesh);
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    mesh.freezeWorldMatrix();
    this.meshes.push(mesh);
    this.thread = mesh;
  }

  // ------------------------------------------------------------- walls and ground

  private body(name: string, surface: string, shape: PhysicsShapeContainer | PhysicsShapeMesh) {
    const anchor = new TransformNode(name, this.scene);
    anchor.metadata = { surface };
    const body = new PhysicsBody(anchor, PhysicsMotionType.STATIC, false, this.scene);
    shape.material = { friction: 0.8 };
    body.shape = shape;
    this.bodies.push({ body, anchor });
  }

  private buildWalls(grown: readonly Grown[]): void {
    // The fence's one long box gives way to two, either side of the gap.
    this.scene.getTransformNodeByName(WEST_FENCE)?.physicsBody?.dispose();
    const shape = new PhysicsShapeContainer(this.scene);
    const box = (centre: Vector3, size: Vector3, yaw = 0) => {
      const child = new PhysicsShapeBox(
        centre,
        Quaternion.RotationAxis(Vector3.Up(), yaw),
        size,
        this.scene,
      );
      child.material = { friction: 0.8 };
      shape.addChild(child);
    };
    const { minX, maxX, minY, maxY } = FENCE;
    for (const [minZ, maxZ] of [
      [FENCE.minZ, FENCE_GAP.minZ],
      [FENCE_GAP.maxZ, FENCE.maxZ],
    ])
      box(
        new Vector3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2),
        new Vector3(maxX - minX, maxY - minY, maxZ - minZ),
      );
    for (const w of forestWalls()) {
      const dx = w.bx - w.ax,
        dz = w.bz - w.az;
      const length = Math.hypot(dx, dz);
      if (length < 1e-3) continue;
      // Thick outward, so its inner face lies on the line.
      box(
        new Vector3((w.ax + w.bx) / 2, 2.5, (w.az + w.bz) / 2),
        new Vector3(0.24, 11, length + 0.12),
        Math.atan2(dx, dz),
      );
    }
    for (const { plant, y } of grown) {
      if (!plant.solid) continue;
      const half = (plant.species === "fig" ? 0.9 : 0.4) * plant.scale;
      box(new Vector3(plant.x, y + 1.5, plant.z), new Vector3(half * 2, 5, half * 2), plant.yaw);
    }
    // The farm's own trees that stand where she now walks.
    for (const t of this.standing)
      if (forestDistance(t.x, t.z) < 0.8)
        box(new Vector3(t.x, 1.5, t.z), new Vector3(0.62, 5, 0.62));
    this.body("old_forest_walls_body", "teak", shape);
  }

  /** The floor she walks on past the authored terrain's own collider. */
  private buildFloorBody(): void {
    const floor = this.floor;
    const positions = floor?.getVerticesData("position");
    const indices = floor?.getIndices();
    if (!floor || !positions || !indices) return;
    const kept: number[] = [];
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3;
      if (forestDistance(positions[a], positions[a + 2]) < 4.5)
        kept.push(indices[i], indices[i + 1], indices[i + 2]);
    }
    const proxy = new Mesh("old_forest_floor_shape", this.scene);
    const data = new VertexData();
    data.positions = positions;
    data.indices = kept;
    data.applyToMesh(proxy);
    proxy.isVisible = false;
    proxy.isPickable = false;
    const shape = new PhysicsShapeMesh(proxy, this.scene);
    proxy.dispose();
    this.body("old_forest_floor_body", "leaves", shape);
  }
}
