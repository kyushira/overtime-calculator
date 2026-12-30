import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { OtEntry } from '../types/payroll';
import { getPayCycle } from '../utils/cycle';
import { DEFAULT_CONFIG } from '../utils/defaults';
import { OtLog } from './OtLog';

// Server-rendered day cells only: the hold menu and toast need a DOM and are not covered.
const render = (entries: OtEntry[]) =>
  renderToStaticMarkup(
    createElement(OtLog, {
      cycle: getPayCycle(2026, 10, DEFAULT_CONFIG),
      entries,
      onChange: () => {},
      otHours: { short: 1, long: 1.25 },
      totals: { normalShifts: 0, weekdayOtHours: 0, saturdayShifts: 0, sundayShifts: 0, publicHolidayShifts: 0 },
      shiftAllowancePerShift: 0,
      totalOtHours: 0,
      weekendOtHours: 0,
    }),
  );
const cell = (html: string, iso: string) => html.match(new RegExp(`<button[^>]*data-date="${iso}".*?</button>`))![0];

describe('day cells show the choice being paid', () => {
  it('a weekday holding both shows the finish time, not +1h', () => {
    const c = cell(render([{ id: 'a', date: '2026-09-15', status: 'ot', normalEnd: '0700' }]), '2026-09-15');
    expect(c).toContain('data-state="worked"');
    expect(c).toContain('worked · OT until 7:00 AM');
    expect(c).toContain('>7:00</span>');
    expect(c).not.toContain('+1h');
  });

  it('a worked day, a worked day with a finish time and an off day look different', () => {
    const html = render([
      { id: 'a', date: '2026-09-15', status: 'worked' },
      { id: 'b', date: '2026-09-16', status: 'worked', normalEnd: '0700' },
    ]);
    const classes = (iso: string) => cell(html, iso).match(/class="(day-cell[^"]*)"/)![1];
    expect(classes('2026-09-15')).toContain('day-worked');
    expect(classes('2026-09-16')).toContain('day-ot-wk');
    expect(classes('2026-09-16')).not.toContain('day-worked');
    expect(classes('2026-09-17')).not.toMatch(/day-worked|day-ot-/);
  });

  it('a public holiday shows its finish time only when it has one', () => {
    const html = render([
      { id: 'a', date: '2026-09-15', status: 'ph', phEnd: '0700' },
      { id: 'b', date: '2026-09-20', status: 'ph' },
    ]);
    expect(cell(html, '2026-09-15')).toContain('public holiday worked · until 7:00 AM');
    expect(cell(html, '2026-09-15')).toContain('>PH 7:00</span>');
    expect(cell(html, '2026-09-20')).toContain('>PH</span>');
  });
});
