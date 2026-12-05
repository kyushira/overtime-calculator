import { Plus } from 'lucide-react';
import { useState } from 'react';
import {
  availableCategories,
  BUDGET_STORAGE_KEY,
  budgetSummary,
  emptyBudgets,
  removeBudget,
  sanitiseBudgets,
  upsertBudget,
  type BudgetEntry,
  type BudgetsState,
  type Category,
} from '../../budget/budgetModel';
import { daysToPayday, normalisePayDay } from '../../budget/dashboardModel';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import { monthlyTotal, sanitiseSubscriptions, SUBSCRIPTIONS_STORAGE_KEY, type Subscription } from '../../subscriptions/subscriptionsModel';
import type { FormState } from '../../types/form';
import type { PayrollConfig } from '../../types/payroll';
import { DEFAULT_CONFIG } from '../../utils/defaults';
import { initialForm } from '../../utils/initialForm';
import { migrateConfig, migrateForm } from '../../utils/migrate';
import { ModuleHeader } from '../ModuleHeader';
import { Card, btnPrimary } from '../ui';
import { BudgetForm } from './BudgetForm';
import { BudgetKpis } from './BudgetKpis';
import { BudgetRow, SubscriptionsRow } from './BudgetRow';
import { SpendDonutCard } from './SpendDonutCard';
import { UpcomingRenewalsCard } from './UpcomingRenewalsCard';

const EMPTY: BudgetsState = emptyBudgets();

/** null = list only; new = blank form above the list; edit = form replaces one row. */
type Editor = { kind: 'new' } | { kind: 'edit'; category: Category } | null;

/**
 * Reads the live Pay form once on mount, with the same migration and default as the Pay app.
 * Read only: useLocalStorage would rewrite 'otcalc.form.v1' on mount, so this does not use it.
 */
function readForm(): FormState {
  const fallback = initialForm();
  try {
    return migrateForm(JSON.parse(localStorage.getItem('otcalc.form.v1') ?? 'null'), fallback);
  } catch {
    return fallback;
  }
}

/**
 * Reads the Subscriptions storage once on mount, same pattern as readForm. Read only (this page
 * never writes it), so it does not use useLocalStorage. Returns the cleaned list.
 */
function readSubscriptions(): Subscription[] {
  try {
    return sanitiseSubscriptions(JSON.parse(localStorage.getItem(SUBSCRIPTIONS_STORAGE_KEY) ?? 'null'));
  } catch {
    return [];
  }
}

/**
 * Budgeting: a plan-only monthly SGD budget. Income (live from Pay) against manual category
 * budgets plus the Subscriptions total, with what is left and the savings rate. Budgets live in
 * localStorage on this device; Subscriptions are synced read-only.
 */
export function BudgetPage() {
  const [budgets, setBudgets] = useLocalStorage<BudgetsState>(BUDGET_STORAGE_KEY, EMPTY, sanitiseBudgets);
  // Same key and migration as the Pay module. Read only: this page never calls the setter.
  const [config] = useLocalStorage<PayrollConfig>('otcalc.config.v1', DEFAULT_CONFIG, migrateConfig);
  // Live Pay form (incl. OT) and the Subscriptions total, both read once on mount.
  const [form] = useState<FormState>(readForm);
  const [subscriptions] = useState<Subscription[]>(readSubscriptions);
  // Fixed for this visit, so the day count and the renewal window do not drift during a render.
  const [today] = useState<Date>(() => new Date());
  const [editor, setEditor] = useState<Editor>(null);
  const [confirmCategory, setConfirmCategory] = useState<Category | null>(null);

  const subscriptionsTotal = monthlyTotal(subscriptions);
  const summary = budgetSummary(budgets, subscriptionsTotal, config, form);
  const payDay = normalisePayDay(config.payDay);
  const toPayday = daysToPayday(today, payDay);
  const choices = availableCategories(budgets);

  const save = (entry: BudgetEntry) => {
    setBudgets((prev) => upsertBudget(prev, entry.category, entry.amount));
    setEditor(null);
  };

  const remove = (category: Category) => {
    setBudgets((prev) => removeBudget(prev, category));
    setConfirmCategory(null);
    setEditor((e) => (e && e.kind === 'edit' && e.category === category ? null : e));
  };

  const editing = editor?.kind === 'edit' ? budgets.budgets.find((b) => b.category === editor.category) ?? null : null;

  return (
    <div className="app-bg min-h-screen bg-page text-slate-900">
      <ModuleHeader title="Budgeting" blurb="Plan your monthly budget" />

      <main aria-labelledby="view-title" className="mx-auto max-w-2xl space-y-4 overflow-x-clip px-3 pt-4 pb-10 sm:px-6 sm:pt-6">
        <BudgetKpis
          income={summary.income}
          savingsRate={summary.savingsRate}
          leftAfterBudgeting={summary.leftAfterBudgeting}
          daysToPayday={toPayday}
          payDay={payDay}
        />

        <SpendDonutCard budgets={budgets} subscriptionsTotal={subscriptionsTotal} income={summary.income} />

        <UpcomingRenewalsCard subscriptions={subscriptions} today={today} />

        <Card
          index={1}
          title="Categories"
          subtitle={budgets.budgets.length > 0 ? `${budgets.budgets.length} ${budgets.budgets.length === 1 ? 'budget' : 'budgets'} a month` : undefined}
          actions={
            <button
              type="button"
              onClick={() => {
                setConfirmCategory(null);
                setEditor({ kind: 'new' });
              }}
              disabled={editor !== null || choices.length === 0}
              className={`${btnPrimary} min-h-11`}
            >
              <Plus size={16} strokeWidth={1.75} aria-hidden />
              Add
            </button>
          }
          flush
        >
          {editor?.kind === 'new' && (
            <div className="border-b border-slate-200 p-4 sm:p-5">
              <BudgetForm fixed={null} choices={choices} initial={null} onSave={save} onCancel={() => setEditor(null)} />
            </div>
          )}

          <ul className="divide-y divide-slate-200 border-t border-slate-200">
            <SubscriptionsRow amount={summary.subscriptions} />
            {budgets.budgets.map((entry) => {
              if (editor?.kind === 'edit' && editor.category === entry.category && editing) {
                return (
                  <li key={entry.category} className="p-4 sm:p-5">
                    <BudgetForm fixed={entry.category} choices={[]} initial={editing} onSave={save} onCancel={() => setEditor(null)} />
                  </li>
                );
              }
              return (
                <BudgetRow
                  key={entry.category}
                  entry={entry}
                  confirming={confirmCategory === entry.category}
                  disabled={editor !== null}
                  onEdit={() => {
                    setConfirmCategory(null);
                    setEditor({ kind: 'edit', category: entry.category });
                  }}
                  onAskDelete={() => setConfirmCategory(entry.category)}
                  onConfirmDelete={() => remove(entry.category)}
                  onCancelDelete={() => setConfirmCategory(null)}
                />
              );
            })}
          </ul>
          {budgets.budgets.length === 0 && (
            <div className="px-4 py-4 sm:px-5">
              <p className="text-sm text-slate-500">No budgets yet — set one per category</p>
            </div>
          )}
        </Card>

        <p className="pt-2 text-center text-xs text-slate-400">
          Budgets are saved on this device. Subscriptions are synced from the Subscriptions module. Totals are in SGD.
        </p>
      </main>
    </div>
  );
}
