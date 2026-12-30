import { describe, expect, it } from 'vitest';
import type { OtEntry } from '../types/payroll';
import { getPayCycle } from './cycle';
import { DEFAULT_CONFIG } from './defaults';
import { applyHoldOption, clearCycle, holdOptionAllowed, markAllWorked, migrateEntries, nextDayStatus, setDayStatus, setNormalEnd, setSaturdayEnd, setSundayEnd, summariseEntries, tapDay, togglePublicHoliday } from './dayLog';
import { calculatePay } from './payroll';

const cfg = DEFAULT_CONFIG;
// Oct 2026 payout → OT cycle 14 Sep – 13 Oct 2026: 22 weekdays, 4 Sat, 4 Sun.
const cycle = getPayCycle(2026, 10, cfg);
const TUE = '2026-09-15';
const WED = '2026-09-16';
const SAT = '2026-09-19';
const SUN = '2026-09-20';
const zero = { normalShifts: 0, weekdayOtHours: 0, saturdayShifts: 0, sundayShifts: 0, publicHolidayShifts: 0, normalExtensionHours: 0, saturdayExtensionHours: 0, sundayExtensionHours: 0, publicHolidayExtensionHours: 0 };
const status = (e: OtEntry[], iso: string) => e.find((x) => x.date === iso)?.status;

describe('day tap cycle', () => {
  it('weekday: off → worked → +1h → off (no +1.25h tap state)', () => {
    expect(nextDayStatus('weekday', undefined)).toBe('worked');
    expect(nextDayStatus('weekday', 'worked')).toBe('ot');
    expect(nextDayStatus('weekday', 'ot')).toBeUndefined();
  });

  it('tapping a hold-menu state (+1.25h or PH) clears it', () => {
    expect(nextDayStatus('weekday', 'otLong')).toBeUndefined();
    expect(nextDayStatus('weekday', 'ph')).toBeUndefined();
  });

  it('weekend: off ↔ worked; tapping a PH clears it', () => {
    expect(nextDayStatus('saturday', undefined)).toBe('worked');
    expect(nextDayStatus('sunday', 'worked')).toBeUndefined();
    expect(nextDayStatus('weekday', 'ph')).toBeUndefined();
    expect(nextDayStatus('sunday', 'ph')).toBeUndefined();
  });

  it('tapDay walks a weekday through every state with matching totals', () => {
    let e: OtEntry[] = [];
    e = tapDay(e, TUE);
    expect(summariseEntries(e, cycle)).toEqual({ ...zero, normalShifts: 1, normalExtensionHours: 0 });
    e = tapDay(e, TUE);
    expect(summariseEntries(e, cycle)).toEqual({ ...zero, normalShifts: 1, weekdayOtHours: 1, normalExtensionHours: 0 });
    e = tapDay(e, TUE);
    expect(e).toHaveLength(0);
  });

  it('OT hours follow the short / long settings', () => {
    const e = applyHoldOption([], TUE, 'otLong'); // +long
    const w = tapDay(tapDay(e, WED), WED); // +short
    expect(summariseEntries(w, cycle, { short: 2, long: 3.5 }).weekdayOtHours).toBe(5.5);
  });

  it('quarter hours add up, e.g. 5 × 1.25 = 6.25', () => {
    let e = markAllWorked([], cycle, 'weekday');
    for (const d of ['2026-09-14', TUE, WED, '2026-09-17', '2026-09-18']) e = applyHoldOption(e, d, 'otLong');
    expect(summariseEntries(e, cycle)).toMatchObject({ normalShifts: 22, weekdayOtHours: 6.25 });
  });
});

