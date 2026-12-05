import { describe, expect, it } from 'vitest';
import type { FormState } from '../types/form';
import type { PayrollConfig } from '../types/payroll';
import { computePay } from '../utils/computePay';
import { applyHoldOption, tapDay } from '../utils/dayLog';
import { DEFAULT_CONFIG } from '../utils/defaults';
import { calculatePay, targetBase } from '../utils/payroll';
import type { GoalState } from './goalModel';
import {
  addCategory,
  addToCategory,
  assignRest,
  assignTo,
  BUDGET_STORAGE_KEY,
  budgetSummary,
  BUCKET_LABEL,
  defaultBudget,
  deleteCategory,
  deltaPillText,
  DEFAULT_TARGETS,
  GENERAL_SAVINGS_ID,
  GENERAL_SAVINGS_NAME,
  LEGACY_BUDGET_KEY,
  loadBudget,
  migrateBudget,
  monthlyFromAnnual,
  monthlyIncome,
  newCategoryId,
  sanitiseBudget,
  setTargets,
  sinkingFundRows,
  statusLine,
  updateCategory,
  validateTargets,
  type BucketSummary,
  type BudgetState,
  type CategoryInput,
} from './budgetModel';

/** Fixed "today": 5 Dec 2026 (local). Never Date.now in these tests. */
const TODAY = new Date(2026, 11, 5);
const INCOME = 2000;
const fmt = (n: number) => `$${n}`;

/** Default state with the given non-yearly amounts added on top of $0. */
function withAmounts(...entries: [string, number][]): BudgetState {
  return entries.reduce((s, [id, a]) => addToCategory(s, id, a), defaultBudget());
}

function amountOf(state: BudgetState, id: string): number | undefined {
  return state.categories.find((c) => c.id === id)?.amount;
}

const BASE_INPUT: CategoryInput = { name: 'Gym', amount: 45, bucket: 'wants', yearly: false };

function goal(over: Partial<GoalState> = {}): GoalState {
  return { v: 1, name: 'Trip', targetAmount: 15000, targetMonth: '2027-12', saved: 6400, contribution: 600, ...over };
}

/**
 * DEFAULT_CONFIG target base: 22 normal shifts × S$15 = 330, + basic 3000 + transport 100 = gross 3430.
 * CPF = floor(20% × 3430) = 686. Deductions MBF 5 + Mendaki 5 = 10. Net = 3430 − 686 − 10 = 2734.
 */
const DEFAULT_INCOME = 2734;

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

describe('storage keys', () => {
  it('uses the v2 key for the new state and keeps the v1 key for migration', () => {
    expect(BUDGET_STORAGE_KEY).toBe('otcalc.budget.v2');
    expect(LEGACY_BUDGET_KEY).toBe('otcalc.budget.v1');
  });
});

describe('defaults', () => {
  it('has the seven default categories then General savings, all at $0', () => {
    const s = defaultBudget();
    expect(s.categories.map((c) => c.id)).toEqual([
      'food', 'transport', 'bills', 'health', 'entertainment', 'shopping', 'other', GENERAL_SAVINGS_ID,
    ]);
    expect(s.categories.every((c) => c.amount === 0 && c.yearly === false)).toBe(true);
  });

  it('puts the needs defaults in Needs and the rest in Wants', () => {
    const buckets = Object.fromEntries(defaultBudget().categories.map((c) => [c.id, c.bucket]));
    expect(buckets).toMatchObject({
      food: 'needs',
      transport: 'needs',
      bills: 'needs',
      health: 'needs',
      entertainment: 'wants',
      shopping: 'wants',
      other: 'wants',
      [GENERAL_SAVINGS_ID]: 'savings',
    });
  });

  it('has General savings with its fixed name in the savings bucket', () => {
    const general = defaultBudget().categories.at(-1);
    expect(general).toEqual({ id: GENERAL_SAVINGS_ID, name: GENERAL_SAVINGS_NAME, amount: 0, bucket: 'savings', yearly: false });
  });

  it('has the 50/30/20 targets, and each call returns its own copy', () => {
    expect(defaultBudget().targets).toEqual({ needs: 50, wants: 30, savings: 20 });
    expect(DEFAULT_TARGETS).toEqual({ needs: 50, wants: 30, savings: 20 });
    expect(defaultBudget().targets).not.toBe(defaultBudget().targets);
  });
});

