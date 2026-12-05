import { useState } from 'react';
import { BUCKET_LABEL, GENERAL_SAVINGS_ID, NAME_MAX, type Bucket, type BudgetCategory } from '../../budget/budgetModel';
import { BUCKET_TONE } from '../../budget/budgetTones';
import { draftMonthly, draftToInput, newCategoryDraft, draftFromCategory, formatSGD, type CategoryDraft } from '../../budget/budgetView';
import { MONTH_ABBR } from '../../budget/goalModel';
import { btnOutline, btnPrimary } from '../ui';
import { BottomSheet } from './BottomSheet';

export interface CategorySheetProps {
  /** The category being edited, or null to add one. */
  category: BudgetCategory | null;
  /** Bucket to preselect when adding. */
  bucket: Bucket;
  /** Names already used, so a new category cannot shadow an existing one. */
  takenNames: string[];
  onSave: (draft: CategoryDraft) => void;
  onDelete?: () => void;
  onClose: () => void;
}

const BUCKET_ORDER: Bucket[] = ['needs', 'wants', 'savings'];
const inputCls = 'mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-surface px-3 text-[15px] tabular-nums text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent';

/**
 * Add or edit a category. General savings is the one exception: only its amount is editable, it
 * cannot move, go yearly or be deleted, since unassigned money lands there.
 */
export function CategorySheet({ category, bucket, takenNames, onSave, onDelete, onClose }: CategorySheetProps) {
  const isGeneral = category?.id === GENERAL_SAVINGS_ID;
  const [draft, setDraft] = useState<CategoryDraft>(() => (category ? draftFromCategory(category) : newCategoryDraft(bucket)));
  const [confirming, setConfirming] = useState(false);
  const set = <K extends keyof CategoryDraft>(k: K, v: CategoryDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const input = draftToInput(draft);
  const duplicate = !isGeneral && takenNames.some((n) => n.toLowerCase() === draft.name.trim().toLowerCase() && n !== category?.name);
  const canSave = input !== null && !duplicate;
  const monthly = draftMonthly(draft);
  const title = category ? (isGeneral ? 'General savings' : 'Edit category') : 'Add category';

  return (
    <BottomSheet title={title} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) onSave(draft);
        }}
      >
        <label className="block text-sm font-medium text-slate-700">
          Name
          <input
            className={inputCls}
            maxLength={NAME_MAX}
            value={draft.name}
            disabled={isGeneral}
            onChange={(e) => set('name', e.target.value)}
            aria-invalid={duplicate || undefined}
            aria-describedby="cat-name-hint"
          />
          <span id="cat-name-hint" className={`mt-1 block text-xs ${duplicate ? 'text-bad' : 'text-slate-500'}`}>
            {duplicate ? 'A category with this name already exists' : `${draft.name.trim().length}/${NAME_MAX}`}
          </span>
        </label>

        {!draft.yearly && (
          <label className="block text-sm font-medium text-slate-700">
            Amount per month (S$)
            <input className={inputCls} inputMode="decimal" value={draft.amount} onChange={(e) => set('amount', e.target.value)} />
          </label>
        )}

        {!isGeneral && (
          <fieldset>
            <legend className="text-sm font-medium text-slate-700">Bucket</legend>
            <div role="radiogroup" className="mt-1 grid grid-cols-3 gap-2">
              {BUCKET_ORDER.map((b) => {
                const on = draft.bucket === b;
                return (
                  <button
                    key={b}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => set('bucket', b)}
                    className={`min-h-11 rounded-xl border text-sm font-medium transition duration-150 ease-out active:scale-[0.97] ${
                      on ? `${BUCKET_TONE[b].chip} border-transparent` : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {BUCKET_LABEL[b]}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        {!isGeneral && (
          <div className="rounded-xl border border-slate-200 p-3">
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-medium text-slate-700">
              Yearly cost
              <input type="checkbox" role="switch" className="size-5 accent-accent" checked={draft.yearly} onChange={(e) => set('yearly', e.target.checked)} />
            </label>
            {draft.yearly && (
              <div className="mt-2 grid grid-cols-2 gap-3">
                <label className="block text-sm font-medium text-slate-700">
                  Annual amount (S$)
                  <input className={inputCls} inputMode="decimal" value={draft.annual} onChange={(e) => set('annual', e.target.value)} />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Due
                  <select className={inputCls} value={draft.dueMonth} onChange={(e) => set('dueMonth', Number(e.target.value))}>
                    {MONTH_ABBR.map((m, i) => (
                      <option key={m} value={i + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="col-span-2 text-sm tabular-nums text-slate-600">
                  {monthly === null ? 'Enter an annual amount' : `${formatSGD(monthly)}/mo set aside`}
                </p>
              </div>
            )}
          </div>
        )}

        <div className="flex gap-2 pt-2">
          <button type="submit" disabled={!canSave} className={`${btnPrimary} flex-1 min-h-11 disabled:opacity-40`}>
            Save
          </button>
          <button type="button" onClick={onClose} className={`${btnOutline} min-h-11`}>
            Cancel
          </button>
        </div>

        {category && !isGeneral && onDelete && (
          <div className="border-t border-slate-200 pt-3">
            {confirming ? (
              <div className="space-y-2">
                <p className="text-sm text-slate-700">
                  {`Delete ${category.name}? Its ${formatSGD(category.yearly ? monthly ?? 0 : category.amount)}${category.yearly ? '/mo' : ''} becomes unassigned`}
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={onDelete} className="min-h-11 flex-1 rounded-xl bg-bad-bg px-4 text-sm font-semibold text-bad">
                    Delete
                  </button>
                  <button type="button" onClick={() => setConfirming(false)} className={`${btnOutline} min-h-11`}>
                    Keep
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} className="min-h-11 w-full text-sm font-medium text-bad">
                Delete category
              </button>
            )}
          </div>
        )}
      </form>
    </BottomSheet>
  );
}
