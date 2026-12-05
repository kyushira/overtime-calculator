/**
 * Pure helpers for the Budgeting dashboard: days to payday and the ordinal suffix. No React, no
 * storage. Every "today" comes in as a parameter so the tests stay deterministic.
 */
import { todayDayNumber } from '../subscriptions/subscriptionsModel';
import { DEFAULT_CONFIG } from '../utils/defaults';

const MS_PER_DAY = 86_400_000;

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
