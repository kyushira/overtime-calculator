import { describe, expect, it } from 'vitest';
import type { Receipt } from '../receipts/receiptsModel';
import {
  availableCategories,
  BUDGET_STORAGE_KEY,
  budgetSummary,
  categoryRows,
  emptyBudgets,
  removeBudget,
  sanitiseBudgets,
  totalBudgeted,
  unbudgetedSpending,
  upsertBudget,
  type BudgetsState,
} from './budgetModel';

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

function state(...entries: [Receipt['category'], number][]): BudgetsState {
  return entries.reduce((s, [c, a]) => upsertBudget(s, c, a), emptyBudgets());
}

describe('storage key', () => {
  it('uses the agreed localStorage key', () => {
    expect(BUDGET_STORAGE_KEY).toBe('otcalc.budget.v1');
  });
});

describe('categoryRows', () => {
  it('computes remaining as budget minus this month spend', () => {
    const s = state(['Food', 300]);
    const rs = [rcpt({ id: 'a', category: 'Food', amount: 120.5, date: '2026-11-03' })];
    expect(categoryRows(s, rs, TODAY)).toEqual([
      { category: 'Food', budget: 300, spent: 120.5, remaining: 179.5, over: false, progress: 120.5 / 300 },
    ]);
  });

  it('shows zero spent and full remaining for a budgeted category with no receipts', () => {
    const [row] = categoryRows(state(['Transport', 80]), [], TODAY);
    expect(row).toMatchObject({ spent: 0, remaining: 80, over: false, progress: 0 });
  });

  it('flags over budget when spent is above the budget, with negative remaining', () => {
    const s = state(['Bills', 100]);
    const rs = [rcpt({ id: 'a', category: 'Bills', amount: 130, date: '2026-11-05' })];
    const [row] = categoryRows(s, rs, TODAY);
    expect(row).toMatchObject({ spent: 130, remaining: -30, over: true, progress: 1 });
  });

  it('is not over when spent equals the budget exactly', () => {
    const s = state(['Bills', 100]);
    const rs = [rcpt({ id: 'a', category: 'Bills', amount: 100, date: '2026-11-05' })];
    const [row] = categoryRows(s, rs, TODAY);
    expect(row).toMatchObject({ remaining: 0, over: false, progress: 1 });
  });

  it('clamps progress to 1 when spent is far above the budget', () => {
    const s = state(['Shopping', 50]);
    const rs = [rcpt({ id: 'a', category: 'Shopping', amount: 500, date: '2026-11-05' })];
    expect(categoryRows(s, rs, TODAY)[0].progress).toBe(1);
  });

  it('ignores receipts from other months and other categories', () => {
    const s = state(['Food', 200]);
    const rs = [
      rcpt({ id: 'prev', category: 'Food', amount: 99, date: '2026-10-31' }),
      rcpt({ id: 'next', category: 'Food', amount: 99, date: '2026-12-01' }),
      rcpt({ id: 'other', category: 'Health', amount: 99, date: '2026-11-04' }),
    ];
    expect(categoryRows(s, rs, TODAY)[0]).toMatchObject({ spent: 0, remaining: 200, over: false });
  });

  it('keeps float sums clean: 0.1 + 0.2 spent is 0.3, not 0.30000000000000004', () => {
    const s = state(['Food', 1]);
    const rs = [
      rcpt({ id: 'a', category: 'Food', amount: 0.1, date: '2026-11-02' }),
      rcpt({ id: 'b', category: 'Food', amount: 0.2, date: '2026-11-03' }),
    ];
    expect(categoryRows(s, rs, TODAY)[0]).toMatchObject({ spent: 0.3, remaining: 0.7 });
  });

  it('returns rows in CATEGORIES display order', () => {
    const s = state(['Other', 5], ['Food', 5], ['Bills', 5]);
    expect(categoryRows(s, [], TODAY).map((r) => r.category)).toEqual(['Food', 'Bills', 'Other']);
  });
});

describe('budgetSummary', () => {
  it('totals budgeted, spent this month, and remaining', () => {
    const s = state(['Food', 300], ['Transport', 100]);
    const rs = [
      rcpt({ id: 'a', category: 'Food', amount: 150, date: '2026-11-03' }),
      rcpt({ id: 'b', category: 'Shopping', amount: 50, date: '2026-11-04' }),
    ];
    expect(budgetSummary(s, rs, TODAY)).toEqual({
      budgeted: 400,
      spent: 200,
      remaining: 200,
      over: false,
      overBy: 0,
    });
  });

  it('counts unbudgeted spend in the total spent, so it can tip the summary over', () => {
    const s = state(['Food', 100]);
    const rs = [rcpt({ id: 'a', category: 'Entertainment', amount: 130, date: '2026-11-04' })];
    expect(budgetSummary(s, rs, TODAY)).toEqual({
      budgeted: 100,
      spent: 130,
      remaining: -30,
      over: true,
      overBy: 30,
    });
  });

  it('reports zero overBy when spent equals budgeted', () => {
    const s = state(['Food', 50]);
    const rs = [rcpt({ id: 'a', category: 'Food', amount: 50, date: '2026-11-04' })];
    expect(budgetSummary(s, rs, TODAY)).toMatchObject({ over: false, overBy: 0, remaining: 0 });
  });

  it('is all zeros with no budgets and no receipts', () => {
    expect(budgetSummary(emptyBudgets(), [], TODAY)).toEqual({
      budgeted: 0,
      spent: 0,
      remaining: 0,
      over: false,
      overBy: 0,
    });
  });
});

