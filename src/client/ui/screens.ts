import { MATCH, placeOf, TEAM, teamOf, WEAPONS, type BotLevel, type Team } from '../../shared/config.ts';
import type { PlayerInfo, Setup } from '../../shared/protocol.ts';
import type { Game, Link } from '../game.ts';
import { keyName, type Keys } from '../input/keys.ts';
import { accuracy, type Practice } from '../practice/practice.ts';
import { keysLine } from './keysControl.ts';
import { byId, h } from './dom.ts';
import { guideParts } from './guide.ts';
import { icon, WEAPON_ICONS } from './icons.ts';
import {
  BOT_TEXT, botControls, lengthControl, levelPick, loadBotLevel, loadName, loadSetup, lookControls, modeControl, partyControl, practiceControls, saveName, saveSetup, setupControls, sizeControl, sizeText, type PracticeChoice,
} from './settings.ts';
import { dollars } from './shop.ts';

const screen = byId<HTMLElement>('screen');

/** solid hides the game completely, dim keeps it visible behind the panel, and aside puts the panel to the left of it. */
function show(look: 'solid' | 'dim' | 'aside', cls: string, ...children: Parameters<typeof h>[2][]): HTMLElement {
  const same = screen.className === look;
  const [outer, inner] = [screen.scrollTop, screen.firstElementChild?.scrollTop ?? 0];
  screen.className = look;
  screen.onclick = null;
  const panel = h('section', { cls: `panel ${cls}` }, ...children);
  screen.replaceChildren(panel);
  if (same) [screen.scrollTop, panel.scrollTop] = [outer, inner];
  return panel;
}

export const hide = (): void => screen.replaceChildren();

/** The server's answers draw a page again. Somebody choosing with the keyboard must not lose their place. */
function keepFocus(draw: () => void): void {
  const now = document.activeElement;
  const mark = !(now instanceof HTMLElement) || !screen.contains(now) ? null
    : now instanceof HTMLInputElement && now.type === 'radio' ? `input[name="${now.name}"]:checked` : now.id ? `#${now.id}` : null;
  draw();
  if (mark) screen.querySelector<HTMLElement>(mark)?.focus({ preventScroll: true });
}

function nameField(): { row: HTMLElement; read: () => string } {
  const input = h('input', { id: 'name', type: 'text', maxLength: 16, value: loadName(), placeholder: 'Player', autocomplete: 'off' });
  const read = (): string => {
    saveName(input.value.trim());
    return input.value.trim() || 'Player';
  };
  input.onchange = read;
  return { row: h('div', {}, h('label', { htmlFor: 'name' }, 'Your name'), input), read };
}

export type Create = (name: string, setup: Setup, bots: BotLevel | null) => Promise<string | null>;

/** The other pages that the start page leads to. */
export interface Ways {
  practice: () => void;
  guide: () => void;
  settings: () => void;
  character: () => void;
}

export function home(create: Create, ways: Ways): void {
  const name = nameField();
  const error = h('p', { cls: 'bad' });
  const setup = loadSetup();
  const buttons: HTMLButtonElement[] = [];
  const keep = (part: Partial<Setup>): void => saveSetup(Object.assign(setup, part));
  const start = (text: string, cls: string, bots: () => BotLevel | null): HTMLButtonElement => {
    const go = h('button', { cls }, text);
    go.onclick = async () => {
      for (const b of buttons) b.disabled = true;
      go.textContent = 'Creating…';
      error.textContent = (await create(name.read(), setup, bots())) ?? '';
      go.textContent = text;
      for (const b of buttons) b.disabled = false;
    };
    buttons.push(go);
    return go;
  };
  show('solid', 'home', h('h1', {}, 'Duel'), h('p', {}, 'Plant the bomb or stop it. One against one, up to five against five.'),
    name.row,
    h('div', { cls: 'row tight' }, h('button', { cls: 'grow', id: 'character', onclick: () => (name.read(), ways.character()) }, 'Your character')),
    sizeControl(setup.size, (size) => keep({ size })),
    modeControl(setup.mode, (mode) => keep({ mode })),
    lengthControl(setup.length, (length) => keep({ length })),
    partyControl(setup.newYear, (newYear) => keep({ newYear })),
    // With friends every place is empty. The owner adds bots in the room.
    h('div', { cls: 'row' }, start('Battle with friends', 'primary grow', () => null), start('Play against bots', 'grow', loadBotLevel)),
    error,
    h('div', { cls: 'row alone' }, h('button', { cls: 'grow', onclick: ways.practice }, 'Practice'),
      h('button', { cls: 'grow', onclick: ways.guide }, 'How to play')),
    h('p', { cls: 'keys links' }, h('button', { cls: 'link', onclick: ways.settings }, 'Settings'), h('span', { cls: 'credit' }, 'Created by: Chua Yu Jien')));
}

