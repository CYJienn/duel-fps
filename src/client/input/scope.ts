import { SCOPE } from '../../shared/config.ts';
import { clamp } from '../../shared/math.ts';

const STORE = 'duel:scope';

/**
 * How much closer the scope of the sniper shows everything. The player turns it, and it stays like that for the next time.
 * Only our own picture changes: the server never hears of it, and a bullet flies the same way.
 */
export class ScopeZoom {
  /** What the player has chosen. */
  want: number;
  /** What the picture shows at the moment. */
  now: number;
  /** Whether it was ever turned. Until then the picture says how. */
  known: boolean;

  constructor() {
    const saved = Number(localStorage.getItem(STORE));
    this.known = saved > 0;
    this.now = this.want = clamp(saved > 0 ? saved : SCOPE.start, SCOPE.least, SCOPE.most);
  }

  /** steps: one click of the wheel is 1 for closer and -1 for further away. A touchpad sends small parts of a step. */
  turn(steps: number): void {
    this.want = clamp(this.want * SCOPE.step ** steps, SCOPE.least, SCOPE.most);
    this.known = true;
    localStorage.setItem(STORE, this.want.toFixed(3));
  }

  ease(ms: number): number {
    this.now += (this.want - this.now) * (1 - Math.exp(-ms / SCOPE.easeMs));
    return this.now;
  }
}
