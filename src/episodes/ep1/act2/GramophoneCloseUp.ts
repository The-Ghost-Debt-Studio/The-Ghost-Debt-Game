import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { CLOSE_UP_FOV as FOV, CloseUpStage } from "../village/CloseUpStage";
import { LockWheel } from "../village/lockWheel";
import {
  GRAM_LEVER_X,
  GRAM_PLATE_Z,
  GRAM_WHEEL_RADIUS,
  buildGramophoneLock,
  createGramophoneLockMaterials,
  type GramophoneLock,
  type GramophoneLockMaterials,
} from "./GramophoneLock";

const ease = (x: number) => x * x * (3 - 2 * x);
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));

export type GramophonePart =
  { kind: "wheel"; wheel: number } | { kind: "lever" } | { kind: "cabinet" };

export interface GramophoneFraming {
  width: number;
  height: number;
  aimY: number;
}

export interface GramophoneCloseUpEvents {
  onClick: () => void;
  onOpened: () => void;
}

/**
 * Uncle Sok's 1928 HMV gramophone cipher lock held close on its own lamplit stage:
 * four knurled antique brass wheels, an engraved escutcheon plate, a tactile brass
 * release lever, and the spinning 78 RPM shellac record & brass tonearm above.
 */
export class GramophoneCloseUp {
  readonly scene: Scene;
  readonly wheels: LockWheel[];
  readonly ready: Promise<void>;
  private readonly stage: CloseUpStage;
  private readonly lock: GramophoneLock;
  private readonly materials: GramophoneLockMaterials;
  private time = 0;
  private yaw = 0;
  private pitch = 0;
  private tilting = false;
  private leverPull = 0;
  private leverTarget = 0;
  private rattle = 0;
  private opening = -1;
  private platterAngle = 0;
  private clarityLevel = 0.2;

  constructor(
    engine: AbstractEngine,
    digits: readonly number[],
    private readonly events: GramophoneCloseUpEvents,
    private readonly still: boolean,
    wall: PBRMaterial | null,
  ) {
    const stage = (this.stage = new CloseUpStage(engine, "gramophone", 0.25));
    const scene = (this.scene = stage.scene);
    this.materials = createGramophoneLockMaterials(scene, "close", stage.reflection);
    this.materials.enamel.emissiveColor.set(0.06, 0.008, 0.004);
    this.lock = buildGramophoneLock(scene, null, this.materials, "close");
    this.wheels = [0, 1, 2, 3].map((i) => new LockWheel(digits[i] ?? 0));
    if (wall) stage.hangWall(wall, { face: 3.45, tile: 9 });
    else stage.buildWall({ tint: "#8f8172", upright: true, face: 3.45 });

    stage.castShadows(...this.lock.meshes);
    for (const mesh of this.lock.meshes) {
      mesh.receiveShadows = !this.lock.wheels.includes(mesh);
      mesh.isPickable = true;
    }

    this.choose(0);
    this.pose();
    scene.onBeforeRenderObservable.add(() => this.update(engine.getDeltaTime() / 1000));
    this.ready = stage.whenReady();
  }

  get digits(): [number, number, number, number] {
    return this.wheels.map((w) => w.digit) as [number, number, number, number];
  }

  get isOpen(): boolean {
    return this.opening >= 0;
  }

  get tilt(): { yaw: number; pitch: number } {
    return { yaw: this.yaw, pitch: this.pitch };
  }

  get pull(): number {
    return this.leverTarget;
  }

  setClarity(clarity: number): void {
    this.clarityLevel = clamp(clarity, 0, 1);
  }

  /** Lights the chosen brass wheel gently as if Sora tilted the hurricane lamp toward it. */
  choose(wheel: number): void {
    this.materials.wheels.forEach((material, i) => {
      const lit = i === wheel ? 1 : 0;
      material.emissiveColor.set(0.055 * lit, 0.032 * lit, 0.009 * lit);
    });
  }

  /** What part lies under normalized screen coordinates `(u, v)`. */
  partAt(u: number, v: number): GramophonePart {
    const mesh = this.stage.pick(u, v);
    const wheel = this.lock.wheels.findIndex((candidate) => candidate === mesh);
    if (wheel >= 0) return { kind: "wheel", wheel };
    if (mesh && this.lock.leverMeshes.some((candidate) => candidate === mesh))
      return { kind: "lever" };
    // Generous hit zone around the right-hand brass lever gate for touch & trackpad ease
    const [px, py] = this.stage.onPlane(u, v, GRAM_PLATE_Z - 0.15);
    if (Math.abs(px - GRAM_LEVER_X) < 0.42 && Math.abs(py) < 0.88) {
      return { kind: "lever" };
    }
    return { kind: "cabinet" };
  }

