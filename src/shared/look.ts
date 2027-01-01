/** How a player looks. Never changes how they move or where they can be hit. */
export const BODIES = ['male', 'female'] as const;
export type BodyKind = (typeof BODIES)[number];

/** Ten skin tones from light to dark. */
export const SKINS = ['#f2d6c4', '#e9c5a8', '#dcb08c', '#cc9a74', '#b8845d', '#9e6d4a', '#83573a', '#69442e', '#503425', '#3a271d'] as const;

/** The styles in public/assets/hair.glb. Shaved and buzz cut are only painted on the head. */
export const HAIRS = ['shaved', 'buzz', 'crop', 'side', 'swept', 'curly', 'mohawk', 'bun', 'ponytail', 'bob', 'long', 'pixie', 'dreads'] as const;
/** Shapes that the head can take. The first of each is the face as it is in the file. */
export const EYES = ['normal', 'big', 'narrow', 'upturned', 'downturned'] as const;
export const NOSES = ['normal', 'small', 'wide', 'long', 'pointed'] as const;
export const MOUTHS = ['normal', 'full', 'thin', 'wide', 'small'] as const;

/** A name for whoever cannot see the colour, and the colour. null: as it is in the file, or nothing there. */
export type Paint = readonly [string, string | null];
export const HAIR_COLOURS: readonly Paint[] = [
  ['Black', '#17120f'], ['Dark brown', '#2f1d12'], ['Brown', '#553420'], ['Light brown', '#85603c'], ['Blonde', '#c79b5b'], ['Platinum', '#dccfb4'],
  ['Grey', '#8f8f8f'], ['Red', '#8f2f12'], ['Pink', '#c9558f'], ['Purple', '#6a3aa8'], ['Blue', '#2458b8'], ['Green', '#2f8a48'],
];
export const EYE_COLOURS: readonly Paint[] = [
  ['Brown', '#6b3f1d'], ['Dark brown', '#321a0c'], ['Hazel', '#8a6a2c'], ['Green', '#4c8a4a'], ['Blue', '#3f7fc4'], ['Grey', '#8a97a3'], ['Purple', '#8a4fc0'], ['Red', '#b8302a'],
];
/**
 * Clothes. Turquoise and orange are left out because they belong to the teams, and so is everything nearly black or white:
 * nobody may be harder to see because of a shirt.
 */
export const SHIRTS: readonly Paint[] = [
  ['Grey', null], ['Olive', '#666a3d'], ['Sand', '#a08c66'], ['Brown', '#5f4838'], ['Red', '#8f3030'], ['Pink', '#b5688c'], ['Purple', '#65478f'], ['Blue', '#3c5796'], ['Green', '#3a7043'], ['Yellow', '#b59a34'],
];
export const SHOES: readonly Paint[] = [
  ['Grey', null], ['Black', '#1d1d1f'], ['Brown', '#5b3a23'], ['Tan', '#a8875c'], ['White', '#cfcfca'], ['Red', '#a32b2b'], ['Pink', '#cf6a9c'], ['Purple', '#6d45a8'], ['Blue', '#2f5fb5'], ['Green', '#3c8a47'],
];
export const GUN_COLOURS: readonly Paint[] = [
  ['Black', null], ['Sand', '#a8926a'], ['Olive', '#5f6a3c'], ['White', '#c9cbcc'], ['Red', '#a82626'], ['Pink', '#d06a9e'], ['Purple', '#6b3fb0'], ['Blue', '#2b5fc0'], ['Green', '#2f8f4a'], ['Gold', '#c4952e'],
];
export const BANDS: readonly Paint[] = [
  ['None', null], ['Black', '#161617'], ['White', '#d6d6d2'], ['Red', '#b92c2c'], ['Pink', '#d9689f'], ['Purple', '#7544bd'], ['Blue', '#2c66cc'], ['Green', '#36994c'], ['Yellow', '#d3b233'], ['Brown', '#6b4428'],
];

/** Everything that is chosen from a list, as a place in that list. */
const LISTS = {
  skin: SKINS, hair: HAIRS, hairColour: HAIR_COLOURS, eyes: EYES, eyeColour: EYE_COLOURS, nose: NOSES, mouth: MOUTHS,
  shirt: SHIRTS, shoes: SHOES, gun: GUN_COLOURS, bands: BANDS,
} as const;
export type Choice = keyof typeof LISTS;
const CHOICES = Object.keys(LISTS) as Choice[];

export type Look = { body: BodyKind } & Record<Choice, number>;

export const DEFAULT_LOOK: Readonly<Look> = { body: 'male', skin: 3, hair: 1, hairColour: 0, eyes: 0, eyeColour: 0, nose: 0, mouth: 0, shirt: 0, shoes: 0, gun: 0, bands: 0 };

/** The hair of somebody who has not chosen any. */
export const usualHair = (body: BodyKind): number => (body === 'female' ? HAIRS.indexOf('ponytail') : DEFAULT_LOOK.hair);

/** Whatever arrives from a browser or from storage becomes a look that exists. */
export function lookFrom(raw: unknown): Look {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const look: Look = { ...DEFAULT_LOOK };
  if (BODIES.includes(o.body as BodyKind)) look.body = o.body as BodyKind;
  look.hair = usualHair(look.body);
  for (const c of CHOICES) {
    const n = o[c];
    if (typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < LISTS[c].length) look[c] = n;
  }
  return look;
}

/** Hair that grows in nature, for bots. */
const NATURAL = 8;

/** Bots differ from each other, and look the same in every browser. */
export function botLook(seat: number, match: number): Look {
  const body = BODIES[(seat + match) % 2]!;
  const pick = (step: number, among: number): number => (seat * step + match * 7 + (seat >> 1)) % among;
  return {
    ...DEFAULT_LOOK, body, skin: (seat * 3 + match * 7) % SKINS.length,
    // Long hair for women, short for men, most of the time.
    hair: body === 'female' ? 2 + (pick(5, 11) + 4) % 11 : [1, 2, 3, 4, 5, 6, 12][pick(3, 7)]!,
    hairColour: pick(5, NATURAL), eyes: pick(3, EYES.length), eyeColour: pick(1, 6), nose: pick(2, NOSES.length), mouth: pick(4, MOUTHS.length),
    shirt: pick(3, SHIRTS.length), shoes: pick(7, SHOES.length), gun: pick(3, 3), bands: pick(3, BANDS.length),
  };
}
