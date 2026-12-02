/**
 * Pure, deterministic breath-hold state machine for hiding inside Episode 1's upstairs wardrobes
 * while the Hallway Walker pauses right outside the wooden slats listening for Sora.
 */
export interface WardrobeBreathConfig {
  /** Max seconds Sora can hold her breath before an involuntary audible gasp. */
  maxHoldSeconds: number;
  /** Seconds to refill lungs completely when breathing freely. */
  recoverSeconds: number;
  /** Seconds after a forced gasp before Sora can hold her breath again. */
  gaspLockSeconds: number;
  /** Seconds of unheld breathing (while ghost listens at the slats) before she hears Sora. */
  noiseLimitSeconds: number;
}

export const DEFAULT_WARDROBE_BREATH: WardrobeBreathConfig = {
  maxHoldSeconds: 6.5,
  recoverSeconds: 3.4,
  gaspLockSeconds: 1.5,
  noiseLimitSeconds: 2.2,
};

export interface WardrobeBreathStep {
  /** True while actively holding breath. */
  holding: boolean;
  /** True on the exact frame Sora runs out of air and gasps loudly. */
  justGasped: boolean;
  /** True when the walker hears Sora (unheld breath too long, open lamp, or loud gasp at slats). */
  discovered: boolean;
  /** True on the exact frame an inspection ends safely after Sora held her breath. */
  justSurvived: boolean;
}

export class WardrobeBreath {
  readonly config: WardrobeBreathConfig;
  /** 0 = lungs empty, 1 = full breath. */
  breath = 1;
  holding = false;
  gasping = false;
  /** 0–1 how close the walker is to hearing Sora inside the wardrobe during an inspection. */
  exposure = 0;

  private gaspLock = 0;
  private wasInspecting = false;
  private heldDuringInspection = false;

  constructor(config: Partial<WardrobeBreathConfig> = {}) {
    this.config = { ...DEFAULT_WARDROBE_BREATH, ...config };
  }

  update(
    dt: number,
    wantsHold: boolean,
    walkerInspecting: boolean,
    lampOpen: boolean,
  ): WardrobeBreathStep {
    dt = Math.max(0, Math.min(0.1, dt));
    const c = this.config;
    let justGasped = false;
    let discovered = false;
    let justSurvived = false;

    if (this.gaspLock > 0) {
      this.gaspLock = Math.max(0, this.gaspLock - dt);
      if (this.gaspLock === 0) this.gasping = false;
    }

    const canHold = wantsHold && !this.gasping && this.breath > 0;
    this.holding = canHold;

    if (canHold) {
      this.breath = Math.max(0, this.breath - dt / c.maxHoldSeconds);
      if (walkerInspecting) this.heldDuringInspection = true;
      if (this.breath <= 0) {
        this.breath = 0;
        this.holding = false;
        this.gasping = true;
        this.gaspLock = c.gaspLockSeconds;
        justGasped = true;
      }
    } else {
      this.breath = Math.min(1, this.breath + dt / c.recoverSeconds);
    }

    if (walkerInspecting) {
      if (justGasped || lampOpen) {
        this.exposure = 1;
        discovered = true;
      } else if (this.holding) {
        this.exposure = Math.max(0, this.exposure - dt * 1.4);
      } else {
        this.exposure = Math.min(1, this.exposure + dt / c.noiseLimitSeconds);
        if (this.exposure >= 1) discovered = true;
      }
    } else {
      if (this.wasInspecting && this.heldDuringInspection) {
        justSurvived = true;
      }
      this.heldDuringInspection = false;
      this.exposure = Math.max(0, this.exposure - dt * 2.0);
    }

    this.wasInspecting = walkerInspecting;
    return { holding: this.holding, justGasped, discovered, justSurvived };
  }

  reset(): void {
    this.breath = 1;
    this.holding = false;
    this.gasping = false;
    this.exposure = 0;
    this.gaspLock = 0;
    this.wasInspecting = false;
    this.heldDuringInspection = false;
  }
}
