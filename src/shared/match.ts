import { newBomb, type Bomb } from './bomb.ts';
import { isGun, MATCH, TICK_RATE, type Mode, type Slot, type Team, type TeamSize } from './config.ts';
import type { GameMap } from './map.ts';
import { BTN } from './movement.ts';
import { shotRandom } from './rng.ts';

const ticks = (ms: number): number => Math.round((ms / 1000) * TICK_RATE);

export const FREEZE_TICKS = ticks(MATCH.freezeMs);
export const SWITCH_TICKS = ticks(MATCH.switchFreezeMs);
export const RESULT_TICKS = ticks(MATCH.resultMs);
export const roundTicks = (size: TeamSize): number => ticks(MATCH.roundMs[size - 1]!);

export type RoundPhase = 'freeze' | 'live' | 'roundEnd';

export interface RoundResult {
  /** Null when nobody has won it. Only in a deathmatch. */
  winner: Team | null;
  reason: 'kill' | 'time' | 'exploded' | 'defused';
}

export interface MatchState {
  phase: RoundPhase;
  /** End of the freeze, of the time to plant, of the fuse, or of the result. */
  phaseEndTick: number;
  size: TeamSize;
  mode: Mode;
  /** From 1. */
  round: number;
  /** Rounds won, by team. */
  score: [number, number];
  /** Which of the map's layouts this round uses. */
  layout: number;
  /** Play time this round gets once the freeze ends. Less than a full round after a pause. */
  liveTicks: number;
  /** Goes up whenever the players are put back at a spawn, so nothing carries over from before. */
  life: number;
  /** Rounds in a row in which no person touched anything. */
  idleRounds: number;
  result: RoundResult | null;
  bomb: Bomb;
}

/** 'over' means the match has ended: a team has enough rounds, or nobody is playing. */
export type MatchChange = RoundPhase | 'over';

/** The team that plants. The sides change after 6 rounds, and from round 13 on after every round. */
export const attackersIn = (round: number): Team => {
  const { halfRounds } = MATCH;
  if (round <= 2 * halfRounds) return round <= halfRounds ? 0 : 1;
  return ((round - 2 * halfRounds - 1) % 2) as Team;
};
export const sidesChanged = (round: number): boolean => round > 1 && attackersIn(round) !== attackersIn(round - 1);

export const isPistolRound = (round: number): boolean => MATCH.pistolRounds.includes(round);
/** The round after 6 to 6. Everybody starts it with the same money and without gear. Not by its number: a deathmatch can have rounds that nobody won. */
export const isExtraStart = (score: readonly [number, number]): boolean => score.every((s) => s === MATCH.halfRounds);

/** 7, or 8 once both teams have won 6. */
export const roundsToWin = (score: readonly [number, number]): number =>
  Math.min(...score) >= MATCH.halfRounds ? MATCH.longRoundsToWin : MATCH.roundsToWin;

export function matchWinner({ score }: Pick<MatchState, 'score'>): Team | null {
  const most = roundsToWin(score);
  return score[0] >= most ? 0 : score[1] >= most ? 1 : null;
}

/**
 * Drawn for every round, so nobody knows beforehand where the others start. The second half repeats the first
 * half's list and an extra pair of rounds shares one layout, so both teams attack from the same places.
 */
export function layoutFor(map: GameMap, seed: number, round: number): number {
  const { halfRounds } = MATCH;
  const drawn = round <= 2 * halfRounds ? ((round - 1) % halfRounds) + 1 : halfRounds + Math.ceil((round - 2 * halfRounds) / 2);
  return Math.min(map.layouts.length - 1, Math.floor(shotRandom(seed, 31, drawn)() * map.layouts.length));
}

const freezeTicks = (round: number): number => (round === 1 || sidesChanged(round) ? SWITCH_TICKS : FREEZE_TICKS);

/** seed: for what nobody may know beforehand, so it never leaves the server. */
export const newMatch = (tick: number, size: TeamSize, map: GameMap, seed: number, mode: Mode = 'classic'): MatchState => ({
  phase: 'freeze', phaseEndTick: tick + freezeTicks(1), size, mode, round: 1, score: [0, 0], layout: layoutFor(map, seed, 1),
  liveTicks: roundTicks(size), life: 0, idleRounds: 0, result: null, bomb: newBomb(),
});

export const cloneMatch = (m: MatchState): MatchState => ({
  ...m, score: [...m.score], result: m.result && { ...m.result }, bomb: { ...m.bomb },
});

