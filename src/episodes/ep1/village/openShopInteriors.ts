import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";

/**
 * Open-front roadside shop indices in `tools/areas/village_road.py` (`SHOPS`):
 * 0 = Noodle Stall, 2 = Moto Shop, 3 = Grocery, 5 = Barber Shop, 6 = Dentist/Salon, 7 = Salon.
 * (Shop 1 TV/Coffee has a waist-high serving counter; Shop 4 Outpost has barred storm doors.)
 */
const OPEN_FRONT_SHOPS: readonly { idx: number; hw: number }[] = [
  { idx: 0, hw: 2.75 },
  { idx: 2, hw: 2.85 },
  { idx: 3, hw: 2.95 },
  { idx: 5, hw: 2.75 },
  { idx: 6, hw: 3.15 },
  { idx: 7, hw: 2.65 },
];

/** Open doorway width matches `taxi_roadside_details.py` (`door_w = 1.95 m`). */
const DOOR_HALF_WIDTH = 0.94;
const INTERIOR_DEPTH = 3.62; // local x in [-3.50, +0.12]
const WALL_THICK = 0.22;
const WALL_HEIGHT = 4.2;
/**
 * Offset from `shop_interiors.py` local X (where back wall is -3.44 and doorway is 0)
 * to `openWalkableShopInteriors` local X (centred on `col_vroad_shop_{idx}_in`, [-3.50, +0.12]).
 */
const SHOP_X_OFFSET = 1.69;

/** Solid furniture/counter footprints inside each open-front shop (in `shop_interiors.py` local coords). */
const SHOP_INTERIOR_SOLIDS: Readonly<
  Record<
    number,
    readonly {
      id: string;
      sx0: number;
      sx1: number;
      sy0: number;
      sy1: number;
      z0: number;
      z1: number;
    }[]
  >
> = {
  // Shop 0 (Noodle Stall): back shelves, soda crates/cooler, spare LPG cylinder
  0: [
    { id: "shelves", sx0: -3.44, sx1: -3.02, sy0: -1.92, sy1: -0.58, z0: 0, z1: 1.85 },
    { id: "crates_cooler", sx0: -3.44, sx1: -1.92, sy0: 0.68, sy1: 2.02, z0: 0, z1: 0.96 },
    { id: "lpg", sx0: -0.82, sx1: -0.38, sy0: 1.98, sy1: 2.42, z0: 0, z1: 0.85 },
  ],
  // Shop 2 (Moto Shop): mechanic's back workbench, apron petrol-bottle rack & flanking oil drums
  2: [
    { id: "workbench", sx0: -3.44, sx1: -2.68, sy0: -1.32, sy1: 1.32, z0: 0, z1: 0.96 },
    { id: "petrol_rack", sx0: 1.44, sx1: 1.76, sy0: -1.88, sy1: -0.72, z0: -0.35, z1: 1.05 },
    { id: "drum_l", sx0: 0.14, sx1: 0.76, sy0: -2.66, sy1: -2.04, z0: -0.35, z1: 0.95 },
    { id: "drum_r", sx0: 0.14, sx1: 0.76, sy0: 2.04, sy1: 2.66, z0: -0.35, z1: 0.95 },
  ],
  // Shop 3 (Grocery): back shelves, side shelf, glass display counter
  3: [
    { id: "back_shelves", sx0: -3.44, sx1: -3.0, sy0: -1.5, sy1: 1.5, z0: 0, z1: 1.95 },
    { id: "side_shelf", sx0: -2.56, sx1: -1.24, sy0: -2.92, sy1: -2.52, z0: 0, z1: 1.65 },
    { id: "counter", sx0: -1.72, sx1: -1.18, sy0: 0.82, sy1: 2.28, z0: 0, z1: 0.98 },
  ],
  // Shop 5 (Barber): mirror counter, interior waiting bench, veranda bench
  5: [
    { id: "counter", sx0: -3.44, sx1: -2.98, sy0: -1.26, sy1: 1.26, z0: 0, z1: 0.95 },
    { id: "bench_in", sx0: -1.55, sx1: -0.25, sy0: -2.68, sy1: -2.22, z0: 0, z1: 0.62 },
    { id: "bench_veranda", sx0: 0.8, sx1: 1.22, sy0: -2.26, sy1: -0.74, z0: 0, z1: 0.62 },
  ],
  // Shop 6 (Dentist): glass display counter, dental chair, instrument stand
  6: [
    { id: "counter", sx0: -1.76, sx1: -1.24, sy0: -2.3, sy1: -0.7, z0: 0, z1: 0.98 },
    { id: "dental_chair", sx0: -2.0, sx1: -1.2, sy0: 0.44, sy1: 1.18, z0: 0, z1: 1.32 },
    { id: "tray_stand", sx0: -1.12, sx1: -0.78, sy0: 1.24, sy1: 1.56, z0: 0, z1: 0.95 },
  ],
  // Shop 7 (Salon/Tailor): back counter, hood dryer, veranda bench
  7: [
    { id: "counter", sx0: -3.44, sx1: -3.0, sy0: -0.82, sy1: 0.82, z0: 0, z1: 0.92 },
    { id: "hood_dryer", sx0: -1.84, sx1: -1.26, sy0: 1.26, sy1: 1.84, z0: 0, z1: 1.55 },
    { id: "bench_veranda", sx0: 0.8, sx1: 1.22, sy0: 0.5, sy1: 1.8, z0: 0, z1: 0.62 },
  ],
};

