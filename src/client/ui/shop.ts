import { COMBAT, FLASHBANG, GRENADE, pouchOf, THROW, WEAPONS } from '../../shared/config.ts';
import type { Kit } from '../../shared/player.ts';
import { GOODS, gunOf, mostOf, priceFor, thrownOf, type Good } from '../../shared/shop.ts';
import { byId, h } from './dom.ts';
import { icon, WEAPON_ICONS, type Icon } from './icons.ts';

export const dollars = (n: number): string => `$${n.toLocaleString('en-US')}`;

const TEXT: Readonly<Record<Good, readonly [name: string, about: string]>> = {
  rifle: [WEAPONS[0].name, 'Good at every distance'],
  sniper: [WEAPONS[3].name, `One hit kills. ${WEAPONS[3].magazine} rounds, and a scope`],
  heavy: [WEAPONS[4].name, `${WEAPONS[4].magazine} rounds. Heavy, and slow to reload`],
  vest: ['Armour', 'Body only'],
  full: ['Armour and helmet', 'Also stops one shot to the head, but no sniper'],
  grenade: [WEAPONS[GRENADE].name, `Up to ${WEAPONS[GRENADE].damage} damage close by, also to you`],
  flash: [WEAPONS[FLASHBANG].name, 'Blinds whoever looks at it, also you'],
};
const picture = (good: Good): Icon => {
  const gun = gunOf(good) ?? thrownOf(good);
  return gun === null ? (good === 'vest' ? 'vest' : 'helmet') : WEAPON_ICONS[gun];
};

export interface ShopView {
  /** Null when everything is free, in practice. */
  money: number | null;
  has: Kit;
  /** How to close it. */
  close: string;
  touch: boolean;
}

/** What can be bought, over the game. It is drawn again only when something has changed. */
export class Shop {
  private readonly box = byId<HTMLElement>('shop');
  private drawn = '';
  private readonly onPick: (good: Good) => void;
  private readonly onClose: () => void;

  constructor(onPick: (good: Good) => void, onClose: () => void) {
    this.onPick = onPick;
    this.onClose = onClose;
  }

  /** null closes it. */
  show(v: ShopView | null): void {
    this.box.hidden = !v;
    if (!v) {
      this.drawn = '';
      return;
    }
    const key = JSON.stringify(v);
    if (key === this.drawn) return;
    this.drawn = key;
    const rows = GOODS.map((good, i) => {
      const price = priceFor(good, v.has);
      const dear = price !== null && v.money !== null && price > v.money;
      const [name, about] = TEXT[good];
      const thrown = thrownOf(good);
      const [carried, most] = thrown === null ? [0, 0] : [v.has.pouch[pouchOf(thrown)], mostOf(thrown, v.has.pouch)];
      const row = h('button', { cls: `good${price === null ? ' owned' : dear ? ' dear' : ''}`, type: 'button', id: `buy-${good}`, disabled: price === null || dear },
        !v.touch && h('kbd', {}, String(i + 1)), icon(picture(good)), h('span', { cls: 'what' }, h('b', {}, name, carried > 0 && ` ${carried} of ${most}`), h('small', {}, about)),
        h('span', { cls: 'price' }, price === null ? (thrown === null ? 'Yours' : 'Full') : v.money === null ? 'Free' : dollars(price)));
      // Not onclick: on a phone the touches in the game never become clicks.
      row.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.onPick(good);
      };
      return row;
    });
    const close = h('button', { cls: 'small', type: 'button', id: 'close-shop' }, v.close);
    close.onpointerdown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onClose();
    };
    this.box.replaceChildren(
      h('div', { cls: 'head' }, h('h2', {}, 'Shop'), h('b', { cls: 'cash' }, v.money === null ? 'Everything is free here' : dollars(v.money)), close),
      ...rows,
      h('p', {}, v.has.armour > 0 ? `You wear ${v.has.armour >= COMBAT.armour ? '' : `${v.has.armour} of ${COMBAT.armour} `}armour${v.has.helmet ? ' and a helmet' : ', no helmet'}. ` : 'You wear no armour. ',
        'Whoever survives a round keeps everything. A new gun leaves the old one on the floor for a team-mate. ',
        `You can carry ${THROW.total} things to throw, and ${THROW.most[1]} of them can be flashbangs.`));
  }
}
