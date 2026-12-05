import { describe, expect, it } from 'vitest';
import type { Receipt } from '../receipts/receiptsModel';
import type { FormState } from '../types/form';
import type { PayrollConfig } from '../types/payroll';
import { computePay } from '../utils/computePay';
import { applyHoldOption, tapDay } from '../utils/dayLog';
import { DEFAULT_CONFIG } from '../utils/defaults';
import { calculatePay, targetBase } from '../utils/payroll';
import {
  availableCategories,
  BUDGET_STORAGE_KEY,
  budgetSummary,
  categoryRows,
  emptyBudgets,
  monthlyIncome,
  removeBudget,
  sanitiseBudgets,
  savingsRate,
  totalBudgeted,
  unbudgetedSpending,
  upsertBudget,
  type BudgetsState,
} from './budgetModel';

const TODAY = new Date(2026, 10, 26); // 26 Nov 2026, local time

/**
 * DEFAULT_CONFIG target base: 22 normal shifts × S$15 = 330, + basic 3000 + transport 100 = gross 3430.
 * CPF = floor(20% × 3430) = 686. Deductions MBF 5 + Mendaki 5 = 10. Net = 3430 − 686 − 10 = 2734.
 */
const DEFAULT_INCOME = 2734;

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
      {
        category: 'Food',
        budget: 300,
        spent: 120.5,
        remaining: 179.5,
        over: false,
        progress: 120.5 / 300,
        pace: { day: 26, daysInMonth: 30, elapsedPct: 26 / 30, usedPct: 120.5 / 300, ahead: false },
      },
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

describe('categoryRows burn pace', () => {
  const MID_NOV = new Date(2026, 10, 15); // 15 Nov 2026, local: 15 of 30 days, 50% elapsed

  it('reports day, days in month, elapsed and used share, and ahead when used is past elapsed', () => {
    const s = state(['Food', 200]);
    const rs = [rcpt({ id: 'a', category: 'Food', amount: 150, date: '2026-11-10' })];
    expect(categoryRows(s, rs, MID_NOV)[0].pace).toEqual({
      day: 15,
      daysInMonth: 30,
      elapsedPct: 0.5,
      usedPct: 0.75,
      ahead: true,
    });
  });

  it('is not ahead when used share is below the elapsed share', () => {
    const s = state(['Food', 200]);
    const rs = [rcpt({ id: 'a', category: 'Food', amount: 80, date: '2026-11-10' })];
    expect(categoryRows(s, rs, MID_NOV)[0].pace).toMatchObject({ usedPct: 0.4, ahead: false });
  });

  it('is not ahead when used share exactly equals the elapsed share', () => {
    const s = state(['Food', 200]);
    const rs = [rcpt({ id: 'a', category: 'Food', amount: 100, date: '2026-11-10' })];
    expect(categoryRows(s, rs, MID_NOV)[0].pace).toMatchObject({ usedPct: 0.5, elapsedPct: 0.5, ahead: false });
  });

  it('does not clamp usedPct when over budget, so 250 of 100 is 2.5', () => {
    const s = state(['Bills', 100]);
    const rs = [rcpt({ id: 'a', category: 'Bills', amount: 250, date: '2026-11-03' })];
    const [row] = categoryRows(s, rs, MID_NOV);
    expect(row.pace).toMatchObject({ usedPct: 2.5, ahead: true });
    expect(row.progress).toBe(1);
  });

  it('uses the real month length: 31 for Jan, 28 for Feb 2026, 30 for Apr, 29 for Feb 2028', () => {
    const s = state(['Food', 100]);
    const daysIn = (d: Date) => categoryRows(s, [], d)[0].pace.daysInMonth;
    expect(daysIn(new Date(2026, 0, 10))).toBe(31);
    expect(daysIn(new Date(2026, 1, 10))).toBe(28);
    expect(daysIn(new Date(2026, 3, 10))).toBe(30);
    expect(daysIn(new Date(2028, 1, 10))).toBe(29);
  });

  it('on the last day of the month, elapsed is 1', () => {
    const [row] = categoryRows(state(['Food', 100]), [], new Date(2026, 0, 31));
    expect(row.pace).toMatchObject({ day: 31, daysInMonth: 31, elapsedPct: 1, ahead: false });
  });

  it('guards a zero budget from a hand-built state: used is 1 if anything is spent, else 0', () => {
    const zero: BudgetsState = { v: 1, budgets: [{ category: 'Food', amount: 0 }] };
    const rs = [rcpt({ id: 'a', category: 'Food', amount: 5, date: '2026-11-03' })];
    expect(categoryRows(zero, rs, MID_NOV)[0].pace.usedPct).toBe(1);
    expect(categoryRows(zero, [], MID_NOV)[0].pace.usedPct).toBe(0);
  });
});

/** A config with some fields replaced; rules and cpf are merged shallowly. */
function configWith(p: { rules?: Partial<PayrollConfig['rules']>; defaultDeductions?: PayrollConfig['defaultDeductions'] }): PayrollConfig {
  return {
    ...DEFAULT_CONFIG,
    rules: { ...DEFAULT_CONFIG.rules, ...p.rules },
    defaultDeductions: p.defaultDeductions ?? DEFAULT_CONFIG.defaultDeductions,
  };
}

