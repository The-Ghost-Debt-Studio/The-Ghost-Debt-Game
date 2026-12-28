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
import { HUNT_HIDES } from "../data/hunt";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { CarvedWardrobe } from "../entities/CarvedWardrobe";
import { SlattedLocker, type HidingBody } from "../entities/SlattedLocker";
import { gutter } from "@/shared/motion/flicker";
import { Preay } from "../entities/Preay";
import { seize } from "../entities/seize";

export interface HidingWardrobe {
  id: string;
  body: HidingBody;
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
  private letGo: (() => void) | null = null;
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
    for (const spot of HUNT_HIDES) {
      const body = new SlattedLocker(scene, `interact_wardrobe_${spot.id}`, spot.at, spot.yaw);
      for (const x of [-0.45, 0.45])
        this.solid(body.root, `${spot.id}_side_body_${x}`, [0.06, 2.1, 0.8], [x, 1.05, 0]);
      this.solid(body.root, `${spot.id}_back_body`, [0.96, 2.1, 0.06], [0, 1.05, -0.37]);
      this.solid(body.root, `${spot.id}_front_body`, [0.9, 2.1, 0.035], [0, 1.05, 0.42]);
      const front = spot.at.add(new Vector3(Math.sin(spot.yaw) * 1.1, 0, Math.cos(spot.yaw) * 1.1));
      this.wardrobes.push({ id: spot.id, body, root: body.root, front, yaw: spot.yaw });
      area.container.meshes.push(...body.meshes);
      area.container.transformNodes.push(body.root, ...body.doors);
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

  /** Silky zero-recompile C2 dissolve presence (`0` hidden .. `1` solid) + shadow-mist veil. */
  setPresence(amount: number, mistOverride?: number): void {
    this.form.setPresence(amount, mistOverride);
    const active = this.form.isEnabled();
    if (this.walker.isEnabled() !== active) this.walker.setEnabled(active);
    if (!active && this.peerLight) this.peerLight.intensity = 0;
  }

  /** Pre-warms both solid and fading dissolve pipelines during scene warmup without leaving stale state. */
  prepareWarm(): () => void {
    const pos = this.walker.position.clone();
    const rot = this.walker.rotation.clone();
    const wasEnabled = this.walker.isEnabled();
    this.walker.position.set(0, 2.5, -14.5);
    this.walker.rotation.set(0, 0, 0);
    this.walker.setEnabled(true);
    this.form.place(Vector3.Zero(), 0);
    this.form.setWarmMode("solid");
    let frame = 0;
    const obs = this.scene.onBeforeRenderObservable.add(() => {
      this.form.setWarmMode(Math.floor(frame++ / 3) % 2 ? "solid" : "fading");
    });
    return () => {
      this.scene.onBeforeRenderObservable.remove(obs);
      this.walker.position.copyFrom(pos);
      this.walker.rotation.copyFrom(rot);
      if (wasEnabled) {
        this.form.setWarmMode("solid");
        this.walker.setEnabled(true);
      } else {
        this.form.setWarmMode("hidden");
        this.walker.setEnabled(false);
        this.peerLight.intensity = 0;
      }
    };
  }

  /** Where the brain has her, at its clock: she walks there at her own pace, turning as a person turns. */
  pose(
    at: Vector3,
    direction: Vector3,
    time: number,
    watching: Vector3 | null = null,
    mood: "walk" | "peer" | "hunt" = "walk",
    presence = 1,
  ): void {
    const dt = Math.max(0, Math.min(0.1, time - this.lastTime));
    this.lastTime = time;
    this.walker.position.copyFrom(at);
    this.walker.rotation.y = 0;
    const dLen = Math.hypot(direction.x, direction.z);
    const fx = dLen > 1e-4 ? direction.x / dLen : 0;
    const fz = dLen > 1e-4 ? direction.z / dLen : 1;
    if (watching && mood === "hunt") {
      // After Sora: bent forward, her head on one side, her eyes never off her.
      this.form.setHorror({ neckTilt: 0.16, hunch: 0.16, twitch: 0.3 });
      this.form.watch(watching);
      this.peerLight.position.set(at.x + fx * 0.85, at.y + 1.65, at.z + fz * 0.85);
      this.lit(1.55 * presence, dt);
    } else if (watching) {
      this.form.setHorror({ neckTilt: 0.22, hunch: 0.12, twitch: 0.18 });
      this.form.watch(watching);
      this.peerLight.position.set(at.x + fx * 0.6, at.y + 1.55, at.z + fz * 0.6);
      this.lit(2.1 * presence * (0.75 + 0.25 * gutter(time, 2)), dt);
    } else {
      // Even while patrolling dark upstairs rooms with Sora's lamp off, keep a subtle cold
      // moonlight rim on her pale dress so she never vanishes into pure pitch black.
      this.form.setHorror({ neckTilt: 0, hunch: 0.03, twitch: 0 });
      this.form.watch(null);
      this.peerLight.position.set(at.x + fx * 0.75, at.y + 1.55, at.z + fz * 0.75);
      this.lit(0.75 * presence, dt);
    }
    this.form.follow(dt, at, direction, false);
    this.setPresence(presence);
  }

  /** She has Sora (entities/seize.ts), until `unlight`. */
  confront(eye: Vector3, forward: Vector3, distance: number): void {
    this.letGo?.();
    const seizer = { root: this.walker, form: this.form, light: this.peerLight };
    this.letGo = seize(this.scene, seizer, eye, forward, distance);
  }

  unlight(): void {
    this.letGo?.();
    this.letGo = null;
    if (this.peerLight) this.peerLight.intensity = 0;
  }

  /** The cold light on her comes and goes; it is never switched. */
  private lit(goal: number, dt: number): void {
    this.peerLight.intensity += (goal - this.peerLight.intensity) * (1 - Math.exp(-5 * dt));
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
    this.peerLight.range = 6.5;
    this.peerLight.intensity = 0;
    this.peerLight.renderPriority = 10;
    this.peerLight.shadowEnabled = false;
    this.peerLight.includedOnlyMeshes = this.form.figure.meshes;
  }
}
