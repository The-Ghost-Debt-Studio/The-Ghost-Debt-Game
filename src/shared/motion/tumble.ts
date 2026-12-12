import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

const GRAVITY = 9.81;

export interface TumbleStop {
  at: Vector3;
  turn: Quaternion;
  /** How high it springs off the last place before it comes down here (m). */
  hop?: number;
  /** It slides or rolls here over this long instead, losing speed as it goes. */
  roll?: number;
}

interface Leg extends TumbleStop {
  from: Vector3;
  fromTurn: Quaternion;
  start: number;
  seconds: number;
  lift: number;
}

/**
 * Something knocked off its place: it falls from stop to stop as a thing of its weight does, each
 * drop taking the time that height takes, with no jump in where it is or how it lies.
 */
export class Tumble {
  readonly seconds: number;
  private readonly legs: Leg[] = [];

  constructor(at: Vector3, turn: Quaternion, stops: readonly TumbleStop[]) {
    let from = at.clone();
    let fromTurn = turn.clone();
    let start = 0;
    for (const stop of stops) {
      const lift = Math.sqrt(2 * GRAVITY * Math.max(0, stop.hop ?? 0));
      const drop = lift * lift + 2 * GRAVITY * (from.y - stop.at.y);
      const seconds = stop.roll ?? Math.max(0.02, (lift + Math.sqrt(Math.max(0, drop))) / GRAVITY);
      this.legs.push({ ...stop, from, fromTurn, start, seconds, lift });
      from = stop.at.clone();
      fromTurn = stop.turn.clone();
      start += seconds;
    }
    this.seconds = start;
  }

  /** When it comes to its stop `index` (s). */
  lands(index: number): number {
    const leg = this.legs[index];
    return leg.start + leg.seconds;
  }

  /** Puts `node` where it is `t` seconds after it left its place. */
  pose(t: number, node: TransformNode): void {
    let leg = this.legs[0];
    for (const next of this.legs) if (t >= next.start) leg = next;
    const since = Math.max(0, Math.min(leg.seconds, t - leg.start));
    const part = since / leg.seconds;
    const way = leg.roll ? 1 - (1 - part) ** 2 : part;
    Vector3.LerpToRef(leg.from, leg.at, way, node.position);
    if (!leg.roll && part < 1)
      node.position.y = leg.from.y + leg.lift * since - (GRAVITY * since * since) / 2;
    node.rotationQuaternion ??= new Quaternion();
    Quaternion.SlerpToRef(leg.fromTurn, leg.turn, way, node.rotationQuaternion);
  }
}
