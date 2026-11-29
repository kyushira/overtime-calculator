import { describe, expect, it } from 'vitest';
import {
  CREDIT_CARD_STORAGE_KEY,
  cardFromDraft,
  draftFrom,
  emptyCards,
  emptyDraft,
  overallUtilization,
  parseCards,
  totalBalance,
  totalLimit,
  usageLevel,
  utilizationPercent,
  validateDraft,
  type CreditCard,
  type CreditCardDraft,
} from './creditCardModel';

const card = (over: Partial<CreditCard> = {}): CreditCard => ({
  id: 'a',
  name: 'Citi',
  creditLimit: 10000,
  balance: 2000,
  ...over,
});

describe('CREDIT_CARD_STORAGE_KEY', () => {
  it('is the agreed versioned key', () => {
    expect(CREDIT_CARD_STORAGE_KEY).toBe('otcalc.creditcard.v1');
  });
});

describe('totalBalance and totalLimit', () => {
  it('sum the balances and the limits', () => {
    const cards = [card({ balance: 100.5, creditLimit: 1000 }), card({ id: 'b', balance: 49.5, creditLimit: 3000 })];
    expect(totalBalance(cards)).toBe(150);
    expect(totalLimit(cards)).toBe(4000);
  });

  it('are zero for an empty list', () => {
    expect(totalBalance([])).toBe(0);
    expect(totalLimit([])).toBe(0);
  });
});

describe('utilizationPercent', () => {
  it('gives the floored percent of the limit used', () => {
    expect(utilizationPercent(2500, 10000)).toBe(25);
    expect(utilizationPercent(1, 3)).toBe(33);
  });

  it('is exact for values whose float percent sits just below an integer', () => {
    expect(utilizationPercent(29, 100)).toBe(29);
  });

  it('floors just under the limit so 99.6% shows 99', () => {
    expect(utilizationPercent(996, 1000)).toBe(99);
  });

  it('is 100 at the limit and clamps at 100 when over it', () => {
    expect(utilizationPercent(10000, 10000)).toBe(100);
    expect(utilizationPercent(12000, 10000)).toBe(100);
  });

  it('clamps at 0 for a negative balance', () => {
    expect(utilizationPercent(-50, 10000)).toBe(0);
  });

  it('is null for a zero or negative limit', () => {
    expect(utilizationPercent(100, 0)).toBeNull();
    expect(utilizationPercent(100, -5)).toBeNull();
  });

  it('is null for a non-finite limit', () => {
    expect(utilizationPercent(100, Number.NaN)).toBeNull();
  });
});

describe('overallUtilization', () => {
  it('is the used percent of all balances against all limits', () => {
    expect(overallUtilization([card({ balance: 100, creditLimit: 400 }), card({ id: 'b', balance: 100, creditLimit: 600 })])).toBe(20);
  });

  it('is null when there are no cards', () => {
    expect(overallUtilization([])).toBeNull();
  });
});

describe('usageLevel', () => {
  it('is warn at exactly 80 percent, since high needs more than 80', () => {
    expect(usageLevel(80, 100)).toBe('warn');
  });

  it('is high just over 80 percent', () => {
    expect(usageLevel(80.01, 100)).toBe('high');
  });

  it('is ok at exactly 50 percent, since warn needs more than 50', () => {
    expect(usageLevel(50, 100)).toBe('ok');
  });

  it('is warn just over 50 percent', () => {
    expect(usageLevel(50.5, 100)).toBe('warn');
  });

  it('is ok when the limit is zero (no usable measure)', () => {
    expect(usageLevel(100, 0)).toBe('ok');
  });

  it('is high when over the limit', () => {
    expect(usageLevel(12000, 10000)).toBe('high');
  });
});

const draft = (over: Partial<CreditCardDraft> = {}): CreditCardDraft => ({
  name: 'Citi',
  creditLimit: 10000,
  balance: 0,
  dueDate: '',
  ...over,
});