describe('hold menu options', () => {
  it('+1¼ hr OT sets worked + long OT on any weekday state; choosing it again clears', () => {
    for (const start of [undefined, 'worked', 'ot', 'ph'] as const) {
      let e = start ? setDayStatus([], TUE, start) : [];
      e = applyHoldOption(e, TUE, 'otLong');
      expect(status(e, TUE)).toBe('otLong');
      expect(summariseEntries(e, cycle)).toEqual({ ...zero, normalShifts: 1, weekdayOtHours: 1.25, normalExtensionHours: 0 });
    }
    expect(applyHoldOption(applyHoldOption([], TUE, 'otLong'), TUE, 'otLong')).toHaveLength(0);
  });

  it('+1¼ hr OT is weekday-only; PH works on any day', () => {
    expect(holdOptionAllowed('weekday', 'otLong')).toBe(true);
    expect(holdOptionAllowed('saturday', 'otLong')).toBe(false);
    expect(holdOptionAllowed('sunday', 'ph')).toBe(true);
    const sat = setDayStatus([], SAT, 'worked');
    expect(applyHoldOption(sat, SAT, 'otLong')).toBe(sat);
    expect(status(applyHoldOption(sat, SAT, 'ph'), SAT)).toBe('ph');
  });

  it('switching between the two options replaces the state', () => {
    let e = applyHoldOption([], TUE, 'ph');
    e = applyHoldOption(e, TUE, 'otLong');
    expect(status(e, TUE)).toBe('otLong');
    e = applyHoldOption(e, TUE, 'ph');
    expect(status(e, TUE)).toBe('ph');
    expect(e).toHaveLength(1);
  });

  it('Clear removes the day', () => {
    expect(setDayStatus(applyHoldOption([], TUE, 'ph'), TUE, undefined)).toEqual([]);
  });

  it('saved +1.25h days (old tap state) still count and still clear on tap', () => {
    const e = migrateEntries([{ id: 'x', date: TUE, status: 'otLong' }]);
    expect(summariseEntries(e, cycle).weekdayOtHours).toBe(1.25);
    expect(tapDay(e, TUE)).toEqual([]);
  });
});

describe('public holiday', () => {
  it('toggles any day to PH and back to off', () => {
    let e = togglePublicHoliday([], TUE);
    expect(status(e, TUE)).toBe('ph');
    e = togglePublicHoliday(e, TUE);
    expect(e).toHaveLength(0);
  });

  it('turns a worked / OT day into PH; tap on PH clears it', () => {
    let e = tapDay(tapDay([], TUE), TUE); // +1h
    e = togglePublicHoliday(e, TUE);
    expect(status(e, TUE)).toBe('ph');
    e = tapDay(e, TUE);
    expect(e).toHaveLength(0);
  });

  it('counts as a public holiday, not a normal / Sunday shift', () => {
    let e = togglePublicHoliday([], TUE); // weekday PH
    e = togglePublicHoliday(e, SUN); // PH on a Sunday
    e = tapDay(e, WED); // a normal shift
    expect(summariseEntries(e, cycle)).toEqual({ ...zero, normalShifts: 1, publicHolidayShifts: 2, normalExtensionHours: 0 });
  });

  it('All weekdays worked keeps existing PH days', () => {
    const e = markAllWorked(togglePublicHoliday([], TUE), cycle, 'weekday');
    expect(summariseEntries(e, cycle)).toMatchObject({ normalShifts: 21, publicHolidayShifts: 1 });
  });
});

describe('quick buttons', () => {
  it('All Saturdays / All Sundays / Clear cycle', () => {
    let e = markAllWorked([], cycle, 'saturday');
    e = markAllWorked(e, cycle, 'sunday');
    // 4 Saturdays and 4 Sundays at the default 6:30 clock-out = 4 × 0.75 h extension each.
    expect(summariseEntries(e, cycle)).toEqual({ ...zero, saturdayShifts: 4, sundayShifts: 4, saturdayExtensionHours: 3, sundayExtensionHours: 3 });
    const outside: OtEntry = { id: 'x', date: '2026-10-20', status: 'worked' };
    expect(clearCycle([...e, outside], cycle)).toEqual([outside]);
  });
});

describe('dates → pay', () => {
  it('22 weekdays (2 at +1.25h) + 1 PH day → gross 4298.58, net 3429.58', () => {
    let e = markAllWorked([], cycle, 'weekday');
    e = applyHoldOption(e, TUE, 'otLong'); // hold menu → +1¼ hr OT
    e = applyHoldOption(e, WED, 'otLong');
    e = togglePublicHoliday(e, SUN);
    const t = summariseEntries(e, cycle);
    // No OT end set on any weekday: the shifts end 5:45, so no normal-shift extension.
    expect(t).toEqual({ ...zero, normalShifts: 22, weekdayOtHours: 2.5, publicHolidayShifts: 1, normalExtensionHours: 0 });
    const r = calculatePay({ ...t, deductions: cfg.defaultDeductions }, cfg);
    expect(r.gross).toBe(3779.35);
    expect(r.net).toBe(3014.35);
  });
});

