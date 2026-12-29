import { COMBAT, isGun, type Slot } from '../../shared/config.ts';
import { BTN } from '../../shared/movement.ts';
import { ACTION } from '../../shared/weapons.ts';

/**
 * The right mouse button. Holding it aims for as long as it is held. A short click keeps the gun at the eye
 * until the next click, a reload or another weapon. The rest of the game only knows "aim" or "do not aim".
 */
export class AimKey {
  private kept = false;
  private ending = false;
  /** Steps for which the button has been down. */
  private held = 0;
  private slot: Slot = 0;

  /** Turns the buttons of one step into what the player means. */
  read(buttons: number, me: { slot: Slot; action: number; hp: number } | null): number {
    if (!me) return buttons;
    if (me.slot !== this.slot || me.action !== ACTION.none || me.hp <= 0) this.kept = false;
    this.slot = me.slot;
    const down = (buttons & BTN.aim) !== 0;
    if (down) {
      if (this.held === 0) {
        this.ending = this.kept;
        this.kept = false;
      }
      this.held++;
    } else {
      if (this.held > 0 && this.held <= COMBAT.aimClickTicks && !this.ending) this.kept = isGun(me.slot) && me.action === ACTION.none;
      this.held = 0;
    }
    return down ? (this.ending ? buttons & ~BTN.aim : buttons) : this.kept ? buttons | BTN.aim : buttons;
  }

  reset(): void {
    this.kept = this.ending = false;
    this.held = 0;
  }
}
