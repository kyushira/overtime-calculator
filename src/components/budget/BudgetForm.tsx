import { useState, type FormEvent } from 'react';
import type { BudgetEntry } from '../../budget/budgetModel';
import type { Category } from '../../receipts/receiptsModel';
import { AmountInput } from '../amount/AmountInput';
import { Field, btnGhost, btnPrimary, inputClass } from '../ui';

interface Props {
  /** Edit mode: the category is fixed to this one. */
  fixed: Category | null;
  /** Add mode: the categories still without a budget, shown in the select. */
  choices: readonly Category[];
  /** The budget being edited, or null when adding. */
  initial: BudgetEntry | null;
  onSave: (entry: BudgetEntry) => void;
  onCancel: () => void;
}

/**
 * Add / edit form for one category's monthly budget. Amount must be above 0. Errors show after
 * the first submit attempt, so the form does not open already shouting at the user.
 */
export function BudgetForm({ fixed, choices, initial, onSave, onCancel }: Props) {
  const [category, setCategory] = useState<Category>(fixed ?? initial?.category ?? choices[0]);
  const [amount, setAmount] = useState<number | null>(initial?.amount ?? null);
  const [tried, setTried] = useState(false);

  const amountError = tried && (amount === null || !(amount > 0)) ? 'Enter an amount above 0.' : undefined;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTried(true);
    if (amount === null || !(amount > 0)) return;
    onSave({ category, amount });
  };

  return (
    <form noValidate onSubmit={submit} className="anim-slide-in space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {fixed ? (
          <div className="block min-w-0">
            <span className="mb-1.5 block text-[13px] font-medium text-slate-700">Category</span>
            <div className="flex min-h-11 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-900">
              {fixed}
            </div>
          </div>
        ) : (
          <Field label="Category" className="min-w-0">
            <select value={category} onChange={(e) => setCategory(e.target.value as Category)} className={inputClass()}>
              {choices.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label="Monthly budget" error={amountError} className="min-w-0">
          <AmountInput value={amount} prefix="S$" ariaLabel="Monthly budget in S$" onChange={setAmount} />
        </Field>
      </div>

      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} className={btnGhost}>
          Cancel
        </button>
        <button type="submit" className={btnPrimary}>
          {initial ? 'Save changes' : 'Add budget'}
        </button>
      </div>
    </form>
  );
}
