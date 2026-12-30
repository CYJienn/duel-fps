import { buttonsByCode, loadKeys, saveKeys, type Keys } from './keys.ts';

const wheelCode = (e: WheelEvent): string => (e.deltaY < 0 ? 'WheelUp' : 'WheelDown');

/** Keys and mouse buttons of the player. Which key does what comes from the settings. */
export class Keyboard {
  keys: Keys = loadKeys();
  private byCode = buttonsByCode(this.keys);
  private held = new Set<string>();
  /** Pressed since the last step. A click shorter than 1/60 s must still fire. */
  private tapped = 0;
  /** Buttons that are held on a touch screen. */
  extra = 0;
  /** Set by the game: keys count only while the mouse is captured. */
  active = false;
  /** Called when the large map is wanted, and when the table of players should appear or go away. */
  onMap: () => void = () => undefined;
  onTable: (show: boolean) => void = () => undefined;

  constructor() {
    addEventListener('keydown', (e) => {
      if (e.code === 'Tab' && this.active) {
        e.preventDefault();
        if (!e.repeat) this.onTable(true);
      } else if (e.code === this.keys.map && this.active && !e.repeat) this.onMap();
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
    if (!this.active || button === undefined) return false;
    e.preventDefault();
    this.held.add(code);
    if (!repeat) this.tapped |= button;
    return true;
  }

  /** Used from now on, and kept for the next visit. */
  use(keys: Keys): void {
    this.keys = { ...keys };
    this.byCode = buttonsByCode(keys);
    this.clear();
    saveKeys(keys);
  }

  clear(): void {
    this.held.clear();
    this.tapped = 0;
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
    return b;
  }
}
