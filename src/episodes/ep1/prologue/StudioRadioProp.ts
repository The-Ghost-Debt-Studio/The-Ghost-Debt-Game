import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { VillagePuzzleModels, type RadioLamps } from "../village/VillagePuzzleModels";

export const STUDIO_RADIO = "interact_studio_radio";

/** On the portfolio on the plan chest, its back to the wall and its dial to the room. */
const AT = new Vector3(-0.31, 1.008, -3.7);
/** A table set, smaller than the barber's. */
const SCALE = 0.84;
const DIAL_LIT = new Color3(0.58, 0.51, 0.39);
const JEWEL_LIT = new Color3(0.58, 0.025, 0.007);

/** Sora's valve radio: the same make as the one the player meets at the barber's. */
export class StudioRadioProp {
  readonly root: TransformNode;
  /** Where the sound comes from: the middle of the speaker cloth. */
  readonly speaker: Vector3;
  /** The tuning scale: what lights up when she looks at the radio. */
  readonly dial: AbstractMesh[];
  private readonly lamps: RadioLamps;
  private readonly models: VillagePuzzleModels;

  constructor(scene: Scene) {
    this.models = new VillagePuzzleModels(scene);
    this.root = new TransformNode(STUDIO_RADIO, scene);
    this.lamps = this.models.buildRadioSet(this.root, true);
    mergeRigidHierarchy(this.root);
    this.dial = this.root.getChildMeshes().filter((m) => m.name.startsWith("radio_dial_scale"));
    this.root.position.copyFrom(AT);
    // Turned a little toward the drafting table, where she listens from.
    this.root.rotation.y = -Math.PI / 2 + 0.16;
    this.root.scaling.setAll(SCALE);
    const pickup = CreateBox(
      "studio_radio_pickup_volume",
      { width: 0.52, height: 0.4, depth: 0.34 },
      scene,
    );
    pickup.parent = this.root;
    pickup.position.set(0, 0.18, 0.03);
    pickup.visibility = 0;
    this.speaker = AT.add(new Vector3(-0.1, 0.14, 0));
    scene.onDisposeObservable.addOnce(() => this.models.dispose());
  }

  /** Lights the dial and the pilot jewel, 0 (dead) to 1. */
  setGlow(glow: number): void {
    DIAL_LIT.scaleToRef(0.02 + 0.98 * glow, this.lamps.dialMat.emissiveColor);
    JEWEL_LIT.scaleToRef(glow, this.lamps.jewelMat.emissiveColor);
  }
}
