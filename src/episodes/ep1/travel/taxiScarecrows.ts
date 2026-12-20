import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import { Material } from "@babylonjs/core/Materials/material";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { PlantTemplate } from "@/render/plantCopies";
import type { TaxiObstacle } from "./taxiForest";
import { taxiRoadHeading, taxiRoadPoint } from "./taxiMotion";
import { TAXI_PADDY_FLOOR } from "./taxiPaddies";

/**
 * The village's Ting Mong, standing in the rice between the shops too: (lateral, along). Farmers'
 * scarecrows, put up to keep sickness and wandering spirits off the fields.
 */
export const TAXI_SCARECROWS: readonly [number, number][] = [
  [9.4, 12],
  [-9.8, 30],
  [11.5, 41],
  [-11.2, 66],
  [10.2, 83],
  [-9.6, 102],
  [12.4, 115],
];

/** The room each is left in the rice, so that it stands clear of it. */
export function taxiScarecrowRoom(): TaxiObstacle[] {
  return TAXI_SCARECROWS.map(([lateral, along]) => ({ ...taxiRoadPoint(lateral, along), r: 0.55 }));
}

/** The turn that brings the face of the village's scarecrow (its `front` in the file) to +z. */
const FRONT = Math.PI / 2 - 0.3;
/** Its stake goes this far into the ground. */
const STAKE = 0.3;

/** The village's scarecrow, its foot at the origin. */
function standDoll(scene: Scene, name: string, template: PlantTemplate): Mesh {
  const [part] = template.parts;
  const doll = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = part.positions;
  data.normals = part.normals;
  if (part.uvs) data.uvs = part.uvs;
  data.indices = part.indices;
  data.applyToMesh(doll);
  doll.material = part.material;
  // glTF faces run clockwise.
  doll.sideOrientation = Material.ClockWiseSideOrientation;
  return doll;
}

/** Where a doll looks: out over its field, until it has been seen and lost; then at the car. */
export function scarecrowFacesCar(seenFor: number, inView: boolean): boolean {
  return seenFor > 0.2 && !inView;
}

/**
 * The dolls keep their backs to the road. One that Sora has looked at, and looked away from, is
 * facing the car when she looks again; nobody ever sees one move.
 */
export class TaxiScarecrows {
  readonly meshes: Mesh[] = [];
  private readonly seen: number[] = [];
  private readonly away = new Vector3();
  private readonly forward = new Vector3();

  constructor(
    scene: Scene,
    private readonly route: TransformNode,
    template: PlantTemplate | null,
    maxLights: number,
  ) {
    if (!template) return;
    for (const { material } of template.parts)
      if (material instanceof PBRMaterial) material.maxSimultaneousLights = maxLights;
    TAXI_SCARECROWS.forEach(([lateral, along], i) => {
      const doll = standDoll(scene, `taxi_scarecrow_${i}`, template);
      const { x, z } = taxiRoadPoint(lateral, along);
      doll.position.set(x, TAXI_PADDY_FLOOR - STAKE, z);
      doll.rotation.y =
        FRONT +
        taxiRoadHeading(along) +
        (Math.sign(lateral) * Math.PI) / 2 +
        Math.sin(i * 2.4) * 0.45;
      doll.rotation.z = Math.sin(i * 1.9) * 0.08;
      doll.scaling.setAll(1.02 + 0.1 * Math.sin(i * 3.3));
      doll.parent = route;
      doll.isPickable = false;
      doll.receiveShadows = true;
      this.meshes.push(doll);
      this.seen.push(0);
    });
  }

  update(dt: number, camera: Camera): void {
    camera.getDirectionToRef(Vector3.Forward(), this.forward);
    this.meshes.forEach((doll, i) => {
      if (!doll.isEnabled()) return;
      doll.getAbsolutePosition().subtractToRef(camera.globalPosition, this.away);
      const far = this.away.length();
      const inView = Vector3.Dot(this.away, this.forward) > far * 0.55;
      if (inView && far < 26) this.seen[i] += dt;
      if (scarecrowFacesCar(this.seen[i], inView))
        doll.rotation.y = FRONT + Math.atan2(-this.away.x, -this.away.z) - this.route.rotation.y;
    });
  }

  dispose(): void {
    for (const doll of this.meshes) doll.dispose();
  }
}
