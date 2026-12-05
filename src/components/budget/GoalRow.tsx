import { Target } from 'lucide-react';
import { goalMeta, type GoalState } from '../../budget/goalModel';
import { formatSGD, goalAmountText, goalProgress } from '../../budget/budgetView';

/**
 * The savings goal, first in Savings and taller than a normal row. With no goal it is a prompt.
 * The meta turns sat when the monthly contribution falls short of what the target needs.
 */
export function GoalRow({ goal, today }: { goal: GoalState | null; today: Date }) {
  if (goal === null) {
    return (
      <li className="flex min-h-[52px] items-center gap-3 py-2">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-good-bg text-good">
          <Target size={18} strokeWidth={1.75} />
        </span>
        <span className="text-[15px] font-medium text-slate-900">Set a savings goal</span>
      </li>
    );
  }
  const meta = goalMeta(goal, today, formatSGD);
  return (
    <li className="min-h-[88px] py-3">
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-good-bg text-good">
          <Target size={18} strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-slate-900">{goal.name}</p>
          <p className="text-xs tabular-nums text-slate-500">{goalAmountText(goal)}</p>
        </div>
      </div>
      <div aria-hidden className="mt-2.5 h-2 overflow-hidden rounded-full bg-chart-track">
        <div className="h-full rounded-full bg-good" style={{ width: `${goalProgress(goal) * 100}%` }} />
      </div>
      <p className={`mt-1.5 text-xs tabular-nums ${meta.tone === 'sat' ? 'text-sat' : 'text-slate-500'}`}>{meta.text}</p>
    </li>
  );
}
