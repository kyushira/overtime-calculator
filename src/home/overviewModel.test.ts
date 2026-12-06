import { describe, expect, it } from 'vitest';
import { addCategory, addToCategory, budgetSummary, defaultBudget, sinkingFundRows, type BudgetState } from '../budget/budgetModel';
import { requiredMonthly } from '../budget/goalModel';
import type { Subscription } from '../subscriptions/subscriptionsModel';
import { upcoming } from '../subscriptions/subscriptionsModel';
import { flowShares, freePct, mergeUpcoming, paydayText } from './overviewModel';

/** Local-calendar date at noon, so day arithmetic is never shifted by DST or midnight. */
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12, 0, 0);

const sub = (name: string, nextRenewal: string, cost = 10): Subscription => ({
  id: name,
  name,
  cost,
  cycle: 'monthly',
  nextRenewal,
  paymentMethod: '',
});

/** One yearly needs category (annual amount, due month), as a budget state with the defaults. */
function yearlyState(...funds: [name: string, annual: number, dueMonth: number][]): BudgetState {
  return funds.reduce<BudgetState>(
    (state, [name, annual, dueMonth]) =>
      addCategory(state, { name, amount: 0, bucket: 'needs', yearly: true, annualAmount: annual, dueMonth }),
    defaultBudget(),
  );
}

