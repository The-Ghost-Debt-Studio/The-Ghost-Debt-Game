import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { easeBetween } from "./spring";

const GRAVITY = 9.81;

export interface RollingBowl {
  /** Where it stands: the middle of its foot. */
  from: Vector3;
  /** The way it goes, flat and of length 1. */
  heading: Vector3;
  radius: number;
  height: number;
  /** How far it slides before it is over the edge (m). */
  slide: number;
  /** How far it rolls once it is down (m). */
  roll: number;
  ground: (x: number, z: number) => number;
}

/**
 * A round bowl pushed off an edge: it slides, tips over, strikes the ground and springs up once,
 * rolls away on its rim, losing speed, and rings round and round till it lies still, mouth up.
 */
export class BowlRoll {
  readonly seconds: number;
  /** When it strikes the ground: off the edge, off its bounce, and once it lies still (s). */
  readonly strikes: readonly [number, number, number];
  private readonly speed = 1.45;
  private readonly slideFor: number;
  private readonly fallFor: number;
  private readonly hopFor: number;
  private readonly rollFor: number;
  private readonly settleFor = 1.15;
  private readonly edgeY: number;
  private readonly hopLift = 1.35;
  private readonly tilting = new Quaternion();
  private readonly spinning = new Quaternion();
  private readonly axis = new Vector3();
  private readonly middle = new Vector3();
  private readonly foot = new Vector3();

  constructor(private readonly bowl: RollingBowl) {
    const { from, height, radius, slide, roll } = bowl;
    this.edgeY = from.y + height / 2;
    this.slideFor = (2 * slide) / this.speed;
    // It is on its rim by the time it strikes, so its middle comes to a radius off the ground.
    const down = this.groundAt(slide + 0.4) + radius;
    this.fallFor = Math.sqrt((2 * Math.max(0.02, this.edgeY - down)) / GRAVITY);
    const struck = slide + this.speed * this.fallFor;
    const rise = this.groundAt(struck + 0.3) - this.groundAt(struck);
    this.hopFor =
      (this.hopLift + Math.sqrt(Math.max(0, this.hopLift ** 2 - 2 * GRAVITY * rise))) / GRAVITY;
    this.rollFor = (2 * roll) / this.speed;
    const landed = this.slideFor + this.fallFor;
    this.seconds = landed + this.hopFor + this.rollFor + this.settleFor * 0.55;
    this.strikes = [landed, landed + this.hopFor, this.seconds - this.settleFor * 0.3];
  }

  /** How far along its way it has come, `t` seconds after it began to move (m). */
  private distance(t: number): number {
    const { slide, roll } = this.bowl;
    if (t < this.slideFor) return slide * (t / this.slideFor) ** 2;
    const free = this.fallFor + this.hopFor;
    const since = t - this.slideFor;
    if (since < free) return slide + this.speed * since;
    const part = Math.min(1, (since - free) / this.rollFor);
    return slide + this.speed * free + roll * (1 - (1 - part) ** 2);
  }

  private groundAt(along: number): number {
    const { from, heading, ground } = this.bowl;
    return ground(from.x + heading.x * along, from.z + heading.z * along);
  }

  pose(time: number, node: TransformNode): void {
    const { from, heading, radius, height } = this.bowl;
    const t = Math.max(0, Math.min(this.seconds, time));
    const along = this.distance(t);
    const struck = this.slideFor + this.fallFor;
    const rolling = struck + this.hopFor;
    const settling = this.seconds - this.settleFor;
    // It tips as it goes over, stands on its rim while it rolls, and sinks down ringing.
    const sunk = Math.max(0, Math.min(1, (t - settling) / this.settleFor));
    const tilt =
      (Math.PI / 2) *
      (t < struck ? easeBetween(this.slideFor * 0.8, struck, t) : (1 - sunk) ** 1.5);
    const round = Math.PI * 3.4 * sunk * sunk;
    const resting = radius * Math.sin(tilt) + (height / 2) * Math.cos(tilt);

    let y: number;
    if (t < this.slideFor) y = this.edgeY;
    else if (t < struck) y = this.edgeY - (GRAVITY * (t - this.slideFor) ** 2) / 2;
    else if (t < rolling) {
      const up = t - struck;
      const start = this.groundAt(this.distance(struck)) + radius;
      y = Math.max(
        start + this.hopLift * up - (GRAVITY * up * up) / 2,
        this.groundAt(along) + resting,
      );
    } else y = this.groundAt(along) + resting;

    this.middle.set(from.x + heading.x * along, y, from.z + heading.z * along);
    this.axis.set(
      heading.x * Math.cos(round) - heading.z * Math.sin(round),
      0,
      heading.x * Math.sin(round) + heading.z * Math.cos(round),
    );
    Quaternion.RotationAxisToRef(this.axis, tilt, this.tilting);
    const turned = Math.max(0, along - this.distance(this.slideFor)) / radius;
    Quaternion.RotationAxisToRef(Vector3.UpReadOnly, -turned, this.spinning);
    node.rotationQuaternion ??= new Quaternion();
    this.tilting.multiplyToRef(this.spinning, node.rotationQuaternion);
    this.foot.set(0, height / 2, 0).rotateByQuaternionToRef(this.tilting, this.foot);
    this.middle.subtractToRef(this.foot, node.position);
  }
}
