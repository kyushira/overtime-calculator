import { CalendarCheck, Check, Clock, Eraser, Hand, Landmark, Moon, Sun, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { pop } from '../hooks/useMotion';
import type { DayKind, DayStatus, DayTotals, NormalEnd, OtEntry, PayCycle, SaturdayEnd } from '../types/payroll';
import { dayKind, formatDate, isInOtCycle, parseIsoDate, toIsoDate } from '../utils/cycle';
import {
  applyHoldOption,
  clearCycle,
  cycleDays,
  holdOptionAllowed,
  markAllWorked,
  paidStatus,
  setDayStatus,
  setNormalEnd,
  setPublicHolidayEnd,
  setSaturdayEnd,
  setSundayEnd,
  tapDay,
  type HoldOption,
  type OtHours,
} from '../utils/dayLog';
import { money, num } from '../utils/format';
import { normalExtraHours, publicHolidayExtraHours, saturdayExtraHours, sundayExtraHours } from '../utils/payroll';
import { EDGE, menuPlacement, type Placement, type Rect } from './glass/menuPlacement';

interface Props {
  cycle: PayCycle;
  entries: OtEntry[];
  onChange: (entries: OtEntry[]) => void;
  otHours: OtHours;
  /** Counts only; the extensions are not shown on the calendar. */
  totals: Omit<DayTotals, 'saturdayExtensionHours' | 'sundayExtensionHours' | 'normalExtensionHours' | 'publicHolidayExtensionHours'>;
  shiftAllowancePerShift: number;
  totalOtHours: number;
  /** Weekend OT this month in hours (Sat / Sun / PH shifts plus Sat / Sun extensions). */
  weekendOtHours: number;
}

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Hold this long to open the day's option menu. */
export const LONG_PRESS_MS = 450;
/** Moving the finger further than this (px) cancels the hold (it's a scroll). */
const MOVE_TOLERANCE = 10;

/** Colour per calendar state. Shared by the day buttons and the legend. */
// v6 calendar (spec section 4): OT cells are a 16% wash of the meaning-map hue (weekday indigo,
// Saturday amber, Sunday + PH pink; a plain worked weekday is green). Wash, ink and surface live in
// glass-pay.css (.day-worked, .day-ot-*).
function dayStyle(kind: DayKind, status: DayStatus | undefined, end?: ClockOut) {
  if (!status) return kind === 'weekday' ? 'text-slate-700 ring-1 ring-slate-200 hover:ring-slate-300' : 'text-slate-400 ring-1 ring-slate-200 hover:ring-slate-300';
  if (status === 'ph' || kind === 'sunday') return 'day-ot-sun';
  if (kind === 'saturday') return 'day-ot-sat';
  // A weekday finish time is paid OT, so it looks like +1h.
  if (status === 'ot' || status === 'otLong' || end) return 'day-ot-wk';
  return 'day-worked';
}

/** 1 → "1", 1.25 → "1¼", 1.5 → "1½", 0.75 → "¾". */
export function fmtHours(h: number) {
  const whole = Math.floor(h);
  const frac = Math.round((h - whole) * 100);
  const f = frac === 25 ? '¼' : frac === 50 ? '½' : frac === 75 ? '¾' : '';
  if (frac && !f) return num(h);
  return `${whole || (f ? '' : '0')}${f}`;
}

/** A clock-out time: weekend (6:30 default) or weekday (6:45 default). */
type ClockOut = SaturdayEnd | NormalEnd;
/** Clock-out labels: full (toast / aria) and short (day cell). */
const CLOCK_OUT_LABEL: Record<ClockOut, string> = { '0630': '6:30 AM', '0645': '6:45 AM', '0700': '7:00 AM', '0730': '7:30 AM', '0800': '8:00 AM' };
const CLOCK_OUT_SHORT: Record<ClockOut, string> = { '0630': '6:30', '0645': '6:45', '0700': '7:00', '0730': '7:30', '0800': '8:00' };
const CLOCK_OUTS: SaturdayEnd[] = ['0630', '0700', '0730'];
const NORMAL_CLOCK_OUTS: NormalEnd[] = ['0630', '0645', '0700', '0730', '0800'];
/** What a hold-menu pick can be. 'noOt' = weekday or PH shift ending 5:45 (clears the end time). */
type MenuChoice = HoldOption | ClockOut | 'noOt' | 'clear';

/** A worked day's clock-out, read from the field that matches its state and kind. */
const clockOutOf = (e: OtEntry | undefined, kind: DayKind): ClockOut | undefined =>
  e?.status === 'ph' ? e.phEnd : kind === 'sunday' ? e?.sundayEnd : kind === 'saturday' ? e?.saturdayEnd : kind === 'weekday' ? e?.normalEnd : undefined;

function stateLabel(kind: DayKind, status: DayStatus | undefined, h: OtHours, end?: ClockOut) {
  if (!status) return 'off';
  if (status === 'ph') return end ? `public holiday worked · until ${CLOCK_OUT_LABEL[end]}` : 'public holiday worked';
  if (kind === 'sunday') return `Sunday OT · ${CLOCK_OUT_LABEL[end ?? '0630']}`;
  if (kind === 'saturday') return `Saturday OT · ${CLOCK_OUT_LABEL[end ?? '0630']}`;
  if (status === 'ot') return `worked + ${num(h.short)} hr OT`;
  if (status === 'otLong') return `worked + ${num(h.long)} hr OT`;
  return end ? `worked · OT until ${CLOCK_OUT_LABEL[end]}` : 'worked';
}

/** Short toast text for a state change. */
function changeLabel(status: DayStatus | undefined, kind: DayKind, h: OtHours, end?: ClockOut) {
  if (!status) return 'Off';
  if (status === 'ph') return end ? `Public holiday · ${CLOCK_OUT_LABEL[end]}` : 'Public holiday';
  if (status === 'otLong') return `+${fmtHours(h.long)} hr OT`;
  return stateLabel(kind, status, h, end);
}

const shortDate = (d: Date) => d.toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');

/** The hour badge under a day number: PH, OT hours, a clock-out time, or the month (or nothing). */
function badgeText(kind: DayKind, status: DayStatus | undefined, end: ClockOut | undefined, h: OtHours, month?: string) {
  return status === 'ph' ? (end ? `PH ${CLOCK_OUT_SHORT[end]}` : 'PH')
    : kind === 'weekday' && status === 'ot' ? `+${fmtHours(h.short)}h`
    : kind === 'weekday' && status === 'otLong' ? `+${fmtHours(h.long)}`
    : (kind === 'saturday' || kind === 'sunday') && status === 'worked' ? CLOCK_OUT_SHORT[end ?? '0630']
    : kind === 'weekday' && status === 'worked' && end ? CLOCK_OUT_SHORT[end]
    : month ?? '\u00a0';
}

/** Badge ink of a worked day, matching the washes in glass-pay.css (none for off days). */
function badgeInk(kind: DayKind, status: DayStatus | undefined, end?: ClockOut): string | undefined {
  if (!status) return undefined;
  if (status === 'ph' || kind === 'sunday') return 'var(--c-sun)';
  if (kind === 'saturday') return 'var(--c-sat)';
  if (status === 'ot' || status === 'otLong' || end) return 'var(--c-weekday)';
  return 'var(--good)';
}

/** The day whose hold menu is open. Its rects are read from the DOM when the menu opens. */
interface Menu {
  iso: string;
}

/**
 * Calendar of the OT cycle (e.g. 14 Sep → 13 Oct).
 * Tap: weekday off → worked → +short OT → off; Sat / Sun off ↔ worked.
 * Hold (~450ms): a small menu above the day with "+1¼ hr OT" (weekdays) and
 * "Public holiday (2x)". All totals are derived from the calendar. Entries are
 * stored globally, so dates from other cycles count towards their own month.
 */
export function OtLog({ cycle, entries, onChange, otHours, totals, shiftAllowancePerShift, totalOtHours, weekendOtHours }: Props) {
  const byDate = new Map(entries.map((e) => [e.date, e]));
  const days = cycleDays(cycle);
  const leadingBlanks = (days[0].getDay() + 6) % 7; // Monday-first grid

  const outside = entries.filter((e) => {
    const d = parseIsoDate(e.date);
    return !(d && isInOtCycle(d, cycle));
  }).length;
  const shifts = totals.normalShifts + totals.saturdayShifts + totals.sundayShifts + totals.publicHolidayShifts;

  /* ---------------- hold detection ---------------- */
  const press = useRef<{ iso: string; x: number; y: number; timer: number } | null>(null);
  const longPressed = useRef<string | null>(null);
  const [pressing, setPressing] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);

  const cancelPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
    setPressing(null);
  };

  const startPress = (ev: React.PointerEvent<HTMLButtonElement>, iso: string) => {
    if (ev.button !== 0) return;
    cancelPress();
    longPressed.current = null;
    const el = ev.currentTarget;
    setPressing(iso);
    const timer = window.setTimeout(() => {
      press.current = null;
      setPressing(null);
      longPressed.current = iso;
      pop(el);
      try {
        navigator.vibrate?.(15);
      } catch {
        /* not supported */
      }
      setMenu({ iso });
    }, LONG_PRESS_MS);
    press.current = { iso, x: ev.clientX, y: ev.clientY, timer };
  };

  const movePress = (ev: React.PointerEvent) => {
    const p = press.current;
    if (p && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > MOVE_TOLERANCE) cancelPress();
  };

  useEffect(() => () => cancelPress(), []);

  /* ---------------- toast ---------------- */
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 1600);
    return () => window.clearTimeout(t);
  }, [toast]);

  /* ---------------- menu actions ---------------- */
  const choose = (iso: string, option: MenuChoice) => {
    const d = parseIsoDate(iso)!;
    const kind = dayKind(d);
    // Clock-out picks arrive only from the menu rows of this day's kind, so the casts are safe.
    const next =
      option === 'clear' ? setDayStatus(entries, iso, undefined)
      : option === 'otLong' || option === 'ph' ? applyHoldOption(entries, iso, option)
      : entries.find((e) => e.date === iso)?.status === 'ph' ? setPublicHolidayEnd(entries, iso, option === 'noOt' ? undefined : (option as SaturdayEnd))
      : kind === 'weekday' ? setNormalEnd(entries, iso, option === 'noOt' ? undefined : (option as NormalEnd))
      : kind === 'sunday' ? setSundayEnd(entries, iso, option as SaturdayEnd)
      : setSaturdayEnd(entries, iso, option as SaturdayEnd);
    setMenu(null);
    onChange(next);
    const hit = next.find((e) => e.date === iso);
    setToast({ text: `${shortDate(d)} → ${changeLabel(paidStatus(hit, kind), kind, otHours, clockOutOf(hit, kind))}`, id: Date.now() });
    requestAnimationFrame(() => pop(document.querySelector(`[data-date="${iso}"]`)));
  };

  const chip = 'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition duration-150 ease-out active:scale-[0.96]';
  const ic = { size: 14, strokeWidth: 1.5, 'aria-hidden': true } as const;

  // Each swatch uses the same class as its day cells, so the colours can't drift apart.
  const legend: { cls: string; label: string; mark?: string }[] = [
    { cls: dayStyle('weekday', undefined), label: 'Off' },
    { cls: dayStyle('weekday', 'worked'), label: 'Worked' },
    { cls: dayStyle('weekday', 'ot'), label: `+${fmtHours(otHours.short)}h OT` },
    { cls: dayStyle('weekday', 'otLong'), label: `+${fmtHours(otHours.long)}h OT` },
    { cls: dayStyle('saturday', 'worked'), label: 'Sat' },
    { cls: dayStyle('sunday', 'worked'), label: 'Sun' },
    { cls: dayStyle('weekday', 'ph'), label: 'Public holiday', mark: 'PH' },
  ];

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">
        Tap a weekday: off → worked → +{fmtHours(otHours.short)}h OT → off. Sat/Sun: off ↔ OT shift.
      </p>

      <ul className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-slate-600" aria-label="Calendar legend">
        {legend.map((l) => (
          <li key={l.label} className="pay-legend-item flex items-center gap-1.5">
            <span className={`inline-flex size-3.5 items-center justify-center rounded-[4px] text-[6px] font-bold day-swatch ${l.cls}`} aria-hidden>{l.mark}</span>
            {l.label}
          </li>
        ))}
      </ul>
      <p className="flex items-center gap-1.5 text-xs font-medium text-accent">
        <Hand size={13} strokeWidth={1.75} aria-hidden /> Hold a day for +{fmtHours(otHours.long)} hr OT or public holiday
      </p>

      <div className="relative">
        {toast && (
          <div key={toast.id} role="status" className="anim-toast pointer-events-none absolute inset-x-0 -top-1 z-10 flex justify-center">
            <span className="rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-on-ink shadow-[var(--shadow-lift)]">{toast.text}</span>
          </div>
        )}
        <div className="grid grid-cols-7 gap-1 text-center">
          {DOW.map((d) => <div key={d} className="pb-0.5 text-[10px] font-medium uppercase tracking-[0.06em] text-slate-400">{d}</div>)}
          {Array.from({ length: leadingBlanks }, (_, i) => <div key={`b${i}`} />)}
          {days.map((d) => {
            const iso = toIsoDate(d);
            const kind = dayKind(d);
            const status = paidStatus(byDate.get(iso), kind);
            const end = clockOutOf(byDate.get(iso), kind);
            const showMonth = d.getDate() === 1 || d.getTime() === cycle.otStart.getTime();
            const sub = badgeText(kind, status, end, otHours, showMonth ? d.toLocaleString('en', { month: 'short' }) : undefined);
            const label = `${formatDate(d)}: ${stateLabel(kind, status, otHours, end)}`;
            const isPressing = pressing === iso;
            const isOpen = menu?.iso === iso;
            return (
              <button
                key={iso}
                type="button"
                data-date={iso}
                data-state={status ?? 'off'}
                aria-label={label}
                aria-haspopup="menu"
                aria-expanded={isOpen}
                title={label}
                onPointerDown={(ev) => startPress(ev, iso)}
                onPointerMove={movePress}
                onPointerUp={cancelPress}
                onPointerCancel={cancelPress}
                onPointerLeave={cancelPress}
                onContextMenu={(ev) => ev.preventDefault()}
                onClick={(ev) => {
                  // A hold already handled this day; swallow the click that follows it.
                  if (longPressed.current === iso) {
                    longPressed.current = null;
                    return;
                  }
                  pop(ev.currentTarget);
                  onChange(tapDay(entries, iso));
                }}
                style={{ WebkitTouchCallout: 'none', touchAction: 'manipulation' }}
                className={`day-cell relative min-h-11 min-w-0 select-none rounded-lg py-1 text-sm font-semibold leading-tight transition-[background-color,color,box-shadow] duration-200 ease-out [-webkit-user-select:none] ${dayStyle(kind, status, end)} ${isOpen ? 'z-10' : ''}`}
              >
                {d.getDate()}
                <span className={`day-badge block whitespace-nowrap text-[11px] font-semibold leading-none ${status === 'ph' ? (end ? 'day-badge--tight' : 'tracking-wide') : ''}`}>{sub}</span>
                {isPressing && (
                  <>
                    {/* Press-progress ring: grows beyond the cell so it shows around the thumb. */}
                    <span aria-hidden className="hold-ring pointer-events-none absolute -inset-2 rounded-xl border-2 border-accent" />
                    {/* Floating cue above the finger. */}
                    <span aria-hidden className="pointer-events-none absolute -top-9 left-1/2 z-20 -translate-x-1/2">
                      <span className="hold-label block whitespace-nowrap rounded-full bg-ink px-2 py-1 text-[10px] font-medium text-on-ink">Hold…</span>
                    </span>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onChange(markAllWorked(entries, cycle, 'weekday'))} className={`${chip} border-good/25 bg-good-bg text-good hover:border-good/50`}><CalendarCheck {...ic} />All weekdays worked</button>
        <button type="button" onClick={() => onChange(markAllWorked(entries, cycle, 'sunday'))} className={`${chip} border-sun/25 bg-sun-bg text-sun hover:border-sun/50`}><Moon {...ic} />All Sundays</button>
        <button type="button" onClick={() => onChange(markAllWorked(entries, cycle, 'saturday'))} className={`${chip} border-sat/25 bg-sat-bg text-sat hover:border-sat/50`}><Sun {...ic} />All Saturdays</button>
        <button type="button" onClick={() => onChange(clearCycle(entries, cycle))} className={`${chip} border-slate-200 bg-surface text-slate-600 hover:bg-slate-50`}><Eraser {...ic} />Clear cycle</button>
      </div>

      <div className="glass-inset p-3.5 text-sm">
        <dl className="grid grid-cols-3 gap-x-4 gap-y-2 sm:grid-cols-5">
          <div><dt className="text-xs text-slate-500">Normal shifts</dt><dd className="text-lg font-bold tabular-nums text-good">{totals.normalShifts}</dd></div>
          <div><dt className="text-xs text-slate-500">Weekday OT</dt><dd className="text-lg font-bold tabular-nums text-accent">{num(totals.weekdayOtHours)} <span className="text-xs font-medium">hrs</span></dd></div>
          <div><dt className="text-xs text-slate-500">Saturdays</dt><dd className="text-lg font-bold tabular-nums text-sat">{totals.saturdayShifts}</dd></div>
          <div><dt className="text-xs text-slate-500">Sundays</dt><dd className="text-lg font-bold tabular-nums text-sun">{totals.sundayShifts}</dd></div>
          <div><dt className="text-xs text-slate-500">Public holidays</dt><dd className="text-lg font-bold tabular-nums text-ph">{totals.publicHolidayShifts}</dd></div>
        </dl>
        <p className="mt-2 text-sm text-slate-700">
          Weekend OT <strong className="tabular-nums text-slate-900">{weekendOtHours.toFixed(2)} hrs</strong>
        </p>
        <p className="mt-2 text-sm text-slate-700">
          Total OT this month <strong className="tabular-nums text-accent">{totalOtHours.toFixed(2)} hrs</strong>
        </p>
        <p className="mt-2 text-xs text-slate-600">
          Shift allowance: {shifts} shifts × {money(shiftAllowancePerShift)} = <strong>{money(shifts * shiftAllowancePerShift)}</strong>
        </p>
        {outside > 0 && <p className="mt-2 text-xs text-slate-500">{outside} saved date(s) fall outside this OT cycle and count towards other months.</p>}
        <p className="mt-2 text-xs text-slate-500">
          Assumption: normal shifts are counted over the same OT cycle ({formatDate(cycle.otStart, false)} – {formatDate(cycle.otEnd, false)}),
          so the shift allowance on payday covers shifts worked in this window. A public holiday is paid like a Sunday and isn't a normal shift.
        </p>
      </div>

      {menu && (() => {
        const md = parseIsoDate(menu.iso)!;
        const mKind = dayKind(md);
        const mStatus = paidStatus(byDate.get(menu.iso), mKind);
        const mEnd = clockOutOf(byDate.get(menu.iso), mKind);
        const mShowMonth = md.getDate() === 1 || md.getTime() === cycle.otStart.getTime();
        const held: HeldCell = {
          day: md.getDate(),
          sub: badgeText(mKind, mStatus, mEnd, otHours, mShowMonth ? md.toLocaleString('en', { month: 'short' }) : undefined),
          cls: mStatus ? dayStyle(mKind, mStatus, mEnd) : '',
          ink: badgeInk(mKind, mStatus, mEnd),
          tight: mStatus === 'ph' && mEnd !== undefined,
        };
        return (
          <HoldMenu
            menu={menu}
            held={held}
            status={mStatus}
            clockOut={mEnd}
            otHours={otHours}
            onChoose={(opt) => choose(menu.iso, opt)}
            onClose={closeMenu}
          />
        );
      })()}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Hold menu (spec 4.2): scrim, re-drawn held cell and menu on <body> */
/* ------------------------------------------------------------------ */

/** What the re-drawn held cell shows: the same day number and hour badge as the grid cell. */
interface HeldCell {
  day: number;
  sub: string;
  ink?: string;
  /** The grid cell's colour class ('' for an off day). */
  cls: string;
  /** Long badge ("PH 7:00"), drawn smaller. */
  tight?: boolean;
}

function HoldMenu({ menu, held, status, clockOut, otHours, onChoose, onClose }: {
  menu: Menu;
  held: HeldCell;
  status: DayStatus | undefined;
  clockOut: ClockOut | undefined;
  otHours: OtHours;
  onChoose: (o: MenuChoice) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [tick, setTick] = useState(0);
  const [geo, setGeo] = useState<{ cell: Rect; pos: Placement } | null>(null);
  const d = parseIsoDate(menu.iso)!;
  const kind = dayKind(d);

  // Spec 4.2 geometry, read from the live DOM on open and again on resize. The calendar row is the
  // held cell's own top/bottom (cells share a grid row); the card is its closest .glass ancestor.
  // Portaled to <body>, so every rect here is viewport coordinates.
  useLayoutEffect(() => {
    const el = ref.current;
    const cellEl = document.querySelector<HTMLElement>(`[data-date="${menu.iso}"]`);
    if (!el || !cellEl) return;
    const cell = cellEl.getBoundingClientRect();
    const card = (cellEl.closest('.glass') ?? cellEl).getBoundingClientRect();
    // Width is set before measuring, so the height is taken at the width it will render at.
    el.style.width = `${card.width - 2 * EDGE}px`;
    const { height } = el.getBoundingClientRect();
    const pos = menuPlacement({
      cell,
      row: { top: cell.top, bottom: cell.bottom },
      card: { left: card.left, width: card.width },
      viewport: { width: document.documentElement.clientWidth, height: window.innerHeight },
      menuHeight: height,
    });
    setGeo({ cell, pos });
  }, [menu.iso, tick]);

  // Recompute on resize (scroll already closes the menu).
  useEffect(() => {
    const onResize = () => setTick((t) => t + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Close on outside tap, Escape or scroll.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const onScroll = () => onClose();
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    ref.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [onClose]);

  const longOk = holdOptionAllowed(kind, 'otLong');

  // Row look (44px min, 11/12 padding, r12, 15/22, selected tint, press) lives in glass-pay.css (.pay-hold-*).
  const opt = 'pay-hold-row flex min-h-11 w-full items-center gap-3 text-left transition duration-150 ease-out active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45';

  // Clock-out rows: weekdays (no end = shift ends 5:45 with no OT; each end is OT at 1.5x, no default)
  // or Sat/Sun (6:30 default at normal rate).
  // A public holiday, on any day of the week, has its own rows: no finish time (default) or Sunday's extra hours.
  const onPh = status === 'ph';
  const onWeekday = kind === 'weekday' && !onPh;
  const defaultEnd: ClockOut | undefined = onWeekday || onPh ? undefined : '0630';
  const clockRows: { end: ClockOut; extra: number }[] =
    onPh ? CLOCK_OUTS.map((end) => ({ end, extra: publicHolidayExtraHours(end) }))
    : kind === 'weekday' ? NORMAL_CLOCK_OUTS.map((end) => ({ end, extra: normalExtraHours(end) }))
    : kind === 'sunday' ? CLOCK_OUTS.map((end) => ({ end, extra: sundayExtraHours(end) }))
    : kind === 'saturday' ? CLOCK_OUTS.map((end) => ({ end, extra: saturdayExtraHours(end) }))
    : [];
  // Off days carry no clock-out. 'No OT' is active only when neither an OT state nor a finish time is paid.
  const onShift = status !== undefined && (onPh || status === 'worked' || status === 'ot' || status === 'otLong');
  const noOtActive = (onPh || status === 'worked') && clockOut === undefined;
  const clockTone = onWeekday ? 'bg-accent-bg text-accent' : 'bg-sat-bg text-sat';

  const heldStyle = (geo ? {
    top: geo.cell.top,
    left: geo.cell.left,
    width: geo.cell.width,
    height: geo.cell.height,
    ...(held.ink ? { '--ink': held.ink } : {}),
  } : undefined) as CSSProperties | undefined;

  const menuStyle = {
    left: geo?.pos.left ?? 0,
    top: geo?.pos.top ?? 0,
    '--caret-x': `${geo?.pos.caretX ?? 0}px`,
    transformOrigin: geo ? `${geo.pos.caretX}px ${geo.pos.flip ? 'bottom' : 'top'}` : undefined,
  } as CSSProperties;

  // Portaled to <body> (never inside the card, so nothing it sits in is filtered or animated), with a
  // scrim beneath it (z 50). The held cell is re-drawn above the scrim (z 51, not interactive).
  // The scrim is decorative; outside taps are handled by the document listener.
  return createPortal(
    <>
      <div aria-hidden className="pay-hold-scrim" />
      {heldStyle && (
        <div aria-hidden className={`pay-hold-cell ${held.cls}`} style={heldStyle}>
          {held.day}
          <span className={`day-badge whitespace-nowrap ${held.tight ? 'day-badge--tight' : ''}`}>{held.sub}</span>
        </div>
      )}
      <div
        ref={ref}
        role="menu"
        aria-label={`Options for ${formatDate(d)}`}
        data-hold-menu
        className={`pay-hold-menu ${geo ? 'anim-menu-in' : 'invisible'} ${geo?.pos.flip ? 'pay-hold-menu--flip' : ''}`}
        style={menuStyle}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="flex items-center justify-between px-2 pt-1 pb-1.5">
          <span className="pay-hold-title">{shortDate(d)}</span>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-md opacity-70 hover:opacity-100">
            <X size={14} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
        <button
          type="button"
          role="menuitemradio"
          aria-checked={status === 'otLong'}
          disabled={!longOk}
          onClick={() => onChoose('otLong')}
          className={opt}
        >
          <span className="flex size-7 items-center justify-center rounded-md bg-accent-bg text-accent"><Clock size={16} strokeWidth={1.75} aria-hidden /></span>
          <span className="flex-1">
            +{fmtHours(otHours.long)} hr OT
            <span className="pay-hold-sub">
              {longOk ? (status === 'otLong' ? 'Active · tap to clear' : 'Worked + long OT') : 'Weekdays only'}
            </span>
          </span>
          <span className="pay-hold-value tabular-nums">+{otHours.long.toFixed(2)}h</span>
          {status === 'otLong' && <Check size={16} strokeWidth={2} aria-hidden className="pay-hold-check" />}
        </button>
        {(onWeekday || onPh) && (
          <button
            type="button"
            role="menuitemradio"
            aria-checked={noOtActive}
            onClick={() => onChoose('noOt')}
            className={`${opt} mt-1`}
          >
            <span className="flex size-7 items-center justify-center rounded-md bg-accent-bg text-accent"><Clock size={16} strokeWidth={1.75} aria-hidden /></span>
            <span className="flex-1">
              {onPh ? 'No extra hours · ends 5:45' : 'No OT · ends 5:45'}
              <span className="pay-hold-sub">{noOtActive ? 'Active' : onPh ? 'Public holiday shift only' : 'Normal shift only'}</span>
            </span>
            {noOtActive && <Check size={16} strokeWidth={2} aria-hidden className="pay-hold-check" />}
          </button>
        )}
        {(onWeekday || onPh) && <div aria-hidden className="pay-hold-divider" />}
        {clockRows.map(({ end, extra }) => {
          const active = onShift && (clockOut ?? defaultEnd) === end;
          return (
            <button
              key={end}
              type="button"
              role="menuitemradio"
              aria-checked={active}
              onClick={() => onChoose(end)}
              className={`${opt} mt-1`}
            >
              <span className={`flex size-7 items-center justify-center rounded-md ${clockTone}`}><Clock size={16} strokeWidth={1.75} aria-hidden /></span>
              <span className="flex-1">
                {onWeekday ? `OT until ${CLOCK_OUT_LABEL[end]}` : `Clock out ${CLOCK_OUT_LABEL[end]}`}
                <span className="pay-hold-sub">
                  {active ? 'Active' : `${end === defaultEnd ? 'Default · ' : ''}+${fmtHours(extra)} hr ${onWeekday ? 'at 1.5x' : 'at normal rate'}`}
                </span>
              </span>
              <span className="pay-hold-value tabular-nums">+{extra.toFixed(2)}h</span>
              {active && <Check size={16} strokeWidth={2} aria-hidden className="pay-hold-check" />}
            </button>
          );
        })}
        <button
          type="button"
          role="menuitemradio"
          aria-checked={status === 'ph'}
          onClick={() => onChoose('ph')}
          className={`${opt} mt-1`}
        >
          <span className="flex size-7 items-center justify-center rounded-md bg-ph-bg text-ph"><Landmark size={16} strokeWidth={1.75} aria-hidden /></span>
          <span className="flex-1">
            Public holiday (2x)
            <span className="pay-hold-sub">{status === 'ph' ? 'Active · tap to clear' : 'Paid like a Sunday'}</span>
          </span>
          {status === 'ph' && <Check size={16} strokeWidth={2} aria-hidden className="pay-hold-check" />}
        </button>
        {status && (
          <button
            type="button"
            role="menuitem"
            onClick={() => onChoose('clear')}
            className="mt-1 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          >
            <Eraser size={13} strokeWidth={1.75} aria-hidden /> Clear day
          </button>
        )}
        {onWeekday && <p className="pay-hold-foot">Weekday OT paid at 1.5×</p>}
      </div>
    </>,
    document.body,
  );
}