describe('freePct', () => {
  it('is 0 when income is zero (no divide by zero, no Infinity)', () => {
    expect(freePct(500, 0)).toBe(0);
  });

  it('is 0 for a negative or non-finite income', () => {
    expect(freePct(500, -100)).toBe(0);
    expect(freePct(500, Number.NaN)).toBe(0);
    expect(freePct(500, Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('is 0 when unassigned is not finite', () => {
    expect(freePct(Number.NaN, 3000)).toBe(0);
  });

  it('is unassigned over income as a percent, to one decimal', () => {
    expect(freePct(310, 3000)).toBe(10.3);
    expect(freePct(1700, 3000)).toBe(56.7);
    expect(freePct(3000, 3000)).toBe(100);
  });

  it('is 0 when over-assigned: negative unassigned is never shown as free money', () => {
    expect(freePct(-240, 3000)).toBe(0);
  });

  it('never exceeds 100', () => {
    expect(freePct(4000, 3000)).toBe(100);
  });
});

describe('paydayText', () => {
  it('says payday today at zero', () => {
    expect(paydayText(0)).toBe('Payday today');
  });

  it('uses the singular for one day', () => {
    expect(paydayText(1)).toBe('1 day to payday');
  });

  it('uses the plural otherwise', () => {
    expect(paydayText(23)).toBe('23 days to payday');
  });

  it('treats a negative count as payday today (never shows a negative number)', () => {
    expect(paydayText(-3)).toBe('Payday today');
  });
});

describe('mergeUpcoming: subscriptions', () => {
  const today = at(2026, 12, 6);

  it('lists subscription renewals soonest first with date, amount and kind', () => {
    const subs = [sub('Netflix', '2026-12-20', 17.98), sub('Spotify', '2026-12-08', 10.9)];
    const merged = mergeUpcoming(upcoming(subs, today, 30), [], today);
    expect(merged.map((e) => e.name)).toEqual(['Spotify', 'Netflix']);
    expect(merged[0]).toMatchObject({ kind: 'subscription', dateLabel: '8 Dec 2026', amount: 10.9 });
    expect(merged[1]).toMatchObject({ kind: 'subscription', dateLabel: '20 Dec 2026', amount: 17.98 });
  });

  it('keeps only renewals within 30 days, including day 30 and excluding day 31', () => {
    const subs = [sub('Day30', '2027-01-05'), sub('Day31', '2027-01-06'), sub('Past', '2026-12-01')];
    const merged = mergeUpcoming(upcoming(subs, today, 30), [], today);
    expect(merged.map((e) => e.name)).toEqual(['Day30']);
  });

  it('treats a renewal due today as day 0', () => {
    const merged = mergeUpcoming(upcoming([sub('Today', '2026-12-06')], today, 30), [], today);
    expect(merged).toHaveLength(1);
    expect(merged[0].dateLabel).toBe('6 Dec 2026');
    expect(merged[0].sortKey).toBe(Math.round(Date.UTC(2026, 11, 6) / 86_400_000));
  });

  it('ignores entries outside the 0..30 window even if passed in directly', () => {
    const items = [
      { sub: sub('Old', '2026-11-01'), days: -35 },
      { sub: sub('Far', '2027-03-01'), days: 85 },
      { sub: sub('Soon', '2026-12-10'), days: 4 },
    ];
    expect(mergeUpcoming(items, [], today).map((e) => e.name)).toEqual(['Soon']);
  });

  it('counts a non-finite cost as 0', () => {
    const merged = mergeUpcoming([{ sub: { ...sub('Broken', '2026-12-10'), cost: Number.NaN }, days: 4 }], [], today);
    expect(merged[0].amount).toBe(0);
  });
});

describe('mergeUpcoming: sinking funds', () => {
  it('includes funds due this month and next month, and excludes the rest', () => {
    // Today is Dec 2026. Dec = this month, Jan = next month, Nov/Feb/Jun are outside the window.
    const today = at(2026, 12, 6);
    const state = yearlyState(
      ['Dec fund', 600, 12],
      ['Jan fund', 1200, 1],
      ['Nov fund', 300, 11],
      ['Feb fund', 300, 2],
      ['Jun fund', 300, 6],
    );
    const rows = sinkingFundRows(state, today);
    const merged = mergeUpcoming([], rows, today);
    expect(merged.map((e) => e.name)).toEqual(['Dec fund', 'Jan fund']);
    expect(merged.every((e) => e.kind === 'sinking')).toBe(true);
  });

  it('wraps December to January into the next year', () => {
    const today = at(2026, 12, 6);
    const rows = sinkingFundRows(yearlyState(['Insurance', 1200, 1]), today);
    const merged = mergeUpcoming([], rows, today);
    expect(merged).toHaveLength(1);
    expect(merged[0].dateLabel).toBe('Due Jan 2027');
    expect(merged[0].amount).toBe(1200);
  });

  it('dates a fund due next month in the same year when there is no wrap', () => {
    const today = at(2026, 5, 20);
    const rows = sinkingFundRows(yearlyState(['Fund', 480, 6]), today);
    expect(mergeUpcoming([], rows, today)[0].dateLabel).toBe('Due Jun 2026');
  });

  it('a fund due this month sorts as today, so it comes before a later renewal', () => {
    const today = at(2026, 12, 6);
    const rows = sinkingFundRows(yearlyState(['Fund', 600, 12]), today);
    const merged = mergeUpcoming(upcoming([sub('Later', '2026-12-15')], today, 30), rows, today);
    expect(merged.map((e) => e.name)).toEqual(['Fund', 'Later']);
  });

  it('a fund due next month sorts after this month renewals but before a renewal the month after', () => {
    const today = at(2026, 12, 6);
    const rows = sinkingFundRows(yearlyState(['Jan fund', 600, 1]), today);
    // Jan 2027 is day 26 from Dec 6, so a renewal on Dec 28 (day 22) sorts first.
    const merged = mergeUpcoming(upcoming([sub('Dec 28', '2026-12-28')], today, 30), rows, today);
    expect(merged.map((e) => e.name)).toEqual(['Dec 28', 'Jan fund']);
  });
});

describe('mergeUpcoming: mixed and empty', () => {
  it('interleaves subscriptions and sinking funds by date, soonest first', () => {
    const today = at(2026, 12, 6);
    const rows = sinkingFundRows(yearlyState(['Jan fund', 600, 1]), today);
    const subs = upcoming([sub('A', '2026-12-10'), sub('B', '2026-12-25')], today, 30);
    const merged = mergeUpcoming(subs, rows, today);
    expect(merged.map((e) => `${e.kind}:${e.name}`)).toEqual(['subscription:A', 'subscription:B', 'sinking:Jan fund']);
  });

  it('returns an empty list when nothing is due', () => {
    const today = at(2026, 12, 6);
    expect(mergeUpcoming([], [], today)).toEqual([]);
  });

  it('returns an empty list when only far-off funds exist', () => {
    const today = at(2026, 12, 6);
    const rows = sinkingFundRows(yearlyState(['Jun fund', 600, 6]), today);
    expect(mergeUpcoming([], rows, today)).toEqual([]);
  });

  it('handles a Dec to Jan month boundary on the 31st of December', () => {
    const today = at(2026, 12, 31);
    const rows = sinkingFundRows(yearlyState(['Jan fund', 600, 1]), today);
    expect(mergeUpcoming([], rows, today)[0].dateLabel).toBe('Due Jan 2027');
  });
});

describe('flowShares', () => {
  it('gives null shares and 0 free when there is no income', () => {
    const summary = budgetSummary(defaultBudget(), 0, null, 0);
    expect(flowShares(summary)).toEqual({ needs: null, wants: null, savings: null, free: 0 });
  });

  it('returns each bucket share of income and the free share', () => {
    let state = defaultBudget();
    state = addToCategory(state, 'food', 600);
    state = addToCategory(state, 'shopping', 300);
    state = addToCategory(state, 'general-savings', 200);
    const summary = budgetSummary(state, 100, null, 3000);
    // Needs = food 600 + subscriptions 100 = 700 (23.3%). Wants = 300 (10%). Savings = 200 (6.7%).
    // Budgeted = 700 + 300 + 200 = 1200. Unassigned = 3000 − 1200 = 1800 (60% free).
    expect(flowShares(summary)).toEqual({ needs: 23.3, wants: 10, savings: 6.7, free: 60 });
  });

  it('reports 0 free when over-assigned, and keeps the bucket shares above 100 in total', () => {
    const state = addToCategory(defaultBudget(), 'food', 1200);
    const summary = budgetSummary(state, 0, null, 1000);
    const flow = flowShares(summary);
    expect(flow.free).toBe(0);
    expect(flow.needs).toBe(120);
  });

  it('counts the savings goal contribution in the savings share', () => {
    const goal = { v: 1 as const, name: 'Trip', targetAmount: 3000, targetMonth: '2027-12', saved: 0, contribution: 300 };
    expect(requiredMonthly(goal, new Date(2026, 11, 6))).toBeGreaterThan(0);
    const summary = budgetSummary(defaultBudget(), 0, goal, 3000);
    expect(flowShares(summary).savings).toBe(10);
  });
});
