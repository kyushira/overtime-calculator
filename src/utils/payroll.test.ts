import { describe, expect, it } from 'vitest';
import { getPayCycle } from './cycle';
import { applyHoldOption, markAllWorked, setSaturdayEnd, setSundayEnd, summariseEntries, togglePublicHoliday } from './dayLog';
import { DEFAULT_CONFIG } from './defaults';
import {
  calculateEmployeeCpf,
  calculatePay,
  findMinimumCombo,
  formulaRates,
  hourlyRate,
  normalExtraHours,
  round2,
  saturdayExtraHours,
  sundayExtraHours,
  targetBase,
  totalOtHours,
  weekendOtHours,
} from './payroll';

const cfg = DEFAULT_CONFIG;
const none = { normalShifts: 22, weekdayOtHours: 0, saturdayShifts: 0, sundayShifts: 0, publicHolidayShifts: 0, deductions: cfg.defaultDeductions };
const line = (r: ReturnType<typeof calculatePay>, key: string) => r.earnings.find((e) => e.key === key);

describe('formula rates (hours × hourly × multiplier)', () => {
  it('hourly = 12 × basic ÷ (52 × 44)', () => {
    expect(hourlyRate(cfg.rules)).toBeCloseTo(15.7343, 4);
  });

  it('weekday OT 1.5x reproduces the sample OT lines', () => {
    const r = formulaRates(cfg.rules);
    expect(round2(6 * r.weekdayPerHour)).toBe(141.61);
    expect(round2(10 * r.weekdayPerHour)).toBe(236.01);
  });

  it('Sunday = 8.75 × hourly × 2 = 275.35; Saturday = 8.75 × hourly × 1.5 = 206.51', () => {
    const r = formulaRates(cfg.rules);
    expect(round2(r.sundayPerShift)).toBe(275.35);
    expect(round2(r.saturdayPerShift)).toBe(206.51);
  });
});

describe('CPF', () => {
  it('handles bands', () => {
    expect(calculateEmployeeCpf(400, cfg.cpf)).toBe(0);
    expect(calculateEmployeeCpf(600, cfg.cpf)).toBe(60);
    expect(calculateEmployeeCpf(10000, cfg.cpf)).toBe(1600);
    expect(calculateEmployeeCpf(4000, cfg.cpf, 0.15)).toBe(600);
  });
});

describe('default month', () => {
  it('22 normal shifts at 6:45 (1 h each), no OT: gross 3949.23 (3430 + 519.23 normal extension), CPF 789, net 3150.23', () => {
    const r = calculatePay(none, cfg);
    expect(line(r, 'shift-allowance')!.amount).toBe(330);
    // Pre-existing lines are unchanged; the only addition is the normal-shift extension.
    expect(r.earnings.map((e) => [e.key, e.amount])).toEqual([
      ['basic', 3000],
      ['transport', 100],
      ['shift-allowance', 330],
      ['normal-extension', 519.23],
    ]);
    expect(r.gross).toBe(3949.23);
    expect(r.cpf).toBe(789);
    expect(r.net).toBe(3150.23);
  });

  it('uses the CPF employee rate from settings', () => {
    const c = { ...cfg, cpf: { ...cfg.cpf, employeeRate: 0.15 } };
    const r = calculatePay(none, c);
    expect(r.cpfRate).toBe(0.15);
    expect(r.cpf).toBe(592); // floor(0.15 × 3949.23)
  });
});

describe('shift allowance (flat rate per shift worked)', () => {
  it('Sat, Sun and PH shifts each add one shift; weekday OT hours add none', () => {
    const r = calculatePay({ ...none, normalShifts: 20, saturdayShifts: 2, sundayShifts: 3, publicHolidayShifts: 1, weekdayOtHours: 10 }, cfg);
    expect(line(r, 'shift-allowance')!.quantity).toBe(26);
    expect(line(r, 'shift-allowance')!.amount).toBe(390);
  });

  it('uses the editable per-shift rate', () => {
    const c = { ...cfg, rules: { ...cfg.rules, shiftAllowancePerShift: 20 } };
    expect(line(calculatePay(none, c), 'shift-allowance')!.amount).toBe(440);
  });
});

