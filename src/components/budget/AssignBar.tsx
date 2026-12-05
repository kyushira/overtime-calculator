import { ChevronUp } from 'lucide-react';
import { assignBarState, formatSGD } from '../../budget/budgetView';
import type { BudgetSummary, Bucket } from '../../budget/budgetModel';

/**
 * Sticky bar above the mobile bottom nav. Shows unassigned money with its one-tap default
 * (Send to Savings), a chevron for other destinations, or the over-assigned warning that points
 * at the most over bucket. Hidden when there is nothing to do.
 */
export function AssignBar({ summary, onSend, onPick, onReview }: {
  summary: BudgetSummary;
  onSend: () => void;
  onPick: () => void;
  onReview: (bucket: Bucket | null) => void;
}) {
  const bar = assignBarState(summary);
  if (bar.kind === 'hidden') return null;

  if (bar.kind === 'over') {
    return (
      <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 px-4 lg:bottom-0 lg:pb-4">
        <button
          type="button"
          onClick={() => onReview(bar.review)}
          className="mx-auto flex min-h-14 w-full max-w-md items-center justify-between gap-3 rounded-xl bg-bad-bg px-4 text-left text-sm font-semibold text-bad shadow-lg transition duration-150 ease-out active:scale-[0.99]"
        >
          <span className="tabular-nums">{bar.label}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 px-4 lg:bottom-0 lg:pb-4">
      <div className="mx-auto flex min-h-14 w-full max-w-md items-center gap-2 rounded-xl bg-surface pl-4 pr-1 shadow-lg ring-1 ring-slate-200">
        <button
          type="button"
          onClick={onSend}
          className="min-h-14 flex-1 truncate py-3 text-left text-sm font-semibold tabular-nums text-slate-900 transition duration-150 ease-out active:scale-[0.99]"
        >
          {`${formatSGD(bar.amount)} unassigned · `}
          <span className="text-accent">Send to Savings</span>
        </button>
        <button type="button" aria-label="Choose where to send it" onClick={onPick} className="grid min-h-11 min-w-11 place-items-center rounded-lg text-slate-500">
          <ChevronUp size={20} strokeWidth={1.75} aria-hidden />
        </button>
      </div>
    </div>
  );
}
