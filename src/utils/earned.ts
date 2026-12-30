import type { FormState } from '../types/form';
import type { OtEntry, PayResult, PayrollConfig } from '../types/payroll';
import { computePay } from './computePay';
import { dayKind, isInOtCycle, parseIsoDate } from './cycle';
import { paidStatus, type OtHours } from './dayLog';
import { normalExtraHours, publicHolidayExtraHours, saturdayExtraHours, sundayExtraHours } from './payroll';

/** Extra hours past 5:45 AM that a marked shift is paid for. */
function paidExtraHours(entry: OtEntry, date: Date, otHours: OtHours): number {
  if (entry.status === 'ph') return publicHolidayExtraHours(entry.phEnd);
  const kind = dayKind(date);
  if (kind === 'sunday') return sundayExtraHours(entry.sundayEnd);
  if (kind === 'saturday') return saturdayExtraHours(entry.saturdayEnd);
  const status = paidStatus(entry, kind);
  return normalExtraHours(entry.normalEnd) + (status === 'ot' ? otHours.short : status === 'otLong' ? otHours.long : 0);
}

/**
 * A shift starts 8:00 PM on the entry's date and ends the NEXT morning at 5:45 AM plus its paid
 * extra hours, in the device's local time. Finished = `now` is at or after that end.
 */
export function isShiftFinished(entry: OtEntry, now: Date, otHours: OtHours): boolean {
  const d = parseIsoDate(entry.date);
  if (!d) return false;
  const minutes = 45 + Math.round(paidExtraHours(entry, d, otHours) * 60);
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 5, minutes);
  return now.getTime() >= end.getTime();
}

export interface EarnedSoFar {
  /** Pay with the full month's salary and allowance, but only finished shifts. */
  result: PayResult;
  /** Shifts marked in this OT cycle. */
  marked: number;
  /** Marked shifts that have not finished yet. */
  upcoming: number;
}

/** Null outside "Pick dates" (or with an invalid month): typed totals have no dates. */
export function earnedSoFar(form: FormState, config: PayrollConfig, now: Date): EarnedSoFar | null {
  const { cycle, fromCalendar } = computePay(form, config);
  if (!fromCalendar || !cycle) return null;
  const otHours = { short: config.rules.weekdayOtHoursPerDay, long: config.rules.weekdayOtHoursLong };
  const marked = form.entries.filter((e) => {
    const d = parseIsoDate(e.date);
    return d !== null && isInOtCycle(d, cycle);
  });
  const finished = marked.filter((e) => isShiftFinished(e, now, otHours));
  return {
    result: computePay({ ...form, entries: finished }, config).result,
    marked: marked.length,
    upcoming: marked.length - finished.length,
  };
}
