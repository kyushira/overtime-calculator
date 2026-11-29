import { Pencil, Trash2 } from 'lucide-react';
import { usageLevel, utilizationPercent, type CreditCard, type UsageLevel } from '../../creditCard/creditCardModel';
import { formatRenewalDate } from '../../subscriptions/subscriptionsModel';
import { money } from '../../utils/format';
import { btnGhost } from '../ui';

interface Props {
  card: CreditCard;
  confirming: boolean;
  onEdit: () => void;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

const iconBtn =
  'grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg text-slate-500 transition duration-150 ease-out hover:bg-slate-100 hover:text-slate-900 active:scale-95';

/** Bar colour per usage band; the percent text beside the bar carries the same meaning. */
const BAR: Record<UsageLevel, string> = { ok: 'bg-good', warn: 'bg-sat', high: 'bg-bad' };
const TEXT: Record<UsageLevel, string> = { ok: 'text-slate-500', warn: 'font-medium text-sat', high: 'font-medium text-bad' };

/** One card: name, balance, usage bar with percent, due date, with edit and inline delete confirm. */
export function CardRow({ card: c, confirming, onEdit, onAskDelete, onConfirmDelete, onCancelDelete }: Props) {
  const pct = utilizationPercent(c.balance, c.creditLimit);
  const level = usageLevel(c.balance, c.creditLimit);
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold text-slate-900">{c.name}</div>
          <div className="mt-0.5 truncate text-[13px] text-slate-500 tabular-nums">of {money(c.creditLimit)} limit</div>
        </div>
        <div className="shrink-0 pt-0.5 text-right text-[15px] font-semibold tabular-nums text-slate-900">{money(c.balance)}</div>
      </div>

      {pct !== null && (
        <div className="mt-2">
          <div
            role="progressbar"
            aria-label={`${c.name} credit used`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="h-2 overflow-hidden rounded-full bg-slate-100"
          >
            <div className={`h-full rounded-full ${BAR[level]} transition-[width] duration-300 ease-out`} style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs">
            <span className={`tabular-nums ${TEXT[level]}`}>{pct}% used</span>
            {c.dueDate !== undefined && (
              <span className="min-w-0 truncate tabular-nums text-slate-500">Due {formatRenewalDate(c.dueDate)}</span>
            )}
          </div>
        </div>
      )}

      <div className="mt-2 flex justify-end">
        {confirming ? (
          <div role="group" aria-label={`Confirm delete ${c.name}`} className="flex flex-wrap items-center justify-end gap-1">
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
            <button type="button" onClick={onEdit} aria-label={`Edit ${c.name}`} title="Edit" className={iconBtn}>
              <Pencil size={18} strokeWidth={1.5} aria-hidden />
            </button>
            <button type="button" onClick={onAskDelete} aria-label={`Delete ${c.name}`} title="Delete" className={`${iconBtn} hover:text-bad`}>
              <Trash2 size={18} strokeWidth={1.5} aria-hidden />
            </button>
          </div>
        )}
      </div>
    </li>
  );
}
