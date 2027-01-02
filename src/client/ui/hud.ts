import type { Task } from '../../shared/bomb.ts';
import { ABOVE, COMBAT, FLASHBANG, FX, GRENADE, isGun, isThrown, KNIFE, PISTOL, pouchOf, RIFLE, TICK_RATE, WEAPONS, type Slot, type Team } from '../../shared/config.ts';
import { whiteness } from '../../shared/grenade.ts';
import type { PlayerState } from '../../shared/player.ts';
import type { Weapon } from '../../shared/protocol.ts';
import { ACTION, ammoOf, canTake, coneOf } from '../../shared/weapons.ts';
import { defaultKeys, keyName, type Keys } from '../input/keys.ts';
import { byId, h } from './dom.ts';
import { icon, WEAPON_ICONS } from './icons.ts';
import { roundText, wasPlanted, type RoundView } from './roundText.ts';
import { dollars } from './shop.ts';

const set = (el: HTMLElement, text: string): void => {
  if (el.textContent !== text) el.textContent = text;
};

/** A name over somebody's head. x and y are in half screens from the centre. */
export interface Tag {
  seat: number;
  name: string;
  team: Team;
  hp: number;
  /** They carry the bomb. */
  bomb: boolean;
  x: number;
  y: number;
  far: number;
  /** Seen from above: as clear from far away, and with an arrow that points at them. */
  high: boolean;
}

/** One line at the top right: who, with what, whom. */
export interface KillLine {
  /** Empty when nobody did it. */
  killer: string;
  /** Who hurt the victim before that. They get an assist. */
  helpers: readonly string[];
  victim: string;
  weapon: Weapon;
  /** To the head, or with the knife from behind. */
  headshot: boolean;
  /** How many enemies the killer has taken down in this round, with this one. */
  streak: number;
  /** We are one of the two. */
  ours: boolean;
  /** Of the killer and of the victim. */
  teams: readonly [Team | null, Team | null];
}

/** One player in the row beside the score. */
export interface Pip {
  alive: boolean;
  me: boolean;
}

export class Hud {
  private readonly board = byId<HTMLElement>('score');
  private readonly sign = icon('fuse');
  private signLeft = 0;
  /** Pixels between the lines of the crosshair. */
  private gap: number = FX.crosshairGap.least;
  private readonly hp = byId<HTMLElement>('hp');
  private readonly armour = byId<HTMLElement>('armour');
  private readonly helmet = byId<HTMLElement>('helmet');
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
  private readonly rows = [byId<HTMLElement>('our-team'), byId<HTMLElement>('their-team')];
  private readonly job = byId<HTMLElement>('task');
  private readonly over = byId<HTMLElement>('tags');
  private readonly watch = byId<HTMLElement>('watch');
  private readonly cash = byId<HTMLElement>('cash');
  private readonly money = byId<HTMLElement>('money');
  private readonly shopHint = byId<HTMLElement>('shop-hint');
  private readonly scope = byId<HTMLElement>('scope');
  /** How the scope is turned. Shown until somebody has done it once. */
  private scopeHint = '';
  private readonly glare = byId<HTMLElement>('glare');
  /** Called by the buttons at the name of the player we watch. */
  onWatch: (step: 1 | -1) => void = () => undefined;
  /** Called by the button that changes between a player's view and the one from above, and by the two for nearer and further away. */
  onAbove: () => void = () => undefined;
  onZoom: (by: number) => void = () => undefined;
  private readonly watchAbove = byId<HTMLElement>('watch-above');
  private readonly where = byId<HTMLElement>('place');
  private readonly news = byId<HTMLElement>('bomb');
  private readonly body = [byId<HTMLElement>('health'), byId<HTMLElement>('corner')];
  private readonly names = new Map<number, HTMLElement>();
  private useKey = '';
  private shopKey = '';
  private sideKeys = '';
  private moveKeys = '';
  private jumpKey = '';
  /** On a phone there is a button instead of a key. */
  touch = false;
  private readonly marker = byId<HTMLElement>('hitmarker');
  private readonly arrow = byId<HTMLElement>('hurt');
  private readonly red = byId<HTMLElement>('red');
  private readonly star = byId<HTMLElement>('ace');
  private starLeft = 0;
  private readonly note = byId<HTMLElement>('note');
  private readonly crosshair = byId<HTMLElement>('crosshair');
  private readonly ring = byId<HTMLElement>('fuse');
  private readonly aim = byId<HTMLElement>('aim');
  private readonly kills = byId<HTMLElement>('kills');
  /** The big gun, the pistol, the knife, the grenade and the flashbangs. */
  private readonly arms: { row: HTMLElement; key: HTMLElement; name: HTMLElement; count: HTMLElement }[];
  /** What the first of them shows. */
  private shown: Slot = RIFLE;
  private killLines: { line: HTMLElement; left: number }[] = [];
  private markerLeft = 0;
  private arrowLeft = 0;
  private arrowYaw = 0;
  private noteLeft = 0;
  /** Milliseconds until we see again, and how long it takes altogether. */
  private blindness = { left: 0, whole: 0, soft: false };
  /** How white the picture is, 0 to 1. */
  white = 0;

