import { Fragment } from 'react';
import { BUCKET_LABEL, BUCKETS, type BudgetSummary } from '../../budget/budgetModel';
import { BUCKET_TONE } from '../../budget/budgetTones';
import { planBar, type PlanBar as PlanBarShape } from '../../budget/budgetView';

function share(sharePct: number | null): string {
  return sharePct === null ? '—' : `${Math.round(sharePct)}%`;
}

/**
 * The single 50/30/20 plan bar: one segment per bucket, a striped unassigned tail, and ink ticks at
 * the targets. Shared by the Budgeting hero and the Overview hero.
 */
export function PlanBarGraph({ summary }: { summary: BudgetSummary }) {
  const bar: PlanBarShape = planBar(summary);
  return (
    <div className="relative mt-4">
      <div aria-hidden className="relative h-3 overflow-hidden rounded-full bg-chart-track">
        {BUCKETS.map((b) =>
          bar.segments[b].width > 0 ? (
            <div
              key={b}
              className={`absolute inset-y-0 ${BUCKET_TONE[b].fill}`}
              style={{ left: `${bar.segments[b].left}%`, width: `${bar.segments[b].width}%` }}
            />
          ) : null,
        )}
        {bar.unassigned.width > 0 && (
          <div className="bar-striped absolute inset-y-0" style={{ left: `${bar.unassigned.left}%`, width: `${bar.unassigned.width}%` }} />
        )}
      </div>
      {bar.ticks.map((t) => (
        <Fragment key={t}>
          <span aria-hidden className="absolute -top-1 h-5 w-0.5 -translate-x-1/2 rounded-full bg-ink" style={{ left: `${t}%` }} />
          <span aria-hidden className="absolute top-5 -translate-x-1/2 text-[10px] leading-none tabular-nums text-slate-500" style={{ left: `${t}%` }}>
            {`${Math.round(t)}%`}
          </span>
        </Fragment>
      ))}
    </div>
  );
}

/** One line of labels: each marked by its bucket colour, text always present. Wraps only between labels. mt-6 clears the tick labels above. */
export function PlanLegend({ summary }: { summary: BudgetSummary }) {
  return (
    <p className="mt-6 text-[13px] tabular-nums text-slate-700">
      {BUCKETS.map((b, i) => (
        <span key={b}>
          {i > 0 && <span aria-hidden className="text-slate-400"> · </span>}
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <span aria-hidden className={`size-2 rounded-full ${BUCKET_TONE[b].fill}`} />
            {`${BUCKET_LABEL[b]} ${share(summary.buckets[b].sharePct)}`}
          </span>
        </span>
      ))}
    </p>
  );
}
