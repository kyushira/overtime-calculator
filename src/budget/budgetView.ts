/**
 * Pure view-model for the Budgeting screen: the numbers and orderings the components draw. Money
 * logic stays in budgetModel and goalModel; this file only shapes their output for display. No
 * React, no storage. Every "today" comes in as a parameter.
 */
import { money, moneyWhole, MONTHS } from '../utils/format';
import { daysToPayday, normalisePayDay } from './dashboardModel';
import {
  BUCKETS,
  GENERAL_SAVINGS_ID,
  NAME_MAX,
  monthlyFromAnnual,
  statusLine,
  validateTargets,
  type Bucket,
  type BudgetCategory,
  type BudgetState,
  type BudgetSummary,
  type BucketSummary,
  type CategoryInput,
  type DeltaStatus,
  type Targets,
} from './budgetModel';
import { sanitiseGoal, type GoalState } from './goalModel';
import { UPCOMING_WINDOW_DAYS, upcoming, type Subscription, type UpcomingItem } from '../subscriptions/subscriptionsModel';

/** Half a cent: float noise below this is not a real surplus or shortfall. */
const EPS = 0.005;

/** Whole dollars when the amount is whole (S$400), two decimals otherwise (S$61.67). */
export function formatSGD(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Math.abs(r - Math.round(r)) < EPS ? moneyWhole(Math.round(r)) : money(r);
}

/** The hero caption, e.g. "December plan · 23 days to payday". */
export function planCaption(today: Date, payDay: number): string {
  const days = daysToPayday(today, normalisePayDay(payDay));
  return `${MONTHS[today.getMonth()]} plan · ${days} ${days === 1 ? 'day' : 'days'} to payday`;
}

export type StatusTone = 'good' | 'bad' | 'sat' | 'muted';

/** The big hero line and its colour. Income of 0 is a muted prompt, not a warning. */
export function heroStatus(summary: BudgetSummary): { text: string; tone: StatusTone } {
  const text = statusLine(summary.status, formatSGD);
  switch (summary.status.kind) {
    case 'no-income':
      return { text, tone: 'muted' };
    case 'on-plan':
      return { text, tone: 'good' };
    case 'over':
    case 'over-assigned':
      return { text, tone: 'bad' };
    case 'unassigned':
      return { text, tone: 'sat' };
  }
}

/** Percentages across the single plan bar. Segments are clamped so they never pass 100 in total. */
export interface PlanBar {
  segments: Record<Bucket, { left: number; width: number }>;
  unassigned: { left: number; width: number };
  /** Target marks on the income scale: the end of Needs and the end of Wants. */
  ticks: [number, number];
}

const pct = (n: number): number => Math.round(Math.min(100, Math.max(0, n)) * 100) / 100;

/**
 * Bar geometry. Each bucket's width is its budgeted share of income (a percent of income, so
 * 100 means the whole income). Over-assigned money is clamped so the total stops at 100 and
 * the ticks keep their place. No income: nothing is budgeted, so the whole bar is unassigned
 * (greyed) and only the ticks show the targets.
 */
export function planBar(summary: BudgetSummary): PlanBar {
  const { buckets, income } = summary;
  const ticks: [number, number] = [buckets.needs.targetPct, buckets.needs.targetPct + buckets.wants.targetPct];
  const segments = { needs: { left: 0, width: 0 }, wants: { left: 0, width: 0 }, savings: { left: 0, width: 0 } };
  if (income <= 0) return { segments, unassigned: { left: 0, width: 100 }, ticks };
  let left = 0;
  for (const b of BUCKETS) {
    const raw = pct((buckets[b].budgeted / income) * 100);
    const width = Math.min(raw, 100 - left);
    segments[b] = { left: pct(left), width: pct(width) };
    left += width;
  }
  return { segments, unassigned: { left: pct(left), width: pct(100 - left) }, ticks };
}

export type BucketRow =
  | { kind: 'subscriptions'; amount: number; count: number }
  | { kind: 'sinking'; monthly: number; count: number }
  | { kind: 'category'; category: BudgetCategory };

/**
 * Rows of one bucket, in display order.
 * Needs: Subscriptions (synced), then one sinking-funds row when any yearly Needs category
 * exists, then the non-yearly Needs categories in state order. Yearly ones live in the sinking
 * row. Wants: every category in state order, yearly included. Savings: General savings first,
 * then the other savings categories. The goal row is not a category; the page draws it first.
 */
