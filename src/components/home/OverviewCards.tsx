import Link from 'next/link';
import { Target } from 'lucide-react';
import { budgetSummary, monthlyIncome, sinkingFundRows, type BudgetSummary } from '../../budget/budgetModel';
import { formatSGD, goalAmountText, goalProgress, heroStatus, type StatusTone } from '../../budget/budgetView';
import { daysToPayday, normalisePayDay } from '../../budget/dashboardModel';
import { goalShortfall, requiredMonthly, type GoalState } from '../../budget/goalModel';
import { flowShares, mergeUpcoming, paydayText, type FlowShares, type UpcomingEntry } from '../../home/overviewModel';
import { upcoming, UPCOMING_WINDOW_DAYS } from '../../subscriptions/subscriptionsModel';
import { PlanBarGraph, PlanLegend } from '../budget/PlanBar';
import { btnOutline, btnPrimary } from '../ui';
import { maskMoney } from '../months/shared';
import type { BudgetData } from '../budget/useBudgetStore';
import { MASK_SGD, maskMoneyInText } from './maskMoneyInText';

/** Shared Liquid Glass card shell for the Overview (.glass, r28, pad 16; see glass-home.css). */
export const OVERVIEW_CARD = 'glass home-card anim-fade-up min-w-0';

const STATUS_TEXT: Record<StatusTone, string> = {
  good: 'text-good',
  bad: 'text-bad',
  sat: 'text-sat',
  muted: 'text-slate-600',
};

/** Shared inputs for the Overview cards, derived once from the loaded store data. */
export interface OverviewPlan {
  income: number;
  summary: BudgetSummary;
  flow: FlowShares;
  days: number;
  items: UpcomingEntry[];
}

/** Everything the Overview draws, from the same store snapshot so the cards always agree. */
export function overviewPlan(data: BudgetData): OverviewPlan {
  const { budget, goal, config, form, subscriptions, subscriptionsTotal, today } = data;
  const income = monthlyIncome(form, config);
  const summary = budgetSummary(budget, subscriptionsTotal, goal, income);
  const items = mergeUpcoming(upcoming(subscriptions, today, UPCOMING_WINDOW_DAYS), sinkingFundRows(budget, today), today);
  return {
    income,
    summary,
    flow: flowShares(summary),
    days: daysToPayday(today, normalisePayDay(config.payDay)),
    items,
  };
}

