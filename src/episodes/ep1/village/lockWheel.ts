/** One number of a ten-number wheel, in radians. */
export const WHEEL_STEP = (Math.PI * 2) / 10;

const wrap = (n: number) => ((n % 10) + 10) % 10;

/**
 * How one wheel of the barrel lock moves: it spins freely under a finger, lingers in each groove,
 * and a sprung ball drops it into the nearest one when let go. Pure, so it can be unit-tested.
 */
export class LockWheel {
  private angle: number;
  private target: number;
  private speed = 0;
  private held = false;
  private groove: number;

  constructor(digit = 0) {
    this.angle = this.target = digit * WHEEL_STEP;
    this.groove = digit;
  }

  /** The number the wheel stands at, or is turning to. */
  get digit(): number {
    return wrap(Math.round(this.target / WHEEL_STEP));
  }

  /** The number passing the mark right now. */
  get passing(): number {
    return wrap(this.groove);
  }

  /** Where a hand takes hold of it. */
  get heldAt(): number {
    return this.angle;
  }

  /** Rotation to draw: a touch slow through each groove, quick over the ridge between. */
  get shown(): number {
    const near = Math.round(this.angle / WHEEL_STEP);
    const off = this.angle / WHEEL_STEP - near;
    return (near + off * (0.72 + 1.12 * off * off)) * WHEEL_STEP;
  }

  turn(steps: number): void {
    this.target = (Math.round(this.target / WHEEL_STEP) + steps) * WHEEL_STEP;
  }

  /** Turns the short way round to a number. */
  setDigit(digit: number): void {
    const up = wrap(digit - this.digit);
    this.turn(up > 5 ? up - 10 : up);
  }

  hold(angle: number): void {
    this.held = true;
    this.speed = 0;
    this.angle = this.target = angle;
  }

  /** Lets go; `flick` is how fast it was moving, in radians a second. */
  release(flick = 0): void {
    this.held = false;
    const carry = Math.max(-2, Math.min(2, (flick * 0.08) / WHEEL_STEP));
    this.target = Math.round(this.angle / WHEEL_STEP + carry) * WHEEL_STEP;
  }

  /** Moves it on. True when a groove clicks past the mark. */
  step(dt: number): boolean {
    if (!this.held) {
      // Small fixed steps: the spring is stiff, and a slow frame must not make it explode.
      for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        this.speed += (this.target - this.angle) * 420 * h;
        this.speed *= Math.exp(-30 * h);
        this.angle += this.speed * h;
      }
    }
    const near = Math.round(this.angle / WHEEL_STEP);
    const clicked = near !== this.groove;
    this.groove = near;
    return clicked;
  }
}
