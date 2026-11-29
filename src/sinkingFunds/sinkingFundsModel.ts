/**
 * Pure model for the Sinking Funds module: money set aside for a known future cost.
 * No React and no storage I/O (the page reads/writes via useLocalStorage).
 */

/** localStorage key for the Sinking Funds. */
export const SINKING_FUNDS_STORAGE_KEY = 'otcalc.sinkingfunds.v1';

export interface SinkingFund {
  id: string;
  name: string;
  /** SGD to set aside by the target date. Always above zero. */
  target: number;
  /** SGD saved so far. */
  saved: number;
  /** When the money is needed, as YYYY-MM-DD. Absent = no date. */
  targetDate?: string;
}

/** What is stored under SINKING_FUNDS_STORAGE_KEY. The version leaves room for a future migration. */
export interface SinkingFundsState {
  v: 1;
  funds: SinkingFund[];
}

export const emptySinkingFunds = (): SinkingFundsState => ({ v: 1, funds: [] });

/** Sum of all amounts saved. */
export function totalSaved(funds: readonly SinkingFund[]): number {
  return funds.reduce((sum, f) => sum + f.saved, 0);
}

/** Sum of all targets. */
export function totalTarget(funds: readonly SinkingFund[]): number {
  return funds.reduce((sum, f) => sum + f.target, 0);
}

/**
 * Percent of the target saved, clamped to 0..100 and rounded down to an integer.
 * Null when the target is not above zero (nothing to measure).
 */
export function fundedPercent(saved: number, target: number): number | null {
  if (!Number.isFinite(target) || target <= 0) return null;
  // Floor, so 100 only shows once the target is actually reached (99.6% shows 99).
  // Multiply first: (29 / 100) * 100 is 28.999… in floating point and would floor to 28.
  const pct = Math.floor((saved * 100) / target);
  return Math.min(100, Math.max(0, pct));
}

/** Funded percent across every fund, combining all saved against all targets. */
export function overallFunded(funds: readonly SinkingFund[]): number | null {
  return fundedPercent(totalSaved(funds), totalTarget(funds));
}

/** True for a real calendar date written as YYYY-MM-DD (e.g. 2028-02-29 yes, 2027-02-30 no). */
export function isIsoDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/**
 * Add/Edit form values. Target and saved are numbers (null = blank); the target date
 * stays text (empty = none) so the input can be typed freely.
 */
export interface SinkingFundDraft {
  name: string;
  target: number | null;
  saved: number | null;
  targetDate: string;
}

export type SinkingFundDraftField = 'name' | 'target' | 'saved' | 'targetDate';
export type SinkingFundDraftErrors = Partial<Record<SinkingFundDraftField, string>>;

export const emptyDraft = (): SinkingFundDraft => ({ name: '', target: null, saved: null, targetDate: '' });

export function draftFrom(f: SinkingFund): SinkingFundDraft {
  return { name: f.name, target: f.target, saved: f.saved, targetDate: f.targetDate ?? '' };
}

/** Field errors for a draft. Empty object = valid. The target date is optional when blank. */
export function validateDraft(d: SinkingFundDraft): SinkingFundDraftErrors {
  const errors: SinkingFundDraftErrors = {};
  if (d.name.trim() === '') errors.name = 'Enter a name';
  if (d.target === null || !Number.isFinite(d.target) || d.target <= 0) {
    errors.target = 'Target must be more than 0';
  }
  if (d.saved === null || !Number.isFinite(d.saved) || d.saved < 0) {
    errors.saved = 'Enter the amount saved, 0 or more';
  }
  const date = d.targetDate.trim();
  if (date !== '' && !isIsoDate(date)) errors.targetDate = 'Enter a date as YYYY-MM-DD';
  return errors;
}

/** Fund from a draft. Call only after validateDraft returned no errors. */
export function fundFromDraft(d: SinkingFundDraft, id: string): SinkingFund {
  const fund: SinkingFund = { id, name: d.name.trim(), target: d.target ?? 0, saved: d.saved ?? 0 };
  const date = d.targetDate.trim();
  if (date !== '') fund.targetDate = date;
  return fund;
}

/** Short unique id for a new fund. */
export function newFundId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Turns stored data into SinkingFundsState. Anything unreadable (not an object, no funds
 * array) gives an empty list; a single bad fund is dropped while the rest are kept.
 * An invalid target date is removed rather than failing the whole fund.
 */
export function parseSinkingFunds(raw: unknown): SinkingFundsState {
  if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as { funds?: unknown }).funds)) {
    return emptySinkingFunds();
  }
  const list = (raw as { funds: unknown[] }).funds;
  const out: SinkingFund[] = [];
  list.forEach((item, i) => {
    if (typeof item !== 'object' || item === null) return;
    const r = item as Record<string, unknown>;
    if (typeof r.name !== 'string' || r.name.trim() === '') return;
    if (typeof r.target !== 'number' || !Number.isFinite(r.target) || r.target <= 0) return;
    if (typeof r.saved !== 'number' || !Number.isFinite(r.saved) || r.saved < 0) return;
    const fund: SinkingFund = {
      id: typeof r.id === 'string' && r.id !== '' ? r.id : `legacy-${i}`,
      name: r.name,
      target: r.target,
      saved: r.saved,
    };
    if (typeof r.targetDate === 'string' && isIsoDate(r.targetDate)) fund.targetDate = r.targetDate;
    out.push(fund);
  });
  return { v: 1, funds: out };
}
