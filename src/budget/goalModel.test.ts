import { describe, expect, it } from 'vitest';
import { fixGoal, goalMeta, goalShortfall, monthsUntil, requiredMonthly, sanitiseGoal, type GoalState } from './goalModel';

/** Fixed "today" for every test: 5 Dec 2026 (local). */
const TODAY = new Date(2026, 11, 5);
const fmt = (n: number) => `$${n}`;

function goal(over: Partial<GoalState> = {}): GoalState {
  return { v: 1, name: 'Japan trip', targetAmount: 15000, targetMonth: '2027-12', saved: 6400, contribution: 0, ...over };
}

describe('sanitiseGoal', () => {
  it('returns null for anything that is not an object', () => {
    expect(sanitiseGoal(null)).toBeNull();
    expect(sanitiseGoal('goal')).toBeNull();
    expect(sanitiseGoal([])).toBeNull();
    expect(sanitiseGoal(42)).toBeNull();
  });

  it('keeps a valid goal and rounds money to cents', () => {
    expect(sanitiseGoal({ name: 'Car', targetAmount: 1000.456, targetMonth: '2027-06', saved: 10.1, contribution: 25 })).toEqual({
      v: 1,
      name: 'Car',
      targetAmount: 1000.46,
      targetMonth: '2027-06',
      saved: 10.1,
      contribution: 25,
    });
  });

  it('trims the name and clamps it to 20 characters', () => {
    const g = sanitiseGoal({ name: '  Emergency fund for the family  ', targetAmount: 500, targetMonth: '2027-01' });
    expect(g?.name).toBe('Emergency fund for t');
    expect(g?.name.length).toBeLessThanOrEqual(20);
  });

  it('rejects an empty or whitespace-only name', () => {
    expect(sanitiseGoal({ name: '   ', targetAmount: 500, targetMonth: '2027-01' })).toBeNull();
    expect(sanitiseGoal({ targetAmount: 500, targetMonth: '2027-01' })).toBeNull();
  });

  it('rejects a target that is zero, negative, non-finite or missing', () => {
    expect(sanitiseGoal({ name: 'A', targetAmount: 0, targetMonth: '2027-01' })).toBeNull();
    expect(sanitiseGoal({ name: 'A', targetAmount: -5, targetMonth: '2027-01' })).toBeNull();
    expect(sanitiseGoal({ name: 'A', targetAmount: 'lots', targetMonth: '2027-01' })).toBeNull();
    expect(sanitiseGoal({ name: 'A', targetMonth: '2027-01' })).toBeNull();
  });

  it('rejects a target month that is not yyyy-mm with month 01..12', () => {
    expect(sanitiseGoal({ name: 'A', targetAmount: 500, targetMonth: '2027-13' })).toBeNull();
    expect(sanitiseGoal({ name: 'A', targetAmount: 500, targetMonth: '2027-6' })).toBeNull();
    expect(sanitiseGoal({ name: 'A', targetAmount: 500, targetMonth: 202706 })).toBeNull();
  });

  it('treats missing or negative saved and contribution as 0', () => {
    const g = sanitiseGoal({ name: 'A', targetAmount: 500, targetMonth: '2027-01', saved: -3, contribution: 'x' });
    expect(g?.saved).toBe(0);
    expect(g?.contribution).toBe(0);
  });
});

describe('monthsUntil', () => {
  it('counts whole months from this month to the target month', () => {
    expect(monthsUntil('2027-06', TODAY)).toBe(6);
    expect(monthsUntil('2027-12', TODAY)).toBe(12);
  });

  it('is 1 for a target in the current month or in the past', () => {
    expect(monthsUntil('2026-12', TODAY)).toBe(1);
    expect(monthsUntil('2025-03', TODAY)).toBe(1);
  });

  it('is 1 for an unreadable month rather than dividing by zero', () => {
    expect(monthsUntil('not-a-month', TODAY)).toBe(1);
  });
});

describe('requiredMonthly and goalShortfall', () => {
  it('spreads (target − saved) over the months left: 15000 − 6400 over 12 is 716.67', () => {
    expect(requiredMonthly(goal(), TODAY)).toBe(716.67);
  });

  it('is 0 when the goal is already saved', () => {
    expect(requiredMonthly(goal({ saved: 15000 }), TODAY)).toBe(0);
    expect(requiredMonthly(goal({ saved: 20000 }), TODAY)).toBe(0);
  });

  it('shortfall is required minus the contribution', () => {
    expect(goalShortfall(goal({ contribution: 600 }), TODAY)).toBe(116.67);
  });

  it('shortfall is 0 when the contribution covers the requirement', () => {
    expect(goalShortfall(goal({ contribution: 716.67 }), TODAY)).toBe(0);
    expect(goalShortfall(goal({ contribution: 900 }), TODAY)).toBe(0);
  });
});

describe('fixGoal', () => {
  it('sets the contribution to exactly the required monthly amount', () => {
    const fixed = fixGoal(goal({ contribution: 100 }), TODAY);
    expect(fixed.contribution).toBe(716.67);
    expect(goalShortfall(fixed, TODAY)).toBe(0);
  });

  it('leaves the other fields alone', () => {
    const fixed = fixGoal(goal({ contribution: 100 }), TODAY);
    expect(fixed).toMatchObject({ name: 'Japan trip', targetAmount: 15000, targetMonth: '2027-12', saved: 6400 });
  });
});

describe('goalMeta', () => {
  it('reads "Need … to hit …" in the muted tone when the contribution covers it', () => {
    expect(goalMeta(goal({ contribution: 800 }), TODAY, fmt)).toEqual({ text: 'Need $717/mo to hit Dec 2027', tone: 'muted' });
  });

  it('reads "Short … · Fix" in the sat tone when the contribution is below the requirement', () => {
    expect(goalMeta(goal({ contribution: 600 }), TODAY, fmt)).toEqual({ text: 'Short $117/mo · Fix', tone: 'sat' });
  });

  it('uses the month label of the target month', () => {
    expect(goalMeta(goal({ targetMonth: '2027-06', contribution: 0, saved: 0, targetAmount: 600 }), TODAY, fmt)).toEqual({
      text: 'Short $100/mo · Fix',
      tone: 'sat',
    });
    expect(goalMeta(goal({ targetMonth: '2027-06', contribution: 200, saved: 0, targetAmount: 600 }), TODAY, fmt)).toEqual({
      text: 'Need $100/mo to hit Jun 2027',
      tone: 'muted',
    });
  });
});
