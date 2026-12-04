import { useState } from 'react';
import type { ImportDraft } from '../../import/importModel';
import { CATEGORIES, type Category } from '../../receipts/receiptsModel';
import { formatRenewalDate } from '../../subscriptions/subscriptionsModel';
import { money } from '../../utils/format';
import { Card, btnGhost, btnPrimary, inputClass } from '../ui';

interface Props {
  /** Rows to import, in file order. Categories here are editable before confirm. */
  drafts: ImportDraft[];
  skipped: number;
  onConfirm: (drafts: ImportDraft[]) => void;
  onCancel: () => void;
}

/**
 * Review step for a CSV import: every new row with an editable category. Replaces the receipts
 * list while open. Nothing is stored until Import is pressed.
 */
export function ImportReview({ drafts: initial, skipped, onConfirm, onCancel }: Props) {
  const [drafts, setDrafts] = useState<ImportDraft[]>(initial);
  const n = drafts.length;
  const subtitle = `${n} to import · ${skipped} skipped ${skipped === 1 ? 'duplicate' : 'duplicates'}`;

  const setCategory = (index: number, category: Category) =>
    setDrafts((prev) => prev.map((d, i) => (i === index ? { ...d, category } : d)));

  if (n === 0) {
    return (
      <Card title="Review import" subtitle={subtitle}>
        <p role="status" className="py-6 text-center text-sm text-slate-500">
          Everything in this file is already imported.
        </p>
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
          <button type="button" onClick={onCancel} className={`${btnGhost} min-h-11`}>
            Back
          </button>
        </div>
      </Card>
    );
  }

  return (
    <Card title="Review import" subtitle={subtitle}>
      <ul className="divide-y divide-slate-100">
        {drafts.map((d, i) => (
          <li key={i} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold text-slate-900">{d.merchant}</div>
                <div className="mt-0.5 text-[13px] tabular-nums text-slate-500">{formatRenewalDate(d.date)}</div>
              </div>
              <div className="shrink-0 pt-0.5 text-right text-[15px] font-semibold tabular-nums text-slate-900">{money(d.amount)}</div>
            </div>
            <select
              aria-label={`Category for ${d.merchant}`}
              value={d.category}
              onChange={(e) => setCategory(i, e.target.value as Category)}
              className={`${inputClass()} mt-2 min-h-11 w-full`}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex justify-end gap-2 border-t border-slate-200 pt-4">
        <button type="button" onClick={onCancel} className={`${btnGhost} min-h-11`}>
          Cancel
        </button>
        <button type="button" disabled={n === 0} onClick={() => onConfirm(drafts)} className={`${btnPrimary} min-h-11`}>
          Import {n} {n === 1 ? 'receipt' : 'receipts'}
        </button>
      </div>
    </Card>
  );
}