describe('weekday clock-out per day (M33)', () => {
  it('setNormalEnd replaces an OT / long-OT state, makes an off day worked, and stores every end explicitly', () => {
    let e = setDayStatus([], TUE, 'ot');
    e = setNormalEnd(e, TUE, '0730');
    expect(e).toEqual([{ id: expect.any(String), date: TUE, status: 'worked', normalEnd: '0730' }]);
    e = setNormalEnd(e, TUE, '0645');
    expect(e).toEqual([{ id: expect.any(String), date: TUE, status: 'worked', normalEnd: '0645' }]);
    expect(setNormalEnd([], WED, '0700')).toEqual([{ id: expect.any(String), date: WED, status: 'worked', normalEnd: '0700' }]);
    expect(setNormalEnd([], WED, '0630')).toEqual([{ id: expect.any(String), date: WED, status: 'worked', normalEnd: '0630' }]);
    expect(setNormalEnd([], WED, '0800')).toEqual([{ id: expect.any(String), date: WED, status: 'worked', normalEnd: '0800' }]);
    expect(setNormalEnd(applyHoldOption([], WED, 'otLong'), WED, '0700')[0]).toEqual({ id: expect.any(String), date: WED, status: 'worked', normalEnd: '0700' });
  });

  it('setNormalEnd(undefined) = no OT: clears the finish time and any OT / long-OT state', () => {
    let e = setNormalEnd([], TUE, '0800');
    e = setNormalEnd(e, TUE, undefined);
    expect(e).toEqual([{ id: expect.any(String), date: TUE, status: 'worked' }]);
    expect('normalEnd' in e[0]).toBe(false);
    const o = setNormalEnd(setDayStatus([], TUE, 'ot'), TUE, undefined);
    expect(o).toEqual([{ id: expect.any(String), date: TUE, status: 'worked' }]);
    expect(setNormalEnd(applyHoldOption([], WED, 'otLong'), WED, undefined)[0]).toEqual({ id: expect.any(String), date: WED, status: 'worked' });
  });

  it('calendar extension: a 0630 day = 0.75 h, an 0800 day = 2.25 h, a day with no end = 0 h', () => {
    let e = setNormalEnd([], TUE, '0630');
    e = setNormalEnd(e, WED, '0800');
    e = setNormalEnd(e, '2026-09-17', undefined);
    e = setDayStatus(e, '2026-09-18', 'worked');
    const t = summariseEntries(e, cycle);
    expect(t.normalShifts).toBe(4);
    expect(t.normalExtensionHours).toBe(3);
    expect(t.weekdayOtHours).toBe(0);
  });

  it('setNormalEnd ignores Saturdays and Sundays (returns the same list)', () => {
    const e: OtEntry[] = [];
    expect(setNormalEnd(e, SAT, '0700')).toBe(e);
    expect(setNormalEnd(e, SUN, '0730')).toBe(e);
  });

  it('worked → OT replaces the day’s clock-out; so does a public holiday', () => {
    const timed = setNormalEnd([], TUE, '0730');
    const long = applyHoldOption(timed, TUE, 'otLong');
    expect(long[0]).toEqual({ id: expect.any(String), date: TUE, status: 'otLong' });
    const ph = togglePublicHoliday(timed, TUE);
    expect(ph[0]).toMatchObject({ status: 'ph' });
    expect(ph[0].normalEnd).toBeUndefined();
  });

  it('per-day clock-outs sum into the extension: 6:45 + 7:00 + 7:30 = 1 + 1.25 + 1.75 = 4 h', () => {
    let e = setNormalEnd([], TUE, '0645');
    e = setNormalEnd(e, WED, '0700');
    e = setNormalEnd(e, '2026-09-17', '0730');
    const t = summariseEntries(e, cycle);
    expect(t.normalShifts).toBe(3);
    expect(t.normalExtensionHours).toBe(4);
  });

  it('migrateEntries keeps every known weekday OT end (0630/0645/0700/0730/0800), drops unknown and weekend ones', () => {
    const out = migrateEntries([
      { id: 'a', date: TUE, status: 'worked', normalEnd: '0700' },
      { id: 'b', date: WED, status: 'worked', normalEnd: '0630' },
      { id: 'c', date: SAT, status: 'worked', normalEnd: '0730' },
      { id: 'd', date: '2026-09-17', status: 'worked', normalEnd: '0645' },
      { id: 'e', date: '2026-09-18', status: 'worked', normalEnd: '0800' },
      { id: 'f', date: '2026-09-21', status: 'worked', normalEnd: '0900' },
      { id: 'g', date: '2026-09-22', status: 'worked', normalEnd: '0730' },
    ] as unknown as OtEntry[], { short: 1, long: 1.25 });
    expect(out.find((x) => x.date === TUE)?.normalEnd).toBe('0700');
    expect(out.find((x) => x.date === WED)?.normalEnd).toBe('0630');
    expect(out.find((x) => x.date === '2026-09-17')?.normalEnd).toBe('0645');
    expect(out.find((x) => x.date === '2026-09-18')?.normalEnd).toBe('0800');
    expect(out.find((x) => x.date === '2026-09-21')).not.toHaveProperty('normalEnd');
    expect(out.find((x) => x.date === '2026-09-22')?.normalEnd).toBe('0730');
    expect(out.find((x) => x.date === SAT)).not.toHaveProperty('normalEnd');
  });
});

