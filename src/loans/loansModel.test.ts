import { describe, expect, it } from 'vitest';
import {
  draftFrom,
  emptyDraft,
  formatMonthsLeft,
  LOANS_STORAGE_KEY,
  loanFromDraft,
  monthsLeft,
  parseLoans,
  totalMonthlyPayment,
  totalOutstanding,
  validateDraft,
  emptyLoans,
  type Loan,
  type LoanDraft,
} from './loansModel';

const loan = (over: Partial<Loan> = {}): Loan => ({ id: 'a', name: 'DBS', outstanding: 10000, ...over });

describe('LOANS_STORAGE_KEY', () => {
  it('is the agreed versioned key', () => {
    expect(LOANS_STORAGE_KEY).toBe('otcalc.loans.v1');
  });
});

describe('totalOutstanding', () => {
  it('sums every outstanding amount', () => {
    expect(totalOutstanding([loan({ outstanding: 1000 }), loan({ id: 'b', outstanding: 2500.5 })])).toBe(3500.5);
  });

  it('is zero for an empty list', () => {
    expect(totalOutstanding([])).toBe(0);
  });
});

describe('totalMonthlyPayment', () => {
  it('sums the set payments and counts unset ones as zero', () => {
    expect(
      totalMonthlyPayment([
        loan({ monthlyPayment: 300 }),
        loan({ id: 'b', monthlyPayment: 150.5 }),
        loan({ id: 'c' }),
      ]),
    ).toBe(450.5);
  });

  it('is zero when no payments are set', () => {
    expect(totalMonthlyPayment([loan()])).toBe(0);
  });
});

describe('monthsLeft', () => {
  it('is none when no payment is set', () => {
    expect(monthsLeft(1000, 5, undefined)).toEqual({ kind: 'none' });
  });

  it('is none for a zero or negative payment', () => {
    expect(monthsLeft(1000, 5, 0)).toEqual({ kind: 'none' });
    expect(monthsLeft(1000, 5, -100)).toEqual({ kind: 'none' });
  });

  it('is none for a non-finite payment', () => {
    expect(monthsLeft(1000, 5, Number.NaN)).toEqual({ kind: 'none' });
  });

  it('is zero months for an outstanding of zero', () => {
    expect(monthsLeft(0, 5, 300)).toEqual({ kind: 'months', months: 0 });
  });

  it('divides evenly with no interest when the rate is unset', () => {
    expect(monthsLeft(1000, undefined, 300)).toEqual({ kind: 'months', months: 4 });
  });

  it('divides evenly with no interest when the rate is 0', () => {
    expect(monthsLeft(1000, 0, 300)).toEqual({ kind: 'months', months: 4 });
  });

  it('computes an amortized payoff with interest', () => {
    // r = 12/100/12 = 0.01. n = -ln(1 - 0.01*10000/500) / ln(1.01) = -ln(0.8) / ln(1.01) = 22.43 -> 23.
    expect(monthsLeft(10000, 12, 500)).toEqual({ kind: 'months', months: 23 });
  });

  it('computes a second amortized payoff with interest', () => {
    // r = 6/100/12 = 0.005. n = -ln(1 - 0.005*5000/200) / ln(1.005) = -ln(0.875) / ln(1.005)
    // = 0.133531 / 0.0049875 = 26.77 -> 27.
    expect(monthsLeft(5000, 6, 200)).toEqual({ kind: 'months', months: 27 });
  });

  it('is never paid off when the payment only covers interest', () => {
    // r = 0.01; interest on 10000 is 100/month, payment 100 equals it.
    expect(monthsLeft(10000, 12, 100)).toEqual({ kind: 'never' });
  });

  it('is never paid off when the payment is below the monthly interest', () => {
    expect(monthsLeft(10000, 12, 50)).toEqual({ kind: 'never' });
  });

  it('does not round up a payoff that is an exact whole number of months', () => {
    // Without interest, 3600 / 300 is exactly 12 months, not 13.
    expect(monthsLeft(3600, 0, 300)).toEqual({ kind: 'months', months: 12 });
  });
});

describe('formatMonthsLeft', () => {
  it('uses singular and zero forms for months', () => {
    expect(formatMonthsLeft(0)).toBe('0 months left');
    expect(formatMonthsLeft(1)).toBe('1 month left');
    expect(formatMonthsLeft(5)).toBe('5 months left');
  });

  it('shows exactly 12 months as one year', () => {
    expect(formatMonthsLeft(12)).toBe('1 year left');
  });

  it('shows years and months', () => {
    expect(formatMonthsLeft(23)).toBe('1 year 11 months left');
    expect(formatMonthsLeft(25)).toBe('2 years 1 month left');
  });

  it('omits the months part when it is zero', () => {
    expect(formatMonthsLeft(24)).toBe('2 years left');
  });
});

const draft = (over: Partial<LoanDraft> = {}): LoanDraft => ({
  name: 'DBS',
  outstanding: 10000,
  rate: '',
  monthlyPayment: null,
  ...over,
});

