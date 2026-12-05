import {
  BUCKETS,
  GENERAL_SAVINGS_ID,
  budgetSummary,
  monthlyIncome,
  sinkingFundRows,
  type BudgetState,
  type BudgetSummary,
  type Bucket,
} from '../../budget/budgetModel';
import { bucketRows, categoryIcon, formatSGD, initialOpenBuckets, type BucketRow } from '../../budget/budgetView';
import { normalisePayDay } from '../../budget/dashboardModel';
import { MONTH_ABBR } from '../../budget/goalModel';
import { ModuleHeader } from '../ModuleHeader';
import { BucketCard } from './BucketCard';
import { BudgetSkeleton } from './BudgetSkeleton';
import { GoalRow } from './GoalRow';
import { ItemRow } from './ItemRow';
import { PlanHero } from './PlanHero';
import { SinkingFundsRow } from './SinkingFundsRow';
import { useBudgetStore, type BudgetData } from './useBudgetStore';

/**
 * Budgeting: the plan. A hero says whether the month is on plan, three bucket cards explain it,
 * and detail only opens on tap. Income is live from Pay; Subscriptions are synced read-only.
 */
export function BudgetPage() {
  const data = useBudgetStore();
  return (
    <div className="app-bg min-h-screen bg-page text-slate-900">
      <ModuleHeader title="Budgeting" blurb="Plan your monthly budget" />
      <main aria-labelledby="view-title" className="mx-auto max-w-2xl space-y-3 overflow-x-clip px-4 pt-4 pb-10 sm:px-6 sm:pt-6">
        {data.ready ? <Plan data={data} /> : <BudgetSkeleton />}
      </main>
    </div>
  );
}

/** Meta line and monthly amount for one category row. Yearly rows show their annual cost and due month. */
function categoryMeta(state: BudgetState, id: string): string {
  const c = state.categories.find((x) => x.id === id);
  if (!c) return '';
  if (c.id === GENERAL_SAVINGS_ID) return 'Unassigned money lands here';
  if (c.yearly && c.annualAmount !== undefined && c.dueMonth !== undefined) {
    return `${formatSGD(c.annualAmount)}/yr · due ${MONTH_ABBR[c.dueMonth - 1]}`;
  }
  return 'Per month';
}

function Plan({ data }: { data: BudgetData }) {
  const { budget, goal, config, form, subscriptions, subscriptionsTotal, today } = data;
  const income = monthlyIncome(form, config);
  const summary: BudgetSummary = budgetSummary(budget, subscriptionsTotal, goal, income);
  const open = initialOpenBuckets(summary);
  const yearlyNeeds = new Set(budget.categories.filter((c) => c.yearly && c.bucket === 'needs').map((c) => c.id));
  const funds = sinkingFundRows(budget, today).filter((r) => yearlyNeeds.has(r.id));
  const subs = { amount: summary.subscriptions, count: subscriptions.length };

  const renderRow = (bucket: Bucket, row: BucketRow) => {
    if (row.kind === 'subscriptions') {
      return (
        <ItemRow
          key="subscriptions"
          icon="Repeat"
          bucket={bucket}
          name="Subscriptions"
          meta={`${row.count} active · from Subscriptions`}
          amount={formatSGD(row.amount)}
        />
      );
    }
    if (row.kind === 'sinking') {
      return <SinkingFundsRow key="sinking" funds={funds} monthly={row.monthly} />;
    }
    const c = row.category;
    return (
      <ItemRow
        key={c.id}
        icon={categoryIcon(c.name, c.bucket)}
        bucket={bucket}
        name={c.name}
        meta={categoryMeta(budget, c.id)}
        amount={formatSGD(c.amount)}
      />
    );
  };

  return (
    <>
      <PlanHero summary={summary} today={today} payDay={normalisePayDay(config.payDay)} />
      {BUCKETS.map((bucket) => (
        <BucketCard key={bucket} bucket={bucket} summary={summary.buckets[bucket]} defaultOpen={open[bucket]}>
          {bucket === 'savings' && <GoalRow goal={goal} today={today} />}
          {bucketRows(budget, bucket, subs).map((row) => renderRow(bucket, row))}
        </BucketCard>
      ))}
    </>
  );
}
