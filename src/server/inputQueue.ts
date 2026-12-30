import { NET } from '../shared/config.ts';
import { BTN } from '../shared/movement.ts';
import type { Command } from '../shared/protocol.ts';

/** Presses that must survive when old commands are dropped. Old shots must not. */
const KEEP = BTN.reload | BTN.slot1 | BTN.slot2 | BTN.slot3 | BTN.slot4 | BTN.slot5;

/**
 * Commands wait here and are consumed one per tick. A player may catch up after a stall, but only by
 * spending saved ticks, so sending commands faster than 60 per second gains nothing.
 */
export class InputQueue {
  private queue: Command[] = [];
  private budget = 0;
  private newestSeq = 0;
  /** Last command that was applied or deliberately skipped. */
  ackSeq = 0;
  starvedTicks = 0;

  get depth(): number {
    return this.queue.length;
  }

  push(commands: readonly Command[]): void {
    for (const c of commands) {
      if (c.seq <= this.newestSeq) continue;
      this.newestSeq = c.seq;
      this.queue.push(c);
    }
    // Keep what the saved ticks can still catch up on, or a short pause would swallow shots that the
    // player already saw and heard. A larger backlog is never replayed.
    const limit = NET.queueMax + this.budget;
    if (this.queue.length > limit) {
      const skipped = this.queue.splice(0, this.queue.length - limit);
      this.ackSeq = skipped.at(-1)!.seq;
      const press = skipped.findLast((c) => c.buttons & KEEP);
      const next = this.queue[0]!;
      if (press && !(next.buttons & KEEP)) this.queue[0] = { ...next, buttons: next.buttons | (press.buttons & KEEP) };
    }
  }

  /** Commands to apply in this tick: usually one, none when they are late, up to four after a pause. */
  take(): Command[] {
    this.budget = Math.min(NET.commandBudgetMax, this.budget + 1);
    if (this.queue.length === 0) {
      this.starvedTicks++;
      return [];
    }
    this.starvedTicks = 0;
    const wanted = this.queue.length > NET.queueMax ? 4 : this.queue.length > NET.queueTarget + 2 ? 2 : 1;
    const out = this.queue.splice(0, Math.min(wanted, this.budget));
    this.budget -= out.length;
    if (out.length > 0) this.ackSeq = out.at(-1)!.seq;
    return out;
  }

  /** A new connection starts numbering again from 1. */
  reset(): void {
    this.queue = [];
    this.newestSeq = 0;
    this.ackSeq = 0;
    this.starvedTicks = 0;
  }
}
