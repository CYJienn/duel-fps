import type { ThrownSlot } from '../../shared/config.ts';
import { flightOf, stepFlight, type Flight } from '../../shared/grenade.ts';
import type { GameMap, Vec3 } from '../../shared/map.ts';
import { lerp } from '../../shared/math.ts';
import type { GameEvent } from '../../shared/protocol.ts';

type Thrown = Extract<GameEvent, { t: 'thrown' }>;

/** A grenade on our screen. */
export interface Airborne {
  /** Null for our own as long as the server has not answered. */
  id: number | null;
  seat: number;
  f: Flight;
  /** Steps that were left when it was thrown. */
  fuse: number;
  before: Vec3;
  /** Metres it has flown, for how it turns. */
  way: number;
}

/** News about a grenade that went off may be late, but not by more than this many steps. */
const LATE_TICKS = 60;

/** Everything that was thrown and has not gone off. The server says only where each one began. */
export class Flights {
  list: Airborne[] = [];

  clear(): void {
    this.list = [];
  }

  /** Our own, at the moment it leaves the hand. */
  own(seat: number, f: Flight): void {
    this.list.push({ id: null, seat, f, fuse: f.left, before: [f.x, f.y, f.z], way: 0 });
  }

  add(map: GameMap, e: Thrown, mine: boolean): void {
    const f = flightOf(e.slot, e.at, e.vel, e.left);
    const ours = mine ? this.list.find((a) => a.id === null && a.f.slot === e.slot) : undefined;
    if (!ours) {
      this.list.push({ id: e.id, seat: e.seat, f, fuse: e.left, before: [f.x, f.y, f.z], way: 0 });
      return;
    }
    // Ours is on its way already. The server's way is the true one, as far along as ours is now.
    const done = Math.min(ours.fuse - ours.f.left, ours.fuse);
    for (let i = ours.fuse - e.left; i < done; i++) stepFlight(map, f);
    ours.id = e.id;
    ours.f = f;
  }

  burst(id: number, seat: number, slot: ThrownSlot): void {
    const i = this.list.findIndex((a) => a.id === id);
    const at = i >= 0 ? i : this.list.findIndex((a) => a.id === null && a.seat === seat && a.f.slot === slot);
    if (at >= 0) this.list.splice(at, 1);
  }

  /** One 1/60 s step. bounced is called when one of them can be heard. */
  step(map: GameMap, bounced: (at: Vec3, fast: number) => void): void {
    if (this.list.length === 0) return;
    for (const a of this.list) {
      a.before = [a.f.x, a.f.y, a.f.z];
      const fast = stepFlight(map, a.f);
      a.way += Math.hypot(a.f.x - a.before[0], a.f.y - a.before[1], a.f.z - a.before[2]);
      if (fast > 0) bounced([a.f.x, a.f.y, a.f.z], fast);
    }
    this.list = this.list.filter((a) => a.f.left > -LATE_TICKS);
  }
}

/** Between two steps. */
export const placeOfFlight = ({ f, before }: Airborne, alpha: number): Vec3 =>
  [lerp(before[0], f.x, alpha), lerp(before[1], f.y, alpha), lerp(before[2], f.z, alpha)];
