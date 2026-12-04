/**
 * Parses the date formats that appear in SG bank statement exports into canonical yyyy-mm-dd.
 * Pure: no I/O. Calendar validity is checked by isoDayNumber, so 31/02/2026 is rejected.
 */
import { isoDayNumber } from '../subscriptions/subscriptionsModel';

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_FIRST = /^(\d{1,2})([/-])(\d{1,2})\2(\d{4})$/;
const DAY_MON_YEAR = /^(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\s+(\d{4})$/;

function canonical(y: number, mo: number, d: number): string | null {
  const iso = `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isoDayNumber(iso) === null ? null : iso;
}

export function parseStatementDate(s: string): string | null {
  const t = s.trim();

  const iso = ISO.exec(t);
  if (iso) return canonical(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const dayFirst = DAY_FIRST.exec(t);
  if (dayFirst) return canonical(Number(dayFirst[4]), Number(dayFirst[3]), Number(dayFirst[1]));

  const dayMon = DAY_MON_YEAR.exec(t);
  if (dayMon) {
    const mo = MONTHS[dayMon[2].toLowerCase()];
    if (mo === undefined) return null;
    return canonical(Number(dayMon[3]), mo, Number(dayMon[1]));
  }

  return null;
}
