import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { ghostSmootherstep } from "../entities/whiteGhostLook";

export type VigilGhostState =
  "idle" | "appearing" | "watching" | "turning" | "drifting" | "advancing" | "caught" | "vanishing";

export interface VigilGhostInput {
  /** Player feet position (world m). */
  feet: Vector3;
  /** Player horizontal movement speed (m/s). */
  speed: number;
  /** True while Sora's hurricane lamp is lit. */
  lampLit: boolean;
  /** True while Sora is crouched. */
  crouched: boolean;
  /** True while Sora is concealed inside a wardrobe. */
  hiding: boolean;
  /** True when the ghost has an unobstructed line of sight to Sora's eyes. */
  hasSight: boolean;
}

/** Where the Woman in White stands watching Uncle Sok's darkened coffin (clear of all 4 burners). */
export const VIGIL_GHOST_HOME = new Vector3(-2.65, 0, -19.25);
/** Side stilt shadow she drifts into when Sora douses her lamp in time. */
export const VIGIL_GHOST_DRIFT = new Vector3(-3.9, 0, -19.95);
/** Deep dark shadow behind the northwest stilts she glides backward into as she vanishes. */
export const VIGIL_GHOST_VANISH_BACK = new Vector3(-4.75, 0, -21.45);
/** Safe yard edge just outside the funeral canopy where Sora recovers if caught. */
export const VIGIL_RECOVER_SPOT = new Vector3(-1.5, 0, -9.4);

const APPEAR_SECONDS = 1.85;
const TURN_WARN_SECONDS = 2.25;
const TURN_CALM_SECONDS = 0.35;
const DRIFT_SECONDS = 5.4;
const CATCH_RECOVERY_DRIFT = 7.0;
const ADVANCE_SPEED = 4.45;
const ADVANCE_LOSE_SECONDS = 1.35;
const CATCH_DISTANCE = 1.25;
const VANISH_RECOIL_SECONDS = 0.28;
const VANISH_BODY_SECONDS = 2.22;
const VANISH_MIST_LINGER = 0.42;
const VANISH_TOTAL_SECONDS = VANISH_BODY_SECONDS + VANISH_MIST_LINGER;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smoothstep = (e0: number, e1: number, x: number): number =>
  ghostSmootherstep((x - e0) / (e1 - e0));

/**
 * Pure state machine for the Version B dying-incense stealth encounter:
 *
 * When the four corner incense sticks burn out naturally, the Woman in White condenses silently
 * beside Uncle Sok's darkened coffin. Shining Sora's bright hurricane lamp draws her gaze
 * (`turning`, 2.25 s warning). Dousing the lamp (`F`) and holding still/ducking out of sight makes
 * her fade into a translucent wisp and drift aside (`drifting`), opening a stealth window to
 * relight a corner burner. Ignoring her warning triggers a gliding advance (`advancing`) that can
 * catch Sora. Relighting any corner triggers a choreographed `2.45 s` recoil, backward levitating
 * glide, and smoky dissolve (`vanishing`) while keeping eye contact.
 */
export class VigilGhostBrain {
  readonly position = VIGIL_GHOST_HOME.clone();
  private _state: VigilGhostState = "idle";
  private stateTime = 0;
  private calmTime = 0;
  private loseTime = 0;
  private driftDuration = DRIFT_SECONDS;
  private matchHold = 0;
  private _presence = 0;
  private _mistOverride: number | undefined = undefined;
  private _lightLevel = 0;
  private _danger = 0;
  private _chill = 0;
  private readonly vanishStart = VIGIL_GHOST_HOME.clone();

  get state(): VigilGhostState {
    return this._state;
  }

  /** True whenever she is manifested in any active phase (except idle). */
  get active(): boolean {
    return this._state !== "idle";
  }

  /** True while she is blocking/watching the coffin (before being banished). */
  get haunting(): boolean {
    return this._state !== "idle" && this._state !== "vanishing";
  }

  /** 0–1 smooth visual opacity / dissolve presence for PBR material fading. */
  get presence(): number {
    return this._presence;
  }

  /** Optional dark forest shadow-mist override so cold smoke lingers softly after body vanishes. */
  get mistOverride(): number | undefined {
    return this._mistOverride;
  }

  /** 0–1 cold moonlight horror lighting scalar (lingers eerily during vanish). */
  get lightLevel(): number {
    return this._lightLevel;
  }

  /** 0–1 horror danger level driving heartbeat & peripheral adrenaline. */
  get danger(): number {
    return this._danger;
  }

  /** 0–1 cold lamp-guttering aura intensity near Sora. */
  get chill(): number {
    return this._chill;
  }

  get staringAtPlayer(): boolean {
    return (
      this._state === "turning" ||
      this._state === "advancing" ||
      this._state === "caught" ||
      this._state === "vanishing"
    );
  }

  get neckTilt(): number {
    if (this._state === "vanishing") return 0.46;
    if (this._state === "turning") return 0.36 * smoothstep(0, 0.55, this.stateTime);
    if (this._state === "advancing") return 0.24;
    if (this._state === "watching") return 0.08;
    return 0;
  }

