import { SCOPE, TOUCH } from '../../shared/config.ts';
import { BTN } from '../../shared/movement.ts';
import type { Keyboard } from './keyboard.ts';
import type { Mouse } from './mouse.ts';
import { byId, h } from '../ui/dom.ts';
import { icon, type Icon } from '../ui/icons.ts';

/** Whether this device is played with the fingers. */
export const isTouch = (): boolean => matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;

interface Finger {
  /** What this finger does: the left thumb moves, everything else turns the view. */
  kind: 'stick' | 'turn';
  x: number;
  y: number;
}

/**
 * Two thumbs instead of mouse and keyboard. The left half of the screen is a stick that appears under the thumb.
 * Dragging anywhere else turns the view, also from the fire button, so aiming and shooting take one thumb.
 */
export class Touch {
  /** Playing. The same as a captured mouse. */
  on = false;
  speed = 1;
  readonly root = h('div', { id: 'touch', hidden: true });
  private readonly stick = h('div', { cls: 'stick', hidden: true }, h('i', {}));
  private readonly fingers = new Map<number, Finger>();
  private readonly use: HTMLButtonElement;
  private readonly drop: HTMLButtonElement;
  private readonly toss: HTMLButtonElement;
  private readonly shop: HTMLButtonElement;
  private readonly crouch: HTMLButtonElement;
  private readonly aim: HTMLButtonElement;
  private readonly table: HTMLButtonElement;
  private tableOn = false;
  /** Something to throw is in the hand. Then the aim button throws it gently, and never stays down. */
  private nade = false;
  /** When the thumb last left the stick, and whether the next push forward is a sprint. */
  private stickLeft = -1e9;
  private twice = false;
  private readonly keyboard: Keyboard;
  private readonly mouse: Mouse;
  private readonly onChange: () => void;
  /** Two fingers, from above: how many times further away they want to look. */
  onPinch: (by: number) => void = () => undefined;
  /** While we look through a scope there are two buttons for it, in the place of others. */
  private scoped = false;

  constructor(keyboard: Keyboard, mouse: Mouse, onChange: () => void) {
    this.keyboard = keyboard;
    this.mouse = mouse;
    this.onChange = onChange;
    this.use = this.button('use', 'bomb', 'Hold to plant or defuse', BTN.use);
    this.use.append(icon('hand'));
    this.toss = this.button('toss', 'toss', 'Drop your gun', BTN.toss, true);
    this.shop = h('button', { cls: 'shop', ariaLabel: 'Shop' }, icon('cart'));
    this.shop.onpointerup = () => keyboard.onShop();
    this.drop = this.button('drop', 'drop', 'Drop the bomb', BTN.drop, true);
    this.crouch = this.toggle('crouch', 'crouch', 'Crouch', BTN.crouch);
    this.aim = this.aimButton();
    const menu = h('button', { cls: 'menu', ariaLabel: 'Pause menu' }, icon('menu'));
    // Not onclick: the touches in here are kept from the browser, so it never makes a click of them.
    menu.onpointerup = () => this.stop();
    const table = h('button', { cls: 'scores', ariaLabel: 'Table of players' }, icon('person'));
    // One tap opens it and the next one closes it: a thumb that has to stay there cannot play.
    table.onpointerdown = (e) => {
      e.preventDefault();
      keyboard.onTable(!this.tableOn);
    };
    this.table = table;
    this.root.append(this.stick, this.fire('fire'), this.fire('fire left'), this.aim, this.button('jump', 'jump', 'Jump', BTN.jump, true),
      this.crouch, this.button('reload', 'reload', 'Reload', BTN.reload, true), this.use, this.drop, this.toss, menu, table, this.shop,
      this.zoom('in', 1), this.zoom('out', -1));
    document.body.append(this.root);
    // The weapon list at the bottom of the screen: a tap takes that weapon.
    const slots = [BTN.slot1, BTN.slot2, BTN.slot3, BTN.slot4, BTN.slot5];
    byId<HTMLElement>('arms').addEventListener('pointerdown', (e) => {
      const slot = [...byId<HTMLElement>('arms').children].findIndex((row) => row.contains(e.target as Node));
      if (slot >= 0) keyboard.tap(slots[slot]!);
    });
    // Only here, and not passive: the page must not scroll, zoom or open a menu during play.
    for (const t of ['touchstart', 'touchmove', 'contextmenu', 'gesturestart'] as const) this.root.addEventListener(t, (e) => e.preventDefault(), { passive: false });
    this.root.addEventListener('pointerdown', (e) => this.down(e));
    this.root.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel'] as const) this.root.addEventListener(t, (e) => this.up(e));
    document.addEventListener('visibilitychange', () => document.hidden && this.stop());
  }

