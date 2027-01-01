import { DOUBLE_TAP_MS } from '../../shared/config.ts';
import { BTN } from '../../shared/movement.ts';
import { buttonsByCode, loadKeys, saveKeys, type Keys } from './keys.ts';

const wheelCode = (e: WheelEvent): string => (e.deltaY < 0 ? 'WheelUp' : 'WheelDown');
/** How many clicks of a wheel this is. A touchpad sends many small parts of one. */
const clicks = (e: Event): number => (e instanceof WheelEvent ? Math.min(1, Math.abs(e.deltaY) * (e.deltaMode === 0 ? 1 : 34) / 100) : 1);

/** The arrows always work as well, unless the player has given them another job. */
const ARROWS = [['ArrowUp', BTN.forward], ['ArrowDown', BTN.back], ['ArrowLeft', BTN.left], ['ArrowRight', BTN.right]] as const;
/** So do + and - for the scope: a touchpad has no wheel to turn. */
const SIGNS: Readonly<Record<string, number>> = { Equal: 1, NumpadAdd: 1, Minus: -1, NumpadSubtract: -1 };
const withSpare = (keys: Keys): Map<string, number> => new Map([...ARROWS, ...Object.keys(SIGNS).map((code) => [code, 0] as const), ...buttonsByCode(keys)]);

/** A sprint ends with any of these. */
const STOPS = BTN.back | BTN.walk | BTN.crouch | BTN.fire | BTN.aim | BTN.use;

/** Keys and mouse buttons of the player. Which key does what comes from the settings. */
export class Keyboard {
  keys: Keys = loadKeys();
  private byCode = withSpare(this.keys);
  private held = new Set<string>();
  /** Pressed since the last step. A click shorter than 1/60 s must still fire. */
  private tapped = 0;
  /** The forward key was pressed twice and has stayed down since. */
  sprinting = false;
  private forwardAt = -1e9;
  private tabled = false;
  /** Buttons that are held on a touch screen. */
  extra = 0;
  /** Set by the game: keys count only while the mouse is captured. */
  active = false;
  /** The shop is open: the mouse and the number keys belong to it. */
  shopping = false;
  /** Called when the shop is wanted or not any more, and with the number of a thing in it. */
  onShop: () => void = () => undefined;
  onPick: (n: number) => void = () => undefined;
  /** Called when the large map is wanted, and when the table of players should appear or go away. */
  onMap: () => void = () => undefined;
  onTable: (show: boolean) => void = () => undefined;
  /** The scope: 1 is one step closer, -1 one step wider. A key that is held goes on. */
  onScope: (steps: number) => void = () => undefined;

  constructor() {
    addEventListener('keydown', (e) => {
      // Also when it does nothing: the browser would jump to its next button and free the mouse.
      if (e.code === 'Tab' && this.active) e.preventDefault();
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (this.shopping && digit) {
        if (!e.repeat) this.onPick(Number(digit[1]));
        return;
      }
      this.down(e, e.code, e.repeat);
    });
    addEventListener('keyup', (e) => {
      this.up(e.code);
    });
    addEventListener('mousedown', (e) => this.down(e, `Mouse${e.button}`));
    addEventListener('mouseup', (e) => {
      // The side buttons would leave the page.
      if (this.active && e.button > 2) e.preventDefault();
      this.up(`Mouse${e.button}`);
    });
    addEventListener('wheel', (e) => {
      // A turn of the wheel is a tap. It cannot be held.
      if (e.deltaY !== 0 && this.down(e, wheelCode(e))) this.held.delete(wheelCode(e));
      // So the table comes with one turn and goes with the next.
    }, { passive: false });
    addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => this.clear());
  }

  private down(e: Event, code: string, repeat = false): boolean {
    const button = this.byCode.get(code);
    if (!this.active || button === undefined || (this.shopping && /^(Mouse|Wheel)/.test(code))) return false;
    e.preventDefault();
    this.held.add(code);
    const way = this.scopeWay(code);
    if (way) this.onScope(way * clicks(e));
    if (!repeat) {
      this.tapped |= button;
      if (code === this.keys.map) this.onMap();
      else if (code === this.keys.shop) this.onShop();
      else if (code === this.keys.table) this.table(!(this.tabled && /^Wheel/.test(code)));
      if (button === BTN.forward) {
        if (e.timeStamp - this.forwardAt < DOUBLE_TAP_MS) this.sprinting = true;
        this.forwardAt = e.timeStamp;
      }
    }
    return true;
  }

  private scopeWay(code: string): number {
    if (code === this.keys.closer) return 1;
    if (code === this.keys.wider) return -1;
    return Object.values(this.keys).includes(code) ? 0 : (SIGNS[code] ?? 0);
  }

  private up(code: string): void {
    this.held.delete(code);
    if (code === this.keys.table) this.table(false);
  }

  private table(show: boolean): void {
    this.tabled = show;
    this.onTable(show);
  }

  /** Used from now on, and kept for the next visit. */
  use(keys: Keys): void {
    this.keys = { ...keys };
    this.byCode = withSpare(keys);
    this.clear();
    saveKeys(keys);
  }

  clear(): void {
    this.held.clear();
    this.tapped = 0;
    this.sprinting = false;
    this.table(false);
  }

  /** From a touch screen: held until extra loses these buttons again, or pressed once. */
  press(buttons: number): void {
    this.extra |= buttons;
    this.tapped |= buttons;
  }

  tap(buttons: number): void {
    this.tapped |= buttons;
  }

  /** Buttons for one step. */
  take(): number {
    if (!this.active) return 0;
    let b = this.tapped | this.extra;
    this.tapped = 0;
    for (const code of this.held) b |= this.byCode.get(code) ?? 0;
    if (!(b & BTN.forward) || b & STOPS) this.sprinting = false;
    return this.sprinting ? b | BTN.sprint : b;
  }
}
