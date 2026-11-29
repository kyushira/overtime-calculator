import { describe, expect, it } from 'vitest';
import {
  countsByType,
  countsLabel,
  EXPIRING_WINDOW_DAYS,
  expiringSoon,
  HEALTH_STORAGE_KEY,
  sanitiseHealth,
  type HealthItem,
} from './healthModel';

const TODAY = new Date(2026, 10, 29); // 29 Nov 2026, local time

function item(over: Partial<HealthItem> & { name: string }): HealthItem {
  return {
    id: over.name,
    type: 'checkup',
    nextDue: '2027-06-01',
    ...over,
  };
}

describe('storage key and window', () => {
  it('uses the agreed storage key and a 90-day window', () => {
    expect(HEALTH_STORAGE_KEY).toBe('otcalc.health.v1');
    expect(EXPIRING_WINDOW_DAYS).toBe(90);
  });
});

describe('countsByType', () => {
  it('counts every type and reports zero for types with no items', () => {
    expect(countsByType([])).toEqual({ checkup: 0, insurance: 0, certificate: 0 });
  });

  it('counts each type separately', () => {
    const items = [
      item({ name: 'a', type: 'checkup' }),
      item({ name: 'b', type: 'checkup' }),
      item({ name: 'c', type: 'insurance' }),
      item({ name: 'd', type: 'certificate' }),
      item({ name: 'e', type: 'certificate' }),
      item({ name: 'f', type: 'certificate' }),
    ];
    expect(countsByType(items)).toEqual({ checkup: 2, insurance: 1, certificate: 3 });
  });
});

describe('countsLabel', () => {
  it('lists every non-zero type with singular or plural wording', () => {
    expect(countsLabel({ checkup: 2, insurance: 1, certificate: 3 })).toBe(
      '2 checkups · 1 insurance · 3 certificates',
    );
  });

  it('uses singular wording for a count of one', () => {
    expect(countsLabel({ checkup: 1, insurance: 0, certificate: 1 })).toBe('1 checkup · 1 certificate');
  });

  it('keeps insurance as "insurance" in both forms', () => {
    expect(countsLabel({ checkup: 0, insurance: 1, certificate: 0 })).toBe('1 insurance');
    expect(countsLabel({ checkup: 0, insurance: 4, certificate: 0 })).toBe('4 insurance');
  });

  it('omits zero types', () => {
    expect(countsLabel({ checkup: 0, insurance: 2, certificate: 0 })).toBe('2 insurance');
  });

  it('says "No items yet" when nothing is recorded', () => {
    expect(countsLabel({ checkup: 0, insurance: 0, certificate: 0 })).toBe('No items yet');
  });
});

describe('expiringSoon', () => {
  it('includes 0 and 90 days out, excludes 91 days out', () => {
    const items = [
      item({ name: 'today', nextDue: '2026-11-29' }),
      item({ name: 'edge90', nextDue: '2027-02-27' }),
      item({ name: 'edge91', nextDue: '2027-02-28' }),
    ];
    expect(expiringSoon(items, TODAY).map((e) => e.item.name)).toEqual(['today', 'edge90']);
  });

  it('excludes past-due items (negative days)', () => {
    const items = [item({ name: 'yesterday', nextDue: '2026-11-28' }), item({ name: 'long-gone', nextDue: '2025-01-01' })];
    expect(expiringSoon(items, TODAY)).toEqual([]);
  });

  it('sorts soonest first and carries the day count', () => {
    const items = [
      item({ name: 'c', nextDue: '2026-12-20' }),
      item({ name: 'a', nextDue: '2026-11-30' }),
      item({ name: 'b', nextDue: '2026-11-29' }),
    ];
    const result = expiringSoon(items, TODAY);
    expect(result.map((e) => e.item.name)).toEqual(['b', 'a', 'c']);
    expect(result.map((e) => e.days)).toEqual([0, 1, 21]);
  });

  it('breaks ties by name', () => {
    const items = [
      item({ name: 'zeta', nextDue: '2026-12-10' }),
      item({ name: 'alpha', nextDue: '2026-12-10' }),
    ];
    expect(expiringSoon(items, TODAY).map((e) => e.item.name)).toEqual(['alpha', 'zeta']);
  });

  it('returns nothing for an empty list or when nothing is due soon', () => {
    expect(expiringSoon([], TODAY)).toEqual([]);
    expect(expiringSoon([item({ name: 'far', nextDue: '2028-01-01' })], TODAY)).toEqual([]);
  });

  it('ignores the time of day on today', () => {
    const items = [item({ name: 'x', nextDue: '2026-11-29' })];
    expect(expiringSoon(items, new Date(2026, 10, 29, 23, 59, 59))[0].days).toBe(0);
  });
});

describe('sanitiseHealth', () => {
  const good = {
    id: 'h1',
    type: 'insurance',
    name: ' Great Eastern ',
    nextDue: '2027-03-01',
    amount: 1200.5,
    note: '  annual premium  ',
  };

  it('returns an empty list for anything that is not an array', () => {
    expect(sanitiseHealth(null)).toEqual([]);
    expect(sanitiseHealth(undefined)).toEqual([]);
    expect(sanitiseHealth('oops')).toEqual([]);
    expect(sanitiseHealth({ 0: good })).toEqual([]);
  });

  it('keeps well-formed items and trims name and note', () => {
    expect(sanitiseHealth([good])).toEqual([
      { id: 'h1', type: 'insurance', name: 'Great Eastern', nextDue: '2027-03-01', amount: 1200.5, note: 'annual premium' },
    ]);
  });

  it('keeps an item with no amount or note and leaves those fields out', () => {
    const { amount: _a, note: _n, ...bare } = good;
    const [out] = sanitiseHealth([bare]);
    expect(out).toEqual({ id: 'h1', type: 'insurance', name: 'Great Eastern', nextDue: '2027-03-01' });
    expect(out).not.toHaveProperty('amount');
    expect(out).not.toHaveProperty('note');
  });

  it('treats a blank note as no note', () => {
    expect(sanitiseHealth([{ ...good, note: '   ' }])[0]).not.toHaveProperty('note');
  });

  it('drops malformed items and keeps the rest', () => {
    const raw = [
      good,
      null,
      42,
      { ...good, id: '' },
      { ...good, type: 'dental' },
      { ...good, name: '   ' },
      { ...good, nextDue: '2027-02-31' },
      { ...good, nextDue: undefined },
      { ...good, amount: -5 },
      { ...good, amount: 'lots' },
      { ...good, amount: Number.NaN },
    ];
    expect(sanitiseHealth(raw)).toEqual([
      { id: 'h1', type: 'insurance', name: 'Great Eastern', nextDue: '2027-03-01', amount: 1200.5, note: 'annual premium' },
    ]);
  });
});
