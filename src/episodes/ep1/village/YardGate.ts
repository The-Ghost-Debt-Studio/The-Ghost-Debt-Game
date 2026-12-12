import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { addStaticBox } from "../../../core/physics";
import { boxUvs, type Surface } from "./FuneralTextures";
import { keepFaces, type LevelParts } from "./LevelParts";

/**
 * The gate in the house's yard fence, where the cart track comes in (tools/areas/farmstead.py
 * `house_border`): until now two bark logs and a hewn lintel, its leaves long gone. The user,
 * Dec 11, 2026: "improve the gate Infront of the main house too." Now it is a carpenter's gate
 * like the farm's: squared hardwood posts on cement collars with pyramid caps, a lintel with a
 * capping board and knee braces, and two picket leaves on hand-forged strap hinges, stood open
 * into the yard (the family left them so for the mourners) so the track stays clear.
 */

/** The gap's posts (Babylon x) and the fence line (z). The ground there is level, at 0. */
const POST_X = 1.99;
const LINE_Z = -2.99;
const POST = 0.17;
const POST_TOP = 2.42;
const LINTEL_Y = 2.2;
/** The hinges' line, on the yard side of the posts. */
const HINGE_X = POST_X - POST / 2 - 0.012;
const HINGE_Z = LINE_Z - POST / 2 + 0.02;
const LEAF_W = HINGE_X - 0.03;
const LEAF_H = 1.22;
const LEAF_FOOT = 0.1;
/** How far the leaves stand open (radians from shut): a little past square, toward the fence. */
const OPEN = (100 * Math.PI) / 180;

const surface = (map: string, tint: string, relief = 1, metallic = 0): Surface => ({
  map,
  worn: true,
  metres: 0,
  tint,
  roughness: 1,
  metallic,
  relief,
});

/** Where the posts and the open leaves stand, for their colliders. */
interface Solid {
  name: string;
  size: [number, number, number];
  at: Vector3;
  turn: number;
}

/** A leaf's turn about its hinge: its free end runs inward when shut, into the yard when open. */
const leafTurn = (side: -1 | 1): number => (side > 0 ? Math.PI - OPEN : OPEN);

function solids(): Solid[] {
  const out: Solid[] = [];
  for (const side of [-1, 1] as const) {
    out.push({
      name: `yard_gate_post_solid_${side}`,
      size: [POST, POST_TOP, POST],
      at: new Vector3(side * POST_X, POST_TOP / 2, LINE_Z),
      turn: 0,
    });
    const turn = leafTurn(side);
    const along = new Vector3(Math.cos(turn), 0, -Math.sin(turn));
    out.push({
      name: `yard_gate_leaf_solid_${side}`,
      size: [LEAF_W, LEAF_FOOT + LEAF_H, 0.08],
      at: new Vector3(side * HINGE_X, (LEAF_FOOT + LEAF_H) / 2 + 0.02, HINGE_Z).addInPlace(
        along.scale(LEAF_W / 2 + 0.02),
      ),
      turn,
    });
  }
  return out;
}

/**
 * A box whose UVs run in metres along `grain` (0 x, 1 y, 2 z) on every face that grain lies
 * across: `along` says whether the map's grain runs in its u or its v.
 */
function timber(
  scene: Scene,
  name: string,
  size: [number, number, number],
  grain: 0 | 1 | 2,
  metres: number,
  along: "u" | "v",
  offset: [number, number] = [0, 0],
): Mesh {
  const mesh = CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, scene);
  const points = mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind)!;
  const uvs: number[] = [];
  for (let i = 0; i < points.length / 3; i++) {
    const n = [
      Math.abs(normals[i * 3]),
      Math.abs(normals[i * 3 + 1]),
      Math.abs(normals[i * 3 + 2]),
    ];
    const face = n[0] > n[1] && n[0] > n[2] ? 0 : n[1] > n[2] ? 1 : 2;
    const plane = [0, 1, 2].filter((a) => a !== face);
    const first = plane.includes(grain)
      ? grain
      : size[plane[0]] >= size[plane[1]]
        ? plane[0]
        : plane[1];
    const second = plane.find((a) => a !== first)!;
    const g = points[i * 3 + first] / metres + offset[0];
    const c = points[i * 3 + second] / metres + offset[1];
    if (along === "u") uvs.push(g, c);
    else uvs.push(c, g);
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvs);
  return mesh;
}

