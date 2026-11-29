import { Pencil, Trash2 } from 'lucide-react';
import { type Category, type Receipt } from '../../receipts/receiptsModel';
import { formatRenewalDate } from '../../subscriptions/subscriptionsModel';
import { money } from '../../utils/format';
import { Badge, btnGhost, type Tone } from '../ui';

interface Props {
  receipt: Receipt;
  confirming: boolean;
  editDisabled: boolean;
  onEdit: () => void;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

const iconBtn =
  'grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg text-slate-500 transition duration-150 ease-out hover:bg-slate-100 hover:text-slate-900 active:scale-95 disabled:opacity-40';

/** Category badge colour. Every category has a tone, so the lookup is total. */
const TONE: Record<Category, Tone> = {
  Food: 'amber',
  Transport: 'blue',
  Shopping: 'indigo',
  Bills: 'red',
  Health: 'green',
  Entertainment: 'indigo',
  Other: 'slate',
};

/** One receipt: merchant, date, note, category badge and amount, with edit and inline delete confirm. */
export function ReceiptRow({ receipt: r, confirming, editDisabled, onEdit, onAskDelete, onConfirmDelete, onCancelDelete }: Props) {
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold text-slate-900">{r.merchant}</div>
          <div className="mt-0.5 text-[13px] tabular-nums text-slate-500">{formatRenewalDate(r.date)}</div>
          {r.note && <div className="mt-0.5 truncate text-xs text-slate-500">{r.note}</div>}
        </div>
        <div className="shrink-0 pt-0.5 text-right text-[15px] font-semibold tabular-nums text-slate-900">{money(r.amount)}</div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <Badge tone={TONE[r.category]} dot={false}>
          {r.category}
        </Badge>
        {confirming ? (
          <div role="group" aria-label={`Confirm delete ${r.merchant}`} className="flex flex-wrap items-center justify-end gap-1">
            <span className="px-1 text-sm text-slate-700">Delete?</span>
            <button
              type="button"
              onClick={onConfirmDelete}
              className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-bad transition duration-150 hover:bg-bad-bg active:scale-[0.97]"
            >
              Yes
            </button>
            <button type="button" onClick={onCancelDelete} className={`${btnGhost} min-h-11`}>
              Cancel
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <button type="button" onClick={onEdit} disabled={editDisabled} aria-label={`Edit ${r.merchant}`} title="Edit" className={iconBtn}>
              <Pencil size={18} strokeWidth={1.5} aria-hidden />
            </button>
            <button
              type="button"
              onClick={onAskDelete}
              disabled={editDisabled}
              aria-label={`Delete ${r.merchant}`}
              title="Delete"
              className={`${iconBtn} hover:text-bad`}
            >
              <Trash2 size={18} strokeWidth={1.5} aria-hidden />
            </button>
          </div>
        )}
      </div>
    </li>
  );
}