/** The soldier stands beside this page and changes at once. */
export const character = (change: () => void, back: () => void): void => void show('aside', 'wear',
  h('h2', {}, 'Your character'), h('p', {}, 'Looks only: everybody is hit in the same places. Helmet and armbands always show the team.'),
  ...lookControls(change), h('p', { cls: 'keys' }, 'Drag the soldier to turn them round.'),
  h('div', { cls: 'row' }, h('button', { cls: 'primary grow', onclick: back }, 'Done')));

function showGuide(keys: Keys, onEnd: (() => void) | null, ...foot: HTMLElement[]): void {
  show('solid', 'guide', h('h2', {}, 'How to play'), ...guideParts(keys, onEnd), h('div', { cls: 'row foot' }, ...foot));
}

/** On the start page. */
export const guide = (keys: Keys, back: () => void, practice: () => void): void =>
  showGuide(keys, null, h('button', { onclick: practice }, 'Try it in practice'), h('button', { cls: 'primary', onclick: back }, 'Back'));

/** The same before the first battle. done is called when the video has ended or the player skips it. */
export const briefing = (keys: Keys, text: string, done: () => void): void =>
  showGuide(keys, done, h('p', { id: 'briefing' }, text), h('button', { cls: 'primary', onclick: done }, 'Skip'));

export const settings = (controls: HTMLElement[], back: () => void): void =>
  void show('solid', '', h('h2', {}, 'Settings'), h('div', { cls: 'settings' }, ...controls),
    h('div', { cls: 'row' }, h('button', { cls: 'primary', onclick: back }, 'Back')));

export function invite(join: (name: string) => void, ways: Pick<Ways, 'character'>): void {
  const name = nameField();
  const go = h('button', { cls: 'primary grow', onclick: () => join(name.read()) }, 'Join battle');
  show('solid', '', h('h1', {}, 'Duel'), h('p', {}, 'You have been invited to a battle.'), name.row,
    h('div', { cls: 'row' }, go, h('button', { onclick: () => (name.read(), ways.character()) }, 'Your character')));
}

const NOTICES: Partial<Record<Link | 'offline' | 'files', [string, string]>> = {
  files: ['The map could not be loaded', 'Check your connection and reload the page.'],
  full: ['Room full', 'Every place in this battle is taken, also for watching. Ask your friend for a new link, or create your own battle.'],
  expired: ['This battle is over', 'The link is not valid any more. Rooms close after an hour without use.'],
  version: ['The game was updated', 'Reload the page to get the new version.'],
  map: ['The game was updated', 'Reload the page to get the new version.'],
  replaced: ['Opened in another tab', 'This battle is now running in a different tab. You can close this one.'],
  kicked: ['The host has removed you', 'You cannot come back to this battle. Create your own, or join another one.'],
  left: ['You left the battle', 'Your place is free again.'],
  lost: ['Connection lost', 'Your place was held for 30 seconds, but the server could not be reached.'],
  offline: ['Cannot reach the server', 'Check your connection and reload the page.'],
};

export function notice(kind: Link | 'offline' | 'files'): void {
  const [title, text] = NOTICES[kind]!;
  const reload = kind === 'version' || kind === 'map' || kind === 'lost' || kind === 'offline' || kind === 'files';
  show('solid', '', h('h2', {}, title), h('p', {}, text), h('div', { cls: 'row' },
    reload && h('button', { cls: 'primary', onclick: () => location.reload() }, 'Reload'),
    h('button', { onclick: () => location.assign('/') }, 'Main menu')));
}

export const connecting = (text: string): void => void show('solid', '', h('h2', {}, text));