  /** From a tap: also asks for the whole screen, where the browser can do that. */
  start(): void {
    this.on = true;
    this.root.hidden = false;
    void document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
      .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
      .catch(() => undefined);
    this.onChange();
  }

  stop(): void {
    if (!this.on) return;
    this.on = false;
    this.root.hidden = true;
    this.fingers.clear();
    this.stick.hidden = true;
    this.keyboard.extra = 0;
    for (const b of [this.crouch, this.aim]) b.classList.remove('on');
    this.onChange();
  }

  /** Most of these buttons are there only when they can do something. alive: stances end with a life. */
  update({ use, drop, toss, shop, alive, nade, table, scoped }:
  { use: 'bomb' | 'gun' | null; drop: boolean; toss: boolean; shop: boolean; alive: boolean; nade: boolean; table: boolean; scoped: boolean }): void {
    if (scoped !== this.scoped) this.root.classList.toggle('scoped', (this.scoped = scoped));
    if (table !== this.tableOn) this.table.classList.toggle('on', (this.tableOn = table));
    if (nade !== this.nade) {
      this.nade = nade;
      this.root.classList.toggle('nade', nade);
      // Aiming with the gun must not pull a pin.
      if (this.aim.classList.contains('on')) this.set(this.aim, BTN.aim, false);
    }
    this.stick.classList.toggle('fast', this.keyboard.sprinting);
    if (this.use.hidden === (use !== null)) {
      this.use.hidden = use === null;
      if (use === null) this.hold(BTN.use, false);
    }
    this.use.classList.toggle('gun', use === 'gun');
    this.drop.hidden = !drop;
    this.toss.hidden = !toss;
    this.shop.hidden = !shop;
    this.root.classList.toggle('watching', !alive);
    if (alive) return;
    for (const [b, bit] of [[this.crouch, BTN.crouch], [this.aim, BTN.aim]] as const) if (b.classList.contains('on')) this.set(b, bit, false);
  }

  // ---- Buttons

  private hold(bits: number, on: boolean): void {
    if (on) this.keyboard.press(bits);
    else this.keyboard.extra &= ~bits;
  }

  private set(b: HTMLElement, bits: number, on: boolean): void {
    b.classList.toggle('on', on);
    this.hold(bits, on);
  }

  private make(cls: string, picture: Icon, title: string): HTMLButtonElement {
    return h('button', { cls, type: 'button', ariaLabel: title }, icon(picture));
  }

  /** Held as long as the finger stays, or pressed once. */
  private button(cls: string, picture: Icon, title: string, bits: number, once = false): HTMLButtonElement {
    const b = this.make(cls, picture, title);
    b.addEventListener('pointerdown', (e) => {
      b.setPointerCapture(e.pointerId);
      b.classList.add('on');
      if (once) this.keyboard.tap(bits);
      else this.hold(bits, true);
    });
    for (const t of ['pointerup', 'pointercancel'] as const) b.addEventListener(t, () => {
      b.classList.remove('on');
      if (!once) this.hold(bits, false);
    });
    return b;
  }

  private toggle(cls: string, picture: Icon, title: string, bits: number): HTMLButtonElement {
    const b = this.make(cls, picture, title);
    b.addEventListener('pointerdown', () => this.set(b, bits, !b.classList.contains('on')));
    return b;
  }

  /** One step with every tap, and one after the other while the finger stays. */
  private zoom(way: 'in' | 'out', step: number): HTMLButtonElement {
    const b = h('button', { cls: `zoom ${way}`, type: 'button', ariaLabel: way === 'in' ? 'Scope: closer' : 'Scope: wider' }, way === 'in' ? '+' : '−');
    let timer = 0;
    const turn = (wait: number): void => {
      if (!this.scoped) return;
      this.keyboard.onScope(step);
      timer = window.setTimeout(() => turn(SCOPE.holdMs.next), wait);
    };
    b.addEventListener('pointerdown', (e) => {
      b.setPointerCapture(e.pointerId);
      b.classList.add('on');
      turn(SCOPE.holdMs.first);
    });
    for (const t of ['pointerup', 'pointercancel'] as const) b.addEventListener(t, () => {
      b.classList.remove('on');
      clearTimeout(timer);
    });
    return b;
  }

