import { Pencil, Trash2 } from 'lucide-react';
import { formatMonthsLeft, monthsLeft, type Loan } from '../../loans/loansModel';
import { money, num } from '../../utils/format';
import { btnGhost } from '../ui';

interface Props {
  loan: Loan;
  confirming: boolean;
  onEdit: () => void;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

const iconBtn =
  'grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg text-slate-500 transition duration-150 ease-out hover:bg-slate-100 hover:text-slate-900 active:scale-95';

/** Payoff line for a loan: months left, "Won't pay off" in red, or null when no payment is set. */
function payoffText(l: Loan): { text: string; bad: boolean } | null {
  const m = monthsLeft(l.outstanding, l.interestRate, l.monthlyPayment);
  if (m.kind === 'none') return null;
  if (m.kind === 'never') return { text: "Won't pay off", bad: true };
  if (m.months === 0) return { text: 'Paid off', bad: false };
  return { text: formatMonthsLeft(m.months), bad: false };
}

/** One loan: lender, outstanding, monthly payment, payoff time, with edit and inline delete confirm. */
export function LoanRow({ loan: l, confirming, onEdit, onAskDelete, onConfirmDelete, onCancelDelete }: Props) {
  const payoff = payoffText(l);
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold text-slate-900">{l.name}</div>
          {l.interestRate !== undefined && (
            <div className="mt-0.5 text-[13px] text-slate-500">{num(l.interestRate, 2)}% p.a.</div>
          )}
        </div>
        <div className="shrink-0 pt-0.5 text-right text-[15px] font-semibold tabular-nums text-slate-900">{money(l.outstanding)}</div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[13px] text-slate-500">
        <span className="min-w-0 truncate tabular-nums">
          {l.monthlyPayment !== undefined ? `${money(l.monthlyPayment)} a month` : '—'}
        </span>
        {payoff && (
          <span className={`shrink-0 tabular-nums ${payoff.bad ? 'font-medium text-bad' : ''}`}>{payoff.text}</span>
        )}
      </div>

      <div className="mt-2 flex justify-end">
        {confirming ? (
          <div role="group" aria-label={`Confirm delete ${l.name}`} className="flex flex-wrap items-center justify-end gap-1">
            <span className="px-1 text-sm text-slate-700">Delete?</span>
            <button type="button" onClick={onConfirmDelete} className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-bad transition duration-150 hover:bg-bad-bg active:scale-[0.97]">
              Yes
            </button>
            <button type="button" onClick={onCancelDelete} className={`${btnGhost} min-h-11`}>
              Cancel
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <button type="button" onClick={onEdit} aria-label={`Edit ${l.name}`} title="Edit" className={iconBtn}>
              <Pencil size={18} strokeWidth={1.5} aria-hidden />
            </button>
            <button type="button" onClick={onAskDelete} aria-label={`Delete ${l.name}`} title="Delete" className={`${iconBtn} hover:text-bad`}>
              <Trash2 size={18} strokeWidth={1.5} aria-hidden />
            </button>
          </div>
        )}
      </div>
    </li>
  );
}
