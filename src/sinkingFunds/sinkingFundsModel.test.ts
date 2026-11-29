import { describe, expect, it } from 'vitest';
import {
  draftFrom,
  emptyDraft,
  emptySinkingFunds,
  fundedPercent,
  fundFromDraft,
  isIsoDate,
  overallFunded,
  parseSinkingFunds,
  SINKING_FUNDS_STORAGE_KEY,
  totalSaved,
  totalTarget,
  validateDraft,
  type SinkingFund,
  type SinkingFundDraft,
} from './sinkingFundsModel';

const fund = (over: Partial<SinkingFund> = {}): SinkingFund => ({
  id: 'a',
  name: 'Car servicing',
  target: 1000,
  saved: 250,
  ...over,
});

describe('SINKING_FUNDS_STORAGE_KEY', () => {
  it('is the agreed versioned key', () => {
    expect(SINKING_FUNDS_STORAGE_KEY).toBe('otcalc.sinkingfunds.v1');
  });
});

describe('totalSaved and totalTarget', () => {
  it('sum the saved amounts and the targets', () => {
    const funds = [fund({ saved: 100.5, target: 400 }), fund({ id: 'b', saved: 50, target: 600 })];
    expect(totalSaved(funds)).toBe(150.5);
    expect(totalTarget(funds)).toBe(1000);
  });

  it('are zero for an empty list', () => {
    expect(totalSaved([])).toBe(0);
    expect(totalTarget([])).toBe(0);
  });
});

describe('fundedPercent', () => {
  it('gives the floored percent of the target', () => {
    expect(fundedPercent(250, 1000)).toBe(25);
    expect(fundedPercent(1, 3)).toBe(33);
    expect(fundedPercent(2, 3)).toBe(66);
  });

  it('is 100 exactly at the target and clamps at 100 above it', () => {
    expect(fundedPercent(1000, 1000)).toBe(100);
    expect(fundedPercent(1500, 1000)).toBe(100);
  });

  it('floors just under the target so 100 means reached', () => {
    expect(fundedPercent(996, 1000)).toBe(99);
    expect(fundedPercent(9999, 10000)).toBe(99);
  });

  it('is exact for values whose float percent sits just below an integer', () => {
    expect(fundedPercent(29, 100)).toBe(29);
  });

  it('clamps at 0 for a negative saved amount', () => {
    expect(fundedPercent(-50, 1000)).toBe(0);
  });

  it('is null for a zero or negative target', () => {
    expect(fundedPercent(1000, 0)).toBeNull();
    expect(fundedPercent(1000, -5)).toBeNull();
  });

  it('is null for a non-finite target', () => {
    expect(fundedPercent(1000, Number.NaN)).toBeNull();
  });
});

describe('overallFunded', () => {
  it('is the funded percent of all saved against all targets', () => {
    expect(overallFunded([fund({ saved: 100, target: 400 }), fund({ id: 'b', saved: 100, target: 600 })])).toBe(20);
  });

  it('is null when there are no funds', () => {
    expect(overallFunded([])).toBeNull();
  });
});

describe('isIsoDate', () => {
  it('accepts a real calendar date in YYYY-MM-DD form', () => {
    expect(isIsoDate('2027-03-31')).toBe(true);
    expect(isIsoDate('2028-02-29')).toBe(true);
  });

  it('rejects other formats and impossible dates', () => {
    expect(isIsoDate('31/03/2027')).toBe(false);
    expect(isIsoDate('2027-3-1')).toBe(false);
    expect(isIsoDate('2027-02-30')).toBe(false);
    expect(isIsoDate('2027-13-01')).toBe(false);
    expect(isIsoDate('')).toBe(false);
  });
});

const draft = (over: Partial<SinkingFundDraft> = {}): SinkingFundDraft => ({
  name: 'Car servicing',
  target: 1000,
  saved: 0,
  targetDate: '',
  ...over,
});

