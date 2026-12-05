import { describe, expect, it } from 'vitest';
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
  emptyBudgets,
  monthlyIncome,
  removeBudget,
  sanitiseBudgets,
  savingsRate,
  totalBudgeted,
  upsertBudget,
  type BudgetsState,
} from './budgetModel';

/**
 * DEFAULT_CONFIG target base: 22 normal shifts × S$15 = 330, + basic 3000 + transport 100 = gross 3430.
 * CPF = floor(20% × 3430) = 686. Deductions MBF 5 + Mendaki 5 = 10. Net = 3430 − 686 − 10 = 2734.
 */
const DEFAULT_INCOME = 2734;

function state(...entries: [BudgetsState['budgets'][number]['category'], number][]): BudgetsState {
  return entries.reduce((s, [c, a]) => upsertBudget(s, c, a), emptyBudgets());
}

/** A config with some fields replaced; rules and cpf are merged shallowly. */
function configWith(p: { rules?: Partial<PayrollConfig['rules']>; defaultDeductions?: PayrollConfig['defaultDeductions'] }): PayrollConfig {
  return {
    ...DEFAULT_CONFIG,
    rules: { ...DEFAULT_CONFIG.rules, ...p.rules },
    defaultDeductions: p.defaultDeductions ?? DEFAULT_CONFIG.defaultDeductions,
  };
}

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

describe('storage key', () => {
  it('uses the agreed localStorage key', () => {
    expect(BUDGET_STORAGE_KEY).toBe('otcalc.budget.v1');
  });
});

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
  it('adds manual budgets and the subscriptions total into budgeted, and reports subscriptions separately', () => {
    const s = state(['Food', 300], ['Transport', 100]);
    expect(budgetSummary(s, 34, DEFAULT_CONFIG)).toEqual({
      income: DEFAULT_INCOME,
      budgeted: 434,
      subscriptions: 34,
      leftAfterBudgeting: DEFAULT_INCOME - 434,
      savingsRate: 0.8413, // (2734 − 434) / 2734
    });
  });

  it('with no subscriptions, budgeted is the manual total and subscriptions is 0', () => {
    expect(budgetSummary(state(['Food', 300]), 0, DEFAULT_CONFIG)).toEqual({
      income: DEFAULT_INCOME,
      budgeted: 300,
      subscriptions: 0,
      leftAfterBudgeting: DEFAULT_INCOME - 300,
      savingsRate: savingsRate(DEFAULT_INCOME, 300),
    });
  });

  it('subscriptions alone can carry the plan over income, giving negative left and a negative rate', () => {
    const summary = budgetSummary(emptyBudgets(), 2800, DEFAULT_CONFIG);
    expect(summary).toMatchObject({ budgeted: 2800, subscriptions: 2800, leftAfterBudgeting: -66, savingsRate: -0.0241 });
  });

  it('a manual budget above income gives a negative savings rate (not clamped)', () => {
    expect(budgetSummary(state(['Food', 3000]), 0, DEFAULT_CONFIG)).toMatchObject({
      budgeted: 3000,
      leftAfterBudgeting: -266,
      savingsRate: -0.0973,
    });
  });

  it('rounds the subscriptions total to cents, so float totals do not reach the summary', () => {
    expect(budgetSummary(emptyBudgets(), 0.1 + 0.2, DEFAULT_CONFIG)).toMatchObject({ subscriptions: 0.3, budgeted: 0.3 });
  });

  it('treats a non-finite subscriptions total as 0', () => {
    expect(budgetSummary(state(['Food', 100]), Number.NaN, DEFAULT_CONFIG)).toMatchObject({ subscriptions: 0, budgeted: 100 });
  });

  it('income is unchanged: it is the base net when no form is given', () => {
    expect(budgetSummary(emptyBudgets(), 0, DEFAULT_CONFIG).income).toBe(DEFAULT_INCOME);
    expect(budgetSummary(emptyBudgets(), 0, DEFAULT_CONFIG, null).income).toBe(DEFAULT_INCOME);
  });

  it('is zero income with no budgets and no subscriptions, and savings rate is null (no throw for a zero-pay config)', () => {
    const none = configWith({
      rules: { basicSalary: 0, transportAllowance: 0, shiftAllowancePerShift: 0 },
      defaultDeductions: [],
    });
    expect(budgetSummary(emptyBudgets(), 0, none)).toEqual({
      income: 0,
      budgeted: 0,
      subscriptions: 0,
      leftAfterBudgeting: 0,
      savingsRate: null,
    });
  });

  it('with zero income and a plan, savings rate is null and left is negative', () => {
    const none = configWith({
      rules: { basicSalary: 0, transportAllowance: 0, shiftAllowancePerShift: 0 },
      defaultDeductions: [],
    });
    expect(budgetSummary(state(['Food', 100]), 20, none)).toMatchObject({ income: 0, budgeted: 120, leftAfterBudgeting: -120, savingsRate: null });
  });
});

describe('budgetSummary with a Pay form', () => {
  it('uses the form net (incl. OT) for income and for left after budgeting', () => {
    const form = payForm({ weekdayOtHours: '10', saturdayShifts: '1', sundayShifts: '2' });
    const net = computePay(form, DEFAULT_CONFIG).result.net;
    const summary = budgetSummary(state(['Food', 300]), 50, DEFAULT_CONFIG, form);
    expect(summary.income).toBe(monthlyIncome(form, DEFAULT_CONFIG));
    expect(summary.income).toBe(net);
    expect(summary.leftAfterBudgeting).toBe(Math.round((net - 350) * 100) / 100);
  });
});

describe('savingsRate', () => {
  it('is (income − budgeted) / income', () => {
    expect(savingsRate(5000, 1234.56)).toBe(0.7531);
  });

  it('is negative when the plan exceeds income (not clamped)', () => {
    expect(savingsRate(2734, 2800)).toBe(-0.0241);
  });

  it('is 0 when the plan equals income exactly', () => {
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
