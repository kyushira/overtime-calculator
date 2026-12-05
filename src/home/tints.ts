/**
 * Tile tints for the Home module grid. Each hue is defined once and reused by the
 * modules that share it. Tailwind only sees the full literal class strings below,
 * so every class name here must stay spelled out in full.
 */

export interface TileTint {
  /** Tile background (flips in dark via :root.dark .bg-tile-*). */
  fill: string;
  /** Glow shadow. The token is `none` in light and set in dark, so it can always be applied. */
  glow: string;
  /** Icon colour on the icon chip. */
  icon: string;
}

const MINT: TileTint = { fill: 'bg-tile-mint', glow: 'shadow-[var(--shadow-glow-mint)]', icon: 'text-good' };
const BLUE: TileTint = { fill: 'bg-tile-blue', glow: 'shadow-[var(--shadow-glow-blue)]', icon: 'text-blue' };
const LAV: TileTint = { fill: 'bg-tile-lav', glow: 'shadow-[var(--shadow-glow-lav)]', icon: 'text-accent' };
const PEACH: TileTint = { fill: 'bg-tile-peach', glow: 'shadow-[var(--shadow-glow-peach)]', icon: 'text-sun' };

/** Keyed by module id (see modules.ts). */
export const TILE_TINTS: Record<string, TileTint> = {
  pay: MINT,
  car: BLUE,
  budget: LAV,
  subscriptions: PEACH,
};

/** Tint for a module id; falls back to blue for an unknown id. */
export function tileTint(id: string): TileTint {
  return TILE_TINTS[id] ?? BLUE;
}
