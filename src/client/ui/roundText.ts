import { TICK_RATE } from '../../shared/config.ts';
import { isPistolRound, matchWinner, ROUND_TICKS } from '../../shared/match.ts';
import type { Phase, RoundInfo } from '../../shared/protocol.ts';

export interface RoundView {
  phase: Phase;
  round: RoundInfo;
  /** By seat. */
  score: [number, number];
  seat: number;
  opponent: string;
  /** Ticks until the current part of the round ends. */
  ticksLeft: number;
}

const seconds = (ticks: number): number => Math.max(0, Math.ceil(ticks / TICK_RATE));

export const minutes = (ticks: number): string => {
  const s = seconds(ticks);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** The round clock. It stands still before the start and after the end. */
export function clockText(v: RoundView, frozenTicks: number): string {
  const reason = v.round.result?.reason;
  const stopped = reason === 'time' || reason === 'equal' ? 0 : frozenTicks;
  return minutes(v.phase === 'freeze' ? v.round.liveTicks : v.phase === 'live' ? v.ticksLeft : stopped);
}

function resultDetail({ round, seat, opponent }: RoundView): string {
  const { winner, reason, hp } = round.result!;
  const them = 1 - seat;
  switch (reason) {
    case 'kill': return winner === seat ? `You killed ${opponent}` : `${opponent} killed you`;
    case 'time': return `Time is up. Health ${hp[seat as 0 | 1]} against ${hp[them as 0 | 1]}`;
    case 'trade': return 'You killed each other. The round is played again';
    case 'equal': return 'Time is up with equal health. The round is played again';
  }
}

/** The large line and the small line in the middle of the screen. */
export function roundText(v: RoundView): { title: string; detail: string } {
  const { phase, round, score, seat } = v;
  if (phase === 'freeze') {
    const start = `Starting in ${Math.max(1, seconds(v.ticksLeft))}`;
    const continued = round.liveTicks < ROUND_TICKS;
    return {
      title: `Round ${round.number}${continued ? ' continues' : ''}`,
      detail: isPistolRound(round.number) ? `Pistols only, no helmets. ${start}` : start,
    };
  }
  if (phase !== 'roundEnd' || !round.result) return { title: '', detail: '' };
  const { winner } = round.result;
  const match = matchWinner({ score }) !== null;
  const title = winner === null ? 'Draw' : `${winner === seat ? 'You win' : 'You lose'} the ${match ? 'match' : 'round'}`;
  return { title, detail: resultDetail(v) };
}