  get hunch(): number {
    if (this._state === "vanishing")
      return 0.34 * (1 - smoothstep(1.1, VANISH_BODY_SECONDS, this.stateTime));
    if (this._state === "advancing") return 0.16;
    if (this._state === "watching") return 0.1;
    return 0.05;
  }

  get shudder(): number {
    if (this._state === "vanishing") {
      // Intense recoil shudder easing as she dissolves into cold smoke
      return (
        0.95 * (1 - 0.65 * smoothstep(VANISH_RECOIL_SECONDS, VANISH_BODY_SECONDS, this.stateTime))
      );
    }
    if (this._state === "turning") return 0.48;
    if (this._state === "advancing") return 0.62;
    return 0.08;
  }

  /** Begins her slow condensation beside the darkened coffin when corner incense runs out. */
  summon(): boolean {
    if (this._state !== "idle") return false;
    this.position.copyFrom(VIGIL_GHOST_HOME);
    this.enter("appearing");
    return true;
  }

  /**
   * Brief grace when Sora begins striking a match at a corner burner so she isn't unfairly
   * caught mid-strike if the ghost isn't already lunging at her.
   */
  noteMatchStrike(): void {
    if (this._state === "watching" || this._state === "turning" || this._state === "drifting") {
      this.matchHold = 0.85;
    }
  }

  /**
   * Triggers the smooth, scary recoil-and-dissolve vanish transition (called when fresh incense
   * catches flame or when a higher-priority beat clears the funeral canopy).
   */
  banish(): boolean {
    if (this._state === "idle" || this._state === "vanishing" || this._state === "caught")
      return false;
    this.vanishStart.copyFrom(this.position);
    this.enter("vanishing");
    return true;
  }

  /** Resets smoothly into a generous drifting window after Sora recovers from being caught. */
  afterCatch(): void {
    this.position.copyFrom(VIGIL_GHOST_DRIFT);
    this.driftDuration = CATCH_RECOVERY_DRIFT;
    this.enter("drifting");
  }

  /** Hard reset (checkpoint rollback, Episode dawn, or disposal). */
  reset(): void {
    this._state = "idle";
    this.stateTime = 0;
    this.calmTime = 0;
    this.loseTime = 0;
    this.matchHold = 0;
    this._presence = 0;
    this._mistOverride = undefined;
    this._lightLevel = 0;
    this._danger = 0;
    this._chill = 0;
    this.position.copyFrom(VIGIL_GHOST_HOME);
  }

