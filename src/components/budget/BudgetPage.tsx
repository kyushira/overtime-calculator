import { ModuleHeader } from '../ModuleHeader';
import { Card } from '../ui';

/**
 * TEMPORARY STUB (M23 redesign in progress). The donut, KPI cards and category rows were removed;
 * the redesigned bucket UI replaces this body. Export name and props are unchanged on purpose.
 */
export function BudgetPage() {
  return (
    <div className="app-bg min-h-screen bg-page text-slate-900">
      <ModuleHeader title="Budgeting" blurb="Plan your monthly budget" />
      <main aria-labelledby="view-title" className="mx-auto max-w-2xl space-y-4 overflow-x-clip px-3 pt-4 pb-10 sm:px-6 sm:pt-6">
        <Card index={1} title="Budgeting is being redesigned">
          <p className="text-sm text-slate-500">The new plan view is coming soon. Your saved budgets are kept.</p>
        </Card>
      </main>
    </div>
  );
}
