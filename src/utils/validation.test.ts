import { describe, expect, it } from 'vitest';
import { computePay } from './computePay';
import { DEFAULT_CONFIG } from './defaults';
import { initialForm } from './initialForm';
import { parseNonNegative } from './validation';

/** Totals-mode form for Dec 2026 with the given shift strings. */
const formWith = (patch: Partial<ReturnType<typeof initialForm>>) => ({
  ...initialForm(),
  year: '2026',
  month: '12',
  inputMode: 'totals' as const,
  ...patch,
});

describe('whole-number fields are rejected, not floored', () => {
  it('parseNonNegative: 1.5 with integer:true returns an error and value 0', () => {
    const p = parseNonNegative('1.5', 'Saturday shifts', { integer: true });
    expect(p.value).toBe(0);
    expect(p.error).toMatch(/whole number/);
  });

  it('computePay: fractional Saturday (1.5) is not counted and is reported', () => {
    const r = computePay(formWith({ saturdayShifts: '1.5' }), DEFAULT_CONFIG);
    expect(r.errors.saturdayShifts).toMatch(/whole number/);
    expect(r.quantities.saturdayShifts).toBe(0);
    expect(r.result.earnings.find((e) => e.key === 'ot-saturday')).toBeUndefined();
  });

  it('computePay: fractional Sunday (2.5) is not counted and is reported', () => {
    const r = computePay(formWith({ sundayShifts: '2.5' }), DEFAULT_CONFIG);
    expect(r.errors.sundayShifts).toMatch(/whole number/);
    expect(r.quantities.sundayShifts).toBe(0);
    expect(r.result.earnings.find((e) => e.key === 'ot-sunday')).toBeUndefined();
  });

  it('computePay: fractional public holiday (1.5) is not counted and is reported', () => {
    const r = computePay(formWith({ publicHolidayShifts: '1.5' }), DEFAULT_CONFIG);
    expect(r.errors.publicHolidayShifts).toMatch(/whole number/);
    expect(r.publicHolidayShifts).toBe(0);
    expect(r.result.earnings.find((e) => e.key === 'ot-ph')).toBeUndefined();
  });

  it('whole weekend shifts still count with no error', () => {
    const r = computePay(formWith({ saturdayShifts: '1', sundayShifts: '2' }), DEFAULT_CONFIG);
    expect(r.errors.saturdayShifts).toBeUndefined();
    expect(r.errors.sundayShifts).toBeUndefined();
    expect(r.quantities.saturdayShifts).toBe(1);
    expect(r.quantities.sundayShifts).toBe(2);
  });

  it('weekday OT stays fractional (quarter hours OK)', () => {
    const r = computePay(formWith({ weekdayOtHours: '6.25' }), DEFAULT_CONFIG);
    expect(r.errors.weekdayOtHours).toBeUndefined();
    expect(r.quantities.weekdayOtHours).toBe(6.25);
  });
});
