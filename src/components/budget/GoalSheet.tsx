import { useState } from 'react';
import { requiredMonthly, type GoalState } from '../../budget/goalModel';
import { draftToGoal, formatSGD, goalDraftFrom, type GoalDraft } from '../../budget/budgetView';
import { GOAL_NAME_MAX } from '../../budget/goalModel';
import { btnOutline, btnPrimary } from '../ui';
import { BottomSheet } from './BottomSheet';

const inputCls = 'mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-surface px-3 text-[15px] tabular-nums text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';

/**
 * The savings goal: name, target, saved so far, target month. The required monthly figure is
 * computed live and read-only; the monthly contribution is kept on save, so editing never
 * silently changes what is budgeted to the goal.
 */
export function GoalSheet({ goal, today, onSave, onRemove, onClose }: {
  goal: GoalState | null;
  today: Date;
  onSave: (next: GoalState) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<GoalDraft>(() => goalDraftFrom(goal));
  const set = (k: keyof GoalDraft, v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const next = draftToGoal(draft, goal);
  const needed = next ? requiredMonthly(next, today) : null;

  return (
    <BottomSheet title={goal ? 'Savings goal' : 'Set a savings goal'} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (next) onSave(next);
        }}
      >
        <label className="block text-sm font-medium text-slate-700">
          Goal
          <input className={inputCls} maxLength={GOAL_NAME_MAX} value={draft.name} onChange={(e) => set('name', e.target.value)} />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Target amount (S$)
          <input className={inputCls} inputMode="decimal" value={draft.target} onChange={(e) => set('target', e.target.value)} />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Saved so far (S$)
          <input className={inputCls} inputMode="decimal" value={draft.saved} onChange={(e) => set('saved', e.target.value)} />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Target month
          <input type="month" className={inputCls} value={draft.targetMonth} onChange={(e) => set('targetMonth', e.target.value)} />
        </label>
        <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm tabular-nums text-slate-700">
          {needed === null ? 'Fill in the target and month to see the monthly figure' : `Needs ${formatSGD(needed)}/mo to reach it`}
        </p>
        <div className="flex gap-2 pt-2">
          <button type="submit" disabled={!next} className={`${btnPrimary} flex-1 min-h-11 disabled:opacity-40`}>
            Save
          </button>
          <button type="button" onClick={onClose} className={`${btnOutline} min-h-11`}>
            Cancel
          </button>
        </div>
        {goal && onRemove && (
          <button type="button" onClick={onRemove} className="min-h-11 w-full text-sm font-medium text-bad">
            Remove goal
          </button>
        )}
      </form>
    </BottomSheet>
  );
}
