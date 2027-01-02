import { BTN } from '../../shared/movement.ts';

/** What a key can do, in the order of the settings page. */
export const ACTIONS = {
  forward: ['Move forward', BTN.forward, 'KeyW'],
  back: ['Move back', BTN.back, 'KeyS'],
  left: ['Move left', BTN.left, 'KeyA'],
  right: ['Move right', BTN.right, 'KeyD'],
  fire: ['Fire', BTN.fire, 'Mouse0'],
  aim: ['Aim on and off', BTN.aim, 'Mouse2'],
  reload: ['Reload', BTN.reload, 'KeyR'],
  jump: ['Jump', BTN.jump, 'Space'],
  crouch: ['Crouch', BTN.crouch, 'ShiftLeft'],
  walk: ['Walk silently', BTN.walk, 'KeyC'],
  slot1: ['Big gun', BTN.slot1, 'Digit1'],
  slot2: ['Pistol', BTN.slot2, 'Digit2'],
  slot3: ['Knife', BTN.slot3, 'Digit3'],
  slot4: ['Grenade', BTN.slot4, 'Digit4'],
  slot5: ['Flashbang', BTN.slot5, 'Digit5'],
  use: ['Plant, defuse or swap guns', BTN.use, 'KeyE'],
  toss: ['Drop your gun', BTN.toss, 'KeyG'],
  drop: ['Drop the bomb', BTN.drop, 'KeyX'],
  /** Not buttons of the soldier: they only change our own screen. */
  closer: ['Scope: closer', 0, 'WheelUp'],
  wider: ['Scope: wider', 0, 'WheelDown'],
  shop: ['Shop', 0, 'KeyB'],
  map: ['Large map', 0, 'KeyM'],
  table: ['Show the players', 0, 'Tab'],
} as const;
export type Action = keyof typeof ACTIONS;
export const ACTION_LIST = Object.keys(ACTIONS) as Action[];
/** The key of every action. Mouse buttons are called Mouse0 to Mouse4, the wheel WheelUp and WheelDown. */
export type Keys = Record<Action, string>;

/** These also work, unless the player has given them something else to do. */
const SPARE: Record<string, Action> = { ArrowUp: 'forward', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right', ShiftRight: 'crouch' };

/** Actions that keys saved before December 2026 do not know, and keys for them when their normal one is already taken. */
const NEWER: readonly Action[] = ['aim', 'slot3', 'slot4', 'slot5', 'use', 'drop', 'toss', 'shop', 'map', 'table', 'closer', 'wider'];
const FREE = ['Mouse1', 'KeyQ', 'KeyE', 'KeyF', 'KeyV', 'KeyX', 'KeyZ', 'KeyG', 'KeyT', 'KeyH', 'KeyB', 'KeyN', 'Mouse3', 'Mouse4'] as const;

const STORE = 'duel:keys';
/** Saved with the keys. Before 2, crouching was on C and walking silently on Shift. */
const VERSION = 2;
export const defaultKeys = (): Keys => Object.fromEntries(ACTION_LIST.map((a) => [a, ACTIONS[a][2]])) as Keys;

/** Why a key cannot be used, or null when it can. */
export function refused(code: string): string | null {
  if (/^(Control|Meta|Alt)/.test(code)) return 'Ctrl, Alt and the Windows key cannot be used: with W, for example, Ctrl closes the browser tab.';
  if (/^(Escape|F\d+|PrintScreen|)$/.test(code)) return 'This key belongs to the browser or the game.';
  return null;
}

/** Every action keeps exactly one key of its own. Saved keys stay when the game has learned new actions since. */
export function readKeys(saved: string | null): Keys {
  const keys = defaultKeys();
  let from: unknown = null;
  try {
    from = JSON.parse(saved ?? 'null');
  } catch {
    // Not ours.
  }
  if (typeof from !== 'object' || from === null) return keys;
  for (const a of ACTION_LIST) {
    const code = (from as Record<string, unknown>)[a];
    if (typeof code === 'string' && code.length < 24 && !refused(code)) keys[a] = code;
  }
  // Whoever never changed these two gets the new ones. Somebody who wants the old ones back can choose them again.
  const { version } = from as { version?: unknown };
  if (!(typeof version === 'number' && version >= VERSION) && keys.crouch === 'KeyC' && keys.walk === 'ShiftLeft') [keys.crouch, keys.walk] = ['ShiftLeft', 'KeyC'];
  for (const a of NEWER) {
    if (a in from) continue;
    const taken = (code: string): boolean => ACTION_LIST.some((o) => o !== a && keys[o] === code);
    if (taken(keys[a])) keys[a] = FREE.find((code) => !taken(code)) ?? keys[a];
  }
  return new Set(Object.values(keys)).size === ACTION_LIST.length ? keys : defaultKeys();
}

export const keysText = (keys: Keys): string => JSON.stringify({ ...keys, version: VERSION });
export const loadKeys = (): Keys => readKeys(localStorage.getItem(STORE));
export const saveKeys = (keys: Keys): void => localStorage.setItem(STORE, keysText(keys));

/** Gives an action a new key. An action that had this key gets the old one. Returns that action. */
export function changeKey(keys: Keys, action: Action, code: string): Action | null {
  const other = ACTION_LIST.find((a) => a !== action && keys[a] === code) ?? null;
  if (other) keys[other] = keys[action];
  keys[action] = code;
  return other;
}

/** The buttons behind every key. */
export function buttonsByCode(keys: Keys): Map<string, number> {
  const map = new Map(Object.entries(SPARE).map(([code, a]) => [code, ACTIONS[a][1] as number]));
  for (const a of ACTION_LIST) map.set(keys[a], ACTIONS[a][1]);
  return map;
}

/** What is printed on the keys of this keyboard. Only some browsers can say. */
let layout: { get(code: string): string | undefined } | null = null;
export async function readLayout(): Promise<void> {
  try {
    layout = (await (navigator as unknown as { keyboard?: { getLayoutMap(): Promise<Map<string, string>> } }).keyboard?.getLayoutMap()) ?? null;
  } catch {
    // The names of an English keyboard are used.
  }
}

const NAMES: Record<string, string> = {
  Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse back', Mouse4: 'Mouse forward',
  WheelUp: 'Wheel up', WheelDown: 'Wheel down', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', CapsLock: 'Caps Lock',
};
export function keyName(code: string): string {
  if (NAMES[code]) return NAMES[code];
  const printed = /^(Key|Digit|Minus|Equal|Bracket|Semicolon|Quote|Comma|Period|Slash|Backslash|Backquote|Intl)/.test(code) ? layout?.get(code) : undefined;
  if (printed) return printed.toUpperCase();
  return code.replace(/^Key|^Digit/, '').replace(/^Numpad(?=.)/, 'Numpad ').replace(/([a-z])([A-Z])/g, '$1 $2');
}
