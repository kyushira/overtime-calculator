/**
 * Pure model for the Budgeting module: one monthly SGD budget per receipt category, compared with
 * what the Receipt Tracker says was spent this month. No React, no storage I/O. Receipts are only
 * read here, never written. Every function that depends on "today" takes it as a parameter so the
 * tests stay deterministic.
 */
import {
  CATEGORIES,
  monthCategoryBreakdown,
  monthTotal,
  type Category,
  type CategoryTotal,
  type Receipt,
} from '../receipts/receiptsModel';
import type { FormState } from '../types/form';
import type { PayrollConfig } from '../types/payroll';
import { computePay } from '../utils/computePay';
import { calculatePay, targetBase } from '../utils/payroll';

export const BUDGET_STORAGE_KEY = 'otcalc.budget.v1';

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

export interface BudgetRow {
  category: Category;
  budget: number;
  /** This month's spend in the category, 0 when nothing was logged. */
  spent: number;
  /** budget - spent. Negative when over budget. */
  remaining: number;
  over: boolean;
  /** spent / budget clamped to [0, 1], for the progress bar. */
  progress: number;
  /** Burn pace: how far through this month we are, against how much of the budget is used. */
  pace: {
    /** Day of the month for `today` (1-31). */
    day: number;
    /** Length of today's month in days. */
    daysInMonth: number;
    /** day / daysInMonth, in (0, 1]. */
    elapsedPct: number;
    /** spent / budget, not clamped (can exceed 1 when over budget). */
    usedPct: number;
    /** usedPct > elapsedPct: spending is ahead of the month. */
    ahead: boolean;
  };
}

export interface BudgetSummary {
  /**
   * Monthly net pay. With the live Pay form, this is the Pay tab's net including OT (see
   * monthlyIncome). With no form, it is the fixed target base net with no OT.
   */
  income: number;
  budgeted: number;
  /** Everything spent this month across all categories, budgeted or not. */
  spent: number;
  remaining: number;
  over: boolean;
  /** How far spent exceeds budgeted; 0 when not over. */
  overBy: number;
  /** income - spent. Negative when spending exceeds income. */
  leftAfterSpending: number;
  /** savingsRate(income, spent): share of income left after spending. Null when income is 0. */
  savingsRate: number | null;
}

/** Round to cents so float noise (0.1 + 0.2) never reaches the screen. */
function cents(n: number): number {
  return Math.round(n * 100) / 100;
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

/** Sum of every monthly budget, SGD. */
export function totalBudgeted(state: BudgetsState): number {
  return cents(state.budgets.reduce((sum, b) => sum + b.amount, 0));
}

/** This month's spend per category as a lookup. Categories with nothing spent are absent. */
function spentMap(receipts: readonly Receipt[], today: Date): Map<Category, number> {
  return new Map(monthCategoryBreakdown(receipts, today).map((t: CategoryTotal) => [t.category, t.amount]));
}

/**
 * One row per budgeted category, in display order. `spent` is this month's receipts in that
 * category (0 if none). `progress` is clamped to [0, 1] so an over-budget bar stops at full.
 */
export function categoryRows(state: BudgetsState, receipts: readonly Receipt[], today: Date): BudgetRow[] {
  const spent = spentMap(receipts, today);
  // Local getters, to match toIsoDate / inMonthOf in the receipts model.
  const day = today.getDate();
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const elapsedPct = day / daysInMonth;
  return state.budgets.map((b) => {
    const s = spent.get(b.category) ?? 0;
    const progress = b.amount > 0 ? Math.min(1, Math.max(0, s / b.amount)) : 0;
    // Stored amounts are always > 0 (normaliseAmount). The guard only stops a bad hand-built
    // state from giving NaN or Infinity: no budget with spend counts as fully used.
    const usedPct = b.amount > 0 ? s / b.amount : s > 0 ? 1 : 0;
    return {
      category: b.category,
      budget: b.amount,
      spent: s,
      remaining: cents(b.amount - s),
      over: s > b.amount,
      progress,
      pace: { day, daysInMonth, elapsedPct, usedPct, ahead: usedPct > elapsedPct },
    };
  });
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

/** Round a ratio to 4 decimal places (0.7531 shows as 75%). */
function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

/**
 * Share of income left after spending: (income − spent) / income, rounded to 4 dp. Null when
 * income is not above zero (there is no ratio). Not clamped, so overspending gives a negative rate.
 */
export function savingsRate(income: number, spent: number): number | null {
  return income > 0 ? round4((income - spent) / income) : null;
}

/**
 * Whole-month figures: total budgeted against total spent this month (all categories, including
 * unbudgeted ones, so the summary matches the Receipt Tracker's month total), plus income (the live
 * Pay form's net incl. OT, or the base net when form is null) and what is left after spending.
 */
export function budgetSummary(
  state: BudgetsState,
  receipts: readonly Receipt[],
  today: Date,
  config: PayrollConfig,
  form: FormState | null = null,
): BudgetSummary {
  const budgeted = totalBudgeted(state);
  const spent = monthTotal(receipts, today);
  const income = monthlyIncome(form, config);
  const over = spent > budgeted;
  return {
    income,
    budgeted,
    spent,
    remaining: cents(budgeted - spent),
    over,
    overBy: over ? cents(spent - budgeted) : 0,
    leftAfterSpending: cents(income - spent),
    savingsRate: savingsRate(income, spent),
  };
}

/**
 * Categories with spending this month but no budget, largest first (the breakdown order).
 * Categories with zero spend are omitted.
 */
export function unbudgetedSpending(state: BudgetsState, receipts: readonly Receipt[], today: Date): CategoryTotal[] {
  const budgeted = new Set<Category>(state.budgets.map((b) => b.category));
  return monthCategoryBreakdown(receipts, today).filter((t) => !budgeted.has(t.category));
}

/** Categories that do not have a budget yet, in display order. For the add picker. */
export function availableCategories(state: BudgetsState): Category[] {
  const budgeted = new Set<Category>(state.budgets.map((b) => b.category));
  return CATEGORIES.filter((c) => !budgeted.has(c));
}
