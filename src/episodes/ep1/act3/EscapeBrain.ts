import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { HOUSE_FLOOR } from "../data/houseWalls";
import { housePath, openBetween } from "../data/houseNavigation";

export type EscapeState = "idle" | "chasing" | "caught" | "escaped";

/** Where Sora respawns cleanly if caught during the Act III escape run (Sok's study doorway). */
export const ESCAPE_RETRY_FEET = new Vector3(1.45, HOUSE_FLOOR, -25.05);
export const ESCAPE_RETRY_YAW = -Math.PI / 2;
/** North dark corridor spawn where the white-dress ghost erupts behind Sora. */
export const ESCAPE_GHOST_SPAWN = new Vector3(0, HOUSE_FLOOR, -32.25);
/** If Sora stands there herself: from the front hall. */
export const ESCAPE_HALL_SPAWN = new Vector3(0, HOUSE_FLOOR, -20.6);

/** True when Sora reaches the blessed firelight of the funeral altar under the front block. */
export function inEscapeSanctuary(feet: { x: number; y: number; z: number }): boolean {
  return feet.y < 1.25 && Math.abs(feet.x) < 4.6 && feet.z > -19.2 && feet.z < -11.0;
}

/** True when Sora steps out of Sok's study carrying the bronze token, launching the chase. */
export function shouldStartEscape(feet: { x: number; y: number; z: number }): boolean {
  return feet.y > 2.0 && feet.x < 1.35 && feet.z < -22.0 && feet.z > -33.8;
}

/**
 * Her pace by how far behind she is (m, m/s). Sora runs at 4.25 and walks at 2.45: at a run
 * she pulls away only slowly, once she stops to look round it is on her, and a long lead never
 * lasts, so the steps behind are always close.
 */
const PACE = { near: 3, nearSpeed: 3.5, far: 8, farSpeed: 4.75 } as const;
/** She stands and screams before she comes (s): the moment to turn and run. */
export const ESCAPE_RISE = 0.9;
/** Each time Sora is caught she comes a little slower, down to this share. */
const EASE = { step: 0.06, least: 0.8 } as const;
export const ESCAPE_CATCH_DISTANCE = 1.05;
const REPATH = 0.22;

export function escapePace(distance: number): number {
  const u = Math.max(0, Math.min(1, (distance - PACE.near) / (PACE.far - PACE.near)));
  return PACE.nearSpeed + (PACE.farSpeed - PACE.nearSpeed) * u;
}

/**
 * The run from Sok's study to the funeral altar, Act III. She follows Sora the way Sora can
 * go: through the doorways, down either stair or the open trapdoor, round the posts under the
 * house, and back up again if Sora turns back.
 */
export class EscapeBrain {
  state: EscapeState = "idle";
  readonly position = ESCAPE_GHOST_SPAWN.clone();
  readonly direction = new Vector3(0, 0, 1);
  elapsed = 0;
  /** Times Sora has been caught on this run. */
  retries = 0;
  trapdoorOpen = false;

  private path: Vector3[] = [];
  private repath = 0;

  get active(): boolean {
    return this.state === "chasing";
  }

  /** Still standing where she appeared. */
  get rising(): boolean {
    return this.active && this.elapsed < ESCAPE_RISE;
  }

  start(spawn: Vector3 = ESCAPE_GHOST_SPAWN): void {
    this.position.copyFrom(spawn);
    this.direction.set(0, 0, 1);
    this.elapsed = 0;
    this.path = [];
    this.repath = 0;
    this.state = "chasing";
  }

  reset(): void {
    if (this.state === "caught") this.retries++;
    this.state = "idle";
    this.path = [];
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
      if (this.rising) {
        this.look(sora);
        continue;
      }
      if (this.contact(sora)) {
        this.state = "caught";
        return;
      }
      this.repath -= step;
      if (this.repath <= 0 || !this.path.length) {
        this.path = housePath(this.position, sora, this.trapdoorOpen ? [] : ["trapdoor"]);
        this.repath = REPATH;
      }
      const ease = Math.max(EASE.least, 1 - this.retries * EASE.step);
      this.follow(step * escapePace(Vector3.Distance(this.position, sora)) * ease);
      if (this.contact(sora)) this.state = "caught";
    }
  }

  private follow(travel: number): void {
    while (this.path.length && travel > 0) {
      const delta = this.path[0].subtract(this.position);
      const distance = delta.length();
      if (distance > 1e-4) this.direction.copyFrom(delta).scaleInPlace(1 / distance);
      if (distance > travel) {
        this.position.addInPlace(delta.scale(travel / distance));
        return;
      }
      this.position.copyFrom(this.path[0]);
      travel -= distance;
      this.path.shift();
    }
  }

  private look(at: Vector3): void {
    const to = at.subtract(this.position);
    to.y = 0;
    if (to.lengthSquared() > 1e-4) this.direction.copyFrom(to).normalize();
  }

  private contact(sora: Vector3): boolean {
    return (
      Math.abs(sora.y - this.position.y) < 1.15 &&
      Vector3.Distance(this.position, sora) < ESCAPE_CATCH_DISTANCE &&
      openBetween(this.position, sora)
    );
  }
}