describe('monthlyIncome', () => {
  it('equals the Pay module net for the fixed target base with zero OT', () => {
    const expected = calculatePay({ ...targetBase(DEFAULT_CONFIG), weekdayOtHours: 0, saturdayShifts: 0, sundayShifts: 0 }, DEFAULT_CONFIG).net;
    expect(monthlyIncome(null, DEFAULT_CONFIG)).toBe(expected);
  });

  it('is S$2,734.00 for DEFAULT_CONFIG (basic + transport + 22 shifts × S$15 − CPF − MBF/Mendaki)', () => {
    expect(monthlyIncome(null, DEFAULT_CONFIG)).toBe(DEFAULT_INCOME);

    // Decompose the same figure from the PayResult fields.
    const r = calculatePay({ ...targetBase(DEFAULT_CONFIG), weekdayOtHours: 0, saturdayShifts: 0, sundayShifts: 0 }, DEFAULT_CONFIG);
    const amt = (key: string) => r.earnings.find((e) => e.key === key)?.amount ?? 0;
    const otherDeductions = r.otherDeductions.reduce((s, d) => s + d.amount, 0);
    expect(amt('basic') + amt('transport') + amt('shift-allowance') - r.cpf - otherDeductions).toBe(DEFAULT_INCOME);
    expect([amt('shift-allowance'), r.cpf, otherDeductions]).toEqual([330, 686, 10]);
  });

  it('changes with the base salary', () => {
    // gross 4430 → CPF floor(886) → net 4430 − 886 − 10 = 3534
    expect(monthlyIncome(null, configWith({ rules: { basicSalary: 4000 } }))).toBe(3534);
  });

  it('ignores OT rules and multipliers: only the base pay counts', () => {
    const otChanged = configWith({
      rules: { weekdayOtMultiplier: 3, weekdayOtHoursPerDay: 2, saturdayMultiplier: 9, sundayMultiplier: 9 },
    });
    expect(monthlyIncome(null, otChanged)).toBe(DEFAULT_INCOME);
  });

  it('is 0 (no throw) for a config with no pay at all', () => {
    const none = configWith({
      rules: { basicSalary: 0, transportAllowance: 0, shiftAllowancePerShift: 0 },
      defaultDeductions: [],
    });
    expect(monthlyIncome(null, none)).toBe(0);
  });

  it('is 0 when the Pay net is not finite', () => {
    expect(monthlyIncome(null, configWith({ rules: { basicSalary: Number.NaN } }))).toBe(0);
  });
});

/** A Pay form for the Oct 2026 payout (cycle 14 Sep – 13 Oct 2026), defaults otherwise. */
function payForm(over: Partial<FormState> = {}): FormState {
  return {
    year: '2026',
    month: '10',
    normalShifts: '22',
    inputMode: 'totals',
    weekdayOtHours: '',
    saturdayShifts: '',
    sundayShifts: '',
    publicHolidayShifts: '',
    entries: [],
    customDeductions: [],
    targetNet: '',
    ...over,
  };
}

describe('monthlyIncome with the live Pay form', () => {
  it('manual OT form: equals the Pay net including OT, and is above the base net', () => {
    const form = payForm({ weekdayOtHours: '10', saturdayShifts: '1', sundayShifts: '2' });
    const net = computePay(form, DEFAULT_CONFIG).result.net;
    expect(monthlyIncome(form, DEFAULT_CONFIG)).toBe(net);
    expect(monthlyIncome(form, DEFAULT_CONFIG)).toBeGreaterThan(monthlyIncome(null, DEFAULT_CONFIG));
  });

  it('calendar (log) form: equals the Pay net from the entries', () => {
    let entries = tapDay([], '2026-09-16'); // Wed: worked
    entries = applyHoldOption(entries, '2026-09-15', 'otLong'); // Tue: worked + long OT
    entries = tapDay(entries, '2026-09-19'); // Sat: worked
    entries = tapDay(entries, '2026-09-20'); // Sun: worked
    const form = payForm({ inputMode: 'log', entries });
    const computed = computePay(form, DEFAULT_CONFIG);
    expect(computed.fromCalendar).toBe(true);
    expect(computed.quantities).toEqual({ weekdayOtHours: 1.25, saturdayShifts: 1, sundayShifts: 1 });
    expect(monthlyIncome(form, DEFAULT_CONFIG)).toBe(computed.result.net);
  });

  it('null or undefined form falls back to the base net', () => {
    expect(monthlyIncome(undefined, DEFAULT_CONFIG)).toBe(DEFAULT_INCOME);
    expect(monthlyIncome(null, DEFAULT_CONFIG)).toBe(DEFAULT_INCOME);
  });

  it('is 0 when the form net is not finite', () => {
    const broken = configWith({ rules: { basicSalary: Number.NaN } });
    expect(monthlyIncome(payForm(), broken)).toBe(0);
  });
});

