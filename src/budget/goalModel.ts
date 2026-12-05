/**
 * Pure model for the Budgeting savings goal: a named target amount to reach by a month, the amount
 * already saved, and the monthly contribution budgeted to it (that contribution counts in Savings).
 * No React, no storage I/O. Every "today" comes in as a parameter so the tests stay deterministic.
 */

export const GOAL_STORAGE_KEY = 'otcalc.goal.v1';
export const GOAL_NAME_MAX = 20;

export interface GoalState {
  v: 1;
  name: string;
  /** SGD, > 0, cents. */
  targetAmount: number;
  /** Target month as 'yyyy-mm'. */
  targetMonth: string;
  /** SGD already saved towards the target, >= 0, cents. */
  saved: number;
  /** SGD budgeted to the goal each month, >= 0, cents. Counts in the Savings bucket. */
  contribution: number;
}

export const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Round to cents so float noise never reaches the screen. */
function cents(n: number): number {
  return Math.round(n * 100) / 100;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** A finite, non-negative amount in cents, or null. */
function money(n: unknown): number | null {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return null;
  return cents(n);
}

/** Year and month (1..12) from 'yyyy-mm', or null when it is not a valid month. */
function parseMonth(s: string): { y: number; m: number } | null {
  const match = MONTH_RE.exec(s);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]) };
}

/**
 * Turns whatever is in storage into a clean goal, or null. Needs a name (trimmed, clamped to 20
 * chars), a target above zero and a valid 'yyyy-mm' month. Missing or invalid saved and
 * contribution amounts count as 0.
 */
export function sanitiseGoal(raw: unknown): GoalState | null {
  if (!isObj(raw) || typeof raw.name !== 'string') return null;
  const name = raw.name.trim().slice(0, GOAL_NAME_MAX).trim();
  if (name.length === 0) return null;
  const targetAmount = money(raw.targetAmount);
  if (targetAmount === null || targetAmount <= 0) return null;
  if (typeof raw.targetMonth !== 'string' || parseMonth(raw.targetMonth) === null) return null;
  return {
    v: 1,
    name,
    targetAmount,
    targetMonth: raw.targetMonth,
    saved: money(raw.saved) ?? 0,
    contribution: money(raw.contribution) ?? 0,
  };
}

/**
 * Whole months from this month to the target month. A target in the current month or the past
 * counts as 1, so the monthly figure never divides by zero.
 */
export function monthsUntil(targetMonth: string, today: Date): number {
  const p = parseMonth(targetMonth);
  if (p === null) return 1;
  const diff = p.y * 12 + p.m - (today.getFullYear() * 12 + today.getMonth() + 1);
  return Math.max(1, diff);
}

/** Monthly amount needed to reach the target by the target month: (target − saved) spread over the months left. */
export function requiredMonthly(goal: GoalState, today: Date): number {
  return cents(Math.max(0, goal.targetAmount - goal.saved) / monthsUntil(goal.targetMonth, today));
}

/** Monthly amount still missing from the contribution: max(0, required − contribution). */
export function goalShortfall(goal: GoalState, today: Date): number {
  return cents(Math.max(0, requiredMonthly(goal, today) - goal.contribution));
}

/** The goal with its monthly contribution set to exactly what is required. */
export function fixGoal(goal: GoalState, today: Date): GoalState {
  return { ...goal, contribution: requiredMonthly(goal, today) };
}

/**
 * The one-line goal meta under the progress bar. Whole dollars for display. Short of the
 * required amount it reads "Short $117/mo · Fix" in the sat tone; otherwise "Need $717/mo to hit
 * Jun 2027" in the muted tone.
 */
export function goalMeta(goal: GoalState, today: Date, fmt: (n: number) => string): { text: string; tone: 'muted' | 'sat' } {
  const required = Math.round(requiredMonthly(goal, today));
  const short = Math.round(goalShortfall(goal, today));
  if (short > 0) return { text: `Short ${fmt(short)}/mo · Fix`, tone: 'sat' };
  const p = parseMonth(goal.targetMonth);
  const when = p === null ? goal.targetMonth : `${MONTH_ABBR[p.m - 1]} ${p.y}`;
  return { text: `Need ${fmt(required)}/mo to hit ${when}`, tone: 'muted' };
}
