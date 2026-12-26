import { describe, expect, it } from 'vitest';
import { HOME_MODULES } from './modules';
import { TILE_TINTS, tileTint } from './tints';

const HUE_FILLS = ['glass wash hue-net', 'glass wash hue-gross', 'glass wash hue-cpf', 'glass wash hue-deduct'];

describe('TILE_TINTS', () => {
  it('has an entry for every HOME_MODULES id', () => {
    for (const m of HOME_MODULES) {
      expect(TILE_TINTS[m.id], `missing tint for ${m.id}`).toBeDefined();
    }
  });

  it('uses only the four v6 hue washes on the card recipe', () => {
    for (const t of Object.values(TILE_TINTS)) {
      expect(HUE_FILLS).toContain(t.fill);
    }
  });

  it('icons inherit the tile hue (--ink), never a raw colour', () => {
    for (const t of Object.values(TILE_TINTS)) {
      expect(t.icon).toBe('ink');
    }
  });

  it('only keys ids that are on the home list', () => {
    const ids = new Set(HOME_MODULES.map((m) => m.id));
    for (const key of Object.keys(TILE_TINTS)) {
      expect(ids.has(key), `tint key ${key} is not a home module`).toBe(true);
    }
  });

  it('maps Salary & OT to net (green), My Car to gross (blue), Budgeting to cpf (indigo), Subscriptions to deduct (amber)', () => {
    expect(TILE_TINTS.pay.fill).toBe('glass wash hue-net');
    expect(TILE_TINTS.car.fill).toBe('glass wash hue-gross');
    expect(TILE_TINTS.budget.fill).toBe('glass wash hue-cpf');
    expect(TILE_TINTS.subscriptions.fill).toBe('glass wash hue-deduct');
  });
});

describe('tileTint', () => {
  it('returns the mapped tint for a known id', () => {
    expect(tileTint('pay')).toEqual(TILE_TINTS.pay);
  });

  it('falls back to gross (blue) for an unknown id', () => {
    expect(tileTint('nope')).toEqual(TILE_TINTS.car);
  });
});
