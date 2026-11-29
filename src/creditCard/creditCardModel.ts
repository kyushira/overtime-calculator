/**
 * Pure model for the Credit Card module: limits, balances and how much of the limit is used.
 * No React and no storage I/O (the page reads/writes via useLocalStorage).
 */
import { isIsoDate } from '../sinkingFunds/sinkingFundsModel';

/** localStorage key for the Credit Cards. */
export const CREDIT_CARD_STORAGE_KEY = 'otcalc.creditcard.v1';

export interface CreditCard {
  id: string;
  name: string;
  /** SGD credit limit. Always above zero. */
  creditLimit: number;
  /** SGD currently owed on the card. */
  balance: number;
  /** Payment due date, as YYYY-MM-DD. Absent = no date. */
  dueDate?: string;
}

/** What is stored under CREDIT_CARD_STORAGE_KEY. The version leaves room for a future migration. */
export interface CreditCardsState {
  v: 1;
  cards: CreditCard[];
}

export const emptyCards = (): CreditCardsState => ({ v: 1, cards: [] });

/** Sum of all balances owed. */
export function totalBalance(cards: readonly CreditCard[]): number {
  return cards.reduce((sum, c) => sum + c.balance, 0);
}

/** Sum of all credit limits. */
export function totalLimit(cards: readonly CreditCard[]): number {
  return cards.reduce((sum, c) => sum + c.creditLimit, 0);
}

/**
 * Percent of the limit in use, clamped to 0..100 and rounded down to an integer.
 * Null when the limit is not above zero (nothing to measure).
 */
export function utilizationPercent(balance: number, limit: number): number | null {
  if (!Number.isFinite(limit) || limit <= 0) return null;
  // Floor, and multiply first, as in sinkingFundsModel.fundedPercent (float-safe).
  const pct = Math.floor((balance * 100) / limit);
  return Math.min(100, Math.max(0, pct));
}

/** Utilization across every card, combining all balances against all limits. */
export function overallUtilization(cards: readonly CreditCard[]): number | null {
  return utilizationPercent(totalBalance(cards), totalLimit(cards));
}

/** Colour band for how much of the limit is used: ok, warn (over 50%) or high (over 80%). */
export type UsageLevel = 'ok' | 'warn' | 'high';

/**
 * Uses the unrounded ratio so the band boundaries are exact: exactly 80% is still warn,
 * 80.01% is high. No usable limit gives 'ok'.
 */
export function usageLevel(balance: number, limit: number): UsageLevel {
  if (!Number.isFinite(limit) || limit <= 0) return 'ok';
  const ratio = (balance * 100) / limit;
  if (ratio > 80) return 'high';
  if (ratio > 50) return 'warn';
  return 'ok';
}

/**
 * Add/Edit form values. Limit and balance are numbers (null = blank); the due date
 * stays text (empty = none) so the input can be typed freely.
 */
export interface CreditCardDraft {
  name: string;
  creditLimit: number | null;
  balance: number | null;
  dueDate: string;
}

export type CreditCardDraftField = 'name' | 'creditLimit' | 'balance' | 'dueDate';
export type CreditCardDraftErrors = Partial<Record<CreditCardDraftField, string>>;

export const emptyDraft = (): CreditCardDraft => ({ name: '', creditLimit: null, balance: null, dueDate: '' });

export function draftFrom(c: CreditCard): CreditCardDraft {
  return { name: c.name, creditLimit: c.creditLimit, balance: c.balance, dueDate: c.dueDate ?? '' };
}

/** Field errors for a draft. Empty object = valid. The due date is optional when blank. */
export function validateDraft(d: CreditCardDraft): CreditCardDraftErrors {
  const errors: CreditCardDraftErrors = {};
  if (d.name.trim() === '') errors.name = 'Enter a name';
  if (d.creditLimit === null || !Number.isFinite(d.creditLimit) || d.creditLimit <= 0) {
    errors.creditLimit = 'Limit must be more than 0';
  }
  if (d.balance === null || !Number.isFinite(d.balance) || d.balance < 0) {
    errors.balance = 'Enter the balance, 0 or more';
  }
  const date = d.dueDate.trim();
  if (date !== '' && !isIsoDate(date)) errors.dueDate = 'Enter a date as YYYY-MM-DD';
  return errors;
}

/** Card from a draft. Call only after validateDraft returned no errors. */
export function cardFromDraft(d: CreditCardDraft, id: string): CreditCard {
  const card: CreditCard = { id, name: d.name.trim(), creditLimit: d.creditLimit ?? 0, balance: d.balance ?? 0 };
  const date = d.dueDate.trim();
  if (date !== '') card.dueDate = date;
  return card;
}

/** Short unique id for a new card. */
export function newCardId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Turns stored data into CreditCardsState. Anything unreadable (not an object, no cards
 * array) gives an empty list; a single bad card is dropped while the rest are kept.
 * An invalid due date is removed rather than failing the whole card.
 */
export function parseCards(raw: unknown): CreditCardsState {
  if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as { cards?: unknown }).cards)) {
    return emptyCards();
  }
  const list = (raw as { cards: unknown[] }).cards;
  const out: CreditCard[] = [];
  list.forEach((item, i) => {
    if (typeof item !== 'object' || item === null) return;
    const r = item as Record<string, unknown>;
    if (typeof r.name !== 'string' || r.name.trim() === '') return;
    if (typeof r.creditLimit !== 'number' || !Number.isFinite(r.creditLimit) || r.creditLimit <= 0) return;
    if (typeof r.balance !== 'number' || !Number.isFinite(r.balance) || r.balance < 0) return;
    const card: CreditCard = {
      id: typeof r.id === 'string' && r.id !== '' ? r.id : `legacy-${i}`,
      name: r.name,
      creditLimit: r.creditLimit,
      balance: r.balance,
    };
    if (typeof r.dueDate === 'string' && isIsoDate(r.dueDate)) card.dueDate = r.dueDate;
    out.push(card);
  });
  return { v: 1, cards: out };
}
