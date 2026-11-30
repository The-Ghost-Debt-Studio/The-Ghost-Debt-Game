import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { MorphTargetManager } from "@babylonjs/core/Morph/morphTargetManager";

/** The second hand on the bag. Its wrist comes over the foot of the mattress. */
export class SatchelGrab {
  readonly hand: Mesh;
  private readonly home: Vector3;
  private readonly flap: Vector3;
  private readonly poses: MorphTargetManager;

  constructor(
    private readonly bag: TransformNode,
    source: Mesh,
    flap: Mesh,
  ) {
    this.home = bag.getAbsolutePosition().clone();
    flap.computeWorldMatrix(true);
    const box = flap.getBoundingInfo().boundingBox;
    this.flap = box.centerWorld.clone();
    this.flap.y = box.maximumWorld.y;

    // Borrow the anatomical mesh and texture. The grip and lighting belong to the room.
    const hand = (this.hand = source.clone("studio_satchel_hand", null, true));
    hand.parent = null;
    hand.renderingGroupId = 0;
    hand.alwaysSelectAsActiveMesh = false;
    hand.isPickable = false;
    hand.receiveShadows = true;
    hand.scaling.set(1.06, 1.18, 1);
    const skin = (source.material as PBRMaterial).clone("M_studio_satchel_hand");
    skin.albedoColor.set(0.68, 0.8, 0.76);
    skin.roughness = 0.34;
    skin.environmentIntensity = 0.45;
    hand.material = skin;

    const poses = (this.poses = new MorphTargetManager(hand.getScene()));
    poses.numMaxInfluencers = 2;
    for (const grip of ["reach", "pinch"]) {
      const pose = source.morphTargetManager!.getTargetByName(grip)!.clone();
      pose.influence = grip === "reach" ? 1 : 0;
      poses.addTarget(pose);
    }
    hand.morphTargetManager = poses;
    this.placeHand(1, 0, 0, 0);
    hand.isVisible = false;
  }

  private placeHand(extension: number, grip: number, lift: number, drag: number): void {
    const hand = this.hand;
    hand.position.set(
      this.flap.x + 0.025,
      this.flap.y - 0.21 + extension * 0.244 + lift,
      this.flap.z + 0.43 - extension * 0.33 + drag,
    );
    hand.rotation.set(0.65 + extension * 0.39, Math.PI - 0.28, -0.18);
    this.poses.getTarget(0).influence = 1 - grip;
    this.poses.getTarget(1).influence = grip;
  }

  /** The bag initially lifts as expected. Fingers catch it, wrench it back, then slip free. */
  step(t: number): void {
    const ramp = (start: number, duration: number) =>
      Math.max(0, Math.min(1, (t - start) / duration));
    const lift = 0.075 * ramp(0, 0.16) * (1 - ramp(0.29, 0.09));
    const drag = 0.15 * (1 - (1 - ramp(0.29, 0.11)) ** 3);
    this.bag.setAbsolutePosition(this.home.add(new Vector3(0, lift, drag)));
    const lunge = 1 - (1 - ramp(0.16, 0.13)) ** 2;
    const retreat = ramp(0.53, 0.16);
    this.hand.isVisible = t >= 0.16 && t < 0.69;
    this.placeHand(lunge * (1 - retreat), ramp(0.25, 0.065) * (1 - retreat), lift, drag);
  }

  finish(): void {
    this.hand.isVisible = false;
    this.bag.setEnabled(false);
    this.bag.setAbsolutePosition(this.home);
  }
}
