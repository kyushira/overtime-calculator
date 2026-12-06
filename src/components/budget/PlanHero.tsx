import Link from 'next/link';
import { type BudgetSummary } from '../../budget/budgetModel';
import { formatSGD, heroStatus, planCaption, type StatusTone } from '../../budget/budgetView';
import { btnPrimary } from '../ui';
import { PlanBarGraph, PlanLegend } from './PlanBar';

const STATUS_TEXT: Record<StatusTone, string> = {
  good: 'text-good',
  bad: 'text-bad',
  sat: 'text-sat',
  muted: 'text-slate-600',
};

/**
 * The hero: "am I on plan?" in one line, the income it is measured against, and the single
 * 50/30/20 bar. Ink ticks mark the targets, so drift shows without reading numbers.
 */
export function PlanHero({ summary, today, payDay }: { summary: BudgetSummary; today: Date; payDay: number }) {
  const status = heroStatus(summary);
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

      <PlanBarGraph summary={summary} />
      <PlanLegend summary={summary} />
    </section>
  );
}