describe('public holiday worked', () => {
  it('is paid exactly like a Sunday, on its own line, plus one shift allowance', () => {
    const ph = calculatePay({ ...none, publicHolidayShifts: 1 }, cfg);
    const sun = calculatePay({ ...none, sundayShifts: 1 }, cfg);
    expect(line(ph, 'ot-ph')).toMatchObject({ label: 'Public holiday 2x', quantity: 1, amount: 275.35 });
    expect(line(ph, 'ot-sunday')).toBeUndefined();
    expect(line(ph, 'ot-ph')!.rate).toBe(line(sun, 'ot-sunday')!.rate);
    // A Sunday also carries its 0.75 h normal-rate extension (11.80); a PH does not.
    expect(ph.gross).toBe(round2(sun.gross - line(sun, 'sunday-extension')!.amount));
    expect(ph.gross).toBe(round2(3430 + 519.23 + 275.35 + 15));
  });

  it('example: 22 normal shifts (1 h each) + 2.5 h weekday OT + 1 PH → gross 4298.58, CPF 859, net 3429.58', () => {
    const r = calculatePay({ ...none, weekdayOtHours: 2.5, publicHolidayShifts: 1 }, cfg);
    expect(line(r, 'shift-allowance')!.amount).toBe(345);
    expect(line(r, 'ot-weekday')!.amount).toBe(59);
    expect(line(r, 'ot-ph')!.amount).toBe(275.35);
    expect(line(r, 'normal-extension')!.amount).toBe(519.23);
    expect(r.gross).toBe(4298.58);
    expect(r.cpf).toBe(859);
    expect(r.net).toBe(3429.58);
  });
});

describe('pay cycle', () => {
  it('Oct 2026 OT runs 14 Sep – 13 Oct, paid 28 Oct', () => {
    const c = getPayCycle(2026, 10, cfg);
    expect(c.otStart.toDateString()).toBe(new Date(2026, 8, 14).toDateString());
    expect(c.otEnd.toDateString()).toBe(new Date(2026, 9, 13).toDateString());
    expect(c.payDate.getDate()).toBe(28);
    expect(c.weekdays + c.saturdays + c.sundays).toBe(30);
  });

  it('January rolls back to December', () => {
    const c = getPayCycle(2027, 1, cfg);
    expect(c.otStart.getFullYear()).toBe(2026);
    expect(c.otStart.getMonth()).toBe(11);
  });
});

