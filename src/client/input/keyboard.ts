import { BTN } from '../../shared/movement.ts';

const KEYS: Record<string, number> = {
  KeyW: BTN.forward, KeyS: BTN.back, KeyA: BTN.left, KeyD: BTN.right,
  ArrowUp: BTN.forward, ArrowDown: BTN.back, ArrowLeft: BTN.left, ArrowRight: BTN.right,
  Space: BTN.jump, KeyC: BTN.crouch, ShiftLeft: BTN.walk, ShiftRight: BTN.walk,
  KeyR: BTN.reload, Digit1: BTN.slot1, Digit2: BTN.slot2,
};

export class Keyboard {
  private held = new Set<string>();
  private mouseHeld = false;
  /** Pressed since the last step. A click shorter than 1/60 s must still fire. */
  private tapped = 0;
  /** Set by the game: keys count only while the mouse is captured. */
  active = false;

  constructor() {
    addEventListener('keydown', (e) => {
      if (!this.active || !(e.code in KEYS)) return;
      e.preventDefault();
      this.held.add(e.code);
      if (!e.repeat) this.tapped |= KEYS[e.code]!;
    });
    addEventListener('mousedown', (e) => {
      if (!this.active || e.button !== 0) return;
      this.mouseHeld = true;
      this.tapped |= BTN.fire;
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseHeld = false;
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => this.clear());
  }

  clear(): void {
    this.held.clear();
    this.mouseHeld = false;
    this.tapped = 0;
  }

  /** Buttons for one step. */
  take(): number {
    if (!this.active) return 0;
    let b = this.tapped | (this.mouseHeld ? BTN.fire : 0);
    this.tapped = 0;
    for (const code of this.held) b |= KEYS[code]!;
    return b;
  }
}
