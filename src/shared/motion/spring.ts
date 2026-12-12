/**
 * A value that follows a goal as a weight on a spring does: it starts gently, and stops gently.
 * `damping` 1 settles without passing the goal; below 1 it swings past and back (cloth, hair).
 */
export class Spring {
  velocity = 0;

  constructor(
    /** How quickly it follows (radians/s): about `4 / rate` seconds to arrive. */
    private readonly rate: number,
    private readonly damping = 1,
    public value = 0,
  ) {}

  /** Puts it at `value`, at rest. */
  set(value: number): void {
    this.value = value;
    this.velocity = 0;
  }

  /** Follows `goal` for `dt` seconds, never faster than `limit` a second. */
  step(goal: number, dt: number, rate = this.rate, limit = Infinity): number {
    // Short steps of its own, so a slow frame moves it as several quick ones would.
    const steps = Math.max(1, Math.ceil(dt * 120));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.velocity +=
        (rate * rate * (goal - this.value) - 2 * this.damping * rate * this.velocity) * h;
      this.velocity = Math.max(-limit, Math.min(limit, this.velocity));
      this.value += this.velocity * h;
    }
    return this.value;
  }
}

/** 0–1, easing in and out, as `x` goes from `a` to `b`. */
export function easeBetween(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The share of the way to a goal covered in `dt` at `rate` a second (all of it when `dt` is 0). */
export function approach(rate: number, dt: number): number {
  return dt > 0 ? 1 - Math.exp(-rate * dt) : 1;
}