describe('target mode', () => {
  const base = { normalShifts: 22, publicHolidayShifts: 0, normalExtensionHours: 0, deductions: cfg.defaultDeductions };
  const limits = { maxSundays: 4, maxSaturdays: 4, maxWeekdayOtHours: 22, weekdayStep: 1 };

  it('uses Sundays first', () => {
    const t = findMinimumCombo(2800, base, cfg, limits);
    expect(t.reachable).toBe(true);
    expect(t.combo.saturdayShifts).toBe(0);
    expect(t.combo.weekdayOtHours).toBe(0);
    expect(t.result.net).toBeGreaterThanOrEqual(2800);
  });

  it('falls through to Saturdays then weekday OT', () => {
    const t = findMinimumCombo(4500, base, cfg, limits);
    expect(t.reachable).toBe(true);
    expect(t.combo.sundayShifts).toBe(4);
    expect(t.combo.saturdayShifts).toBe(4);
    expect(t.combo.weekdayOtHours).toBeGreaterThan(0);
  });

  it('fixed base with defaults: 22 shifts, no OT / PH → gross 3430, CPF 686, net 2734.00', () => {
    expect(targetBase(cfg)).toEqual({ normalShifts: 22, publicHolidayShifts: 0, normalExtensionHours: 0, deductions: cfg.defaultDeductions });
    const t = findMinimumCombo(1, targetBase(cfg), cfg, limits);
    expect(t.baseNet).toBe(2734);
    const baseRun = calculatePay({ ...targetBase(cfg), weekdayOtHours: 0, saturdayShifts: 0, sundayShifts: 0 }, cfg);
    expect([baseRun.gross, baseRun.cpf, baseRun.totalDeductions]).toEqual([3430, 686, 696]);
    // Public holidays are never a fill option.
    expect(Object.keys(t.combo).sort()).toEqual(['saturdayShifts', 'sundayShifts', 'weekdayOtHours']);
  });

  it('targetBase has no normal-shift extension: no normal-extension line, net 2734', () => {
    const r = calculatePay({ ...targetBase(cfg), weekdayOtHours: 0, saturdayShifts: 0, sundayShifts: 0 }, cfg);
    expect(line(r, 'normal-extension')).toBeUndefined();
    expect(r.net).toBe(2734);
  });

  it('base and result do not change with Calculator inputs (calendar, PHs, custom deductions, normal shifts)', () => {
    const cycle = getPayCycle(2026, 10, cfg);
    const reference = findMinimumCombo(3500, targetBase(cfg), cfg, limits);

    // A very different Calculator state…
    let entries = markAllWorked([], cycle, 'weekday').slice(0, 15);
    entries = togglePublicHoliday(entries, '2026-09-20');
    entries = togglePublicHoliday(entries, '2026-09-21');
    entries = applyHoldOption(entries, '2026-09-15', 'otLong');
    const totals = summariseEntries(entries, cycle);
    const calc = calculatePay(
      { ...totals, deductions: [...cfg.defaultDeductions, { id: 'union', label: 'Union', amount: 50 }] },
      cfg,
    );
    expect(totals.publicHolidayShifts).toBe(2);
    expect(totals.normalShifts).not.toBe(22);
    expect(calc.net).not.toBe(2734); // …gives a different Calculator net,

    // …but Target only depends on config, so it is identical.
    const again = findMinimumCombo(3500, targetBase(cfg), cfg, limits);
    expect(again.baseNet).toBe(2734);
    expect(again).toEqual(reference);
  });

  it('"Normal shifts for target" setting changes the base', () => {
    const c = { ...cfg, rules: { ...cfg.rules, targetNormalShifts: 20 } };
    const t = findMinimumCombo(1, targetBase(c), c, limits);
    expect(t.baseNet).toBe(calculatePay({ ...none, normalShifts: 20, normalExtensionHours: 0 }, c).net);
    expect(t.baseNet).toBe(2710); // 3400 gross − 680 CPF − 10
  });

  it('each Sunday adds the 2x shift, its 0.75 h normal extension and $15 allowance; Sundays fill first', () => {
    const t = findMinimumCombo(2800, targetBase(cfg), cfg, limits);
    expect(t.combo).toEqual({ sundayShifts: 1, saturdayShifts: 0, weekdayOtHours: 0 });
    // 3430 base + 275.35 (2x shift) + 15 allowance + 11.80 (0.75 h at normal rate).
    expect(t.result.gross).toBe(round2(3430 + 275.35 + 15 + 11.8));
  });

  it('reports shortfall when unreachable', () => {
    const t = findMinimumCombo(99999, base, cfg, limits);
    expect(t.reachable).toBe(false);
    expect(t.shortfall).toBeGreaterThan(0);
  });
});

