import type { Scene } from "@babylonjs/core/scene";
import type { Area } from "@/core/areaLoader";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { seededRandom } from "@/audio/synth";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { WARDROBES } from "../data/walker";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Preay, PREAY_EYE_HEIGHT } from "../entities/Preay";

export interface HidingWardrobe {
  id: string;
  root: TransformNode;
  doors: TransformNode[];
  front: Vector3;
  yaw: number;
  open: number;
}

/** Physical louvred wardrobes, and the Preay who walks the hallway. */
export class WalkerModels {
  readonly wardrobes: HidingWardrobe[] = [];
  readonly walker: TransformNode;
  readonly meshes: Mesh[] = [];
  private readonly wood: PBRMaterial;
  private readonly edge: PBRMaterial;
  private readonly brass: PBRMaterial;
  private form!: Preay;
  private peerLight!: PointLight;
  private lastTime = 0;
  /** Her heel strikes, for the walker's footsteps. */
  onStep: ((at: Vector3) => void) | null = null;

  constructor(
    private readonly scene: Scene,
    area: Area,
    private readonly preay: AssetContainer,
  ) {
    this.wood = this.material("wardrobe_teak", "#ffffff", 0.84);
    this.edge = this.material("wardrobe_trim", "#3d291e", 0.74);
    this.brass = this.material("walker_brass", "#8d7950", 0.67, 0.72);
    const tex = new DynamicTexture("T_wardrobe_teak", 512, scene, true),
      c = tex.getContext(),
      rand = seededRandom(906);
    c.fillStyle = "#5b4030";
    c.fillRect(0, 0, 512, 512);
    for (let k = 0; k < 1100; k++) {
      c.fillStyle = `rgba(${rand() > 0.5 ? "156,119,78" : "18,16,12"},${rand() * 0.13})`;
      c.fillRect(rand() * 512, 0, rand() * 1.5 + 0.3, 512);
    }
    tex.update();
    this.wood.albedoTexture = tex;
    for (const id of ["H1", "H2"]) {
      scene.getMeshByName(`hide_wardrobe_${id}`)?.setEnabled(false);
      const old = scene.getTransformNodeByName(`col_wardrobe_${id}_body`),
        shape = old?.physicsBody?.shape;
      old?.physicsBody?.dispose();
      shape?.dispose();
      old?.dispose();
    }
    for (const spot of WARDROBES) this.makeWardrobe(spot.id, spot.at, spot.yaw);
    const live = new Set<Mesh>(this.meshes.filter((m) => !m.isDisposed()));
    for (const w of this.wardrobes) {
      for (const m of w.root.getChildMeshes(false)) {
        if (m instanceof Mesh && !m.isDisposed()) live.add(m);
      }
    }
    this.meshes.length = 0;
    this.meshes.push(...live);
    this.walker = new TransformNode("hallway_walker", scene);
    this.makeWalker();
    this.walker.setEnabled(false);
    area.container.meshes.push(...this.meshes);
    area.container.transformNodes.push(
      this.walker,
      ...this.wardrobes.flatMap((w) => [w.root, ...w.doors]),
    );
  }

  animate(dt: number, opening: string | null, rattleId: string | null = null, rattleAge = 0): void {
    for (const w of this.wardrobes) {
      w.open += ((opening === w.id ? 1 : 0) - w.open) * (1 - Math.exp(-dt * 9));
      const tremor =
        rattleId === w.id && w.open < 0.15
          ? Math.sin(rattleAge * 44) * 0.022 + Math.sin(rattleAge * 19) * 0.012
          : 0;
      w.doors[0].rotation.y = -w.open * 1.15 - Math.abs(tremor);
      w.doors[1].rotation.y = w.open * 1.15 + Math.abs(tremor);
    }
  }

  /** Violently flings both wardrobe doors wide open when the walker finds Sora inside. */
  yankWardrobe(id: string): void {
    const w = this.wardrobes.find((item) => item.id === id);
    if (!w) return;
    w.open = 1.12;
    w.doors[0].rotation.y = -1.28;
    w.doors[1].rotation.y = 1.28;
  }

  /** Holds a clip where she has stopped (her head bowed at Kanha's bed), or lets it go. */
  act(clip: string | null, seconds: number): void {
    if (clip) this.form.perform(clip, seconds, true);
    else this.form.release();
  }

