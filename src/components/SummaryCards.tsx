import { useEffect, useState, type CSSProperties } from 'react';
import { prefersReducedMotion } from '../hooks/useMotion';
import type { PayResult } from '../types/payroll';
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
  /** Dark-theme glow for the tile (no-op in light). */
  glow: string;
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
      className={`grid tabular-nums tracking-[-0.02em] text-slate-900 ${hero ? 'text-[34px] leading-10 font-bold' : 'text-[20px] leading-7 font-bold sm:text-[22px]'}`}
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

/**
 * Headline KPI tiles, pinned at the top of every tab. Tinted fills, no border:
 * gross blue, CPF lavender, other deductions peach, net (hero) mint.
 * 2×2 on phones and tablets, 4 across on desktop. When `compact` (page scrolled),
 * collapses to one slim row: payout period, net and (wider screens) gross.
 */
export function SummaryCards({ result, hidden, compact = false, periodLabel }: {
  result: PayResult;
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
            <dt className="text-[11px] font-medium text-slate-500">Net</dt>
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

  // Liquid Glass tiles (spec §4 "Pay summary tiles"): each its own .glass with a hue tint and glow.
  // Net is the hero: full width on top. Order and amounts are otherwise unchanged.
  const tiles: Tile[] = [
    { key: 'net', label: 'Net pay', value: result.net, sub: 'take-home', fill: 'glass glass-tint-mint', glow: '', hero: true },
    { key: 'gross', label: 'Gross pay', value: result.gross, sub: `OT ${money(ot)}`, subMoney: true, fill: 'glass glass-tint-blue', glow: '' },
    { key: 'cpf', label: `CPF ${+(result.cpfRate * 100).toFixed(2)}%`, value: result.cpf, negative: true, sub: 'of gross, rounded down', fill: 'glass glass-tint-lav', glow: '' },
    { key: 'other', label: 'Other deductions', value: otherDeductions, negative: true, sub: `${result.otherDeductions.length} item(s)`, fill: 'glass glass-tint-peach', glow: '' },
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
          <div
            key={t.key}
            style={{ '--i': i } as CSSProperties}
            className={`anim-fade-up pay-tile relative min-w-0 overflow-hidden ${t.hero ? 'col-span-2 lg:col-span-4' : t.key === 'other' ? 'col-span-2 lg:col-span-1' : ''} ${t.fill}`}
          >
            {t.hero && (
              <div aria-hidden className="halftone pointer-events-none absolute right-0 bottom-0 hidden h-full w-28 text-good/20 [mask-image:linear-gradient(to_left,black,transparent)] sm:block lg:w-32" />
            )}
            <div className="relative">
              <div className="truncate text-[12px] font-medium text-slate-500 lg:text-[13px] sm:text-[13px]">{t.label}</div>
              <TileValue label={t.label} value={t.value} negative={t.negative} hidden={hidden} hero={t.hero} />
              <div className="mt-1.5 hidden text-[12px] leading-4 text-slate-500 sm:block">
                <span className="lg-text-lift">{hidden && t.subMoney ? 'OT ••••' : t.sub}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