describe('custom categories', () => {
  it('adds a trimmed category at the end, with the given id', () => {
    const s = addCategory(defaultBudget(), { ...BASE_INPUT, name: '  Gym  ' }, 'gym');
    const added = s.categories.at(-1);
    expect(added).toEqual({ id: 'gym', name: 'Gym', amount: 45, bucket: 'wants', yearly: false });
    expect(added).not.toHaveProperty('annualAmount');
    expect(added).not.toHaveProperty('linked');
  });

  it('generates an id in the c-<base36> shape when none is given', () => {
    const s = addCategory(defaultBudget(), BASE_INPUT);
    const added = s.categories.at(-1);
    expect(added?.id).toMatch(/^c-[0-9a-z]+$/);
    expect(newCategoryId()).toMatch(/^c-[0-9a-z]+$/);
  });

  it('accepts a 20-character name and rejects 21', () => {
    expect(addCategory(defaultBudget(), { ...BASE_INPUT, name: 'a'.repeat(20) }, 'x').categories.at(-1)?.name).toBe('a'.repeat(20));
    const base = defaultBudget();
    expect(addCategory(base, { ...BASE_INPUT, name: 'a'.repeat(21) }, 'x')).toBe(base);
  });

  it('rejects an empty or whitespace-only name', () => {
    const base = defaultBudget();
    expect(addCategory(base, { ...BASE_INPUT, name: '' }, 'x')).toBe(base);
    expect(addCategory(base, { ...BASE_INPUT, name: '   ' }, 'x')).toBe(base);
  });

  it('rejects an unknown bucket, a negative or non-finite amount, a duplicate id and the reserved id', () => {
    const base = defaultBudget();
    expect(addCategory(base, { ...BASE_INPUT, bucket: 'fun' as never }, 'x')).toBe(base);
    expect(addCategory(base, { ...BASE_INPUT, amount: -1 }, 'x')).toBe(base);
    expect(addCategory(base, { ...BASE_INPUT, amount: Number.NaN }, 'x')).toBe(base);
    expect(addCategory(base, BASE_INPUT, 'food')).toBe(base);
    expect(addCategory(base, BASE_INPUT, GENERAL_SAVINGS_ID)).toBe(base);
  });

  it('rounds the amount to cents', () => {
    expect(addCategory(defaultBudget(), { ...BASE_INPUT, amount: 45.456 }, 'x').categories.at(-1)?.amount).toBe(45.46);
  });

  it('renames with a trimmed name and keeps the id and position', () => {
    const s = updateCategory(defaultBudget(), 'food', { name: '  Groceries ', amount: 400, bucket: 'needs', yearly: false });
    expect(s.categories[0]).toEqual({ id: 'food', name: 'Groceries', amount: 400, bucket: 'needs', yearly: false });
  });

  it('moves a category to another bucket', () => {
    const s = updateCategory(defaultBudget(), 'food', { name: 'Food', amount: 400, bucket: 'wants', yearly: false });
    expect(s.categories[0].bucket).toBe('wants');
  });

  it('leaves the state unchanged for an invalid update, an unknown id or invalid input', () => {
    const base = defaultBudget();
    expect(updateCategory(base, 'food', { name: '', amount: 1, bucket: 'needs', yearly: false })).toBe(base);
    expect(updateCategory(base, 'nope', { name: 'X', amount: 1, bucket: 'needs', yearly: false })).toBe(base);
    expect(updateCategory(base, 'food', null as unknown as CategoryInput)).toBe(base);
  });

  it('keeps the Car link when an edit changes the fund, and never sets one', () => {
    const base = addCategory(
      defaultBudget(),
      { name: 'Road tax', amount: 0, bucket: 'needs', yearly: true, annualAmount: 742, dueMonth: 3, linked: 'car' },
      'road',
    );
    const edited = updateCategory(base, 'road', { name: 'Road tax', amount: 0, bucket: 'needs', yearly: true, annualAmount: 800, dueMonth: 3 });
    expect(edited.categories.find((c) => c.id === 'road')).toMatchObject({ annualAmount: 800, linked: 'car' });

    const plain = updateCategory(defaultBudget(), 'food', { name: 'Food', amount: 1, bucket: 'needs', yearly: false, linked: 'car' });
    expect(plain.categories[0]).not.toHaveProperty('linked');
  });

  it('deletes a category', () => {
    const s = deleteCategory(defaultBudget(), 'food');
    expect(s.categories.map((c) => c.id)).not.toContain('food');
    expect(s.categories).toHaveLength(7);
  });

  it('treats delete of General savings and of an unknown id as a no-op', () => {
    const base = defaultBudget();
    expect(deleteCategory(base, GENERAL_SAVINGS_ID)).toBe(base);
    expect(deleteCategory(base, 'nope')).toBe(base);
  });

  it('lets General savings change only its amount', () => {
    const s = updateCategory(defaultBudget(), GENERAL_SAVINGS_ID, {
      name: 'Rainy',
      amount: 500,
      bucket: 'needs',
      yearly: true,
      annualAmount: 1200,
      dueMonth: 3,
    });
    const general = s.categories.at(-1);
    expect(general).toEqual({ id: GENERAL_SAVINGS_ID, name: GENERAL_SAVINGS_NAME, amount: 500, bucket: 'savings', yearly: false });
  });

  it('rejects a negative amount for General savings', () => {
    const base = defaultBudget();
    expect(updateCategory(base, GENERAL_SAVINGS_ID, { name: 'x', amount: -5, bucket: 'savings', yearly: false })).toBe(base);
  });

  it('adds a delta to a non-yearly amount, floored at 0', () => {
    expect(amountOf(addToCategory(withAmounts(['food', 30]), 'food', 50), 'food')).toBe(80);
    expect(amountOf(addToCategory(withAmounts(['food', 30]), 'food', -50), 'food')).toBe(0);
  });

  it('keeps cents exact across additions', () => {
    expect(amountOf(withAmounts(['food', 0.1], ['food', 0.2]), 'food')).toBe(0.3);
  });

  it('applies addToCategory to General savings too', () => {
    expect(amountOf(addToCategory(defaultBudget(), GENERAL_SAVINGS_ID, 200), GENERAL_SAVINGS_ID)).toBe(200);
  });

  it('leaves the state unchanged for an unknown id, a yearly category or a non-finite delta', () => {
    const base = withAmounts(['food', 30]);
    expect(addToCategory(base, 'nope', 5)).toBe(base);
    expect(addToCategory(base, 'food', Number.NaN)).toBe(base);
  });
});

