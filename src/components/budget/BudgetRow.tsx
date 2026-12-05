import { Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import type { BudgetEntry } from '../../budget/budgetModel';
import { money } from '../../utils/format';
import { btnGhost } from '../ui';

interface Props {
  entry: BudgetEntry;
  confirming: boolean;
  disabled: boolean;
  onEdit: () => void;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

/**
 * One manual category budget: the category and its monthly amount, with edit and delete (inline
 * confirm) on the right. Plan only: there is no spend or progress here.
 */
export function BudgetRow({ entry, confirming, disabled, onEdit, onAskDelete, onConfirmDelete, onCancelDelete }: Props) {
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:px-5">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <span className="truncate text-[15px] font-semibold text-slate-900">{entry.category}</span>
        {confirming ? null : (
          <div className="flex shrink-0 items-center gap-1">
            <span className="mr-1 font-semibold tabular-nums text-slate-900">{money(entry.amount)}</span>
            <button
              type="button"
              onClick={onEdit}
              disabled={disabled}
              aria-label={`Edit ${entry.category} budget`}
              title="Edit"
              className={`${btnGhost} min-h-11 min-w-11 disabled:opacity-40`}
            >
              <Pencil size={16} strokeWidth={1.75} aria-hidden />
            </button>
            <button
              type="button"
              onClick={onAskDelete}
              disabled={disabled}
              aria-label={`Delete ${entry.category} budget`}
              title="Delete"
              className={`${btnGhost} min-h-11 min-w-11 hover:text-bad disabled:opacity-40`}
            >
              <Trash2 size={16} strokeWidth={1.75} aria-hidden />
            </button>
          </div>
        )}
      </div>

      {confirming && (
        <div role="group" aria-label={`Confirm delete ${entry.category} budget`} className="anim-slide-in flex flex-wrap items-center justify-end gap-2">
          <span className="text-sm text-slate-700">Delete {entry.category} budget?</span>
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

/**
 * The synced Subscriptions line: its monthly total, read-only, styled apart from the editable
 * budgets (tinted background and an accent bar). Points to the Subscriptions module to edit.
 */
export function SubscriptionsRow({ amount }: { amount: number }) {
  return (
    <li className="flex items-center justify-between gap-3 border-l-2 border-accent bg-slate-50 px-4 py-3 sm:px-5">
      <div className="min-w-0">
        <div className="text-[15px] font-semibold text-slate-900">Subscriptions</div>
        <div className="text-xs text-slate-600">
          synced from Subscriptions ·{' '}
          <Link href="/subscriptions" className="underline underline-offset-2 hover:text-slate-900">
            Manage in Subscriptions
          </Link>
        </div>
      </div>
      <span className="shrink-0 font-semibold tabular-nums text-slate-900">{money(amount)}</span>
    </li>
  );
}