describe('validateDraft', () => {
  it('accepts a name and outstanding alone', () => {
    expect(validateDraft(draft())).toEqual({});
  });

  it('requires a non-blank name', () => {
    expect(validateDraft(draft({ name: '   ' })).name).toBeDefined();
  });

  it('requires an outstanding amount but accepts zero', () => {
    expect(validateDraft(draft({ outstanding: null })).outstanding).toBeDefined();
    expect(validateDraft(draft({ outstanding: 0 }))).toEqual({});
  });

  it('rejects a negative outstanding amount', () => {
    expect(validateDraft(draft({ outstanding: -1 })).outstanding).toBeDefined();
  });

  it('allows a blank rate, and rates from 0 to 100', () => {
    expect(validateDraft(draft({ rate: '' }))).toEqual({});
    expect(validateDraft(draft({ rate: '0' }))).toEqual({});
    expect(validateDraft(draft({ rate: '100' }))).toEqual({});
  });

  it('rejects a rate that is negative, over 100, or not a number', () => {
    expect(validateDraft(draft({ rate: '-1' })).rate).toBeDefined();
    expect(validateDraft(draft({ rate: '100.1' })).rate).toBeDefined();
    expect(validateDraft(draft({ rate: 'abc' })).rate).toBeDefined();
  });

  it('allows a blank payment and rejects a negative one', () => {
    expect(validateDraft(draft({ monthlyPayment: null }))).toEqual({});
    expect(validateDraft(draft({ monthlyPayment: 0 }))).toEqual({});
    expect(validateDraft(draft({ monthlyPayment: -5 })).monthlyPayment).toBeDefined();
  });

  it('empty draft is invalid until a name and outstanding are entered', () => {
    expect(Object.keys(validateDraft(emptyDraft())).sort()).toEqual(['name', 'outstanding']);
  });
});

describe('loanFromDraft', () => {
  it('trims the name and leaves optional fields out when blank', () => {
    expect(loanFromDraft(draft({ name: '  DBS  ' }), 'id1')).toEqual({ id: 'id1', name: 'DBS', outstanding: 10000 });
  });

  it('keeps a numeric rate and a payment', () => {
    expect(loanFromDraft(draft({ rate: '2.5', monthlyPayment: 500 }), 'id1')).toEqual({
      id: 'id1',
      name: 'DBS',
      outstanding: 10000,
      interestRate: 2.5,
      monthlyPayment: 500,
    });
  });
});

describe('draftFrom', () => {
  it('round-trips a loan through a draft', () => {
    const l: Loan = { id: 'x', name: 'Car', outstanding: 900, interestRate: 1.25, monthlyPayment: 75 };
    expect(loanFromDraft(draftFrom(l), 'x')).toEqual(l);
  });

  it('gives a blank draft for a loan without optional fields', () => {
    expect(draftFrom({ id: 'x', name: 'A', outstanding: 1 })).toEqual({
      name: 'A',
      outstanding: 1,
      rate: '',
      monthlyPayment: null,
    });
  });
});

describe('parseLoans', () => {
  it('returns an empty state for missing or corrupt data', () => {
    expect(parseLoans(null)).toEqual(emptyLoans());
    expect(parseLoans(undefined)).toEqual(emptyLoans());
    expect(parseLoans('not json-ish')).toEqual(emptyLoans());
    expect(parseLoans(42)).toEqual(emptyLoans());
    expect(parseLoans({ v: 1 })).toEqual(emptyLoans());
    expect(parseLoans({ v: 1, loans: 'oops' })).toEqual(emptyLoans());
  });

  it('keeps valid loans and drops ones without a usable name or outstanding', () => {
    const parsed = parseLoans({
      v: 1,
      loans: [
        { id: 'x', name: 'Car', outstanding: 300 },
        { id: 'y', name: '   ', outstanding: 10 },
        { id: 'z', name: 'No amount' },
        { id: 'w', name: 'Negative', outstanding: -5 },
        null,
      ],
    });
    expect(parsed.loans).toEqual([{ id: 'x', name: 'Car', outstanding: 300 }]);
  });

  it('removes invalid optional fields but keeps the loan', () => {
    const parsed = parseLoans({
      v: 1,
      loans: [{ id: 'x', name: 'Car', outstanding: 5, interestRate: 'high', monthlyPayment: -1 }],
    });
    expect(parsed.loans).toEqual([{ id: 'x', name: 'Car', outstanding: 5 }]);
  });

  it('keeps a valid rate and payment', () => {
    const parsed = parseLoans({
      v: 1,
      loans: [{ id: 'x', name: 'Home', outstanding: 5, interestRate: 2.5, monthlyPayment: 900 }],
    });
    expect(parsed.loans[0]).toEqual({ id: 'x', name: 'Home', outstanding: 5, interestRate: 2.5, monthlyPayment: 900 });
  });

  it('gives a stable id to a loan stored without one', () => {
    const parsed = parseLoans({ v: 1, loans: [{ name: 'Old', outstanding: 1 }] });
    expect(parsed.loans[0].id).toBe('legacy-0');
  });
});
