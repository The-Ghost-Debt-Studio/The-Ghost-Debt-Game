import type { Scene } from "@babylonjs/core/scene";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { villageBrandTextureUrl } from "./VillageBrandLibrary";

/** A sheet's own frame: its middle, which way it faces, which way its picture stands up. */
interface Sheet {
  centre: Vector3;
  normal: Vector3;
  up: Vector3;
  right: Vector3;
  width: number;
  height: number;
  depth: number;
}

/**
 * The flat box of a sheet of paper, measured in the world. The village's plain papers were
 * exported without texture coordinates, so every picture given to them showed as the one
 * colour of its corner: Kanha's photograph stood in the shed as a blank brown board.
 */
function measureSheet(mesh: Mesh): Sheet | null {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!positions) return null;
  const world = mesh.computeWorldMatrix(true);
  const lo = new Vector3(Infinity, Infinity, Infinity);
  const hi = new Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < positions.length; i += 3) {
    const p = Vector3.FromArray(positions, i);
    lo.minimizeInPlace(p);
    hi.maximizeInPlace(p);
  }
  const axes = [Vector3.RightReadOnly, Vector3.UpReadOnly, Vector3.LeftHandedForwardReadOnly]
    .map((axis, i) => {
      const v = Vector3.TransformNormal(axis, world);
      const size = v.length() * (hi.asArray()[i] - lo.asArray()[i]);
      return { dir: v.normalize(), size };
    })
    .sort((a, b) => a.size - b.size);
  const [thin, a, b] = axes;
  const normal = thin.dir;
  // A standing sheet's picture stands; on a flat one it reads from the door, which is at +Z.
  const want = Math.abs(normal.y) > 0.7 ? new Vector3(0, 0, -1) : Vector3.UpReadOnly;
  const [tall, wide] =
    Math.abs(Vector3.Dot(a.dir, want)) > Math.abs(Vector3.Dot(b.dir, want)) ? [a, b] : [b, a];
  const up = tall.dir.scale(Math.sign(Vector3.Dot(tall.dir, want)) || 1);
  return {
    centre: Vector3.TransformCoordinates(lo.add(hi).scaleInPlace(0.5), world),
    normal,
    up,
    right: wide.dir,
    width: wide.size,
    height: tall.size,
    depth: thin.size,
  };
}

/** Lays a whole picture across both faces of a sheet that has no texture coordinates. */
export function layPictureOn(mesh: Mesh): boolean {
  if (mesh.isVerticesDataPresent(VertexBuffer.UVKind)) return false;
  const sheet = measureSheet(mesh);
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind);
  if (!sheet || !positions || !normals) return false;
  const world = mesh.getWorldMatrix();
  const uvs = new Float32Array((positions.length / 3) * 2);
  for (let i = 0; i < positions.length / 3; i++) {
    const p = Vector3.TransformCoordinates(Vector3.FromArray(positions, i * 3), world).subtract(
      sheet.centre,
    );
    const n = Vector3.TransformNormal(Vector3.FromArray(normals, i * 3), world);
    // Left to right as seen from that face (left-handed space).
    const right = Vector3.Cross(n, sheet.up);
    const side = Math.sign(Vector3.Dot(right, sheet.right)) || 1;
    uvs[i * 2] = 0.5 + (Vector3.Dot(p, sheet.right) * side) / sheet.width;
    uvs[i * 2 + 1] = 0.5 - Vector3.Dot(p, sheet.up) / sheet.height;
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvs, false);
  return true;
}

/**
 * Makes a bare standing board a framed photograph: the board is its wooden back, with the
 * print on the face turned to the door, a narrow moulding round it and a prop behind.
 * Returns the materials it made.
 */
export function frameStandingPhoto(scene: Scene, board: Mesh, print: PBRMaterial): PBRMaterial[] {
  const sheet = measureSheet(board);
  if (!sheet) return [];
  const wood = new PBRMaterial(`${board.name}_frame_wood`, scene);
  const map = (id: "prop_teak_aged_bc" | "prop_teak_aged_n") =>
    new Texture(villageBrandTextureUrl(id), scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
  wood.albedoTexture = map("prop_teak_aged_bc");
  wood.bumpTexture = map("prop_teak_aged_n");
  wood.albedoColor = new Color3(0.62, 0.52, 0.42);
  wood.roughness = 0.72;
  wood.metallic = 0;
  wood.maxSimultaneousLights = print.maxSimultaneousLights;

  // Its face looks out to the door (+Z), leaning back a little.
  const front = sheet.normal.scale(Math.sign(sheet.normal.z) || 1);
  const root = new TransformNode(`${board.name}_frame`, scene);
  root.position.copyFrom(sheet.centre);
  root.rotationQuaternion = Quaternion.FromRotationMatrix(
    // The frame's -Z is the face, as a Babylon plane's is.
    Matrix.FromValues(
      ...Vector3.Cross(sheet.up, front.scale(-1)).asArray(),
      0,
      ...sheet.up.asArray(),
      0,
      ...front.scale(-1).asArray(),
      0,
      0,
      0,
      0,
      1,
    ),
  );
  root.setParent(board.parent);
  const add = (mesh: Mesh, at: [number, number, number], material: PBRMaterial) => {
    mesh.parent = root;
    mesh.position.set(...at);
    mesh.material = material;
    mesh.isPickable = false;
    return mesh;
  };
  const { width: w, height: h, depth: d } = sheet;
  add(
    CreatePlane(`${board.name}_print`, { width: w, height: h }, scene),
    [0, 0, -d / 2 - 0.0015],
    print,
  );
  // A plane's picture has v up; this print's maps are loaded with v down.
  const face = root.getChildMeshes()[0] as Mesh;
  face.setVerticesData(VertexBuffer.UVKind, [0, 1, 1, 1, 1, 0, 0, 0]);
  const rail = 0.017;
  const thick = d + 0.016;
  const box = (name: string, size: [number, number, number], at: [number, number, number]) =>
    add(
      CreateBox(
        `${board.name}_${name}`,
        { width: size[0], height: size[1], depth: size[2] },
        scene,
      ),
      at,
      wood,
    );
  for (const side of [-1, 1]) {
    box("stile", [rail, h + rail * 2, thick], [(side * (w + rail)) / 2, 0, -0.003]);
    box("rail", [w, rail, thick], [0, (side * (h + rail)) / 2, -0.003]);
  }
  // The prop that holds it up from behind.
  box("prop", [0.028, h * 0.86, 0.006], [0, -h * 0.05, d / 2 + 0.034]).rotation.x = -0.26;
  board.material = wood;
  layPictureOn(board);
  // She looks down on it from standing height: let it lean well back on its prop, its foot
  // where it was.
  const foot = new Vector3(0, -h / 2, 0);
  const before = Vector3.TransformCoordinates(foot, root.computeWorldMatrix(true));
  board.setParent(root);
  root.rotate(Vector3.RightReadOnly, 0.42);
  const after = Vector3.TransformCoordinates(foot, root.computeWorldMatrix(true));
  root.setAbsolutePosition(root.getAbsolutePosition().add(before.subtract(after)));
  root.computeWorldMatrix(true);
  return [wood];
}
