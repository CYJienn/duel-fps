import { DOUBLE_TAP_MS } from '../../shared/config.ts';
import { BTN } from '../../shared/movement.ts';
import { buttonsByCode, loadKeys, saveKeys, type Keys } from './keys.ts';

const wheelCode = (e: WheelEvent): string => (e.deltaY < 0 ? 'WheelUp' : 'WheelDown');

/** The arrows always work as well, unless the player has given them another job. */
const ARROWS = [['ArrowUp', BTN.forward], ['ArrowDown', BTN.back], ['ArrowLeft', BTN.left], ['ArrowRight', BTN.right]] as const;
const withArrows = (keys: Keys): Map<string, number> => new Map([...ARROWS, ...buttonsByCode(keys)]);

/** A sprint ends with any of these. */
const STOPS = BTN.back | BTN.walk | BTN.crouch | BTN.fire | BTN.aim | BTN.use;

/** Keys and mouse buttons of the player. Which key does what comes from the settings. */
export class Keyboard {
  keys: Keys = loadKeys();
  private byCode = withArrows(this.keys);
  private held = new Set<string>();
  /** Pressed since the last step. A click shorter than 1/60 s must still fire. */
  private tapped = 0;
  /** The forward key was pressed twice and has stayed down since. */
  sprinting = false;
  private forwardAt = -1e9;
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

  constructor() {
    addEventListener('keydown', (e) => {
      if (e.code === 'Tab' && this.active) {
        e.preventDefault();
        if (!e.repeat) this.onTable(true);
      } else if (e.code === this.keys.map && this.active && !e.repeat) this.onMap();
      else if (e.code === this.keys.shop && this.active && !e.repeat) this.onShop();
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (this.shopping && digit) {
        if (!e.repeat) this.onPick(Number(digit[1]));
        return;
      }
      this.down(e, e.code, e.repeat);
    });
    addEventListener('keyup', (e) => {
      if (e.code === 'Tab') this.onTable(false);
      this.held.delete(e.code);
    });
    addEventListener('mousedown', (e) => this.down(e, `Mouse${e.button}`));
    addEventListener('mouseup', (e) => {
      // The side buttons would leave the page.
      if (this.active && e.button > 2) e.preventDefault();
      this.held.delete(`Mouse${e.button}`);
    });
    addEventListener('wheel', (e) => {
      // A turn of the wheel is a tap. It cannot be held.
      if (e.deltaY !== 0 && this.down(e, wheelCode(e))) this.held.delete(wheelCode(e));
    }, { passive: false });
    addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => this.clear());
  }

  private down(e: Event, code: string, repeat = false): boolean {
    const button = this.byCode.get(code);
    if (!this.active || button === undefined || (this.shopping && /^(Mouse|Wheel)/.test(code))) return false;
    e.preventDefault();
    this.held.add(code);
    if (!repeat) {
      this.tapped |= button;
      if (button === BTN.forward) {
        if (e.timeStamp - this.forwardAt < DOUBLE_TAP_MS) this.sprinting = true;
        this.forwardAt = e.timeStamp;
      }
    }
    return true;
  }

  /** Used from now on, and kept for the next visit. */
  use(keys: Keys): void {
    this.keys = { ...keys };
    this.byCode = withArrows(keys);
    this.clear();
    saveKeys(keys);
  }

  clear(): void {
    this.held.clear();
    this.tapped = 0;
    this.sprinting = false;
    this.onTable(false);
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
