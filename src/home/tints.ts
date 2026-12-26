/**
 * Tile tints for the Home module grid (v6 meaning map, spec section 1). Each tile is the card recipe
 * with a 12% hue wash; the hue class sets --ink (bright value) and --wash. v6 has no glows.
 * Tailwind only sees full literal class strings, so names here stay spelled out in full.
 */

export interface TileTint {
  /** Card recipe + hue wash: `glass wash hue-*` (defined in src/styles/glass.css). */
  fill: string;
  /** Icon colour on the icon chip: inherits --ink from the hue class on the tile. */
  icon: string;
}

const NET: TileTint = { fill: 'glass wash hue-net', icon: 'ink' };
const GROSS: TileTint = { fill: 'glass wash hue-gross', icon: 'ink' };
const CPF: TileTint = { fill: 'glass wash hue-cpf', icon: 'ink' };
const DEDUCT: TileTint = { fill: 'glass wash hue-deduct', icon: 'ink' };

/** Keyed by module id (see modules.ts). */
export const TILE_TINTS: Record<string, TileTint> = {
  pay: NET,
  car: GROSS,
  budget: CPF,
  subscriptions: DEDUCT,
};

/** Tint for a module id; falls back to gross (blue) for an unknown id. */
export function tileTint(id: string): TileTint {
  return TILE_TINTS[id] ?? GROSS;
}
