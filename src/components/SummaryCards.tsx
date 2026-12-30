import { useEffect, useState } from 'react';
import { prefersReducedMotion } from '../hooks/useMotion';
import type { PayResult } from '../types/payroll';
import type { EarnedSoFar } from '../utils/earned';
import { money } from '../utils/format';

const MASK = 'S$ ••••';

/**
 * Amount with a crossfade / blur to a mask when pay figures are hidden. The image label names the
 * figure, so the visible label beside it is hidden from screen readers.
 */
function Amount({ label, value, negative, hidden, className }: { label: string; value: number; negative?: boolean; hidden: boolean; className: string }) {
  // After the fade-out, drop the real figure from the DOM so it can't be read or copied.
  const [gone, setGone] = useState(hidden);
  useEffect(() => {
    if (!hidden) return setGone(false);
    const t = window.setTimeout(() => setGone(true), prefersReducedMotion() ? 0 : 220);
    return () => window.clearTimeout(t);
  }, [hidden]);
  // Money is shown at its exact value on the first render and every change (no count-up tween).
  const text = `${negative ? '−' : ''}${money(value)}`;
  return (
    <span
      className={`inline-grid whitespace-nowrap tabular-nums ${className}`}
      role="img"
      aria-label={`${label} ${hidden ? 'hidden' : `${negative ? 'minus ' : ''}${money(value)}`}`}
    >
      <span aria-hidden className={`col-start-1 row-start-1 transition-[opacity,filter] duration-200 ease-out ${hidden ? 'opacity-0 blur-sm' : 'opacity-100 blur-0'}`}>
        {gone ? MASK : text}
      </span>
      <span aria-hidden className={`col-start-1 row-start-1 text-slate-400 transition-opacity duration-200 ease-out ${hidden ? 'opacity-100' : 'opacity-0'}`}>
        {MASK}
      </span>
    </span>
  );
}

/** Under "Earned so far": the full-cycle net, or a short note once the two are the same. */
function FullTotal({ earned, net, hidden }: { earned: EarnedSoFar; net: number; hidden: boolean }) {
  const { marked, upcoming } = earned;
  return (
    <p className="whitespace-nowrap text-[12px] leading-4 text-slate-500">
      {upcoming === 0 ? (
        marked ? 'All marked shifts are finished' : 'No shifts marked yet'
      ) : (
        <>
          <span aria-hidden>All marked shifts </span>
          <Amount label="All marked shifts" value={net} hidden={hidden} className="font-semibold text-slate-900" />
          {' '}· {upcoming} to come
        </>
      )}
    </p>
  );
}

/**
 * Summary card at the top of the Calculator (and under the opened strip): the net pay large, then
 * gross, CPF and other deductions in one row (beside it on desktop). With `compact` (used by
 * SummaryBar) it is one slim row: payout period, net and (wider screens) gross.
 */
export function SummaryCards({ result, hidden, compact = false, periodLabel, netLabel = 'Net', earned = null }: {
  result: PayResult;
  /** Names the full-cycle net in the compact row, so it can't be read as "Earned so far". */
  netLabel?: string;
  /** "Pick dates" on the Calculator: the card leads with this and the full total sits under it. */
  earned?: EarnedSoFar | null;
  hidden: boolean;
  compact?: boolean;
  /** "November 2026", or null when the payout month isn't valid. */
  periodLabel: string | null;
}) {
  const otherDeductions = result.otherDeductions.reduce((s, d) => s + d.amount, 0);

  if (compact) {
    return (
      <div className="anim-slide-in flex min-w-0 items-center justify-between gap-3">
        <span className="min-w-0 truncate text-[13px] font-semibold text-slate-900">{periodLabel ?? 'Pay period'}</span>
        <dl className="flex shrink-0 items-baseline gap-3 tabular-nums">
          <div className="flex items-baseline gap-1.5">
            <dt className="text-[11px] font-medium text-slate-500">{netLabel}</dt>
            <dd className="text-sm font-bold text-slate-900">{hidden ? MASK : money(result.net)}</dd>
          </div>
          <div className="hidden items-baseline gap-1.5 sm:flex">
            <dt className="text-[11px] font-medium text-slate-500">Gross</dt>
            <dd className="text-sm font-semibold text-slate-700">{hidden ? MASK : money(result.gross)}</dd>
          </div>
        </dl>
      </div>
    );
  }

  const heading = earned ? 'Earned so far' : 'Net pay';
  // The row below describes the full total, which differs from "Earned so far" until all shifts finish.
  const ifAllWorked = earned !== null && earned.upcoming > 0;
  const columns = [
    { label: 'Gross', name: 'Gross pay', value: result.gross, negative: false, hue: 'hue-gross' },
    { label: 'CPF', name: `CPF ${+(result.cpfRate * 100).toFixed(2)}%`, value: result.cpf, negative: true, hue: 'hue-cpf' },
    { label: 'Other', name: 'Other deductions', value: otherDeductions, negative: true, hue: 'hue-deduct' },
  ];

  return (
    <div className="glass anim-fade-up min-w-0 p-3 lg:grid lg:grid-cols-2 lg:items-end lg:gap-6">
      <div className="min-w-0">
        <div className="flex items-baseline justify-between gap-3 text-[12px] leading-4 text-slate-500">
          <span aria-hidden className="font-medium">{heading}</span>
          <span className="truncate font-semibold text-slate-900">{periodLabel ?? 'Pick a valid month'}</span>
        </div>
        <div className="hue-net">
          <Amount label={heading} value={earned ? earned.result.net : result.net} hidden={hidden} className="ink text-[28px] font-bold leading-8 tracking-[-0.02em]" />
        </div>
        {earned && <FullTotal earned={earned} net={result.net} hidden={hidden} />}
      </div>
      <div className="mt-2 min-w-0 border-t border-slate-200 pt-2 lg:mt-0 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
        {ifAllWorked && <p className="text-[11px] font-medium leading-[14px] text-slate-500">If all worked</p>}
        <div className="grid grid-cols-3 gap-2">
          {columns.map((c) => (
            <div key={c.label} className={`min-w-0 ${c.hue}`}>
              <div aria-hidden className="text-[11px] leading-[14px] text-slate-500">{c.label}</div>
              <Amount label={c.name} value={c.value} negative={c.negative} hidden={hidden} className="ink text-[13px] font-semibold leading-[18px]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
