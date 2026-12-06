/**
 * Pure model for the Overview dashboard (Home): free-money share, the merged "upcoming" list
 * (subscription renewals and sinking-fund due items) and the money-flow shares. No React, no
 * storage. Every "today" comes in as a parameter so the tests stay deterministic.
 */
import type { BudgetSummary, SinkingFundRow } from '../budget/budgetModel';
import { MONTH_ABBR } from '../budget/goalModel';
import { formatRenewalDate, todayDayNumber, UPCOMING_WINDOW_DAYS, type UpcomingItem } from '../subscriptions/subscriptionsModel';

const MS_PER_DAY = 86_400_000;

/**
 * Share of income not assigned to any bucket, as a percent 0..100 (one decimal). Zero when there
 * is no income. Over-assigned money (negative unassigned) is not "free", so it clamps to 0.
 */
export function freePct(unassigned: number, income: number): number {
  if (!Number.isFinite(income) || income <= 0 || !Number.isFinite(unassigned)) return 0;
  const pct = Math.min(100, Math.max(0, (unassigned / income) * 100));
  return Math.round(pct * 10) / 10;
}

/** Whole days to payday as shown in the hero: "Payday today", "1 day to payday", "23 days to payday". */
export function paydayText(days: number): string {
  if (days <= 0) return 'Payday today';
  return days === 1 ? '1 day to payday' : `${days} days to payday`;
}

/**
 * One row in the merged Upcoming list. A subscription is dated by its renewal day. A sinking-fund
 * item only has a due month, so it is month-level: it sorts as the 1st of the due month, or as
 * today when that month is the current one (the 1st has already passed). `amount` is the lump sum
 * due (the annual cost for sinking funds, the plan cost for subscriptions).
 */
export interface UpcomingEntry {
  kind: 'subscription' | 'sinking';
  name: string;
  /** "3 Dec 2026" for a subscription, "Due Mar 2027" for a sinking fund. */
  dateLabel: string;
  amount: number;
  /** Local day number used for ordering (days since epoch). Soonest first. */
  sortKey: number;
}

/** Day number of the 1st of a month, where month is 0-based and may run past 11 (rolls the year). */
function firstOfMonthDay(year: number, month0: number): number {
  return Math.round(Date.UTC(year, month0, 1) / MS_PER_DAY);
}

/**
 * Sinking-fund funds due this month or next month, with Dec to Jan wrapping into the next year.
 * Dated month-level as described on UpcomingEntry.
 */
function sinkingEntries(rows: readonly SinkingFundRow[], today: Date): UpcomingEntry[] {
  const y = today.getFullYear();
  const m0 = today.getMonth();
  const todayDay = todayDayNumber(today);
  const out: UpcomingEntry[] = [];
  for (const row of rows) {
    if (!Number.isInteger(row.dueMonth) || row.dueMonth < 1 || row.dueMonth > 12) continue;
    const dueIdx = row.dueMonth - 1;
    const offset = (((dueIdx - m0) % 12) + 12) % 12;
    if (offset !== 0 && offset !== 1) continue;
    // Next month after December is January of the following year.
    const year = m0 + offset > 11 ? y + 1 : y;
    const first = firstOfMonthDay(year, dueIdx);
    out.push({
      kind: 'sinking',
      name: row.name,
      dateLabel: `Due ${MONTH_ABBR[dueIdx]} ${year}`,
      amount: row.annual,
      sortKey: offset === 0 ? Math.max(first, todayDay) : first,
    });
  }
  return out;
}

/**
 * One list for the Upcoming card: subscription renewals within the window (0..30 days, from
 * upcoming()) plus sinking funds due this or next month, soonest first. Ties keep the input order
 * within each kind, subscriptions before sinking funds. Non-finite amounts count as 0.
 */
export function mergeUpcoming(
  subsUpcoming: readonly UpcomingItem[],
  sinkingRows: readonly SinkingFundRow[],
  today: Date,
): UpcomingEntry[] {
  const todayDay = todayDayNumber(today);
  const subs: UpcomingEntry[] = [];
  for (const item of subsUpcoming) {
    if (!(item.days >= 0 && item.days <= UPCOMING_WINDOW_DAYS)) continue;
    subs.push({
      kind: 'subscription',
      name: item.sub.name,
      dateLabel: formatRenewalDate(item.sub.nextRenewal),
      amount: Number.isFinite(item.sub.cost) ? item.sub.cost : 0,
      sortKey: todayDay + item.days,
    });
  }
  const sinking = sinkingEntries(sinkingRows, today).map((e) => ({
    ...e,
    amount: Number.isFinite(e.amount) ? e.amount : 0,
  }));
  return [...subs, ...sinking].sort((a, b) => a.sortKey - b.sortKey || (a.kind === b.kind ? 0 : a.kind === 'subscription' ? -1 : 1));
}

/** Money-flow shares for the Overview. Needs/Wants/Savings are null when there is no income (shown as a dash). */
export interface FlowShares {
  needs: number | null;
  wants: number | null;
  savings: number | null;
  /** Unassigned share of income, 0..100. */
  free: number;
}

/** Shares of income for the money-flow section. Reads the bucket shares from the plan summary. */
export function flowShares(summary: BudgetSummary): FlowShares {
  return {
    needs: summary.buckets.needs.sharePct,
    wants: summary.buckets.wants.sharePct,
    savings: summary.buckets.savings.sharePct,
    free: freePct(summary.unassigned, summary.income),
  };
}