describe('yearly categories', () => {
  const ROAD_TAX: CategoryInput = { name: 'Road tax', amount: 0, bucket: 'needs', yearly: true, annualAmount: 742, dueMonth: 3 };

  it('derives the monthly amount as cents(annual / 12)', () => {
    expect(monthlyFromAnnual(742)).toBe(61.83);
    expect(monthlyFromAnnual(1200)).toBe(100);
    expect(monthlyFromAnnual(0)).toBe(0);
    expect(monthlyFromAnnual(-5)).toBe(0);
    expect(monthlyFromAnnual(Number.NaN)).toBe(0);
  });

  it('stores the annual amount and due month, and ignores the typed monthly amount', () => {
    const s = addCategory(defaultBudget(), { ...ROAD_TAX, amount: 999 }, 'road');
    expect(s.categories.at(-1)).toEqual({
      id: 'road',
      name: 'Road tax',
      amount: 61.83,
      bucket: 'needs',
      yearly: true,
      annualAmount: 742,
      dueMonth: 3,
    });
  });

  it('accepts due months 1 and 12, and rejects 0, 13 and non-integers', () => {
    const base = defaultBudget();
    expect(addCategory(base, { ...ROAD_TAX, dueMonth: 1 }, 'a').categories.at(-1)?.dueMonth).toBe(1);
    expect(addCategory(base, { ...ROAD_TAX, dueMonth: 12 }, 'b').categories.at(-1)?.dueMonth).toBe(12);
    expect(addCategory(base, { ...ROAD_TAX, dueMonth: 0 }, 'c')).toBe(base);
    expect(addCategory(base, { ...ROAD_TAX, dueMonth: 13 }, 'd')).toBe(base);
    expect(addCategory(base, { ...ROAD_TAX, dueMonth: 2.5 }, 'e')).toBe(base);
  });

  it('rejects a missing or negative annual amount', () => {
    const base = defaultBudget();
    expect(addCategory(base, { ...ROAD_TAX, annualAmount: undefined }, 'x')).toBe(base);
    expect(addCategory(base, { ...ROAD_TAX, annualAmount: -1 }, 'y')).toBe(base);
  });

  it('a yearly cost of 0 is allowed and gives a 0 monthly amount', () => {
    expect(addCategory(defaultBudget(), { ...ROAD_TAX, annualAmount: 0 }, 'z').categories.at(-1)?.amount).toBe(0);
  });

  it('turning the yearly toggle off clears the annual and due fields', () => {
    const yearly = addCategory(defaultBudget(), ROAD_TAX, 'road');
    const off = updateCategory(yearly, 'road', { name: 'Road tax', amount: 80, bucket: 'needs', yearly: false });
    const cat = off.categories.find((c) => c.id === 'road');
    expect(cat).toEqual({ id: 'road', name: 'Road tax', amount: 80, bucket: 'needs', yearly: false });
    expect(cat).not.toHaveProperty('annualAmount');
    expect(cat).not.toHaveProperty('dueMonth');
  });

  it('turning the yearly toggle on derives the amount from the annual cost', () => {
    const on = updateCategory(withAmounts(['food', 400]), 'food', { name: 'Food', amount: 0, bucket: 'needs', yearly: true, annualAmount: 1200, dueMonth: 6 });
    expect(on.categories[0]).toMatchObject({ amount: 100, yearly: true, annualAmount: 1200, dueMonth: 6 });
  });

  it('carries the car link only when given, and only as "car"', () => {
    const linked = addCategory(defaultBudget(), { ...ROAD_TAX, linked: 'car' }, 'road');
    expect(linked.categories.at(-1)?.linked).toBe('car');
    const plain = addCategory(defaultBudget(), ROAD_TAX, 'road');
    expect(plain.categories.at(-1)).not.toHaveProperty('linked');
  });

  it('addToCategory never changes a yearly amount', () => {
    const base = addCategory(defaultBudget(), ROAD_TAX, 'road');
    expect(addToCategory(base, 'road', 50)).toBe(base);
  });
});

describe('targets', () => {
  it('accepts integer percents that sum to 100 and are each 0..100', () => {
    expect(validateTargets({ needs: 50, wants: 30, savings: 20 })).toBe(true);
    expect(validateTargets({ needs: 60, wants: 20, savings: 20 })).toBe(true);
    expect(validateTargets({ needs: 100, wants: 0, savings: 0 })).toBe(true);
  });

  it('rejects a sum other than 100, non-integers, negatives, values over 100 and bad shapes', () => {
    expect(validateTargets({ needs: 50, wants: 30, savings: 21 })).toBe(false);
    expect(validateTargets({ needs: 33.5, wants: 33.5, savings: 33 })).toBe(false);
    expect(validateTargets({ needs: -10, wants: 60, savings: 50 })).toBe(false);
    expect(validateTargets({ needs: 101, wants: 0, savings: -1 })).toBe(false);
    expect(validateTargets({ needs: 50, wants: 30 })).toBe(false);
    expect(validateTargets({ needs: '50', wants: 30, savings: 20 })).toBe(false);
    expect(validateTargets(null)).toBe(false);
    expect(validateTargets('50/30/20')).toBe(false);
  });

  it('setTargets replaces the targets when they are valid', () => {
    const s = setTargets(defaultBudget(), { needs: 60, wants: 20, savings: 20 });
    expect(s.targets).toEqual({ needs: 60, wants: 20, savings: 20 });
  });

  it('setTargets leaves the state unchanged when the targets are invalid', () => {
    const base = defaultBudget();
    expect(setTargets(base, { needs: 50, wants: 30, savings: 19 })).toBe(base);
    expect(setTargets(base, { needs: 33.5, wants: 33.5, savings: 33 })).toBe(base);
    expect(setTargets(base, { needs: -10, wants: 60, savings: 50 })).toBe(base);
    expect(setTargets(base, null)).toBe(base);
  });
});

