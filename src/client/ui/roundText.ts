import type { Bomb } from '../../shared/bomb.ts';
import { TEAM, TICK_RATE, type Mode, type Team, type TeamSize } from '../../shared/config.ts';
import type { ZoneName } from '../../shared/map.ts';
import { attackersIn, isExtraStart, isPistolRound, matchWinner, roundsToWin, roundTicks, sidesChanged } from '../../shared/match.ts';
import type { Phase, RoundInfo } from '../../shared/protocol.ts';

export interface RoundView {
  phase: Phase;
  round: RoundInfo;
  /** By team. */
  score: [number, number];
  /** Of the player at the camera. */
  team: Team | null;
  size: TeamSize;
  mode: Mode;
  /** What stands for each side: two names in a duel, two teams otherwise. */
  names: readonly [string, string];
  /** Ticks until the current part of the round ends. */
  ticksLeft: number;
  /** Null when we may not know where it is. */
  bomb: Bomb | null;
  /** The zones of this map. */
  zones: readonly ZoneName[];
  /** Where nobody can plant in this round. */
  closed: ZoneName | null;
  /** We have the bomb ourselves. */
  carrier: boolean;
}

const seconds = (ticks: number): number => Math.max(0, Math.ceil(ticks / TICK_RATE));

export const minutes = (ticks: number): string => {
  const s = seconds(ticks);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Planted in this round, whatever has become of it. */
export const wasPlanted = (bomb: Bomb | null): boolean => bomb !== null && ['planted', 'defused', 'exploded'].includes(bomb.state);

/** The round clock. It stands still before the start and after the end. Nobody reads how long a planted bomb still ticks: they have to hear it. */
export function clockText(v: RoundView, frozenTicks: number): string {
  if (wasPlanted(v.bomb)) return '';
  return minutes(v.phase === 'freeze' ? v.round.liveTicks : v.phase === 'live' ? v.ticksLeft : v.round.result?.reason === 'time' ? 0 : frozenTicks);
}

const either = (names: readonly string[], word: string): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}`);

/** What this side has to do, before the start. */
function orders({ round, team, zones, closed, carrier, mode, size }: RoundView): string {
  if (mode === 'deathmatch') return size === 1 ? 'Take the other one down' : 'The last team alive wins';
  const open = zones.filter((z) => z !== closed);
  const attack = attackersIn(round.number, round);
  if (team === null) return `${TEAM.names[attack]} attacks ${either(open, 'or')}`;
  if (team === attack) return `${carrier ? 'You carry the bomb. Plant it' : 'Pick up the bomb and plant it'} at ${either(open, 'or')}`;
  return `Defend ${either(zones, 'and')}`;
}

function resultDetail({ round, team, size, names, mode }: RoundView): string {
  const { winner, reason } = round.result!;
  if (winner === null) return reason === 'time' ? 'The time is up, and both sides are equal' : 'Everybody fell at the same moment';
  if (reason === 'time' && mode === 'deathmatch') return size > 1 ? 'The time is up. More of them are left' : 'The time is up. The healthier one wins';
  const loser = (1 - winner) as Team;
  switch (reason) {
    case 'time': return 'The bomb was not planted in time';
    case 'exploded': return 'The bomb has gone off';
    case 'defused': return 'The bomb was defused';
    case 'kill':
      if (size > 1) return `Nobody of ${names[loser]} is left`;
      return team === winner ? `You killed ${names[loser]}` : team === loser ? `${names[winner]} killed you` : `${names[winner]} killed ${names[loser]}`;
  }
}

/** The large line and the small line in the middle of the screen. winner: the team that the large line names. */
export function roundText(v: RoundView): { title: string; detail: string; winner?: Team } {
  const { phase, round, score, team, size, names } = v;
  if (phase === 'freeze') {
    const continued = round.liveTicks < roundTicks(size);
    const news = [
      round.number === 1 && `First to ${round.length} rounds wins.`,
      sidesChanged(round.number, round) && 'Sides changed.',
      isExtraStart(score, round) && `First to ${roundsToWin(score, round)} wins now. Everybody has the same money again.`,
      isPistolRound(round.number, round) && 'Pistol round.',
    ].filter(Boolean);
    return {
      title: `Round ${round.number}${continued ? ' continues' : ''}`,
      detail: [...news, `${orders(v)}. Starting in ${Math.max(1, seconds(v.ticksLeft))}`].join(' '),
    };
  }
  if (phase !== 'roundEnd' || !round.result) return { title: '', detail: '' };
  const { winner } = round.result;
  if (winner === null) return { title: 'Nobody wins the round', detail: resultDetail(v) };
  const what = matchWinner({ score, length: round.length }) !== null ? 'match' : 'round';
  // In a duel everybody knows who is meant. With teams the winner is named, in its colour, and we read what that means for us.
  if (size === 1) return { title: team === winner ? `You win the ${what}` : `${names[winner]} wins the ${what}`, detail: resultDetail(v), winner };
  const ours = team === null ? '' : team === winner ? 'Your team wins. ' : 'Your team loses. ';
  return { title: `${names[winner]} wins the ${what}`, detail: ours + resultDetail(v), winner };
}