  private fire(cls: string): HTMLButtonElement {
    return this.button(cls, 'bullseye', 'Fire', BTN.fire);
  }

  /** A tap keeps the gun at the eye until the next one. A longer touch lasts as long as the finger stays. */
  private aimButton(): HTMLButtonElement {
    const b = this.make('aim', 'scope', 'Aim');
    let since = 0;
    let was = false;
    b.addEventListener('pointerdown', (e) => {
      b.setPointerCapture(e.pointerId);
      since = e.timeStamp;
      was = b.classList.contains('on');
      this.set(b, BTN.aim, true);
    });
    for (const t of ['pointerup', 'pointercancel'] as const) b.addEventListener(t, (e) => {
      if (was || this.nade || e.timeStamp - since > TOUCH.aimTapMs) this.set(b, BTN.aim, false);
    });
    return b;
  }

  // ---- Stick and view

  private down(e: PointerEvent): void {
    const { clientX: x, clientY: y, target } = e;
    const button = (target as Element).closest('button');
    // Fire and aim also turn the view while they are held.
    if (button && !button.matches('.fire, .aim')) return;
    const free = ![...this.fingers.values()].some((f) => f.kind === 'stick');
    const kind = !button && free && x < innerWidth * 0.42 && y > innerHeight * 0.25 ? 'stick' : 'turn';
    this.fingers.set(e.pointerId, { kind, x, y });
    if (kind !== 'stick') return;
    this.twice = e.timeStamp - this.stickLeft < TOUCH.sprintTapMs;
    this.stick.hidden = false;
    this.stick.style.transform = `translate(${x}px, ${y}px)`;
    this.push(0, 0);
  }

  private move(e: PointerEvent): void {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    if (f.kind === 'stick') return this.push(e.clientX - f.x, e.clientY - f.y);
    const others = [...this.fingers].filter(([id, o]) => id !== e.pointerId && o.kind === 'turn').map(([, o]) => o);
    const other = others[0];
    if (other && this.mouse.over) {
      // Two fingers from above: how far they are apart is how close we look.
      const gap = (x: number, y: number): number => Math.max(20, Math.hypot(x - other.x, y - other.y));
      this.onPinch(gap(f.x, f.y) / gap(e.clientX, e.clientY));
      f.x = e.clientX;
      f.y = e.clientY;
      return;
    }
    const k = TOUCH.turn * this.speed;
    this.mouse.turn((e.clientX - f.x) * k, (e.clientY - f.y) * k);
    f.x = e.clientX;
    f.y = e.clientY;
  }

  private up(e: PointerEvent): void {
    const f = this.fingers.get(e.pointerId);
    this.fingers.delete(e.pointerId);
    if (f?.kind !== 'stick') return;
    this.stick.hidden = true;
    this.stickLeft = e.timeStamp;
    this.push(0, 0);
  }

  /** The game knows eight directions and two speeds, the same as with a keyboard. */
  private push(dx: number, dy: number): void {
    const far = Math.hypot(dx, dy) / TOUCH.stickPx;
    const shown = Math.min(1, far) / Math.max(far, 0.001);
    (this.stick.firstElementChild as HTMLElement).style.transform = `translate(${dx * shown}px, ${dy * shown}px)`;
    const { forward, back, left, right, walk } = BTN;
    let bits = 0;
    if (far > TOUCH.stickDead) {
      // From straight ahead, clockwise, in eighths of a turn.
      const way = Math.round((Math.atan2(dx, -dy) / Math.PI) * 4 + 8) % 8;
      bits = [forward, forward | right, right, back | right, back, back | left, left, forward | left][way]!;
      if (far < TOUCH.stickWalk) bits |= walk;
      // The second push forward in a row is a sprint, for as long as the thumb stays.
      else if (this.twice && bits & forward) {
        this.keyboard.sprinting = true;
        this.twice = false;
      }
    }
    this.keyboard.extra = (this.keyboard.extra & ~(forward | back | left | right | walk)) | bits;
  }
}