describe('validateDraft', () => {
  it('accepts a name, target and saved amount alone', () => {
    expect(validateDraft(draft())).toEqual({});
  });

  it('requires a non-blank name', () => {
    expect(validateDraft(draft({ name: '   ' })).name).toBeDefined();
  });

  it('requires a target above zero', () => {
    expect(validateDraft(draft({ target: null })).target).toBeDefined();
    expect(validateDraft(draft({ target: 0 })).target).toBeDefined();
    expect(validateDraft(draft({ target: -10 })).target).toBeDefined();
  });

  it('requires a saved amount but accepts zero', () => {
    expect(validateDraft(draft({ saved: null })).saved).toBeDefined();
    expect(validateDraft(draft({ saved: 0 }))).toEqual({});
  });

  it('rejects a negative saved amount', () => {
    expect(validateDraft(draft({ saved: -1 })).saved).toBeDefined();
  });

  it('allows a blank target date and a valid one, rejects an invalid one', () => {
    expect(validateDraft(draft({ targetDate: '' }))).toEqual({});
    expect(validateDraft(draft({ targetDate: '2027-06-30' }))).toEqual({});
    expect(validateDraft(draft({ targetDate: '30/06/2027' })).targetDate).toBeDefined();
    expect(validateDraft(draft({ targetDate: '2027-02-30' })).targetDate).toBeDefined();
  });

  it('empty draft is invalid until name, target and saved are entered', () => {
    expect(Object.keys(validateDraft(emptyDraft())).sort()).toEqual(['name', 'saved', 'target']);
  });
});

describe('fundFromDraft', () => {
  it('trims the name and leaves the target date out when blank', () => {
    expect(fundFromDraft(draft({ name: '  Car  ' }), 'id1')).toEqual({ id: 'id1', name: 'Car', target: 1000, saved: 0 });
  });

  it('keeps a valid target date', () => {
    expect(fundFromDraft(draft({ targetDate: '2027-06-30' }), 'id1')).toEqual({
      id: 'id1',
      name: 'Car servicing',
      target: 1000,
      saved: 0,
      targetDate: '2027-06-30',
    });
  });
});

describe('draftFrom', () => {
  it('round-trips a fund through a draft', () => {
    const f: SinkingFund = { id: 'x', name: 'Goal', target: 4000, saved: 900, targetDate: '2028-01-15' };
    expect(fundFromDraft(draftFrom(f), 'x')).toEqual(f);
  });

  it('gives a blank target date for a fund without one', () => {
    expect(draftFrom({ id: 'x', name: 'A', target: 5, saved: 1 })).toEqual({
      name: 'A',
      target: 5,
      saved: 1,
      targetDate: '',
    });
  });

  it('empty draft is blank', () => {
    expect(emptyDraft().targetDate).toBe('');
  });
});

describe('parseSinkingFunds', () => {
  it('returns an empty state for missing or corrupt data', () => {
    expect(parseSinkingFunds(null)).toEqual(emptySinkingFunds());
    expect(parseSinkingFunds(undefined)).toEqual(emptySinkingFunds());
    expect(parseSinkingFunds('not json-ish')).toEqual(emptySinkingFunds());
    expect(parseSinkingFunds(42)).toEqual(emptySinkingFunds());
    expect(parseSinkingFunds({ v: 1 })).toEqual(emptySinkingFunds());
    expect(parseSinkingFunds({ v: 1, funds: 'oops' })).toEqual(emptySinkingFunds());
  });

  it('keeps valid funds and drops ones without a usable name, target or saved amount', () => {
    const parsed = parseSinkingFunds({
      v: 1,
      funds: [
        { id: 'x', name: 'Holiday', target: 2000, saved: 300 },
        { id: 'y', name: '   ', target: 10, saved: 1 },
        { id: 'z', name: 'No target', saved: 1 },
        { id: 'w', name: 'Zero target', target: 0, saved: 1 },
        { id: 'v', name: 'Negative saved', target: 10, saved: -1 },
        null,
      ],
    });
    expect(parsed.funds).toEqual([{ id: 'x', name: 'Holiday', target: 2000, saved: 300 }]);
  });

  it('keeps a valid target date', () => {
    const parsed = parseSinkingFunds({
      v: 1,
      funds: [{ id: 'x', name: 'Tax', target: 10, saved: 1, targetDate: '2027-04-15' }],
    });
    expect(parsed.funds[0]).toEqual({ id: 'x', name: 'Tax', target: 10, saved: 1, targetDate: '2027-04-15' });
  });

  it('drops an invalid target date but keeps the fund', () => {
    const parsed = parseSinkingFunds({
      v: 1,
      funds: [
        { id: 'x', name: 'Tax', target: 10, saved: 1, targetDate: '15/04/2027' },
        { id: 'y', name: 'Bad day', target: 10, saved: 1, targetDate: '2027-02-30' },
      ],
    });
    expect(parsed.funds).toEqual([
      { id: 'x', name: 'Tax', target: 10, saved: 1 },
      { id: 'y', name: 'Bad day', target: 10, saved: 1 },
    ]);
  });

  it('gives a stable id to a fund stored without one', () => {
    const parsed = parseSinkingFunds({ v: 1, funds: [{ name: 'Old', target: 5, saved: 1 }] });
    expect(parsed.funds[0].id).toBe('legacy-0');
  });
});
