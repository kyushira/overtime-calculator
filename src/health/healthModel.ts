/**
 * Pure model for the Health module: checkups, insurance policies and certificates with a
 * next-due date. No React, no storage I/O. Every function that depends on "today" takes it
 * as a parameter so the tests stay deterministic. Date arithmetic is shared with the
 * Subscriptions module.
 */
import { daysUntil, isoDayNumber } from '../subscriptions/subscriptionsModel';

export type HealthType = 'checkup' | 'insurance' | 'certificate';

export interface HealthItem {
  id: string;
  type: HealthType;
  name: string;
  /** Next due date as a local calendar date, yyyy-mm-dd. */
  nextDue: string;
  /** Optional SGD amount (premium, checkup fee, ...). Absent = not recorded. */
  amount?: number;
  /** Optional free text. */
  note?: string;
}

export const HEALTH_STORAGE_KEY = 'otcalc.health.v1';

/** "Expiring soon" window in days, counting today as day 0 (inclusive at both ends). */
export const EXPIRING_WINDOW_DAYS = 90;

export const HEALTH_TYPES: readonly HealthType[] = ['checkup', 'insurance', 'certificate'];

export type HealthCounts = Record<HealthType, number>;

/** How many items of each type. Every type is always present, zero when none. */
export function countsByType(items: readonly HealthItem[]): HealthCounts {
  const counts: HealthCounts = { checkup: 0, insurance: 0, certificate: 0 };
  for (const item of items) counts[item.type] += 1;
  return counts;
}

/** Singular and plural wording per type. Insurance is the same word in both forms. */
const TYPE_WORDS: Record<HealthType, { one: string; many: string }> = {
  checkup: { one: 'checkup', many: 'checkups' },
  insurance: { one: 'insurance', many: 'insurance' },
  certificate: { one: 'certificate', many: 'certificates' },
};

/**
 * "2 checkups · 1 insurance · 3 certificates". Types with a zero count are left out.
 * With nothing recorded at all, the label is "No items yet".
 */
export function countsLabel(counts: HealthCounts): string {
  const parts: string[] = [];
  for (const type of HEALTH_TYPES) {
    const n = counts[type];
    if (n === 0) continue;
    const words = TYPE_WORDS[type];
    parts.push(`${n} ${n === 1 ? words.one : words.many}`);
  }
  return parts.length === 0 ? 'No items yet' : parts.join(' · ');
}

export interface ExpiringItem {
  item: HealthItem;
  /** Calendar days from today: 0 = today, 1 = tomorrow, up to EXPIRING_WINDOW_DAYS. */
  days: number;
}

/**
 * Items due within the next `windowDays` calendar days, today (0) through windowDays
 * inclusive, soonest first; ties keep name order.
 *
 * Items already past their due date (negative days) are excluded: they are not "coming up",
 * they are overdue. They still appear in the full list, with their date.
 */
export function expiringSoon(
  items: readonly HealthItem[],
  today: Date,
  windowDays: number = EXPIRING_WINDOW_DAYS,
): ExpiringItem[] {
  const out: ExpiringItem[] = [];
  for (const item of items) {
    const days = daysUntil(item.nextDue, today);
    if (days !== null && days >= 0 && days <= windowDays) out.push({ item, days });
  }
  return out.sort((a, b) => a.days - b.days || a.item.name.localeCompare(b.item.name));
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** One stored item, or null when any required field is missing or malformed. */
function sanitiseOne(raw: unknown): HealthItem | null {
  if (!isRecord(raw)) return null;
  const { id, type, name, nextDue, amount, note } = raw;
  if (typeof id !== 'string' || id === '') return null;
  if (type !== 'checkup' && type !== 'insurance' && type !== 'certificate') return null;
  if (typeof name !== 'string' || name.trim() === '') return null;
  if (typeof nextDue !== 'string' || isoDayNumber(nextDue) === null) return null;

  const item: HealthItem = { id, type, name: name.trim(), nextDue };
  // Optional amount: absent or null means none; a present value must be a finite number, 0 or more.
  if (amount !== undefined && amount !== null) {
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return null;
    item.amount = amount;
  }
  if (typeof note === 'string' && note.trim() !== '') item.note = note.trim();
  return item;
}

/**
 * Turns whatever is in storage into a clean list. Anything that is not an array is treated
 * as empty; any item that is malformed is dropped rather than failing the whole page.
 */
export function sanitiseHealth(raw: unknown): HealthItem[] {
  if (!Array.isArray(raw)) return [];
  const out: HealthItem[] = [];
  for (const entry of raw) {
    const item = sanitiseOne(entry);
    if (item) out.push(item);
  }
  return out;
}
