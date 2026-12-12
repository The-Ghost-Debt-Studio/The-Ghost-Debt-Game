/**
 * Has Sora taken it in? A haunting that nobody sees has not happened: each one calls her with a
 * sound, holds until she has looked at it for long enough, and only then goes on.
 */
export class Notice {
  private looked = 0;
  private waited = 0;

  /** `needs` seconds of looking; given up as missed after `patience` seconds. */
  constructor(
    private readonly needs: number,
    private readonly patience: number,
  ) {}

  /** Once it has been seen, it stays seen. */
  get taken(): boolean {
    return this.looked >= this.needs;
  }

  /** She never looked. */
  get missed(): boolean {
    return !this.taken && this.waited >= this.patience;
  }

  /** A glance away loses a little of it, not all. */
  step(dt: number, looking: boolean): boolean {
    if (this.taken) return true;
    this.waited += dt;
    this.looked = looking ? this.looked + dt : Math.max(0, this.looked - dt * 0.5);
    return this.taken;
  }
}
