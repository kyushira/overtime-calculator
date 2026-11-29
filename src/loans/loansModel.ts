/**
 * Pure model for the Loans module: outstanding debt, monthly payments and months left.
 * No React and no storage I/O (the page reads/writes via useLocalStorage).
 */

/** localStorage key for the Loans. */
export const LOANS_STORAGE_KEY = 'otcalc.loans.v1';

export interface Loan {
  id: string;
  /** Lender name. */
  name: string;
  /** SGD still owed. */
  outstanding: number;
  /** % per annum. Absent = not set. */
  interestRate?: number;
  /** SGD paid each month. Absent = not set. */
  monthlyPayment?: number;
}

/** What is stored under LOANS_STORAGE_KEY. The version leaves room for a future migration. */
export interface LoansState {
  v: 1;
  loans: Loan[];
}

export const emptyLoans = (): LoansState => ({ v: 1, loans: [] });

/** Sum of all amounts still owed. */
export function totalOutstanding(loans: readonly Loan[]): number {
  return loans.reduce((sum, l) => sum + l.outstanding, 0);
}

/** Sum of the monthly payments that are set. Loans without a payment count as zero. */
export function totalMonthlyPayment(loans: readonly Loan[]): number {
  return loans.reduce((sum, l) => sum + (l.monthlyPayment ?? 0), 0);
}

/** How long a loan takes to clear at its payment. */
export type MonthsLeft = { kind: 'none' } | { kind: 'never' } | { kind: 'months'; months: number };

/**
 * Months until the loan is paid off, given a monthly payment and an annual rate.
 * - none: no usable payment, so there is nothing to project.
 * - never: the payment does not cover the monthly interest, so the balance never falls.
 * - months: the number of payments needed (rounded up to whole months).
 */
export function monthsLeft(outstanding: number, interestRate?: number, monthlyPayment?: number): MonthsLeft {
  if (monthlyPayment === undefined || !Number.isFinite(monthlyPayment) || monthlyPayment <= 0) {
    return { kind: 'none' };
  }
  if (outstanding <= 0) return { kind: 'months', months: 0 };

  const r = interestRate !== undefined && Number.isFinite(interestRate) && interestRate > 0 ? interestRate / 100 / 12 : 0;

  let raw: number;
  if (r <= 0) {
    raw = outstanding / monthlyPayment;
  } else if (monthlyPayment <= outstanding * r) {
    return { kind: 'never' };
  } else {
    raw = -Math.log(1 - (r * outstanding) / monthlyPayment) / Math.log(1 + r);
  }
  // Snap float noise (e.g. 12.0000000001) to the whole number so it does not round up a month.
  const nearest = Math.round(raw);
  const n = Math.abs(raw - nearest) < 1e-9 ? nearest : raw;
  return { kind: 'months', months: Math.ceil(n) };
}

/** Human label for a month count: "5 months left", "1 year 11 months left", "2 years left". */
export function formatMonthsLeft(m: number): string {
  if (m < 12) return `${m} ${m === 1 ? 'month' : 'months'} left`;
  const years = Math.floor(m / 12);
  const months = m % 12;
  const yearPart = `${years} ${years === 1 ? 'year' : 'years'}`;
  if (months === 0) return `${yearPart} left`;
  return `${yearPart} ${months} ${months === 1 ? 'month' : 'months'} left`;
}

/**
 * Add/Edit form values. Outstanding and payment are numbers (null = blank); the rate
 * stays text so the input can be typed freely.
 */
export interface LoanDraft {
  name: string;
  outstanding: number | null;
  rate: string;
  monthlyPayment: number | null;
}

export type LoanDraftField = 'name' | 'outstanding' | 'rate' | 'monthlyPayment';
export type LoanDraftErrors = Partial<Record<LoanDraftField, string>>;

export const emptyDraft = (): LoanDraft => ({ name: '', outstanding: null, rate: '', monthlyPayment: null });

export function draftFrom(l: Loan): LoanDraft {
  return {
    name: l.name,
    outstanding: l.outstanding,
    rate: l.interestRate === undefined ? '' : String(l.interestRate),
    monthlyPayment: l.monthlyPayment ?? null,
  };
}

/** Field errors for a draft. Empty object = valid. Rate and payment are optional when blank. */
export function validateDraft(d: LoanDraft): LoanDraftErrors {
  const errors: LoanDraftErrors = {};
  if (d.name.trim() === '') errors.name = 'Enter a lender name';
  if (d.outstanding === null || !Number.isFinite(d.outstanding) || d.outstanding < 0) {
    errors.outstanding = 'Enter the amount owed, 0 or more';
  }
  const rate = d.rate.trim();
  if (rate !== '') {
    const r = Number(rate);
    if (!Number.isFinite(r) || r < 0 || r > 100) errors.rate = 'Enter a rate from 0 to 100';
  }
  if (d.monthlyPayment !== null && (!Number.isFinite(d.monthlyPayment) || d.monthlyPayment < 0)) {
    errors.monthlyPayment = 'Enter a payment of 0 or more';
  }
  return errors;
}

/** Loan from a draft. Call only after validateDraft returned no errors. */
export function loanFromDraft(d: LoanDraft, id: string): Loan {
  const loan: Loan = { id, name: d.name.trim(), outstanding: d.outstanding ?? 0 };
  const rate = d.rate.trim();
  if (rate !== '') loan.interestRate = Number(rate);
  if (d.monthlyPayment !== null) loan.monthlyPayment = d.monthlyPayment;
  return loan;
}

/** Short unique id for a new loan. */
export function newLoanId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Turns stored data into LoansState. Anything unreadable (not an object, no loans
 * array) gives an empty list; a single bad loan is dropped while the rest are kept.
 * Invalid optional fields are removed rather than failing the whole loan.
 */
export function parseLoans(raw: unknown): LoansState {
  if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as { loans?: unknown }).loans)) {
    return emptyLoans();
  }
  const list = (raw as { loans: unknown[] }).loans;
  const out: Loan[] = [];
  list.forEach((item, i) => {
    if (typeof item !== 'object' || item === null) return;
    const r = item as Record<string, unknown>;
    if (typeof r.name !== 'string' || r.name.trim() === '') return;
    if (typeof r.outstanding !== 'number' || !Number.isFinite(r.outstanding) || r.outstanding < 0) return;
    const loan: Loan = {
      id: typeof r.id === 'string' && r.id !== '' ? r.id : `legacy-${i}`,
      name: r.name,
      outstanding: r.outstanding,
    };
    if (typeof r.interestRate === 'number' && Number.isFinite(r.interestRate) && r.interestRate >= 0 && r.interestRate <= 100) {
      loan.interestRate = r.interestRate;
    }
    if (typeof r.monthlyPayment === 'number' && Number.isFinite(r.monthlyPayment) && r.monthlyPayment >= 0) {
      loan.monthlyPayment = r.monthlyPayment;
    }
    out.push(loan);
  });
  return { v: 1, loans: out };
}
