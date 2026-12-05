import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import {
  availableCategories,
  BUDGET_STORAGE_KEY,
  budgetSummary,
  categoryRows,
  emptyBudgets,
  removeBudget,
  sanitiseBudgets,
  unbudgetedSpending,
  upsertBudget,
  type BudgetEntry,
  type BudgetsState,
} from '../../budget/budgetModel';
import { tileTint } from '../../home/tints';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import { RECEIPTS_STORAGE_KEY, sanitiseReceipts, type Category, type Receipt } from '../../receipts/receiptsModel';
import type { FormState } from '../../types/form';
import type { PayrollConfig } from '../../types/payroll';
import { DEFAULT_CONFIG } from '../../utils/defaults';
import { money } from '../../utils/format';
import { initialForm } from '../../utils/initialForm';
import { migrateConfig, migrateForm } from '../../utils/migrate';
import { ModuleHeader } from '../ModuleHeader';
import { Card, btnPrimary } from '../ui';
import { BudgetForm } from './BudgetForm';
import { BudgetRow } from './BudgetRow';
import { ImportBar } from './ImportBar';

const EMPTY: BudgetsState = emptyBudgets();
const NO_RECEIPTS: Receipt[] = [];

/** null = list only; new = blank form above the list; edit = form replaces one row. */
type Editor = { kind: 'new' } | { kind: 'edit'; category: Category } | null;

/**
 * Reads the receipts storage once on mount. It is only written by the import below (through
 * addReceipts), never on mount. (useLocalStorage would rewrite the key on mount.)
 */
function readReceipts(): Receipt[] {
  try {
    return sanitiseReceipts(JSON.parse(localStorage.getItem(RECEIPTS_STORAGE_KEY) ?? 'null'));
  } catch {
    return NO_RECEIPTS;
  }
}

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
 * Budgeting: a monthly SGD budget per category, compared with this month's receipts. Summary of
 * budgeted vs spent, one row per budgeted category, spend with no budget, and add / edit / delete.
 * Budgets live in localStorage on this device.
 */