/** Hero: net income, the free share, days to payday, one status line and the 50/30/20 bar. */
export function OverviewHero({ plan, hidden = false }: { plan: OverviewPlan; hidden?: boolean }) {
  const { income, summary, flow, days } = plan;
  const status = heroStatus(summary);
  const noIncome = summary.status.kind === 'no-income';
  const freeText = income > 0 ? `${Math.round(flow.free)}% free` : 'No income yet';
  // Privacy: the S$ figures in the status line are masked; its tone colour stays.
  const statusText = hidden ? maskMoneyInText(status.text) : status.text;

  return (
    <section aria-label="This month" className="glass home-card home-hero anim-fade-up min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] text-slate-500">Net income this month</p>
          <p className="home-hero-num tabular-nums text-ink">{hidden ? MASK_SGD : formatSGD(income)}</p>
        </div>
        <span className="glass-inset home-pill shrink-0 px-3 py-1 text-[13px] font-medium tabular-nums text-slate-700">
          {freeText}
        </span>
      </div>
      <p className="mt-1 text-[13px] tabular-nums text-slate-500">{paydayText(days)}</p>
      <p aria-live="polite" className={`mt-3 text-[15px] font-medium tabular-nums ${STATUS_TEXT[status.tone]}`}>
        {statusText}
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

/** One row of the money-flow card: colour dot, label, share, and a bar. Width is clamped to 0..100.
 *  `hue` is a CSS colour (a v6 meaning-map token); the dot and the bar fill use the same value. */
function FlowRow({ label, share, hue }: { label: string; share: number | null; hue: string }) {
  const width = share === null ? 0 : Math.min(100, Math.max(0, share));
  return (
    <li>
      <div className="flex items-center justify-between gap-3 text-[13px]">
        <span className="inline-flex items-center gap-1.5 text-slate-700">
          <span aria-hidden className="size-2 rounded-full" style={{ background: hue }} />
          {label}
        </span>
        <span className="tabular-nums font-medium text-slate-900">{share === null ? '—' : `${Math.round(share)}%`}</span>
      </div>
      <div aria-hidden className="v6-track mt-1.5 h-2 overflow-hidden rounded-full">
        <div className="h-full rounded-full" style={{ width: `${width}%`, background: hue }} />
      </div>
    </li>
  );
}

/** Money flow: where income goes, as a share of net income, with the free share last. */
export function MoneyFlowCard({ flow }: { flow: FlowShares }) {
  return (
    <section aria-labelledby="flow-title" className={OVERVIEW_CARD}>
      <h2 id="flow-title" className="text-[15px] font-semibold text-slate-900">Money flow</h2>
      <p className="mt-0.5 text-[13px] text-slate-500">Share of net income</p>
      <ul className="mt-4 space-y-3">
        <FlowRow label="Needs" share={flow.needs} hue="var(--c-needs)" />
        <FlowRow label="Wants" share={flow.wants} hue="var(--c-wants)" />
        <FlowRow label="Savings" share={flow.savings} hue="var(--c-savings)" />
        <FlowRow label="Free" share={flow.free} hue="var(--c-free)" />
      </ul>
    </section>
  );
}

/** Upcoming: subscription renewals and sinking-fund dues in the next 30 days, soonest first. */
export function UpcomingCard({ items, hidden = false }: { items: UpcomingEntry[]; hidden?: boolean }) {
  return (
    <section aria-labelledby="upcoming-title" className={OVERVIEW_CARD}>
      <h2 id="upcoming-title" className="text-[15px] font-semibold text-slate-900">Upcoming</h2>
      <p className="mt-0.5 text-[13px] text-slate-500">Next {UPCOMING_WINDOW_DAYS} days</p>
      {items.length === 0 ? (
        <p role="status" className="mt-4 text-[13px] text-slate-600">
          Nothing due in the next {UPCOMING_WINDOW_DAYS} days
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-200">
          {items.map((e) => (
            <li key={`${e.kind}-${e.name}-${e.sortKey}`} className="flex min-h-[52px] items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-slate-900">{e.name}</span>
                <span className="block text-xs tabular-nums text-slate-500">
                  {`${e.kind === 'sinking' ? 'Sinking fund' : 'Subscription'} · ${e.dateLabel}`}
                </span>
              </span>
              <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">{hidden ? MASK_SGD : formatSGD(e.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Savings goal: progress towards the target, the monthly need and what is budgeted. Links to Budgeting. */
export function SavingsGoalCard({ goal, today, hidden = false }: { goal: GoalState | null; today: Date; hidden?: boolean }) {
  if (goal === null) {
    return (
      <section aria-labelledby="goal-title" className={OVERVIEW_CARD}>
        <h2 id="goal-title" className="text-[15px] font-semibold text-slate-900">Savings goal</h2>
        <p className="mt-2 text-[13px] text-slate-600">No savings goal yet.</p>
        <Link href="/budget" className={`${btnOutline} mt-3 min-h-11`}>
          <Target size={16} strokeWidth={1.75} aria-hidden />
          Set a goal in Budgeting
        </Link>
      </section>
    );
  }
  const required = requiredMonthly(goal, today);
  const short = goalShortfall(goal, today);
  const progress = goalProgress(goal);
  // Privacy: amounts are masked inline; the name and progress bar stay visible.
  const fmt = (n: number) => (hidden ? maskMoney(n) : formatSGD(n));
  const amountText = hidden ? maskMoneyInText(goalAmountText(goal)) : goalAmountText(goal);
  return (
    <section aria-labelledby="goal-title" className={OVERVIEW_CARD}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="goal-title" className="min-w-0 truncate text-[15px] font-semibold text-slate-900">
          {goal.name}
        </h2>
        <Link href="/budget" className="shrink-0 text-[13px] font-medium text-accent">
          Budgeting
        </Link>
      </div>
      <p className="mt-0.5 text-[13px] tabular-nums text-slate-500">{amountText}</p>
      <div
        role="progressbar"
        aria-label={`${goal.name} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        className="v6-track mt-3 h-2 overflow-hidden rounded-full"
      >
        <div className="h-full rounded-full" style={{ width: `${progress * 100}%`, background: 'var(--c-savings)' }} />
      </div>
      <p className="mt-3 text-[13px] tabular-nums text-slate-600">
        {`Need ${fmt(required)}/mo · Budgeting ${fmt(goal.contribution)}/mo`}
      </p>
      {short > 0 && <p className="mt-1 text-[13px] font-medium tabular-nums text-sat">{`Short ${fmt(short)}/mo`}</p>}
    </section>
  );
}

/** Placeholder with the Overview's card heights, so the page does not jump when the saved plan loads. */
export function OverviewSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Loading overview" className="flex flex-col gap-3.5">
      <div className="glass home-card home-hero min-h-[220px] space-y-3">
        <div className="home-skel-bar w-1/3 motion-safe:animate-pulse" />
        <div className="home-skel-bar h-10 w-2/3 motion-safe:animate-pulse" />
        <div className="home-skel-bar w-full motion-safe:animate-pulse" />
      </div>
      <div className="grid gap-3.5 md:grid-cols-2">
        <div className="glass home-card min-h-[200px] space-y-3">
          <div className="home-skel-bar w-1/2 motion-safe:animate-pulse" />
          <div className="home-skel-bar w-full motion-safe:animate-pulse" />
          <div className="home-skel-bar w-5/6 motion-safe:animate-pulse" />
        </div>
        <div className="glass home-card min-h-[200px] space-y-3">
          <div className="home-skel-bar w-1/2 motion-safe:animate-pulse" />
          <div className="home-skel-bar w-full motion-safe:animate-pulse" />
          <div className="home-skel-bar w-5/6 motion-safe:animate-pulse" />
        </div>
      </div>
    </div>
  );
}
