import { useState } from 'react';
import { validateDraft, type SinkingFundDraft, type SinkingFundDraftErrors } from '../../sinkingFunds/sinkingFundsModel';
import { AmountInput } from '../amount/AmountInput';
import { btnGhost, btnPrimary, Field, inputClass } from '../ui';

interface Props {
  heading: string;
  initial: SinkingFundDraft;
  onSave: (d: SinkingFundDraft) => void;
  onCancel: () => void;
}

/** Add/Edit sinking fund form. Errors appear after the first save attempt, then update live. */
export function FundForm({ heading, initial, onSave, onCancel }: Props) {
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const errors: SinkingFundDraftErrors = tried ? validateDraft(draft) : {};
  const patch = (p: Partial<SinkingFundDraft>) => setDraft((d) => ({ ...d, ...p }));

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
        <Field label="Name" error={errors.name} className="sm:col-span-2">
          <input
            type="text"
            autoComplete="off"
            placeholder="e.g. Car servicing"
            value={draft.name}
            aria-invalid={!!errors.name}
            onChange={(e) => patch({ name: e.target.value })}
            className={inputClass(errors.name)}
          />
        </Field>
        <Field label="Target" error={errors.target} className="min-w-0">
          <AmountInput value={draft.target} prefix="S$" ariaLabel="Target in S$" onChange={(v) => patch({ target: v })} />
        </Field>
        <Field label="Saved so far" error={errors.saved} className="min-w-0">
          <AmountInput value={draft.saved} prefix="S$" ariaLabel="Saved so far in S$" onChange={(v) => patch({ saved: v })} />
        </Field>
        <Field label="Target date (optional)" error={errors.targetDate} hint="Leave blank for no date." className="sm:col-span-2">
          <input
            type="date"
            value={draft.targetDate}
            aria-invalid={!!errors.targetDate}
            onChange={(e) => patch({ targetDate: e.target.value })}
            className={inputClass(errors.targetDate)}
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