/** Builds the yard gate and takes the old logs and lintel away. Runs before the batching. */
export function buildYardGate(scene: Scene, container: AssetContainer, parts: LevelParts): boolean {
  const logs = parts.live().filter((m) => m.name === "fs_yard_fence_rk_bark");
  if (!logs.length) return false;
  parts.spent(logs);
  for (const hewn of parts.live().filter((m) => m.name === "fs_yard_fence_rk_hewn"))
    keepFaces(hewn, (c) => !(Math.abs(c.x) < 2.7 && c.y > 1.8 && Math.abs(c.z - LINE_Z) < 0.4));

  const post = parts.own("M_yg_post", surface("vd_post", "#c4b4a2"));
  const beam = parts.own("M_yg_timber", surface("vd_beam", "#b09a84"));
  const boards = parts.own("M_yg_boards", surface("vd_plank", "#bca58d"));
  const iron = parts.own("M_yg_iron", surface("vd_hardware", "#8c847c", 0.9, 0.5));
  const cement = parts.own("M_yg_footing", surface("vd_render", "#b2a898", 0.9));
  const made = new Map<PBRMaterial, Mesh[]>();
  const pivots: TransformNode[] = [];
  const put = (mesh: Mesh, material: PBRMaterial) => {
    const list = made.get(material);
    if (list) list.push(mesh);
    else made.set(material, [mesh]);
  };

  // The posts, set 0.35 m into the ground in cement collars, each with a pyramid cap.
  for (const side of [-1, 1] as const) {
    const x = side * POST_X;
    const shaft = timber(scene, "yg_post", [POST, POST_TOP + 0.35, POST], 1, 1.1, "v", [
      side > 0 ? 0.37 : 0,
      0,
    ]);
    shaft.position.set(x, (POST_TOP - 0.35) / 2, LINE_Z);
    put(shaft, post);
    const collar = CreateBox("yg_collar", { width: 0.32, height: 0.14, depth: 0.32 }, scene);
    collar.position.set(x, 0.04, LINE_Z);
    put(collar, cement);
    const cap = CreateCylinder(
      "yg_cap",
      { diameterTop: 0.02, diameterBottom: 0.27, height: 0.1, tessellation: 4 },
      scene,
    );
    cap.rotation.y = Math.PI / 4;
    cap.position.set(x, POST_TOP + 0.05, LINE_Z);
    put(cap, beam);
    // A knee brace from each post up under the lintel, pegged.
    const knee = timber(scene, "yg_knee", [0.4, 0.065, 0.075], 0, 0.9, "u", [side * 0.3, 0.2]);
    const tilt = Math.PI / 4;
    knee.rotation.z = -side * tilt;
    knee.position.set(
      side * (POST_X - POST / 2 - 0.2 * Math.cos(tilt)),
      LINTEL_Y - 0.075 - 0.2 * Math.sin(tilt),
      LINE_Z,
    );
    put(knee, beam);
    // The pintles the leaves hang on, driven into the post.
    for (const y of [LEAF_FOOT + 0.14, LEAF_FOOT + LEAF_H - 0.14]) {
      const pin = CreateCylinder(
        "yg_pintle",
        { diameter: 0.02, height: 0.09, tessellation: 8 },
        scene,
      );
      pin.position.set(side * HINGE_X, y + 0.03, HINGE_Z);
      put(pin, iron);
      const spike = CreateBox(
        "yg_pintle_spike",
        { width: 0.05, height: 0.022, depth: 0.022 },
        scene,
      );
      spike.position.set(side * (HINGE_X + 0.03), y, HINGE_Z + 0.004);
      put(spike, iron);
    }
  }

  // The lintel across, a capping board on it to keep the rain off its top.
  const lintel = timber(scene, "yg_lintel", [4.45, 0.15, 0.15], 0, 1.3, "u", [0.2, 0.4]);
  lintel.position.set(0, LINTEL_Y, LINE_Z);
  put(lintel, beam);
  const capping = timber(scene, "yg_lintel_cap", [4.7, 0.03, 0.24], 0, 1.2, "u", [0.6, 0.1]);
  capping.position.set(0, LINTEL_Y + 0.09, LINE_Z);
  put(capping, boards);
  for (const side of [-1, 1] as const) {
    const peg = CreateCylinder("yg_peg", { diameter: 0.024, height: 0.16, tessellation: 8 }, scene);
    peg.rotation.x = Math.PI / 2;
    peg.position.set(side * (POST_X - POST / 2 - 0.29), LINTEL_Y - 0.02, LINE_Z);
    put(peg, beam);
  }

  // The leaves: a frame of stiles and rails, pickets on its outer face, a brace from the
  // hinge's foot, strap hinges round the pintles. Built shut along +x from the hinge, then
  // swung open about it.
  for (const side of [-1, 1] as const) {
    const pivot = new TransformNode(`yg_leaf_${side}`, scene);
    pivot.position.set(side * HINGE_X, 0, HINGE_Z);
    pivot.rotation.y = leafTurn(side);
    // Shut, the pickets face the track: the right leaf, turned the other way about, carries
    // them on its other face.
    const face = side > 0 ? -1 : 1;
    const leaf: [Mesh, PBRMaterial][] = [];
    const stile = (x: number, seed: number) => {
      const m = timber(scene, "yg_stile", [0.07, LEAF_H, 0.05], 1, 1, "u", [seed, 0.3]);
      m.position.set(x, LEAF_FOOT + LEAF_H / 2, 0);
      leaf.push([m, beam]);
    };
    stile(0.05, 0.1);
    stile(LEAF_W - 0.035, 0.6);
    const inner = LEAF_W - 0.155;
    for (const [y, seed] of [
      [LEAF_FOOT + 0.14, 0.2],
      [LEAF_FOOT + LEAF_H - 0.14, 0.7],
    ] as const) {
      const rail = timber(scene, "yg_rail", [inner, 0.08, 0.045], 0, 1.1, "u", [seed, 0.1]);
      rail.position.set(0.085 + inner / 2, y, 0);
      leaf.push([rail, beam]);
    }
    // The brace, rising from the hinge side's foot toward the free end.
    const bx0 = 0.12;
    const by0 = LEAF_FOOT + 0.2;
    const bx1 = LEAF_W - 0.1;
    const by1 = LEAF_FOOT + LEAF_H - 0.2;
    const brace = timber(
      scene,
      "yg_brace",
      [Math.hypot(bx1 - bx0, by1 - by0), 0.075, 0.04],
      0,
      1.1,
      "u",
      [0.4, 0.5],
    );
    brace.rotation.z = Math.atan2(by1 - by0, bx1 - bx0);
    brace.position.set((bx0 + bx1) / 2, (by0 + by1) / 2, 0);
    leaf.push([brace, beam]);
    // Pickets on the face away from the yard, their tops cut to a point.
    const pickets = 14;
    const pw = 0.085;
    const span = LEAF_W - 0.03 - pw;
    for (let k = 0; k < pickets; k++) {
      const x = 0.02 + pw / 2 + (k / (pickets - 1)) * span;
      const h = LEAF_H + 0.04;
      const picket = timber(scene, "yg_picket", [pw, h, 0.02], 1, 1, "u", [k * 0.31, k * 0.17]);
      picket.position.set(x, LEAF_FOOT - 0.04 + h / 2, face * 0.036);
      leaf.push([picket, boards]);
      const point = CreateBox(
        "yg_picket_point",
        { width: pw * 0.72, height: pw * 0.72, depth: 0.02 },
        scene,
      );
      point.rotation.z = Math.PI / 4;
      point.position.set(x, LEAF_FOOT - 0.04 + h, face * 0.036);
      leaf.push([point, boards]);
    }
    // The strap hinges, wrapped round the pintles and nailed along the rails.
    for (const y of [LEAF_FOOT + 0.14, LEAF_FOOT + LEAF_H - 0.14]) {
      const strap = CreateBox("yg_strap", { width: 0.62, height: 0.04, depth: 0.007 }, scene);
      strap.position.set(0.31, y, -face * 0.027);
      leaf.push([strap, iron]);
      const eye = CreateCylinder(
        "yg_strap_eye",
        { diameter: 0.036, height: 0.05, tessellation: 10 },
        scene,
      );
      eye.position.set(0, y + 0.02, 0);
      leaf.push([eye, iron]);
      for (const x of [0.15, 0.32, 0.5]) {
        const nail = CreateCylinder(
          "yg_nail",
          { diameter: 0.013, height: 0.008, tessellation: 6 },
          scene,
        );
        nail.rotation.x = Math.PI / 2;
        nail.position.set(x, y, -face * 0.032);
        leaf.push([nail, iron]);
      }
    }
    for (const [mesh, material] of leaf) {
      mesh.parent = pivot;
      put(mesh, material);
    }
    pivots.push(pivot);
  }

  for (const [material, meshes] of made) {
    if (!meshes.length) continue;
    for (const mesh of meshes) mesh.computeWorldMatrix(true);
    const merged = Mesh.MergeMeshes(meshes, true, true, undefined, false, false);
    if (!merged) continue;
    merged.name = `yard_gate_${material.name.replace(/^M_yg_/, "")}`;
    merged.material = material;
    if (material === cement) boxUvs(merged, 0.6, 1.2);
    container.meshes.push(merged);
  }
  // Merging baked each leaf's turn into its vertices: the hinges' nodes are done with.
  for (const pivot of pivots) pivot.dispose();
  return true;
}

/** Gives the posts and the open leaves something to bump into. Runs after the level loads. */
export function addYardGateSolids(scene: Scene): void {
  if (!scene.getMaterialByName("M_yg_timber")) return;
  for (const solid of solids()) {
    const box = CreateBox(
      solid.name,
      { width: solid.size[0], height: solid.size[1], depth: solid.size[2] },
      scene,
    );
    box.position.copyFrom(solid.at);
    box.rotation.y = solid.turn;
    box.isVisible = false;
    box.isPickable = false;
    box.computeWorldMatrix(true);
    addStaticBox(box, "teak");
  }
}