let share = 0;
const percent = (): string => (share <= 0 ? 'Loading the map' : share < 1 ? `Loading the map ${Math.floor(share * 100)}%` : 'Preparing the map');
/** Updates the number wherever it is on screen, without drawing the whole screen again. */
export function showLoading(now: number): void {
  share = now;
  for (const e of document.querySelectorAll('.loading')) e.textContent = percent();
}
export const loading = (): void => void show('solid', '', h('h2', { cls: 'loading' }, percent()));

// ---- Both teams and the spectators

/** What stands beside a name. */
function stateOf(game: Game, p: PlayerInfo, seat: number): [cls: string, text: string] {
  if (p.bot) return ['wait', BOT_TEXT[p.bot][0]];
  if (!p.connected) return ['bad', 'reconnecting'];
  const waits = isBetween(game) && seat < TEAM.players && game.room!.owner !== seat;
  if (p.loading) return ['wait', 'loading the map'];
  return !waits ? ['wait', ''] : p.ready ? ['ready', 'Ready'] : ['unready', 'Not ready'];
}

/** Between two matches, when the teams and the bots can be changed. */
const isBetween = (game: Game): boolean => game.room!.phase === 'lobby' || game.room!.phase === 'ended';
/** Who has this place. A bot that only finished the last match for somebody does not count. */
const holder = (game: Game, seat: number): PlayerInfo | null => {
  const p = game.room!.seats[seat];
  return p && !(p.gone && isBetween(game)) ? p : null;
};

/** What the owner has pressed once. It happens with the second press. */
let sure = '';
/** For what cannot be taken back: the first press only asks. */
function twice(id: string, text: string, question: string, act: () => void): HTMLElement {
  const b = h('button', { cls: `small ${sure === id ? 'danger' : 'quiet'}`, type: 'button', id }, sure === id ? question : text);
  const back = (): void => {
    if (sure !== id) return;
    sure = '';
    const now = document.getElementById(id);
    if (!now) return;
    now.textContent = text;
    now.className = 'small quiet';
  };
  b.onclick = () => {
    if (sure === id) {
      sure = '';
      return act();
    }
    sure = id;
    b.textContent = question;
    b.className = 'small danger';
    setTimeout(back, 4000);
  };
  return b;
}

/** The first column: what kind of place this is. Bots have a bright colour of their own, so nobody takes them for a person. */
const kindOf = (game: Game, p: PlayerInfo | null, seat: number): HTMLElement =>
  h('span', { cls: 'kind' }, p?.bot ? 'BOT' : p && game.room!.owner === seat ? 'HOST' : '');

/** One place: who has it, and a button to take it, to ask for it or to give ours for it. The owner also puts bots there. */
function seatRow(game: Game, seat: number, empty: string): HTMLElement {
  const room = game.room!;
  const p = holder(game, seat);
  const { me } = game;
  const mine = seat === game.seat;
  const between = isBetween(game);
  const watching = seat >= TEAM.players;
  const chief = game.isOwner && between && !watching;
  const ask = (text: string, cls = 'small'): HTMLElement => h('button', { cls, type: 'button', id: `sit-${seat}`, onclick: () => game.sit(seat) }, text);
  let button: HTMLElement | null = null;
  if (mine) button = me?.wants != null ? h('button', { cls: 'small', id: 'stay', onclick: () => game.sit(seat) }, 'Cancel request') : null;
  else if (me?.wants === seat) button = h('span', { cls: 'wait' }, between ? 'asked' : 'from the next round');
  else if (!p) button = between || watching || room.setup.size > 1 ? ask(watching ? 'Watch' : 'Join') : null;
  else if (p.bot) button = between || room.setup.size > 1 || game.team === null ? ask('Take over') : null;
  else if (between) button = p.wants === game.seat ? ask('Swap', 'small primary') : ask('Ask to swap');
  const [cls, text] = p ? stateOf(game, p, seat) : ['wait', ''];
  const bots = !chief ? [] : !p ? [h('button', { cls: 'small', type: 'button', id: `add-${seat}`, onclick: () => game.bot(seat, loadBotLevel()) }, 'Add bot')]
    : p.bot ? [h('button', { cls: 'small', type: 'button', id: `remove-${seat}`, ariaLabel: `Remove ${p.name}`, title: 'Remove this bot', onclick: () => game.bot(seat, null) }, '✕')] : [];
  const tools = game.isOwner && !mine && p !== null && !p.bot
    ? h('span', { cls: 'tools' }, p.connected && twice(`host-${seat}`, 'Make host', 'Give away host?', () => game.giveHost(seat)), twice(`kick-${seat}`, 'Kick', `Kick ${p.name}?`, () => game.kick(seat))) : null;
  return h('li', { cls: `${p?.bot ? 'bot' : p ? 'person' : 'free'}${mine ? ' mine' : ''}` },
    kindOf(game, p, seat),
    h('span', { cls: p ? 'who' : 'who wait' }, p ? p.name + (mine ? ' (you)' : '') : empty),
    p && p.wants === game.seat ? h('span', { cls: 'asks' }, 'wants your place') : chief && p?.bot ? levelPick(seat, p.bot, (level) => game.bot(seat, level)) : h('span', { cls }, text),
    button, ...bots, tools);
}

