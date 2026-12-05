import { MoreHorizontal, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  BUCKETS,
  GENERAL_SAVINGS_ID,
  addCategory,
  assignRest,
  assignTo,
  budgetSummary,
  defaultBudget,
  deleteCategory,
  monthlyIncome,
  setTargets,
  sinkingFundRows,
  updateCategory,
  type BudgetCategory,
  type BudgetState,
  type BudgetSummary,
  type Bucket,
  type CategoryInput,
  type Targets,
} from '../../budget/budgetModel';
import {
  assignBarState,
  bucketRows,
  categoryIcon,
  draftToInput,
  dueSoon,
  formatSGD,
  initialOpenBuckets,
  newlyOffTarget,
  offTargetFlags,
  type BucketRow,
  type CategoryDraft,
} from '../../budget/budgetView';
import { normalisePayDay } from '../../budget/dashboardModel';
import { fixGoal, MONTH_ABBR, type GoalState } from '../../budget/goalModel';
import { ModuleHeader } from '../ModuleHeader';
import { RenewalList } from './DueSoonCard';
import { btnOutline } from '../ui';
import { AssignBar } from './AssignBar';
import { BUDGET_SCROLL_PAD } from './barLayout';
import { BottomSheet } from './BottomSheet';
import { BucketCard } from './BucketCard';
import { BudgetSkeleton } from './BudgetSkeleton';
import { CategorySheet } from './CategorySheet';
import { destinationsFor, DestinationSheet } from './DestinationSheet';
import { DueSoonCard } from './DueSoonCard';
import { GoalRow } from './GoalRow';
import { GoalSheet } from './GoalSheet';
import { ItemRow } from './ItemRow';
import { PlanHero } from './PlanHero';
import { SinkingFundsRow } from './SinkingFundsRow';
import { TargetsSheet } from './TargetsSheet';
import { UndoToast } from './UndoToast';
import { useBudgetStore, type BudgetData } from './useBudgetStore';

/**
 * Budgeting: the plan. A hero says whether the month is on plan, three bucket cards explain it,
 * and detail only opens on tap. Income is live from Pay; Subscriptions are synced read-only.
 */
export function BudgetPage() {
  const data = useBudgetStore();
  return (
    <div className={`app-bg min-h-screen bg-page text-slate-900 ${BUDGET_SCROLL_PAD}`}>
      <ModuleHeader title="Budgeting" blurb="Plan your monthly budget" />
      <main aria-labelledby="view-title" className="mx-auto max-w-2xl space-y-3 overflow-x-clip px-4 pt-4 sm:px-6 sm:pt-6">
        {data.ready ? <Plan data={data} /> : <BudgetSkeleton />}
      </main>
    </div>
  );
}

/** Sheets the page can have open. Null: none. */
type Sheet =
  | { kind: 'category'; id: string | null; bucket: Bucket }
  | { kind: 'goal' }
  | { kind: 'targets' }
  | { kind: 'destinations'; amount: number }
  | { kind: 'reset' };

/** A one-shot confirmation with its own Undo: restores the previous budget and goal together. */
interface Toast {
  /** Unique per toast: keys the component so each toast gets its own five-second timer. */
  id: number;
  message: string;
  undo: () => void;
}

/** The meta line for a category row: yearly rows show the annual cost and due month. */
function categoryMeta(c: BudgetCategory): string {
  if (c.id === GENERAL_SAVINGS_ID) return 'Unassigned money lands here';
  if (c.yearly && c.annualAmount !== undefined && c.dueMonth !== undefined) {
    return `${formatSGD(c.annualAmount)}/yr · due ${MONTH_ABBR[c.dueMonth - 1]}`;
  }
  return 'Per month';
}

