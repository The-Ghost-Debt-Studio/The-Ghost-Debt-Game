import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  doorwayPath,
  hearingRadius,
  throughDoorways,
  WALKER_CATCH_DISTANCE,
  WALKER_ROUTE,
  WALKER_SPEED,
  type WalkerAct,
} from "../data/walker";

export type WalkerState = "idle" | "walking" | "investigating" | "checking" | "caught" | "complete";

/** Faster purposeful glide when reacting to a heard sound or approaching a wardrobe. */
const WALKER_INVESTIGATE_SPEED = 1.7;
/** Duration (s) she stands breathing & scraping right outside a wardrobe listening for Sora. */
const WARDROBE_CHECK_SECONDS = 3.9;

/** Blind, deterministic threat. Sound can interrupt its route; inspects nearby occupied wardrobes. */
export class WalkerBrain {
  state: WalkerState = "idle";
  readonly position = WALKER_ROUTE[0].at.clone();
  direction = new Vector3(0, 0, -1);
  elapsed = 0;
  private routeIndex = 1;
  private pause = 0;
  private detour: Vector3[] = [];
  private resume: Vector3 | null = null;
  private returning = false;
  private checkTimer = 0;
  private checkTarget: Vector3 | null = null;
  private checkFace: Vector3 | null = null;
  private wardrobeChecked = false;

  get active(): boolean {
    return this.state === "walking" || this.state === "investigating" || this.state === "checking";
  }
  get waiting(): boolean {
    return this.pause > 0 || (this.state === "checking" && this.checkTimer > 0);
  }
  /** True while she is standing right outside the louvred slats listening closely for Sora. */
  get inspectingWardrobe(): boolean {
    return this.state === "checking" && this.checkTimer > 0;
  }

  /** What she is doing where she has stopped on her round (null walking, or listening). */
  get act(): WalkerAct | null {
    if (this.pause <= 0 || this.state !== "walking") return null;
    return WALKER_ROUTE[this.routeIndex - 1]?.act ?? null;
  }

  /** Seconds she has been stopped there. */
  get paused(): number {
    const total = WALKER_ROUTE[this.routeIndex - 1]?.pause ?? 0;
    return Math.max(0, total - this.pause);
  }

  start(): void {
    this.position.copyFrom(WALKER_ROUTE[0].at);
    this.routeIndex = 1;
    this.pause = 0;
    this.detour = [];
    this.resume = null;
    this.returning = false;
    this.checkTimer = 0;
    this.checkTarget = null;
    this.checkFace = null;
    this.wardrobeChecked = false;
    this.elapsed = 0;
    this.state = "walking";
  }

  reset(): void {
    this.state = "idle";
    this.detour = [];
    this.pause = 0;
    this.checkTimer = 0;
    this.checkTarget = null;
    this.checkFace = null;
    this.wardrobeChecked = false;
  }

  hear(at: Vector3, loudness: number, concealed: boolean): boolean {
    if (
      !this.active ||
      concealed ||
      this.state === "checking" ||
      Math.abs(at.y - this.position.y) > 1.2 ||
      Vector3.Distance(at, this.position) > hearingRadius(loudness)
    )
      return false;
    if (at.y < 2 || at.z < -18 || at.z > -10.5) return false;
    if (this.state === "investigating") return false;
    this.resume = this.position.clone();
    this.returning = false;
    this.pause = 0;
    this.detour = doorwayPath(this.position, at);
    this.state = "investigating";
    return true;
  }

  /**
   * Forces a wardrobe door-check inspection (used for QA or when Sora hides right in front of her).
   */
  beginWardrobeCheck(wardrobeFront: Vector3, wardrobeInterior: Vector3): void {
    if (!this.active) return;
    this.resume = this.position.clone();
    this.returning = false;
    this.pause = 0;
    this.checkTarget = wardrobeFront.clone();
    this.checkFace = wardrobeInterior.clone();
    this.checkTimer = 0;
    this.detour = doorwayPath(this.position, wardrobeFront);
    this.wardrobeChecked = true;
    this.state = "checking";
  }

