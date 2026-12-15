import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import type { TurnedWork } from "@/shared/TurnedWork";
import { Surfacer, type Surface } from "./FuneralTextures";

/**
 * The level's small pieces, to be remade before the statics are merged: what is there, by
 * material and name; what goes; and what stands in its place.
 */
export class LevelParts {
  readonly surfacer: Surfacer;

  constructor(
    private readonly scene: Scene,
    private readonly container: AssetContainer,
  ) {
    this.surfacer = new Surfacer(scene);
  }

  readonly live = (): Mesh[] =>
    this.container.meshes.filter(
      (m): m is Mesh => m instanceof Mesh && m.isEnabled() && m.getTotalVertices() > 0,
    );

  readonly named = (material: string, name: RegExp): Mesh[] =>
    this.live().filter((m) => m.material?.name === material && name.test(m.name));

  readonly spent = (meshes: readonly Mesh[]): void => {
    for (const mesh of meshes) {
      const index = this.container.meshes.indexOf(mesh);
      if (index >= 0) this.container.meshes.splice(index, 1);
      mesh.dispose();
    }
  };

  /** A material of the level, if it has one of that name. */
  readonly stuff = (name: string): PBRMaterial | null => {
    const found = this.container.materials.find((m) => m.name === name);
    return found instanceof PBRMaterial ? found : null;
  };

  readonly own = (name: string, surface: Surface): PBRMaterial => {
    const made = new PBRMaterial(name, this.scene);
    this.surfacer.dress(made, surface);
    made.maxSimultaneousLights = 8;
    this.container.materials.push(made);
    return made;
  };

  readonly add = (work: TurnedWork, name: string, material: PBRMaterial): Mesh => {
    const mesh = work.build(name, this.scene);
    mesh.material = material;
    this.container.meshes.push(mesh);
    return mesh;
  };
}

/**
 * Keeps only the faces of `mesh` whose middles (in the world) pass `keep`: for taking one piece
 * out of a mesh the level shares among many. False when nothing is left.
 */
export function keepFaces(mesh: Mesh, keep: (centre: Vector3) => boolean): boolean {
  const indices = mesh.getIndices();
  const points = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!indices || !points) return false;
  const world = mesh.computeWorldMatrix(true);
  const at = (i: number) => Vector3.TransformCoordinates(Vector3.FromArray(points, i * 3), world);
  const kept: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const centre = at(indices[i])
      .addInPlace(at(indices[i + 1]))
      .addInPlace(at(indices[i + 2]))
      .scaleInPlace(1 / 3);
    if (keep(centre)) kept.push(indices[i], indices[i + 1], indices[i + 2]);
  }
  if (!kept.length) return false;
  if (kept.length === indices.length) return true;
  if (mesh.geometry && mesh.geometry.meshes.length > 1) mesh.makeGeometryUnique();
  mesh.setIndices(kept);
  mesh.refreshBoundingInfo();
  return true;
}

/** One separate piece of a mesh (a run of faces that share corners): its world bounds. */
export interface Piece {
  lo: Vector3;
  hi: Vector3;
  centre: Vector3;
}

/**
 * The separate pieces of `mesh`, and which piece each of its faces is part of. Corners at one
 * place are one corner, whatever their normals or UVs say.
 */
export function pieces(mesh: Mesh): { pieces: Piece[]; ofFace: number[] } {
  const indices = mesh.getIndices();
  const points = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!indices || !points) return { pieces: [], ofFace: [] };
  const world = mesh.computeWorldMatrix(true);
  const count = points.length / 3;
  const key = (i: number): string =>
    `${Math.round(points[i * 3] * 2e4)},${Math.round(points[i * 3 + 1] * 2e4)},${Math.round(points[i * 3 + 2] * 2e4)}`;
  const root = Array.from({ length: count }, (_, i) => i);
  const find = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  const join = (a: number, b: number): void => {
    root[find(b)] = find(a);
  };
  const first = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    const k = key(i);
    const seen = first.get(k);
    if (seen === undefined) first.set(k, i);
    else join(seen, i);
  }
  for (let t = 0; t < indices.length; t += 3) {
    join(indices[t], indices[t + 1]);
    join(indices[t], indices[t + 2]);
  }
  const number = new Map<number, number>();
  const found: Piece[] = [];
  for (let i = 0; i < count; i++) {
    const at = Vector3.TransformCoordinates(Vector3.FromArray(points, i * 3), world);
    const r = find(i);
    let n = number.get(r);
    if (n === undefined) {
      n = found.length;
      number.set(r, n);
      found.push({ lo: at.clone(), hi: at.clone(), centre: Vector3.Zero() });
    } else {
      found[n].lo.minimizeInPlace(at);
      found[n].hi.maximizeInPlace(at);
    }
  }
  for (const piece of found) piece.centre = piece.lo.add(piece.hi).scaleInPlace(0.5);
  const ofFace: number[] = [];
  for (let t = 0; t < indices.length; t += 3) ofFace.push(number.get(find(indices[t]))!);
  return { pieces: found, ofFace };
}

/** Drops the pieces of `mesh` that `drop` picks. False when nothing is left. */
export function dropPieces(mesh: Mesh, drop: (piece: Piece) => boolean): boolean {
  const indices = mesh.getIndices();
  if (!indices) return true;
  const { pieces: found, ofFace } = pieces(mesh);
  const kept: number[] = [];
  ofFace.forEach((n, f) => {
    if (!drop(found[n])) kept.push(indices[f * 3], indices[f * 3 + 1], indices[f * 3 + 2]);
  });
  if (!kept.length) return false;
  if (kept.length < indices.length) {
    if (mesh.geometry && mesh.geometry.meshes.length > 1) mesh.makeGeometryUnique();
    mesh.setIndices(kept);
    mesh.refreshBoundingInfo();
  }
  return true;
}