export function bucketRows(state: BudgetState, bucket: Bucket, subs: { amount: number; count: number }): BucketRow[] {
  const cats = state.categories.filter((c) => c.bucket === bucket);
  if (bucket === 'needs') {
    const yearly = cats.filter((c) => c.yearly);
    const rows: BucketRow[] = [{ kind: 'subscriptions', amount: subs.amount, count: subs.count }];
    if (yearly.length > 0) {
      const monthly = Math.round(yearly.reduce((sum, c) => sum + c.amount, 0) * 100) / 100;
      rows.push({ kind: 'sinking', monthly, count: yearly.length });
    }
    for (const c of cats) if (!c.yearly) rows.push({ kind: 'category', category: c });
    return rows;
  }
  if (bucket === 'savings') {
    const general = cats.filter((c) => c.id === GENERAL_SAVINGS_ID);
    const others = cats.filter((c) => c.id !== GENERAL_SAVINGS_ID);
    return [...general, ...others].map((category) => ({ kind: 'category', category }));
  }
  return cats.map((category) => ({ kind: 'category', category }));
}

/** Each bucket's off-target flag, keyed by bucket. */
export function offTargetFlags(summary: BudgetSummary): Record<Bucket, boolean> {
  return {
    needs: summary.buckets.needs.offTarget,
    wants: summary.buckets.wants.offTarget,
    savings: summary.buckets.savings.offTarget,
  };
}

/** Buckets that are off target start open; the rest start collapsed. */
export function initialOpenBuckets(summary: BudgetSummary): Record<Bucket, boolean> {
  return offTargetFlags(summary);
}

/**
 * Buckets that became off target since `prev`, i.e. the transition only. The page opens these once;
 * a bucket that stays off target is not re-opened, so a user who closed it keeps it closed.
 */
export function newlyOffTarget(prev: Record<Bucket, boolean>, summary: BudgetSummary): Bucket[] {
  return BUCKETS.filter((b) => summary.buckets[b].offTarget && !prev[b]);
}

/** Pill tone for a bucket's delta. Text always comes from deltaPillText, so colour is never alone. */
export function deltaTone(status: DeltaStatus): 'bad' | 'sat' | 'good' | 'muted' {
  switch (status) {
    case 'over':
      return 'bad';
    case 'short':
      return 'sat';
    case 'room':
    case 'ahead':
      return 'good';
    case 'on-target':
      return 'muted';
  }
}

/** Mini bar in a bucket header: budgeted against target, capped at full. 0 when there is no target. */
export function miniBarFraction(b: BucketSummary): number {
  if (b.targetAmount <= 0) return 0;
  return Math.round(Math.min(1, b.budgeted / b.targetAmount) * 1e4) / 1e4;
}

export type AssignBar =
  | { kind: 'hidden' }
  | { kind: 'unassigned'; amount: number; label: string }
  | { kind: 'over'; amount: number; label: string; review: Bucket | null };

/**
 * The sticky assign bar. Hidden with no income or nothing unassigned. Money left over reads
 * "S$310 unassigned · Send to Savings". Over-assigned money reads "Budgeted S$90 more than
 * income · Review", and Review points at the most over bucket (null: the page scrolls to the hero).
 */
export function assignBarState(summary: BudgetSummary): AssignBar {
  if (summary.income <= 0) return { kind: 'hidden' };
  if (summary.unassigned > EPS) {
    const amount = summary.unassigned;
    return { kind: 'unassigned', amount, label: `${formatSGD(amount)} unassigned · Send to Savings` };
  }
  if (summary.unassigned < -EPS) {
    const amount = -summary.unassigned;
    return {
      kind: 'over',
      amount,
      label: `Budgeted ${formatSGD(amount)} more than income · Review`,
      review: summary.mostOverBucket,
    };
  }
  return { kind: 'hidden' };
}

/** Upcoming renewals for the Due soon row: count, total cost and the list, soonest first. */
export interface DueSoon {
  count: number;
  total: number;
  items: UpcomingItem[];
}

export function dueSoon(subs: readonly Subscription[], today: Date): DueSoon {
  const items = upcoming(subs, today, UPCOMING_WINDOW_DAYS);
  const total = Math.round(items.reduce((sum, i) => sum + i.sub.cost, 0) * 100) / 100;
  return { count: items.length, total, items };
}

/** Goal progress bar fraction, saved over target, 0..1. */
export function goalProgress(goal: GoalState): number {
  return Math.round(Math.min(1, goal.saved / goal.targetAmount) * 1e4) / 1e4;
}

/** The goal's "S$6,400 of S$15,000" line. */
export function goalAmountText(goal: GoalState): string {
  return `${formatSGD(goal.saved)} of ${formatSGD(goal.targetAmount)}`;
}

/** Icon keys for categories. The component maps each key to a lucide icon. */
export type CategoryIconKey = 'Utensils' | 'Bus' | 'Receipt' | 'HeartPulse' | 'Clapperboard' | 'ShoppingBag' | 'PiggyBank' | 'Repeat' | 'CalendarClock' | 'Tag';

