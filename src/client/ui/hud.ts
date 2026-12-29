import { COMBAT, FX, TICK_RATE, VIEW, WEAPONS } from '../../shared/config.ts';
import type { PlayerState } from '../../shared/player.ts';
import { ACTION, coneOf, recoilOffset } from '../../shared/weapons.ts';
import { byId } from './dom.ts';
import { roundText, type RoundView } from './roundText.ts';

const set = (el: HTMLElement, text: string): void => {
  if (el.textContent !== text) el.textContent = text;
};

export class Hud {
  private readonly board = byId<HTMLElement>('score');
  private readonly hp = byId<HTMLElement>('hp');
  private readonly armour = byId<HTMLElement>('armour');
  private readonly weapon = byId<HTMLElement>('weapon');
  private readonly ammo = byId<HTMLElement>('ammo');
  private readonly spare = byId<HTMLElement>('spare');
  private readonly clock = byId<HTMLElement>('clock');
  private readonly us = byId<HTMLElement>('us');
  private readonly them = byId<HTMLElement>('them');
  private readonly ourScore = byId<HTMLElement>('our-score');
  private readonly theirScore = byId<HTMLElement>('their-score');
  private readonly title = byId<HTMLElement>('banner');
  private readonly detail = byId<HTMLElement>('detail');
  private readonly enemy = byId<HTMLElement>('enemy');
  private readonly marker = byId<HTMLElement>('hitmarker');
  private readonly arrow = byId<HTMLElement>('hurt');
  private readonly red = byId<HTMLElement>('red');
  private readonly note = byId<HTMLElement>('note');
  private readonly crosshair = byId<HTMLElement>('crosshair');
  private readonly aim = byId<HTMLElement>('aim');
  private markerLeft = 0;
  private arrowLeft = 0;
  private arrowYaw = 0;
  private noteLeft = 0;

  hit(kind: 'body' | 'head' | 'kill'): void {
    this.marker.className = kind;
    this.markerLeft = kind === 'kill' ? FX.hitMarkerMs * 2.5 : FX.hitMarkerMs;
  }

  hurt(fromYaw: number, damage: number): void {
    this.arrowYaw = fromYaw;
    this.arrowLeft = FX.damageArrowMs;
    this.red.style.setProperty('--strength', String(Math.min(0.75, 0.25 + damage / 100)));
  }

  message(text: string, ms = 2200): void {
    set(this.note, text);
    this.noteLeft = ms;
  }

  round(v: RoundView, clock: string, revealed: boolean): void {
    const { title, detail } = roundText(v);
    set(this.title, title);
    set(this.detail, detail);
    set(this.clock, clock);
    this.board.classList.remove('wide');
    this.clock.classList.toggle('low', revealed || (v.phase === 'live' && v.ticksLeft <= 10 * TICK_RATE));
    set(this.us, 'You');
    set(this.them, v.opponent);
    set(this.ourScore, String(v.score[v.seat as 0 | 1]));
    set(this.theirScore, String(v.score[(1 - v.seat) as 0 | 1]));
  }

  /** Points and accuracy instead of the two scores. */
  practice(points: number, clock: string, low: boolean, hits: string): void {
    set(this.title, '');
    set(this.detail, '');
    set(this.clock, clock);
    this.board.classList.add('wide');
    this.clock.classList.toggle('low', low);
    set(this.us, 'Points');
    set(this.them, 'Hits');
    set(this.ourScore, String(points));
    set(this.theirScore, hits);
    this.enemy.hidden = true;
  }

  /** Marks the opponent through walls. at is in half screens from the centre. */
  reveal(at: { x: number; y: number } | null): void {
    this.enemy.hidden = !at;
    if (at) this.enemy.style.transform = `translate(${(at.x * innerWidth) / 2}px, ${(-at.y * innerHeight) / 2}px)`;
  }

  /** viewYaw is the mouse direction; the camera adds the share of recoil it shows. */
  update(p: PlayerState, viewYaw: number, frameMs: number, showAim: boolean): void {
    set(this.hp, String(p.hp));
    this.hp.classList.toggle('low', p.hp <= COMBAT.hp * 0.3);
    set(this.armour, String(p.armour));
    set(this.weapon, p.action === ACTION.reload ? 'Reloading' : WEAPONS[p.slot].name);
    set(this.ammo, String(p.mags[p.slot]));
    this.ammo.classList.toggle('low', p.mags[p.slot] <= WEAPONS[p.slot].magazine * 0.2);
    set(this.spare, `/ ${p.spare[p.slot]}`);

    this.markerLeft -= frameMs;
    this.marker.hidden = this.markerLeft <= 0;
    this.arrowLeft -= frameMs;
    this.arrow.hidden = this.arrowLeft <= 0;
    this.arrow.style.transform = `rotate(${viewYaw - this.arrowYaw}rad)`;
    this.arrow.style.opacity = this.red.style.opacity = String(Math.max(0, this.arrowLeft / FX.damageArrowMs));
    this.crosshair.hidden = p.hp <= 0;

    this.noteLeft -= frameMs;
    this.note.hidden = this.noteLeft <= 0;

    // F3: the circle is the real cone of the next bullet, centred where the spray pattern points.
    this.aim.hidden = !showAim || p.hp <= 0;
    if (this.aim.hidden) return;
    const perRadian = innerHeight / 2 / Math.tan((VIEW.fovVertical * Math.PI) / 360);
    const kick = recoilOffset(p);
    const x = kick.right * (1 - FX.cameraRecoil) * perRadian;
    const y = -kick.up * (1 - FX.cameraRecoil) * perRadian;
    const r = Math.min(innerHeight, Math.max(1.5, coneOf(p) * perRadian));
    Object.assign(this.aim.style, { width: `${r * 2}px`, height: `${r * 2}px`, transform: `translate(${x - r}px, ${y - r}px)` });
  }
}
