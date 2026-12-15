import type { Scene } from "@babylonjs/core/scene";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { loadCachedGlb } from "@/core/areaLoader";

/**
 * The episode's three wardrobes, each its own piece of furniture (December 2026;
 * tools/areas/build-wardrobes.py): Sok's rosewood one with lotus medallions, Kanha's
 * painted celadon one with trailing vines, and the Art Deco one in Sora's bedroom.
 */
export type WardrobeStyle = "sok" | "kanha" | "sora";

/** Where the doors hang (m): either side of the middle, and before the carcase's centre. */
const HINGES: Record<WardrobeStyle, { x: number; z: number }> = {
  sok: { x: 0.444, z: 0.405 },
  kanha: { x: 0.444, z: 0.405 },
  sora: { x: 0.548, z: 0.302 },
};

/** Where the doors' brass handles are when shut: `proud` is how far before the hinge (m). */
const HANDLES = { aside: 0.056, low: 0.92, high: 1.29 } as const;
const PROUD: Record<WardrobeStyle, number> = { sok: 0.0173, kanha: 0.0173, sora: 0.0145 };

/** Doors open past square, so that what hangs inside is plain to see (radians). */
const WIDE = 1.85;
const OPEN_SECONDS = 0.6;
const SHUT_SECONDS = 0.55;

/** Whoever opens it keeps this far from its middle while the doors swing (m). */
const CLEAR_OF_DOORS = 1.04;

const ease = (t: number) => t * t * (3 - 2 * t);

/** Anything with a wardrobe's two doors, for whoever opens them. */
export class CarvedWardrobe {
  /** Its floor's centre; the front is the root's +Z. */
  readonly root: TransformNode;
  /** The hinges: the door at -X (her left hand, seen from inside), then the one at +X. */
  readonly doors: readonly [TransformNode, TransformNode];
  readonly meshes: readonly Mesh[];
  readonly doorMeshes: readonly Mesh[];
  /** The handles alone, over the doors they belong to: what lights up when she looks. */
  readonly handles: readonly Mesh[];
  /** 0 shut, 1 wide open: how far they are, and where they are going. */
  open = 0;
  target = 0;

  static load(scene: Scene, style: WardrobeStyle): Promise<AssetContainer> {
    return loadCachedGlb(
      `${import.meta.env.BASE_URL}assets/ep1/wardrobe_${style}.glb`,
      scene,
      `ep1_wardrobe_${style}`,
    );
  }

  constructor(
    scene: Scene,
    asset: AssetContainer,
    readonly style: WardrobeStyle,
    name: string,
    at: Vector3,
    yaw: number,
  ) {
    asset.addAllToScene();
    const root = (this.root = new TransformNode(name, scene));
    for (const node of asset.rootNodes) node.parent = root;
    const hinge = HINGES[style];
    const doors = [-1, 1].map((side) => {
      const node = new TransformNode(`${name}_hinge_${side < 0 ? "a" : "b"}`, scene);
      node.parent = root;
      node.position.set(side * hinge.x, 0, hinge.z);
      return node;
    });
    this.doors = [doors[0], doors[1]];
    const meshes: Mesh[] = [];
    const leaves: Mesh[] = [];
    for (const mesh of asset.meshes) {
      if (!(mesh instanceof Mesh) || !mesh.getTotalVertices()) continue;
      meshes.push(mesh);
      mesh.receiveShadows = true;
      const door = /_door_([ab])/.exec(`${mesh.name} ${mesh.parent?.name ?? ""}`);
      if (door) {
        leaves.push(mesh);
        mesh.computeWorldMatrix(true);
        mesh.setParent(this.doors[door[1] === "a" ? 0 : 1], true);
      }
      const material = mesh.material;
      if (!(material instanceof PBRMaterial)) continue;
      material.backFaceCulling = true;
      material.maxSimultaneousLights = 8;
      for (const texture of material.getActiveTextures())
        if (texture instanceof Texture) texture.anisotropicFilteringLevel = 8;
    }
    this.meshes = meshes;
    this.doorMeshes = leaves;
    this.handles = leaves
      .map((leaf) => this.handleOf(leaf))
      .filter((handle): handle is Mesh => !!handle);
    root.position.copyFrom(at);
    root.rotation.y = yaw;
    root.computeWorldMatrix(true);
    this.swing(0);
  }

