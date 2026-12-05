import { Pencil, Trash2 } from 'lucide-react';
import type { BudgetRow as BudgetRowData } from '../../budget/budgetModel';
import { money } from '../../utils/format';
import { Badge, btnGhost } from '../ui';

interface Props {
  row: BudgetRowData;
  confirming: boolean;
  disabled: boolean;
  onEdit: () => void;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

/**
 * One budgeted category: budget, spent and remaining for this month, with a progress bar. Over
 * budget turns the bar and the remaining figure red and shows an "over" label. A small hint under
 * the bar gives the day of the month and % used: red when over, amber when spending is ahead of
 * the month, green otherwise. Edit and delete (with inline confirm) sit on the right.
 */
export function BudgetRow({ row, confirming, disabled, onEdit, onAskDelete, onConfirmDelete, onCancelDelete }: Props) {
  const pct = Math.round(row.progress * 100);
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:px-5">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[15px] font-semibold text-slate-900">{row.category}</span>
          {row.over && (
            <Badge tone="red" dot={false}>
              over
            </Badge>
          )}
        </div>
        {confirming ? null : (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onEdit}
              disabled={disabled}
              aria-label={`Edit ${row.category} budget`}
              title="Edit"
              className={`${btnGhost} min-h-11 min-w-11 disabled:opacity-40`}
            >
              <Pencil size={16} strokeWidth={1.75} aria-hidden />
            </button>
            <button
              type="button"
              onClick={onAskDelete}
              disabled={disabled}
              aria-label={`Delete ${row.category} budget`}
              title="Delete"
              className={`${btnGhost} min-h-11 min-w-11 hover:text-bad disabled:opacity-40`}
            >
              <Trash2 size={16} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        )}
      </div>

      <dl className="grid grid-cols-3 gap-2 text-sm">
        <div className="min-w-0">
          <dt className="text-[11px] uppercase tracking-[0.06em] text-slate-500">Budget</dt>
          <dd className="truncate font-semibold tabular-nums text-slate-900">{money(row.budget)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] uppercase tracking-[0.06em] text-slate-500">Spent</dt>
          <dd className="truncate font-semibold tabular-nums text-slate-900">{money(row.spent)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] uppercase tracking-[0.06em] text-slate-500">Remaining</dt>
          <dd className={`truncate font-semibold tabular-nums ${row.over ? 'text-bad' : 'text-slate-900'}`}>
            {money(row.remaining)}
          </dd>
        </div>
      </dl>

      <div
        role="progressbar"
        aria-label={`${row.category} spent this month`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
      >
        <div className={`h-full rounded-full ${row.over ? 'bg-bad' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
      </div>

      <p className={`text-xs tabular-nums ${row.over ? 'text-bad' : row.pace.ahead ? 'text-sat' : 'text-good'}`}>
        {`day ${row.pace.day}/${row.pace.daysInMonth} · ${Math.round(row.pace.usedPct * 100)}% used`}
      </p>

      {confirming && (
        <div role="group" aria-label={`Confirm delete ${row.category} budget`} className="anim-slide-in flex flex-wrap items-center justify-end gap-2">
          <span className="text-sm text-slate-700">Delete {row.category} budget?</span>
          <button type="button" onClick={onCancelDelete} className={btnGhost}>
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirmDelete}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-bad-bg px-3 py-1.5 text-sm font-medium text-bad transition duration-150 ease-out active:scale-[0.97]"
          >
            Delete
          </button>
        </div>
      )}
    </li>
  );
}