describe('sanitiseBudget', () => {
  it('turns anything that is not an object into the defaults', () => {
    for (const junk of [null, undefined, 'x', 42, []]) {
      expect(sanitiseBudget(junk)).toEqual(defaultBudget());
    }
  });

  it('uses the default categories when the categories field is not an array', () => {
    expect(sanitiseBudget({ v: 2, categories: 'nope', targets: { needs: 60, wants: 20, savings: 20 } })).toEqual({
      ...defaultBudget(),
      targets: { needs: 60, wants: 20, savings: 20 },
    });
  });

  it('drops junk items: non-objects, bad ids, names, buckets, amounts and yearly fields', () => {
    const junk = [
      null,
      'x',
      { id: '', name: 'A', amount: 1, bucket: 'needs', yearly: false },
      { id: 'nameless', amount: 1, bucket: 'needs', yearly: false },
      { id: 'badbucket', name: 'B', amount: 1, bucket: 'fun', yearly: false },
      { id: 'neg', name: 'C', amount: -1, bucket: 'needs', yearly: false },
      { id: 'nan', name: 'D', amount: '5', bucket: 'needs', yearly: false },
      { id: 'badyear', name: 'E', bucket: 'needs', yearly: true, annualAmount: 100, dueMonth: 13 },
      { id: 'keep', name: 'Keep', amount: 10, bucket: 'needs', yearly: false },
    ];
    const ids = sanitiseBudget({ v: 2, categories: junk, targets: DEFAULT_TARGETS }).categories.map((c) => c.id);
    expect(ids).toEqual(['keep', GENERAL_SAVINGS_ID]);
  });

  it('keeps the first valid item when an id repeats, but a valid item after an invalid one still counts', () => {
    const s = sanitiseBudget({
      v: 2,
      categories: [
        { id: 'x', name: 'First', amount: 1, bucket: 'needs', yearly: false },
        { id: 'x', name: 'Second', amount: 2, bucket: 'needs', yearly: false },
        { id: 'd', name: '', amount: 1, bucket: 'needs', yearly: false },
        { id: 'd', name: 'Ok', amount: 5, bucket: 'needs', yearly: false },
      ],
      targets: DEFAULT_TARGETS,
    });
    expect(s.categories.filter((c) => c.id !== GENERAL_SAVINGS_ID)).toEqual([
      { id: 'x', name: 'First', amount: 1, bucket: 'needs', yearly: false },
      { id: 'd', name: 'Ok', amount: 5, bucket: 'needs', yearly: false },
    ]);
  });

  it('trims names and clamps them to 20 characters', () => {
    const s = sanitiseBudget({
      v: 2,
      categories: [
        { id: 'a', name: '  Gym  ', amount: 1, bucket: 'wants', yearly: false },
        { id: 'b', name: 'A very long category name here', amount: 1, bucket: 'wants', yearly: false },
      ],
      targets: DEFAULT_TARGETS,
    });
    expect(s.categories.find((c) => c.id === 'a')?.name).toBe('Gym');
    expect(s.categories.find((c) => c.id === 'b')?.name).toBe('A very long category');
  });

  it('pins General savings to its name, the savings bucket and non-yearly, keeping its amount', () => {
    const s = sanitiseBudget({
      v: 2,
      categories: [{ id: GENERAL_SAVINGS_ID, name: 'Rainy', amount: 250, bucket: 'needs', yearly: true, annualAmount: 1200, dueMonth: 3 }],
      targets: DEFAULT_TARGETS,
    });
    expect(s.categories).toEqual([{ id: GENERAL_SAVINGS_ID, name: GENERAL_SAVINGS_NAME, amount: 250, bucket: 'savings', yearly: false }]);
  });

  it('re-adds General savings at $0 when it is missing', () => {
    const s = sanitiseBudget({
      v: 2,
      categories: [{ id: 'food', name: 'Food', amount: 300, bucket: 'needs', yearly: false }],
      targets: DEFAULT_TARGETS,
    });
    expect(s.categories.at(-1)).toEqual({ id: GENERAL_SAVINGS_ID, name: GENERAL_SAVINGS_NAME, amount: 0, bucket: 'savings', yearly: false });
  });

  it('recomputes a yearly amount from its annual cost', () => {
    const s = sanitiseBudget({
      v: 2,
      categories: [{ id: 'road', name: 'Road', amount: 999, bucket: 'needs', yearly: true, annualAmount: 742, dueMonth: 3 }],
      targets: DEFAULT_TARGETS,
    });
    expect(s.categories[0]).toMatchObject({ amount: 61.83, annualAmount: 742 });
  });

  it('keeps only the "car" link', () => {
    const s = sanitiseBudget({
      v: 2,
      categories: [
        { id: 'a', name: 'Car tax', amount: 1, bucket: 'needs', yearly: false, linked: 'car' },
        { id: 'b', name: 'Boat', amount: 1, bucket: 'needs', yearly: false, linked: 'boat' },
      ],
      targets: DEFAULT_TARGETS,
    });
    expect(s.categories.find((c) => c.id === 'a')?.linked).toBe('car');
    expect(s.categories.find((c) => c.id === 'b')).not.toHaveProperty('linked');
  });

  it('replaces invalid targets with the defaults and keeps valid ones', () => {
    expect(sanitiseBudget({ v: 2, categories: [], targets: { needs: 90, wants: 90, savings: 90 } }).targets).toEqual(DEFAULT_TARGETS);
    expect(sanitiseBudget({ v: 2, categories: [], targets: { needs: 60, wants: 20, savings: 20 } }).targets).toEqual({ needs: 60, wants: 20, savings: 20 });
  });

  it('is idempotent', () => {
    const once = sanitiseBudget({ v: 2, categories: [{ id: 'x', name: ' Hi ', amount: 3.333, bucket: 'wants', yearly: false }, null], targets: null });
    expect(sanitiseBudget(once)).toEqual(once);
  });
});

