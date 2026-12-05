import Link from 'next/link';
import { BUCKETS, type Bucket, type BudgetSummary } from '../../budget/budgetModel';
import { formatSGD, heroStatus, planBar, planCaption, type StatusTone } from '../../budget/budgetView';
import { btnPrimary } from '../ui';

const STATUS_TEXT: Record<StatusTone, string> = {
  good: 'text-good',
  bad: 'text-bad',
  sat: 'text-sat',
  muted: 'text-slate-600',
};

/** Bucket colours: Needs accent, Wants sat, Savings good. */
const SEGMENT: Record<Bucket, string> = { needs: 'bg-accent', wants: 'bg-sat', savings: 'bg-good' };
const LABEL: Record<Bucket, string> = { needs: 'Needs', wants: 'Wants', savings: 'Saving' };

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
                className={`absolute inset-y-0 ${SEGMENT[b]}`}
                style={{ left: `${bar.segments[b].left}%`, width: `${bar.segments[b].width}%` }}
              />
            ) : null,
          )}
          {bar.unassigned.width > 0 && (
            <div className="bar-striped absolute inset-y-0" style={{ left: `${bar.unassigned.left}%`, width: `${bar.unassigned.width}%` }} />
          )}
        </div>
        {bar.ticks.map((t) => (
          <span key={t} aria-hidden className="absolute -top-1 h-5 w-0.5 -translate-x-1/2 rounded-full bg-ink" style={{ left: `${t}%` }} />
        ))}
      </div>

      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] tabular-nums text-slate-700">
        {BUCKETS.map((b) => (
          <li key={b} className="flex items-center gap-1.5">
            <span aria-hidden className={`size-2 rounded-full ${SEGMENT[b]}`} />
            {`${LABEL[b]} ${share(summary.buckets[b].sharePct)}`}
          </li>
        ))}
      </ul>
    </section>
  );
}
