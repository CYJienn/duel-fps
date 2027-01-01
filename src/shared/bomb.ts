import { BOMB, teamOf, TICK_RATE, type Team } from './config.ts';
import { zoneAt, type GameMap, type ZoneName } from './map.ts';
import type { MoveState } from './movement.ts';

const ticks = (ms: number): number => Math.round((ms / 1000) * TICK_RATE);
export const PLANT_TICKS = ticks(BOMB.plantMs);
export const DEFUSE_TICKS = ticks(BOMB.defuseMs);
/** Whoever has got this far has done half of it for good. The next one goes on from here. */
export const HALF_TICKS = Math.round(DEFUSE_TICKS / 2);
export const FUSE_TICKS = ticks(BOMB.fuseMs);

export const BOMB_STATES = ['carried', 'dropped', 'planted', 'defused', 'exploded'] as const;

export interface Bomb {
  state: (typeof BOMB_STATES)[number];
  /** Who carries it, or who planted it. Null while it lies on the floor. */
  seat: number | null;
  /** Where it is. Only right once nobody carries it. */
  x: number;
  y: number;
  z: number;
  /** Where it was planted. */
  zone: ZoneName | null;
  /** When it goes off, once it is planted. */
  endTick: number;
  /** Half of the defusing is done. */
  half: boolean;
}

export const newBomb = (seat: number | null = null): Bomb => ({ state: 'carried', seat, x: 0, y: 0, z: 0, zone: null, endTick: 0, half: false });
/** Lies somewhere or ticks, and can still be reached. */
export const onFloor = (b: Bomb): boolean => b.state === 'dropped' || b.state === 'planted';

/** What the use key would do. Both the browser and the server work this out, so that nothing jumps. */
export type Task = 'none' | 'plant' | 'defuse';

export interface Stage {
  map: GameMap;
  /** The zone the attackers started in. */
  closed: ZoneName | null;
  attackers: Team;
  /** Null when this browser may not know where it is. */
  bomb: Bomb | null;
  live: boolean;
}

export function taskFor({ map, closed, attackers, bomb, live }: Stage, p: MoveState & { hp: number }, seat: number): Task {
  if (!live || !bomb || p.hp <= 0 || !p.grounded) return 'none';
  if (teamOf(seat) === attackers) {
    if (bomb.state !== 'carried' || bomb.seat !== seat) return 'none';
    const zone = zoneAt(map, p.x, p.z);
    return zone && zone !== closed ? 'plant' : 'none';
  }
  const near = bomb.state === 'planted' && Math.hypot(bomb.x - p.x, bomb.z - p.z) <= BOMB.defuseM && Math.abs(bomb.y - p.y) < 1.2;
  return near ? 'defuse' : 'none';
}

/** The steps that are done already when somebody begins. */
export const taskStart = (task: Task, bomb: Bomb | null): number => (task === 'defuse' && bomb?.half ? HALF_TICKS : 0);
export const taskTicks = (task: Task): number => (task === 'plant' ? PLANT_TICKS : DEFUSE_TICKS);
/** How long somebody still needs for this bomb. */
export const leftToDefuse = (bomb: Bomb): number => DEFUSE_TICKS - taskStart('defuse', bomb);

/** Damage of the explosion at this distance, before armour. */
export const blastAt = (distance: number): number =>
  distance <= BOMB.lethalM ? BOMB.damage : BOMB.damage * Math.exp(-((distance - BOMB.lethalM) ** 2) / (2 * ((BOMB.radiusM - BOMB.lethalM) / 3) ** 2));

/** Seconds until the next beep. */
export const beepGap = (ticksLeft: number): number => BOMB.beep.least + BOMB.beep.more * Math.max(0, Math.min(1, ticksLeft / FUSE_TICKS));