  /** Advances stealth perception, gliding movement, and smooth vanish curves. Returns true on state transition. */
  update(dt: number, input: VigilGhostInput): boolean {
    if (this._state === "idle" || this._state === "caught") return false;
    const prev = this._state;
    this.stateTime += dt;
    if (this.matchHold > 0) this.matchHold = Math.max(0, this.matchHold - dt);

    const dx = input.feet.x - this.position.x;
    const dz = input.feet.z - this.position.z;
    const flatDist = Math.hypot(dx, dz);
    const onGround = input.feet.y < 1.55;

    if (this._state === "appearing") {
      const p = smoothstep(0, APPEAR_SECONDS, this.stateTime);
      this._presence = p;
      this._mistOverride = undefined;
      this._lightLevel = p * 0.88;
      this._danger = 0.28 * p;
      this.updateChill(flatDist, p * 0.65);
      if (this.stateTime >= APPEAR_SECONDS) this.enter("watching");
      return this._state !== prev;
    }

    if (this._state === "watching") {
      // Gently settle back toward home spot by Uncle Sok's coffin
      this.moveTowards(VIGIL_GHOST_HOME, 1.8, dt);
      this._presence = Math.min(1, this._presence + dt * 1.4);
      this._mistOverride = undefined;
      this._lightLevel = 0.85 * this._presence;
      this._danger = onGround && flatDist < 14 ? 0.35 + 0.18 * (1 - flatDist / 14) : 0.12;
      this.updateChill(flatDist, 0.72);

      if (this.matchHold <= 0 && this.spottingPlayer(input, flatDist, onGround)) {
        this.enter("turning");
      }
      return this._state !== prev;
    }

    if (this._state === "turning") {
      const progress = clamp(this.stateTime / TURN_WARN_SECONDS, 0, 1);
      this._presence = 1;
      this._lightLevel = 0.92 + 0.38 * progress;
      this._danger = 0.62 + 0.25 * progress;
      this.updateChill(flatDist, 0.85 + 0.15 * progress);

      const safeNow = this.isPlayerHidden(input, flatDist, onGround);
      if (safeNow) {
        this.calmTime += dt;
        if (this.calmTime >= TURN_CALM_SECONDS) {
          this.driftDuration = DRIFT_SECONDS;
          this.enter("drifting");
        }
      } else {
        this.calmTime = 0;
        if (this.matchHold <= 0 && this.stateTime >= TURN_WARN_SECONDS) {
          this.enter("advancing");
        }
      }
      return this._state !== prev;
    }

    if (this._state === "drifting") {
      // Smoothly dim to an eerie translucent shadow beside the far stilt, giving a clear stealth window
      const fadeOut = smoothstep(0, 1.15, this.stateTime);
      const fadeBack = smoothstep(this.driftDuration - 1.1, this.driftDuration, this.stateTime);
      const targetPos = fadeBack > 0.2 ? VIGIL_GHOST_HOME : VIGIL_GHOST_DRIFT;
      this.moveTowards(targetPos, 1.35, dt);
      this._presence = 1 - 0.72 * fadeOut + 0.72 * fadeBack;
      this._lightLevel = 0.28 + 0.55 * (1 - fadeOut + fadeBack);
      this._danger = 0.22 * this._presence;
      this.updateChill(flatDist, 0.35 * this._presence);

      if (this.stateTime >= this.driftDuration) this.enter("watching");
      return this._state !== prev;
    }

    if (this._state === "advancing") {
      this._presence = 1;
      this._lightLevel = 1.25;
      this._danger = clamp(0.82 + 0.18 * (1 - flatDist / 10), 0.78, 1);
      this.updateChill(flatDist, 1.0);

      // Glide directly toward Sora across the ground while staying outdoors/ground floor
      const goal = new Vector3(clamp(input.feet.x, -9.5, 9.5), 0, clamp(input.feet.z, -24.5, -5.5));
      this.moveTowards(goal, ADVANCE_SPEED, dt);

      const distAfter = Math.hypot(input.feet.x - this.position.x, input.feet.z - this.position.z);
      if (onGround && !input.hiding && distAfter <= CATCH_DISTANCE) {
        this.enter("caught");
        return true;
      }

      // Sora can break pursuit by killing her lamp and retreating, ducking upstairs, or breaking sight
      const escaped =
        !onGround ||
        input.hiding ||
        (!input.lampLit && (distAfter > 8.2 || !input.hasSight)) ||
        distAfter > 16.5;
      if (escaped) {
        this.loseTime += dt;
        if (this.loseTime >= ADVANCE_LOSE_SECONDS) {
          this.driftDuration = DRIFT_SECONDS;
          this.enter("drifting");
        }
      } else {
        this.loseTime = 0;
      }
      return this._state !== prev;
    }

    if (this._state === "vanishing") {
      const t = this.stateTime;
      // 1. Brief chilling recoil lock-on (0..0.28 s), then C2 backward levitating glide into stilt shadows
      const glide = smoothstep(VANISH_RECOIL_SECONDS, VANISH_BODY_SECONDS, t);
      Vector3.LerpToRef(this.vanishStart, VIGIL_GHOST_VANISH_BACK, glide, this.position);

      // 2. Strictly monotonic C2 quintic dissolve with lingering dark forest shadow-mist aftermath
      const dissolve = smoothstep(VANISH_RECOIL_SECONDS, VANISH_BODY_SECONDS, t);
      this._presence = t >= VANISH_BODY_SECONDS ? 0 : clamp(1 - dissolve, 0, 1);
      const mistPeak = VANISH_RECOIL_SECONDS + (VANISH_BODY_SECONDS - VANISH_RECOIL_SECONDS) * 0.48;
      this._mistOverride =
        t <= mistPeak
          ? smoothstep(0, mistPeak, t) * 0.92
          : (1 - smoothstep(mistPeak, VANISH_TOTAL_SECONDS, t)) * 0.92;
      // Sub-linear cold moonlight linger so her translucent mid-dissolve face & mist stay eerily readable all the way to zero
      this._lightLevel = clamp(Math.pow(this._presence, 0.6) * 1.18, 0, 1.25);
      this._danger = 0.55 * this._presence;
      this.updateChill(flatDist, 0.78 * this._presence);

      if (t >= VANISH_TOTAL_SECONDS) {
        this.reset();
      }
      return this._state !== prev;
    }

    return false;
  }

  private spottingPlayer(input: VigilGhostInput, flatDist: number, onGround: boolean): boolean {
    if (!onGround || input.hiding || !input.hasSight) return false;
    if (input.lampLit) return flatDist < 13.0;
    // Lamp OFF: crouching or standing still is safe outside 2.7 m; brisk walking noticed inside 3.9 m
    const darkRadius = input.crouched || input.speed < 0.85 ? 2.65 : 3.9;
    return flatDist < darkRadius;
  }

  private isPlayerHidden(input: VigilGhostInput, flatDist: number, onGround: boolean): boolean {
    if (!onGround || input.hiding || !input.hasSight || flatDist > 13.8) return true;
    // Turning off the lamp (F) outside arm's reach immediately calms her
    return !input.lampLit && flatDist > 3.0;
  }

  private updateChill(flatDist: number, scale: number): void {
    const near = clamp(1 - flatDist / 11.5, 0, 1);
    this._chill = near * near * scale;
  }

  private moveTowards(target: Vector3, speed: number, dt: number): void {
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 1e-4) return;
    const step = Math.min(dist, speed * dt);
    this.position.x += (dx / dist) * step;
    this.position.z += (dz / dist) * step;
    this.position.y = target.y;
  }

  private enter(next: VigilGhostState): void {
    this._state = next;
    this.stateTime = 0;
    this.calmTime = 0;
    this.loseTime = 0;
  }
}