describe('Saturday extension (time past 5:45 AM at normal rate)', () => {
  const rate = 36000 / 2288; // 12 × 3000 ÷ (52 × 44)
  const cycle = getPayCycle(2026, 10, cfg); // Sep 14 – Oct 13 2026: Saturdays 19, 26, 3 Oct, 10 Oct
  const satOnly = (over: Partial<Parameters<typeof calculatePay>[0]> = {}) =>
    calculatePay({ ...none, normalShifts: 0, saturdayShifts: 1, ...over }, cfg);

  it('extra hours by clock-out: 6:30 = 0.75, 7:00 = 1.25, 7:30 = 1.75; undefined = 6:30', () => {
    expect(saturdayExtraHours()).toBe(0.75);
    expect(saturdayExtraHours('0630')).toBe(0.75);
    expect(saturdayExtraHours('0700')).toBe(1.25);
    expect(saturdayExtraHours('0730')).toBe(1.75);
  });

  it('1 Saturday, no override (6:30 default): 8.75h × 1.5x unchanged, extension 0.75h at normal rate', () => {
    const r = satOnly();
    expect(line(r, 'ot-saturday')!.amount).toBe(round2(8.75 * rate * 1.5));
    expect(line(r, 'ot-saturday')!.amount).toBe(206.51);
    const ext = line(r, 'saturday-extension')!;
    expect(ext).toMatchObject({ label: 'Saturday extension (normal rate)', quantity: 0.75, unit: 'hrs' });
    expect(ext.rate).toBeCloseTo(rate, 10);
    expect(ext.amount).toBe(round2(0.75 * rate));
    expect(ext.amount).toBe(11.8);
  });

  it('override 1.25 h (7:00) and 1.75 h (7:30) pay at 1.0x hourly', () => {
    expect(line(satOnly({ saturdayExtensionHours: 1.25 }), 'saturday-extension')!.amount).toBe(19.67);
    expect(line(satOnly({ saturdayExtensionHours: 1.75 }), 'saturday-extension')!.amount).toBe(27.53);
  });

  it('override 0 removes the line; Sunday-only month has no extension line', () => {
    expect(line(satOnly({ saturdayExtensionHours: 0 }), 'saturday-extension')).toBeUndefined();
    expect(line(calculatePay({ ...none, sundayShifts: 1 }, cfg), 'saturday-extension')).toBeUndefined();
  });

  it('default derivation: 3 Saturdays with no override = 2.25 h', () => {
    const ext = line(calculatePay({ ...none, normalShifts: 0, saturdayShifts: 3 }, cfg), 'saturday-extension')!;
    expect(ext.quantity).toBe(2.25);
    expect(ext.amount).toBe(round2(2.25 * rate));
  });

  it('calendar 7:30 on one Saturday (log mode): extension 1.75h × normal rate, 8.75h × 1.5x unchanged', () => {
    const t = summariseEntries(setSaturdayEnd([], '2026-09-19', '0730'), cycle);
    expect(t.saturdayExtensionHours).toBe(1.75);
    const r = calculatePay({ ...t, deductions: cfg.defaultDeductions }, cfg);
    expect(line(r, 'ot-saturday')!.amount).toBe(206.51);
    expect(line(r, 'saturday-extension')!.amount).toBe(round2(1.75 * rate));
    expect(line(r, 'saturday-extension')!.amount).toBe(27.53);
  });

  it('calendar 6:30 on one Saturday: extension 0.75h × normal rate', () => {
    const t = summariseEntries(setSaturdayEnd([], '2026-09-19', '0630'), cycle);
    const r = calculatePay({ ...t, deductions: cfg.defaultDeductions }, cfg);
    expect(line(r, 'saturday-extension')!.amount).toBe(round2(0.75 * rate));
  });

  it('extension is part of gross: gross = sum of earnings lines, and exceeds the no-extension gross by its amount', () => {
    const r = satOnly();
    expect(r.gross).toBe(round2(r.earnings.reduce((s, e) => s + e.amount, 0)));
    const without = satOnly({ saturdayExtensionHours: 0 });
    expect(r.gross).toBe(round2(without.gross + line(r, 'saturday-extension')!.amount));
  });
});

