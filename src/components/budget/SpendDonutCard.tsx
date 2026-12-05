import { committedFlexibleSplit, donutSlices, type DonutSlice } from '../../budget/dashboardModel';
import type { BudgetsState } from '../../budget/budgetModel';
import { money } from '../../utils/format';
import { Card } from '../ui';
import { sliceColor } from './categoryColors';

interface Props {
  budgets: BudgetsState;
  /** Monthly Subscriptions total, SGD. */
  subscriptionsTotal: number;
  /** Live Pay net incl. OT. */
  income: number;
}

const RADIUS = 46;
const STROKE = 14;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const GROUPS = [
  { key: 'committed', label: 'Committed', hint: 'Subscriptions + Bills' },
  { key: 'flexible', label: 'Flexible', hint: 'Other budgets' },
  { key: 'unassigned', label: 'Unassigned', hint: 'Not planned yet' },
] as const;

/** Pct text for a 0..1 share: "58%". */
function pct(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/** Screen-reader summary of the ring (the legend below carries the same numbers as text). */
function ringLabel(
  slices: DonutSlice[],
  unassigned: number,
  unassignedPct: number,
  noIncome: boolean,
  overBy: number,
): string {
  if (slices.length === 0) return 'Nothing planned yet.';
  const parts = slices.map((s) => `${s.label} ${money(s.amount)} (${pct(s.fraction)})`).join(', ');
  const rest = noIncome
    ? 'Unassigned not available at zero income.'
    : `Unassigned ${money(unassigned)} (${pct(unassignedPct)}).`;
  const over = overBy > 0 ? ` Over budget by ${money(overBy)}.` : '';
  return `Monthly plan: ${parts}. ${rest}${over}`;
}

/**
 * Where the month goes: a donut (one slice per budgeted category, Subscriptions and Unassigned),
 * a legend, and a split bar of committed / flexible / unassigned. Drawn as SVG circles with
 * stroke-dasharray, so there is no chart dependency. Colours come from categoryColors.
 */
export function SpendDonutCard({ budgets, subscriptionsTotal, income }: Props) {
  const model = donutSlices(budgets, subscriptionsTotal, income);
  const split = committedFlexibleSplit(budgets, subscriptionsTotal, income);
  const budgeted = split.committed + split.flexible;
  const empty = model.slices.length === 0;

  // Each slice's starting point on the ring, as a running sum of the arc lengths.
  let acc = 0;
  const arcs = model.slices.map((s) => {
    const len = s.fraction * CIRCUMFERENCE;
    const arc = { slice: s, len, offset: acc };
    acc += len;
    return arc;
  });

  const centreText = model.centre === null ? '—' : pct(split.unassignedPct);
  const groupRows = GROUPS.map((g) => ({
    ...g,
    amount: g.key === 'committed' ? split.committed : g.key === 'flexible' ? split.flexible : split.unassigned,
    fraction: g.key === 'committed' ? split.committedPct : g.key === 'flexible' ? split.flexiblePct : split.unassignedPct,
  }));

  return (
    <Card index={1} title="Where your money goes" subtitle={`Budgeted ${money(budgeted)} a month`}>
      <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
        <div className="relative size-44 shrink-0">
          <svg viewBox="0 0 120 120" className="size-full -rotate-90" role="img" aria-label={ringLabel(model.slices, split.unassigned, split.unassignedPct, model.centre === null, model.overBy)}>
            <circle cx="60" cy="60" r={RADIUS} fill="none" strokeWidth={STROKE} style={{ stroke: 'var(--color-chart-track)' }} />
            {arcs.map(({ slice, len, offset }) => (
              <circle
                key={slice.key}
                cx="60"
                cy="60"
                r={RADIUS}
                fill="none"
                strokeWidth={STROKE}
                strokeDasharray={`${len} ${CIRCUMFERENCE - len}`}
                strokeDashoffset={-offset}
                style={{ stroke: sliceColor(slice.key) }}
              />
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center" aria-hidden>
            <span className="text-2xl font-bold tabular-nums tracking-[-0.02em] text-slate-900">{centreText}</span>
            <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-slate-500">unassigned</span>
          </div>
        </div>

        <div className="min-w-0 w-full flex-1">
          {empty ? (
            <p className="text-sm text-slate-500">Nothing planned yet. Add a category budget below, or set up Pay for income.</p>
          ) : (
            <ul className="space-y-2">
              {model.slices.map((s) => (
                <li key={s.key} className="flex items-center gap-2.5 text-sm">
                  <span aria-hidden className="size-2.5 shrink-0 rounded-sm" style={{ background: sliceColor(s.key) }} />
                  <span className="min-w-0 flex-1 truncate text-slate-800">{s.label}</span>
                  <span className="font-medium tabular-nums text-slate-900">{money(s.amount)}</span>
                  <span className="w-10 text-right tabular-nums text-slate-500">{pct(s.fraction)}</span>
                </li>
              ))}
            </ul>
          )}
          {model.overBy > 0 && (
            <p className="mt-3 text-sm font-medium text-bad">Over budget by {money(model.overBy)}</p>
          )}
        </div>
      </div>

      {!empty && (
        <div className="mt-5">
          <div aria-hidden className="flex h-3 w-full overflow-hidden rounded-full bg-chart-track">
            {groupRows.map((row) => {
              if (row.amount <= 0) return null;
              const groupSlices = model.slices.filter((s) => s.group === row.key);
              return (
                <div key={row.key} className="flex h-full flex-none" style={{ width: `${row.fraction * 100}%` }}>
                  {groupSlices.map((s) => (
                    <div key={s.key} className="h-full flex-none" style={{ width: `${(s.amount / row.amount) * 100}%`, background: sliceColor(s.key) }} />
                  ))}
                </div>
              );
            })}
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-2">
            {groupRows.map((g) => (
              <div key={g.key} className="min-w-0">
                <dt className="truncate text-[12px] font-medium text-slate-700">{g.label}</dt>
                <dd className="mt-0.5 truncate text-sm font-semibold tabular-nums text-slate-900">{money(g.amount)}</dd>
                <dd className="text-[12px] tabular-nums text-slate-500">
                  {pct(g.fraction)} · {g.hint}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </Card>
  );
}
