import { NET, TICK_MS } from '../../shared/config.ts';
import { clamp, percentile } from '../../shared/math.ts';

const WINDOW_MS = 3000;

/**
 * Works out which server tick to show for the others. Network delay only ever adds time, so the
 * earliest arrivals of the last few seconds mark the true clock and the rest measure jitter.
 */
export class ServerClock {
  private samples: { at: number; offset: number }[] = [];
  private base = 0;
  private shown: number | null = null;
  private lastFrame = 0;
  private newest: number | null = null;
  delayMs: number = NET.interpMinMs;

  reset(): void {
    this.samples = [];
    this.shown = null;
    this.newest = null;
    this.delayMs = NET.interpMinMs;
  }

  onSnapshot(tick: number, now: number): void {
    // A server that stood still catches up this many steps at most and throws the rest of the time away, so from
    // now on its clock is behind the one we knew. With the old one we would draw the others where they are not
    // yet, and for seconds the server would refuse shots that hit on the screen.
    if (this.newest !== null && tick - this.newest >= NET.maxCatchUpSteps) {
      this.samples = [];
      this.shown = null;
    }
    this.newest = tick;
    const offset = now - tick * TICK_MS;
    this.samples.push({ at: now, offset });
    while (this.samples[0]!.at < now - WINDOW_MS) this.samples.shift();
    this.base = Math.min(...this.samples.map((s) => s.offset));

    // Two snapshot intervals cover normal play. Rise quickly with jitter, fall slowly.
    const late = percentile(this.samples.map((s) => s.offset - this.base), 0.95);
    const want = clamp(NET.ticksPerSnapshot * TICK_MS + late, NET.interpMinMs, NET.interpMaxMs);
    this.delayMs += (want - this.delayMs) * (want > this.delayMs ? 0.2 : 0.01);
  }

  /** Server tick (with fraction) to draw at this moment. Runs a few percent fast or slow to stay on target. */
  viewTick(now: number): number {
    if (this.samples.length === 0) return 0;
    const target = (now - this.base - this.delayMs) / TICK_MS;
    const elapsed = (now - this.lastFrame) / TICK_MS;
    this.lastFrame = now;
    if (this.shown === null || Math.abs(target - this.shown) > 9) {
      this.shown = target;
    } else {
      const error = target - (this.shown + elapsed);
      this.shown += elapsed * (1 + clamp(error * 0.05, -0.05, 0.05));
    }
    return Math.max(0, this.shown);
  }
}
