import { Target } from 'lucide-react';
import { goalMeta, type GoalState } from '../../budget/goalModel';
import { formatSGD, goalAmountText, goalProgress } from '../../budget/budgetView';

/**
 * The savings goal, first in Savings and taller than a normal row. Tapping it opens the goal sheet.
 * Short of the monthly contribution the meta turns sat and its "· Fix" tap sets the contribution to
 * the required amount.
 */
export function GoalRow({ goal, today, onEdit, onFix }: {
  goal: GoalState | null;
  today: Date;
  onEdit: () => void;
  onFix: () => void;
}) {
  if (goal === null) {
    return (
      <li>
        <button
          type="button"
          onClick={onEdit}
          className="flex min-h-[52px] w-full items-center gap-3 rounded-lg py-2 text-left transition duration-150 ease-out hover:bg-slate-50 active:bg-slate-100"
        >
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-good-bg text-good">
            <Target size={18} strokeWidth={1.75} />
          </span>
          <span className="text-[15px] font-medium text-slate-900">Set a savings goal</span>
        </button>
      </li>
    );
  }
  const meta = goalMeta(goal, today, formatSGD);
  const short = meta.tone === 'sat';
  return (
    <li className="py-3">
      <button type="button" onClick={onEdit} className="flex w-full items-start gap-3 rounded-lg text-left">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-good-bg text-good">
          <Target size={18} strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-slate-900">{goal.name}</span>
          <span className="block text-xs tabular-nums text-slate-500">{goalAmountText(goal)}</span>
        </span>
      </button>
      <div aria-hidden className="mt-2.5 h-2 overflow-hidden rounded-full bg-chart-track">
        <div className="h-full rounded-full bg-good" style={{ width: `${goalProgress(goal) * 100}%` }} />
      </div>
      {short ? (
        <button type="button" onClick={onFix} className="mt-1.5 min-h-11 rounded-lg text-left text-xs font-medium tabular-nums text-sat">
          {meta.text}
        </button>
      ) : (
        <p className="mt-1.5 text-xs tabular-nums text-slate-500">{meta.text}</p>
      )}
    </li>
  );
}
