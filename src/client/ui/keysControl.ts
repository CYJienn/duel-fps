import type { Keyboard } from '../input/keyboard.ts';
import { ACTION_LIST, ACTIONS, changeKey, defaultKeys, keyName, refused, type Action, type Keys } from '../input/keys.ts';
import { h } from './dom.ts';

const lineText = (k: Keys): string => {
  const n = (a: Action): string => keyName(k[a]);
  return `${[k.forward, k.left, k.back, k.right].map(keyName).join(' ')} move · ${n('forward')} twice sprint · ${n('walk')} walk · ${n('crouch')} crouch · ${n('jump')} jump · ${
    n('fire')} fire · ${n('aim')} aim · ${n('closer')} and ${n('wider')} scope · ${n('reload')} reload · ${n('slot1')} big gun · ${n('slot2')} pistol · ${n('slot3')} knife · ${n('slot4')} grenade · ${n('slot5')} flashbang · ${n('shop')} shop · ${n('toss')} drop gun · ${n('table')} players`;
};
/** All keys in one line. It follows every change. */
export const keysLine = (keys: Keys): HTMLElement => h('p', { cls: 'keys keyline' }, lineText(keys));

const swallow = (e: Event): void => {
  e.preventDefault();
  e.stopPropagation();
};
/** The rest of a click that chose a key must not press a button, open a menu or leave the page. */
function swallowClick(): void {
  const types = ['mouseup', 'click', 'auxclick', 'contextmenu'] as const;
  for (const t of types) addEventListener(t, swallow, true);
  const end = (): void => {
    removeEventListener('mouseup', end, true);
    setTimeout(() => types.forEach((t) => removeEventListener(t, swallow, true)), 60);
  };
  addEventListener('mouseup', end, true);
}

/** One button for every action. Click it, then press the new key. */
export function keysControl(keyboard: Keyboard, open: boolean): HTMLElement {
  const say = h('p', { cls: 'about', role: 'status' });
  const buttons = new Map<Action, HTMLButtonElement>();
  let stop: (() => void) | null = null;

  const draw = (): void => {
    stop?.();
    stop = null;
    for (const [a, b] of buttons) {
      b.textContent = keyName(keyboard.keys[a]);
      b.ariaLabel = `${ACTIONS[a][0]}: ${b.textContent}`;
      b.classList.remove('waiting');
    }
    for (const line of document.querySelectorAll('.keyline')) line.textContent = lineText(keyboard.keys);
  };
  const use = (keys: Keys, text: string): void => {
    keyboard.use(keys);
    draw();
    say.textContent = text;
  };

  const listen = (action: Action, button: HTMLButtonElement): void => {
    draw();
    button.textContent = 'Press a key';
    button.classList.add('waiting');
    say.textContent = `New key for "${ACTIONS[action][0]}": press a key, click a mouse button here, or turn the wheel. Esc cancels.`;
    const done = new AbortController();
    stop = () => done.abort();
    const got = (e: Event, code: string): void => {
      // The screen was replaced while we waited.
      if (!button.isConnected) return stop?.();
      // A click somewhere else is meant for what is there.
      if (e.type === 'mousedown' && e.target !== button) {
        say.textContent = '';
        return draw();
      }
      swallow(e);
      if (code === 'Escape') {
        say.textContent = '';
        return draw();
      }
      const why = refused(code);
      if (why) {
        say.textContent = why;
        return;
      }
      if (e.type === 'mousedown') swallowClick();
      const keys = { ...keyboard.keys };
      const other = changeKey(keys, action, code);
      use(keys, other ? `Saved. "${ACTIONS[other][0]}" now uses ${keyName(keys[other])}.` : 'Saved.');
    };
    const on = { capture: true, signal: done.signal } as const;
    addEventListener('keydown', (e) => got(e, e.code), on);
    addEventListener('mousedown', (e) => got(e, `Mouse${e.button}`), on);
    addEventListener('wheel', (e) => e.deltaY !== 0 && got(e, e.deltaY < 0 ? 'WheelUp' : 'WheelDown'), { ...on, passive: false });
  };

  const rows = ACTION_LIST.map((a) => {
    const button = h('button', { cls: 'key', type: 'button' });
    button.onclick = () => listen(a, button);
    buttons.set(a, button);
    return h('div', { cls: 'keyrow' }, h('span', {}, ACTIONS[a][0]), button);
  });
  // Windows opens a window about Sticky Keys when somebody presses Shift five times in a row, and that ends the game for a moment.
  const sticky = /Windows/.test(navigator.userAgent) && h('p', { cls: 'about' }, 'If Windows asks about Sticky Keys when you press Shift often: switch it off in the Windows settings under Accessibility, Keyboard.');
  const reset = h('button', { cls: 'link', type: 'button', onclick: () => use(defaultKeys(), 'These are the normal keys again.') }, 'Reset keys');
  draw();
  return h('details', { cls: 'keyset', open }, h('summary', {}, 'Keys'), h('div', { cls: 'keylist' }, ...rows), say, sticky, reset);
}
