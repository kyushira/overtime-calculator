import { useState, type FormEvent } from 'react';
import { AmountInput } from '../tax/AmountInput';
import { Field, btnGhost, btnPrimary, inputClass } from '../ui';
import { isoDayNumber, toIsoDate } from '../../subscriptions/subscriptionsModel';
import { CATEGORIES, type Category, type Receipt } from '../../receipts/receiptsModel';

interface Props {
  /** The receipt being edited, or null for a new one. */
  initial: Receipt | null;
  /** Date pre-filled for a new receipt (today) or the receipt's own date when editing. */
  defaultDate: string;
  onSave: (r: Receipt) => void;
  onCancel: () => void;
}

interface FormValues {
  merchant: string;
  amount: number | null;
  date: string;
  category: Category;
  note: string;
}

interface Errors {
  merchant?: string;
  amount?: string;
  date?: string;
}

/** Receipt id generator shared by manual Add and CSV import. */
export function makeId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function validate(v: FormValues): Errors {
  const e: Errors = {};
  if (v.merchant.trim() === '') e.merchant = 'Enter a merchant.';
  if (v.amount === null || v.amount <= 0) e.amount = 'Enter an amount above 0.';
  if (isoDayNumber(v.date) === null) e.date = 'Pick a valid date.';
  return e;
}

/**
 * Add / edit form for one receipt. Errors appear after the first submit attempt, so the form
 * does not open already shouting at the user.
 */
export function ReceiptForm({ initial, defaultDate, onSave, onCancel }: Props) {
  const [values, setValues] = useState<FormValues>(() =>
    initial
      ? {
          merchant: initial.merchant,
          amount: initial.amount,
          date: initial.date,
          category: initial.category,
          note: initial.note ?? '',
        }
      : { merchant: '', amount: null, date: defaultDate || toIsoDate(new Date()), category: 'Other', note: '' },
  );
  const [tried, setTried] = useState(false);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const errors = tried ? validate(values) : {};

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTried(true);
    if (Object.keys(validate(values)).length > 0 || values.amount === null) return;
    const note = values.note.trim();
    onSave({
      id: initial?.id ?? makeId(),
      merchant: values.merchant.trim(),
      amount: values.amount,
      date: values.date,
      category: values.category,
      ...(note !== '' ? { note } : {}),
    });
  };

  return (
    <form noValidate onSubmit={submit} className="anim-slide-in space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Merchant" error={errors.merchant} className="min-w-0">
          <input
            type="text"
            autoComplete="off"
            value={values.merchant}
            aria-invalid={!!errors.merchant}
            onChange={(e) => set('merchant', e.target.value)}
            placeholder="e.g. Kopitiam"
            className={inputClass(errors.merchant)}
          />
        </Field>

        <Field label="Amount" error={errors.amount} className="min-w-0">
          <AmountInput value={values.amount} prefix="S$" ariaLabel="Amount in S$" onChange={(v) => set('amount', v)} />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date" error={errors.date} className="min-w-0">
          <input
            type="date"
            value={values.date}
            aria-invalid={!!errors.date}
            onChange={(e) => set('date', e.target.value)}
            className={inputClass(errors.date)}
          />
        </Field>

        <Field label="Category" className="min-w-0">
          <select value={values.category} onChange={(e) => set('category', e.target.value as Category)} className={inputClass()}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="Note" hint="Optional, e.g. team lunch." className="min-w-0">
        <input
          type="text"
          autoComplete="off"
          value={values.note}
          onChange={(e) => set('note', e.target.value)}
          placeholder="Optional"
          className={inputClass()}
        />
      </Field>

      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} className={btnGhost}>
          Cancel
        </button>
        <button type="submit" className={btnPrimary}>
          {initial ? 'Save changes' : 'Add receipt'}
        </button>
      </div>
    </form>
  );
}
