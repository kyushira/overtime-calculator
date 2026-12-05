import { useState } from 'react';
import { validateDraft, type LoanDraft, type LoanDraftErrors } from '../../loans/loansModel';
import { AmountInput } from '../amount/AmountInput';
import { btnGhost, btnPrimary, Field, inputClass, NumInput } from '../ui';

interface Props {
  heading: string;
  initial: LoanDraft;
  onSave: (d: LoanDraft) => void;
  onCancel: () => void;
}

/** Add/Edit loan form. Errors appear after the first save attempt, then update live. */
export function LoanForm({ heading, initial, onSave, onCancel }: Props) {
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const errors: LoanDraftErrors = tried ? validateDraft(draft) : {};
  const patch = (p: Partial<LoanDraft>) => setDraft((d) => ({ ...d, ...p }));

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
        <Field label="Lender" error={errors.name} className="sm:col-span-2">
          <input
            type="text"
            autoComplete="off"
            placeholder="e.g. DBS car loan"
            value={draft.name}
            aria-invalid={!!errors.name}
            onChange={(e) => patch({ name: e.target.value })}
            className={inputClass(errors.name)}
          />
        </Field>
        <Field label="Outstanding" error={errors.outstanding} className="min-w-0">
          <AmountInput
            value={draft.outstanding}
            prefix="S$"
            ariaLabel="Outstanding in S$"
            onChange={(v) => patch({ outstanding: v })}
          />
        </Field>
        <Field label="Monthly payment (optional)" error={errors.monthlyPayment} hint="Leave blank if not set." className="min-w-0">
          <AmountInput
            value={draft.monthlyPayment}
            prefix="S$"
            ariaLabel="Monthly payment in S$"
            onChange={(v) => patch({ monthlyPayment: v })}
          />
        </Field>
        <Field label="Interest rate (optional)" error={errors.rate} className="sm:col-span-2">
          <NumInput
            value={draft.rate}
            step="0.01"
            suffix="% p.a."
            ariaLabel="Interest rate, % per year"
            error={errors.rate}
            onChange={(rate) => patch({ rate })}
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
