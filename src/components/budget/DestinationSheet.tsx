import type { BudgetState } from '../../budget/budgetModel';
import { GENERAL_SAVINGS_ID } from '../../budget/budgetModel';
import { formatSGD } from '../../budget/budgetView';
import type { GoalState } from '../../budget/goalModel';
import { BottomSheet } from './BottomSheet';

export interface Destination {
  id: 'goal' | string;
  label: string;
}

/** The choices for unassigned money: the goal (when there is one), General savings, and any non-yearly category. */
export function destinationsFor(state: BudgetState, goal: GoalState | null): Destination[] {
  const out: Destination[] = [];
  if (goal) out.push({ id: 'goal', label: `Goal: ${goal.name}` });
  for (const c of state.categories) {
    if (c.yearly) continue;
    out.push({ id: c.id, label: c.id === GENERAL_SAVINGS_ID ? 'General savings' : c.name });
  }
  return out;
}

/** Pick where unassigned money goes. Yearly categories are not offered: they are funded from the sinking row. */
export function DestinationSheet({ amount, destinations, onPick, onClose }: {
  amount: number;
  destinations: Destination[];
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet title={`Send ${formatSGD(amount)} to…`} onClose={onClose}>
      <ul className="divide-y divide-slate-200">
        {destinations.map((d) => (
          <li key={d.id}>
            <button
              type="button"
              onClick={() => onPick(d.id)}
              className="flex min-h-[52px] w-full items-center justify-between rounded-lg px-1 text-left text-[15px] font-medium text-slate-900 transition duration-150 ease-out hover:bg-slate-50 active:bg-slate-100"
            >
              {d.label}
            </button>
          </li>
        ))}
      </ul>
    </BottomSheet>
  );
}