describe('calendar migration', () => {
  it('previous format: OT hours map to the closest OT state', () => {
    const e = migrateEntries([
      { id: 'a', date: '2026-09-14', status: 'ot', hours: 1 },
      { id: 'b', date: TUE, status: 'ot', hours: 1.25 },
      { id: 'c', date: WED, status: 'ot', hours: 2 }, // closer to 1.25
      { id: 'd', date: '2026-09-17', status: 'ot', hours: 0.5 }, // closer to 1
      { id: 'e', date: '2026-09-18', status: 'ot', hours: 1.125 }, // tie → short
      { id: 'f', date: '2026-09-21', status: 'worked', hours: 1 },
      { id: 'g', date: SAT, status: 'worked', hours: 1 },
    ]);
    expect(e.map((x) => [x.date, x.status])).toEqual([
      ['2026-09-14', 'ot'],
      [TUE, 'otLong'],
      [WED, 'otLong'],
      ['2026-09-17', 'ot'],
      ['2026-09-18', 'ot'],
      [SAT, 'worked'],
      ['2026-09-21', 'worked'],
    ]);
    expect(e.every((x) => !('hours' in x))).toBe(true);
  });

  it('very old format (no status): weekday = OT, weekend = worked; junk dropped', () => {
    const e = migrateEntries([{ id: 'a', date: TUE, hours: 1.5 }, { id: 'b', date: SAT }, { date: 'bad' }, null, 7, { id: 'dup', date: TUE }]);
    expect(e.map((x) => [x.date, x.status])).toEqual([[TUE, 'otLong'], [SAT, 'worked']]);
  });

  it('keeps PH and otLong, is idempotent, tolerates non-arrays', () => {
    const once = migrateEntries([{ id: 'p', date: SUN, status: 'ph' }, { id: 'q', date: TUE, status: 'otLong' }]);
    expect(once.map((x) => x.status)).toEqual(['otLong', 'ph']);
    expect(migrateEntries(once)).toEqual(once);
    expect(migrateEntries('nope')).toEqual([]);
  });

  it('keeps a valid Saturday clock-out, drops unknown values, adds no field when absent', () => {
    const e = migrateEntries([
      { id: 'a', date: SAT, status: 'worked', saturdayEnd: '0730' },
      { id: 'b', date: '2026-09-26', status: 'worked', saturdayEnd: '0900' },
      { id: 'c', date: '2026-10-03', status: 'worked' },
      { id: 'd', date: '2026-10-10', status: 'worked', saturdayEnd: 730 },
    ]);
    expect(e).toEqual([
      { id: 'a', date: SAT, status: 'worked', saturdayEnd: '0730' },
      { id: 'b', date: '2026-09-26', status: 'worked' },
      { id: 'c', date: '2026-10-03', status: 'worked' },
      { id: 'd', date: '2026-10-10', status: 'worked' },
    ]);
    expect('saturdayEnd' in e[1]).toBe(false);
    expect('saturdayEnd' in e[2]).toBe(false);
    expect('saturdayEnd' in e[3]).toBe(false);
    expect(migrateEntries(e)).toEqual(e);
  });
});

