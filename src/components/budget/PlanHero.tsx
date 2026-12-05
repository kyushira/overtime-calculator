import { Fragment } from 'react';
import Link from 'next/link';
import { BUCKET_LABEL, BUCKETS, type BudgetSummary } from '../../budget/budgetModel';
import { BUCKET_TONE } from '../../budget/budgetTones';
import { formatSGD, heroStatus, planBar, planCaption, type StatusTone } from '../../budget/budgetView';
import { btnPrimary } from '../ui';

const STATUS_TEXT: Record<StatusTone, string> = {
  good: 'text-good',
  bad: 'text-bad',
  sat: 'text-sat',
  muted: 'text-slate-600',
};

function share(sharePct: number | null): string {
  return sharePct === null ? '—' : `${Math.round(sharePct)}%`;
}

/**
 * The hero: "am I on plan?" in one line, the income it is measured against, and the single
 * 50/30/20 bar. Ink ticks mark the targets, so drift shows without reading numbers.
 */
export function PlanHero({ summary, today, payDay }: { summary: BudgetSummary; today: Date; payDay: number }) {
  const status = heroStatus(summary);
  const bar = planBar(summary);
  const noIncome = summary.status.kind === 'no-income';

  return (
    <section aria-label="Plan for this month" className="rounded-xl bg-tile-lav p-4 shadow-[var(--shadow-glow-lav)] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] tabular-nums text-slate-500">{planCaption(today, payDay)}</p>
        <Link
          href="/pay"
          className="inline-flex min-h-11 items-center rounded-full bg-surface px-3 text-[13px] font-medium tabular-nums text-slate-700 shadow-[var(--shadow-card)] transition duration-150 ease-out hover:text-slate-900 active:scale-[0.97]"
        >
          {`${formatSGD(summary.income)} from Salary & OT`}
        </Link>
      </div>

      <p aria-live="polite" className={`mt-2 text-3xl font-semibold tracking-[-0.02em] tabular-nums ${STATUS_TEXT[status.tone]}`}>
        {status.text}
      </p>
      {noIncome && (
        <Link href="/pay" className={`${btnPrimary} mt-3 min-h-11`}>
          Add salary in Pay
        </Link>
      )}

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

      {/* One line of labels: each marked by its bucket colour, text always present. Wraps only between labels. mt-6 clears the tick labels above. */}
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
    </section>
  );
}
