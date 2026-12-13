import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { CLOSE_UP_FOV as FOV, CloseUpStage } from "./CloseUpStage";
import { ClockTrain, type ClockHand } from "./clockTrain";
import {
  HANDS_Z,
  buildHallClock,
  createClockMaterials,
  poseClock,
  type HallClock,
  type HallClockMaterials,
} from "./HallClock";

const TAU = Math.PI * 2;
/** Seconds for the pendulum to go over and back, as the clock in the hall swings. */
const SWING_SECONDS = 2;
/** How much of the hall's boards one copy of their texture covers, in the clock's units. */
const WALL_TILE = 9;

/** How far round the dial a touch is, clockwise from twelve, and which hand it takes. */
export interface DialTouch {
  hand: ClockHand;
  angle: number;
}

/**
 * The hall clock held close: the same clock as on the wall (HallClock.ts), on a stage of its own.
 * It owns how the clock looks and moves; HallClockScreen owns the words, the pointer and the keys.
 */
export class HallClockCloseUp {
  readonly scene: Scene;
  readonly train: ClockTrain;
  readonly ready: Promise<void>;
  private readonly stage: CloseUpStage;
  private readonly clock: HallClock;
  private readonly materials: HallClockMaterials;
  private time = 0;
  private light = 1;
  private lightHome = 1;

  constructor(
    engine: AbstractEngine,
    hour: number,
    minute: number,
    private readonly onTick: () => void,
    /** Reduced motion: the pendulum and the lamp hold still. */
    private readonly still: boolean,
    /** The boards it hangs on in the hall. */
    wall: PBRMaterial | null,
  ) {
    const stage = (this.stage = new CloseUpStage(engine, "clock", -0.2));
    const scene = (this.scene = stage.scene);
    this.materials = createClockMaterials(scene, "close", stage.reflection);
    this.clock = buildHallClock(scene, null, this.materials, "close");
    this.train = new ClockTrain(hour, minute);
    if (wall) stage.hangWall(wall, { face: 0.06, tile: WALL_TILE });
    else stage.buildWall({ tint: "#8f8172", upright: true, face: 0.06 });
    for (const mesh of this.clock.meshes) {
      mesh.receiveShadows = mesh !== this.clock.glass;
      if (mesh !== this.clock.glass) stage.castShadows(mesh);
    }
    this.pose();
    scene.onBeforeRenderObservable.add(() => this.update(engine.getDeltaTime() / 1000));
    this.ready = stage.whenReady();
  }

  /** What a point touches, given as shares of the screen's width and height. */
  touch(u: number, v: number): DialTouch | null {
    const [x, y] = this.stage.onPlane(u, v, HANDS_Z);
    const r = Math.hypot(x, y);
    if (r > 1.2) return null;
    const angle = Math.atan2(x, y);
    const off = (hand: number) => {
      const d = angle - hand;
      return Math.cos(d) > 0 ? Math.abs(Math.sin(d)) * r : Infinity;
    };
    const toHour = off(this.train.hourAngle);
    // Anywhere else on the dial takes the minute hand, so a thumb need not hide what it turns.
    const hour = r < 0.72 && toHour < 0.14 && toHour < off(this.train.minuteAngle);
    return { hand: hour ? "hour" : "minute", angle };
  }

  /** The clockwise angle of a point about the dial, wherever it is. */
  angleAt(u: number, v: number): number {
    return Math.atan2(...this.stage.onPlane(u, v, HANDS_Z));
  }

  /** Lights the hand being worked a little, as if the lamp leaned towards it. */
  choose(hand: ClockHand | null): void {
    this.materials.hands.forEach((material, i) => {
      const lit = hand === (i === 0 ? "hour" : "minute") ? 1 : 0;
      material.emissiveColor.set(0.1 * lit, 0.06 * lit, 0.02 * lit);
    });
  }

  /** The lamp sinks, as if something had breathed on it. */
  darken(): void {
    this.lightHome = 0.12;
  }

  /** Fits `height` (or more, to fit `width`) of the clock, its dial at `dialV` down the screen. */
  frame(aspect: number, view: { width: number; height: number; dialV: number }): void {
    const height = Math.max(view.height, view.width / aspect);
    const aim = (view.dialV - 0.5) * height;
    const { camera } = this.stage;
    camera.position.set(0, aim + 0.1, HANDS_Z - height / (2 * Math.tan(FOV / 2)));
    camera.setTarget(new Vector3(0, aim, HANDS_Z));
  }

  dispose(): void {
    this.stage.dispose();
  }

  private update(seconds: number): void {
    const dt = Math.min(seconds, 0.05);
    this.time += dt;
    if (this.train.step(dt) > 0) this.onTick();
    this.light += (this.lightHome - this.light) * Math.min(1, dt * 3);
    this.stage.flicker(this.time, this.still ? 0 : 1, this.light);
    this.pose();
  }

  private pose(): void {
    poseClock(this.clock, this.train);
    this.clock.pendulum.rotation.z = this.still
      ? 0
      : Math.sin((this.time * TAU) / SWING_SECONDS) * 0.15;
  }
}
