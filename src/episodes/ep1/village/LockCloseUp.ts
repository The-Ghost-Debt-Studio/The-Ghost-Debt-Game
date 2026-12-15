import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import {
  WHEEL_RADIUS,
  LOCK_TOP,
  buildBarrelLock,
  createLockMaterials,
  type BarrelLock,
  type LockMaterials,
} from "./BarrelLock";
import { CLOSE_UP_FOV as FOV, CloseUpStage } from "./CloseUpStage";
import { LockWheel } from "./lockWheel";

const TAU = Math.PI * 2;
const ease = (x: number) => x * x * (3 - 2 * x);
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));

export type LockPart = { kind: "wheel"; wheel: number } | { kind: "shackle" } | { kind: "lock" };

/** How much of the lock has to fit, in its own units: a phone held upright needs it taller. */
export interface LockFraming {
  width: number;
  height: number;
  aimY: number;
}

export interface LockCloseUpEvents {
  onClick: () => void;
  /** The lock was turned away from its numbers, or back to them. */
  onTurned: (away: boolean) => void;
  onOpened: () => void;
}

/**
 * The compound gate's lock held close: the gate's own lock (BarrelLock.ts) against its teak, on
 * a stage of its own. It owns how the lock looks and moves; GateLockScreen owns the words, the
 * pointer and the keys.
 */
export class LockCloseUp {
  readonly scene: Scene;
  readonly wheels: LockWheel[];
  readonly ready: Promise<void>;
  private readonly stage: CloseUpStage;
  private readonly lock: BarrelLock;
  private readonly materials: LockMaterials;
  private time = 0;
  private yaw = 0;
  private yawSpeed = 0;
  private yawHome = 0;
  private pitch = 0;
  private turningLock = false;
  private turnedAway = false;
  private lift = 0;
  private liftTarget = 0;
  private rattle = 0;
  private opening = -1;

  constructor(
    engine: AbstractEngine,
    digits: readonly number[],
    private readonly events: LockCloseUpEvents,
    /** Reduced motion: the lock hangs still and opens at once. */
    private readonly still: boolean,
  ) {
    const stage = (this.stage = new CloseUpStage(engine, "lock"));
    const scene = (this.scene = stage.scene);
    this.materials = createLockMaterials(scene, "close", stage.reflection);
    this.materials.enamel.emissiveColor.set(0.06, 0.008, 0.004);
    this.lock = buildBarrelLock(scene, null, this.materials, { detail: "close", linksEachSide: 9 });
    this.wheels = digits.map((digit) => new LockWheel(digit));
    stage.buildWall({ tint: "#a89a8c", face: 1.55 });
    stage.castShadows(...this.lock.meshes);
    for (const mesh of this.lock.meshes) {
      mesh.receiveShadows = !this.lock.wheels.includes(mesh);
      mesh.isPickable = mesh !== this.lock.chain;
    }

    this.choose(0);
    this.pose();
    scene.onBeforeRenderObservable.add(() => this.update(engine.getDeltaTime() / 1000));
    this.ready = stage.whenReady();
  }

  get digits(): [number, number, number] {
    return this.wheels.map((wheel) => wheel.digit) as [number, number, number];
  }

  get isOpen(): boolean {
    return this.opening >= 0;
  }

  get turn(): { yaw: number; pitch: number } {
    return { yaw: this.yaw, pitch: this.pitch };
  }

  /** Lights the chosen wheel a little, as if the lamp leaned towards it. */
  choose(wheel: number): void {
    this.materials.wheels.forEach((material, i) => {
      const lit = i === wheel ? 1 : 0;
      material.emissiveColor.set(0.05 * lit, 0.028 * lit, 0.008 * lit);
    });
  }

  /** What is under a point, given as shares of the screen's width and height. */
  partAt(u: number, v: number): LockPart {
    const mesh = this.stage.pick(u, v);
    const wheel = this.lock.wheels.findIndex((candidate) => candidate === mesh);
    if (wheel >= 0) return { kind: "wheel", wheel };
    return mesh === this.lock.shackle ? { kind: "shackle" } : { kind: "lock" };
  }

