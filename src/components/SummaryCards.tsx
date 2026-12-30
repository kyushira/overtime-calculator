import { Fragment, useEffect, useState, type CSSProperties } from 'react';
import { prefersReducedMotion } from '../hooks/useMotion';
import type { PayResult } from '../types/payroll';
import type { EarnedSoFar } from '../utils/earned';
import { money } from '../utils/format';

interface Tile {
  key: string;
  label: string;
  value: number;
  negative?: boolean;
  sub: string;
  /** Sub-line contains a money figure (masked when hidden). */
  subMoney?: boolean;
  fill: string;
  hero?: boolean;
}

const MASK = 'S$ ••••';

/** Value with a crossfade / blur to a mask when pay figures are hidden. The image label names the tile too. */
function TileValue({ label, value, negative, hidden, hero }: { label: string; value: number; negative?: boolean; hidden: boolean; hero?: boolean }) {
  // Money is shown at its exact value on the first render and every change (no count-up tween).
  const v = value;
  // After the fade-out, drop the real figure from the DOM so it can't be read or copied.
  const [gone, setGone] = useState(hidden);
  useEffect(() => {
    if (!hidden) return setGone(false);
    const t = window.setTimeout(() => setGone(true), prefersReducedMotion() ? 0 : 220);
    return () => window.clearTimeout(t);
  }, [hidden]);
  // Sizes keep "S$ 12,345.67" inside a half-width tile at 390px (2×2 grid).
  return (
    <div
      className={`ink grid tabular-nums tracking-[-0.02em] ${hero ? 'text-[40px] leading-[46px] font-bold' : 'text-[20px] leading-7 font-bold sm:text-[22px]'}`}
      role="img"
      aria-label={`${label} ${hidden ? 'hidden' : `${negative ? 'minus ' : ''}${money(value)}`}`}
    >
      <span aria-hidden className={`col-start-1 row-start-1 truncate transition-[opacity,filter] duration-200 ease-out ${hidden ? 'opacity-0 blur-sm' : 'opacity-100 blur-0'}`}>
        {gone ? MASK : negative ? `−${money(v)}` : money(v)}
      </span>
      <span aria-hidden className={`col-start-1 row-start-1 truncate text-slate-400 transition-opacity duration-200 ease-out ${hidden ? 'opacity-100' : 'opacity-0'}`}>
        {MASK}
      </span>
    </div>
  );
}

/** Under "Earned so far": the full-cycle net, or a short note once the two are the same. */
function FullTotal({ earned, net, hidden }: { earned: EarnedSoFar; net: number; hidden: boolean }) {
  const { marked, upcoming } = earned;
  if (upcoming === 0) {
    return <p className="mt-1 text-[12px] leading-4 text-slate-500">{marked ? 'All marked shifts are finished' : 'No shifts marked yet'}</p>;
  }
  return (
    <div className="mt-2 border-t border-slate-200 pt-2">
      <div className="text-[12px] font-medium text-slate-500">If you work all marked shifts</div>
      <TileValue label="If you work all marked shifts" value={net} hidden={hidden} />
      <p className="text-[12px] leading-4 text-slate-500">{upcoming} {upcoming === 1 ? 'shift' : 'shifts'} still to come</p>
    </div>
  );
}

/**
 * Headline KPI tiles at the top of the Calculator (and under the opened strip). Tinted fills, no border:
 * gross blue, CPF lavender, other deductions peach, net (hero) mint.
 * 2×2 on phones and tablets, 4 across on desktop. With `compact` (used by SummaryBar)
 * it is one slim row: payout period, net and (wider screens) gross.
 */
export function SummaryCards({ result, hidden, compact = false, periodLabel, netLabel = 'Net', earned = null }: {
  result: PayResult;
  /** Names the full-cycle net in the compact row, so it can't be read as "Earned so far". */
  netLabel?: string;
  /** "Pick dates" on the Calculator: the hero leads with this and the full total sits under it. */
  earned?: EarnedSoFar | null;
  hidden: boolean;
  compact?: boolean;
  /** "November 2026", or null when the payout month isn't valid. */
  periodLabel: string | null;
}) {
  const otherDeductions = result.otherDeductions.reduce((s, d) => s + d.amount, 0);
  const ot = result.earnings.filter((e) => e.key.startsWith('ot-')).reduce((s, e) => s + e.amount, 0);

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

  // v6 summary tiles (spec §4): card recipe + 12% hue wash; the VALUE carries the bright hue.
  // Net is the hero: full width on top. Order and amounts are otherwise unchanged.
  const tiles: Tile[] = [
    { key: 'net', label: earned ? 'Earned so far' : 'Net pay', value: earned ? earned.result.net : result.net, sub: earned ? 'take-home from finished shifts' : 'take-home', fill: 'glass wash hue-net', hero: true },
    { key: 'gross', label: 'Gross pay', value: result.gross, sub: `OT ${money(ot)}`, subMoney: true, fill: 'glass wash hue-gross' },
    { key: 'cpf', label: `CPF ${+(result.cpfRate * 100).toFixed(2)}%`, value: result.cpf, negative: true, sub: 'of gross, rounded down', fill: 'glass wash hue-cpf' },
    { key: 'other', label: 'Other deductions', value: otherDeductions, negative: true, sub: `${result.otherDeductions.length} item(s)`, fill: 'glass wash hue-deduct' },
  ];

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13px] text-slate-500">
        <p>
          Payout <span className="font-semibold text-slate-900">{periodLabel ?? 'pick a valid month'}</span>
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        {tiles.map((t, i) => (
          <Fragment key={t.key}>
          {/* While shifts are still to come, say which total the tiles below belong to. */}
          {i === 1 && earned && earned.upcoming > 0 && (
            <p className="col-span-2 mt-1 text-[12px] font-medium text-slate-500 lg:col-span-4">Below: if you work all marked shifts</p>
          )}
          <div
            style={{ '--i': i } as CSSProperties}
            className={`anim-fade-up pay-tile relative min-w-0 overflow-hidden ${t.hero ? 'col-span-2 lg:col-span-4' : t.key === 'other' ? 'col-span-2 lg:col-span-1' : ''} ${t.fill}`}
          >
            <div className="relative">
              <div className="truncate text-[12px] font-medium text-slate-500 lg:text-[13px] sm:text-[13px]">{t.label}</div>
              <TileValue label={t.label} value={t.value} negative={t.negative} hidden={hidden} hero={t.hero} />
              <div className="mt-1.5 hidden text-[12px] leading-4 text-slate-500 sm:block">
                <span>{hidden && t.subMoney ? 'OT ••••' : t.sub}</span>
              </div>
              {t.hero && earned && <FullTotal earned={earned} net={result.net} hidden={hidden} />}
            </div>
          </div>
          </Fragment>
        ))}
      </div>
    </div>
  );
}
