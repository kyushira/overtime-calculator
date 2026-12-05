import { describe, expect, it } from 'vitest';
import { daysToPayday, nextPayday, ordinal } from './dashboardModel';

describe('daysToPayday', () => {
  it('is 0 when today is payday', () => {
    expect(daysToPayday(new Date(2026, 11, 28), 28)).toBe(0);
  });

  it('counts to a later day this month', () => {
    expect(daysToPayday(new Date(2026, 11, 5), 28)).toBe(23);
  });

  it('rolls to next month when payday has passed', () => {
    // Dec 30 → Jan 28 2027 is 1 (to 31 Dec) + 28 = 29 days.
    expect(daysToPayday(new Date(2026, 11, 30), 28)).toBe(29);
  });

  it('crosses the year boundary', () => {
    expect(daysToPayday(new Date(2026, 11, 31), 1)).toBe(1);
    expect(daysToPayday(new Date(2027, 0, 1), 28)).toBe(27);
  });

  it('clamps payDay 31 to the last day of February (non-leap)', () => {
    expect(daysToPayday(new Date(2027, 1, 1), 31)).toBe(27); // Feb 28
    expect(daysToPayday(new Date(2027, 1, 28), 31)).toBe(0);
    expect(daysToPayday(new Date(2027, 2, 1), 31)).toBe(30); // Mar 31
  });

  it('clamps payDay 30 to 29 Feb in a leap year', () => {
    expect(daysToPayday(new Date(2028, 1, 1), 30)).toBe(28);
  });

  it('clamps payDay 31 to 30 in a 30-day month', () => {
    expect(daysToPayday(new Date(2027, 3, 1), 31)).toBe(29); // Apr 30
  });

  it('treats an out-of-range or non-finite payDay as 1..31 or the default 28', () => {
    expect(daysToPayday(new Date(2026, 11, 5), 0)).toBe(27); // clamps to 1 → Jan 1
    expect(daysToPayday(new Date(2026, 11, 5), 40)).toBe(26); // clamps to 31 → Dec 31
    expect(daysToPayday(new Date(2026, 11, 5), Number.NaN)).toBe(23); // default 28
  });
});

describe('nextPayday', () => {
  it('returns the next payday as a local midnight date', () => {
    expect(nextPayday(new Date(2026, 11, 30), 28)).toEqual(new Date(2027, 0, 28));
    expect(nextPayday(new Date(2026, 11, 5), 28)).toEqual(new Date(2026, 11, 28));
  });
});

describe('ordinal', () => {
  it('gives the right suffix, including the 11th–13th exceptions', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 28, 31, 111].map(ordinal)).toEqual([
      '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '28th', '31st', '111th',
    ]);
  });
});
