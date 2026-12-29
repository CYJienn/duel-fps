import { isGun, MATCH, TICK_RATE, type Slot } from './config.ts';
import { BTN } from './movement.ts';

type SeatNo = 0 | 1;
const ticks = (ms: number): number => Math.round((ms / 1000) * TICK_RATE);

export const FREEZE_TICKS = ticks(MATCH.freezeMs);
export const ROUND_TICKS = ticks(MATCH.roundMs);
export const RESULT_TICKS = ticks(MATCH.resultMs);
/** Positions are shown when this much of the round is left. */
export const REVEAL_TICKS = ROUND_TICKS - ticks(MATCH.revealAfterMs);

export type RoundPhase = 'freeze' | 'live' | 'roundEnd';

export interface RoundResult {
  /** Null means nobody scored and the round is played again. */
  winner: SeatNo | null;
  reason: 'kill' | 'time' | 'trade' | 'equal';
  hp: [number, number];
}

export interface MatchState {
  phase: RoundPhase;
  phaseEndTick: number;
  /** From 1. A replayed round keeps its number, so it also keeps its sides and weapons. */
  round: number;
  score: [number, number];
  /** Play time this round gets once the freeze ends. Less than a full round after a pause. */
  liveTicks: number;
  /** Goes up whenever the players are put back at a spawn, so nothing carries over from before. */
  life: number;
  /** Rounds in a row that nobody won and in which nobody touched anything. */
  idleDraws: number;
  result: RoundResult | null;
}

/** 'over' means the match has ended: somebody has enough rounds, or nobody is playing. */
export type MatchChange = RoundPhase | 'over';

export const newMatch = (tick: number): MatchState => ({
  phase: 'freeze', phaseEndTick: tick + FREEZE_TICKS, round: 1, score: [0, 0], liveTicks: ROUND_TICKS,
  life: 0, idleDraws: 0, result: null,
});

export const cloneMatch = (m: MatchState): MatchState => ({
  ...m, score: [...m.score], result: m.result && { ...m.result, hp: [...m.result.hp] },
});

export const isPistolRound = (round: number): boolean => MATCH.pistolRounds.includes(round);

/** Which spawn a seat uses. The two swap every round. */
export const spawnIndex = (seat: SeatNo, round: number): SeatNo => ((seat + round - 1) % 2) as SeatNo;

export function matchWinner(m: Pick<MatchState, 'score'>): SeatNo | null {
  if (m.score[0] >= MATCH.roundsToWin) return 0;
  return m.score[1] >= MATCH.roundsToWin ? 1 : null;
}

export const isRevealed = (phase: string, ticksLeft: number): boolean => phase === 'live' && ticksLeft <= REVEAL_TICKS;

/** Before the start players may look around, aim, change weapon and reload, but not move or shoot. */
export const buttonsIn = (phase: string, buttons: number, slot: Slot): number =>
  phase === 'freeze' ? buttons & (BTN.slot1 | BTN.slot2 | BTN.slot3 | BTN.reload | (isGun(slot) ? BTN.aim : 0)) : buttons;

function freeze(m: MatchState, tick: number, liveTicks: number): void {
  Object.assign(m, { phase: 'freeze', phaseEndTick: tick + FREEZE_TICKS, liveTicks, result: null } satisfies Partial<MatchState>);
}

function nextRound(m: MatchState, tick: number): void {
  if (m.result && m.result.winner !== null) m.round++;
  m.life++;
  freeze(m, tick, ROUND_TICKS);
}

function judge(hp: readonly [number, number]): Omit<RoundResult, 'hp'> {
  const [a, b] = hp;
  if (a <= 0 && b <= 0) return { winner: null, reason: 'trade' };
  if (a <= 0 || b <= 0) return { winner: a > 0 ? 0 : 1, reason: 'kill' };
  if (a === b) return { winner: null, reason: 'equal' };
  return { winner: a > b ? 0 : 1, reason: 'time' };
}

/**
 * Runs once per tick, after all damage of that tick. active says whether anybody has moved, looked
 * or shot since the round went live. Returns the phase that has just begun, if any.
 */
export function stepMatch(m: MatchState, tick: number, hp: readonly [number, number], active: boolean): MatchChange | null {
  const timeUp = tick >= m.phaseEndTick;
  if (m.phase === 'freeze') {
    if (!timeUp) return null;
    m.phase = 'live';
    m.phaseEndTick = tick + m.liveTicks;
    return 'live';
  }
  if (m.phase === 'live') {
    if (!timeUp && hp[0] > 0 && hp[1] > 0) return null;
    m.result = { ...judge(hp), hp: [hp[0], hp[1]] };
    if (m.result.winner !== null) m.score[m.result.winner]++;
    m.idleDraws = m.result.winner === null && !active ? m.idleDraws + 1 : 0;
    m.phase = 'roundEnd';
    m.phaseEndTick = tick + RESULT_TICKS;
    return 'roundEnd';
  }
  if (!timeUp) return null;
  if (matchWinner(m) !== null || m.idleDraws > MATCH.idleReplays) return 'over';
  nextRound(m, tick);
  return 'freeze';
}

/**
 * Carries on after a pause or a server restart, always with a fresh freeze. intact says whether the
 * players' positions and health survived. Returns whether they are still to be used.
 */
export function resumeMatch(m: MatchState, tick: number, intact: boolean): boolean {
  if (m.phase === 'roundEnd') {
    nextRound(m, tick);
    return false;
  }
  if (intact) {
    freeze(m, tick, m.phase === 'live' ? Math.max(1, m.phaseEndTick - tick) : m.liveTicks);
    return true;
  }
  m.life++;
  freeze(m, tick, ROUND_TICKS);
  return false;
}
