/**
 * Pure model for the Receipt Tracker. No React, no storage I/O. Every function that depends
 * on "today" takes it as a parameter so the tests stay deterministic.
 *
 * Manual entry only: no OCR, camera or file upload.
 */
import { isoDayNumber, toIsoDate } from '../subscriptions/subscriptionsModel';

export const RECEIPTS_STORAGE_KEY = 'otcalc.receipts.v1';

/** Receipt id generator shared by manual Add and CSV / JSON import. */
export function makeId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/** Display order of categories; also the tie-break order in the breakdown. */
export const CATEGORIES = ['Food', 'Transport', 'Shopping', 'Bills', 'Health', 'Entertainment', 'Other'] as const;

export type Category = (typeof CATEGORIES)[number];

export interface Receipt {
  id: string;
  merchant: string;
  /** SGD. */
  amount: number;
  /** Local calendar date, yyyy-mm-dd. */
  date: string;
  category: Category;
  note?: string;
}

export interface CategoryTotal {
  category: Category;
  amount: number;
}

/** Round to cents so float noise (0.1 + 0.2) never reaches the screen. */
function cents(n: number): number {
  return Math.round(n * 100) / 100;
}

function sumAmounts(receipts: readonly Receipt[]): number {
  return cents(receipts.reduce((sum, r) => sum + r.amount, 0));
}

/**
 * Receipts whose date falls in the same calendar year and month as `today`. Compares the
 * yyyy-mm prefix of the stored date string with today's local yyyy-mm, so there is no
 * timezone arithmetic. Stored dates are sanitised yyyy-mm-dd strings.
 */
function inMonthOf(receipts: readonly Receipt[], today: Date): Receipt[] {
  const month = toIsoDate(today).slice(0, 7);
  return receipts.filter((r) => r.date.slice(0, 7) === month);
}

/** Total spent in the same calendar month as `today`, SGD. */
export function monthTotal(receipts: readonly Receipt[], today: Date): number {
  return sumAmounts(inMonthOf(receipts, today));
}

/** Total of every receipt, SGD. */
export function allTimeTotal(receipts: readonly Receipt[]): number {
  return sumAmounts(receipts);
}

/**
 * This month's spend per category, largest first. Categories with nothing spent this
 * month are omitted. Equal amounts keep the CATEGORIES display order.
 */
export function monthCategoryBreakdown(receipts: readonly Receipt[], today: Date): CategoryTotal[] {
  const totals = new Map<Category, number>();
  for (const r of inMonthOf(receipts, today)) {
    totals.set(r.category, (totals.get(r.category) ?? 0) + r.amount);
  }
  const out: CategoryTotal[] = [];
  for (const category of CATEGORIES) {
    const amount = cents(totals.get(category) ?? 0);
    if (amount !== 0) out.push({ category, amount });
  }
  return out.sort((a, b) => b.amount - a.amount || CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category));
}

/**
 * Copy sorted newest first by date. Same-date receipts order by merchant, then id, so the
 * result does not depend on the input order. Does not mutate the input.
 */
export function sortNewestFirst(receipts: readonly Receipt[]): Receipt[] {
  return [...receipts].sort(
    (a, b) =>
      b.date.localeCompare(a.date) || a.merchant.localeCompare(b.merchant) || a.id.localeCompare(b.id),
  );
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isCategory(v: unknown): v is Category {
  return typeof v === 'string' && (CATEGORIES as readonly string[]).includes(v);
}

/** One stored item, or null when a required field is missing or malformed. */
export function sanitiseOne(raw: unknown): Receipt | null {
  if (!isRecord(raw)) return null;
  const { id, merchant, amount, date, category, note } = raw;
  if (typeof id !== 'string' || id === '') return null;
  if (typeof merchant !== 'string' || merchant.trim() === '') return null;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return null;
  if (typeof date !== 'string' || isoDayNumber(date) === null) return null;
  const out: Receipt = {
    id,
    merchant: merchant.trim(),
    amount,
    date,
    // Unknown or missing category becomes 'Other' rather than dropping the receipt, so the
    // spend still counts in the totals.
    category: isCategory(category) ? category : 'Other',
  };
  const trimmedNote = typeof note === 'string' ? note.trim() : '';
  if (trimmedNote !== '') out.note = trimmedNote;
  return out;
}

/**
 * Turns whatever is in storage into a clean list. Anything that is not an array is treated
 * as empty; any item with a bad id, merchant, amount or date is dropped, the rest are kept.
 */
export function sanitiseReceipts(raw: unknown): Receipt[] {
  if (!Array.isArray(raw)) return [];
  const out: Receipt[] = [];
  for (const item of raw) {
    const r = sanitiseOne(item);
    if (r) out.push(r);
  }
  return out;
}