  get isOpen(): boolean {
    return this.target > 0.5;
  }

  /** The doors, on their way; `tremor` (radians) shakes them while they are shut. */
  update(dt: number, tremor = 0): void {
    if (this.open !== this.target) {
      const rate = dt / (this.target > this.open ? OPEN_SECONDS : SHUT_SECONDS);
      this.open =
        this.target > this.open
          ? Math.min(this.target, this.open + rate)
          : Math.max(this.target, this.open - rate);
    }
    this.swing(this.open < 0.1 ? Math.abs(tremor) : 0);
  }

  /**
   * The doors swing outwards: where someone standing at `feet` is pushed to by now, out of
   * their way, or null if they are clear already.
   */
  pushBack(feet: Vector3, dt: number): Vector3 | null {
    if (this.open === this.target) return null;
    const { position: at, rotation } = this.root;
    if (Math.abs(feet.y - at.y) > 0.5) return null;
    const sin = Math.sin(rotation.y);
    const cos = Math.cos(rotation.y);
    const dx = feet.x - at.x;
    const dz = feet.z - at.z;
    const before = dx * sin + dz * cos;
    const aside = dx * cos - dz * sin;
    const half = HINGES[this.style].x + 0.3;
    if (before < 0.3 || before >= CLEAR_OF_DOORS || Math.abs(aside) > half) return null;
    const step = Math.min(CLEAR_OF_DOORS - before, dt * 2.2);
    return feet.add(new Vector3(sin * step, 0, cos * step));
  }

  /** Torn open at once, both doors. */
  fling(): void {
    this.open = this.target = 1;
    this.swing(0.12);
  }

  /** The door's handle as a mesh of its own, so that its glow need not wash over the wood. */
  private handleOf(leaf: Mesh): Mesh | null {
    const positions = leaf.getVerticesData(VertexBuffer.PositionKind);
    const normals = leaf.getVerticesData(VertexBuffer.NormalKind);
    const uvs = leaf.getVerticesData(VertexBuffer.UVKind);
    const indices = leaf.getIndices();
    if (!positions || !normals || !uvs || !indices) return null;
    const matrix = leaf.computeWorldMatrix(true);
    const proud = HINGES[this.style].z + PROUD[this.style];
    const at = new Vector3();
    const normal = new Vector3();
    const taken = new Map<number, number>();
    const data = { positions: [] as number[], normals: [] as number[], uvs: [] as number[] };
    const faces: number[] = [];
    const onHandle = (i: number) => {
      Vector3.TransformCoordinatesFromFloatsToRef(
        positions[i * 3],
        positions[i * 3 + 1],
        positions[i * 3 + 2],
        matrix,
        at,
      );
      return (
        Math.abs(at.x) < HANDLES.aside && at.y > HANDLES.low && at.y < HANDLES.high && at.z > proud
      );
    };
    const take = (i: number) => {
      const known = taken.get(i);
      if (known !== undefined) return known;
      onHandle(i);
      Vector3.TransformNormalFromFloatsToRef(
        normals[i * 3],
        normals[i * 3 + 1],
        normals[i * 3 + 2],
        matrix,
        normal,
      );
      normal.normalize();
      data.positions.push(at.x, at.y, at.z);
      data.normals.push(normal.x, normal.y, normal.z);
      data.uvs.push(uvs[i * 2], uvs[i * 2 + 1]);
      taken.set(i, taken.size);
      return taken.size - 1;
    };
    for (let f = 0; f < indices.length; f += 3)
      if (onHandle(indices[f]) && onHandle(indices[f + 1]) && onHandle(indices[f + 2]))
        faces.push(take(indices[f]), take(indices[f + 1]), take(indices[f + 2]));
    if (!faces.length) return null;
    const handle = new Mesh(`${leaf.name}_handle`, leaf.getScene());
    const vertexData = new VertexData();
    Object.assign(vertexData, data, { indices: faces });
    vertexData.applyToMesh(handle);
    handle.material = leaf.material;
    handle.sideOrientation = leaf.sideOrientation;
    handle.position.z = 0.0004;
    handle.setParent(leaf.parent);
    handle.receiveShadows = true;
    return handle;
  }

  private swing(extra: number): void {
    const angle = ease(this.open) * WIDE + extra;
    this.doors[0].rotation.y = -angle;
    this.doors[1].rotation.y = angle;
  }
}
