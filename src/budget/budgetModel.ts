/**
 * Pure model for Budgeting: a plan-only monthly SGD budget per category, plus the Subscriptions
 * monthly total (passed in by the page, never written here). No React, no storage I/O, no spend
 * tracking.
 */
import type { FormState } from '../types/form';
import type { PayrollConfig } from '../types/payroll';
import { computePay } from '../utils/computePay';
import { calculatePay, targetBase } from '../utils/payroll';

export const BUDGET_STORAGE_KEY = 'otcalc.budget.v1';

/** Display order of budget categories, and the add picker's order. */
export const CATEGORIES = ['Food', 'Transport', 'Shopping', 'Bills', 'Health', 'Entertainment', 'Other'] as const;

export type Category = (typeof CATEGORIES)[number];

export interface BudgetEntry {
  category: Category;
  /** Monthly budget in SGD. Always > 0, rounded to cents. */
  amount: number;
}

export interface BudgetsState {
  v: 1;
  /** At most one entry per category, in CATEGORIES display order. */
  budgets: BudgetEntry[];
}

export interface BudgetSummary {
  /**
   * Monthly net pay. With the live Pay form, this is the Pay tab's net including OT (see
   * monthlyIncome). With no form, it is the fixed target base net with no OT.
   */
  income: number;
  /** Manual category budgets plus the Subscriptions total. */
  budgeted: number;
  /** Monthly Subscriptions total, already included in `budgeted`. */
  subscriptions: number;
  /** income - budgeted. Negative when the plan exceeds income. */
  leftAfterBudgeting: number;
  /** (income - budgeted) / income, rounded to 4 dp. Not clamped. Null when income is 0. */
  savingsRate: number | null;
}

/** Round to cents so float noise (0.1 + 0.2) never reaches the screen. */
function cents(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Round a ratio to 4 decimal places (0.7531 shows as 75%). */
function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isCategory(v: unknown): v is Category {
  return typeof v === 'string' && (CATEGORIES as readonly string[]).includes(v);
}

/** Rounded to cents, or null when the amount is not a finite number above zero. */
function normaliseAmount(n: unknown): number | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  const rounded = cents(n);
  return rounded > 0 ? rounded : null;
}

/** Entries in CATEGORIES display order. Returns a new array. */
function ordered(entries: readonly BudgetEntry[]): BudgetEntry[] {
  return [...entries].sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category));
}

export function emptyBudgets(): BudgetsState {
  return { v: 1, budgets: [] };
}

/**
 * Turns whatever is in storage into a clean state. Anything that is not an object with a
 * budgets array becomes empty. Items with an unknown category, a non-positive or non-finite
 * amount, or a category already seen (first one wins) are dropped.
 */
export function sanitiseBudgets(raw: unknown): BudgetsState {
  if (!isRecord(raw) || !Array.isArray(raw.budgets)) return emptyBudgets();
  const seen = new Set<Category>();
  const out: BudgetEntry[] = [];
  for (const item of raw.budgets) {
    if (!isRecord(item)) continue;
    const { category, amount } = item;
    if (!isCategory(category) || seen.has(category)) continue;
    const a = normaliseAmount(amount);
    if (a === null) continue;
    seen.add(category);
    out.push({ category, amount: a });
  }
  return { v: 1, budgets: ordered(out) };
}

/**
 * Sets the budget for one category, replacing any existing one. An unknown category or an
 * amount that is not above zero returns the state unchanged (the form validates before calling).
 */
export function upsertBudget(state: BudgetsState, category: Category, amount: number): BudgetsState {
  const a = normaliseAmount(amount);
  if (!isCategory(category) || a === null) return state;
  const rest = state.budgets.filter((b) => b.category !== category);
  return { v: 1, budgets: ordered([...rest, { category, amount: a }]) };
}

/** Drops the budget for one category. A category without a budget is a no-op. */
export function removeBudget(state: BudgetsState, category: Category): BudgetsState {
  return { v: 1, budgets: state.budgets.filter((b) => b.category !== category) };
}

/** Sum of every manual monthly category budget, SGD. Excludes Subscriptions. */
export function totalBudgeted(state: BudgetsState): number {
  return cents(state.budgets.reduce((sum, b) => sum + b.amount, 0));
}

/**
 * Monthly income. With a form (the live Pay form), it is the Pay tab's net including OT, from
 * computePay, so Budgeting and Pay always agree. With no form (null/undefined), it is the Pay
 * module's net for its fixed target base (targetNormalShifts shifts, no OT, no public holidays,
 * fixed deductions). Non-finite results and negative nets give 0.
 */
export function monthlyIncome(form: FormState | null | undefined, config: PayrollConfig): number {
  if (form == null) {
    const net = calculatePay({ ...targetBase(config), weekdayOtHours: 0, saturdayShifts: 0, sundayShifts: 0 }, config).net;
    return Number.isFinite(net) ? Math.max(0, cents(net)) : 0;
  }
  const net = computePay(form, config).result.net;
  return Number.isFinite(net) ? Math.max(0, cents(net)) : 0;
}

/**
 * Share of income left after budgeting: (income − budgeted) / income, rounded to 4 dp. Null when
 * income is not above zero (there is no ratio). Not clamped, so an over-committed plan gives a
 * negative rate.
 */
export function savingsRate(income: number, budgeted: number): number | null {
  return income > 0 ? round4((income - budgeted) / income) : null;
}

/**
 * Whole-month plan: income (the live Pay form's net incl. OT, or the base net when form is null),
 * budgeted = manual category budgets + the Subscriptions total, what is left after budgeting,
 * and the savings rate. `subscriptionsTotal` is the monthly Subscriptions total in SGD.
 */
export function budgetSummary(
  state: BudgetsState,
  subscriptionsTotal: number,
  config: PayrollConfig,
  form: FormState | null = null,
): BudgetSummary {
  const income = monthlyIncome(form, config);
  const subscriptions = Number.isFinite(subscriptionsTotal) ? cents(subscriptionsTotal) : 0;
  const budgeted = cents(totalBudgeted(state) + subscriptions);
  return {
    income,
    budgeted,
    subscriptions,
    leftAfterBudgeting: cents(income - budgeted),
    savingsRate: savingsRate(income, budgeted),
  };
}

/** Categories that do not have a budget yet, in display order. For the add picker. */
export function availableCategories(state: BudgetsState): Category[] {
  const budgeted = new Set<Category>(state.budgets.map((b) => b.category));
  return CATEGORIES.filter((c) => !budgeted.has(c));
}
