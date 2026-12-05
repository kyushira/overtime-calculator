import Link from 'next/link';
import type { ReactNode } from 'react';
import { ordinal } from '../../budget/dashboardModel';
import { tileTint } from '../../home/tints';
import { money } from '../../utils/format';

interface Props {
  /** Live Pay net incl. OT (the summary income). */
  income: number;
  /** null when income is 0. */
  savingsRate: number | null;
  leftAfterBudgeting: number;
  /** 0 means payday is today. */
  daysToPayday: number;
  payDay: number;
}

const VALUE = 'mt-1 break-words text-[18px] font-bold tabular-nums tracking-[-0.02em] sm:text-2xl';

/** One glow tile: label, big value and an optional sub-line. */
function Kpi({ label, value, valueClass = 'text-slate-900', sub }: { label: string; value: string; valueClass?: string; sub: ReactNode }) {
  const tint = tileTint('budget');
  return (
    <div className={`min-w-0 rounded-xl p-4 sm:p-5 ${tint.fill} ${tint.glow}`}>
      <div className="text-[13px] font-medium text-slate-700">{label}</div>
      <div className={`${VALUE} ${valueClass}`}>{value}</div>
      <div className="mt-0.5 text-[12px] text-slate-600">{sub}</div>
    </div>
  );
}

/**
 * The 2×2 headline grid at the top of Budgeting: income, savings rate, what is left after the
 * plan, and days to payday. Money is S$; a null savings rate (zero income) shows an em dash.
 */
export function BudgetKpis({ income, savingsRate, leftAfterBudgeting, daysToPayday, payDay }: Props) {
  const rateClass = savingsRate === null ? 'text-slate-500' : savingsRate < 0 ? 'text-bad' : 'text-good';
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4">
      <Kpi
        label="Income"
        value={money(income)}
        sub={
          <>
            Live from{' '}
            <Link href="/pay" className="underline underline-offset-2 hover:text-slate-900">
              Salary &amp; OT
            </Link>{' '}
            (incl. OT)
          </>
        }
      />
      <Kpi
        label="Savings rate"
        value={savingsRate === null ? '—' : `${(savingsRate * 100).toFixed(0)}%`}
        valueClass={rateClass}
        sub="of income, after the plan"
      />
      <Kpi
        label="Left after budgeting"
        value={money(leftAfterBudgeting)}
        valueClass={leftAfterBudgeting < 0 ? 'text-bad' : 'text-slate-900'}
        sub="Budgets and Subscriptions"
      />
      <Kpi
        label="Days to payday"
        value={daysToPayday === 0 ? 'Today' : String(daysToPayday)}
        sub={`Payday ${ordinal(payDay)}`}
      />
    </div>
  );
}