  /** Where the brain has her, at its clock: she walks there at her own pace, turning as a person turns. */
  pose(at: Vector3, direction: Vector3, time: number, peeringAt?: Vector3 | null): void {
    const dt = Math.max(0, Math.min(0.1, time - this.lastTime));
    this.lastTime = time;
    this.walker.position.copyFrom(at);
    this.walker.rotation.y = 0;
    if (peeringAt) {
      this.form.setHorror({ neckTilt: 0.22, hunch: 0.12, twitch: 0.18 });
      this.form.watch(peeringAt);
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

  private material(name: string, hex: string, roughness: number, metallic = 0): PBRMaterial {
    const m = new PBRMaterial(`M_${name}`, this.scene);
    m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    m.roughness = roughness;
    m.metallic = metallic;
    m.maxSimultaneousLights = 8;
    return m;
  }

  private box(
    root: TransformNode,
    name: string,
    size: number[],
    at: number[],
    mat: PBRMaterial,
  ): Mesh {
    const m = CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, this.scene);
    m.parent = root;
    m.position.set(at[0], at[1], at[2]);
    m.material = mat;
    this.meshes.push(m);
    return m;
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

  private makeWardrobe(id: string, at: Vector3, yaw: number): void {
    const root = new TransformNode(`interact_wardrobe_${id}`, this.scene);
    root.position.copyFrom(at);
    root.rotation.y = yaw;
    this.box(root, `${id}_back`, [0.96, 2.1, 0.06], [0, 1.05, -0.37], this.wood);
    for (const x of [-0.45, 0.45]) {
      this.box(root, `${id}_side`, [0.06, 2.1, 0.8], [x, 1.05, 0], this.wood);
      this.solid(root, `${id}_side_body_${x}`, [0.06, 2.1, 0.8], [x, 1.05, 0]);
    }
    this.solid(root, `${id}_back_body`, [0.96, 2.1, 0.06], [0, 1.05, -0.37]);
    this.solid(root, `${id}_front_body`, [0.9, 2.1, 0.035], [0, 1.05, 0.42]);
    for (const y of [0.035, 2.075])
      this.box(root, `${id}_cap`, [1.02, 0.07, 0.86], [0, y, 0], this.edge);
    this.box(root, `${id}_lintel`, [1.04, 0.075, 0.9], [0, 2.14, 0], this.edge);
    const doors: TransformNode[] = [];
    for (const side of [-1, 1]) {
      const hinge = new TransformNode(`${id}_door_${side}`, this.scene);
      hinge.parent = root;
      hinge.position.set(side * 0.444, 0, 0.405);
      doors.push(hinge);
      const dx = -side * 0.222;
      for (const x of [dx - 0.205, dx + 0.205])
        this.box(hinge, `${id}_door_stile`, [0.036, 1.97, 0.035], [x, 1.055, 0], this.edge);
      this.box(hinge, `${id}_lower_panel`, [0.38, 0.91, 0.026], [dx, 0.545, 0], this.wood);
      for (const y of [0.095, 1.02, 1.96])
        this.box(hinge, `${id}_rail`, [0.42, 0.04, 0.04], [dx, y, 0], this.edge);
      const slats: Mesh[] = [];
      for (let k = 0; k < 14; k++) {
        const slat = this.box(
          hinge,
          `${id}_louvre_${k}`,
          [0.378, 0.045, 0.025],
          [dx, 1.095 + k * 0.061, 0],
          this.wood,
        );
        slat.rotation.x = 0.13;
        slats.push(slat);
      }
      // All louvres share one material and move with one hinge: one draw per door.
      const merged = Mesh.MergeMeshes(slats, true, true);
      if (merged) {
        merged.name = `${id}_door_louvres_${side}`;
        merged.setParent(hinge, true);
        for (const slat of slats) this.meshes.splice(this.meshes.indexOf(slat), 1);
        this.meshes.push(merged);
      }
      this.box(
        hinge,
        `${id}_handle`,
        [0.015, 0.11, 0.03],
        [dx - side * 0.155, 1.02, 0.029],
        this.brass,
      );
      mergeRigidHierarchy(hinge);
    }
    mergeRigidHierarchy(root, {
      skip: (m) => doors.some((d) => m.isDescendantOf(d)),
    });
    const front = at.add(new Vector3(Math.sin(yaw) * 1.1, 0, Math.cos(yaw) * 1.1));
    this.wardrobes.push({ id, root, doors, front, yaw, open: 0 });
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