describe('Sunday extension (time past 5:45 AM at normal rate)', () => {
  const rate = 36000 / 2288; // 12 × 3000 ÷ (52 × 44) = 15.7343…
  const cycle = getPayCycle(2026, 10, cfg); // Sep 14 – Oct 13 2026: Sundays 20 Sep, 27 Sep, 4 Oct, 11 Oct
  const sunOnly = (over: Partial<Parameters<typeof calculatePay>[0]> = {}) =>
    calculatePay({ ...none, normalShifts: 0, sundayShifts: 1, ...over }, cfg);

  it('extra hours by clock-out: 6:30 = 0.75, 7:00 = 1.25, 7:30 = 1.75; undefined = 6:30', () => {
    expect(sundayExtraHours()).toBe(0.75);
    expect(sundayExtraHours('0630')).toBe(0.75);
    expect(sundayExtraHours('0700')).toBe(1.25);
    expect(sundayExtraHours('0730')).toBe(1.75);
  });

  it('1 Sunday, no override (6:30 default): 8.75h × 2x unchanged, extension 0.75h at normal rate; Sunday total 287.15', () => {
    const r = sunOnly();
    expect(line(r, 'ot-sunday')!.amount).toBe(round2(8.75 * rate * 2));
    expect(line(r, 'ot-sunday')!.amount).toBe(275.35);
    const ext = line(r, 'sunday-extension')!;
    expect(ext).toMatchObject({ label: 'Sunday extension (normal rate)', quantity: 0.75, unit: 'hrs' });
    expect(ext.rate).toBeCloseTo(rate, 10);
    expect(ext.amount).toBe(round2(0.75 * rate));
    expect(ext.amount).toBe(11.8);
    expect(round2(line(r, 'ot-sunday')!.amount + ext.amount)).toBe(round2(8.75 * rate * 2 + 0.75 * rate));
    expect(round2(line(r, 'ot-sunday')!.amount + ext.amount)).toBe(287.15);
  });

  it('1 Sunday @ 7:30 (override 1.75 h): 8.75h × 2x unchanged, total Sunday 302.88', () => {
    const r = sunOnly({ sundayExtensionHours: 1.75 });
    expect(line(r, 'ot-sunday')!.amount).toBe(275.35);
    expect(line(r, 'sunday-extension')!.amount).toBe(round2(1.75 * rate));
    expect(line(r, 'sunday-extension')!.amount).toBe(27.53);
    expect(round2(line(r, 'ot-sunday')!.amount + line(r, 'sunday-extension')!.amount)).toBe(round2(8.75 * rate * 2 + 1.75 * rate));
    expect(round2(line(r, 'ot-sunday')!.amount + line(r, 'sunday-extension')!.amount)).toBe(302.88);
  });

  it('override 1.25 h (7:00) pays 19.67 at 1.0x hourly', () => {
    expect(line(sunOnly({ sundayExtensionHours: 1.25 }), 'sunday-extension')!.amount).toBe(19.67);
  });

  it('override 0 removes the line; Saturday-only month has no Sunday extension line', () => {
    expect(line(sunOnly({ sundayExtensionHours: 0 }), 'sunday-extension')).toBeUndefined();
    expect(line(calculatePay({ ...none, normalShifts: 0, saturdayShifts: 1 }, cfg), 'sunday-extension')).toBeUndefined();
  });

  it('default derivation: 3 Sundays with no override = 2.25 h', () => {
    const ext = line(calculatePay({ ...none, normalShifts: 0, sundayShifts: 3 }, cfg), 'sunday-extension')!;
    expect(ext.quantity).toBe(2.25);
    expect(ext.amount).toBe(round2(2.25 * rate));
  });

  it('public holiday worked gets no extension line', () => {
    expect(line(calculatePay({ ...none, normalShifts: 0, publicHolidayShifts: 1 }, cfg), 'sunday-extension')).toBeUndefined();
  });

  it('calendar 7:30 on one Sunday (log mode): extension 1.75h × normal rate, 8.75h × 2x unchanged', () => {
    const t = summariseEntries(setSundayEnd([], '2026-09-20', '0730'), cycle);
    expect(t.sundayExtensionHours).toBe(1.75);
    const r = calculatePay({ ...t, deductions: cfg.defaultDeductions }, cfg);
    expect(line(r, 'ot-sunday')!.amount).toBe(275.35);
    expect(line(r, 'sunday-extension')!.amount).toBe(round2(1.75 * rate));
    expect(line(r, 'sunday-extension')!.amount).toBe(27.53);
  });

  it('calendar 6:30 on one Sunday: extension 0.75h × normal rate', () => {
    const t = summariseEntries(setSundayEnd([], '2026-09-20', '0630'), cycle);
    const r = calculatePay({ ...t, deductions: cfg.defaultDeductions }, cfg);
    expect(line(r, 'sunday-extension')!.amount).toBe(round2(0.75 * rate));
  });

  it('Sunday extension is part of gross: gross = sum of earnings lines, and exceeds the no-extension gross by its amount', () => {
    const r = sunOnly();
    expect(r.gross).toBe(round2(r.earnings.reduce((s, e) => s + e.amount, 0)));
    const without = sunOnly({ sundayExtensionHours: 0 });
    expect(r.gross).toBe(round2(without.gross + line(r, 'sunday-extension')!.amount));
  });

  it('Saturday and Sunday extensions both apply in one month', () => {
    const r = calculatePay({ ...none, normalShifts: 0, saturdayShifts: 1, sundayShifts: 1 }, cfg);
    expect(line(r, 'saturday-extension')!.amount).toBe(11.8);
    expect(line(r, 'sunday-extension')!.amount).toBe(11.8);
  });
});