function Plan({ data }: { data: BudgetData }) {
  const { budget, goal, config, form, subscriptions, subscriptionsTotal, today, commit } = data;
  const income = monthlyIncome(form, config);
  const summary: BudgetSummary = budgetSummary(budget, subscriptionsTotal, goal, income);
  const yearlyNeeds = new Set(budget.categories.filter((c) => c.yearly && c.bucket === 'needs').map((c) => c.id));
  const funds = sinkingFundRows(budget, today).filter((r) => yearlyNeeds.has(r.id));
  const subs = { amount: summary.subscriptions, count: subscriptions.length };
  const due = dueSoon(subscriptions, today);

  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [subsOpen, setSubsOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const menuPanel = useRef<HTMLDivElement>(null);
  const toastSeq = useRef(0);

  /**
   * The ⋯ menu: first item focused on open; Escape or an outside tap closes it, and Escape
   * returns focus to the trigger so keyboard users are not dropped at the top of the page.
   */
  useEffect(() => {
    if (!menuOpen) return;
    menuPanel.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      menuTrigger.current?.focus();
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuPanel.current?.contains(target) || menuTrigger.current?.contains(target)) return;
      setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [menuOpen]);
  const barVisible = assignBarState(summary).kind !== 'hidden';

  /** Open state lives here so the page can open a bucket itself (off-target transition, Review). */
  const [openBuckets, setOpenBuckets] = useState<Record<Bucket, boolean>>(() => initialOpenBuckets(summary));
  const offTarget = useRef(offTargetFlags(summary));
  useEffect(() => {
    const opening = newlyOffTarget(offTarget.current, summary);
    offTarget.current = offTargetFlags(summary);
    if (opening.length === 0) return;
    setOpenBuckets((o) => {
      const next = { ...o };
      for (const b of opening) next[b] = true;
      return next;
    });
  }, [summary]);
  const toggleBucket = (b: Bucket) => setOpenBuckets((o) => ({ ...o, [b]: !o[b] }));

  /**
   * Any change that is not an Undo. It supersedes the pending toast, so that toast's Undo can
   * never revert this later edit.
   */
  const commitChange = (next: { budget: BudgetState; goal: GoalState | null }) => {
    setToast(null);
    commit(next);
  };

  /** Applies a model change with an Undo toast, remembering the previous budget and goal so one Undo restores both. */
  const apply = (next: { budget: BudgetState; goal: GoalState | null }, message: string) => {
    const prev = { budget, goal };
    commit(next);
    const id = ++toastSeq.current;
    setToast({ id, message, undo: () => { commit(prev); setToast(null); } });
  };

  const sendToSavings = () => {
    const r = assignRest(budget, goal, summary.unassigned, today);
    if (r.movedToGoal + r.movedToGeneral <= 0) return;
    apply({ budget: r.state, goal: r.goal }, `Moved ${formatSGD(summary.unassigned)} to Savings`);
  };

  const pickDestination = (id: string) => {
    if (sheet?.kind !== 'destinations') return;
    const amount = sheet.amount;
    const r = assignTo(budget, goal, amount, id);
    setSheet(null);
    // assignTo returns the same references when it cannot apply (no goal, yearly or unknown target).
    if (r.state === budget && r.goal === goal) return;
    const label = id === 'goal' ? 'your goal' : budget.categories.find((c) => c.id === id)?.name ?? 'Savings';
    apply({ budget: r.state, goal: r.goal }, `Moved ${formatSGD(amount)} to ${label}`);
  };

  const saveCategory = (draft: CategoryDraft, id: string | null) => {
    const input: CategoryInput | null = draftToInput(draft);
    if (input === null) return;
    const next = id ? updateCategory(budget, id, input) : addCategory(budget, input);
    setSheet(null);
    commitChange({ budget: next, goal });
  };

  const removeCategory = (id: string) => {
    const c = budget.categories.find((x) => x.id === id);
    setSheet(null);
    if (!c) return;
    apply({ budget: deleteCategory(budget, id), goal }, `${c.name} removed`);
  };

  const fixGoalNow = () => {
    if (goal === null) return;
    apply({ budget, goal: fixGoal(goal, today) }, 'Savings contribution set to what the goal needs');
  };

  const saveTargets = (t: Targets) => {
    setSheet(null);
    commitChange({ budget: setTargets(budget, t), goal });
  };

  const resetDefaults = () => {
    setSheet(null);
    apply({ budget: defaultBudget(), goal }, 'Reset to the default categories and targets');
  };

  const openSheetFor = (c: BudgetCategory) => setSheet({ kind: 'category', id: c.id, bucket: c.bucket });
  const editingCategory = sheet?.kind === 'category' && sheet.id ? budget.categories.find((c) => c.id === sheet.id) ?? null : null;

  const renderRow = (bucket: Bucket, row: BucketRow) => {
    if (row.kind === 'subscriptions') {
      // Read-only here: the renewals are listed, edited on the Subscriptions page.
      return (
        <ItemRow
          key="subscriptions"
          icon="Repeat"
          bucket={bucket}
          name="Subscriptions"
          meta={`${row.count} active · from Subscriptions`}
          amount={formatSGD(row.amount)}
          onPress={() => setSubsOpen((o) => !o)}
          expanded={subsOpen}
          panelId="subscriptions-renewals"
        >
          {subsOpen && (
            <div id="subscriptions-renewals">
              {due.count === 0 ? (
                <p className="mb-2 rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-500">No renewals in 30 days</p>
              ) : (
                <RenewalList items={due.items} />
              )}
            </div>
          )}
        </ItemRow>
      );
    }
    if (row.kind === 'sinking') {
      return <SinkingFundsRow key="sinking" funds={funds} monthly={row.monthly} onEditFund={(id) => setSheet({ kind: 'category', id, bucket: 'needs' })} />;
    }
    const c = row.category;
    return (
      <ItemRow
        key={c.id}
        icon={categoryIcon(c.name, c.bucket)}
        bucket={bucket}
        name={c.name}
        meta={categoryMeta(c)}
        amount={formatSGD(c.amount)}
        onPress={() => openSheetFor(c)}
      />
    );
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="sr-only" id="view-title">Budgeting</span>
        <div className="relative ml-auto">
          <button
            ref={menuTrigger}
            type="button"
            aria-label="Budget options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
            className="grid min-h-11 min-w-11 place-items-center rounded-full text-slate-600 transition duration-150 ease-out hover:bg-slate-100 active:scale-[0.97]"
          >
            <MoreHorizontal size={20} strokeWidth={1.75} aria-hidden />
          </button>
          {menuOpen && (
            <div ref={menuPanel} role="menu" className="absolute right-0 top-full z-20 mt-1 w-56 rounded-xl border border-slate-200 bg-surface p-1 shadow-lg">
              <button
                role="menuitem"
                type="button"
                className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50"
                onClick={() => {
                  setMenuOpen(false);
                  setSheet({ kind: 'targets' });
                }}
              >
                Edit targets
              </button>
              <button
                role="menuitem"
                type="button"
                className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm font-medium text-bad hover:bg-bad-bg"
                onClick={() => {
                  setMenuOpen(false);
                  setSheet({ kind: 'reset' });
                }}
              >
                Reset to defaults
              </button>
            </div>
          )}
        </div>
      </div>

      <PlanHero summary={summary} today={today} payDay={normalisePayDay(config.payDay)} />

      {BUCKETS.map((bucket) => (
        <BucketCard
          key={bucket}
          id={`bucket-${bucket}`}
          bucket={bucket}
          summary={summary.buckets[bucket]}
          open={openBuckets[bucket]}
          onToggle={() => toggleBucket(bucket)}
        >
          {bucket === 'savings' && (
            <GoalRow goal={goal} today={today} onEdit={() => setSheet({ kind: 'goal' })} onFix={fixGoalNow} />
          )}
          {bucketRows(budget, bucket, subs).map((row) => renderRow(bucket, row))}
          <li className="py-2">
            <button
              type="button"
              onClick={() => setSheet({ kind: 'category', id: null, bucket })}
              className="flex min-h-[52px] w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-accent text-sm font-medium text-accent transition duration-150 ease-out hover:bg-accent-bg active:scale-[0.99]"
            >
              <Plus size={16} strokeWidth={1.75} aria-hidden />
              Add category
            </button>
          </li>
        </BucketCard>
      ))}

      <DueSoonCard due={due} />

      <AssignBar
        summary={summary}
        onSend={sendToSavings}
        onPick={() => setSheet({ kind: 'destinations', amount: summary.unassigned })}
        onReview={(bucket) => {
          if (bucket) {
            setOpenBuckets((o) => ({ ...o, [bucket]: true }));
            document.getElementById(`bucket-${bucket}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
      />

      {toast && (
        <UndoToast
          key={toast.id}
          id={toast.id}
          message={toast.message}
          lifted={barVisible}
          onUndo={toast.undo}
          onExpire={() => setToast((t) => (t?.id === toast.id ? null : t))}
        />
      )}

      {sheet?.kind === 'category' && (
        <CategorySheet
          category={editingCategory}
          bucket={sheet.bucket}
          takenNames={budget.categories.filter((c) => c.id !== sheet.id).map((c) => c.name)}
          onSave={(d) => saveCategory(d, sheet.id)}
          onDelete={sheet.id ? () => removeCategory(sheet.id as string) : undefined}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === 'goal' && (
        <GoalSheet
          goal={goal}
          today={today}
          onSave={(next) => {
            setSheet(null);
            commitChange({ budget, goal: next });
          }}
          onRemove={() => {
            setSheet(null);
            apply({ budget, goal: null }, 'Savings goal removed');
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet?.kind === 'targets' && <TargetsSheet targets={budget.targets} onSave={saveTargets} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'destinations' && (
        <DestinationSheet amount={sheet.amount} destinations={destinationsFor(budget, goal)} onPick={pickDestination} onClose={() => setSheet(null)} />
      )}
      {sheet?.kind === 'reset' && (
        <BottomSheet title="Reset to defaults?" onClose={() => setSheet(null)}>
          <p className="text-sm text-slate-600">
            This replaces your categories and targets with the defaults. Your savings goal is kept. Your Pay and Subscriptions data is not changed.
          </p>
          <div className="mt-5 flex gap-2">
            <button type="button" onClick={resetDefaults} className="min-h-11 flex-1 rounded-xl bg-bad-bg px-4 text-sm font-semibold text-bad">
              Reset
            </button>
            <button type="button" onClick={() => setSheet(null)} className={`${btnOutline} min-h-11`}>
              Cancel
            </button>
          </div>
        </BottomSheet>
      )}
    </>
  );
}
