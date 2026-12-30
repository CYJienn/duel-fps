/** How a player looks. Never changes how they move or where they can be hit. */
export const BODIES = ['male', 'female'] as const;
export type BodyKind = (typeof BODIES)[number];

/** Ten skin tones from light to dark. */
export const SKINS = ['#f2d6c4', '#e9c5a8', '#dcb08c', '#cc9a74', '#b8845d', '#9e6d4a', '#83573a', '#69442e', '#503425', '#3a271d'] as const;

export interface Look {
  body: BodyKind;
  /** Index into SKINS. */
  skin: number;
}

export const DEFAULT_LOOK: Look = { body: 'male', skin: 3 };

/** Whatever arrives from a browser or from storage becomes a look that exists. */
export function lookFrom(raw: unknown): Look {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const skin = Number(o.skin);
  return {
    body: BODIES.includes(o.body as BodyKind) ? (o.body as BodyKind) : DEFAULT_LOOK.body,
    skin: o.skin != null && Number.isInteger(skin) && skin >= 0 && skin < SKINS.length ? skin : DEFAULT_LOOK.skin,
  };
}

/** Bots differ from each other, and look the same in every browser. */
export const botLook = (seat: number, match: number): Look => ({ body: (seat + match) % 2 ? 'female' : 'male', skin: (seat * 3 + match * 7) % SKINS.length });
