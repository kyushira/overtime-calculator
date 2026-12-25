import { describe, expect, it } from 'vitest';
import type { FormState } from '../types/form';
import { computePay } from './computePay';
import { getPayCycle } from './cycle';
import { markAllWorked } from './dayLog';
import { DEFAULT_CONFIG as cfg } from './defaults';
import { initialForm } from './initialForm';
import { round2 } from './payroll';

// Normal-shift clock-out must feed the pay result the same way in both input modes.
const base = (over: Partial<FormState> = {}): FormState => ({
  ...initialForm(),
  year: '2026',
  month: '11',
  normalShifts: '10',
  weekdayOtHours: '',
  saturdayShifts: '',
  sundayShifts: '',
  publicHolidayShifts: '',
  inputMode: 'totals',
  ...over,
});

const normalExt = (r: ReturnType<typeof computePay>) => r.result.earnings.find((e) => e.key === 'normal-extension');

describe('computePay: normal-shift clock-out', () => {
  it('defaults to 6:45 when normalShiftEnd is missing: 10 shifts → 10 h, 236.01', () => {
    const { normalShiftEnd: _omit, ...withoutEnd } = base();
    const r = computePay(withoutEnd as FormState, cfg);
    expect(normalExt(r)).toMatchObject({ quantity: 10, unit: 'hrs', amount: 236.01 });
  });

  it.each([
    ['0645', 10, 236.01],
    ['0700', 12.5, 295.02],
    ['0730', 17.5, 413.02],
  ] as const)('totals mode, clock-out %s → %s h, %s', (end, hrs, amount) => {
    const r = computePay(base({ normalShiftEnd: end }), cfg);
    expect(normalExt(r)).toMatchObject({ quantity: hrs, amount });
    expect(r.result.totalOtHours).toBe(hrs);
  });

  it('pick-dates mode: each weekday carries its own clock-out, not the form setting', () => {
    const cycle = getPayCycle(2026, 11, cfg);
    const entries = markAllWorked([], cycle, 'weekday').map((e) => ({ ...e, normalEnd: '0700' as const }));
    const dates = computePay(base({ normalShiftEnd: '0700', inputMode: 'log', entries }), cfg);
    const n = dates.normalShifts;
    expect(n).toBeGreaterThan(0);
    expect(normalExt(dates)).toMatchObject({ quantity: round2(n * 1.25), unit: 'hrs' });
    // Same count typed in Enter-totals mode gives an identical extension line and gross.
    const totals = computePay(base({ normalShiftEnd: '0700', normalShifts: String(n) }), cfg);
    expect(normalExt(dates)).toEqual(normalExt(totals));
    expect(dates.result.gross).toBe(totals.result.gross);
  });

  it('gross delta between 6:45 and 7:30 equals the extension difference', () => {
    const early = computePay(base({ normalShiftEnd: '0645' }), cfg);
    const late = computePay(base({ normalShiftEnd: '0730' }), cfg);
    expect(round2(late.result.gross - early.result.gross)).toBe(round2(413.02 - 236.01));
  });
});
