/**
 * Turns uneven timer callbacks into whole simulation steps. Never treat one callback as one tick.
 * The clock is read once per callback, because on Cloudflare it stands still while code runs.
 */
export class TickClock {
  private last: number;
  private owed = 0;
  private readonly stepMs: number;
  private readonly maxSteps: number;
  /** Steps thrown away because the server fell too far behind. */
  dropped = 0;

  constructor(now: number, stepMs: number, maxSteps: number) {
    this.last = now;
    this.stepMs = stepMs;
    this.maxSteps = maxSteps;
  }

  /** How many steps to run for this callback. */
  advance(now: number): number {
    this.owed += Math.max(0, now - this.last);
    this.last = now;
    const due = Math.floor(this.owed / this.stepMs + 1e-9);
    if (due > this.maxSteps) {
      this.dropped += due - this.maxSteps;
      this.owed = 0;
      return this.maxSteps;
    }
    this.owed -= due * this.stepMs;
    return due;
  }
}