describe('budgetSummary', () => {
  it('totals income, budgeted, spent this month, remaining, and left after spending', () => {
    const s = state(['Food', 300], ['Transport', 100]);
    const rs = [
      rcpt({ id: 'a', category: 'Food', amount: 150, date: '2026-11-03' }),
      rcpt({ id: 'b', category: 'Shopping', amount: 50, date: '2026-11-04' }),
    ];
    expect(budgetSummary(s, rs, TODAY, DEFAULT_CONFIG)).toEqual({
      income: DEFAULT_INCOME,
      budgeted: 400,
      spent: 200,
      remaining: 200,
      over: false,
      overBy: 0,
      leftAfterSpending: DEFAULT_INCOME - 200,
      savingsRate: 0.9268,
    });
  });

  it('counts unbudgeted spend in the total spent, so it can tip the summary over', () => {
    const s = state(['Food', 100]);
    const rs = [rcpt({ id: 'a', category: 'Entertainment', amount: 130, date: '2026-11-04' })];
    expect(budgetSummary(s, rs, TODAY, DEFAULT_CONFIG)).toEqual({
      income: DEFAULT_INCOME,
      budgeted: 100,
      spent: 130,
      remaining: -30,
      over: true,
      overBy: 30,
      leftAfterSpending: DEFAULT_INCOME - 130,
      savingsRate: 0.9525,
    });
  });

  it('reports zero overBy when spent equals budgeted', () => {
    const s = state(['Food', 50]);
    const rs = [rcpt({ id: 'a', category: 'Food', amount: 50, date: '2026-11-04' })];
    expect(budgetSummary(s, rs, TODAY, DEFAULT_CONFIG)).toMatchObject({ over: false, overBy: 0, remaining: 0 });
  });

  it('with no receipts, spent is 0 and left after spending equals income', () => {
    const s = state(['Food', 100]);
    expect(budgetSummary(s, [], TODAY, DEFAULT_CONFIG)).toMatchObject({
      spent: 0,
      leftAfterSpending: DEFAULT_INCOME,
      income: DEFAULT_INCOME,
    });
  });

  it('goes negative in left after spending when spent exceeds income', () => {
    const rs = [rcpt({ id: 'a', category: 'Other', amount: 2800, date: '2026-11-04' })];
    expect(budgetSummary(emptyBudgets(), rs, TODAY, DEFAULT_CONFIG).leftAfterSpending).toBe(DEFAULT_INCOME - 2800);
    expect(budgetSummary(emptyBudgets(), rs, TODAY, DEFAULT_CONFIG).leftAfterSpending).toBe(-66);
  });

  it('is zero income with no budgets and no receipts, and no throw for a zero-pay config', () => {
    const none = configWith({
      rules: { basicSalary: 0, transportAllowance: 0, shiftAllowancePerShift: 0 },
      defaultDeductions: [],
    });
    expect(budgetSummary(emptyBudgets(), [], TODAY, none)).toEqual({
      income: 0,
      budgeted: 0,
      spent: 0,
      remaining: 0,
      over: false,
      overBy: 0,
      leftAfterSpending: 0,
      savingsRate: null,
    });
  });
});

describe('savingsRate', () => {
  it('is (income − spent) / income', () => {
    expect(savingsRate(5000, 1234.56)).toBe(0.7531);
  });

  it('is negative when spending exceeds income (not clamped)', () => {
    expect(savingsRate(2734, 2800)).toBe(-0.0241);
  });

  it('is 0 when spending equals income exactly', () => {
    expect(savingsRate(1000, 1000)).toBe(0);
  });

  it('is null when income is zero, so there is no ratio to show', () => {
    expect(savingsRate(0, 0)).toBeNull();
    expect(savingsRate(0, 250)).toBeNull();
  });

  it('rounds to 4 decimal places', () => {
    expect(savingsRate(3, 1)).toBe(0.6667);
    expect(savingsRate(3, 4)).toBe(-0.3333);
  });
});

describe('budgetSummary with a Pay form', () => {
  it('uses the form net (incl. OT) for income and for left after spending', () => {
    const form = payForm({ weekdayOtHours: '10', saturdayShifts: '1', sundayShifts: '2' });
    const net = computePay(form, DEFAULT_CONFIG).result.net;
    const rs = [rcpt({ id: 'a', category: 'Food', amount: 200, date: '2026-11-03' })];
    const summary = budgetSummary(state(['Food', 300]), rs, TODAY, DEFAULT_CONFIG, form);
    expect(summary.income).toBe(monthlyIncome(form, DEFAULT_CONFIG));
    expect(summary.income).toBe(net);
    expect(summary.leftAfterSpending).toBe(Math.round((net - 200) * 100) / 100);
  });

  it('with form omitted or null, income is the base net', () => {
    expect(budgetSummary(emptyBudgets(), [], TODAY, DEFAULT_CONFIG).income).toBe(DEFAULT_INCOME);
    expect(budgetSummary(emptyBudgets(), [], TODAY, DEFAULT_CONFIG, null).income).toBe(DEFAULT_INCOME);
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