function seatLists(game: Game): HTMLElement {
  const { setup } = game.room!;
  const list = (title: string, cls: string, seats: number[], empty: string): HTMLElement =>
    h('div', { cls: `side ${cls}` }, h('h3', {}, title), h('ul', { cls: 'players' }, ...seats.map((s) => seatRow(game, s, empty))));
  const team = (t: Team): HTMLElement => list(TEAM.names[t], `team${t}`, Array.from({ length: setup.size }, (_, i) => t * TEAM.size + i), 'Empty');
  return h('div', { cls: 'sides' }, team(0), team(1),
    list('Spectators', 'watchers', Array.from({ length: TEAM.spectators }, (_, i) => TEAM.players + i), 'Empty'));
}

/** Kills, deaths and assists of everybody who plays. During a match also the gun and the money, but only of our own team. */
export function scoreTable(game: Game): HTMLElement {
  const { seats, score } = game.room!;
  const { table, team: ours } = game;
  const live = game.room!.round !== null;
  const people = seats.map((p, s) => ({ p: p!, s, n: (live && table.tally[s]) || [p?.kills ?? 0, p?.deaths ?? 0, p?.assists ?? 0] as const })).filter(({ p, s }) => p && s < TEAM.players);
  const gunOfSeat = (s: number): HTMLElement => {
    const body = s === game.seat ? game.prediction.state : game.views.get(s);
    const slot = body && game.isAlive(s) ? body.slot : null;
    const cell = h('td', { cls: 'armed' }, slot !== null && icon(WEAPON_ICONS[slot]));
    if (slot !== null) cell.title = WEAPONS[slot].name;
    return cell;
  };
  const rows = (t: Team): HTMLElement[] => people.filter(({ s }) => teamOf(s) === t)
    .sort((a, b) => b.n[0] - a.n[0] || a.n[1] - b.n[1] || placeOf(a.s) - placeOf(b.s))
    .map(({ p, s, n }) => h('tr', { cls: `${s === game.seat ? 'mine' : ''}${game.playing && !game.isAlive(s) ? ' down' : ''}` },
      h('td', {}, p.bot && h('b', { cls: 'botmark' }, 'BOT'), p.name),
      ...(live && t === ours ? [gunOfSeat(s), h('td', { cls: 'dollars' }, table.money[s] == null ? '' : dollars(table.money[s]))] : []),
      ...n.map((x) => h('td', {}, String(x)))));
  const one = (t: Team): HTMLElement => h('table', { cls: `team${t}` },
    h('thead', {}, h('tr', {}, h('th', {}, `${TEAM.names[t]}  ${score[t]}`), ...[...(live && t === ours ? ['Gun', 'Money'] : []), 'Kills', 'Deaths', 'Assists'].map((n) => h('th', {}, n)))),
    h('tbody', {}, ...rows(t)));
  return h('div', { cls: 'tables' }, ...(ours === 1 ? [one(1), one(0)] : [one(0), one(1)]));
}