  update(
    dt: number,
    sora: Vector3,
    concealed: boolean,
    wardrobeFront: Vector3 | null = null,
    wardrobeQuiet = true,
  ): void {
    // Small substeps preserve contact and the four-second pause across test / frame sizes.
    let remaining = Math.max(0, dt);
    while (remaining > 0 && this.active) {
      const step = Math.min(remaining, 0.05);
      remaining -= step;
      this.elapsed += step;

      // If Sora failed her breath-hold or gasped while the walker was inspecting the wardrobe!
      if (this.state === "checking" && this.checkTimer > 0 && !wardrobeQuiet) {
        this.state = "caught";
        return;
      }

      if (this.contact(sora, concealed)) {
        this.state = "caught";
        return;
      }

      // Trigger one tense wardrobe door-check if she passes within 4.2m of Sora's occupied wardrobe
      if (
        !this.wardrobeChecked &&
        wardrobeFront &&
        concealed &&
        this.state !== "checking" &&
        Math.abs(this.position.y - wardrobeFront.y) < 1 &&
        Vector3.Distance(this.position, wardrobeFront) < 4.2 &&
        throughDoorways(this.position, wardrobeFront)
      ) {
        this.beginWardrobeCheck(wardrobeFront, sora);
      }

      if (this.state === "checking") {
        if (this.checkTimer > 0) {
          this.checkTimer -= step;
          if (this.checkFace) {
            const look = this.checkFace.subtract(this.position);
            look.y = 0;
            if (look.lengthSquared() > 1e-4) this.direction.copyFrom(look).normalize();
          }
          if (this.checkTimer <= 0) {
            this.checkTimer = 0;
            this.returning = true;
            this.detour = this.resume ? doorwayPath(this.position, this.resume) : [];
            this.state = this.detour.length ? "investigating" : "walking";
            if (!this.detour.length) this.resume = null;
          }
          continue;
        }
        const goal = this.detour[0] ?? this.checkTarget;
        if (!goal) {
          this.checkTimer = WARDROBE_CHECK_SECONDS;
          continue;
        }
        const delta = goal.subtract(this.position);
        const distance = delta.length();
        const move = step * WALKER_INVESTIGATE_SPEED;
        if (distance > 0.0001) {
          this.direction.copyFrom(delta).normalize();
          this.position.addInPlace(delta.scale(Math.min(1, move / distance)));
        }
        if (distance <= move + 0.0001) {
          if (this.detour.length) this.detour.shift();
          if (!this.detour.length) {
            this.checkTimer = WARDROBE_CHECK_SECONDS;
            if (this.checkFace) {
              const look = this.checkFace.subtract(this.position);
              look.y = 0;
              if (look.lengthSquared() > 1e-4) this.direction.copyFrom(look).normalize();
            }
          }
        }
        continue;
      }

      if (this.pause > 0) {
        this.pause = Math.max(0, this.pause - step);
        continue;
      }
      const target =
        this.state === "investigating" ? this.detour[0] : WALKER_ROUTE[this.routeIndex]?.at;
      if (!target) {
        this.state = "complete";
        return;
      }
      const speed = this.state === "investigating" ? WALKER_INVESTIGATE_SPEED : WALKER_SPEED;
      const delta = target.subtract(this.position),
        distance = delta.length();
      if (distance > 0.0001) {
        this.direction.copyFrom(delta).normalize();
        this.position.addInPlace(delta.scale(Math.min(1, (step * speed) / distance)));
      }
      if (distance <= step * speed + 0.0001) this.arrive();
      if (this.contact(sora, concealed)) {
        this.state = "caught";
        return;
      }
    }
  }

  private contact(sora: Vector3, concealed: boolean): boolean {
    return (
      Math.abs(sora.y - this.position.y) < 1 &&
      throughDoorways(this.position, sora) &&
      Vector3.Distance(this.position, sora) < (concealed ? 0.43 : WALKER_CATCH_DISTANCE)
    );
  }

  private arrive(): void {
    if (this.state === "investigating") {
      this.detour.shift();
      if (this.detour.length) return;
      if (!this.returning && this.resume) {
        this.pause = 2;
        this.detour = doorwayPath(this.position, this.resume);
        this.returning = true;
      } else {
        this.state = "walking";
        this.resume = null;
      }
    } else {
      this.pause = WALKER_ROUTE[this.routeIndex].pause ?? 0;
      this.routeIndex++;
      if (this.routeIndex >= WALKER_ROUTE.length) this.state = "complete";
    }
  }
}
