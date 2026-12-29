import { BOT_LEVELS, PRACTICE, QUALITY, SOUND, VIEW, type BotLevel, type Quality } from '../../shared/config.ts';
import { clamp } from '../../shared/math.ts';
import type { Output } from '../audio/engine.ts';
import { KINDS, type Kind } from '../practice/targets.ts';
import { h } from './dom.ts';

const SENS = 'duel:sensitivity';
const NAME = 'duel:name';

export const loadSensitivity = (): number =>
  clamp(Number(localStorage.getItem(SENS)) || VIEW.defaultSensitivity, 0.05, 10);
export const loadName = (): string => localStorage.getItem(NAME) ?? '';
export const saveName = (name: string): void => localStorage.setItem(NAME, name);

const BOT_LEVEL = 'duel:bot';
export const loadBotLevel = (): BotLevel => BOT_LEVELS.find((l) => l === localStorage.getItem(BOT_LEVEL)) ?? 'easy';

const BOT_TEXT: Record<BotLevel, readonly [string, string]> = {
  easy: ['Easy', 'Slow to react and misses a lot. For learning the map and the guns.'],
  medium: ['Medium', 'Notices you quickly, but often shoots too early.'],
  hard: ['Hard', 'Stops before it shoots, listens for your steps and hides to reload.'],
  expert: ['Expert', 'Fast, goes for the head and hears every loud step.'],
};

/** A row of buttons of which one is chosen, with a line about that one. */
function oneOf<T extends string>(name: string, title: string, texts: Record<T, readonly [string, string]>, now: T, set: (v: T) => void): HTMLElement {
  const about = h('p', { cls: 'about' }, texts[now][1]);
  const options = (Object.keys(texts) as T[]).map((value) => {
    const pick = h('input', { type: 'radio', name, value, checked: value === now });
    pick.onchange = () => {
      about.textContent = texts[value][1];
      set(value);
    };
    return h('label', {}, pick, h('span', {}, texts[value][0]));
  });
  return h('fieldset', { cls: 'levels' }, h('legend', {}, title), h('div', {}, ...options), about);
}

export const botControl = (now: BotLevel, set: (level: BotLevel) => void): HTMLElement =>
  oneOf('bot', 'Bot level', BOT_TEXT, now, (level) => {
    localStorage.setItem(BOT_LEVEL, level);
    set(level);
  });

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