export function BudgetPage() {
  const [budgets, setBudgets] = useLocalStorage<BudgetsState>(BUDGET_STORAGE_KEY, EMPTY, sanitiseBudgets);
  const [receipts, setReceipts] = useState<Receipt[]>(readReceipts);
  // Same key and migration as the Pay module. Read only: this page never calls the setter.
  const [config] = useLocalStorage<PayrollConfig>('otcalc.config.v1', DEFAULT_CONFIG, migrateConfig);
  // Live Pay form (incl. OT), read once on mount. Read only, like receipts and config above.
  const [form] = useState<FormState>(readForm);
  const [editor, setEditor] = useState<Editor>(null);
  const [confirmCategory, setConfirmCategory] = useState<Category | null>(null);
  const tint = tileTint('budget');

  const today = new Date();
  const summary = budgetSummary(budgets, receipts, today, config, form);
  const rows = categoryRows(budgets, receipts, today);
  const unbudgeted = unbudgetedSpending(budgets, receipts, today);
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

  /** Appends imported receipts to the stored list, then refreshes the spend shown above. */
  const addReceipts = (created: Receipt[]) => {
    const next = [...receipts, ...created];
    try {
      localStorage.setItem(RECEIPTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* storage full / disabled: the list still updates for this visit */
    }
    setReceipts(next);
  };

  const editing = editor?.kind === 'edit' ? budgets.budgets.find((b) => b.category === editor.category) ?? null : null;

  return (
    <div className="app-bg min-h-screen bg-page text-slate-900">
      <ModuleHeader title="Budgeting" blurb="Plan monthly spend by category" />

      <main aria-labelledby="view-title" className="mx-auto max-w-2xl space-y-4 overflow-x-clip px-3 pt-4 pb-10 sm:px-6 sm:pt-6">
        <section aria-label="Budget summary" className={`min-w-0 rounded-xl p-5 sm:p-6 ${tint.fill} ${tint.glow}`}>
          <div className="grid grid-cols-2 gap-4">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-slate-700">Income</div>
              <div className="mt-1 break-words text-[20px] font-bold tabular-nums tracking-[-0.02em] text-slate-900 sm:text-2xl">
                {money(summary.income)}
              </div>
              <div className="mt-0.5 text-[12px] text-slate-600">
                Live from{' '}
                <Link href="/pay" className="underline underline-offset-2 hover:text-slate-900">
                  Salary &amp; OT
                </Link>{' '}
                (includes OT)
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-slate-700">Budgeted this month</div>
              <div className="mt-1 break-words text-[20px] font-bold tabular-nums tracking-[-0.02em] text-slate-900 sm:text-2xl">
                {money(summary.budgeted)}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-slate-700">Spent this month</div>
              <div className="mt-1 break-words text-[20px] font-bold tabular-nums tracking-[-0.02em] text-slate-900 sm:text-2xl">
                {money(summary.spent)}
              </div>
            </div>
          </div>
          <div className="mt-4 border-t border-slate-900/10 pt-3">
            <div className="text-[13px] font-medium text-slate-700">Remaining</div>
            <div className="mt-0.5 break-words text-[24px] font-extrabold tabular-nums tracking-[-0.02em] text-slate-900 sm:text-3xl">
              {money(summary.remaining)}
            </div>
            {summary.over && (
              <div role="status" className="mt-1 text-sm font-semibold text-bad">
                Over by {money(summary.overBy)}
              </div>
            )}
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-900/10 pt-3">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-slate-700">Left after spending</div>
              <div
                className={`mt-1 break-words text-[20px] font-bold tabular-nums tracking-[-0.02em] sm:text-2xl ${
                  summary.leftAfterSpending < 0 ? 'text-bad' : 'text-slate-900'
                }`}
              >
                {money(summary.leftAfterSpending)}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-slate-700">Savings rate</div>
              <div
                className={`mt-1 break-words text-[20px] font-bold tabular-nums tracking-[-0.02em] sm:text-2xl ${
                  summary.savingsRate === null ? 'text-slate-500' : summary.savingsRate < 0 ? 'text-bad' : 'text-good'
                }`}
              >
                {summary.savingsRate === null ? '—' : `${(summary.savingsRate * 100).toFixed(0)}%`}
              </div>
            </div>
          </div>
        </section>

        <ImportBar receipts={receipts} onImport={addReceipts} />

        <Card
          index={1}
          title="Categories"
          subtitle={rows.length > 0 ? `${rows.length} ${rows.length === 1 ? 'budget' : 'budgets'} this month` : undefined}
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

          {rows.length === 0 ? (
            <div className="px-4 pb-5 sm:px-5">
              <p className="text-sm text-slate-500">No budgets yet — set one per category</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 border-t border-slate-200">
              {rows.map((row) => {
                if (editor?.kind === 'edit' && editor.category === row.category && editing) {
                  return (
                    <li key={row.category} className="p-4 sm:p-5">
                      <BudgetForm fixed={row.category} choices={[]} initial={editing} onSave={save} onCancel={() => setEditor(null)} />
                    </li>
                  );
                }
                return (
                  <BudgetRow
                    key={row.category}
                    row={row}
                    confirming={confirmCategory === row.category}
                    disabled={editor !== null}
                    onEdit={() => {
                      setConfirmCategory(null);
                      setEditor({ kind: 'edit', category: row.category });
                    }}
                    onAskDelete={() => setConfirmCategory(row.category)}
                    onConfirmDelete={() => remove(row.category)}
                    onCancelDelete={() => setConfirmCategory(null)}
                  />
                );
              })}
            </ul>
          )}
        </Card>

        {unbudgeted.length > 0 && (
          <Card index={2} title="Unbudgeted spending" subtitle="This month, no budget set">
            <ul className="space-y-2">
              {unbudgeted.map((t) => (
                <li key={t.category} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-slate-800">{t.category}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-slate-900">{money(t.amount)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <p className="pt-2 text-center text-xs text-slate-400">
          Budgets are saved on this device. Spend comes from imported receipts. Totals are in SGD.
        </p>
      </main>
    </div>
  );
}
