import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { HOUSE_FLOOR } from "../data/houseWalls";
import { doorwayPath, throughDoorways } from "../data/walker";

export type EscapeState = "idle" | "chasing" | "caught" | "escaped";

/** Where Sora respawns cleanly if caught during the Act III escape run (Sok's study doorway). */
export const ESCAPE_RETRY_FEET = new Vector3(1.45, HOUSE_FLOOR, -25.05);
export const ESCAPE_RETRY_YAW = -Math.PI / 2;
/** North dark corridor spawn where the white-dress ghost erupts behind Sora. */
export const ESCAPE_GHOST_SPAWN = new Vector3(0, HOUSE_FLOOR, -32.25);

/** Ordered staircase & sanctuary waypoints guiding the pursuing ghost smoothly downstairs. */
export const ESCAPE_STAIR_PATH: readonly Vector3[] = [
  new Vector3(0, HOUSE_FLOOR, -25.05),
  new Vector3(0, HOUSE_FLOOR, -22.7),
  new Vector3(-0.85, HOUSE_FLOOR, -22.6),
  new Vector3(-0.85, HOUSE_FLOOR, -20.6),
  new Vector3(-2.45, HOUSE_FLOOR, -18.4),
  new Vector3(-2.45, HOUSE_FLOOR, -16.6),
  new Vector3(0, HOUSE_FLOOR, -12.4),
  new Vector3(0, HOUSE_FLOOR, -10.75),
  new Vector3(-6.05, HOUSE_FLOOR, -10.75),
  new Vector3(-8.6, 0, -10.75),
  new Vector3(-5.8, 0, -12.2),
  new Vector3(-2.4, 0, -14.2),
];

/** True when Sora reaches the blessed firelight of the funeral altar under the front block. */
export function inEscapeSanctuary(feet: { x: number; y: number; z: number }): boolean {
  return feet.y < 1.25 && Math.abs(feet.x) < 4.6 && feet.z > -19.2 && feet.z < -11.0;
}

/** True when Sora steps out of Sok's study carrying the bronze token, launching the chase. */
export function shouldStartEscape(feet: { x: number; y: number; z: number }): boolean {
  return feet.y > 2.0 && feet.x < 1.35 && feet.z < -22.0 && feet.z > -33.8;
}

export const ESCAPE_BASE_SPEED = 2.75;
export const ESCAPE_RUBBERBAND_SPEED = 3.55;
export const ESCAPE_CATCH_DISTANCE = 1.25;

/**
 * Pure deterministic pursuit brain for Episode 1's Act III Climax Escape Run:
 * chases Sora from Sok's study down the long corridor, through the washing room and front hall,
 * down the front stairs, and across the yard until she reaches the funeral altar sanctuary.
 */
export class EscapeBrain {
  state: EscapeState = "idle";
  readonly position = ESCAPE_GHOST_SPAWN.clone();
  readonly direction = new Vector3(0, 0, 1);
  elapsed = 0;

  private stairIndex = 0;
  private path: Vector3[] = [];
  private repath = 0;

  get active(): boolean {
    return this.state === "chasing";
  }

  start(spawn: Vector3 = ESCAPE_GHOST_SPAWN): void {
    this.position.copyFrom(spawn);
    this.direction.set(0, 0, 1);
    this.elapsed = 0;
    this.stairIndex = 0;
    this.path = [];
    this.repath = 0;
    this.state = "chasing";
  }

  reset(): void {
    this.state = "idle";
    this.path = [];
    this.stairIndex = 0;
    this.repath = 0;
  }

  update(dt: number, sora: Vector3): void {
    let remaining = Math.max(0, dt);
    while (remaining > 1e-8 && this.state === "chasing") {
      const step = Math.min(remaining, 0.05);
      remaining -= step;
      this.elapsed += step;

      if (inEscapeSanctuary(sora)) {
        this.state = "escaped";
        return;
      }

      if (this.contact(sora)) {
        this.state = "caught";
        return;
      }

      const distToSora = Vector3.Distance(this.position, sora);
      // Keep relentless horror pressure: base speed 2.75 m/s, catching up briskly if > 9m back
      const speed = distToSora > 9.5 ? ESCAPE_RUBBERBAND_SPEED : ESCAPE_BASE_SPEED;
      const ghostUpstairs = this.position.y > 1.3;
      const soraUpstairs = sora.y > 1.3;

      let goal: Vector3;
      if (ghostUpstairs && soraUpstairs) {
        // Both upstairs: route strictly through real house doorways toward Sora!
        this.repath -= step;
        if (this.repath <= 0 || !this.path.length) {
          this.path = doorwayPath(this.position, sora);
          this.repath = 0.25;
        }
        goal = this.path[0] ?? sora;
      } else if (ghostUpstairs && !soraUpstairs) {
        // Sora already descended: follow the authored stair & veranda waypoints downstairs!
        while (
          this.stairIndex < ESCAPE_STAIR_PATH.length - 1 &&
          Vector3.Distance(this.position, ESCAPE_STAIR_PATH[this.stairIndex]) < 0.45
        ) {
          this.stairIndex++;
        }
        // Skip ahead to nearest forward stair node if ghost is already past earlier ones
        while (
          this.stairIndex < 7 &&
          ESCAPE_STAIR_PATH[this.stairIndex].z < this.position.z - 0.5 &&
          Math.abs(ESCAPE_STAIR_PATH[this.stairIndex].x - this.position.x) < 2.2
        ) {
          this.stairIndex++;
        }
        const wp = ESCAPE_STAIR_PATH[this.stairIndex];
        if (wp.y > 1.3 && this.position.y > 1.3 && !throughDoorways(this.position, wp)) {
          this.repath -= step;
          if (this.repath <= 0 || !this.path.length) {
            this.path = doorwayPath(this.position, wp);
            this.repath = 0.25;
          }
          goal = this.path[0] ?? wp;
        } else {
          this.path = [];
          goal = wp;
        }
      } else {
        // Both downstairs on the ground/yard: pursue directly toward Sora!
        this.path = [];
        goal = new Vector3(sora.x, Math.max(0, sora.y), sora.z);
      }

      const delta = goal.subtract(this.position);
      const len = delta.length();
      const travel = step * speed;
      if (len > 1e-4) {
        this.direction.copyFrom(delta).scaleInPlace(1 / len);
        this.position.addInPlace(delta.scale(Math.min(1, travel / len)));
      }
      if (len <= travel + 0.02 && this.path.length) {
        this.path.shift();
      }

      if (this.contact(sora)) {
        this.state = "caught";
        return;
      }
    }
  }

  private contact(sora: Vector3): boolean {
    if (Math.abs(sora.y - this.position.y) > 1.15) return false;
    const dist = Vector3.Distance(this.position, sora);
    if (dist > ESCAPE_CATCH_DISTANCE) return false;
    if (this.position.y > 1.3 && sora.y > 1.3) {
      return throughDoorways(this.position, sora);
    }
    return true;
  }
}