  /** Radians a wheel turns for each pixel dragged, so the brass stays under the finger. */
  wheelTurn(pixels: number, viewHeight: number): number {
    const perUnit = viewHeight / (2 * Math.tan(FOV / 2) * -this.stage.camera.position.z);
    return (pixels / perUnit / WHEEL_RADIUS) * (Math.sign(Math.cos(this.yaw)) || 1);
  }

  turnLock(yaw: number, pitch: number): void {
    this.turningLock = true;
    this.yaw = yaw;
    this.pitch = clamp(pitch, -0.55, 0.55);
  }

  /** Lets the lock swing to rest on whichever side is nearer. */
  releaseLock(): void {
    this.turningLock = false;
    this.yawHome = Math.round(this.yaw / Math.PI) * Math.PI;
  }

  faceFront(): void {
    this.yawHome = Math.round(this.yaw / TAU) * TAU;
  }

  /** How far the shackle is being pulled, 0 to 1. */
  get pull(): number {
    return this.liftTarget;
  }

  pullShackle(share: number): void {
    this.liftTarget = clamp(share, 0, 1);
  }

  jam(): void {
    this.rattle = 1;
  }

  open(): void {
    if (!this.isOpen) this.opening = 0;
  }

  /** Fits the lock to a view of this shape. */
  frame(aspect: number, { width, height, aimY }: LockFraming): void {
    const reach = 2 * Math.tan(FOV / 2);
    this.stage.camera.position.set(0, 0.3, -Math.max(height / reach, width / reach / aspect));
    this.stage.camera.setTarget(new Vector3(0, aimY, 0));
  }

  /** Where a point on the lock's face falls, as shares of the screen's width and height. */
  project(x: number, y: number, aspect: number): [number, number] {
    const projection = Matrix.PerspectiveFovLH(FOV, aspect, 0.1, 100);
    const at = Vector3.TransformCoordinates(
      new Vector3(x, y, -0.8),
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
    for (const wheel of this.wheels) if (wheel.step(dt)) this.events.onClick();
    if (this.turningLock) this.yawSpeed = 0;
    else {
      this.yawSpeed += (this.yawHome - this.yaw) * 26 * dt;
      this.yawSpeed *= Math.exp(-5.2 * dt);
      this.yaw += this.yawSpeed * dt;
      this.pitch *= Math.exp(-5 * dt);
    }
    const away = Math.abs(Math.sin(this.yaw / 2)) > 0.22;
    if (away !== this.turnedAway) this.events.onTurned((this.turnedAway = away));
    this.lift += (this.liftTarget - this.lift) * Math.min(1, dt * 18);
    this.rattle = Math.max(0, this.rattle - dt * 2.4);
    if (this.opening >= 0 && this.opening < 1) {
      this.opening = Math.min(1, this.opening + (this.still ? 1 : dt / 1.5));
      if (this.opening === 1) this.events.onOpened();
    }
    this.pose();
  }

  private pose(): void {
    const { hang, barrel, shackle, wheels } = this.lock;
    wheels.forEach((mesh, i) => (mesh.rotation.x = this.wheels[i].shown));
    const sway = this.still ? 0 : 1;
    const t = this.time;
    hang.rotation.set(
      this.pitch + sway * Math.sin(t * 0.7) * 0.006,
      this.yaw + sway * Math.sin(t * 0.43) * 0.014,
      sway * (Math.sin(t * 0.6) * 0.004 + Math.sin(this.rattle * 30) * this.rattle * 0.012),
    );
    const jerk = sway * Math.abs(Math.sin(this.rattle * 22)) * this.rattle;
    shackle.position.y = -LOCK_TOP + (this.lift + jerk) * 0.05;
    // The barrel drops off the left leg, then swings away on the right one.
    const drop = ease(clamp(this.opening / 0.35, 0, 1));
    const swing = ease(clamp((this.opening - 0.3) / 0.7, 0, 1));
    barrel.position.y = -LOCK_TOP - 0.52 * drop;
    barrel.rotation.y = -0.5 * swing;
    barrel.rotation.z = -0.13 * swing;
    this.stage.flicker(t, sway);
  }
}
