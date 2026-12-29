import { MATCH, type BotLevel } from '../../shared/config.ts';
import type { Game, Link } from '../game.ts';
import type { Keys } from '../input/keys.ts';
import { accuracy, type Practice } from '../practice/practice.ts';
import { creditsList } from './credits.ts';
import { keysLine } from './keysControl.ts';
import { byId, h } from './dom.ts';
import { guideParts } from './guide.ts';
import { botControl, loadBotLevel, loadName, practiceControls, saveName, type PracticeChoice } from './settings.ts';

const screen = byId<HTMLElement>('screen');

/** solid hides the game completely; dim keeps it visible behind the panel. */
function show(look: 'solid' | 'dim', ...children: Parameters<typeof h>[2][]): void {
  screen.className = look;
  screen.onclick = null;
  screen.replaceChildren(h('section', { cls: 'panel' }, ...children));
}

export const hide = (): void => screen.replaceChildren();

function nameField(): { row: HTMLElement; read: () => string } {
  const input = h('input', { id: 'name', type: 'text', maxLength: 16, value: loadName(), placeholder: 'Player', autocomplete: 'off' });
  return {
    row: h('div', {}, h('label', { htmlFor: 'name' }, 'Your name'), input),
    read: () => {
      saveName(input.value.trim());
      return input.value.trim() || 'Player';
    },
  };
}

/** Without a level the battle is for a friend. */
export type Create = (name: string, bot: BotLevel | null) => Promise<string | null>;

/** The other pages that the start page leads to. */
export interface Ways {
  practice: () => void;
  guide: () => void;
  settings: () => void;
}

export function home(create: Create, ways: Ways): void {
  const name = nameField();
  const error = h('p', { cls: 'bad' });
  let level = loadBotLevel();
  const buttons: HTMLButtonElement[] = [];
  const start = (text: string, cls: string, bot: () => BotLevel | null): HTMLButtonElement => {
    const go = h('button', { cls }, text);
    go.onclick = async () => {
      for (const b of buttons) b.disabled = true;
      go.textContent = 'Creating…';
      error.textContent = (await create(name.read(), bot())) ?? '';
      go.textContent = text;
      for (const b of buttons) b.disabled = false;
    };
    buttons.push(go);
    return go;
  };
  show('solid', h('h1', {}, 'Duel'), h('p', {}, 'One against one. Send a link to a friend, or play alone against a bot.'),
    name.row,
    h('div', { cls: 'row' }, start('Create battle', 'primary grow', () => null)),
    h('div', { cls: 'alone' }, botControl(level, (l) => (level = l)),
      h('div', { cls: 'row' }, start('Play against the bot', 'grow', () => level))),
    error,
    h('div', { cls: 'row alone' }, h('button', { cls: 'grow', onclick: ways.practice }, 'Practice'),
      h('button', { cls: 'grow', onclick: ways.guide }, 'How to play')),
    h('p', { cls: 'keys links' }, h('button', { cls: 'link', onclick: ways.settings }, 'Settings'),
      h('button', { cls: 'link', onclick: () => credits(() => home(create, ways)) }, 'Credits')));
}

function showGuide(keys: Keys, onEnd: (() => void) | null, ...foot: HTMLElement[]): void {
  show('solid', h('h2', {}, 'How to play'), ...guideParts(keys, onEnd), h('div', { cls: 'row foot' }, ...foot));
  screen.firstElementChild!.classList.add('guide');
}

/** On the start page. */
export const guide = (keys: Keys, back: () => void, practice: () => void): void =>
  showGuide(keys, null, h('button', { onclick: practice }, 'Try it in practice'), h('button', { cls: 'primary', onclick: back }, 'Back'));

/** The same before a duel. done is called when the video has ended or the player skips it. */
export const briefing = (keys: Keys, done: () => void): void =>
  showGuide(keys, done, h('p', { id: 'briefing' }), h('button', { cls: 'primary', onclick: done }, 'Skip'));

/** Says what the opponent is doing meanwhile. */
export function briefingNews(game: Game): void {
  const line = document.getElementById('briefing');
  const them = game.room?.players[1 - game.seat];
  if (line) line.textContent = `${!them ? 'Your opponent left.' : them.ready ? `${them.name} is ready.` : ''} After this you are ready as well.`.trim();
}

const credits = (back: () => void): void =>
  show('solid', h('h2', {}, 'Credits'), creditsList(), h('div', { cls: 'row' }, h('button', { cls: 'primary', onclick: back }, 'Back')));

export const settings = (controls: HTMLElement[], back: () => void): void =>
  show('solid', h('h2', {}, 'Settings'), h('div', { cls: 'settings' }, ...controls), h('div', { cls: 'row' }, h('button', { cls: 'primary', onclick: back }, 'Back')));

