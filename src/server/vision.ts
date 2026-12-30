import { blocked } from '../shared/collision.ts';
import { BODY, SIGHT, TEAM, teamOf, TICK_RATE, type Team } from '../shared/config.ts';
import type { GameMap, Vec3 } from '../shared/map.ts';
import { unpackYaw } from '../shared/math.ts';
import { eyeHeight } from '../shared/movement.ts';
import type { PlayerState } from '../shared/player.ts';
import type { Mark } from '../shared/protocol.ts';

const HOLD_TICKS = Math.round((SIGHT.holdMs / 1000) * TICK_RATE);
const MARK_TICKS = Math.round((SIGHT.markMs / 1000) * TICK_RATE);
const HALF_ANGLE = (SIGHT.spotDeg / 2) * (Math.PI / 180);
/** How far to each side of an eye it is also tried, so that a step round a corner shows nothing new. */
const SIDE_M = 1.1;

export interface Seen {
  state: PlayerState;
  yaw: number;
}

const eyeOf = (p: PlayerState): Vec3 => [p.x, p.y + eyeHeight(p.crouch), p.z];

/**
 * Decides on the server who can see whom. A browser is told only about enemies who are in sight or will be
 * in a moment, so a changed browser cannot look through walls. The small map shows only enemies whom a
 * living team-mate really looks at.
 */
export class Vision {
  private readonly map: GameMap;
  /** By viewer * players + enemy: until when the enemy counts as in sight. */
  private readonly until = new Int32Array(TEAM.players * TEAM.players).fill(-1);
  /** By enemy: how many checks in a row somebody saw them. */
  private readonly streak = new Uint8Array(TEAM.players);
  private readonly last = new Map<number, Mark & { tick: number }>();
  private readonly players: readonly (Seen | undefined)[];

  constructor(map: GameMap, players: readonly (Seen | undefined)[]) {
    this.map = map;
    this.players = players;
  }

  /** Everything starts again with a new round. */
  reset(): void {
    this.until.fill(-1);
    this.streak.fill(0);
    this.last.clear();
  }

  /** Whether the browser that looks through this seat's eyes may know about the enemy. */
  inSight(viewer: number, enemy: number, tick: number): boolean {
    const i = viewer * TEAM.players + enemy;
    // Somebody just seen needs no new check before half of the time is over.
    if (this.until[i]! - tick > HOLD_TICKS / 2) return true;
    if (this.clear(this.players[viewer]!.state, this.players[enemy]!.state)) this.until[i] = tick + HOLD_TICKS;
    return this.until[i]! >= tick;
  }

  /** Any open line between where one can be in a moment and where the other can be. */
  private clear(me: PlayerState, foe: PlayerState): boolean {
    const { solids } = this.map;
    const eye = eyeOf(me);
    const dx = foe.x - me.x;
    const dz = foe.z - me.z;
    const flat = Math.hypot(dx, dz);
    if (flat < 2.5) return true;
    const [sx, sz] = [-dz / flat, dx / flat];
    const t = SIGHT.aheadSeconds;
    const top = foe.y + eyeHeight(foe.crouch);
    const wide = BODY.radius + 0.25;
    const targets: Vec3[] = [
      [foe.x, top, foe.z],
      [foe.x + foe.vx * t, top + 0.1, foe.z + foe.vz * t],
      [foe.x + sx * wide, foe.y + 0.9, foe.z + sz * wide],
      [foe.x - sx * wide, foe.y + 0.9, foe.z - sz * wide],
    ];
    if (targets.some((p) => !blocked(solids, eye, p))) return true;
    const eyes: Vec3[] = [
      [eye[0] + me.vx * t, eye[1], eye[2] + me.vz * t],
      [eye[0] + sx * SIDE_M, eye[1], eye[2] + sz * SIDE_M],
      [eye[0] - sx * SIDE_M, eye[1], eye[2] - sz * SIDE_M],
      // Standing up or jumping.
      [eye[0], me.y + BODY.standEye + 0.6, eye[2]],
    ];
    return eyes.some((e) => !blocked(solids, eye, e) && targets.some((p) => !blocked(solids, e, p)));
  }

  /** Whether this player looks at a point: inside the angle of a screen, with nothing in between. */
  looksAt(p: Seen, to: Vec3): boolean {
    const eye = eyeOf(p.state);
    const yaw = Math.atan2(eye[0] - to[0], eye[2] - to[2]) - unpackYaw(p.yaw);
    return Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw))) <= HALF_ANGLE && !blocked(this.map.solids, eye, to);
  }

  /** Whether anybody alive in the team looks at a point. */
  teamLooksAt(team: Team, to: Vec3): boolean {
    return this.players.some((p, seat) => p && teamOf(seat) === team && p.state.hp > 0 && this.looksAt(p, to));
  }

  /** Call every SIGHT.spotEveryTicks steps. */
  spot(tick: number): void {
    this.players.forEach((foe, seat) => {
      if (!foe || foe.state.hp <= 0) {
        this.streak[seat] = 0;
        this.last.delete(seat);
        return;
      }
      const { x, y, z, crouch } = foe.state;
      const other = (1 - teamOf(seat)!) as Team;
      const seen = this.teamLooksAt(other, [x, y + eyeHeight(crouch), z]) || this.teamLooksAt(other, [x, y + 0.95, z]);
      this.streak[seat] = seen ? Math.min(2, this.streak[seat]! + 1) : 0;
      // Two checks in a row, so that one lucky line through a gap marks nobody.
      if (this.streak[seat] === 2) this.last.set(seat, { seat, seen: true, x, z, age: 0, tick });
      else {
        const mark = this.last.get(seat);
        if (mark) mark.seen = false;
        if (mark && tick - mark.tick > MARK_TICKS) this.last.delete(seat);
      }
    });
  }

  /** What a team knows about its enemies. */
  marksFor(team: Team, tick: number): Mark[] {
    const out: Mark[] = [];
    for (const m of this.last.values()) {
      if (teamOf(m.seat) !== team) out.push({ seat: m.seat, seen: m.seen, x: m.x, z: m.z, age: Math.min(255, tick - m.tick) });
    }
    return out;
  }
}
