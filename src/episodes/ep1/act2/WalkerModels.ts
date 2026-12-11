import type { Scene } from "@babylonjs/core/scene";
import type { Area } from "@/core/areaLoader";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { WARDROBES } from "../data/walker";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { CarvedWardrobe } from "../entities/CarvedWardrobe";
import { Preay, PREAY_EYE_HEIGHT } from "../entities/Preay";

export interface HidingWardrobe {
  id: string;
  body: CarvedWardrobe;
  root: TransformNode;
  /** Where Sora stands to open it, clear of its doors. */
  front: Vector3;
  yaw: number;
}

/** The two wardrobes' models, loaded before the walker's are built. */
export interface WardrobeAssets {
  sok: AssetContainer;
  kanha: AssetContainer;
}

/** The two wardrobes Sora can hide in, and the Preay who walks the house. */
export class WalkerModels {
  readonly wardrobes: HidingWardrobe[] = [];
  readonly walker: TransformNode;
  readonly meshes: Mesh[] = [];
  private form!: Preay;
  private peerLight!: PointLight;
  private lastTime = 0;
  /** Her heel strikes, for the walker's footsteps. */
  onStep: ((at: Vector3) => void) | null = null;

  static async loadWardrobes(scene: Scene): Promise<WardrobeAssets> {
    const [sok, kanha] = await Promise.all([
      CarvedWardrobe.load(scene, "sok"),
      CarvedWardrobe.load(scene, "kanha"),
    ]);
    return { sok, kanha };
  }

  constructor(
    private readonly scene: Scene,
    area: Area,
    private readonly preay: AssetContainer,
    wardrobes: WardrobeAssets,
  ) {
    // The area's own plain ones, and their colliders.
    for (const id of ["H1", "H2"]) {
      scene.getMeshByName(`hide_wardrobe_${id}`)?.setEnabled(false);
      const old = scene.getTransformNodeByName(`col_wardrobe_${id}_body`),
        shape = old?.physicsBody?.shape;
      old?.physicsBody?.dispose();
      shape?.dispose();
      old?.dispose();
    }
    for (const spot of WARDROBES) {
      const style = spot.id === "H1" ? "sok" : "kanha";
      const asset = wardrobes[style];
      const body = new CarvedWardrobe(
        scene,
        asset,
        style,
        `interact_wardrobe_${spot.id}`,
        spot.at,
        spot.yaw,
      );
      for (const x of [-0.45, 0.45])
        this.solid(body.root, `${spot.id}_side_body_${x}`, [0.06, 2.1, 0.8], [x, 1.05, 0]);
      this.solid(body.root, `${spot.id}_back_body`, [0.96, 2.1, 0.06], [0, 1.05, -0.37]);
      this.solid(body.root, `${spot.id}_front_body`, [0.9, 2.1, 0.035], [0, 1.05, 0.42]);
      const front = spot.at.add(new Vector3(Math.sin(spot.yaw) * 1.1, 0, Math.cos(spot.yaw) * 1.1));
      this.wardrobes.push({ id: spot.id, body, root: body.root, front, yaw: spot.yaw });
      area.container.meshes.push(...asset.meshes);
      area.container.transformNodes.push(body.root, ...body.doors, ...asset.transformNodes);
      area.container.materials.push(...asset.materials);
      area.container.textures.push(...asset.textures);
      area.container.geometries.push(...asset.geometries);
    }
    this.walker = new TransformNode("hallway_walker", scene);
    this.makeWalker();
    this.walker.setEnabled(false);
    area.container.meshes.push(...this.meshes);
    area.container.transformNodes.push(this.walker);
  }

  /** Both wardrobes' doors; the one she is at shakes in its frame. */
  animate(dt: number, rattleId: string | null = null, rattleAge = 0): void {
    for (const w of this.wardrobes)
      w.body.update(
        dt,
        rattleId === w.id ? Math.sin(rattleAge * 44) * 0.022 + Math.sin(rattleAge * 19) * 0.012 : 0,
      );
  }

  /** Violently flings both wardrobe doors wide open when the walker finds Sora inside. */
  yankWardrobe(id: string): void {
    this.wardrobes.find((item) => item.id === id)?.body.fling();
  }

