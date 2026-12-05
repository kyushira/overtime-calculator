/**
 * Pure model for Budgeting: monthly SGD categories grouped into three buckets (Needs, Wants,
 * Savings) measured against editable 50/30/20 targets. Subscriptions and the savings goal are
 * passed in by the page (never stored here). No React, no storage I/O beyond the pure load and
 * migrate helpers, which take raw values. Every "today" comes in as a parameter.
 */
import type { FormState } from '../types/form';
import type { PayrollConfig } from '../types/payroll';
import { computePay } from '../utils/computePay';
import { calculatePay, targetBase } from '../utils/payroll';
import { goalShortfall, MONTH_ABBR, type GoalState } from './goalModel';

export const BUDGET_STORAGE_KEY = 'otcalc.budget.v2';
export const LEGACY_BUDGET_KEY = 'otcalc.budget.v1';

export type Bucket = 'needs' | 'wants' | 'savings';
export const BUCKETS: readonly Bucket[] = ['needs', 'wants', 'savings'];
export const BUCKET_LABEL: Record<Bucket, string> = { needs: 'Needs', wants: 'Wants', savings: 'Savings' };

export const NAME_MAX = 20;
/** Reserved savings category: always present, cannot be deleted, moved or made yearly. */
export const GENERAL_SAVINGS_ID = 'general-savings';
export const GENERAL_SAVINGS_NAME = 'General savings';

/** A bucket counts as on target within this share of income (minimum $1). */
export const ON_TARGET_TOLERANCE_PCT = 0.01;
/** Half a cent: float noise below this never makes a plan look over or unassigned. */
const EPS = 0.005;

export interface BudgetCategory {
  /** Stable id. Defaults use slugs; new ones come from newCategoryId(). */
  id: string;
  /** Trimmed, 1..20 characters. */
  name: string;
  /** SGD per month, >= 0, cents. For a yearly category this is derived from annualAmount. */
  amount: number;
  bucket: Bucket;
  yearly: boolean;
  /** Yearly categories only: SGD per year, >= 0, cents. */
  annualAmount?: number;
  /** Yearly categories only: due month 1..12. */
  dueMonth?: number;
  /** Optional read-only link to the Car module (the "My Car" chip). Never set by the model. */
  linked?: 'car';
}

/** Integer percents, each 0..100, summing to exactly 100. */
export interface Targets {
  needs: number;
  wants: number;
  savings: number;
}

export const DEFAULT_TARGETS: Targets = { needs: 50, wants: 30, savings: 20 };

export interface BudgetState {
  v: 2;
  categories: BudgetCategory[];
  targets: Targets;
}

/** Input for add and update. For a yearly category, `amount` is ignored and derived. */
export interface CategoryInput {
  name: string;
  amount: number;
  bucket: Bucket;
  yearly: boolean;
  annualAmount?: number;
  dueMonth?: number;
  linked?: 'car';
}

export type DeltaStatus = 'over' | 'room' | 'short' | 'ahead' | 'on-target';

export interface BucketSummary {
  bucket: Bucket;
  /** From the state's targets. */
  targetPct: number;
  /** cents(income × targetPct / 100). */
  targetAmount: number;
  /** Sum of the bucket. Needs includes Subscriptions; Savings includes the goal contribution. */
  budgeted: number;
  /** budgeted / income × 100, rounded to 1 dp. Null when income is 0. */
  sharePct: number | null;
  /** cents(budgeted − targetAmount). Positive means above target. */
  delta: number;
  status: DeltaStatus;
  /** 'over' or 'short': drives the auto-open of the bucket. */
  offTarget: boolean;
}

export type PlanStatus =
  | { kind: 'no-income' }
  | { kind: 'over-assigned'; amount: number }
  | { kind: 'over'; bucket: 'needs' | 'wants'; amount: number }
  | { kind: 'unassigned'; amount: number }
  | { kind: 'on-plan' };

