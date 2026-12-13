const DAY = 24 * 60;
const TAU = Math.PI * 2;
const wrap = (n: number, size: number) => ((n % size) + size) % size;

export type ClockHand = "hour" | "minute";

/** Minutes the clock moves on when a hand goes once round. */
const ROUND: Readonly<Record<ClockHand, number>> = { minute: 60, hour: 12 * 60 };

/**
 * The hall clock's gears: one shaft drives both hands and the moon-and-sun disc, so moving either
 * hand moves everything, forwards or back. It rests only on whole minutes. Pure, so it can be
 * unit-tested.
 */
export class ClockTrain {
  /** Minutes since midnight, counting on past a day so a turn never jumps back. */
  private at: number;
  private target: number;
  private speed = 0;
  private held = false;
  private passed: number;

  constructor(hour: number, minute: number) {
    this.at = this.target = this.passed = hour * 60 + minute;
  }

  /** The time it stands at, or is turning to. */
  get hour(): number {
    return Math.floor(wrap(Math.round(this.target), DAY) / 60);
  }

  get minute(): number {
    return wrap(Math.round(this.target), 60);
  }

  /** Where a hand takes hold of it. */
  get heldAt(): number {
    return this.at;
  }

  /** Clockwise angles to draw, in radians. */
  get minuteAngle(): number {
    return (this.at / ROUND.minute) * TAU;
  }

  get hourAngle(): number {
    return (this.at / ROUND.hour) * TAU;
  }

  /** Once round a day: 0 with the moon at the top, at midnight. */
  get skyAngle(): number {
    return (this.at / DAY) * TAU;
  }

  turn(minutes: number): void {
    this.target = Math.round(this.target) + minutes;
  }

  /** Moves a held hand by a clockwise angle from where the hold began. */
  drag(hand: ClockHand, from: number, angle: number): void {
    this.held = true;
    this.speed = 0;
    this.at = this.target = from + (angle / TAU) * ROUND[hand];
  }

  release(): void {
    this.held = false;
    this.target = Math.round(this.at);
  }

  /** Moves it on, and says how many minutes ticked past. */
  step(dt: number): number {
    if (!this.held) {
      // Small fixed steps, so a slow frame cannot make the spring overshoot.
      for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        this.speed += (this.target - this.at) * 260 * h;
        this.speed *= Math.exp(-30 * h);
        this.at += this.speed * h;
      }
      if (Math.abs(this.target - this.at) < 0.002 && Math.abs(this.speed) < 0.02) {
        this.at = this.target;
        this.speed = 0;
      }
    }
    const now = Math.round(this.at);
    const ticks = Math.abs(now - this.passed);
    this.passed = now;
    return ticks;
  }
}

/** Where the hands and the disc stand at a time, for a clock nobody is setting. */
export function clockAngles(hour: number, minute: number) {
  const { hourAngle, minuteAngle, skyAngle } = new ClockTrain(hour, minute);
  return { hourAngle, minuteAngle, skyAngle };
}
