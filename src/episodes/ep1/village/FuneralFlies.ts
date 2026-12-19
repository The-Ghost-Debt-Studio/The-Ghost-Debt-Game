import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";
import { FLIES } from "../data/funeralProps";

/** A place a fly can sit: the point, and which way is up off it. */
export interface Perch {
  at: Vector3;
  up: Vector3;
}

interface Fly {
  perch: Perch;
  phase: number;
  reach: number;
  heading: number;
  /** 0 sitting, 1 fully in the air. */
  air: number;
  /** Seconds it stays up once nothing disturbs it. */
  up: number;
  nextTurn: number;
}

/**
 * The flies on the food left out at the funeral. Nothing but Sora moves them: as she walks up
 * they lift and wander over the dish, and when she has stood still a while they come down again
 * where they were.
 */
export class FuneralFlies {
  readonly mesh: Mesh;
  private readonly flies: Fly[];
  private readonly matrices: Float32Array;
  private readonly last = new Vector3(Infinity, 0, 0);
  private time = 0;
  private pace = 0;
  private readonly rand = seededRandom(1932);

  constructor(scene: Scene, perches: readonly Perch[]) {
    this.flies = perches.map((perch) => ({
      perch,
      phase: this.rand() * 100,
      reach: 0.07 + this.rand() * 0.13,
      heading: this.rand() * Math.PI * 2,
      air: 0,
      up: 0,
      nextTurn: 1 + this.rand() * 6,
    }));
    this.matrices = new Float32Array(this.flies.length * 16);
    this.mesh = flyMesh(scene);
    this.mesh.isPickable = false;
    this.flies.forEach((fly, i) => this.place(fly, i));
    this.mesh.thinInstanceSetBuffer("matrix", this.matrices, 16, false);
    this.mesh.thinInstanceRefreshBoundingInfo(false);
    this.mesh.alwaysSelectAsActiveMesh = true;
  }

  /** How many are off their dish. */
  get aloft(): number {
    return this.flies.filter((fly) => fly.air > 0.05).length;
  }

  update(dt: number, eye: Vector3): void {
    if (dt <= 0 || !this.flies.length) return;
    this.time += dt;
    const moved = Number.isFinite(this.last.x) ? Vector3.Distance(this.last, eye) / dt : 0;
    this.last.copyFrom(eye);
    this.pace += (moved - this.pace) * Math.min(1, dt * 6);
    let drawn = false;
    this.flies.forEach((fly, i) => {
      const { at } = fly.perch;
      const away = Math.hypot(at.x - eye.x, at.z - eye.z);
      if (away > FLIES.seen || Math.abs(at.y - eye.y) > 2.2) {
        fly.air = fly.up = 0;
        return;
      }
      drawn = true;
      if (away < FLIES.near && this.pace > FLIES.stir) fly.up = 2.2 + fly.reach * 14;
      fly.up = Math.max(0, fly.up - dt);
      const to = fly.up > 0 ? 1 : 0;
      fly.air += (to - fly.air) * Math.min(1, dt * (to ? 5 : 1.5));
      if (!to && fly.air < 0.004) fly.air = 0;
      // Sitting, it turns on the spot now and then and is still again.
      fly.nextTurn -= dt;
      if (fly.air === 0 && fly.nextTurn <= 0) {
        fly.heading += (this.rand() - 0.5) * 2.4;
        fly.nextTurn = 1.5 + this.rand() * 7;
      }
      this.place(fly, i);
    });
    if (this.mesh.isEnabled() !== drawn) this.mesh.setEnabled(drawn);
    if (drawn) this.mesh.thinInstanceBufferUpdated("matrix");
  }

  private readonly point = new Vector3();
  private readonly turn = new Quaternion();
  private readonly tilt = new Quaternion();
  private readonly size = Vector3.One();
  private readonly world = new Matrix();

  private place(fly: Fly, i: number): void {
    const { at, up } = fly.perch;
    const t = this.time + fly.phase;
    const { air, reach } = fly;
    // Three loops out of step with each other: never the same way round twice.
    const x = reach * (Math.sin(t * 5.3) + 0.6 * Math.sin(t * 11.7 + 1)) * air;
    const z = reach * (Math.cos(t * 4.7) + 0.6 * Math.sin(t * 9.1 + 2)) * air;
    const y = (0.13 + reach * (0.7 + 0.8 * Math.sin(t * 3.9 + 3))) * air;
    this.point.set(at.x + x, at.y + y, at.z + z);
    const way = air > 0.05 ? Math.atan2(Math.cos(t * 5.3), -Math.sin(t * 4.7)) : fly.heading;
    Quaternion.RotationAxisToRef(Vector3.UpReadOnly, way, this.turn);
    Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly, up, this.tilt);
    Quaternion.SlerpToRef(this.tilt, Quaternion.Identity(), air, this.tilt);
    this.tilt.multiplyToRef(this.turn, this.turn);
    Matrix.ComposeToRef(this.size, this.turn, this.point, this.world);
    this.world.copyToArray(this.matrices, i * 16);
  }

  dispose(): void {
    this.mesh.dispose(false, true);
  }
}

/** A house fly 7 mm long: head, thorax and abdomen, and two wings folded back over them. */
function flyMesh(scene: Scene): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const colors: number[] = [];
  const blob = (y: number, z: number, rx: number, ry: number, rz: number, shade: number): void => {
    const rings = 4;
    const sides = 7;
    const base = positions.length / 3;
    for (let r = 0; r <= rings; r++) {
      const a = (Math.PI * r) / rings;
      for (let s = 0; s <= sides; s++) {
        const b = (Math.PI * 2 * s) / sides;
        positions.push(
          rx * Math.sin(a) * Math.cos(b),
          y + ry * Math.sin(a) * Math.sin(b),
          z + rz * Math.cos(a),
        );
        colors.push(shade, shade, shade * 1.1, 1);
      }
    }
    for (let r = 0; r < rings; r++)
      for (let s = 0; s < sides; s++) {
        const i = base + r * (sides + 1) + s;
        indices.push(i, i + 1, i + sides + 1, i + 1, i + sides + 2, i + sides + 1);
      }
  };
  blob(0.0016, 0.0027, 0.0011, 0.0009, 0.0008, 0.05);
  blob(0.0018, 0.0009, 0.0012, 0.0012, 0.0015, 0.03);
  blob(0.0016, -0.0018, 0.0013, 0.0011, 0.0021, 0.022);
  for (const side of [-1, 1]) {
    const i = positions.length / 3;
    positions.push(side * 0.0006, 0.0028, 0.0012, side * 0.003, 0.0025, -0.0032);
    positions.push(side * 0.0008, 0.0029, -0.0046, side * 0.0002, 0.0029, -0.001);
    for (let k = 0; k < 4; k++) colors.push(0.2, 0.2, 0.21, 1);
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.colors = colors;
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  data.normals = normals;
  const mesh = new Mesh("funeral_flies", scene);
  data.applyToMesh(mesh);
  const material = new PBRMaterial("M_funeral_flies", scene);
  material.albedoColor = Color3.White();
  material.roughness = 0.45;
  material.metallic = 0;
  material.backFaceCulling = false;
  material.twoSidedLighting = true;
  mesh.material = material;
  mesh.useVertexColors = mesh.isVerticesDataPresent(VertexBuffer.ColorKind);
  return mesh;
}
