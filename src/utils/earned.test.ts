import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SummaryStrip } from '../components/nav/SummaryStrip';
import { SummaryCards } from '../components/SummaryCards';
import type { FormState } from '../types/form';
import type { OtEntry } from '../types/payroll';
import { computePay } from './computePay';
import { DEFAULT_CONFIG } from './defaults';
import { earnedSoFar, isShiftFinished } from './earned';
import { initialForm } from './initialForm';

// Made-up pay: basic 2288 gives exactly 12.00 an hour (12 × 2288 ÷ (52 × 44)).
const cfg = { ...DEFAULT_CONFIG, rules: { ...DEFAULT_CONFIG.rules, basicSalary: 2288, transportAllowance: 100, shiftAllowancePerShift: 10 } };
const HOURS = { short: 1, long: 1.25 };

const entry = (date: string, over: Partial<OtEntry> = {}): OtEntry => ({ id: date, date, status: 'worked', ...over });
// Payout Oct 2026 = 14 Sep → 13 Oct 2026.
const form = (entries: OtEntry[], over: Partial<FormState> = {}): FormState =>
  ({ ...initialForm(), year: '2026', month: '10', inputMode: 'log', entries, ...over });
const at = (y: number, m: number, d: number, h: number, min: number, s = 0, ms = 0) => new Date(y, m - 1, d, h, min, s, ms);

const TUE = '2026-09-15';
const SAT = '2026-09-19';
const SUN = '2026-09-20';

describe('when a shift is finished', () => {
  const cases: [string, OtEntry, number, number][] = [
    ['no OT, 5:45', entry(TUE), 5, 45],
    ['+1h, 6:45', entry(TUE, { status: 'ot' }), 6, 45],
    ['+1¼h, 7:00', entry(TUE, { status: 'otLong' }), 7, 0],
    ['OT until 6:30', entry(TUE, { normalEnd: '0630' }), 6, 30],
    ['OT until 6:45', entry(TUE, { normalEnd: '0645' }), 6, 45],
    ['OT until 7:00', entry(TUE, { normalEnd: '0700' }), 7, 0],
    ['OT until 7:30', entry(TUE, { normalEnd: '0730' }), 7, 30],
    ['OT until 8:00', entry(TUE, { normalEnd: '0800' }), 8, 0],
    ['a finish time beats +1h', entry(TUE, { status: 'ot', normalEnd: '0800' }), 8, 0],
    ['Saturday default 6:30', entry(SAT), 6, 30],
    ['Saturday 7:00', entry(SAT, { saturdayEnd: '0700' }), 7, 0],
    ['Saturday 7:30', entry(SAT, { saturdayEnd: '0730' }), 7, 30],
    ['Sunday default 6:30', entry(SUN), 6, 30],
    ['Sunday 7:30', entry(SUN, { sundayEnd: '0730' }), 7, 30],
    ['public holiday, no extra', entry(TUE, { status: 'ph' }), 5, 45],
    ['public holiday 6:30', entry(TUE, { status: 'ph', phEnd: '0630' }), 6, 30],
    ['public holiday 7:00', entry(TUE, { status: 'ph', phEnd: '0700' }), 7, 0],
    ['public holiday 7:30 on a Sunday', entry(SUN, { status: 'ph', phEnd: '0730' }), 7, 30],
  ];

  it.each(cases)('%s: just before, exactly at, just after', (_, e, h, min) => {
    const day = Number(e.date.slice(-2)) + 1;
    const end = at(2026, 9, day, h, min);
    expect(isShiftFinished(e, new Date(end.getTime() - 1), HOURS)).toBe(false);
    expect(isShiftFinished(e, end, HOURS)).toBe(true);
    expect(isShiftFinished(e, new Date(end.getTime() + 1), HOURS)).toBe(true);
  });

  it('uses the configured OT hours', () => {
    const e = entry(TUE, { status: 'ot' });
    expect(isShiftFinished(e, at(2026, 9, 16, 7, 14), { short: 1.5, long: 2 })).toBe(false);
    expect(isShiftFinished(e, at(2026, 9, 16, 7, 15), { short: 1.5, long: 2 })).toBe(true);
  });

  it('rolls over a month end and a year end', () => {
    expect(isShiftFinished(entry('2026-09-30'), at(2026, 9, 30, 23, 59), HOURS)).toBe(false);
    expect(isShiftFinished(entry('2026-09-30'), at(2026, 10, 1, 5, 45), HOURS)).toBe(true);
    expect(isShiftFinished(entry('2026-12-31'), at(2027, 1, 1, 5, 44), HOURS)).toBe(false);
    expect(isShiftFinished(entry('2026-12-31'), at(2027, 1, 1, 5, 45), HOURS)).toBe(true);
  });
});