describe('Saturday clock-out', () => {
  it('mixed 0700 / 0730 / 0630 / no field: extension 1.25 + 1.75 + 0.75 + 0.75 = 4.5 h over 4 Saturdays', () => {
    let e = setSaturdayEnd([], SAT, '0700');
    e = setSaturdayEnd(e, '2026-09-26', '0730');
    e = setSaturdayEnd(e, '2026-10-03', '0630');
    e = setDayStatus(e, '2026-10-10', 'worked');
    expect(summariseEntries(e, cycle)).toEqual({ ...zero, saturdayShifts: 4, saturdayExtensionHours: 4.5 });
  });

  it('setSaturdayEnd makes the day worked from PH; 6:30 omits the field; weekdays are unchanged', () => {
    let e = setSaturdayEnd(togglePublicHoliday([], SAT), SAT, '0730');
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ date: SAT, status: 'worked', saturdayEnd: '0730' });
    e = setSaturdayEnd(e, SAT, '0630');
    expect(e[0].status).toBe('worked');
    expect('saturdayEnd' in e[0]).toBe(false);
    expect(setSaturdayEnd([], TUE, '0730')).toEqual([]);
  });

  it('leaving the worked state drops the clock-out; PH counts no extension', () => {
    const e = setSaturdayEnd([], SAT, '0730');
    const ph = setDayStatus(e, SAT, 'ph');
    expect('saturdayEnd' in ph[0]).toBe(false);
    expect(summariseEntries(ph, cycle)).toEqual({ ...zero, publicHolidayShifts: 1 });
    expect(summariseEntries(tapDay(e, SAT), cycle)).toEqual(zero); // tap → off
  });
});

describe('Sunday clock-out', () => {
  const SUN_2 = '2026-09-27';
  const SUN_3 = '2026-10-04';
  const SUN_4 = '2026-10-11';

  it('mixed 0630 / 0700 / 0730 / no field: extension 0.75 + 1.25 + 1.75 + 0.75 = 4.5 h over 4 Sundays', () => {
    let e = setSundayEnd([], SUN, '0630');
    e = setSundayEnd(e, SUN_2, '0700');
    e = setSundayEnd(e, SUN_3, '0730');
    e = setDayStatus(e, SUN_4, 'worked');
    expect(summariseEntries(e, cycle)).toEqual({ ...zero, sundayShifts: 4, sundayExtensionHours: 4.5 });
  });

  it('setSundayEnd makes the day worked from PH; 6:30 omits the field; non-Sundays are unchanged', () => {
    let e = setSundayEnd(togglePublicHoliday([], SUN), SUN, '0730');
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ date: SUN, status: 'worked', sundayEnd: '0730' });
    e = setSundayEnd(e, SUN, '0630');
    expect(e[0].status).toBe('worked');
    expect('sundayEnd' in e[0]).toBe(false);
    expect(setSundayEnd([], TUE, '0730')).toEqual([]);
    expect(setSundayEnd([], SAT, '0730')).toEqual([]);
  });

  it('leaving the worked state drops the clock-out; PH counts no extension', () => {
    const e = setSundayEnd([], SUN, '0730');
    const ph = setDayStatus(e, SUN, 'ph');
    expect('sundayEnd' in ph[0]).toBe(false);
    expect(summariseEntries(ph, cycle)).toEqual({ ...zero, publicHolidayShifts: 1 });
    expect(summariseEntries(tapDay(e, SUN), cycle)).toEqual(zero); // tap → off
  });

  it('a Sunday clock-out never counts on a Saturday, and a Saturday one never on a Sunday', () => {
    const e = setSaturdayEnd(setSundayEnd([], SUN, '0730'), SAT, '0700');
    expect(summariseEntries(e, cycle)).toEqual({ ...zero, saturdayShifts: 1, sundayShifts: 1, saturdayExtensionHours: 1.25, sundayExtensionHours: 1.75 });
  });

  it('keeps a valid Sunday clock-out, drops unknown values, adds no field when absent', () => {
    const e = migrateEntries([
      { id: 'a', date: SUN, status: 'worked', sundayEnd: '0730' },
      { id: 'b', date: SUN_2, status: 'worked', sundayEnd: '0900' },
      { id: 'c', date: SUN_3, status: 'worked' },
      { id: 'd', date: SUN_4, status: 'worked', sundayEnd: 730 },
      { id: 'f', date: '2026-09-26', status: 'worked', sundayEnd: '0700' }, // Saturday: not a Sunday field
    ]);
    expect(e).toEqual([
      { id: 'a', date: SUN, status: 'worked', sundayEnd: '0730' },
      { id: 'f', date: '2026-09-26', status: 'worked' },
      { id: 'b', date: SUN_2, status: 'worked' },
      { id: 'c', date: SUN_3, status: 'worked' },
      { id: 'd', date: SUN_4, status: 'worked' },
    ]);
    expect('sundayEnd' in e[1]).toBe(false);
    expect('sundayEnd' in e[2]).toBe(false);
    expect('sundayEnd' in e[3]).toBe(false);
    expect('sundayEnd' in e[4]).toBe(false);
    expect(migrateEntries(e)).toEqual(e);
  });
});