/** How the last match ended. */
function ending(game: Game): { title: string; text: string } {
  const { end, score } = game.room!;
  const { winner, reason } = end!;
  const { team } = game;
  const [ours, theirs] = team === 1 ? [score[1], score[0]] : score;
  const title = winner === null ? 'The match has ended' : team === null ? `${TEAM.names[winner]} wins` : winner === team ? 'You win' : 'You lose';
  const text = reason === 'score' ? 'Play again, or change the teams and the map first.'
    : reason === 'idle' ? `Nobody touched anything for ${MATCH.idleRounds} rounds.`
      : reason === 'left' ? 'The other side has left.' : 'The other side did not come back in time.';
  return { title: `${title}  ${ours} : ${theirs}`, text };
}

export interface LobbyWays {
  start: () => void;
  leave: () => void;
  settings: () => void;
  character: () => void;
  guide: () => void;
  mapReady: boolean;
}

export function lobby(game: Game, ways: LobbyWays): void {
  const room = game.room!;
  const { setup } = room;
  const ended = room.phase === 'ended' && room.end !== null;
  const link = location.origin + location.pathname;
  const field = h('input', { id: 'link', type: 'text', readOnly: true, value: link });
  const copy = h('button', { id: 'copy' }, 'Copy link');
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(link);
      copy.textContent = 'Copied';
    } catch {
      field.select();
    }
  };
  const players = room.seats.slice(0, TEAM.players);
  const used = players.map((_, s) => s).filter((s) => placeOf(s) < setup.size);
  const bots = used.filter((s) => holder(game, s)?.bot);
  const both = [0, 1].every((t) => used.some((s) => teamOf(s) === t && holder(game, s)?.connected));
  const anybody = players.some((p) => p && !p.bot && p.connected);
  const { me } = game;
  const plays = game.team !== null;
  const locked = !game.isOwner;
  const late = used.filter((s) => s !== room.owner && !room.seats[s]?.bot && room.seats[s]?.connected && !room.seats[s]!.ready).map((s) => room.seats[s]!.name);
  const ready = anybody && both && late.length === 0;
  const slow = room.seats.filter((p) => p && p.loading && p.connected && p !== game.me).map((p) => p!.name);
  const { title, text } = ended ? ending(game) : { title: both ? sizeText(setup.size) : 'Waiting for your friends', text: 'Send this link to your friends. Everybody can choose a place in either team.' };
  const list = (names: string[]): string => `${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'}`;
  const unready = plays && locked && !me?.ready;
  const hint = !anybody ? 'Nobody plays yet: take a place in a team.' : both && unready ? 'Press Ready when you want to begin.' : both && late.length > 0 ? `${list(late)} not ready yet.` : !ready ? game.isOwner ? 'The other team is still empty. Wait for a friend, or add a bot.' : 'The other team is still empty.'
    : slow.length > 0 ? `${list(slow)} still loading the map.` : '';
  const owner = (room.owner === null ? null : room.seats[room.owner]?.name) ?? 'The host';

  keepFocus(() => {
    show('solid', 'lobby', h('h2', {}, title), h('p', {}, text),
      h('label', { htmlFor: 'link' }, 'Invite link'), h('div', { cls: 'pair' }, field, copy),
      ended && scoreTable(game),
      seatLists(game),
      locked && h('p', { cls: 'keys locked' }, `Only ${owner} can change what follows.`),
      h('div', { cls: 'setup' }, ...setupControls(game.choice, (s) => {
        saveSetup(s);
        game.setup(s);
      }, locked), botControls(used.filter((s) => !holder(game, s)).length, bots.length,
        (level) => bots.forEach((s) => game.bot(s, level)), () => game.bot(null, loadBotLevel()), () => game.bot(null, null), locked, locked ? (room.seats[bots[0] ?? -1]?.bot ?? 'easy') : loadBotLevel())),
      h('div', { cls: 'foot' },
        hint !== '' && h('p', { cls: 'hint' }, hint),
        h('div', { cls: 'row' },
          game.isOwner || !ways.mapReady
            ? h('button', { cls: ways.mapReady ? 'primary grow' : 'primary grow loading', id: 'start', disabled: !ways.mapReady || !ready, onclick: ways.start },
              ways.mapReady ? (ended ? 'Play again' : 'Start') : percent())
            : !plays ? h('p', { cls: 'grow' }, `${owner} starts the battle.`)
              : me?.ready ? h('button', { cls: 'grow isready', id: 'ready', ariaLabel: 'Ready. Press again to take it back', onclick: () => game.ready(false) }, 'Ready ✓', h('small', {}, 'press to take it back'))
                : h('button', { cls: 'primary grow', id: 'ready', onclick: () => game.ready(true) }, 'Ready'),
          h('button', { onclick: ways.character }, 'Your character'),
          h('button', { onclick: ways.settings }, 'Settings'),
          h('button', { onclick: ways.guide }, 'How to play'),
          h('button', { onclick: ways.leave }, 'Leave'))));
  });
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
  touch: boolean;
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
      : 'Bots that never shoot back. Change the sensitivity and the keys here until they feel right: every battle uses them too.';
  show('dim', '', h('h2', {}, title), h('p', {}, about),
    ...(paused ? [] : practiceControls(v.choice)),
    paused
      ? h('div', { cls: 'row' }, button('Continue', v.resume, 'primary grow'), button('New round', v.again), button('Leave practice', v.leave))
      : h('div', { cls: 'row' }, h('button', { cls: v.mapReady ? 'primary grow' : 'primary grow loading', disabled: !v.mapReady, onclick: v.start },
        !v.mapReady ? percent() : phase === 'over' ? 'Practise again' : 'Start'), button('Main menu', v.leave)),
    h('div', { cls: 'settings' }, ...v.settings),
    ...v.hints.map((t) => t !== null && h('p', { cls: 'keys bad' }, t)),
    !v.touch && keysLine(v.keys),
    h('p', { cls: 'keys' }, v.touch ? 'The pause button stops the clock and opens this page again.' : 'Esc stops the clock and opens this page again.'));
  screen.onclick = (e) => {
    if (e.target === screen && paused) v.resume();
  };
}

