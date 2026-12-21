import { describe, expect, it } from "vitest";
import { CreateSphereVertexData } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { mendFaces, type Faces } from "@/render/mendFaces";

/** A wall of four squares, looking along -z as a Babylon plane does, one metre to its picture. */
function wall(): Faces {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let x = 0; x < 4; x++) {
    const at = positions.length / 3;
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      positions.push(x + u, v, 0);
      uvs.push(x + u, v);
    }
    indices.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  const normals = positions.map((_, i) => (i % 3 === 2 ? -1 : 0));
  return {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    uvs: Float32Array.from(uvs),
    indices: Uint32Array.from(indices),
  };
}

describe("mending cut-down bark", () => {
  it("leaves a sound surface as it is, wound as Babylon winds its own", () => {
    const { positions, normals, uvs, indices } = CreateSphereVertexData({ segments: 8 });
    const ball: Faces = {
      positions: Float32Array.from(positions!),
      normals: Float32Array.from(normals!),
      uvs: Float32Array.from(uvs!),
      indices: Uint32Array.from(indices!),
    };
    expect(mendFaces(ball).indices).toEqual(ball.indices);
    expect(mendFaces(wall())).toEqual(wall());
  });

  it("turns back just the face that is wound against its normals", () => {
    const hurt = wall();
    [hurt.indices[4], hurt.indices[5]] = [hurt.indices[5], hurt.indices[4]];
    expect(mendFaces(hurt)).toEqual(wall());
  });

  it("gives a face its own normal where they point elsewhere", () => {
    const hurt = wall();
    for (let i = 0; i < 4; i++) hurt.normals.set([0, 0.98, -0.2], i * 3);
    const mended = mendFaces(hurt);
    for (const i of mended.indices.slice(0, 6))
      expect(mended.normals[i * 3 + 2]).toBeCloseTo(-1, 5);
  });

  it("lays a face that kept one dot of its picture on a piece as big as its neighbours'", () => {
    const hurt = wall();
    for (let i = 0; i < 4; i++) hurt.uvs!.set([0.5, 0.5], i * 2);
    const { uvs, indices } = mendFaces(hurt);
    const [a, b, c] = [...indices.slice(0, 3)].map((i) => [uvs![i * 2], uvs![i * 2 + 1]]);
    const shown = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    expect(Math.abs(shown)).toBeCloseTo(1, 5);
  });
});