  /** Holds a clip where she has stopped (her head bowed at Kanha's bed), or lets it go. */
  act(clip: string | null, seconds: number): void {
    if (clip) this.form.perform(clip, seconds, true);
    else this.form.release();
  }

  /** Where the brain has her, at its clock: she walks there at her own pace, turning as a person turns. */
  pose(
    at: Vector3,
    direction: Vector3,
    time: number,
    watching: Vector3 | null = null,
    mood: "walk" | "peer" | "hunt" = "walk",
  ): void {
    const dt = Math.max(0, Math.min(0.1, time - this.lastTime));
    this.lastTime = time;
    this.walker.position.copyFrom(at);
    this.walker.rotation.y = 0;
    if (watching && mood === "hunt") {
      // After Sora: bent forward, her head on one side, her eyes never off her.
      this.form.setHorror({ neckTilt: 0.16, hunch: 0.16, twitch: 0.3 });
      this.form.watch(watching);
      this.peerLight.position.set(at.x + direction.x * 0.8, at.y + 1.7, at.z + direction.z * 0.8);
      this.peerLight.intensity = 0.85;
    } else if (watching) {
      this.form.setHorror({ neckTilt: 0.22, hunch: 0.12, twitch: 0.18 });
      this.form.watch(watching);
      const pulse = 0.72 + 0.28 * Math.sin(time * 24);
      this.peerLight.position.set(
        at.x + direction.x * 0.55,
        at.y + 1.55,
        at.z + direction.z * 0.55,
      );
      this.peerLight.intensity = 2.4 * pulse;
    } else {
      this.form.setHorror({ neckTilt: 0, hunch: 0.03, twitch: 0 });
      this.form.watch(null);
      this.peerLight.intensity = 0;
    }
    this.form.follow(dt, at, direction, false);
  }

  /** Face to face with Sora (caught): her eyes level with hers, `forward` from Sora's eyes. */
  confront(eye: Vector3, forward: Vector3, distance: number): void {
    const flat = new Vector3(forward.x, 0, forward.z).normalize();
    this.walker.position.copyFrom(eye.add(flat.scale(distance)));
    this.walker.position.y = eye.y - PREAY_EYE_HEIGHT;
    this.walker.rotation.y = 0;
    this.peerLight.position.set(eye.x - flat.x * 0.2, eye.y + 0.1, eye.z - flat.z * 0.2);
    this.peerLight.intensity = 4.0;
    this.form.place(Vector3.Zero(), Math.atan2(-flat.x, -flat.z));
    this.form.setHorror({ neckTilt: 0.24, hunch: 0.08, twitch: 0.45 });
    this.form.watch(eye);
    this.form.standStill(0);
  }

  unlight(): void {
    if (this.peerLight) this.peerLight.intensity = 0;
  }

  private solid(root: TransformNode, name: string, size: number[], at: number[]): void {
    root.computeWorldMatrix(true);
    const anchor = new TransformNode(name, this.scene);
    anchor.position.copyFrom(
      Vector3.TransformCoordinates(Vector3.FromArray(at), root.getWorldMatrix()),
    );
    anchor.rotation.y = root.rotation.y;
    anchor.metadata = { surface: "teak" };
    const body = new PhysicsBody(anchor, PhysicsMotionType.STATIC, false, this.scene);
    body.shape = new PhysicsShapeBox(
      Vector3.Zero(),
      Quaternion.Identity(),
      Vector3.FromArray(size),
      this.scene,
    );
  }

  private makeWalker(): void {
    this.form = new Preay(this.preay, "walker", 1.3);
    this.form.root.parent = this.walker;
    this.form.onStep = (at) => this.onStep?.(at);
    this.meshes.push(...(this.form.figure.meshes as Mesh[]));
    this.peerLight = new PointLight("walker_peer_key", Vector3.Zero(), this.scene);
    this.peerLight.diffuse.set(0.68, 0.8, 0.96);
    this.peerLight.specular.set(0.5, 0.6, 0.74);
    this.peerLight.range = 5.5;
    this.peerLight.intensity = 0;
    this.peerLight.includedOnlyMeshes = this.form.figure.meshes;
  }
}