describe('unbudgetedSpending', () => {
  it('groups this month spend in categories with no budget, largest first', () => {
    const s = state(['Food', 100]);
    const rs = [
      rcpt({ id: 'a', category: 'Transport', amount: 40, date: '2026-11-02' }),
      rcpt({ id: 'b', category: 'Shopping', amount: 90, date: '2026-11-03' }),
      rcpt({ id: 'c', category: 'Shopping', amount: 20, date: '2026-11-20' }),
    ];
    expect(unbudgetedSpending(s, rs, TODAY)).toEqual([
      { category: 'Shopping', amount: 110 },
      { category: 'Transport', amount: 40 },
    ]);
  });

  it('excludes budgeted categories even when they have spend', () => {
    const s = state(['Food', 100]);
    const rs = [rcpt({ id: 'a', category: 'Food', amount: 500, date: '2026-11-03' })];
    expect(unbudgetedSpending(s, rs, TODAY)).toEqual([]);
  });

  it('excludes other months and omits zero-spend categories', () => {
    const rs = [
      rcpt({ id: 'a', category: 'Health', amount: 0, date: '2026-11-03' }),
      rcpt({ id: 'b', category: 'Bills', amount: 75, date: '2026-09-30' }),
    ];
    expect(unbudgetedSpending(emptyBudgets(), rs, TODAY)).toEqual([]);
  });
});

describe('totalBudgeted', () => {
  it('sums the monthly budgets', () => {
    expect(totalBudgeted(state(['Food', 300.1], ['Bills', 0.2]))).toBe(300.3);
  });

  it('is zero with no budgets', () => {
    expect(totalBudgeted(emptyBudgets())).toBe(0);
  });
});

describe('upsertBudget / removeBudget / availableCategories', () => {
  it('adds a budget for a new category, in display order', () => {
    const s = upsertBudget(upsertBudget(emptyBudgets(), 'Bills', 60), 'Food', 200);
    expect(s.budgets).toEqual([
      { category: 'Food', amount: 200 },
      { category: 'Bills', amount: 60 },
    ]);
  });

  it('replaces the amount when the category is already budgeted (one entry per category)', () => {
    const s = upsertBudget(state(['Food', 200]), 'Food', 250);
    expect(s.budgets).toEqual([{ category: 'Food', amount: 250 }]);
  });

  it('does not mutate the state it is given', () => {
    const before = state(['Food', 200]);
    upsertBudget(before, 'Food', 999);
    removeBudget(before, 'Food');
    expect(before.budgets).toEqual([{ category: 'Food', amount: 200 }]);
  });

  it('leaves the state unchanged for a non-positive or non-finite amount', () => {
    const s = state(['Food', 200]);
    expect(upsertBudget(s, 'Food', 0)).toBe(s);
    expect(upsertBudget(s, 'Food', -5)).toBe(s);
    expect(upsertBudget(s, 'Food', Number.NaN)).toBe(s);
    expect(upsertBudget(s, 'Food', 0.004)).toBe(s); // rounds to 0 cents
  });

  it('rounds the stored amount to cents', () => {
    expect(upsertBudget(emptyBudgets(), 'Food', 10.456).budgets).toEqual([{ category: 'Food', amount: 10.46 }]);
  });

  it('removes a budget and treats removing an absent category as a no-op', () => {
    const s = state(['Food', 200], ['Bills', 60]);
    expect(removeBudget(s, 'Food').budgets).toEqual([{ category: 'Bills', amount: 60 }]);
    expect(removeBudget(s, 'Health')).toEqual(s);
  });

  it('lists the categories without a budget, in display order, for the add picker', () => {
    const s = state(['Bills', 60], ['Food', 200]);
    expect(availableCategories(s)).toEqual(['Transport', 'Shopping', 'Health', 'Entertainment', 'Other']);
    expect(availableCategories(emptyBudgets())).toHaveLength(7);
  });
});

describe('sanitiseBudgets', () => {
  const good = { category: 'Food', amount: 200 };

  it('returns an empty state for anything that is not an object with a budgets array', () => {
    expect(sanitiseBudgets(null)).toEqual(emptyBudgets());
    expect(sanitiseBudgets(undefined)).toEqual(emptyBudgets());
    expect(sanitiseBudgets('oops')).toEqual(emptyBudgets());
    expect(sanitiseBudgets([good])).toEqual(emptyBudgets());
    expect(sanitiseBudgets({ v: 1, budgets: 'nope' })).toEqual(emptyBudgets());
  });

  it('keeps well-formed entries', () => {
    expect(sanitiseBudgets({ v: 1, budgets: [good] })).toEqual({ v: 1, budgets: [good] });
  });

  it('drops unknown categories, non-numeric and non-positive amounts, and non-objects', () => {
    const raw = {
      v: 1,
      budgets: [
        good,
        null,
        'Food',
        { category: 'Gadgets', amount: 10 },
        { category: 'Bills', amount: 0 },
        { category: 'Bills', amount: -4 },
        { category: 'Bills', amount: '60' },
        { category: 'Bills', amount: Number.NaN },
        { category: 'Bills', amount: Number.POSITIVE_INFINITY },
        { category: 'Bills', amount: 0.001 },
      ],
    };
    expect(sanitiseBudgets(raw)).toEqual({ v: 1, budgets: [good] });
  });

  it('keeps only the first entry for a duplicated category', () => {
    const raw = { v: 1, budgets: [good, { category: 'Food', amount: 999 }] };
    expect(sanitiseBudgets(raw)).toEqual({ v: 1, budgets: [good] });
  });

  it('sorts kept entries into display order', () => {
    const raw = { v: 1, budgets: [{ category: 'Other', amount: 5 }, good] };
    expect(sanitiseBudgets(raw).budgets.map((b) => b.category)).toEqual(['Food', 'Other']);
  });
});
