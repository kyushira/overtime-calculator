/**
 * Pure helpers for the Budgeting dashboard: days to payday, the committed / flexible /
 * unassigned split, and the donut slices. No React, no storage. Every "today" comes in as a
 * parameter so the tests stay deterministic.
 */
import { CATEGORIES, savingsRate, totalBudgeted, type BudgetsState, type Category } from './budgetModel';
import { todayDayNumber } from '../subscriptions/subscriptionsModel';
import { DEFAULT_CONFIG } from '../utils/defaults';

const MS_PER_DAY = 86_400_000;

/** Everything drawn in the plan: each budgeted category, Subscriptions, and the remainder. */
export type SliceKey = Category | 'subscriptions' | 'unassigned';

/** Round to cents, so float noise never reaches the screen. */
function cents(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Round a ratio to 4 decimal places. */
function ratio(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

/** A finite, non-negative amount in cents; anything else counts as 0. */
function nonNegativeCents(n: number): number {
  return Number.isFinite(n) && n > 0 ? cents(n) : 0;
}

/** Payday as a whole day 1..31. A non-finite value falls back to the default payday. */
export function normalisePayDay(payDay: number): number {
  if (!Number.isFinite(payDay)) return DEFAULT_CONFIG.payDay;
  return Math.min(31, Math.max(1, Math.round(payDay)));
}

/**
 * Day number (days since epoch, local calendar) of `payDay` in a month, clamped to that month's
 * last day, so 31 in February is the 28th or 29th. `month` may run past 11 (rolls into next year).
 */
function paydayDayNumber(year: number, month: number, payDay: number): number {
  const first = new Date(Date.UTC(year, month, 1));
  const y = first.getUTCFullYear();
  const m = first.getUTCMonth();
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Math.round(Date.UTC(y, m, Math.min(payDay, lastDay)) / MS_PER_DAY);
}

/** Day number of the next payday on or after today (a payday that is today counts). */
function nextPaydayDayNumber(today: Date, payDay: number): number {
  const p = normalisePayDay(payDay);
  const y = today.getFullYear();
  const m = today.getMonth();
  const thisMonth = paydayDayNumber(y, m, p);
  return thisMonth >= todayDayNumber(today) ? thisMonth : paydayDayNumber(y, m + 1, p);
}

/**
 * Whole calendar days from today to the next payday. 0 when today is payday. Dec 5 with payDay
 * 28 gives 23; Dec 30 with payDay 28 gives 29 (to 28 Jan). A payDay past the month's end is
 * clamped to the last day of that month.
 */
export function daysToPayday(today: Date, payDay: number): number {
  return nextPaydayDayNumber(today, payDay) - todayDayNumber(today);
}

/** The next payday as a local calendar Date at midnight. */
export function nextPayday(today: Date, payDay: number): Date {
  const d = new Date(nextPaydayDayNumber(today, payDay) * MS_PER_DAY);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** 1 → "1st", 2 → "2nd", 11 → "11th", 23 → "23rd". */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export interface PlanSplit {
  /** Subscriptions + Bills. */
  committed: number;
  /** Every other budgeted category. */
  flexible: number;
  /** income − budgeted, never below 0. */
  unassigned: number;
  /** committed + flexible + unassigned: the whole bar. 0 when nothing is planned. */
  total: number;
  /** Each part as a share of `total`, 4 dp. All 0 when total is 0. */
  committedPct: number;
  flexiblePct: number;
  unassignedPct: number;
}

/**
 * Splits the month into committed (Subscriptions + Bills), flexible (other categories) and
 * unassigned (income not yet planned). Over budget, unassigned is 0 and the bar is the budgeted
 * total. Zero income gives the same, so the split never divides by zero.
 */
export function committedFlexibleSplit(state: BudgetsState, subscriptionsTotal: number, income: number): PlanSplit {
  const subs = nonNegativeCents(subscriptionsTotal);
  const bills = state.budgets.find((b) => b.category === 'Bills')?.amount ?? 0;
  const committed = cents(subs + bills);
  const budgeted = cents(totalBudgeted(state) + subs);
  const flexible = cents(budgeted - committed);
  const unassigned = Math.max(0, cents(nonNegativeCents(income) - budgeted));
  const total = cents(committed + flexible + unassigned);
  const share = (n: number) => (total > 0 ? ratio(n / total) : 0);
  return {
    committed,
    flexible,
    unassigned,
    total,
    committedPct: share(committed),
    flexiblePct: share(flexible),
    unassignedPct: share(unassigned),
  };
}

export interface DonutSlice {
  key: SliceKey;
  label: string;
  amount: number;
  /** Share of the ring, 0..1. The slices sum to 1 (within 4 dp rounding). */
  fraction: number;
  group: 'committed' | 'flexible' | 'unassigned';
}

export interface DonutModel {
  /**
   * Committed first (Subscriptions, Bills), then the other categories in display order, then
   * Unassigned. Each group is contiguous, so the bar can reuse this order.
   */
  slices: DonutSlice[];
  /** Sum of the slice amounts: the full ring. 0 when nothing is planned. */
  total: number;
  /** budgeted − income when the plan exceeds income, else 0. There is no Unassigned slice then. */
  overBy: number;
  /** Savings rate for the centre. Null at zero income; never below 0 (an over-budget plan shows 0). */
  centre: number | null;
}

/**
 * One slice per budgeted category (amount above 0), Subscriptions when above 0, and Unassigned
 * when income exceeds the plan. Fractions are over the total of the slices. When the plan
 * exceeds income the ring is the budgeted total, with no Unassigned slice and `overBy` set.
 */
export function donutSlices(state: BudgetsState, subscriptionsTotal: number, income: number): DonutModel {
  const subs = nonNegativeCents(subscriptionsTotal);
  const inc = nonNegativeCents(income);
  const budgeted = cents(totalBudgeted(state) + subs);
  const over = budgeted > inc;
  const overBy = over ? cents(budgeted - inc) : 0;
  const unassigned = over ? 0 : cents(inc - budgeted);

  const amountOf = (c: Category) => state.budgets.find((b) => b.category === c)?.amount ?? 0;
  const raw: Omit<DonutSlice, 'fraction'>[] = [];
  if (subs > 0) raw.push({ key: 'subscriptions', label: 'Subscriptions', amount: subs, group: 'committed' });
  const categoriesInOrder: Category[] = ['Bills', ...CATEGORIES.filter((c) => c !== 'Bills')];
  for (const c of categoriesInOrder) {
    const a = amountOf(c);
    if (a > 0) raw.push({ key: c, label: c, amount: a, group: c === 'Bills' ? 'committed' : 'flexible' });
  }
  if (unassigned > 0) raw.push({ key: 'unassigned', label: 'Unassigned', amount: unassigned, group: 'unassigned' });

  const total = cents(raw.reduce((sum, s) => sum + s.amount, 0));
  const slices = raw.map((s) => ({ ...s, fraction: total > 0 ? ratio(s.amount / total) : 0 }));
  const rate = savingsRate(inc, budgeted);
  return { slices, total, overBy, centre: rate === null ? null : Math.max(0, rate) };
}
