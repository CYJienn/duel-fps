import { BOT_LEVELS, QUALITY, SOUND, VIEW, type BotLevel, type Quality } from '../../shared/config.ts';
import { clamp } from '../../shared/math.ts';
import type { Output } from '../audio/engine.ts';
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

/** Four buttons of which one is chosen, with a line about that level. */
export function botControl(now: BotLevel, set: (level: BotLevel) => void): HTMLElement {
  const about = h('p', { cls: 'about' }, BOT_TEXT[now][1]);
  const options = BOT_LEVELS.map((level) => {
    const pick = h('input', { type: 'radio', name: 'bot', value: level, checked: level === now });
    pick.onchange = () => {
      localStorage.setItem(BOT_LEVEL, level);
      about.textContent = BOT_TEXT[level][1];
      set(level);
    };
    return h('label', {}, pick, h('span', {}, BOT_TEXT[level][0]));
  });
  return h('fieldset', { cls: 'levels' }, h('legend', {}, 'Bot level'), h('div', {}, ...options), about);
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
