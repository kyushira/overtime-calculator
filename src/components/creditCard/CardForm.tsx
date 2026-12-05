import { useState } from 'react';
import { validateDraft, type CreditCardDraft, type CreditCardDraftErrors } from '../../creditCard/creditCardModel';
import { AmountInput } from '../amount/AmountInput';
import { btnGhost, btnPrimary, Field, inputClass } from '../ui';

interface Props {
  heading: string;
  initial: CreditCardDraft;
  onSave: (d: CreditCardDraft) => void;
  onCancel: () => void;
}

/** Add/Edit card form. Errors appear after the first save attempt, then update live. */
export function CardForm({ heading, initial, onSave, onCancel }: Props) {
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const errors: CreditCardDraftErrors = tried ? validateDraft(draft) : {};
  const patch = (p: Partial<CreditCardDraft>) => setDraft((d) => ({ ...d, ...p }));

  return (
    <form
      noValidate
      aria-label={heading}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (Object.keys(validateDraft(draft)).length === 0) onSave(draft);
      }}
      className="space-y-3"
    >
      <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-slate-900">{heading}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Card name" error={errors.name} className="sm:col-span-2">
          <input
            type="text"
            autoComplete="off"
            placeholder="e.g. Citi Cash Back"
            value={draft.name}
            aria-invalid={!!errors.name}
            onChange={(e) => patch({ name: e.target.value })}
            className={inputClass(errors.name)}
          />
        </Field>
        <Field label="Credit limit" error={errors.creditLimit} className="min-w-0">
          <AmountInput value={draft.creditLimit} prefix="S$" ariaLabel="Credit limit in S$" onChange={(v) => patch({ creditLimit: v })} />
        </Field>
        <Field label="Current balance" error={errors.balance} className="min-w-0">
          <AmountInput value={draft.balance} prefix="S$" ariaLabel="Current balance in S$" onChange={(v) => patch({ balance: v })} />
        </Field>
        <Field label="Due date (optional)" error={errors.dueDate} hint="Leave blank for no date." className="sm:col-span-2">
          <input
            type="date"
            value={draft.dueDate}
            aria-invalid={!!errors.dueDate}
            onChange={(e) => patch({ dueDate: e.target.value })}
            className={inputClass(errors.dueDate)}
          />
        </Field>
      </div>
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <button type="button" onClick={onCancel} className={`${btnGhost} min-h-11`}>
          Cancel
        </button>
        <button type="submit" className={`${btnPrimary} min-h-11`}>
          Save
        </button>
      </div>
    </form>
  );
}
