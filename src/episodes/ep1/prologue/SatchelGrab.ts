import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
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
    // Out of the dark under the bed's near (west) edge, up over the mattress towards the
    // bag: runtime +x is Blender's west, the side of the room Sora comes from.
    const out = 1 - extension;
    hand.position.set(
      this.flap.x + 0.06 + out * 0.42 + drag,
      this.flap.y + 0.03 - out * 0.36 + lift,
      this.flap.z + 0.02,
    );
    hand.rotation.set(0.65 + extension * 0.39, Math.PI - 0.28 + Math.PI / 2, -0.18);
    this.poses.getTarget(0).influence = 1 - grip;
    this.poses.getTarget(1).influence = grip;
  }

  /** Seconds the whole snatch takes: out, a twitch of the fingers, gone again. */
  static readonly LENGTH = 0.3;

  /**
   * A hand darts out over the foot of the mattress at the bag, fingers spread, and stops
   * a hand's breadth short of it; the fingers twitch closed on nothing and it is gone
   * again, quicker than it came. The bag never moves.
   */
  step(t: number): void {
    const ramp = (start: number, duration: number) =>
      Math.max(0, Math.min(1, (t - start) / duration));
    // Out in 60 ms, to three quarters of the way: never touching the bag.
    const lunge = 0.72 * (1 - (1 - ramp(0, 0.06)) ** 3);
    const retreat = ramp(0.15, 0.1) ** 0.7;
    const grip = 0.55 * ramp(0.06, 0.05) * (1 - retreat);
    this.bag.setAbsolutePosition(this.home);
    // Only while it is out of the dark: below the mattress it is not seen at all.
    this.hand.isVisible = lunge * (1 - retreat) > 0.12;
    this.placeHand(lunge * (1 - retreat), grip, 0, 0);
  }

  /** The snatch is over and the bag is Sora's. */
  done = false;

  finish(): void {
    this.done = true;
    this.hand.isVisible = false;
    this.bag.setEnabled(false);
    this.bag.setAbsolutePosition(this.home);
  }
}
