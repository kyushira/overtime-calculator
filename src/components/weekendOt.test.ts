import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { FormState } from '../types/form';
import { computePay, type ComputedPay } from '../utils/computePay';
import { getPayCycle } from '../utils/cycle';
import { markAllWorked } from '../utils/dayLog';
import { DEFAULT_CONFIG as cfg } from '../utils/defaults';
import { initialForm } from '../utils/initialForm';
import { InputPanel } from './InputPanel';
import { OtLog } from './OtLog';
import { SummaryCards } from './SummaryCards';

// Server-rendered markup only: no DOM here, so hold menus (portal, opened by a long press) are not covered.
const form = (over: Partial<FormState> = {}): FormState => ({
  ...initialForm(),
  year: '2026',
  month: '11',
  normalShifts: '10',
  weekdayOtHours: '',
  saturdayShifts: '2',
  sundayShifts: '1',
  publicHolidayShifts: '1',
  inputMode: 'totals',
  ...over,
});

/** The number shown after "Weekend OT" in rendered markup, e.g. "Weekend OT 12.34 hrs" → "12.34". */
const weekendOtShown = (html: string) => {
  const m = html.match(/Weekend OT\s*(?:<!-- -->)?\s*<(?:span|strong)[^>]*>([\d.]+) hrs/);
  return m ? m[1] : null;
};

function inputPanel(f: FormState, c: ComputedPay) {
  return renderToStaticMarkup(
    createElement(InputPanel, {
      form: f,
      update: () => {},
      errors: c.errors,
      warnings: c.warnings,
      cycle: c.cycle,
      quantities: c.quantities,
      normalShifts: c.normalShifts,
      publicHolidayShifts: c.publicHolidayShifts,
      fromCalendar: c.fromCalendar,
      config: cfg,
      result: c.result,
      hidden: false,
      onEditRules: () => {},
    }),
  );
}

describe('Weekend OT placement (M36)', () => {
  it('Enter-totals: Weekend OT sits under the Sat/Sun/PH fields with the computed hours; no clock-out picker', () => {
    const c = computePay(form(), cfg);
    const html = inputPanel(form(), c);
    expect(weekendOtShown(html)).toBe(c.result.weekendOtHours.toFixed(2));
    expect(c.result.weekendOtHours).toBeGreaterThan(0);
    expect(html).not.toContain('Normal shift clock-out');
    // Total OT stays under the Weekday OT field.
    expect(html).toContain('Total OT this month');
  });

  it('SummaryCards header shows only the payout period, not Weekend OT', () => {
    const c = computePay(form(), cfg);
    const html = renderToStaticMarkup(createElement(SummaryCards, { result: c.result, hidden: false, periodLabel: 'November 2026' }));
    expect(html).toContain('November 2026');
    expect(html).not.toContain('Weekend OT');
  });

  it('Pick-dates: OtLog summary shows Weekend OT (not the Enter-totals line), from the calendar totals', () => {
    const cycle = getPayCycle(2026, 11, cfg);
    const weekdays = markAllWorked([], cycle, 'weekday');
    const entries = weekdays.map((e, i) => (i === 0 ? { ...e, normalEnd: '0800' as const } : e));
    const f = form({ inputMode: 'log', entries, saturdayShifts: '', sundayShifts: '', publicHolidayShifts: '' });
    const c = computePay(f, cfg);
    const html = inputPanel(f, c);
    expect(c.fromCalendar).toBe(true);
    expect(c.result.weekendOtHours).toBe(0);
    expect(weekendOtShown(html)).toBe('0.00');
    expect(html).toContain('Total OT this month');
  });

  it('OtLog renders the Weekend OT value it is given', () => {
    const cycle = getPayCycle(2026, 11, cfg);
    const html = renderToStaticMarkup(
      createElement(OtLog, {
        cycle,
        entries: [],
        onChange: () => {},
        otHours: { short: 1, long: 1.25 },
        totals: { normalShifts: 0, weekdayOtHours: 0, saturdayShifts: 0, sundayShifts: 0, publicHolidayShifts: 0 },
        shiftAllowancePerShift: 0,
        totalOtHours: 0,
        weekendOtHours: 12.5,
      }),
    );
    expect(weekendOtShown(html)).toBe('12.50');
  });
});