export interface PauseView {
  play: () => void;
  leave: () => void;
  settings: HTMLElement[];
  hints: (string | null)[];
  keys: Keys;
  touch: boolean;
}

/** During a match while the mouse is free. */
export function clickToPlay(game: Game, v: PauseView): void {
  const places = game.room!.setup.size > 1 || game.team === null;
  keepFocus(() => show('dim', '', h('h2', {}, v.touch ? 'Tap to play' : 'Click to play'),
    h('p', {}, v.touch ? 'Hold the phone sideways. The match goes on while this page is open.'
      : game.team === null ? 'Two buttons at the bottom change the player you watch. Esc opens this page again.'
        : 'The mouse is captured until you press Esc. The match goes on while this page is open.'),
    h('div', { cls: 'row' }, h('button', { cls: 'primary grow', id: 'play', onclick: v.play }, game.team === null ? 'Watch' : 'Play'),
      h('button', { onclick: v.leave }, 'Leave battle')),
    places && h('details', { cls: 'keyset', open: game.team === null }, h('summary', {}, 'Change place'), seatLists(game)),
    h('div', { cls: 'settings' }, ...v.settings),
    ...v.hints.map((t) => t !== null && h('p', { cls: 'keys bad' }, t)),
    !v.touch && keysLine(v.keys),
    !v.touch && h('p', { cls: 'keys' }, `Hold ${keyName(v.keys.table)} for the table of players · F3 network details and bullet cone · F4 graphics level`)));
  // A click beside the panel, on the game itself, plays as well.
  screen.onclick = (e) => {
    if (e.target === screen) v.play();
  };
}

export function paused(name: string, secondsLeft: () => number, leave: () => void): () => void {
  const left = h('p', {});
  const tick = (): void => {
    left.textContent = `The match is paused. ${name} has ${secondsLeft()} s to come back.`;
  };
  tick();
  show('dim', '', h('h2', {}, `${name} disconnected`), left, h('div', { cls: 'row' }, h('button', { onclick: leave }, 'Leave battle')));
  const timer = setInterval(tick, 250);
  return () => clearInterval(timer);
}

/** Only while the player asks for it: how everybody is doing. */
export function table(game: Game | null): void {
  const box = byId<HTMLElement>('table');
  box.hidden = !game?.room?.round;
  if (!box.hidden) box.replaceChildren(scoreTable(game!));
}