  constructor() {
    this.arms = ([RIFLE, PISTOL, KNIFE, GRENADE, FLASHBANG] as const).map((slot) => {
      const [key, name, count] = [h('kbd', {}), h('span', {}, WEAPONS[slot].name), h('b', { cls: 'count' })];
      return { key, name, count, row: h('div', { cls: 'arm' }, key, name, icon(WEAPON_ICONS[slot]), count) };
    });
    for (const [id, picture, step] of [['watch-before', 'before', -1], ['watch-next', 'next', 1]] as const) {
      const b = byId<HTMLElement>(id);
      b.append(icon(picture));
      b.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.onWatch(step);
      };
    }
    const press = (id: string, act: () => void): void => {
      byId<HTMLElement>(id).onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        act();
      };
    };
    this.watchAbove.append(icon('above'), h('span', {}));
    press('watch-above', () => this.onAbove());
    press('watch-near', () => this.onZoom(1 / ABOVE.step));
    press('watch-far', () => this.onZoom(ABOVE.step));
    this.clock.before(this.sign);
    this.helmet.prepend(icon('helmet'));
    byId<HTMLElement>('arms').replaceChildren(...this.arms.map((a) => a.row));
    this.weaponKeys(defaultKeys());
  }

  /** The keys that the player has chosen. */
  weaponKeys(keys: Keys): void {
    this.useKey = keyName(keys.use);
    this.shopKey = keyName(keys.shop);
    this.sideKeys = `${keyName(keys.left)} and ${keyName(keys.right)}`;
    this.moveKeys = [keys.forward, keys.left, keys.back, keys.right].map(keyName).join(' ');
    this.scopeHint = this.touch ? '' : `${keyName(keys.closer)}: closer   ${keyName(keys.wider)}: wider`;
    this.jumpKey = keyName(keys.jump);
    this.arms.forEach(({ key }, i) => set(key, keyName(keys[(['slot1', 'slot2', 'slot3', 'slot4', 'slot5'] as const)[i]!])));
  }

  killed({ killer, helpers, victim, weapon, headshot, streak, ours, teams }: KillLine, calm = false): void {
    const what = weapon === 'bomb' ? 'bomb' : WEAPONS[weapon].name.toLowerCase();
    const who = (name: string, team: Team | null, cls: string): HTMLElement => h('span', { cls: `${cls} team${team ?? ''}` }, name);
    const help = helpers.length > 0 ? ` with the help of ${helpers.join(' and ')}` : '';
    // From the second enemy in a round on it says how many. From the third on it glows, and every one more.
    const many = streak > 1 ? h('b', { cls: `many team${teams[0] ?? ''}` }, `(${streak})`) : false;
    const line = h('div', { cls: `killed${ours ? ' ours' : ''}${streak > 2 ? ` glow team${teams[0] ?? ''} s${Math.min(5, streak)}${calm ? ' calm' : ''}` : ''}`, ariaLabel: `${killer || 'Nobody'}${streak > 1 ? ` (${streak})` : ''} killed ${victim}${help}: ${what}${!headshot ? '' : weapon === KNIFE ? ', from behind' : ', headshot'}` },
      killer !== '' && who(killer, teams[0], 'killer'), many,
      ...helpers.map((name) => who(name, teams[1] === null ? null : ((1 - teams[1]) as Team), 'helper')),
      icon(weapon === 'bomb' ? 'bomb' : WEAPON_ICONS[weapon]), headshot && icon('bullseye'), who(victim, teams[1], 'victim'));
    line.role = 'status';
    this.kills.append(line);
    this.killLines.push({ line, left: FX.killLineMs + Math.max(0, Math.min(5, streak) - 2) * FX.killGlowMs });
    if (this.killLines.length > FX.killLines) this.killLines.shift()!.line.remove();
  }

  /** One player has taken down the whole other team. One second, in the colour of their team. */
  ace(name: string, team: Team, ours: boolean, calm: boolean): void {
    this.star.className = `team${team}${calm ? ' calm' : ''}`;
    this.star.replaceChildren(h('i', {}), h('b', {}, 'ACE'), h('span', {}, ours ? 'You took down the whole team' : `${name} took down the whole team`));
    this.star.hidden = false;
    this.starLeft = FX.aceMs;
    // "Kill" would stand behind it.
    this.noteLeft = 0;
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

  /** A flashbang. A weaker one does not end a stronger one, and 0 ends all of them. calm: the white comes up slowly instead of at once. */
  blind(ms: number, calm: boolean): void {
    if (ms > 0 && ms < this.blindness.left) return;
    this.blindness = { left: ms, whole: ms, soft: calm };
  }

  message(text: string, ms = 2200): void {
    set(this.note, text);
    this.noteLeft = ms;
  }

  round(v: RoundView, clock: string): void {
    const planted = wasPlanted(v.bomb);
    const { title, detail, winner } = roundText(v);
    set(this.title, title);
    this.title.className = winner === undefined ? '' : `team${winner}`;
    set(this.detail, detail);
    set(this.clock, clock);
    this.board.classList.remove('wide');
    this.clock.classList.toggle('low', v.phase === 'live' && v.ticksLeft <= 10 * TICK_RATE);
    this.board.classList.toggle('planted', planted);
    this.board.classList.toggle('defused', v.bomb?.state === 'defused');
    set(this.us, v.names[0]);
    set(this.them, v.names[1]);
    set(this.ourScore, String(v.score[0]));
    set(this.theirScore, String(v.score[1]));
  }

  /** The planted bomb beeps: its sign, in the place of the clock, lights up. Everybody sees that, however far away they are. */
  beep(): void {
    this.signLeft = FX.bombSignMs;
  }

  /** Who is still alive in both teams. */
  teams(teams: readonly (readonly Pip[])[]): void {
    this.rows.forEach((row, i) => {
      const pips = teams[i] ?? [];
      while (row.childElementCount > pips.length) row.lastElementChild!.remove();
      while (row.childElementCount < pips.length) row.append(icon('person'));
      pips.forEach((p, n) => {
        const cls = `icon person${p.alive ? '' : ' down'}${p.me ? ' me' : ''}`;
        const el = row.children[n]!;
        if (el.getAttribute('class') !== cls) el.setAttribute('class', cls);
      });
    });
  }

  /** The bar while planting or defusing, and what to press before that. */
  task(now: { task: Task; share: number } | null): void {
    this.job.hidden = !now;
    if (!now) return;
    const plant = now.task === 'plant';
    set(this.job.firstElementChild as HTMLElement, now.share > 0 ? (plant ? 'Planting the bomb' : 'Defusing the bomb')
      : `${this.touch ? 'Hold the bomb button' : `Hold ${this.useKey}`} to ${plant ? 'plant' : 'defuse'} the bomb`);
    this.job.classList.toggle('busy', now.share > 0);
    this.job.style.setProperty('--share', String(now.share));
  }

  /** A gun on the floor that can be had for our own. */
  offer(gun: Slot | null): void {
    if (gun === null) return;
    this.job.hidden = false;
    set(this.job.firstElementChild as HTMLElement, `${this.touch ? 'Tap the hand button' : `Press ${this.useKey}`} to swap your gun for the ${WEAPONS[gun].name.toLowerCase()}`);
    this.job.classList.remove('busy');
  }

  /** Our dollars, and whether the shop is open. money is null when there is none, open when it does not matter. */
  purse(money: number | null, open: boolean): void {
    this.cash.hidden = money === null && !open;
    if (this.cash.hidden) return;
    set(this.money, money === null ? '' : dollars(money));
    set(this.shopHint, open ? (this.touch ? '' : `${this.shopKey}  Shop`) : '');
    this.cash.classList.toggle('open', open);
  }

  /** Names over team-mates. They get smaller and paler with distance. */
  tags(tags: readonly Tag[]): void {
    const seen = new Set(tags.map((t) => t.seat));
    for (const [seat, el] of this.names) if (!seen.has(seat)) el.hidden = true;
    for (const t of tags) {
      let el = this.names.get(t.seat);
      if (!el) {
        el = h('div', { cls: 'tag' }, h('span', {}), h('i', {}));
        this.names.set(t.seat, el);
        this.over.append(el);
      }
      el.hidden = false;
      const near = t.high ? 1 : 1 - Math.min(1, t.far / FX.tagFarM);
      el.className = `tag team${t.team}${t.bomb ? ' bomb' : ''}${t.high ? ' high' : ''}`;
      set(el.firstElementChild as HTMLElement, t.name);
      el.style.setProperty('--hp', String(t.hp / COMBAT.hp));
      el.style.opacity = String(0.45 + 0.55 * near);
      el.style.transform = `translate(${((t.x + 1) * innerWidth) / 2}px, ${((1 - t.y) * innerHeight) / 2}px) translate(-50%, -100%) scale(${0.72 + 0.28 * near})`;
    }
  }

  /** Through whose eyes we look, or null for our own. note: said instead of how to change it. Only spectators can look from above. */
  watching(who: { name: string; team: Team | null; spectator: boolean; above: boolean; note?: string } | null): void {
    this.watch.hidden = !who;
    if (!who) return;
    const cls = `team${who.team ?? ''}${who.spectator ? ' free' : ''}${who.above ? ' above' : ''}${who.note ? ' still' : ''}`;
    if (this.watch.className !== cls) this.watch.className = cls;
    set(this.watch.querySelector('b')!, who.name);
    set(this.watch.querySelector('span')!, who.note ?? (who.above
      ? this.touch ? 'Left thumb moves, right thumb turns' : `${this.moveKeys} move, drag to turn, wheel to zoom`
      : this.touch ? 'Watching' : `${this.sideKeys} change the player`));
    set(this.watchAbove.lastElementChild as HTMLElement, `${who.above ? 'Player view' : 'From above'}${this.touch ? '' : `  ${this.jumpKey}`}`);
  }

  place(name: string, bomb: string): void {
    set(this.where, name);
    set(this.news, bomb);
    // The title of a round stands in the same place and says enough.
    this.news.hidden = bomb === '' || this.title.textContent !== '';
  }

  /** The fuse of what is in the hand, or null: how much of it has burnt, and the seconds that are left. */
  fuse(now: { slot: Slot; flying: boolean; share: number; seconds: number } | null): void {
    this.ring.hidden = now === null;
    if (!now) return;
    const soon = now.seconds < 0.8;
    this.ring.style.setProperty('--share', now.share.toFixed(3));
    this.ring.className = `${soon ? 'now' : now.share > 0.5 ? 'soon' : ''}${now.flying ? ' flying' : ''}`.trim();
    set(this.ring.children[1] as HTMLElement, now.seconds.toFixed(1));
    set(this.ring.children[2] as HTMLElement, now.flying ? (now.slot === FLASHBANG ? (soon ? 'Look away!' : 'Flashbang') : 'Grenade') : soon ? 'Throw it now!' : 'Let go to throw');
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
    this.teams([]);
    this.tags([]);
    this.task(null);
    this.watching(null);
    this.place('', '');
  }

  /** viewYaw is the mouse direction. kick: how far from the middle of the picture the bullets go, in radians. sighted: a dot in the sight takes the place of the crosshair. scope: we look through one; zoom is null when it belongs to somebody else. */
  update(p: PlayerState | null, viewYaw: number, kick: { up: number; right: number }, frameMs: number, showAim: boolean, sighted: boolean, fov: number, scope: { zoom: number | null; hint: boolean } | null = null): void {
    this.scope.hidden = !scope;
    if (scope) {
      set(this.scope.querySelector('b')!, scope.zoom === null ? '' : `${scope.zoom.toFixed(1)}×`);
      set(this.scope.querySelector('span')!, scope.hint ? this.scopeHint : '');
    }
    for (const e of this.body) e.hidden = !p;
    if (p) this.showBody(p);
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
    this.crosshair.hidden = !p || p.hp <= 0 || sighted;
    const perRadian = innerHeight / 2 / Math.tan((fov * Math.PI) / 360);
    const [x, y] = [kick.right * perRadian, -kick.up * perRadian];
    if (p) {
      // It is where the bullets go, and as wide open as they spread.
      const { least, most, easeMs } = FX.crosshairGap;
      this.gap += (Math.min(most, Math.max(least, 2 * coneOf(p) * perRadian)) - this.gap) * (1 - Math.exp(-frameMs / easeMs));
      this.crosshair.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
      this.crosshair.style.setProperty('--gap', `${this.gap.toFixed(1)}px`);
    }

    this.blindness.left -= frameMs;
    const { left, whole, soft } = this.blindness;
    this.white = whiteness(left, whole) * (soft ? Math.min(1, (whole - left) / FX.softFlashMs) : 1);
    this.glare.hidden = this.white <= 0;
    if (this.white > 0) this.glare.style.opacity = this.white.toFixed(3);

    this.starLeft -= frameMs;
    if (this.starLeft <= 0) this.star.hidden = true;
    this.signLeft -= frameMs;
    this.board.classList.toggle('lit', this.signLeft > 0);
    this.noteLeft -= frameMs;
    this.note.hidden = this.noteLeft <= 0;

    // F3: the circle is the real cone of the next bullet, centred where the spray pattern points.
    this.aim.hidden = !showAim || !p || p.hp <= 0;
    if (this.aim.hidden || !p) return;
    const r = Math.min(innerHeight, Math.max(1.5, coneOf(p) * perRadian));
    Object.assign(this.aim.style, { width: `${r * 2}px`, height: `${r * 2}px`, transform: `translate(${x - r}px, ${y - r}px)` });
  }

  private showBody(p: PlayerState): void {
    set(this.hp, String(p.hp));
    this.hp.classList.toggle('low', p.hp <= COMBAT.hp * 0.3);
    set(this.armour, String(p.armour));
    set(this.helmet.lastElementChild as HTMLElement, p.helmet ? 'Yes' : 'No');
    this.helmet.classList.toggle('off', !p.helmet);
    set(this.weapon, p.action === ACTION.reload ? 'Reloading' : WEAPONS[p.slot].name);
    const { slot } = p;
    this.ammo.hidden = this.spare.hidden = !isGun(slot);
    if (isGun(slot)) {
      const { mag, spare } = ammoOf(p, slot);
      set(this.ammo, String(mag));
      this.ammo.classList.toggle('low', mag <= WEAPONS[slot].magazine * 0.2);
      set(this.spare, `/ ${spare}`);
    }
    if (isThrown(slot)) {
      this.ammo.hidden = false;
      this.ammo.classList.remove('low');
      set(this.ammo, String(p.pouch[pouchOf(slot)]));
    }
    const [first] = this.arms;
    first!.row.hidden = p.primary === null;
    if (p.primary !== null && p.primary !== this.shown) {
      this.shown = p.primary;
      set(first!.name, WEAPONS[p.primary].name);
      first!.row.querySelector('.icon')!.replaceWith(icon(WEAPON_ICONS[p.primary]));
    }
    this.arms.forEach(({ row, count }, i) => {
      const weapon: Slot = i === 0 ? (p.primary ?? RIFLE) : ([PISTOL, KNIFE, GRENADE, FLASHBANG] as const)[i - 1]!;
      row.classList.toggle('now', weapon === slot);
      row.classList.toggle('none', !canTake(p, weapon));
      if (!isThrown(weapon)) return;
      const n = p.pouch[pouchOf(weapon)];
      row.hidden = n === 0 && weapon !== slot;
      set(count, n > 1 ? String(n) : '');
    });
  }
}
