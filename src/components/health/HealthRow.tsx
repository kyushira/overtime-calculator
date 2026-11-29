import { Pencil, Trash2 } from 'lucide-react';
import type { HealthItem, HealthType } from '../../health/healthModel';
import { formatRenewalDate } from '../../subscriptions/subscriptionsModel';
import { money } from '../../utils/format';
import { Badge, btnGhost, type Tone } from '../ui';

interface Props {
  item: HealthItem;
  confirming: boolean;
  disabled: boolean;
  onEdit: () => void;
  onAskDelete: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
}

const TYPE_TONE: Record<HealthType, Tone> = { checkup: 'green', insurance: 'indigo', certificate: 'amber' };
const TYPE_LABEL: Record<HealthType, string> = { checkup: 'Checkup', insurance: 'Insurance', certificate: 'Certificate' };

/** One health item: name, type badge, due date, amount and note, with edit and inline delete confirm. */
export function HealthRow({ item, confirming, disabled, onEdit, onAskDelete, onConfirmDelete, onCancelDelete }: Props) {
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[15px] font-semibold text-slate-900">{item.name}</span>
          <Badge tone={TYPE_TONE[item.type]} dot={false}>
            {TYPE_LABEL[item.type]}
          </Badge>
        </div>
        <div className="text-xs tabular-nums text-slate-500">
          Due {formatRenewalDate(item.nextDue)}
          {item.amount !== undefined && <> · {money(item.amount)}</>}
        </div>
        {item.note && <div className="truncate text-xs text-slate-500">{item.note}</div>}
      </div>

      {confirming ? (
        <div role="group" aria-label={`Confirm delete ${item.name}`} className="anim-slide-in flex flex-wrap items-center justify-end gap-2">
          <span className="text-sm text-slate-700">Delete {item.name}?</span>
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
      ) : (
        <div className="flex shrink-0 items-center justify-end gap-1">
          <button
            type="button"
            onClick={onEdit}
            disabled={disabled}
            aria-label={`Edit ${item.name}`}
            title="Edit"
            className={`${btnGhost} min-h-11 min-w-11 disabled:opacity-40`}
          >
            <Pencil size={16} strokeWidth={1.75} aria-hidden />
          </button>
          <button
            type="button"
            onClick={onAskDelete}
            disabled={disabled}
            aria-label={`Delete ${item.name}`}
            title="Delete"
            className={`${btnGhost} min-h-11 min-w-11 hover:text-bad disabled:opacity-40`}
          >
            <Trash2 size={16} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      )}
    </li>
  );
}
