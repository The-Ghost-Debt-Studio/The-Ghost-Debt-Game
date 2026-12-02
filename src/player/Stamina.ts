/**
 * Realistic first-person horror sprint stamina (Outlast / Amnesia / Visage pacing).
 *
 * Sora can sprint ("hurry") for ~6 seconds before becoming winded (`exhausted`).
 * Once exhausted she drops to walking speed until her breath recovers past `recoverAt`,
 * preventing infinite sprint-spam during ghost chases while keeping evasion fair and tactile.
 */
export interface StaminaConfig {
  /** Stamina drained per second while actively sprinting (default: ~6.25 s continuous sprint). */
  drainPerSec: number;
  /** Stamina recovered per second while standing or crouching still. */
  idleRecoverPerSec: number;
  /** Stamina recovered per second while walking at normal pace. */
  walkRecoverPerSec: number;
  /** Minimum stamina required to clear exhaustion and sprint again. */
  recoverAt: number;
  /** Brief breath-catch delay (s) after stopping a sprint before stamina climbs back up. */
  regenDelay: number;
}

export const DEFAULT_STAMINA_CONFIG: StaminaConfig = {
  drainPerSec: 0.16,
  idleRecoverPerSec: 0.24,
  walkRecoverPerSec: 0.13,
  recoverAt: 0.3,
  regenDelay: 0.55,
};

export interface StaminaStepResult {
  /** True if Sora is actually allowed to sprint this frame. */
  sprinting: boolean;
  /** True on the exact frame Sora runs out of breath (triggers heavy gasp SFX). */
  justExhausted: boolean;
  /** True on the exact frame Sora catches her breath again after exhaustion. */
  justRecovered: boolean;
}

export class Stamina {
  readonly config: StaminaConfig;
  /** 0 = completely winded, 1 = full breath. */
  level = 1;
  /** True once drained to 0 until `level` recovers back to `config.recoverAt`. */
  exhausted = false;
  /** True while actively sprinting this step. */
  sprinting = false;
  private delay = 0;

  constructor(config: Partial<StaminaConfig> = {}) {
    this.config = { ...DEFAULT_STAMINA_CONFIG, ...config };
  }

  /**
   * Advances stamina by `dt` seconds.
   * `wantsSprint`: player is holding hurry + pressing a movement direction while standing.
   * `moving`: player has non-zero movement input (walking vs standing/crouching still).
   * `adrenaline`: 0–1 chase adrenaline slightly eases drain (up to 15%) so high-stakes escapes feel fair.
   */
  update(dt: number, wantsSprint: boolean, moving: boolean, adrenaline = 0): StaminaStepResult {
    dt = Math.max(0, Math.min(0.1, dt));
    const c = this.config;
    const wasExhausted = this.exhausted;
    let justExhausted = false;
    let justRecovered = false;

    const canSprint = wantsSprint && moving && !this.exhausted && this.level > 0;
    this.sprinting = canSprint;

    if (canSprint) {
      const adrenalineRelief = 1 - Math.max(0, Math.min(1, adrenaline)) * 0.14;
      this.level = Math.max(0, this.level - dt * c.drainPerSec * adrenalineRelief);
      this.delay = c.regenDelay;
      if (this.level <= 0) {
        this.level = 0;
        this.exhausted = true;
        this.sprinting = false;
        if (!wasExhausted) justExhausted = true;
      }
    } else {
      if (this.delay > 0) {
        this.delay = Math.max(0, this.delay - dt);
      } else {
        const rate = moving ? c.walkRecoverPerSec : c.idleRecoverPerSec;
        this.level = Math.min(1, this.level + dt * rate);
      }
      if (this.exhausted && this.level >= c.recoverAt) {
        this.exhausted = false;
        justRecovered = true;
      }
    }

    return { sprinting: this.sprinting, justExhausted, justRecovered };
  }

  /** Restores full breath immediately (checkpoints, retries, cutscenes). */
  reset(): void {
    this.level = 1;
    this.exhausted = false;
    this.sprinting = false;
    this.delay = 0;
  }
}