const ICON_BY_NAME: Record<string, CategoryIconKey> = {
  food: 'Utensils',
  transport: 'Bus',
  bills: 'Receipt',
  health: 'HeartPulse',
  entertainment: 'Clapperboard',
  shopping: 'ShoppingBag',
};

/** By name (users rename), case-insensitive. Savings and unknown names fall back to a bucket icon. */
export function categoryIcon(name: string, bucket: Bucket): CategoryIconKey {
  const known = ICON_BY_NAME[name.trim().toLowerCase()];
  if (known) return known;
  return bucket === 'savings' ? 'PiggyBank' : 'Tag';
}

/** The category sheet's fields as the user types them. Amounts are strings so the field can be empty. */
export interface CategoryDraft {
  name: string;
  amount: string;
  bucket: Bucket;
  yearly: boolean;
  annual: string;
  dueMonth: number;
}

export function newCategoryDraft(bucket: Bucket): CategoryDraft {
  return { name: '', amount: '', bucket, yearly: false, annual: '', dueMonth: 1 };
}

export function draftFromCategory(c: BudgetCategory): CategoryDraft {
  return {
    name: c.name,
    amount: c.yearly ? '' : String(c.amount),
    bucket: c.bucket,
    yearly: c.yearly,
    annual: c.annualAmount !== undefined ? String(c.annualAmount) : '',
    dueMonth: c.dueMonth ?? 1,
  };
}

/** Parses a typed amount. Blank counts as 0; anything else must be a finite, non-negative number. */
function parseAmount(s: string): number | null {
  if (s.trim() === '') return 0;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Monthly figure shown live under a yearly cost, e.g. "S$62/mo". Null while the annual amount is not valid. */
export function draftMonthly(d: CategoryDraft): number | null {
  const annual = parseAmount(d.annual);
  return annual === null ? null : monthlyFromAnnual(annual);
}

/** The sheet's draft as model input, or null when Save must stay disabled. */
export function draftToInput(d: CategoryDraft): CategoryInput | null {
  const name = d.name.trim();
  if (name.length === 0 || name.length > NAME_MAX) return null;
  if (d.yearly) {
    const annual = parseAmount(d.annual);
    if (annual === null || !Number.isInteger(d.dueMonth) || d.dueMonth < 1 || d.dueMonth > 12) return null;
    return { name, amount: 0, bucket: d.bucket, yearly: true, annualAmount: annual, dueMonth: d.dueMonth };
  }
  const amount = parseAmount(d.amount);
  if (amount === null) return null;
  return { name, amount, bucket: d.bucket, yearly: false };
}

/** The goal sheet's fields as typed. */
export interface GoalDraft {
  name: string;
  target: string;
  saved: string;
  targetMonth: string;
}

export function goalDraftFrom(goal: GoalState | null): GoalDraft {
  if (goal === null) return { name: '', target: '', saved: '', targetMonth: '' };
  return { name: goal.name, target: String(goal.targetAmount), saved: String(goal.saved), targetMonth: goal.targetMonth };
}

/**
 * The goal as a valid GoalState, or null while the draft is incomplete or invalid. Blank saved
 * counts as 0; NaN, negative or non-finite saved amounts keep Save disabled. Keeps the existing
 * monthly contribution, so editing the goal never changes what is budgeted to it.
 */
export function draftToGoal(d: GoalDraft, previous: GoalState | null): GoalState | null {
  const saved = parseAmount(d.saved);
  if (saved === null) return null;
  return sanitiseGoal({
    v: 1,
    name: d.name,
    targetAmount: Number(d.target),
    targetMonth: d.targetMonth,
    saved,
    contribution: previous?.contribution ?? 0,
  });
}

/** One typed bucket target: a whole number from 0 to 100. Blank, decimals and anything else are null. */
export function parseTargetInput(s: string): number | null {
  const t = s.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n <= 100 ? n : null;
}

export interface TargetsDraftResult {
  /** Sum of the three typed values, or null while any of them is not a whole number. */
  total: number | null;
  /** The targets when they are valid (sum to exactly 100), else null. */
  targets: Targets | null;
}

/** The targets sheet's three typed values as targets. Save stays disabled until the result is valid. */
export function targetsFromDraft(vals: Record<Bucket, string>): TargetsDraftResult {
  const needs = parseTargetInput(vals.needs);
  const wants = parseTargetInput(vals.wants);
  const savings = parseTargetInput(vals.savings);
  if (needs === null || wants === null || savings === null) return { total: null, targets: null };
  const t: Targets = { needs, wants, savings };
  return { total: needs + wants + savings, targets: validateTargets(t) ? t : null };
}
