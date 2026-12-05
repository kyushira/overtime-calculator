import { describe, expect, it } from 'vitest';
import { HOME_MODULES } from './modules';
import { TILE_TINTS, tileTint } from './tints';

const HUE_FILLS = ['bg-tile-blue', 'bg-tile-mint', 'bg-tile-lav', 'bg-tile-peach'];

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

  it('only keys ids that are on the home list', () => {
    const ids = new Set(HOME_MODULES.map((m) => m.id));
    for (const key of Object.keys(TILE_TINTS)) {
      expect(ids.has(key), `tint key ${key} is not a home module`).toBe(true);
    }
  });

  it('tints Salary & OT mint and the other three modules blue', () => {
    expect(TILE_TINTS.pay.fill).toBe('bg-tile-mint');
    for (const id of ['car', 'budget', 'subscriptions']) expect(TILE_TINTS[id].fill).toBe('bg-tile-blue');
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