describe('Normal shift clock-out extension (1.5x)', () => {
  const rate = 36000 / 2288; // 12 × 3000 ÷ (52 × 44) = 15.7343…
  const tenShifts = (over: Partial<Parameters<typeof calculatePay>[0]> = {}) =>
    calculatePay({ ...none, normalShifts: 10, ...over }, cfg);

  it('extra hours by OT end: 6:30 = 0.75, 6:45 = 1, 7:00 = 1.25, 7:30 = 1.75, 8:00 = 2.25; undefined (no OT) = 0', () => {
    expect(normalExtraHours()).toBe(0);
    expect(normalExtraHours('0630')).toBe(0.75);
    expect(normalExtraHours('0645')).toBe(1);
    expect(normalExtraHours('0700')).toBe(1.25);
    expect(normalExtraHours('0730')).toBe(1.75);
    expect(normalExtraHours('0800')).toBe(2.25);
  });

  it('10 normal shifts at 6:45: 10 h × hourly × 1.5 = 236.01, on its own line, base pay unchanged', () => {
    const r = tenShifts({ normalExtensionHours: 10 });
    expect(line(r, 'normal-extension')).toMatchObject({ label: 'Normal shift extension (1.5x)', quantity: 10, unit: 'hrs' });
    expect(line(r, 'normal-extension')!.rate).toBeCloseTo(rate * 1.5, 10);
    expect(line(r, 'normal-extension')!.amount).toBe(round2(10 * rate * 1.5));
    expect(line(r, 'normal-extension')!.amount).toBe(236.01);
    // Base normal-shift pay is untouched: basic, transport and the flat allowance.
    expect(line(r, 'basic')!.amount).toBe(3000);
    expect(line(r, 'transport')!.amount).toBe(100);
    expect(line(r, 'shift-allowance')!.amount).toBe(150);
  });

  it('10 normal shifts at 7:00: 12.5 h → 295.02; at 7:30: 17.5 h → 413.02', () => {
    expect(line(tenShifts({ normalExtensionHours: 12.5 }), 'normal-extension')!.amount).toBe(295.02);
    expect(line(tenShifts({ normalExtensionHours: 17.5 }), 'normal-extension')!.amount).toBe(413.02);
    expect(line(tenShifts({ normalExtensionHours: 12.5 }), 'normal-extension')!.quantity).toBe(12.5);
    expect(line(tenShifts({ normalExtensionHours: 17.5 }), 'normal-extension')!.quantity).toBe(17.5);
  });

  it('default when the override is missing: 10 normal shifts = 10 h (6:45, 1 h each)', () => {
    const r = calculatePay({ ...none, normalShifts: 10 }, cfg);
    expect(line(r, 'normal-extension')).toEqual(line(tenShifts({ normalExtensionHours: 10 }), 'normal-extension'));
    expect(line(r, 'normal-extension')!.quantity).toBe(10);
  });

  it('line is absent with no normal shifts, or with a zero extension', () => {
    expect(line(calculatePay({ ...none, normalShifts: 0 }, cfg), 'normal-extension')).toBeUndefined();
    expect(line(tenShifts({ normalExtensionHours: 0 }), 'normal-extension')).toBeUndefined();
  });

  it('gross rises by exactly the extension amount; every other line is unchanged', () => {
    const without = tenShifts({ normalExtensionHours: 0 });
    const withExt = tenShifts({ normalExtensionHours: 7.5 });
    expect(round2(withExt.gross - without.gross)).toBe(line(withExt, 'normal-extension')!.amount);
    expect(withExt.earnings.filter((e) => e.key !== 'normal-extension')).toEqual(without.earnings);
  });

  it('is counted in the total OT hours (see totalOtHours below)', () => {
    expect(tenShifts().totalOtHours).toBe(10);
  });
});