describe('earned so far', () => {
  const entries = [entry(TUE, { status: 'ot' }), entry(SAT), entry('2026-10-05', { status: 'ph', phEnd: '0700' })];

  it('counts salary in full and only the finished shifts', () => {
    const e = earnedSoFar(form(entries), cfg, at(2026, 9, 17, 12, 0))!;
    expect(e).toMatchObject({ marked: 3, upcoming: 2 });
    // 2288 + 100 + 10 allowance + 1h × 18 = 2416; CPF 483; less 5 + 5.
    expect(e.result).toMatchObject({ gross: 2416, cpf: 483, net: 1923 });
    expect(e.result).toEqual(computePay(form([entries[0]]), cfg).result);
  });

  it('past cycle: everything finished, equal to the full total', () => {
    const e = earnedSoFar(form(entries), cfg, at(2027, 1, 1, 12, 0))!;
    expect(e.upcoming).toBe(0);
    expect(e.result).toMatchObject({ gross: 2827.5, cpf: 565, net: 2252.5 });
    expect(e.result).toEqual(computePay(form(entries), cfg).result);
  });

  it('future cycle: salary and allowance only', () => {
    const e = earnedSoFar(form(entries), cfg, at(2026, 8, 1, 12, 0))!;
    expect(e).toMatchObject({ marked: 3, upcoming: 3 });
    expect(e.result).toMatchObject({ gross: 2388, cpf: 477, net: 1901 });
  });

  it('ignores entries from other cycles', () => {
    const e = earnedSoFar(form([...entries, entry('2026-11-02')]), cfg, at(2026, 9, 17, 12, 0))!;
    expect(e).toMatchObject({ marked: 3, upcoming: 2 });
  });

  it('a public holiday counts from its finish time', () => {
    const ph = form([entries[2]]);
    expect(earnedSoFar(ph, cfg, at(2026, 10, 6, 6, 59))!.result.net).toBe(1901);
    expect(earnedSoFar(ph, cfg, at(2026, 10, 6, 7, 0))!.result).toEqual(computePay(ph, cfg).result);
  });

  it('is absent in "Enter totals" mode and for an invalid month', () => {
    expect(earnedSoFar(form(entries, { inputMode: 'totals' }), cfg, new Date())).toBeNull();
    expect(earnedSoFar(form(entries, { year: '' }), cfg, new Date())).toBeNull();
  });
});

describe('summary display', () => {
  const entries = [entry(TUE), entry(SAT)];
  const result = computePay(form(entries), cfg).result;
  const cards = (hidden: boolean, now: Date | null, compact = false) =>
    renderToStaticMarkup(createElement(SummaryCards, {
      result, hidden, compact, periodLabel: 'October 2026', netLabel: 'All marked shifts',
      earned: now && earnedSoFar(form(entries), cfg, now),
    }));

  it('shifts still to come: earned leads, then the full total, and the row is marked', () => {
    const html = cards(false, at(2026, 9, 17, 12, 0));
    expect(html.indexOf('Earned so far')).toBeLessThan(html.indexOf('All marked shifts'));
    expect(html).toContain('aria-label="All marked shifts S$');
    expect(html).toContain('1 to come');
    expect(html).toContain('If all worked');
    for (const label of ['>Gross<', '>CPF<', '>Other<', 'October 2026']) expect(html).toContain(label);
  });

  it('shows one number once everything is finished', () => {
    const html = cards(false, at(2027, 1, 1, 12, 0));
    expect(html).toContain('All marked shifts are finished');
    expect(html).not.toContain('aria-label="All marked shifts');
    expect(html).not.toContain('to come');
    expect(html).not.toContain('If all worked');
  });

  it('says so when no shifts are marked', () => {
    const html = renderToStaticMarkup(createElement(SummaryCards, {
      result, hidden: false, periodLabel: 'October 2026', earned: earnedSoFar(form([]), cfg, new Date()),
    }));
    expect(html).toContain('No shifts marked yet');
    expect(html).not.toContain('If all worked');
  });

  it('without dates there is only the month total', () => {
    const html = cards(false, null);
    expect(html).toContain('aria-label="Net pay S$');
    expect(html).not.toContain('Earned so far');
    expect(html).not.toContain('All marked shifts');
    expect(html).not.toContain('If all worked');
  });

  it('writes deductions with a minus sign', () => {
    expect(cards(false, null)).toContain('−S$');
  });

  it('masks every amount, accessible labels included', () => {
    const now = at(2026, 9, 17, 12, 0);
    const strip = renderToStaticMarkup(createElement(SummaryStrip, {
      result, hidden: true, periodLabel: 'October 2026', netLabel: 'All marked shifts', expanded: false, onToggle: () => {},
    }));
    for (const html of [cards(true, now), cards(true, now, true), strip]) expect(html).not.toMatch(/\$\s?\d/);
    expect(cards(true, now)).toContain('aria-label="Earned so far hidden"');
    expect(cards(true, now)).toContain('aria-label="All marked shifts hidden"');
  });

  it('labels the collapsed number as the full total', () => {
    expect(cards(false, at(2026, 9, 17, 12, 0), true)).toContain('All marked shifts');
  });
});