export interface BudgetSummary {
  income: number;
  /** All categories + Subscriptions + the goal contribution. */
  budgeted: number;
  /** cents(income − budgeted). Negative means over-assigned. */
  unassigned: number;
  /** Monthly Subscriptions total, counted in Needs. */
  subscriptions: number;
  /** Monthly amounts of yearly categories in Needs (sinking funds count as needs). */
  sinkingMonthly: number;
  /** Monthly contribution to the savings goal, counted in Savings. */
  goalContribution: number;
  /** Savings budgeted / income, 4 dp. Null when income is 0. Equals the Savings share. */
  savingsRate: number | null;
  buckets: Record<Bucket, BucketSummary>;
  status: PlanStatus;
  /** Review target: the needs/wants bucket with the largest positive delta, else Savings if short, else null. */
  mostOverBucket: Bucket | null;
}

export interface SinkingFundRow {
  id: string;
  name: string;
  annual: number;
  monthly: number;
  dueMonth: number;
  /** 'Mar' */
  dueLabel: string;
  /** Projected: monthly × months since the last due month (due this month = 0), capped at annual. */
  savedSoFar: number;
  /** savedSoFar / annual, 4 dp. 0 when annual is 0. */
  savedFraction: number;
  linked?: 'car';
}

/** Result of assigning money. Money to a category other than the goal or General savings moves neither counter. */
export interface AssignResult {
  state: BudgetState;
  goal: GoalState | null;
  movedToGoal: number;
  movedToGeneral: number;
}

