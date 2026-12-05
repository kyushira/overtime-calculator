import { describe, expect, it } from 'vitest';
import { emptyBudgets, upsertBudget, type BudgetsState, type Category } from './budgetModel';
import { committedFlexibleSplit, daysToPayday, donutSlices, nextPayday, ordinal } from './dashboardModel';

function plan(...entries: [Category, number][]): BudgetsState {
  return entries.reduce((s, [c, a]) => upsertBudget(s, c, a), emptyBudgets());
}

/** Bills 300, Food 400, Transport 100 (= 800 budgeted), subscriptions 50 → 850 committed + flexible. */
const PLAN = plan(['Bills', 300], ['Food', 400], ['Transport', 100]);
const SUBS = 50;

describe('daysToPayday', () => {
  it('is 0 when today is payday', () => {
    expect(daysToPayday(new Date(2026, 11, 28), 28)).toBe(0);
  });

  it('counts to a later day this month', () => {
    expect(daysToPayday(new Date(2026, 11, 5), 28)).toBe(23);
  });

  it('rolls to next month when payday has passed', () => {
    // Dec 30 → Jan 28 2027 is 1 (to 31 Dec) + 28 = 29 days.
    expect(daysToPayday(new Date(2026, 11, 30), 28)).toBe(29);
  });

  it('crosses the year boundary', () => {
    expect(daysToPayday(new Date(2026, 11, 31), 1)).toBe(1);
    expect(daysToPayday(new Date(2027, 0, 1), 28)).toBe(27);
  });

  it('clamps payDay 31 to the last day of February (non-leap)', () => {
    expect(daysToPayday(new Date(2027, 1, 1), 31)).toBe(27); // Feb 28
    expect(daysToPayday(new Date(2027, 1, 28), 31)).toBe(0);
    expect(daysToPayday(new Date(2027, 2, 1), 31)).toBe(30); // Mar 31
  });

  it('clamps payDay 30 to 29 Feb in a leap year', () => {
    expect(daysToPayday(new Date(2028, 1, 1), 30)).toBe(28);
  });

  it('clamps payDay 31 to 30 in a 30-day month', () => {
    expect(daysToPayday(new Date(2027, 3, 1), 31)).toBe(29); // Apr 30
  });

  it('treats an out-of-range or non-finite payDay as 1..31 or the default 28', () => {
    expect(daysToPayday(new Date(2026, 11, 5), 0)).toBe(27); // clamps to 1 → Jan 1
    expect(daysToPayday(new Date(2026, 11, 5), 40)).toBe(26); // clamps to 31 → Dec 31
    expect(daysToPayday(new Date(2026, 11, 5), Number.NaN)).toBe(23); // default 28
  });
});

describe('nextPayday', () => {
  it('returns the next payday as a local midnight date', () => {
    expect(nextPayday(new Date(2026, 11, 30), 28)).toEqual(new Date(2027, 0, 28));
    expect(nextPayday(new Date(2026, 11, 5), 28)).toEqual(new Date(2026, 11, 28));
  });
});

describe('ordinal', () => {
  it('gives the right suffix, including the 11th–13th exceptions', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 28, 31, 111].map(ordinal)).toEqual([
      '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '28th', '31st', '111th',
    ]);
  });
});

describe('committedFlexibleSplit', () => {
  it('splits committed (Subscriptions + Bills), flexible (rest) and unassigned (income − budgeted)', () => {
    const s = committedFlexibleSplit(PLAN, SUBS, 2000);
    expect(s.committed).toBe(350);
    expect(s.flexible).toBe(500);
    expect(s.unassigned).toBe(1150);
    expect(s.total).toBe(2000);
    expect(s.committedPct).toBeCloseTo(0.175, 4);
    expect(s.flexiblePct).toBeCloseTo(0.25, 4);
    expect(s.unassignedPct).toBeCloseTo(0.575, 4);
  });

  it('over budget: no unassigned, and the bar is the budgeted total', () => {
    const s = committedFlexibleSplit(PLAN, SUBS, 500);
    expect(s.unassigned).toBe(0);
    expect(s.total).toBe(850);
    expect(s.committedPct + s.flexiblePct).toBeCloseTo(1, 4);
    expect(s.unassignedPct).toBe(0);
  });

  it('zero income: the bar is the budgeted total and nothing divides by zero', () => {
    const s = committedFlexibleSplit(PLAN, SUBS, 0);
    expect(s.unassigned).toBe(0);
    expect(s.total).toBe(850);
    expect(Number.isFinite(s.committedPct)).toBe(true);
  });

  it('nothing planned and no income gives all zeros', () => {
    const s = committedFlexibleSplit(emptyBudgets(), 0, 0);
    expect(s).toEqual({ committed: 0, flexible: 0, unassigned: 0, total: 0, committedPct: 0, flexiblePct: 0, unassignedPct: 0 });
  });
});

describe('donutSlices', () => {
  it('orders slices committed → flexible → unassigned and fractions sum to 1', () => {
    const d = donutSlices(PLAN, SUBS, 2000);
    expect(d.slices.map((s) => [s.key, s.amount, s.group])).toEqual([
      ['subscriptions', 50, 'committed'],
      ['Bills', 300, 'committed'],
      ['Food', 400, 'flexible'],
      ['Transport', 100, 'flexible'],
      ['unassigned', 1150, 'unassigned'],
    ]);
    expect(d.total).toBe(2000);
    expect(d.overBy).toBe(0);
    expect(d.centre).toBeCloseTo(0.575, 4);
    expect(d.slices.reduce((s, x) => s + x.fraction, 0)).toBeCloseTo(1, 3);
    expect(d.slices.find((s) => s.key === 'Food')?.fraction).toBeCloseTo(0.2, 4);
  });

  it('over budget: fractions over the budgeted total, no unassigned slice, overBy set, centre 0', () => {
    const d = donutSlices(PLAN, SUBS, 500);
    expect(d.slices.map((s) => s.key)).toEqual(['subscriptions', 'Bills', 'Food', 'Transport']);
    expect(d.total).toBe(850);
    expect(d.overBy).toBe(350);
    expect(d.centre).toBe(0);
    expect(d.slices.reduce((s, x) => s + x.fraction, 0)).toBeCloseTo(1, 3);
    expect(d.slices.find((s) => s.key === 'Bills')?.fraction).toBeCloseTo(300 / 850, 3);
  });

  it('zero income with a plan: over budget and no centre value (no NaN)', () => {
    const d = donutSlices(PLAN, SUBS, 0);
    expect(d.overBy).toBe(850);
    expect(d.centre).toBeNull();
    expect(d.slices.some((s) => s.key === 'unassigned')).toBe(false);
  });

  it('empty: nothing budgeted and no income gives no slices and no NaN', () => {
    const d = donutSlices(emptyBudgets(), 0, 0);
    expect(d).toEqual({ slices: [], total: 0, overBy: 0, centre: null });
  });

  it('income with nothing planned is one full unassigned slice', () => {
    const d = donutSlices(emptyBudgets(), 0, 2000);
    expect(d.slices).toEqual([{ key: 'unassigned', label: 'Unassigned', amount: 2000, group: 'unassigned', fraction: 1 }]);
    expect(d.centre).toBe(1);
  });

  it('omits Subscriptions when the total is zero', () => {
    const d = donutSlices(PLAN, 0, 2000);
    expect(d.slices.some((s) => s.key === 'subscriptions')).toBe(false);
  });
});