describe('validateDraft', () => {
  it('accepts a name, limit and balance alone', () => {
    expect(validateDraft(draft())).toEqual({});
  });

  it('requires a non-blank name', () => {
    expect(validateDraft(draft({ name: '   ' })).name).toBeDefined();
  });

  it('requires a limit above zero', () => {
    expect(validateDraft(draft({ creditLimit: null })).creditLimit).toBeDefined();
    expect(validateDraft(draft({ creditLimit: 0 })).creditLimit).toBeDefined();
    expect(validateDraft(draft({ creditLimit: -10 })).creditLimit).toBeDefined();
  });

  it('requires a balance but accepts zero, and rejects a negative one', () => {
    expect(validateDraft(draft({ balance: null })).balance).toBeDefined();
    expect(validateDraft(draft({ balance: 0 }))).toEqual({});
    expect(validateDraft(draft({ balance: -1 })).balance).toBeDefined();
  });

  it('allows a blank due date and a valid one, rejects an invalid one', () => {
    expect(validateDraft(draft({ dueDate: '' }))).toEqual({});
    expect(validateDraft(draft({ dueDate: '2027-01-25' }))).toEqual({});
    expect(validateDraft(draft({ dueDate: '25/01/2027' })).dueDate).toBeDefined();
    expect(validateDraft(draft({ dueDate: '2027-02-30' })).dueDate).toBeDefined();
  });

  it('empty draft is invalid until name, limit and balance are entered', () => {
    expect(Object.keys(validateDraft(emptyDraft())).sort()).toEqual(['balance', 'creditLimit', 'name']);
  });
});

describe('cardFromDraft', () => {
  it('trims the name and leaves the due date out when blank', () => {
    expect(cardFromDraft(draft({ name: '  Citi  ' }), 'id1')).toEqual({
      id: 'id1',
      name: 'Citi',
      creditLimit: 10000,
      balance: 0,
    });
  });

  it('keeps a valid due date', () => {
    expect(cardFromDraft(draft({ dueDate: '2027-01-25' }), 'id1')).toEqual({
      id: 'id1',
      name: 'Citi',
      creditLimit: 10000,
      balance: 0,
      dueDate: '2027-01-25',
    });
  });
});

describe('draftFrom', () => {
  it('round-trips a card through a draft', () => {
    const c: CreditCard = { id: 'x', name: 'DBS Visa', creditLimit: 5000, balance: 1200, dueDate: '2027-03-05' };
    expect(cardFromDraft(draftFrom(c), 'x')).toEqual(c);
  });

  it('gives a blank due date for a card without one', () => {
    expect(draftFrom({ id: 'x', name: 'A', creditLimit: 5, balance: 1 })).toEqual({
      name: 'A',
      creditLimit: 5,
      balance: 1,
      dueDate: '',
    });
  });
});

describe('parseCards', () => {
  it('returns an empty state for missing or corrupt data', () => {
    expect(parseCards(null)).toEqual(emptyCards());
    expect(parseCards(undefined)).toEqual(emptyCards());
    expect(parseCards('not json-ish')).toEqual(emptyCards());
    expect(parseCards(42)).toEqual(emptyCards());
    expect(parseCards({ v: 1 })).toEqual(emptyCards());
    expect(parseCards({ v: 1, cards: 'oops' })).toEqual(emptyCards());
  });

  it('keeps valid cards and drops ones without a usable name, limit or balance', () => {
    const parsed = parseCards({
      v: 1,
      cards: [
        { id: 'x', name: 'Citi', creditLimit: 3000, balance: 120 },
        { id: 'y', name: '   ', creditLimit: 10, balance: 1 },
        { id: 'z', name: 'No limit', balance: 1 },
        { id: 'w', name: 'Zero limit', creditLimit: 0, balance: 1 },
        { id: 'v', name: 'Negative balance', creditLimit: 10, balance: -1 },
        null,
      ],
    });
    expect(parsed.cards).toEqual([{ id: 'x', name: 'Citi', creditLimit: 3000, balance: 120 }]);
  });

  it('keeps a valid due date', () => {
    const parsed = parseCards({
      v: 1,
      cards: [{ id: 'x', name: 'Citi', creditLimit: 10, balance: 1, dueDate: '2027-01-25' }],
    });
    expect(parsed.cards[0]).toEqual({ id: 'x', name: 'Citi', creditLimit: 10, balance: 1, dueDate: '2027-01-25' });
  });

  it('drops an invalid due date but keeps the card', () => {
    const parsed = parseCards({
      v: 1,
      cards: [
        { id: 'x', name: 'Citi', creditLimit: 10, balance: 1, dueDate: '25/01/2027' },
        { id: 'y', name: 'DBS', creditLimit: 10, balance: 1, dueDate: '2027-02-30' },
      ],
    });
    expect(parsed.cards).toEqual([
      { id: 'x', name: 'Citi', creditLimit: 10, balance: 1 },
      { id: 'y', name: 'DBS', creditLimit: 10, balance: 1 },
    ]);
  });

  it('gives a stable id to a card stored without one', () => {
    const parsed = parseCards({ v: 1, cards: [{ name: 'Old', creditLimit: 5, balance: 1 }] });
    expect(parsed.cards[0].id).toBe('legacy-0');
  });
});