describe('migration', () => {
  it('keeps a valid v2 state as it is', () => {
    const s = setTargets(withAmounts(['food', 300]), { needs: 60, wants: 20, savings: 20 });
    expect(migrateBudget(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it('converts v1 amounts to the default categories, dropping invalid legacy entries', () => {
    const v1 = {
      v: 1,
      budgets: [
        { category: 'Food', amount: 400 },
        { category: 'Entertainment', amount: 50.456 },
        { category: 'Foo', amount: 10 },
        { category: 'Health', amount: -5 },
        { category: 'Transport', amount: 'x' },
        { category: 'Food', amount: 999 },
        'junk',
      ],
    };
    const s = migrateBudget(v1);
    expect(s.categories.map((c) => [c.id, c.amount, c.bucket])).toEqual([
      ['food', 400, 'needs'],
      ['transport', 0, 'needs'],
      ['bills', 0, 'needs'],
      ['health', 0, 'needs'],
      ['entertainment', 50.46, 'wants'],
      ['shopping', 0, 'wants'],
      ['other', 0, 'wants'],
      [GENERAL_SAVINGS_ID, 0, 'savings'],
    ]);
    expect(s.targets).toEqual(DEFAULT_TARGETS);
  });

  it('turns a v1 record with no budgets array into the defaults', () => {
    expect(migrateBudget({ v: 1, budgets: 'nope' })).toEqual(defaultBudget());
  });

  it('turns garbage into the defaults', () => {
    for (const junk of [null, 'x', { v: 3 }, {}, { v: 2 }]) {
      expect(migrateBudget(junk)).toEqual(defaultBudget());
    }
  });

  it('loadBudget prefers v2 over v1', () => {
    const v2 = { ...withAmounts(['food', 300]) };
    const v1 = { v: 1, budgets: [{ category: 'Food', amount: 400 }] };
    expect(amountOf(loadBudget(v2, v1), 'food')).toBe(300);
  });

  it('loadBudget converts v1 when there is no v2 (null or undefined)', () => {
    const v1 = { v: 1, budgets: [{ category: 'Food', amount: 400 }] };
    expect(amountOf(loadBudget(null, v1), 'food')).toBe(400);
    expect(amountOf(loadBudget(undefined, v1), 'food')).toBe(400);
  });

  it('loadBudget gives the defaults when neither key has data', () => {
    expect(loadBudget(null, null)).toEqual(defaultBudget());
    expect(loadBudget(undefined, undefined)).toEqual(defaultBudget());
  });

  it('a non-null but unreadable v2 value wins over a valid v1 and resolves to the defaults', () => {
    const v1 = { v: 1, budgets: [{ category: 'Food', amount: 400 }] };
    expect(loadBudget('junk', v1)).toEqual(defaultBudget());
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

  it('null or undefined form falls back to the base net, and a non-finite form net gives 0', () => {
    expect(monthlyIncome(undefined, DEFAULT_CONFIG)).toBe(DEFAULT_INCOME);
    expect(monthlyIncome(null, DEFAULT_CONFIG)).toBe(DEFAULT_INCOME);
    const broken = configWith({ rules: { basicSalary: Number.NaN } });
    expect(monthlyIncome(payForm(), broken)).toBe(0);
  });
});

describe('budgetSummary buckets', () => {
  it('puts subscriptions and sinking funds in Needs and the goal contribution in Savings', () => {
    const s = addCategory(withAmounts(['food', 300]), { name: 'Road tax', amount: 0, bucket: 'needs', yearly: true, annualAmount: 742, dueMonth: 3 }, 'road');
    const sum = budgetSummary(s, 100, goal({ contribution: 150 }), INCOME);
    expect(sum.buckets.needs.budgeted).toBe(461.83); // food 300 + road tax 61.83 + subscriptions 100
    expect(sum.buckets.wants.budgeted).toBe(0);
    expect(sum.buckets.savings.budgeted).toBe(150); // goal only; General is 0
    expect(sum.subscriptions).toBe(100);
    expect(sum.sinkingMonthly).toBe(61.83);
    expect(sum.goalContribution).toBe(150);
    expect(sum.budgeted).toBe(611.83);
    expect(sum.unassigned).toBe(1388.17);
    expect(sum.savingsRate).toBe(0.075);
  });

  it('counts General savings in Savings alongside the goal contribution', () => {
    const sum = budgetSummary(withAmounts([GENERAL_SAVINGS_ID, 200]), 0, goal({ contribution: 150 }), INCOME);
    expect(sum.buckets.savings.budgeted).toBe(350);
  });

  it('counts subscriptions in Needs even with no categories budgeted', () => {
    const sum = budgetSummary(defaultBudget(), 34, null, INCOME);
    expect(sum.buckets.needs.budgeted).toBe(34);
    expect(sum.goalContribution).toBe(0);
  });

  it('only counts a sinking fund in Needs when it is a needs category', () => {
    const wantsYearly = addCategory(defaultBudget(), { name: 'Trip', amount: 0, bucket: 'wants', yearly: true, annualAmount: 1200, dueMonth: 6 }, 'trip');
    const sum = budgetSummary(wantsYearly, 0, null, INCOME);
    expect(sum.sinkingMonthly).toBe(0);
    expect(sum.buckets.wants.budgeted).toBe(100);
  });

  it('gives null share and savings rate, and no-income status, at zero income', () => {
    const sum = budgetSummary(withAmounts(['food', 500]), 0, null, 0);
    expect(sum.buckets.needs.sharePct).toBeNull();
    expect(sum.savingsRate).toBeNull();
    expect(sum.status).toEqual({ kind: 'no-income' });
  });

  it('computes share as a percent of income, rounded to 1 dp', () => {
    const sum = budgetSummary(withAmounts(['food', 462]), 0, null, 2000);
    expect(sum.buckets.needs.sharePct).toBe(23.1);
  });

  it('treats a non-finite subscriptions total as 0', () => {
    expect(budgetSummary(defaultBudget(), Number.NaN, null, INCOME).subscriptions).toBe(0);
  });
});

describe('delta statuses (income 2000: needs target 1000, wants 600, savings 400, tolerance 20)', () => {
  function bucketOf(sum: ReturnType<typeof budgetSummary>, key: 'needs' | 'wants' | 'savings') {
    return sum.buckets[key];
  }

  it('needs is over only above target + tolerance', () => {
    const at = (food: number) => bucketOf(budgetSummary(withAmounts(['food', food]), 0, null, INCOME), 'needs');
    expect(at(1020).status).toBe('on-target');
    expect(at(1021).status).toBe('over');
    expect(at(1021).offTarget).toBe(true);
    expect(at(1021).delta).toBe(21);
  });

  it('needs is room only below target minus tolerance', () => {
    const at = (food: number) => bucketOf(budgetSummary(withAmounts(['food', food]), 0, null, INCOME), 'needs');
    expect(at(980).status).toBe('on-target');
    expect(at(979).status).toBe('room');
    expect(at(979).offTarget).toBe(false);
  });

  it('wants uses the 600 target: over above 620, room below 580', () => {
    const at = (ent: number) => bucketOf(budgetSummary(withAmounts(['entertainment', ent]), 0, null, INCOME), 'wants');
    expect(at(620).status).toBe('on-target');
    expect(at(621).status).toBe('over');
    expect(at(579).status).toBe('room');
  });

  it('savings is short below 380 and ahead above 420, and only short is off target', () => {
    const at = (general: number) => bucketOf(budgetSummary(withAmounts([GENERAL_SAVINGS_ID, general]), 0, null, INCOME), 'savings');
    expect(at(379).status).toBe('short');
    expect(at(379).offTarget).toBe(true);
    expect(at(380).status).toBe('on-target');
    expect(at(420).status).toBe('on-target');
    expect(at(421).status).toBe('ahead');
    expect(at(421).offTarget).toBe(false);
  });

  it('the tolerance is at least $1 for a low income (income 50: needs target 25, tolerance 1)', () => {
    const at = (food: number) => bucketOf(budgetSummary(withAmounts(['food', food]), 0, null, 50), 'needs');
    expect(at(26).status).toBe('on-target');
    expect(at(27).status).toBe('over');
  });

  it('the bucket targetAmount and delta are cents(income × pct / 100) and budgeted − target', () => {
    const b = bucketOf(budgetSummary(withAmounts(['food', 1100]), 0, null, INCOME), 'needs');
    expect(b).toMatchObject({ bucket: 'needs', targetPct: 50, targetAmount: 1000, budgeted: 1100, delta: 100, sharePct: 55 });
  });
});

describe('plan status priority', () => {
  it('no-income wins even when money is budgeted', () => {
    expect(budgetSummary(withAmounts(['food', 500]), 0, null, 0).status).toEqual({ kind: 'no-income' });
  });

  it('over-assigned beats an over bucket (budgeted above income)', () => {
    const sum = budgetSummary(withAmounts(['food', 2100]), 0, null, INCOME);
    expect(sum.status).toEqual({ kind: 'over-assigned', amount: 100 });
  });

  it('over picks the bucket with the largest overage when more than one is over', () => {
    // income 5000: needs target 2500 (tol 50), wants target 1500 (tol 50); needs +200, wants +300.
    const sum = budgetSummary(withAmounts(['food', 2700], ['entertainment', 1800]), 0, null, 5000);
    expect(sum.status).toEqual({ kind: 'over', bucket: 'wants', amount: 300 });
  });

  it('over names needs when only needs is over', () => {
    const sum = budgetSummary(withAmounts(['food', 1100]), 0, null, INCOME);
    expect(sum.status).toEqual({ kind: 'over', bucket: 'needs', amount: 100 });
  });

  it('over beats unassigned', () => {
    const sum = budgetSummary(withAmounts(['food', 1000], ['entertainment', 700]), 0, null, INCOME);
    expect(sum.unassigned).toBe(300);
    expect(sum.status).toEqual({ kind: 'over', bucket: 'wants', amount: 100 });
  });

  it('unassigned when income is not all planned and no bucket is over', () => {
    const sum = budgetSummary(withAmounts(['food', 1000], ['entertainment', 600]), 0, null, INCOME);
    expect(sum.status).toEqual({ kind: 'unassigned', amount: 400 });
  });

  it('on-plan when everything is assigned and no bucket is over', () => {
    const sum = budgetSummary(withAmounts(['food', 1000], ['entertainment', 600], [GENERAL_SAVINGS_ID, 400]), 0, null, INCOME);
    expect(sum.status).toEqual({ kind: 'on-plan' });
  });
});

describe('mostOverBucket', () => {
  it('is the needs or wants bucket with the largest positive delta', () => {
    expect(budgetSummary(withAmounts(['food', 1200], ['entertainment', 700]), 0, null, INCOME).mostOverBucket).toBe('needs');
    expect(budgetSummary(withAmounts(['food', 1100], ['entertainment', 900]), 0, null, INCOME).mostOverBucket).toBe('wants');
  });

  it('is savings when savings is short and no needs or wants is over', () => {
    expect(budgetSummary(withAmounts(['food', 1000], ['entertainment', 600]), 0, null, INCOME).mostOverBucket).toBe('savings');
  });

  it('is null when nothing is over or short', () => {
    expect(budgetSummary(withAmounts(['food', 1000], ['entertainment', 600], [GENERAL_SAVINGS_ID, 400]), 0, null, INCOME).mostOverBucket).toBeNull();
  });
});

describe('statusLine and deltaPillText', () => {
  it('reads the hero line for each plan status', () => {
    expect(statusLine({ kind: 'no-income' }, fmt)).toBe('Add your salary to start a plan');
    expect(statusLine({ kind: 'over-assigned', amount: 90 }, fmt)).toBe('Budgeted $90 more than income');
    expect(statusLine({ kind: 'over', bucket: 'wants', amount: 240 }, fmt)).toBe('$240 over in Wants');
    expect(statusLine({ kind: 'unassigned', amount: 310 }, fmt)).toBe('$310 unassigned');
    expect(statusLine({ kind: 'on-plan' }, fmt)).toBe('On plan');
  });

  it('uses the bucket label in the over line', () => {
    expect(statusLine({ kind: 'over', bucket: 'needs', amount: 5 }, fmt)).toBe(`$5 over in ${BUCKET_LABEL.needs}`);
  });

  it('reads the delta pill for each status', () => {
    const pill = (status: BucketSummary['status'], delta: number) =>
      deltaPillText({ bucket: 'needs', targetPct: 50, targetAmount: 0, budgeted: 0, sharePct: null, delta, status, offTarget: false }, fmt);
    expect(pill('over', 60)).toBe('+$60 over');
    expect(pill('room', -120)).toBe('$120 room');
    expect(pill('short', -117)).toBe('$117 short');
    expect(pill('ahead', 50)).toBe('+$50 ahead');
    expect(pill('on-target', 0)).toBe('on target');
  });
});

describe('sinkingFundRows', () => {
  const ROAD = (over: Partial<CategoryInput> = {}) =>
    addCategory(defaultBudget(), { name: 'Road tax', amount: 0, bucket: 'needs', yearly: true, annualAmount: 1200, dueMonth: 3, ...over }, 'road');

  it('projects saved-so-far as monthly × months since the last due month (due Mar, today Dec → 9 months)', () => {
    expect(sinkingFundRows(ROAD(), TODAY)).toEqual([
      { id: 'road', name: 'Road tax', annual: 1200, monthly: 100, dueMonth: 3, dueLabel: 'Mar', savedSoFar: 900, savedFraction: 0.75 },
    ]);
  });

  it('is 0 in the month the fund is due', () => {
    expect(sinkingFundRows(ROAD({ dueMonth: 12 }), TODAY)[0].savedSoFar).toBe(0);
  });

  it('counts back across the year boundary (due Feb, today Jan → 11 months)', () => {
    expect(sinkingFundRows(ROAD({ dueMonth: 2 }), new Date(2027, 0, 15))[0].savedSoFar).toBe(1100);
  });

  it('carries the car link only when set', () => {
    expect(sinkingFundRows(ROAD({ linked: 'car' }), TODAY)[0]).toHaveProperty('linked', 'car');
    expect(sinkingFundRows(ROAD(), TODAY)[0]).not.toHaveProperty('linked');
  });

  it('lists only yearly categories, and a zero annual cost gives a zero fraction', () => {
    const rows = sinkingFundRows(ROAD({ annualAmount: 0 }), TODAY);
    expect(rows).toHaveLength(1);
    expect(rows[0].savedFraction).toBe(0);
    expect(sinkingFundRows(defaultBudget(), TODAY)).toEqual([]);
  });
});

describe('assignRest', () => {
  it('fills the goal first when it is short, up to the shortfall, and the rest goes to General savings', () => {
    // required 716.67, contribution 600 → shortfall 116.67
    const g = goal();
    const r = assignRest(defaultBudget(), g, 300, TODAY);
    expect(r.movedToGoal).toBe(116.67);
    expect(r.movedToGeneral).toBe(183.33);
    expect(r.goal?.contribution).toBe(716.67);
    expect(amountOf(r.state, GENERAL_SAVINGS_ID)).toBe(183.33);
  });

  it('sends all to the goal when the amount is less than the shortfall', () => {
    const r = assignRest(defaultBudget(), goal(), 100, TODAY);
    expect(r.movedToGoal).toBe(100);
    expect(r.movedToGeneral).toBe(0);
    expect(r.goal?.contribution).toBe(700);
    expect(amountOf(r.state, GENERAL_SAVINGS_ID)).toBe(0);
  });

  it('sends everything to General savings when the goal is not short', () => {
    const g = goal({ contribution: 900 });
    const r = assignRest(defaultBudget(), g, 310, TODAY);
    expect(r.movedToGoal).toBe(0);
    expect(r.movedToGeneral).toBe(310);
    expect(r.goal).toEqual(g);
    expect(amountOf(r.state, GENERAL_SAVINGS_ID)).toBe(310);
  });

  it('sends everything to General savings when there is no goal', () => {
    const r = assignRest(defaultBudget(), null, 310, TODAY);
    expect(r).toMatchObject({ goal: null, movedToGoal: 0, movedToGeneral: 310 });
    expect(amountOf(r.state, GENERAL_SAVINGS_ID)).toBe(310);
  });

  it('an amount of 0, a negative, a non-finite or a sub-cent amount is a no-op', () => {
    const base = defaultBudget();
    const g = goal();
    for (const amount of [0, -5, Number.NaN, 0.001]) {
      const r = assignRest(base, g, amount, TODAY);
      expect(r.state).toBe(base);
      expect(r.goal).toBe(g);
      expect(r).toMatchObject({ movedToGoal: 0, movedToGeneral: 0 });
    }
  });

  it('clears the unassigned amount: the plan flips to on plan', () => {
    const base = withAmounts(['food', 1000], ['entertainment', 600]);
    expect(budgetSummary(base, 0, null, INCOME).status).toEqual({ kind: 'unassigned', amount: 400 });
    const r = assignRest(base, null, 400, TODAY);
    expect(budgetSummary(r.state, 0, null, INCOME).status).toEqual({ kind: 'on-plan' });
  });
});

describe('assignTo', () => {
  it('adds to the goal contribution, even when it is not short', () => {
    const g = goal();
    const r = assignTo(defaultBudget(), g, 200, 'goal');
    expect(r).toMatchObject({ movedToGoal: 200, movedToGeneral: 0 });
    expect(r.goal?.contribution).toBe(800);
  });

  it('is a no-op for the goal destination when there is no goal', () => {
    const base = defaultBudget();
    const r = assignTo(base, null, 200, 'goal');
    expect(r).toMatchObject({ state: base, goal: null, movedToGoal: 0, movedToGeneral: 0 });
  });

  it('adds to General savings and reports it as moved to General', () => {
    const r = assignTo(defaultBudget(), goal(), 310, GENERAL_SAVINGS_ID);
    expect(r).toMatchObject({ movedToGoal: 0, movedToGeneral: 310 });
    expect(amountOf(r.state, GENERAL_SAVINGS_ID)).toBe(310);
  });

  it('adds to any other category, moving neither counter', () => {
    const g = goal();
    const r = assignTo(defaultBudget(), g, 120, 'food');
    expect(amountOf(r.state, 'food')).toBe(120);
    expect(r).toMatchObject({ movedToGoal: 0, movedToGeneral: 0, goal: g });
  });

  it('is a no-op for an unknown id, a yearly category, or an invalid amount', () => {
    const base = addCategory(defaultBudget(), { name: 'Road', amount: 0, bucket: 'needs', yearly: true, annualAmount: 1200, dueMonth: 3 }, 'road');
    expect(assignTo(base, null, 50, 'nope').state).toBe(base);
    expect(assignTo(base, null, 50, 'road').state).toBe(base);
    expect(assignTo(base, goal(), 0, 'goal').goal?.contribution).toBe(600);
  });
});

describe('settled integration', () => {
  it('a changed target changes the status: S$1,100 of needs is over at 50% but room at 60%', () => {
    const base = withAmounts(['food', 1100]);
    expect(budgetSummary(base, 0, null, INCOME).buckets.needs.status).toBe('over');
    const s = setTargets(base, { needs: 60, wants: 20, savings: 20 });
    expect(budgetSummary(s, 0, null, INCOME).buckets.needs).toMatchObject({ targetAmount: 1200, status: 'room' });
  });

  it('a new category is appended at the end, after General savings', () => {
    const s = addCategory(defaultBudget(), { name: 'Food', amount: 0, bucket: 'needs', yearly: false }, 'food2');
    expect(s.categories.at(-1)?.id).toBe('food2');
    expect(s.categories.some((c) => c.id === GENERAL_SAVINGS_ID)).toBe(true);
  });
});