  /** Radians a brass wheel turns per vertical drag pixel so the knurled rim tracks the finger. */
  wheelTurn(pixels: number, viewHeight: number): number {
    const perUnit = viewHeight / (2 * Math.tan(FOV / 2) * -this.stage.camera.position.z);
    return pixels / perUnit / GRAM_WHEEL_RADIUS;
  }

  tiltCabinet(yaw: number, pitch: number): void {
    this.tilting = true;
    this.yaw = clamp(yaw, -0.32, 0.32);
    this.pitch = clamp(pitch, -0.2, 0.22);
  }

  releaseCabinet(): void {
    this.tilting = false;
  }

  faceFront(): void {
    this.tilting = false;
  }

  pullLever(share: number): void {
    this.leverTarget = clamp(share, 0, 1);
  }

  jam(): void {
    this.rattle = 1;
  }

  open(): void {
    if (!this.isOpen) this.opening = 0;
  }

  /** Frames the 4-wheel brass escutcheon and peeking turntable cleanly in the viewport. */
  frame(aspect: number, { width, height, aimY }: GramophoneFraming): void {
    const reach = 2 * Math.tan(FOV / 2);
    const dist = Math.max(height / reach, width / reach / aspect);
    // Slight elevated 3/4 view so the player sees both the brass wheels and the spinning shellac record
    this.stage.camera.position.set(0.14, aimY + 1.05, -dist);
    this.stage.camera.setTarget(new Vector3(0.14, aimY, 0));
  }

  /** Projects a point on the front face of the cipher wheels `(x, y)` into `[u, v]` screen shares. */
  project(x: number, y: number, aspect: number): [number, number] {
    const projection = Matrix.PerspectiveFovLH(FOV, aspect, 0.1, 100);
    const at = Vector3.TransformCoordinates(
      new Vector3(x, y, -GRAM_WHEEL_RADIUS),
      this.stage.camera.getViewMatrix(true).multiply(projection),
    );
    return [(at.x + 1) / 2, (1 - at.y) / 2];
  }

  dispose(): void {
    this.stage.dispose();
  }

  private update(seconds: number): void {
    const dt = Math.min(seconds, 0.05);
    this.time += dt;
    for (const wheel of this.wheels) {
      if (wheel.step(dt)) this.events.onClick();
    }
    if (!this.tilting) {
      this.yaw *= Math.exp(-6.5 * dt);
      this.pitch *= Math.exp(-6.5 * dt);
    }
    this.leverPull += (this.leverTarget - this.leverPull) * Math.min(1, dt * 18);
    this.rattle = Math.max(0, this.rattle - dt * 2.5);
    if (this.opening >= 0 && this.opening < 1) {
      this.opening = Math.min(1, this.opening + (this.still ? 1 : dt / 1.25));
      if (this.opening === 1) this.events.onOpened();
    }
    // Turntable spins unevenly when locked and steadies toward true 78 RPM as clarity rises
    if (!this.still) {
      const targetSpeed = this.isOpen
        ? 5.6
        : 2.2 + this.clarityLevel * 2.8 + Math.sin(this.time * 3.1) * (1 - this.clarityLevel) * 0.9;
      this.platterAngle -= dt * targetSpeed;
    }
    this.pose();
  }

  private pose(): void {
    const { root, wheels, lever, platter, tonearm } = this.lock;
    wheels.forEach((mesh, i) => (mesh.rotation.x = this.wheels[i].shown));
    const sway = this.still ? 0 : 1;
    const t = this.time;
    const rattleZ = sway * Math.sin(this.rattle * 34) * this.rattle * 0.011;
    root.rotation.set(
      this.pitch + sway * Math.sin(t * 0.65) * 0.004,
      this.yaw + sway * Math.sin(t * 0.42) * 0.008,
      rattleZ,
    );

    // Release lever: +0.46 rad = LOCK (top notch), -0.46 rad = PLAY (bottom notch)
    const openEase = this.opening >= 0 ? ease(clamp(this.opening / 0.45, 0, 1)) : 0;
    const jamJerk = sway * Math.abs(Math.sin(this.rattle * 26)) * this.rattle * 0.32;
    const leverShare = Math.min(1, Math.max(this.leverPull, openEase) + jamJerk * 0.45);
    lever.rotation.x = 0.46 - 0.92 * leverShare;

    if (platter) platter.rotation.y = this.platterAngle;

    // Tonearm hovers poised beside the record edge; when unlocked, glides onto the spinning grooves
    if (tonearm) {
      const armDrop = this.opening >= 0 ? ease(clamp((this.opening - 0.35) / 0.65, 0, 1)) : 0;
      tonearm.rotation.y = 0.34 * (1 - armDrop);
      tonearm.rotation.z = 0.09 * (1 - armDrop);
    }

    this.stage.flicker(t, sway);
  }
}
