import { describe, expect, it } from 'vitest';
import {
  allTimeTotal,
  CATEGORIES,
  makeId,
  monthCategoryBreakdown,
  monthTotal,
  RECEIPTS_STORAGE_KEY,
  sanitiseReceipts,
  sortNewestFirst,
  type Receipt,
} from './receiptsModel';

const TODAY = new Date(2026, 10, 26); // 26 Nov 2026, local time

function rcpt(over: Partial<Receipt> & { id: string }): Receipt {
  return {
    merchant: 'Shop',
    amount: 10,
    date: '2026-11-10',
    category: 'Other',
    ...over,
  };
}

describe('storage key and categories', () => {
  it('uses the agreed localStorage key', () => {
    expect(RECEIPTS_STORAGE_KEY).toBe('otcalc.receipts.v1');
  });

  it('makeId returns a non-empty, distinct id each call', () => {
    const a = makeId();
    const b = makeId();
    expect(a.length).toBeGreaterThan(0);
    expect(a).not.toBe(b);
  });

  it('lists the seven categories in display order', () => {
    expect([...CATEGORIES]).toEqual(['Food', 'Transport', 'Shopping', 'Bills', 'Health', 'Entertainment', 'Other']);
  });
});

describe('monthTotal', () => {
  it('is zero for an empty list', () => {
    expect(monthTotal([], TODAY)).toBe(0);
  });

  it('sums receipts dated in the same calendar month as today', () => {
    const rs = [
      rcpt({ id: 'a', amount: 12.5, date: '2026-11-01' }),
      rcpt({ id: 'b', amount: 7.5, date: '2026-11-30' }),
    ];
    expect(monthTotal(rs, TODAY)).toBe(20);
  });

  it('excludes the last day of the previous month and the 1st of the next month', () => {
    const rs = [
      rcpt({ id: 'prev', amount: 100, date: '2026-10-31' }),
      rcpt({ id: 'next', amount: 200, date: '2026-12-01' }),
    ];
    expect(monthTotal(rs, TODAY)).toBe(0);
  });

  it('excludes the same month in the previous year', () => {
    const rs = [rcpt({ id: 'old', amount: 50, date: '2025-11-15' })];
    expect(monthTotal(rs, TODAY)).toBe(0);
  });

  it('ignores the time of day on today (late evening still this month)', () => {
    const rs = [rcpt({ id: 'a', amount: 9, date: '2026-11-30' })];
    expect(monthTotal(rs, new Date(2026, 10, 30, 23, 59, 59))).toBe(9);
  });

  it('keeps float sums clean: 0.1 + 0.2 is 0.3, not 0.30000000000000004', () => {
    const rs = [rcpt({ id: 'a', amount: 0.1, date: '2026-11-02' }), rcpt({ id: 'b', amount: 0.2, date: '2026-11-03' })];
    expect(monthTotal(rs, TODAY)).toBe(0.3);
  });
});

describe('allTimeTotal', () => {
  it('sums every receipt regardless of date', () => {
    const rs = [
      rcpt({ id: 'a', amount: 1.1, date: '2024-01-01' }),
      rcpt({ id: 'b', amount: 2.2, date: '2026-11-01' }),
      rcpt({ id: 'c', amount: 0.2, date: '2026-12-31' }),
    ];
    expect(allTimeTotal(rs)).toBe(3.5);
  });

  it('is zero for an empty list', () => {
    expect(allTimeTotal([])).toBe(0);
  });
});