export function invite(join: (name: string) => void): void {
  const name = nameField();
  const go = h('button', { cls: 'primary grow', onclick: () => join(name.read()) }, 'Join duel');
  show('solid', h('h1', {}, 'Duel'), h('p', {}, 'You have been invited to a 1v1.'), name.row, h('div', { cls: 'row' }, go));
}

const NOTICES: Partial<Record<Link | 'offline' | 'files', [string, string]>> = {
  files: ['The map could not be loaded', 'Check your connection and reload the page.'],
  full: ['Room full', 'Two players are already in this duel. Ask your friend for a new link, or create your own battle.'],
  expired: ['This battle is over', 'The link is not valid any more. Rooms close after an hour without use.'],
  version: ['The game was updated', 'Reload the page to get the new version.'],
  map: ['The game was updated', 'Reload the page to get the new version.'],
  replaced: ['Opened in another tab', 'This duel is now running in a different tab. You can close this one.'],
  left: ['You left the duel', 'Your seat is free again.'],
  lost: ['Connection lost', 'Your seat was held for 30 seconds, but the server could not be reached.'],
  offline: ['Cannot reach the server', 'Check your connection and reload the page.'],
};

export function notice(kind: Link | 'offline' | 'files'): void {
  const [title, text] = NOTICES[kind]!;
  const reload = kind === 'version' || kind === 'map' || kind === 'lost' || kind === 'offline' || kind === 'files';
  show('solid', h('h2', {}, title), h('p', {}, text), h('div', { cls: 'row' },
    reload && h('button', { cls: 'primary', onclick: () => location.reload() }, 'Reload'),
    h('button', { onclick: () => location.assign('/') }, 'Main menu')));
}

export const connecting = (text: string): void => show('solid', h('h2', {}, text));

function playerRow(game: Game, i: number): HTMLElement {
  const p = game.room!.players[i];
  if (!p) return h('li', {}, h('span', { cls: 'wait' }, 'Empty seat'), h('span', { cls: 'wait' }, 'waiting'));
  const ended = game.room!.phase === 'ended';
  const [cls, text] = !p.connected ? ['bad', 'reconnecting']
    : p.ready ? ['ready', ended ? 'wants a rematch' : 'ready'] : ['wait', ended ? 'deciding' : 'not ready'];
  return h('li', {}, h('span', {}, p.name + (i === game.seat ? ' (you)' : '')), h('span', { cls: cls! }, text!));
}

const readyLabel = (rematch: boolean, ready: boolean): string =>
  rematch ? (ready ? 'Cancel rematch' : 'Rematch') : ready ? 'Not ready' : 'Ready';

let share = 0;
const percent = (): string => (share <= 0 ? 'Loading the map' : share < 1 ? `Loading the map ${Math.floor(share * 100)}%` : 'Preparing the map');
/** Updates the number wherever it is on screen, without drawing the whole screen again. */
export function showLoading(now: number): void {
  share = now;
  for (const e of document.querySelectorAll('.loading')) e.textContent = percent();
}
export const loading = (): void => show('solid', h('h2', { cls: 'loading' }, percent()));

export function lobby(game: Game, ready: () => void, leave: () => void, settings: () => void, mapReady: boolean): void {
  const room = game.room!;
  const me = room.players[game.seat]!;
  const alone = room.players.some((p) => p === null);
  const { bot } = game;
  const link = location.origin + location.pathname;

  const copy = h('button', {}, 'Copy link');
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(link);
      copy.textContent = 'Copied';
    } catch {
      field.select();
    }
  };
  const field = h('input', { id: 'link', type: 'text', readOnly: true, value: link });

  let title = alone ? 'Waiting for your opponent' : bot ? `You against ${room.players[1 - game.seat]!.name}` : 'Ready up';
  let text = alone ? 'Send this link to one friend.' : `First to ${MATCH.roundsToWin} rounds. The duel starts when both players are ready. Before your first one you see a short guide.`;
  if (bot) text = `First to ${MATCH.roundsToWin} rounds. You can change the level between matches.`;
  if (room.phase === 'ended' && room.end) {
    const { winner, reason } = room.end;
    const [ours, theirs] = game.seat === 0 ? room.score : [room.score[1], room.score[0]];
    title = `${winner === null ? 'Duel ended' : winner === game.seat ? 'You win' : 'You lose'} ${ours} : ${theirs}`;
    text = reason === 'score' ? (bot ? 'Play again, or choose another level first.' : 'The rematch starts when both players want it.')
      : reason === 'idle' ? 'Nobody touched anything for four rounds.'
        : reason === 'left' ? 'Your opponent left.' : 'Your opponent did not come back in time.';
    if (alone) text = `${reason === 'score' ? 'Your opponent left.' : text} Send the link again for another duel.`;
  }
  // The server's answer draws this screen again. Somebody choosing with the arrow keys must not lose their place.
  const choosing = document.activeElement instanceof HTMLInputElement && document.activeElement.name === 'bot';
  show('solid', h('h2', {}, title), h('p', {}, text),
    alone && h('label', { htmlFor: 'link' }, 'Invite link'), alone && field,
    !bot && h('ul', { cls: 'players' }, playerRow(game, 0), playerRow(game, 1)),
    bot && botControl(bot, (l) => game.setBot(l)),
    h('div', { cls: 'row' },
      h('button', { cls: mapReady ? 'primary grow' : 'primary grow loading', id: 'ready', disabled: !mapReady, onclick: ready },
        !mapReady ? percent() : bot ? (room.phase === 'ended' ? 'Play again' : 'Start') : readyLabel(room.phase === 'ended' && !alone, me.ready)),
      alone && copy,
      h('button', { onclick: leave }, 'Leave')),
    h('p', { cls: 'keys links' }, h('button', { cls: 'link', onclick: settings }, 'Settings')));
  if (choosing) screen.querySelector<HTMLInputElement>('input[name=bot]:checked')?.focus();
}

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

