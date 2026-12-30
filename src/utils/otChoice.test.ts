import { describe, expect, it } from 'vitest';
import type { FormState } from '../types/form';
import type { OtEntry, SaturdayEnd } from '../types/payroll';
import { computePay } from './computePay';
import { getPayCycle } from './cycle';
import { applyHoldOption, migrateEntries, paidStatus, setNormalEnd, setPublicHolidayEnd, summariseEntries, tapDay, togglePublicHoliday } from './dayLog';
import { DEFAULT_CONFIG } from './defaults';
import { initialForm } from './initialForm';
import { migrateForm } from './migrate';
import { buildSnapshot, exportBackup, parseBackup, upsertMonth, EMPTY_STORE } from './months';
import { calculatePay } from './payroll';

// Made-up pay: basic 2288 gives exactly 12.00 an hour (12 × 2288 ÷ (52 × 44)).
const cfg = { ...DEFAULT_CONFIG, rules: { ...DEFAULT_CONFIG.rules, basicSalary: 2288, transportAllowance: 100, shiftAllowancePerShift: 10 } };
const cycle = getPayCycle(2026, 10, cfg); // 14 Sep → 13 Oct 2026

const TUE = '2026-09-15';
const WED = '2026-09-16';
const SAT = '2026-09-19';
const SUN = '2026-09-20';

const form = (entries: OtEntry[]): FormState => ({ ...initialForm(), year: '2026', month: '10', inputMode: 'log', entries });
const pay = (entries: OtEntry[]) => computePay(form(entries), cfg).result;
const line = (entries: OtEntry[], key: string) => pay(entries).earnings.find((l) => l.key === key);
const only = (e: OtEntry[]) => {
  expect(e).toHaveLength(1);
  const { id: _, ...rest } = e[0];
  return rest;
};

describe('one overtime choice per weekday', () => {
  it('a finish time replaces +1h and +1¼h', () => {
    const short = tapDay(tapDay([], TUE), TUE);
    expect(only(short)).toEqual({ date: TUE, status: 'ot' });
    expect(only(setNormalEnd(short, TUE, '0700'))).toEqual({ date: TUE, status: 'worked', normalEnd: '0700' });
    const long = applyHoldOption([], TUE, 'otLong');
    expect(only(setNormalEnd(long, TUE, '0700'))).toEqual({ date: TUE, status: 'worked', normalEnd: '0700' });
  });

  it('+1h by tap and +1¼h by hold menu replace a finish time', () => {
    const timed = setNormalEnd([], TUE, '0700');
    expect(only(tapDay(timed, TUE))).toEqual({ date: TUE, status: 'ot' });
    expect(only(applyHoldOption(timed, TUE, 'otLong'))).toEqual({ date: TUE, status: 'otLong' });
  });

  it('No OT clears both kinds of choice', () => {
    for (const e of [setNormalEnd([], TUE, '0800'), applyHoldOption([], TUE, 'otLong')]) {
      expect(only(setNormalEnd(e, TUE, undefined))).toEqual({ date: TUE, status: 'worked' });
    }
  });

  it('saved entries holding both keep the finish time and become worked', () => {
    const saved = [
      { id: 'a', date: TUE, status: 'ot', normalEnd: '0700' },
      { id: 'b', date: WED, status: 'otLong', normalEnd: '0630' },
      { id: 'c', date: '2026-09-17', status: 'ot', hours: 1.25, normalEnd: '0730' },
      { id: 'd', date: '2026-09-18', status: 'ot', normalEnd: '0900' }, // unknown time: the OT state stays
    ];
    const expected = [
      { id: 'a', date: TUE, status: 'worked', normalEnd: '0700' },
      { id: 'b', date: WED, status: 'worked', normalEnd: '0630' },
      { id: 'c', date: '2026-09-17', status: 'worked', normalEnd: '0730' },
      { id: 'd', date: '2026-09-18', status: 'ot' },
    ];
    expect(migrateEntries(saved)).toEqual(expected);
    expect(migrateForm({ entries: saved }, initialForm()).entries).toEqual(expected);
  });

  it('never counts both, even when an entry holds both', () => {
    for (const status of ['ot', 'otLong'] as const) {
      const both: OtEntry = { id: 'a', date: TUE, status, normalEnd: '0700' };
      expect(summariseEntries([both], cycle)).toMatchObject({ normalShifts: 1, weekdayOtHours: 0, normalExtensionHours: 1.25 });
      expect(paidStatus(both, 'weekday')).toBe('worked');
      expect(pay([both]).totalOtHours).toBe(1.25);
    }
  });
});

