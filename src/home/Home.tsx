'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ModuleTile } from '../components/home/ModuleTile';
import { MoneyFlowCard, OverviewHero, overviewPlan, OverviewSkeleton, SavingsGoalCard, UpcomingCard } from '../components/home/OverviewCards';
import { useBudgetStore, type BudgetData } from '../components/budget/useBudgetStore';
import { SyncStatusRow } from '../components/sync/SyncStatusRow';
import { ThemeToggle } from '../components/ThemeToggle';
import { useTheme } from '../hooks/useTheme';
import { HOME_MODULES, legacyHashTarget } from './modules';

/** The loaded plan: hero, then a two-column grid on tablet (flow + goal left, upcoming right). */
function Overview({ data }: { data: BudgetData }) {
  const plan = overviewPlan(data);
  return (
    <>
      <OverviewHero plan={plan} />
      <div className="grid gap-3 md:grid-cols-2">
        <MoneyFlowCard flow={plan.flow} />
        <div className="flex flex-col md:row-span-2 [&>section]:flex-1">
          <UpcomingCard items={plan.items} />
        </div>
        <SavingsGoalCard goal={data.goal} today={data.today} />
      </div>
    </>
  );
}

/** The Overview dashboard: the app's front door. Plan at a glance, then the four modules as quick actions. */
export function Home() {
  const router = useRouter();
  const theme = useTheme();
  const data = useBudgetStore();

  // Old single-page links (#car, #breakdown, ...) forward to the matching route.
  useEffect(() => {
    const target = legacyHashTarget(window.location.hash);
    if (target) router.replace(target);
  }, [router]);

  // Date is local to the viewer; suppressHydrationWarning covers the server/client text difference.
  const dateLine = new Date().toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="app-bg min-h-screen bg-home-page text-home-title">
      <header className="mx-auto flex max-w-xl items-start justify-between gap-2 px-4 md:max-w-4xl">
        <div className="min-w-0 pt-6 pb-1">
          <p suppressHydrationWarning className="text-[13px] font-medium text-home-sub">
            {dateLine}
          </p>
          <h1 className="truncate text-[28px] font-bold tracking-tight text-home-title">Finance</h1>
        </div>
        <div className="pt-6">
          <ThemeToggle pref={theme.pref} onCycle={theme.cyclePref} />
        </div>
      </header>
      <main className="mx-auto max-w-xl space-y-3 px-4 pb-10 md:max-w-4xl">
        <SyncStatusRow />
        {data.ready ? <Overview data={data} /> : <OverviewSkeleton />}
        <section aria-labelledby="quick-actions-title" className="pt-3">
          <h2 id="quick-actions-title" className="mb-3 text-[12px] font-semibold uppercase tracking-wider text-slate-500">
            Quick actions
          </h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {HOME_MODULES.map((m, i) => (
              <ModuleTile key={m.id} module={m} index={i} />
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
