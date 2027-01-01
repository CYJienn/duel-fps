import { BOT_LEVELS, isBotLevel, PRACTICE, QUALITY, SOUND, TEAM, TOUCH, VIEW, type BotLevel, type Mode, type Quality, type TeamSize } from '../../shared/config.ts';
import {
  BANDS, BODIES, EYE_COLOURS, EYES, GUN_COLOURS, HAIR_COLOURS, HAIRS, lookFrom, MOUTHS, NOSES, SHIRTS, SHOES, SKINS, usualHair, type BodyKind, type Choice, type Look, type Paint,
} from '../../shared/look.ts';
import { MAP_IDS, MAPS } from '../../shared/map.ts';
import { clamp } from '../../shared/math.ts';
import { setupFrom, type Setup } from '../../shared/protocol.ts';
import type { Output } from '../audio/engine.ts';
import { KINDS, type Kind } from '../practice/targets.ts';
import { h } from './dom.ts';

const SENS = 'duel:sensitivity';
const NAME = 'duel:name';

export const loadSensitivity = (): number =>
  clamp(Number(localStorage.getItem(SENS)) || VIEW.defaultSensitivity, 0.05, 10);
export const loadName = (): string => localStorage.getItem(NAME) ?? '';
export const saveName = (name: string): void => localStorage.setItem(NAME, name);

