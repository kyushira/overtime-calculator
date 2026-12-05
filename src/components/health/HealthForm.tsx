import { useState, type FormEvent } from 'react';
import { AmountInput } from '../amount/AmountInput';
import { Field, btnGhost, btnPrimary, Card, inputClass, Segmented } from '../ui';
import { isoDayNumber, toIsoDate } from '../../subscriptions/subscriptionsModel';
import type { HealthItem, HealthType } from '../../health/healthModel';

interface Props {
  /** The item being edited, or null for a new one. */
  initial: HealthItem | null;
  onSave: (item: HealthItem) => void;
  onCancel: () => void;
}

interface FormValues {
  type: HealthType;
  name: string;
  nextDue: string;
  amount: number | null;
  note: string;
}

interface Errors {
  name?: string;
  nextDue?: string;
  amount?: string;
}

const TYPE_OPTIONS: { value: HealthType; label: string }[] = [
  { value: 'checkup', label: 'Checkup' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'certificate', label: 'Certificate' },
];

function makeId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function validate(v: FormValues): Errors {
  const e: Errors = {};
  if (v.name.trim() === '') e.name = 'Enter a name.';
  if (isoDayNumber(v.nextDue) === null) e.nextDue = 'Pick a valid due date.';
  if (v.amount !== null && (!Number.isFinite(v.amount) || v.amount < 0)) e.amount = 'Enter an amount, 0 or more.';
  return e;
}

/**
 * Add / edit form for one health item. Amount is optional (blank = not recorded). Errors appear
 * after the first submit attempt, so the form does not open already shouting at the user.
 */
export function HealthForm({ initial, onSave, onCancel }: Props) {
  const [values, setValues] = useState<FormValues>(() =>
    initial
      ? {
          type: initial.type,
          name: initial.name,
          nextDue: initial.nextDue,
          amount: initial.amount ?? null,
          note: initial.note ?? '',
        }
      : { type: 'checkup', name: '', nextDue: toIsoDate(new Date()), amount: null, note: '' },
  );
  const [tried, setTried] = useState(false);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const errors = tried ? validate(values) : {};

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTried(true);
    if (Object.keys(validate(values)).length > 0) return;
    const item: HealthItem = {
      id: initial?.id ?? makeId(),
      type: values.type,
      name: values.name.trim(),
      nextDue: values.nextDue,
    };
    if (values.amount !== null) item.amount = values.amount;
    const note = values.note.trim();
    if (note !== '') item.note = note;
    onSave(item);
  };

  return (
    <Card title={initial ? 'Edit item' : 'Add item'} flush={false} className="anim-slide-in">
      <form noValidate onSubmit={submit} className="space-y-4">
        <div className="min-w-0">
          <span className="mb-1.5 block text-[13px] font-medium text-slate-700">Type</span>
          <Segmented
            value={values.type}
            options={TYPE_OPTIONS}
            onChange={(t) => set('type', t)}
            ariaLabel="Type"
            accentSelected
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" error={errors.name} className="min-w-0">
            <input
              type="text"
              autoComplete="off"
              value={values.name}
              aria-invalid={!!errors.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="e.g. Annual health screening"
              className={inputClass(errors.name)}
            />
          </Field>

          <Field label="Next due" error={errors.nextDue} className="min-w-0">
            <input
              type="date"
              value={values.nextDue}
              aria-invalid={!!errors.nextDue}
              onChange={(e) => set('nextDue', e.target.value)}
              className={inputClass(errors.nextDue)}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount (optional)" error={errors.amount} className="min-w-0">
            <AmountInput
              value={values.amount}
              prefix="S$"
              ariaLabel="Amount in S$"
              onChange={(v) => set('amount', v)}
            />
          </Field>

          <Field label="Note (optional)" className="min-w-0">
            <input
              type="text"
              autoComplete="off"
              value={values.note}
              onChange={(e) => set('note', e.target.value)}
              placeholder="e.g. Policy no. ends 4421"
              className={inputClass()}
            />
          </Field>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onCancel} className={btnGhost}>
            Cancel
          </button>
          <button type="submit" className={btnPrimary}>
            {initial ? 'Save changes' : 'Add item'}
          </button>
        </div>
      </form>
    </Card>
  );
}