describe('Total OT this month (hours only)', () => {
  const allZero = { normalShifts: 0, weekdayOtHours: 0, saturdayShifts: 0, sundayShifts: 0, publicHolidayShifts: 0, deductions: [] };

  it('all-zero month → 0 hrs', () => {
    expect(totalOtHours(allZero, cfg.rules)).toBe(0);
    expect(calculatePay(allZero, cfg).totalOtHours).toBe(0);
  });

  it('weekday OT + normal ext + Sat/Sun/PH with their extensions: 2.5 + 10 + 35 + 1.5 + 0.75 = 49.75', () => {
    // 2.5 weekday OT h; 10 normal shifts × 1 h; (2 Sat + 1 Sun + 1 PH) × 8.75 h; Sat 2 × 0.75 h; Sun 1 × 0.75 h.
    const input = { normalShifts: 10, weekdayOtHours: 2.5, saturdayShifts: 2, sundayShifts: 1, publicHolidayShifts: 1, deductions: [] };
    expect(totalOtHours(input, cfg.rules)).toBe(49.75);
    expect(calculatePay(input, cfg).totalOtHours).toBe(49.75);
    // Weekend: (2+1+1) × 8.75 + 2×0.75 + 1×0.75 = 35 + 1.5 + 0.75 = 37.25
    expect(weekendOtHours(input, cfg.rules)).toBe(37.25);
    expect(round2(input.weekdayOtHours + 10 + weekendOtHours(input, cfg.rules))).toBe(totalOtHours(input, cfg.rules));
    expect(calculatePay(input, cfg).weekendOtHours).toBe(weekendOtHours(input, cfg.rules));
  });

  it('uses the exact extension quantities when overridden: 2.5 + 12.5 + 35 + 2 + 1.75 = 53.75', () => {
    const input = {
      normalShifts: 10, weekdayOtHours: 2.5, saturdayShifts: 2, sundayShifts: 1, publicHolidayShifts: 1,
      normalExtensionHours: 12.5, saturdayExtensionHours: 2, sundayExtensionHours: 1.75, deductions: [],
    };
    expect(totalOtHours(input, cfg.rules)).toBe(53.75);
    // Weekend: 35 + 2 + 1.75 = 38.75; total = 2.5 + 12.5 + 38.75 = 53.75
    expect(weekendOtHours(input, cfg.rules)).toBe(38.75);
    expect(round2(input.weekdayOtHours + 12.5 + weekendOtHours(input, cfg.rules))).toBe(totalOtHours(input, cfg.rules));
    expect(calculatePay(input, cfg).weekendOtHours).toBe(weekendOtHours(input, cfg.rules));
  });

  it('weekendOtHours: all-zero month → 0 hrs, and calculatePay agrees', () => {
    expect(weekendOtHours(allZero, cfg.rules)).toBe(0);
    expect(calculatePay(allZero, cfg).weekendOtHours).toBe(0);
  });

  it('weekendOtHours excludes weekday OT and normal shifts: 22 normal shifts, 3 weekday OT h → 0 weekend h', () => {
    expect(weekendOtHours({ ...none, weekdayOtHours: 3 }, cfg.rules)).toBe(0);
    expect(calculatePay(none, cfg).weekendOtHours).toBe(0);
  });

  it('normal shifts add only their extension, never their base hours: 22 shifts → 22 h', () => {
    expect(calculatePay(none, cfg).totalOtHours).toBe(22);
  });
});