/** Anything that was saved as JSON. Null when there is nothing or it is broken. */
function saved(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

const LOOK = 'duel:look';
export const loadLook = (): Look => lookFrom(saved(LOOK));

const SETUP = 'duel:setup';
/** What the player chose for the last battle. */
export const loadSetup = (): Setup => setupFrom(saved(SETUP)) ?? { size: 1, mode: 'classic', map: 'random', length: 7, first: 'random', newYear: false };
export const saveSetup = (setup: Setup): void => localStorage.setItem(SETUP, JSON.stringify(setup));

const BOT_LEVEL = 'duel:bots';
/** How good the next bots will be. */
export const loadBotLevel = (): BotLevel => {
  const level = localStorage.getItem(BOT_LEVEL);
  return isBotLevel(level) ? level : 'easy';
};

const BROWSER = 'duel:browser';
/** A random word for this browser. A room uses it only to keep out whom its host has sent away. */
export function browserWord(): string {
  let word = localStorage.getItem(BROWSER);
  if (!word) localStorage.setItem(BROWSER, (word = crypto.randomUUID()));
  return word;
}

const BRIEFED = 'duel:briefed';
/** The guide opens by itself once, before the first battle. */
export const wasBriefed = (): boolean => localStorage.getItem(BRIEFED) === 'true';
export const setBriefed = (): void => localStorage.setItem(BRIEFED, 'true');

export const BOT_TEXT: Record<BotLevel, readonly [string, string]> = {
  easy: ['Easy', 'Slow to react and misses a lot. For learning the maps and the guns.'],
  medium: ['Medium', 'Notices you quickly, but often shoots too early.'],
  hard: ['Hard', 'Stops before it shoots, listens for your steps and hides to reload.'],
  expert: ['Expert', 'Fast, goes for the head and hears every loud step.'],
};

/** A row of buttons of which one is chosen, with a line about that one. locked: to be seen, but not to be changed. */
function oneOf<T extends string>(name: string, title: string, texts: Record<T, readonly [string, string]>, now: T, set: (v: T) => void, locked = false): HTMLElement {
  const about = h('p', { cls: 'about', hidden: Object.values<readonly [string, string]>(texts).every(([, t]) => t === '') }, texts[now][1]);
  const options = (Object.keys(texts) as T[]).map((value) => {
    const pick = h('input', { type: 'radio', name, value, checked: value === now });
    pick.onchange = () => {
      about.textContent = texts[value][1];
      set(value);
    };
    return h('label', {}, pick, h('span', {}, texts[value][0]));
  });
  return h('fieldset', { cls: 'levels', name: `${name}-choice`, disabled: locked }, h('legend', {}, title), h('div', {}, ...options), about);
}

export const sizeText = (size: TeamSize): string => `${size} against ${size}`;
export const sizeControl = (now: TeamSize, set: (size: TeamSize) => void, locked = false): HTMLElement =>
  oneOf('size', 'Players', Object.fromEntries(TEAM.sizes.map((n) => [String(n), [`${n}v${n}`, '']])) as Record<string, readonly [string, string]>,
    String(now), (v) => set(Number(v) as TeamSize), locked);

export const MODE_TEXT: Record<Mode, readonly [string, string]> = {
  classic: ['Classic', 'One team plants the bomb, the other one stops it.'],
  deathmatch: ['Deathmatch', 'No bomb, only guns. The last team alive wins the round.'],
};
export const modeControl = (now: Mode, set: (mode: Mode) => void, locked = false): HTMLElement => oneOf('mode', 'Mode', MODE_TEXT, now, set, locked);

const LENGTH_TEXT: Record<`${Setup['length']}`, readonly [string, string]> = {
  7: ['7', 'The first to win 7 rounds. A short match.'],
  14: ['14', 'The first to win 14 rounds. It takes about twice as long.'],
  random: ['Random', '7 or 14, drawn when the match starts.'],
};
export const lengthControl = (now: Setup['length'], set: (length: Setup['length']) => void, locked = false): HTMLElement =>
  oneOf('length', 'Rounds to win', LENGTH_TEXT, `${now}`, (v) => set(v === 'random' ? v : (Number(v) as 7 | 14)), locked);

const [TEAL, ORANGE] = TEAM.names.map((n) => n.replace('Team ', ''));
const FIRST_TEXT: Record<`${Setup['first']}`, readonly [string, string]> = {
  0: [TEAL!, `${TEAL} plants the bomb first, and ${ORANGE} stops it.`],
  1: [ORANGE!, `${ORANGE} plants the bomb first, and ${TEAL} stops it.`],
  random: ['Random', 'Drawn when the match starts. Both are equally likely.'],
};
const firstControl = (now: Setup['first'], set: (first: Setup['first']) => void, locked: boolean): HTMLElement =>
  oneOf('first', 'Which team has the bomb first', FIRST_TEXT, `${now}`, (v) => set(v === 'random' ? v : (Number(v) as 0 | 1)), locked);

const PARTY_TEXT = { false: ['Normal', 'The maps as they are.'], true: ['Chinese New Year', 'Lanterns and lucky papers on every map, and fireworks between the rounds.'] } as const;
export const partyControl = (now: boolean, set: (newYear: boolean) => void, locked = false): HTMLElement =>
  oneOf('party', 'Decoration', PARTY_TEXT, `${now}`, (v) => set(v === 'true'), locked);

/** Everything the owner of a room can choose. Everybody else sees it too, but cannot change it. */
export function setupControls(now: Setup, set: (setup: Setup) => void, locked: boolean): HTMLElement[] {
  const change = (part: Partial<Setup>): void => set({ ...now, ...part });
  const maps = { random: ['Random', 'Another map for every match.'], ...Object.fromEntries(MAP_IDS.map((id) => [id, [MAPS[id].name, MAPS[id].about]])) } as unknown as Record<Setup['map'], readonly [string, string]>;
  return [
    sizeControl(now.size, (size) => change({ size }), locked),
    modeControl(now.mode, (mode) => change({ mode }), locked),
    oneOf('map', 'Map', maps, now.map, (map) => change({ map }), locked),
    lengthControl(now.length, (length) => change({ length }), locked),
    ...(now.mode === 'classic' ? [firstControl(now.first, (first) => change({ first }), locked)] : []),
    partyControl(now.newYear, (newYear) => change({ newYear }), locked),
  ];
}

/** How good new bots are, and two buttons for all places at once. A place without a bot stays empty. */
export function botControls(empty: number, bots: number, all: (level: BotLevel) => void, fill: () => void, clear: () => void, locked: boolean, level = loadBotLevel()): HTMLElement {
  return h('div', { cls: 'botbox' },
    oneOf('level', 'All bots', BOT_TEXT, level, (v) => {
      localStorage.setItem(BOT_LEVEL, v);
      all(v);
    }, locked),
    h('div', { cls: 'row tight' },
      h('button', { type: 'button', id: 'fill', cls: 'grow', disabled: locked || empty === 0, onclick: fill }, 'Fill with bots'),
      h('button', { type: 'button', id: 'clear', disabled: locked || bots === 0, onclick: clear }, 'Remove all bots')));
}

/** How good one bot is, beside its name. */
export function levelPick(seat: number, now: BotLevel, set: (level: BotLevel) => void): HTMLElement {
  const pick = h('select', { id: `level-${seat}`, cls: 'small', ariaLabel: 'How good this bot is' },
    ...BOT_LEVELS.map((v) => h('option', { value: v, selected: v === now }, BOT_TEXT[v][0])));
  pick.onchange = () => set(pick.value as BotLevel);
  return pick;
}

const BODY_TEXT: Record<BodyKind, readonly [string, string]> = { male: ['Male', ''], female: ['Female', ''] };
/** Many colours, or names of shapes, in a grid. */
function grid(name: string, title: string, options: readonly (readonly [label: string, colour: string | null])[], now: number, set: (i: number) => void, shown: boolean): HTMLElement {
  const wide = shown && options.length > 5 ? '' : ` in${options.length > 10 ? 6 : options.length === 8 ? 4 : 5}`;
  return h('fieldset', { cls: `tones${shown ? ' words' : ''}${wide}` }, h('legend', {}, title), h('div', {}, ...options.map(([label, colour], i) => {
    const pick = h('input', { type: 'radio', name, value: String(i), checked: i === now, ariaLabel: label, title: label });
    pick.onchange = () => set(i);
    const dot = h('span', {}, shown ? label : colour ? '' : label);
    if (colour) dot.style.background = colour;
    return h('label', {}, pick, dot);
  })));
}

const HAIR_TEXT: Record<(typeof HAIRS)[number], string> = {
  shaved: 'Shaved', buzz: 'Buzz cut', crop: 'Short', side: 'Side part', swept: 'Swept back', curly: 'Curly', mohawk: 'Mohawk', bun: 'Bun', ponytail: 'Ponytail', bob: 'Bob', long: 'Long', pixie: 'Pixie', dreads: 'Dreadlocks',
};
const EYE_TEXT: Readonly<Record<string, string>> = { upturned: 'Cat', downturned: 'Soft' };
const words = (list: readonly string[]): [string, null][] => list.map((w) => [EYE_TEXT[w] ?? w[0]!.toUpperCase() + w.slice(1), null]);

/** The pages of the character: what is chosen there, and what the camera looks at. */
export const PARTS = { body: ['Body', ''], hair: ['Hair', ''], face: ['Face', ''], clothes: ['Clothes', ''], gun: ['Guns', ''] } as const;
export type Part = keyof typeof PARTS;
let part: Part = 'body';
export const lookPart = (): Part => part;

/** Everything about the look. Saved at once. change is called after every choice. */
export function lookControls(change: () => void): HTMLElement[] {
  const look = loadLook();
  const set = <K extends keyof Look>(what: K) => (v: Look[K]): void => {
    look[what] = v;
    localStorage.setItem(LOOK, JSON.stringify(look));
    change();
  };
  const colours = (what: Choice, title: string, list: readonly Paint[]): HTMLElement => grid(what, title, list, look[what], set(what), false);
  const shapes = (what: Choice, title: string, list: [string, null][]): HTMLElement => grid(what, title, list, look[what], set(what), true);
  const pages: Record<Part, () => HTMLElement[]> = {
    body: () => [
      oneOf('body', 'Gender', Object.fromEntries(BODIES.map((b) => [b, BODY_TEXT[b]])) as typeof BODY_TEXT, look.body, (body) => {
        // Whoever has not chosen any hair yet gets what suits.
        if (look.hair === usualHair(look.body)) look.hair = usualHair(body);
        set('body')(body);
      }),
      grid('skin', 'Skin colour', SKINS.map((tone, i) => [`Skin tone ${i + 1} of ${SKINS.length}, from light to dark`, tone]), look.skin, set('skin'), false),
    ],
    hair: () => [shapes('hair', 'Hair style', HAIRS.map((s) => [HAIR_TEXT[s], null])), colours('hairColour', 'Hair colour', HAIR_COLOURS)],
    face: () => [shapes('eyes', 'Eyes', words(EYES)), colours('eyeColour', 'Eye colour', EYE_COLOURS), shapes('nose', 'Nose', words(NOSES)), shapes('mouth', 'Mouth', words(MOUTHS))],
    clothes: () => [colours('shirt', 'Shirt', SHIRTS), colours('shoes', 'Shoes', SHOES), colours('bands', 'Wristbands', BANDS)],
    gun: () => [colours('gun', 'Gun colour', GUN_COLOURS)],
  };
  const page = h('div', { cls: 'page' }, ...pages[part]());
  return [oneOf('part', 'What to change', PARTS, part, (p) => {
    part = p;
    page.replaceChildren(...pages[p]());
    page.scrollTop = 0;
  }), page];
}

const { points } = PRACTICE;
const KIND_TEXT: Record<Kind, readonly [string, string]> = {
  still: ['Standing', `Bots that stand still. ${points.kill} points each, ${points.head} more for a headshot.`],
  moving: ['Moving', `Bots that run left and right. ${points.kill + points.moving} points each, ${points.head} more for a headshot.`],
  both: ['Both', `Half of them move. ${points.kill} points each, ${points.moving} more if it moves, ${points.head} more for a headshot.`],
};
const TIME_TEXT = {
  timed: [`${PRACTICE.seconds} seconds`, 'The clock starts with your first shot. Your best score is kept.'],
  free: ['No limit', 'Shoot as long as you like, for finding your sensitivity.'],
} as const;
export interface PracticeChoice {
  kind: Kind;
  time: keyof typeof TIME_TEXT;
}
const PRACTICE_KIND = 'duel:practice';
const PRACTICE_TIME = 'duel:practice-time';
export const loadPractice = (): PracticeChoice => ({
  kind: KINDS.find((k) => k === localStorage.getItem(PRACTICE_KIND)) ?? 'still',
  time: localStorage.getItem(PRACTICE_TIME) === 'free' ? 'free' : 'timed',
});
/** Changes the choice itself, and keeps it for the next time. */
export const practiceControls = (choice: PracticeChoice): HTMLElement[] => [
  oneOf('kind', 'Bots', KIND_TEXT, choice.kind, (v) => localStorage.setItem(PRACTICE_KIND, (choice.kind = v))),
  oneOf('time', 'Time', TIME_TEXT, choice.time, (v) => localStorage.setItem(PRACTICE_TIME, (choice.time = v))),
];

const BEST = 'duel:best:';
export const loadBest = (kind: Kind): number => Number(localStorage.getItem(BEST + kind)) || 0;
/** Returns whether this is the best score so far. */
export function saveBest(kind: Kind, score: number): boolean {
  if (score <= loadBest(kind)) return false;
  localStorage.setItem(BEST + kind, String(score));
  return true;
}

const CALM = 'duel:calm';
export const loadCalm = (): boolean =>
  (localStorage.getItem(CALM) ?? String(matchMedia('(prefers-reduced-motion: reduce)').matches)) === 'true';

export function calmControl(get: () => boolean, set: (v: boolean) => void): HTMLElement {
  const box = h('input', { id: 'calm', type: 'checkbox', checked: get() });
  box.onchange = () => {
    set(box.checked);
    localStorage.setItem(CALM, String(box.checked));
  };
  return h('label', { htmlFor: 'calm', cls: 'check' }, box, 'Reduce shake and flash');
}

const LEVEL = 'duel:quality';
const LEVELS = Object.keys(QUALITY) as Quality[];
/** null until the player chooses: then the graphics chip decides. */
export const loadQuality = (): Quality | null => LEVELS.find((q) => q === localStorage.getItem(LEVEL)) ?? null;
export function nextQuality(now: Quality): Quality {
  const next = LEVELS[(LEVELS.indexOf(now) + 1) % LEVELS.length]!;
  localStorage.setItem(LEVEL, next);
  return next;
}

export const qualityControl = (get: () => Quality, set: (v: Quality) => void): HTMLElement =>
  choice('quality', 'Graphics', { low: 'Low', medium: 'Medium', high: 'High' }, get(), (v) => {
    localStorage.setItem(LEVEL, v);
    set(v);
  });

function choice<T extends string>(id: string, title: string, names: Record<T, string>, now: T, set: (v: T) => void): HTMLElement {
  const pick = h('select', { id }, ...(Object.keys(names) as T[]).map((v) => h('option', { value: v, selected: v === now }, names[v])));
  pick.onchange = () => set(pick.value as T);
  return h('div', {}, h('label', { htmlFor: id }, title), pick);
}

/** The slider for a feel, the box for the exact number from another game. */
export function sensitivityControl(get: () => number, set: (v: number) => void): HTMLElement {
  const slider = h('input', { id: 'sens', type: 'range', min: '0.1', max: '6', step: '0.05', value: String(get()) });
  const exact = h('input', { id: 'sens-exact', type: 'number', min: '0.05', max: '10', step: '0.01', value: String(get()), ariaLabel: 'Exact mouse sensitivity' });
  const use = (raw: string): void => {
    const v = clamp(Number(raw) || VIEW.defaultSensitivity, 0.05, 10);
    set(v);
    localStorage.setItem(SENS, String(v));
  };
  slider.oninput = () => {
    use(slider.value);
    exact.value = slider.value;
  };
  exact.oninput = () => {
    if (!Number(exact.value)) return; // Still typing.
    use(exact.value);
    slider.value = exact.value;
  };
  return h('div', {}, h('label', { htmlFor: 'sens' }, 'Mouse sensitivity'), h('div', { cls: 'pair' }, slider, exact));
}

const VOLUME = 'duel:volume';
export const loadVolume = (): number => {
  const saved = localStorage.getItem(VOLUME);
  return saved === null ? SOUND.defaultVolume : clamp(Number(saved) || 0, 0, 1);
};
/** tryIt is called when the slider is let go, to hear the new level. */
export function volumeControl(get: () => number, set: (v: number) => void, tryIt: () => void): HTMLElement {
  const label = h('label', { htmlFor: 'volume' });
  const text = (): void => {
    label.textContent = `Volume: ${Math.round(get() * 100)}%`;
  };
  const slider = h('input', { id: 'volume', type: 'range', min: '0', max: '1', step: '0.05', value: String(get()) });
  slider.oninput = () => {
    set(Number(slider.value));
    localStorage.setItem(VOLUME, slider.value);
    text();
  };
  slider.onchange = tryIt;
  text();
  return h('div', {}, label, slider);
}

const OUTPUT = 'duel:output';
export const loadOutput = (): Output => (localStorage.getItem(OUTPUT) === 'speakers' ? 'speakers' : 'headphones');
export const outputControl = (now: Output, set: (v: Output) => void): HTMLElement =>
  choice('output', 'Sound for', { headphones: 'Headphones (3D)', speakers: 'Speakers' }, now, (v) => {
    localStorage.setItem(OUTPUT, v);
    set(v);
  });

const TOUCH_SENS = 'duel:touch';
export const loadTouch = (): number => clamp(Number(localStorage.getItem(TOUCH_SENS)) || 1, TOUCH.speed.min, TOUCH.speed.max);
/** On a phone, instead of the mouse sensitivity. */
export function touchControl(get: () => number, set: (v: number) => void): HTMLElement {
  const label = h('label', { htmlFor: 'touch-speed' });
  const text = (): void => {
    label.textContent = `Turning speed: ${Math.round(get() * 100)}%`;
  };
  const slider = h('input', { id: 'touch-speed', type: 'range', min: String(TOUCH.speed.min), max: String(TOUCH.speed.max), step: '0.05', value: String(get()) });
  slider.oninput = () => {
    set(Number(slider.value));
    localStorage.setItem(TOUCH_SENS, slider.value);
    text();
  };
  text();
  return h('div', {}, label, slider);
}

const CROSSHAIR = 'duel:crosshair';
const COLOURS = { green: 'Green', cyan: 'Cyan', yellow: 'Yellow', white: 'White' } as const;
type Colour = keyof typeof COLOURS;
export function applyCrosshair(): Colour {
  const saved = localStorage.getItem(CROSSHAIR) as Colour | null;
  const colour = saved && saved in COLOURS ? saved : 'green';
  document.documentElement.dataset.crosshair = colour;
  return colour;
}
export const crosshairControl = (): HTMLElement =>
  choice('crosshair-colour', 'Crosshair', COLOURS, applyCrosshair(), (v) => {
    localStorage.setItem(CROSSHAIR, v);
    applyCrosshair();
  });