describe('finish time on public holidays', () => {
  const cases: [SaturdayEnd, number, number][] = [
    ['0630', 0.75, 9],
    ['0700', 1.25, 15],
    ['0730', 1.75, 21],
  ];

  for (const [kind, date] of [['weekday', TUE], ['Saturday', SAT], ['Sunday', SUN]] as const) {
    const ph = togglePublicHoliday([], date);

    it(`${kind}: no finish time pays the shift only`, () => {
      // 2288 + 100 + 10 allowance + 8.75 h × 12 × 2
      expect(pay(ph).gross).toBe(2608);
      expect(line(ph, 'ph-extension')).toBeUndefined();
      expect(pay(ph).totalOtHours).toBe(8.75);
      expect(pay(ph).weekendOtHours).toBe(8.75);
    });

    for (const [end, hours, amount] of cases) {
      it(`${kind}: finish ${end} adds ${hours} h at the normal rate`, () => {
        const e = setPublicHolidayEnd(ph, date, end);
        expect(only(e)).toEqual({ date, status: 'ph', phEnd: end });
        expect(line(e, 'ph-extension')).toMatchObject({ quantity: hours, rate: 12, amount });
        expect(line(e, 'ot-ph')).toMatchObject({ quantity: 1, amount: 210 });
        expect(line(e, 'sunday-extension')).toBeUndefined();
        expect(line(e, 'saturday-extension')).toBeUndefined();
        expect(pay(e).gross).toBe(2608 + amount);
        expect(pay(e).totalOtHours).toBe(8.75 + hours);
        expect(pay(e).weekendOtHours).toBe(8.75 + hours);
      });
    }
  }

  it('can be removed again, and is dropped when the day changes state', () => {
    const e = setPublicHolidayEnd(togglePublicHoliday([], TUE), TUE, '0730');
    expect(only(setPublicHolidayEnd(e, TUE, undefined))).toEqual({ date: TUE, status: 'ph' });
    expect(tapDay(e, TUE)).toEqual([]);
    expect(only(applyHoldOption(e, TUE, 'otLong'))).toEqual({ date: TUE, status: 'otLong' });
    expect(only(setNormalEnd(e, TUE, '0700'))).toEqual({ date: TUE, status: 'worked', normalEnd: '0700' });
  });

  it('only applies to public holiday days', () => {
    const worked = tapDay([], TUE);
    expect(setPublicHolidayEnd(worked, TUE, '0700')).toBe(worked);
    expect(setPublicHolidayEnd([], TUE, '0700')).toEqual([]);
  });

  it('Enter totals mode adds no public holiday extension', () => {
    const c = computePay({ ...form(setPublicHolidayEnd(togglePublicHoliday([], TUE), TUE, '0730')), inputMode: 'totals', publicHolidayShifts: '1' }, cfg);
    expect(c.result.earnings.find((l) => l.key === 'ph-extension')).toBeUndefined();
  });

  it('calculatePay without the field pays no extension', () => {
    const r = calculatePay({ normalShifts: 0, weekdayOtHours: 0, saturdayShifts: 0, sundayShifts: 0, publicHolidayShifts: 1, deductions: [] }, cfg);
    expect(r.earnings.find((l) => l.key === 'ph-extension')).toBeUndefined();
  });

  it('survives migration, saved months and backup / restore; unknown values are dropped', () => {
    const entries = setPublicHolidayEnd(togglePublicHoliday([], SUN), SUN, '0700');
    expect(migrateEntries(entries)).toEqual(entries);
    expect(migrateForm(JSON.parse(JSON.stringify(form(entries))), initialForm()).entries).toEqual(entries);

    const snap = buildSnapshot(form(entries), computePay(form(entries), cfg))!;
    const restored = parseBackup(exportBackup(upsertMonth(EMPTY_STORE, snap), cfg));
    expect(restored.ok && restored.store.months[0].form.entries).toEqual(entries);
    expect(restored.ok && restored.store.months[0].figures).toEqual(snap.figures);
    expect(restored.ok && restored.store.months[0].earnings).toEqual(snap.earnings);

    const bad = migrateEntries([{ id: 'x', date: SUN, status: 'ph', phEnd: '0900' }, { id: 'y', date: TUE, status: 'worked', phEnd: '0700' }]);
    expect(bad.every((e) => !('phEnd' in e))).toBe(true);
  });
});