describe('monthCategoryBreakdown', () => {
  it('returns only the current month, aggregated per category, largest first', () => {
    const rs = [
      rcpt({ id: 'f1', amount: 20, category: 'Food', date: '2026-11-03' }),
      rcpt({ id: 'f2', amount: 15, category: 'Food', date: '2026-11-20' }),
      rcpt({ id: 't1', amount: 50, category: 'Transport', date: '2026-11-05' }),
      rcpt({ id: 'x', amount: 999, category: 'Shopping', date: '2026-10-31' }),
    ];
    expect(monthCategoryBreakdown(rs, TODAY)).toEqual([
      { category: 'Transport', amount: 50 },
      { category: 'Food', amount: 35 },
    ]);
  });

  it('omits categories with no spend this month', () => {
    const rs = [rcpt({ id: 'h', amount: 0, category: 'Health', date: '2026-11-04' })];
    expect(monthCategoryBreakdown(rs, TODAY)).toEqual([]);
    expect(monthCategoryBreakdown([], TODAY)).toEqual([]);
  });

  it('breaks ties by the category display order', () => {
    const rs = [
      rcpt({ id: 'e', amount: 10, category: 'Entertainment', date: '2026-11-02' }),
      rcpt({ id: 'f', amount: 10, category: 'Food', date: '2026-11-02' }),
    ];
    expect(monthCategoryBreakdown(rs, TODAY).map((b) => b.category)).toEqual(['Food', 'Entertainment']);
  });

  it('keeps float sums clean inside a category', () => {
    const rs = [
      rcpt({ id: 'a', amount: 0.1, category: 'Food', date: '2026-11-02' }),
      rcpt({ id: 'b', amount: 0.2, category: 'Food', date: '2026-11-03' }),
    ];
    expect(monthCategoryBreakdown(rs, TODAY)).toEqual([{ category: 'Food', amount: 0.3 }]);
  });
});

describe('sortNewestFirst', () => {
  it('orders by date descending', () => {
    const rs = [
      rcpt({ id: 'old', date: '2026-01-01' }),
      rcpt({ id: 'new', date: '2026-11-20' }),
      rcpt({ id: 'mid', date: '2026-06-15' }),
    ];
    expect(sortNewestFirst(rs).map((r) => r.id)).toEqual(['new', 'mid', 'old']);
  });

  it('breaks same-date ties by merchant, then id, whatever the input order', () => {
    const a = rcpt({ id: '2', merchant: 'Zed', date: '2026-11-10' });
    const b = rcpt({ id: '1', merchant: 'Ann', date: '2026-11-10' });
    const c = rcpt({ id: '3', merchant: 'Ann', date: '2026-11-10' });
    expect(sortNewestFirst([a, b, c]).map((r) => r.id)).toEqual(['1', '3', '2']);
    expect(sortNewestFirst([c, a, b]).map((r) => r.id)).toEqual(['1', '3', '2']);
  });

  it('returns a copy and does not mutate the input', () => {
    const rs = [rcpt({ id: 'a', date: '2026-01-01' }), rcpt({ id: 'b', date: '2026-02-01' })];
    const before = rs.map((r) => r.id);
    expect(sortNewestFirst(rs)).not.toBe(rs);
    expect(rs.map((r) => r.id)).toEqual(before);
  });
});

describe('sanitiseReceipts', () => {
  const good = {
    id: 'r1',
    merchant: ' Kopitiam ',
    amount: 4.5,
    date: '2026-11-10',
    category: 'Food',
    note: ' lunch ',
  };

  it('returns an empty list for anything that is not an array', () => {
    expect(sanitiseReceipts(null)).toEqual([]);
    expect(sanitiseReceipts(undefined)).toEqual([]);
    expect(sanitiseReceipts('oops')).toEqual([]);
    expect(sanitiseReceipts({ 0: good })).toEqual([]);
  });

  it('keeps well-formed items, trimming merchant and note', () => {
    expect(sanitiseReceipts([good])).toEqual([{ ...good, merchant: 'Kopitiam', note: 'lunch' }]);
  });

  it('drops malformed items and keeps the rest', () => {
    const raw = [
      good,
      null,
      42,
      { ...good, id: '' },
      { ...good, merchant: '   ' },
      { ...good, amount: -1 },
      { ...good, amount: 'four' },
      { ...good, amount: Number.NaN },
      { ...good, date: '2026-02-31' },
      { ...good, date: undefined },
    ];
    expect(sanitiseReceipts(raw)).toEqual([{ ...good, merchant: 'Kopitiam', note: 'lunch' }]);
  });

  it('maps an unknown or missing category to Other, so the spend still counts', () => {
    const { category: _omit, ...noCat } = good;
    const out = sanitiseReceipts([{ ...good, category: 'Gadgets' }, { ...noCat, id: 'r2' }]);
    expect(out.map((r) => r.category)).toEqual(['Other', 'Other']);
    expect(allTimeTotal(out)).toBe(9);
  });

  it('omits note when it is missing or blank', () => {
    const { note: _n, ...noNote } = good;
    const [a, b] = sanitiseReceipts([noNote, { ...good, id: 'r2', note: '   ' }]);
    expect(a).not.toHaveProperty('note');
    expect(b).not.toHaveProperty('note');
  });
});
