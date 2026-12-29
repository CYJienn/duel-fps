import { COMBAT, FX, isGun, TICK_RATE, WEAPONS, type Slot } from '../../shared/config.ts';
import type { PlayerState } from '../../shared/player.ts';
import { ACTION, canTake, coneOf, recoilOffset } from '../../shared/weapons.ts';
import { defaultKeys, keyName, type Keys } from '../input/keys.ts';
import { byId, h } from './dom.ts';
import { icon, WEAPON_ICONS } from './icons.ts';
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
  private readonly kills = byId<HTMLElement>('kills');
  /** The three weapons, by slot. */
  private readonly arms: { row: HTMLElement; key: HTMLElement }[];
  private killLines: { line: HTMLElement; left: number }[] = [];
  private markerLeft = 0;
  private arrowLeft = 0;
  private arrowYaw = 0;
  private noteLeft = 0;

  constructor() {
    this.arms = WEAPONS.map((w, slot) => {
      const key = h('kbd', {});
      return { key, row: h('div', { cls: 'arm' }, key, h('span', {}, w.name), icon(WEAPON_ICONS[slot]!)) };
    });
    byId<HTMLElement>('arms').replaceChildren(...this.arms.map((a) => a.row));
    this.weaponKeys(defaultKeys());
  }

  /** The keys that the player has chosen for the three weapons. */
  weaponKeys(keys: Keys): void {
    this.arms.forEach(({ key }, slot) => set(key, keyName(keys[(['slot1', 'slot2', 'slot3'] as const)[slot]!])));
  }

  /** One line at the top right: who, with what, whom. */
  killed(killer: string, slot: Slot, headshot: boolean, victim: string, ours: boolean): void {
    const line = h('div', { cls: `killed ${ours ? 'ours' : 'theirs'}`, ariaLabel: `${killer} killed ${victim}: ${WEAPONS[slot].name.toLowerCase()}${headshot ? ', headshot' : ''}` },
      h('span', { cls: 'killer' }, killer), icon(WEAPON_ICONS[slot]), ...(headshot ? [icon('bullseye')] : []), h('span', { cls: 'victim' }, victim));
    line.role = 'status';
    this.kills.append(line);
    this.killLines.push({ line, left: FX.killLineMs });
    if (this.killLines.length > FX.killLines) this.killLines.shift()!.line.remove();
  }

  clearKills(): void {
    this.killLines = [];
    this.kills.replaceChildren();
  }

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

  /** viewYaw is the mouse direction; the camera adds the share of recoil it shows. sighted: a dot in the sight takes the place of the crosshair. */
  update(p: PlayerState, viewYaw: number, frameMs: number, showAim: boolean, sighted: boolean, fov: number): void {
    set(this.hp, String(p.hp));
    this.hp.classList.toggle('low', p.hp <= COMBAT.hp * 0.3);
    set(this.armour, String(p.armour));
    set(this.weapon, p.action === ACTION.reload ? 'Reloading' : WEAPONS[p.slot].name);
    const { slot } = p;
    this.ammo.hidden = this.spare.hidden = !isGun(slot);
    if (isGun(slot)) {
      set(this.ammo, String(p.mags[slot]));
      this.ammo.classList.toggle('low', p.mags[slot] <= WEAPONS[slot].magazine * 0.2);
      set(this.spare, `/ ${p.spare[slot]}`);
    }
    this.arms.forEach(({ row }, i) => {
      row.classList.toggle('now', i === slot);
      row.classList.toggle('none', !canTake(p, i as Slot));
    });
    for (const k of this.killLines) {
      k.left -= frameMs;
      k.line.classList.toggle('going', k.left < 400);
      if (k.left <= 0) k.line.remove();
    }
    this.killLines = this.killLines.filter((k) => k.left > 0);

    this.markerLeft -= frameMs;
    this.marker.hidden = this.markerLeft <= 0;
    this.arrowLeft -= frameMs;
    this.arrow.hidden = this.arrowLeft <= 0;
    this.arrow.style.transform = `rotate(${viewYaw - this.arrowYaw}rad)`;
    this.arrow.style.opacity = this.red.style.opacity = String(Math.max(0, this.arrowLeft / FX.damageArrowMs));
    this.crosshair.hidden = p.hp <= 0 || sighted;

    this.noteLeft -= frameMs;
    this.note.hidden = this.noteLeft <= 0;

    // F3: the circle is the real cone of the next bullet, centred where the spray pattern points.
    this.aim.hidden = !showAim || p.hp <= 0;
    if (this.aim.hidden) return;
    const perRadian = innerHeight / 2 / Math.tan((fov * Math.PI) / 360);
    const kick = recoilOffset(p);
    const x = kick.right * (1 - FX.cameraRecoil) * perRadian;
    const y = -kick.up * (1 - FX.cameraRecoil) * perRadian;
    const r = Math.min(innerHeight, Math.max(1.5, coneOf(p) * perRadian));
    Object.assign(this.aim.style, { width: `${r * 2}px`, height: `${r * 2}px`, transform: `translate(${x - r}px, ${y - r}px)` });
  }
}