export interface PracticeView {
  choice: PracticeChoice;
  /** The best score with these bots, and whether this round has set it. */
  best: number;
  isBest: boolean;
  mapReady: boolean;
  start: () => void;
  resume: () => void;
  again: () => void;
  leave: () => void;
  settings: HTMLElement[];
  hints: (string | null)[];
  keys: Keys;
}

/** Before, between and during rounds: what to shoot at, the result, and every setting. */
export function practice({ phase, score, left }: Practice, v: PracticeView): void {
  const { points, kills, heads } = score;
  const result = `${plural(points, 'point')}. ${plural(kills, 'kill')}, ${heads} with a headshot. ${accuracy(score)}% of your shots hit.`;
  const paused = phase === 'playing';
  const button = (text: string, onclick: () => void, cls = ''): HTMLElement => h('button', { cls, onclick }, text);
  const title = paused ? 'Practice paused' : phase === 'over' ? `${points} points` : 'Practice';
  const about = paused ? `${result}${left === null ? '' : ' The clock has stopped.'}`
    : phase === 'over' ? `${result} ${v.isBest ? 'This is your best score with these bots.' : `Your best with these bots is ${v.best}.`}`
      : 'Bots that never shoot back. Change the sensitivity and the keys here until they feel right: every duel uses them too.';
  show('dim', h('h2', {}, title), h('p', {}, about),
    ...(paused ? [] : practiceControls(v.choice)),
    paused
      ? h('div', { cls: 'row' }, button('Continue', v.resume, 'primary grow'), button('New round', v.again), button('Leave practice', v.leave))
      : h('div', { cls: 'row' }, h('button', { cls: v.mapReady ? 'primary grow' : 'primary grow loading', disabled: !v.mapReady, onclick: v.start },
        !v.mapReady ? percent() : phase === 'over' ? 'Practise again' : 'Start'), button('Main menu', v.leave)),
    h('div', { cls: 'settings' }, ...v.settings),
    ...v.hints.map((t) => t !== null && h('p', { cls: 'keys bad' }, t)),
    keysLine(v.keys),
    h('p', { cls: 'keys' }, 'Esc stops the clock and opens this page again.'));
  screen.onclick = (e) => {
    if (e.target === screen && paused) v.resume();
  };
}

export function clickToPlay(play: () => void, leave: () => void, settings: HTMLElement[], hints: (string | null)[], keys: Keys): void {
  show('dim', h('h2', {}, 'Click to play'),
    h('p', {}, 'The mouse is captured until you press Esc.'),
    h('div', { cls: 'row' }, h('button', { cls: 'primary grow', id: 'play', onclick: play }, 'Play'),
      h('button', { onclick: leave }, 'Leave duel')),
    h('div', { cls: 'settings' }, ...settings),
    ...hints.map((t) => t !== null && h('p', { cls: 'keys bad' }, t)),
    keysLine(keys),
    h('p', { cls: 'keys' }, 'F3 network details and bullet cone · F4 graphics level'));
  // A click beside the panel, on the game itself, plays as well.
  screen.onclick = (e) => {
    if (e.target === screen) play();
  };
}

export function paused(name: string, secondsLeft: () => number, leave: () => void): () => void {
  const left = h('p', {});
  const tick = (): void => {
    left.textContent = `The duel is paused. ${name} has ${secondsLeft()} s to come back.`;
  };
  tick();
  show('dim', h('h2', {}, `${name} disconnected`), left, h('div', { cls: 'row' }, h('button', { onclick: leave }, 'Leave duel')));
  const timer = setInterval(tick, 250);
  return () => clearInterval(timer);
}