export interface OpenShopsHandle {
  openedCount: number;
  dispose(): void;
}

/**
 * Replaces the solid blocking interior collider (`col_vroad_shop_{idx}_in`) on all six open-front
 * roadside shops with hollow perimeter walls + a seamless interior floor flush with the veranda
 * deck (`deck_top + 0.006 m`), leaving the full `1.88 m` doorway open so Sora can walk straight
 * inside every open roadside shop to inspect its detailed interior and clues.
 */
export function openWalkableShopInteriors(scene: Scene): OpenShopsHandle {
  const created: { node: TransformNode; body: PhysicsBody }[] = [];
  let openedCount = 0;

  const addBox = (
    name: string,
    origin: Vector3,
    front: Vector3,
    side: Vector3,
    rot: Quaternion,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
  ): void => {
    const cx = (x0 + x1) * 0.5;
    const cy = (y0 + y1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    const pos = origin
      .add(front.scale(cx))
      .add(side.scale(cy))
      .add(new Vector3(0, cz, 0));
    const size = new Vector3(Math.abs(x1 - x0), Math.abs(z1 - z0), Math.abs(y1 - y0));

    const node = new TransformNode(name, scene);
    node.position.copyFrom(pos);
    node.rotationQuaternion = rot.clone();
    node.metadata = { surface: "teak" };
    const body = new PhysicsBody(node, PhysicsMotionType.STATIC, false, scene);
    const shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), size, scene);
    shape.material = { friction: 0.8 };
    body.shape = shape;
    created.push({ node, body });
  };

  for (const { idx, hw } of OPEN_FRONT_SHOPS) {
    const inMesh = scene.getMeshByName(`col_vroad_shop_${idx}_in`);
    const deckMesh = scene.getMeshByName(`col_vroad_shop_${idx}_deck`);
    const oldBodyNode = scene.getTransformNodeByName(`col_vroad_shop_${idx}_in_body`);
    if (!(inMesh instanceof AbstractMesh) || !(deckMesh instanceof AbstractMesh)) continue;

    // Dispose the original solid blocking physics body (keeps the hidden source mesh untouched)
    if (oldBodyNode?.physicsBody) {
      oldBodyNode.physicsBody.shape?.dispose();
      oldBodyNode.physicsBody.dispose();
    }

    inMesh.computeWorldMatrix(true);
    deckMesh.computeWorldMatrix(true);
    const inBox = inMesh.getBoundingInfo().boundingBox;
    const deckBox = deckMesh.getBoundingInfo().boundingBox;

    // Derive exact world-space horizontal shop frame directly from interior->veranda direction
    // (100% invariant to glTF handedness mirroring across both north & south sides of the road!)
    const front = new Vector3(
      deckBox.centerWorld.x - inBox.centerWorld.x,
      0,
      deckBox.centerWorld.z - inBox.centerWorld.z,
    );
    if (front.lengthSquared() < 1e-4) continue;
    front.normalize();
    const up = Vector3.Up();
    // Right-handed/left-handed safe orthonormal basis matching Babylon's TransformNode local axes:
    // local +X = front, local +Y = up, local +Z = side (cross(front, up) in LH gives det = +1)
    const side = Vector3.Cross(front, up).normalize();
    const rotMat = Matrix.FromValues(
      front.x,
      front.y,
      front.z,
      0,
      up.x,
      up.y,
      up.z,
      0,
      side.x,
      side.y,
      side.z,
      0,
      0,
      0,
      0,
      1,
    );
    const rot = Quaternion.FromRotationMatrix(rotMat);

    // Reference origin at center of interior footprint (x=0), y=0 at interior floor level
    const floorTopY = deckBox.maximumWorld.y + 0.006;
    const origin = new Vector3(inBox.centerWorld.x, floorTopY, inBox.centerWorld.z);
    const halfD = INTERIOR_DEPTH * 0.5; // 1.81 m -> back at -1.81, front doorway threshold at +1.81

    // 1. Walkable interior floor seamlessly bridging from the veranda deck to the back wall
    addBox(
      `col_vroad_shop_${idx}_open_floor`,
      origin,
      front,
      side,
      rot,
      -halfD,
      halfD + 0.14,
      -hw - 0.1,
      hw + 0.1,
      -0.85,
      0.0,
    );
    // 2. Solid back wall
    addBox(
      `col_vroad_shop_${idx}_open_back`,
      origin,
      front,
      side,
      rot,
      -halfD - 0.05,
      -halfD + WALL_THICK,
      -hw - 0.16,
      hw + 0.16,
      -0.5,
      WALL_HEIGHT,
    );
    // 3. Left & right interior side walls
    addBox(
      `col_vroad_shop_${idx}_open_wall_l`,
      origin,
      front,
      side,
      rot,
      -halfD,
      halfD + 0.06,
      -hw - WALL_THICK,
      -hw + 0.04,
      -0.5,
      WALL_HEIGHT,
    );
    addBox(
      `col_vroad_shop_${idx}_open_wall_r`,
      origin,
      front,
      side,
      rot,
      -halfD,
      halfD + 0.06,
      hw - 0.04,
      hw + WALL_THICK,
      -0.5,
      WALL_HEIGHT,
    );
    // 4. Front flanking doorway walls (leaving [-DOOR_HALF_WIDTH, +DOOR_HALF_WIDTH] wide open!)
    addBox(
      `col_vroad_shop_${idx}_open_front_l`,
      origin,
      front,
      side,
      rot,
      halfD - 0.18,
      halfD + 0.06,
      -hw - 0.14,
      -DOOR_HALF_WIDTH,
      -0.5,
      WALL_HEIGHT,
    );
    addBox(
      `col_vroad_shop_${idx}_open_front_r`,
      origin,
      front,
      side,
      rot,
      halfD - 0.18,
      halfD + 0.06,
      DOOR_HALF_WIDTH,
      hw + 0.14,
      -0.5,
      WALL_HEIGHT,
    );
    // 5. Interior counters, workbenches, shelves & waiting benches (keep doorways & aisles open)
    for (const item of SHOP_INTERIOR_SOLIDS[idx] ?? []) {
      addBox(
        `col_vroad_shop_${idx}_furn_${item.id}`,
        origin,
        front,
        side,
        rot,
        item.sx0 + SHOP_X_OFFSET,
        item.sx1 + SHOP_X_OFFSET,
        item.sy0,
        item.sy1,
        item.z0,
        item.z1,
      );
    }

    openedCount++;
  }

  return {
    openedCount,
    dispose(): void {
      for (const rec of created) {
        rec.body.shape?.dispose();
        rec.body.dispose();
        rec.node.dispose();
      }
      created.length = 0;
    },
  };
}
