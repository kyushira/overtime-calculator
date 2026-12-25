import { describe, expect, it } from 'vitest';
import type { FormState } from '../types/form';
import type { OtEntry } from '../types/payroll';
import { computePay } from './computePay';
import { getPayCycle } from './cycle';
import { markAllWorked } from './dayLog';
import { DEFAULT_CONFIG as cfg } from './defaults';
import { initialForm } from './initialForm';
import { round2 } from './payroll';

// Normal-shift OT only comes from the calendar (each weekday's own OT end). Enter-totals has no per-shift end.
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

describe('computePay: normal-shift OT end', () => {
  it('enter-totals mode counts no normal-shift extension, whatever the normal shift count', () => {
    const r = computePay(base(), cfg);
    expect(normalExt(r)).toBeUndefined();
    expect(r.input.normalExtensionHours).toBe(0);
    expect(r.result.totalOtHours).toBe(0);
  });

  it('a stale normalShiftEnd key on a saved form is ignored', () => {
    const r = computePay({ ...base(), normalShiftEnd: '0800' } as unknown as FormState, cfg);
    expect(normalExt(r)).toBeUndefined();
    expect(r.input.normalExtensionHours).toBe(0);
  });

  it('pick-dates: each weekday carries its own OT end (0630 = 0.75 h, 0800 = 2.25 h)', () => {
    const cycle = getPayCycle(2026, 11, cfg);
    const weekdays = markAllWorked([], cycle, 'weekday');
    const entries: OtEntry[] = weekdays.map((e, i) => (i === 0 ? { ...e, normalEnd: '0630' } : i === 1 ? { ...e, normalEnd: '0800' } : e));
    const r = computePay(base({ inputMode: 'log', entries }), cfg);
    expect(r.normalShifts).toBeGreaterThan(2);
    expect(normalExt(r)).toMatchObject({ quantity: round2(0.75 + 2.25), unit: 'hrs' });
  });

  it('pick-dates: every weekday at 0700 = 1.25 h each', () => {
    const cycle = getPayCycle(2026, 11, cfg);
    const entries = markAllWorked([], cycle, 'weekday').map((e) => ({ ...e, normalEnd: '0700' as const }));
    const dates = computePay(base({ inputMode: 'log', entries }), cfg);
    expect(normalExt(dates)).toMatchObject({ quantity: round2(dates.normalShifts * 1.25), unit: 'hrs' });
  });
});