/** Before the start players may look around, aim, change weapon and reload, but not move or shoot. */
export const buttonsIn = (phase: string, buttons: number, slot: Slot): number =>
  phase === 'freeze' ? buttons & (BTN.slot1 | BTN.slot2 | BTN.slot3 | BTN.slot4 | BTN.slot5 | BTN.reload | BTN.drop | BTN.toss | BTN.use | (isGun(slot) ? BTN.aim : 0)) : buttons;

function freeze(m: MatchState, tick: number, liveTicks: number): void {
  Object.assign(m, { phase: 'freeze', phaseEndTick: tick + freezeTicks(m.round), liveTicks, result: null } satisfies Partial<MatchState>);
}

function startOver(m: MatchState, tick: number): void {
  m.life++;
  m.bomb = newBomb();
  freeze(m, tick, roundTicks(m.size));
}

function nextRound(m: MatchState, tick: number, map: GameMap, seed: number): void {
  m.round++;
  m.layout = layoutFor(map, seed, m.round);
  startOver(m, tick);
}

/** Who is ahead of the other team, if anybody is. */
const ahead = (n: readonly [number, number]): Team | null => (n[0] > n[1] ? 0 : n[1] > n[0] ? 1 : null);

/** Without a bomb: the last team alive. When the time is up the larger one, then the healthier one. */
function judgeBodies(m: MatchState, tick: number, alive: readonly [number, number], health: readonly [number, number]): RoundResult | null {
  if (alive[0] === 0 || alive[1] === 0) return { winner: ahead(alive), reason: 'kill' };
  return tick >= m.phaseEndTick ? { winner: ahead(alive) ?? ahead(health), reason: 'time' } : null;
}

/** alive: living players by team, after all damage of this step. The bomb comes first, then the bodies, then the clock. */
function judge(m: MatchState, tick: number, alive: readonly [number, number], health: readonly [number, number]): RoundResult | null {
  if (m.mode === 'deathmatch') return judgeBodies(m, tick, alive, health);
  const attack = attackersIn(m.round);
  const defend = (1 - attack) as Team;
  const { state } = m.bomb;
  if (state === 'defused') return { winner: defend, reason: 'defused' };
  if (state === 'exploded') return { winner: attack, reason: 'exploded' };
  if (alive[defend] === 0) return { winner: attack, reason: 'kill' };
  if (state === 'planted') return null;
  if (alive[attack] === 0) return { winner: defend, reason: 'kill' };
  return tick >= m.phaseEndTick ? { winner: defend, reason: 'time' } : null;
}

/**
 * Runs once per step, after all damage and after everything that happened to the bomb. active says whether
 * a person has moved, looked or shot since the round went live. Returns the phase that has just begun, if any.
 */
export function stepMatch(
  m: MatchState, tick: number, alive: readonly [number, number], active: boolean, map: GameMap, seed: number, health: readonly [number, number] = [0, 0],
): MatchChange | null {
  if (m.phase === 'live') {
    m.result = judge(m, tick, alive, health);
    if (!m.result) return null;
    if (m.result.winner !== null) m.score[m.result.winner]++;
    m.idleRounds = active ? 0 : m.idleRounds + 1;
    m.phase = 'roundEnd';
    m.phaseEndTick = tick + RESULT_TICKS;
    return 'roundEnd';
  }
  if (tick < m.phaseEndTick) return null;
  if (m.phase === 'freeze') {
    m.phase = 'live';
    m.phaseEndTick = tick + m.liveTicks;
    return 'live';
  }
  if (matchWinner(m) !== null || m.idleRounds >= MATCH.idleRounds) return 'over';
  nextRound(m, tick, map, seed);
  return 'freeze';
}

/**
 * Carries on after a pause or a server restart, always with a fresh freeze. intact says whether the
 * players' positions and health survived. Returns whether they are still to be used.
 */
export function resumeMatch(m: MatchState, tick: number, intact: boolean, map: GameMap, seed: number): boolean {
  if (m.phase === 'roundEnd') {
    nextRound(m, tick, map, seed);
    return false;
  }
  // A burning fuse cannot be stopped and started again fairly.
  if (!intact || m.bomb.state === 'planted') {
    startOver(m, tick);
    return false;
  }
  freeze(m, tick, m.phase === 'live' ? Math.max(1, m.phaseEndTick - tick) : m.liveTicks);
  return true;
}
