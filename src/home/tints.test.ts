import { describe, expect, it } from 'vitest';
import { HOME_MODULES } from './modules';
import { TILE_TINTS, tileTint } from './tints';

const HUE_FILLS = ['bg-tile-blue', 'bg-tile-mint', 'bg-tile-lav', 'bg-tile-peach'];
const HUE_ICONS = ['text-blue', 'text-good', 'text-accent', 'text-sun'];

describe('TILE_TINTS', () => {
  it('has an entry for every HOME_MODULES id', () => {
    for (const m of HOME_MODULES) {
      expect(TILE_TINTS[m.id], `missing tint for ${m.id}`).toBeDefined();
    }
  });

  it('uses only the four bg-tile-* fills', () => {
    for (const t of Object.values(TILE_TINTS)) {
      expect(HUE_FILLS).toContain(t.fill);
    }
  });

  it('uses only the four hue icon colours', () => {
    for (const t of Object.values(TILE_TINTS)) {
      expect(HUE_ICONS).toContain(t.icon);
    }
  });

  it('pairs each hue fill with its own glow token', () => {
    for (const t of Object.values(TILE_TINTS)) {
      const hue = t.fill.replace('bg-tile-', '');
      expect(t.glow).toBe(`shadow-[var(--shadow-glow-${hue})]`);
    }
  });

  it('only keys ids that are on the home list', () => {
    const ids = new Set(HOME_MODULES.map((m) => m.id));
    for (const key of Object.keys(TILE_TINTS)) {
      expect(ids.has(key), `tint key ${key} is not a home module`).toBe(true);
    }
  });

  it('maps Salary & OT to mint, My Car to blue, Budgeting to lavender, Subscriptions to peach', () => {
    expect(TILE_TINTS.pay.fill).toBe('bg-tile-mint');
    expect(TILE_TINTS.car.fill).toBe('bg-tile-blue');
    expect(TILE_TINTS.budget.fill).toBe('bg-tile-lav');
    expect(TILE_TINTS.subscriptions.fill).toBe('bg-tile-peach');
  });
});

describe('tileTint', () => {
  it('returns the mapped tint for a known id', () => {
    expect(tileTint('pay')).toEqual(TILE_TINTS.pay);
  });

  it('falls back to blue for an unknown id', () => {
    expect(tileTint('nope')).toEqual(TILE_TINTS.car);
  });
});