/** Round to cents so float noise never reaches the screen. */
function cents(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Round a ratio to 4 decimal places. */
function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

/** A finite, non-negative amount in cents; anything else counts as 0. */
function nonNegativeCents(n: number): number {
  return Number.isFinite(n) && n > 0 ? cents(n) : 0;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isBucket(v: unknown): v is Bucket {
  return typeof v === 'string' && (BUCKETS as readonly string[]).includes(v);
}

/** A finite, non-negative amount rounded to cents, or null. */
function money(n: unknown): number | null {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return null;
  return cents(n);
}

/** Monthly amount of a yearly cost: cents(annual / 12). Non-finite or negative gives 0. */
export function monthlyFromAnnual(annual: number): number {
  return Number.isFinite(annual) && annual >= 0 ? cents(annual / 12) : 0;
}

/** A fresh id for a custom category: 'c-' + base36 time + random suffix. */
export function newCategoryId(): string {
  return `c-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

const DEFAULT_CATEGORIES: readonly { id: string; name: string; bucket: Bucket }[] = [
  { id: 'food', name: 'Food', bucket: 'needs' },
  { id: 'transport', name: 'Transport', bucket: 'needs' },
  { id: 'bills', name: 'Bills', bucket: 'needs' },
  { id: 'health', name: 'Health', bucket: 'needs' },
  { id: 'entertainment', name: 'Entertainment', bucket: 'wants' },
  { id: 'shopping', name: 'Shopping', bucket: 'wants' },
  { id: 'other', name: 'Other', bucket: 'wants' },
];

function generalSavings(amount: number): BudgetCategory {
  return { id: GENERAL_SAVINGS_ID, name: GENERAL_SAVINGS_NAME, amount, bucket: 'savings', yearly: false };
}

/** Seven default categories at $0, then General savings at $0. Default targets. */
export function defaultBudget(): BudgetState {
  return {
    v: 2,
    categories: [
      ...DEFAULT_CATEGORIES.map((c) => ({ id: c.id, name: c.name, amount: 0, bucket: c.bucket, yearly: false })),
      generalSavings(0),
    ],
    targets: { ...DEFAULT_TARGETS },
  };
}

/** True when the value is three integer percents, each 0..100, summing to exactly 100. */
export function validateTargets(t: unknown): t is Targets {
  if (!isObj(t)) return false;
  const vals = [t.needs, t.wants, t.savings];
  if (!vals.every((v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100)) return false;
  return (vals as number[]).reduce((sum, v) => sum + v, 0) === 100;
}

function copyTargets(t: Targets): Targets {
  return { needs: t.needs, wants: t.wants, savings: t.savings };
}

/** The category fields without the id, or null when the raw value is invalid. */
type CategoryFields = Omit<BudgetCategory, 'id'>;

/**
 * Validates one category. Name: trimmed; over 20 chars is rejected, or clamped when `clamp` is set
 * (storage reads). Yearly needs a valid annualAmount and dueMonth, and its amount is derived.
 */
function parseFields(raw: Record<string, unknown>, clamp: boolean): CategoryFields | null {
  if (typeof raw.name !== 'string') return null;
  let name = raw.name.trim();
  if (clamp) name = name.slice(0, NAME_MAX).trim();
  if (name.length === 0 || name.length > NAME_MAX) return null;
  if (!isBucket(raw.bucket)) return null;
  const base = raw.linked === 'car' ? { name, bucket: raw.bucket, linked: 'car' as const } : { name, bucket: raw.bucket };
  if (raw.yearly === true) {
    const annual = money(raw.annualAmount);
    const due = raw.dueMonth;
    if (annual === null || typeof due !== 'number' || !Number.isInteger(due) || due < 1 || due > 12) return null;
    return { ...base, yearly: true, amount: monthlyFromAnnual(annual), annualAmount: annual, dueMonth: due };
  }
  const amount = money(raw.amount);
  if (amount === null) return null;
  return { ...base, yearly: false, amount };
}

/**
 * Turns whatever is in storage into a clean state. Anything that is not an object becomes the
 * defaults. Items with an invalid id, name, bucket or amount are dropped, a repeated id keeps its
 * first valid item, and an invalid yearly item is dropped. General savings is always present and
 * pinned to its name, the savings bucket and non-yearly. Invalid targets become the defaults.
 */
export function sanitiseBudget(raw: unknown): BudgetState {
  if (!isObj(raw)) return defaultBudget();
  const targets = validateTargets(raw.targets) ? copyTargets(raw.targets) : { ...DEFAULT_TARGETS };
  const items: unknown[] = Array.isArray(raw.categories) ? raw.categories : defaultBudget().categories;
  const seen = new Set<string>();
  const out: BudgetCategory[] = [];
  for (const item of items) {
    if (!isObj(item) || typeof item.id !== 'string' || item.id === '' || seen.has(item.id)) continue;
    const id = item.id;
    if (id === GENERAL_SAVINGS_ID) {
      out.push(generalSavings(money(item.amount) ?? 0));
    } else {
      const fields = parseFields(item, true);
      if (fields === null) continue;
      out.push({ id, ...fields });
    }
    seen.add(id);
  }
  if (!seen.has(GENERAL_SAVINGS_ID)) out.push(generalSavings(0));
  return { v: 2, categories: out, targets };
}

/** Sets the targets. Unchanged (same object) unless they are valid and sum to 100. */
export function setTargets(state: BudgetState, t: unknown): BudgetState {
  if (!validateTargets(t)) return state;
  return { ...state, targets: copyTargets(t) };
}

/**
 * Adds a category at the end. Invalid input, an id already in use, or the reserved General savings
 * id returns the state unchanged.
 */
export function addCategory(state: BudgetState, input: CategoryInput, id: string = newCategoryId()): BudgetState {
  const fields = isObj(input) ? parseFields(input, false) : null;
  if (fields === null || id === '' || id === GENERAL_SAVINGS_ID || state.categories.some((c) => c.id === id)) return state;
  return { ...state, categories: [...state.categories, { id, ...fields }] };
}

/**
 * Replaces a category's fields, keeping its id. General savings accepts only a new amount; its
 * name, bucket and yearly flag stay fixed. Unknown id or invalid input returns the state unchanged.
 */
export function updateCategory(state: BudgetState, id: string, input: CategoryInput): BudgetState {
  const idx = state.categories.findIndex((c) => c.id === id);
  if (idx < 0 || !isObj(input)) return state;
  const current = state.categories[idx];
  let next: BudgetCategory;
  if (id === GENERAL_SAVINGS_ID) {
    const amount = money(input.amount);
    if (amount === null) return state;
    next = { ...current, amount };
  } else {
    const fields = parseFields(input, false);
    if (fields === null) return state;
    // The Car link is read-only and set by the Car module, never by an edit: keep the stored one.
    const { linked: _ignored, ...rest } = fields as CategoryFields & { linked?: 'car' };
    next = { id, ...rest, ...(current.linked ? { linked: current.linked } : {}) };
  }
  const categories = [...state.categories];
  categories[idx] = next;
  return { ...state, categories };
}

/** Removes a category. General savings and unknown ids are no-ops. */
export function deleteCategory(state: BudgetState, id: string): BudgetState {
  if (id === GENERAL_SAVINGS_ID || !state.categories.some((c) => c.id === id)) return state;
  return { ...state, categories: state.categories.filter((c) => c.id !== id) };
}

/**
 * Adds delta to a non-yearly category's monthly amount, floored at 0 (a yearly amount is derived,
 * so it is never changed here). Unknown id, yearly category or non-finite delta returns the state unchanged.
 */
export function addToCategory(state: BudgetState, id: string, delta: number): BudgetState {
  if (!Number.isFinite(delta)) return state;
  const idx = state.categories.findIndex((c) => c.id === id);
  if (idx < 0) return state;
  const current = state.categories[idx];
  if (current.yearly) return state;
  const categories = [...state.categories];
  categories[idx] = { ...current, amount: cents(Math.max(0, current.amount + delta)) };
  return { ...state, categories };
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

/** Bucket status against its target. Needs and Wants are over or room; Savings is short or ahead. */
function statusOf(bucket: Bucket, budgeted: number, targetAmount: number, tol: number): DeltaStatus {
  if (bucket === 'savings') {
    if (budgeted < targetAmount - tol) return 'short';
    if (budgeted > targetAmount + tol) return 'ahead';
    return 'on-target';
  }
  if (budgeted > targetAmount + tol) return 'over';
  if (budgeted < targetAmount - tol) return 'room';
  return 'on-target';
}

function bucketSummary(bucket: Bucket, budgeted: number, targetPct: number, income: number): BucketSummary {
  const targetAmount = cents((income * targetPct) / 100);
  const tol = Math.max(1, ON_TARGET_TOLERANCE_PCT * income);
  const status = statusOf(bucket, budgeted, targetAmount, tol);
  return {
    bucket,
    targetPct,
    targetAmount,
    budgeted,
    sharePct: income > 0 ? Math.round((budgeted / income) * 1000) / 10 : null,
    delta: cents(budgeted - targetAmount),
    status,
    offTarget: status === 'over' || status === 'short',
  };
}

/** Priority: no-income → over-assigned → over (largest overage) → unassigned → on-plan. */
function planStatus(income: number, budgeted: number, buckets: Record<Bucket, BucketSummary>): PlanStatus {
  if (income <= 0) return { kind: 'no-income' };
  if (budgeted - income > EPS) return { kind: 'over-assigned', amount: cents(budgeted - income) };
  let worst: 'needs' | 'wants' | null = null;
  for (const b of ['needs', 'wants'] as const) {
    if (buckets[b].status === 'over' && (worst === null || buckets[b].delta > buckets[worst].delta)) worst = b;
  }
  if (worst !== null) return { kind: 'over', bucket: worst, amount: buckets[worst].delta };
  if (income - budgeted > EPS) return { kind: 'unassigned', amount: cents(income - budgeted) };
  return { kind: 'on-plan' };
}

/** Largest positive delta among Needs and Wants (Needs wins a tie), else Savings if short, else null. */
function mostOverBucket(buckets: Record<Bucket, BucketSummary>): Bucket | null {
  let best: 'needs' | 'wants' | null = null;
  for (const b of ['needs', 'wants'] as const) {
    if (buckets[b].delta > 0 && (best === null || buckets[b].delta > buckets[best].delta)) best = b;
  }
  if (best !== null) return best;
  return buckets.savings.status === 'short' ? 'savings' : null;
}

/**
 * The whole-month plan. Needs = category amounts in Needs + Subscriptions. Savings = category
 * amounts in Savings + the goal contribution. `income` is passed in (see monthlyIncome).
 */
export function budgetSummary(
  state: BudgetState,
  subscriptionsTotal: number,
  goal: GoalState | null,
  income: number,
): BudgetSummary {
  const inc = nonNegativeCents(income);
  const subscriptions = nonNegativeCents(subscriptionsTotal);
  const goalContribution = goal ? nonNegativeCents(goal.contribution) : 0;
  const sums: Record<Bucket, number> = { needs: subscriptions, wants: 0, savings: goalContribution };
  let sinkingMonthly = 0;
  for (const c of state.categories) {
    sums[c.bucket] += c.amount;
    if (c.yearly && c.bucket === 'needs') sinkingMonthly += c.amount;
  }
  const buckets = {} as Record<Bucket, BucketSummary>;
  for (const b of BUCKETS) buckets[b] = bucketSummary(b, cents(sums[b]), state.targets[b], inc);
  const budgeted = cents(sums.needs + sums.wants + sums.savings);
  return {
    income: inc,
    budgeted,
    unassigned: cents(inc - budgeted),
    subscriptions,
    sinkingMonthly: cents(sinkingMonthly),
    goalContribution,
    savingsRate: inc > 0 ? round4(buckets.savings.budgeted / inc) : null,
    buckets,
    status: planStatus(inc, budgeted, buckets),
    mostOverBucket: mostOverBucket(buckets),
  };
}

/** One line for the hero, e.g. "On plan", "S$240 over in Wants", "S$310 unassigned". */
export function statusLine(status: PlanStatus, fmt: (n: number) => string): string {
  switch (status.kind) {
    case 'no-income':
      return 'Add your salary to start a plan';
    case 'over-assigned':
      return `Budgeted ${fmt(status.amount)} more than income`;
    case 'over':
      return `${fmt(status.amount)} over in ${BUCKET_LABEL[status.bucket]}`;
    case 'unassigned':
      return `${fmt(status.amount)} unassigned`;
    case 'on-plan':
      return 'On plan';
  }
}

/** Delta pill for a bucket, e.g. "+$60 over", "$120 room", "$117 short", "+$50 ahead", "on target". */
export function deltaPillText(b: BucketSummary, fmt: (n: number) => string): string {
  switch (b.status) {
    case 'over':
      return `+${fmt(b.delta)} over`;
    case 'room':
      return `${fmt(-b.delta)} room`;
    case 'short':
      return `${fmt(-b.delta)} short`;
    case 'ahead':
      return `+${fmt(b.delta)} ahead`;
    case 'on-target':
      return 'on target';
  }
}

/**
 * One row per yearly category, in state order. savedSoFar is projected: monthly × months since the
 * last due month (due this month = 0, at most 11), capped at the annual amount.
 */
export function sinkingFundRows(state: BudgetState, today: Date): SinkingFundRow[] {
  const nowIdx = today.getMonth();
  const rows: SinkingFundRow[] = [];
  for (const c of state.categories) {
    if (!c.yearly || c.annualAmount === undefined || c.dueMonth === undefined) continue;
    const annual = c.annualAmount;
    const dueIdx = c.dueMonth - 1;
    const elapsed = (((nowIdx - dueIdx) % 12) + 12) % 12;
    const savedSoFar = cents(Math.min(annual, c.amount * elapsed));
    rows.push({
      id: c.id,
      name: c.name,
      annual,
      monthly: c.amount,
      dueMonth: c.dueMonth,
      dueLabel: MONTH_ABBR[dueIdx],
      savedSoFar,
      savedFraction: annual > 0 ? round4(savedSoFar / annual) : 0,
      ...(c.linked ? { linked: c.linked } : {}),
    });
  }
  return rows;
}

function hasGeneral(state: BudgetState): boolean {
  return state.categories.some((c) => c.id === GENERAL_SAVINGS_ID);
}

/**
 * "Assign the rest": money from unassigned income. It fills the goal first, up to its shortfall
 * (raising the monthly contribution), and the remainder goes to General savings. No goal, or no
 * shortfall, sends everything to General savings. amount <= 0 (after cents) is a no-op.
 */
export function assignRest(state: BudgetState, goal: GoalState | null, amount: number, today: Date): AssignResult {
  const unchanged: AssignResult = { state, goal, movedToGoal: 0, movedToGeneral: 0 };
  if (!Number.isFinite(amount)) return unchanged;
  const amt = cents(amount);
  if (amt <= 0 || !hasGeneral(state)) return unchanged;
  const movedToGoal = goal ? cents(Math.min(amt, goalShortfall(goal, today))) : 0;
  const movedToGeneral = cents(amt - movedToGoal);
  const nextGoal = goal && movedToGoal > 0 ? { ...goal, contribution: cents(goal.contribution + movedToGoal) } : goal;
  const nextState = movedToGeneral > 0 ? addToCategory(state, GENERAL_SAVINGS_ID, movedToGeneral) : state;
  return { state: nextState, goal: nextGoal, movedToGoal, movedToGeneral };
}

/**
 * Destination picker: send `amount` to the goal's monthly contribution ('goal'), or to a category
 * by id. Invalid amounts, a missing goal, unknown ids and yearly categories are no-ops.
 */
export function assignTo(state: BudgetState, goal: GoalState | null, amount: number, dest: 'goal' | string): AssignResult {
  const unchanged: AssignResult = { state, goal, movedToGoal: 0, movedToGeneral: 0 };
  if (!Number.isFinite(amount)) return unchanged;
  const amt = cents(amount);
  if (amt <= 0) return unchanged;
  if (dest === 'goal') {
    if (goal === null) return unchanged;
    return { state, goal: { ...goal, contribution: cents(goal.contribution + amt) }, movedToGoal: amt, movedToGeneral: 0 };
  }
  const target = state.categories.find((c) => c.id === dest);
  if (target === undefined || target.yearly) return unchanged;
  return {
    state: addToCategory(state, dest, amt),
    goal,
    movedToGoal: 0,
    movedToGeneral: dest === GENERAL_SAVINGS_ID ? amt : 0,
  };
}

/** Legacy v1 category name → v2 default category id. */
const LEGACY_IDS = new Map<string, string>([
  ['Food', 'food'],
  ['Transport', 'transport'],
  ['Bills', 'bills'],
  ['Health', 'health'],
  ['Entertainment', 'entertainment'],
  ['Shopping', 'shopping'],
  ['Other', 'other'],
]);

/**
 * v1 → v2: start from the defaults, then set each valid legacy entry's default category amount.
 * Unknown categories, non-positive or non-finite amounts, and repeats (first wins) are dropped.
 */
function fromLegacy(raw: Record<string, unknown>): BudgetState {
  const state = defaultBudget();
  if (!Array.isArray(raw.budgets)) return state;
  const seen = new Set<string>();
  for (const item of raw.budgets) {
    if (!isObj(item) || typeof item.category !== 'string') continue;
    const id = LEGACY_IDS.get(item.category);
    const amount = money(item.amount);
    if (id === undefined || amount === null || amount <= 0 || seen.has(id)) continue;
    seen.add(id);
    state.categories = state.categories.map((c) => (c.id === id ? { ...c, amount } : c));
  }
  return state;
}

/** Any stored value → a clean v2 state: v2 is sanitised, v1 is converted, anything else is the defaults. */
export function migrateBudget(raw: unknown): BudgetState {
  if (!isObj(raw)) return defaultBudget();
  if (raw.v === 2) return sanitiseBudget(raw);
  if (raw.v === 1) return fromLegacy(raw);
  return defaultBudget();
}

/**
 * Load precedence: a non-null v2 value wins (even when unreadable, which gives the defaults),
 * else a non-null v1 value is converted, else the defaults. The caller writes the result under
 * the v2 key and leaves the v1 key alone (rollback-safe).
 */
export function loadBudget(v2Raw: unknown, v1Raw: unknown): BudgetState {
  if (v2Raw != null) return migrateBudget(v2Raw);
  if (v1Raw != null) return migrateBudget(v1Raw);
  return defaultBudget();
}
