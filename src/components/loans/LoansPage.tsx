import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import {
  draftFrom,
  emptyDraft,
  emptyLoans,
  loanFromDraft,
  LOANS_STORAGE_KEY,
  newLoanId,
  parseLoans,
  totalMonthlyPayment,
  totalOutstanding,
  type Loan,
  type LoanDraft,
  type LoansState,
} from '../../loans/loansModel';
import { money } from '../../utils/format';
import { ModuleHeader } from '../ModuleHeader';
import { btnPrimary, Card } from '../ui';
import { LoanForm } from './LoanForm';
import { LoanRow } from './LoanRow';

/** null = list only; add = blank form; edit = form pre-filled for one loan. */
type Editing = { mode: 'add' } | { mode: 'edit'; id: string } | null;

/** Loans module: total owed hero, loan list, add/edit form, inline delete confirm. */
export function LoansPage() {
  const [state, setState] = useLocalStorage<LoansState>(LOANS_STORAGE_KEY, emptyLoans(), parseLoans);
  const [editing, setEditing] = useState<Editing>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const loans = state.loans;

  const update = (f: (list: Loan[]) => Loan[]) => setState((s) => ({ ...s, loans: f(s.loans) }));

  const saveDraft = (d: LoanDraft) => {
    if (editing === null) return;
    if (editing.mode === 'add') {
      const loan = loanFromDraft(d, newLoanId());
      update((list) => [...list, loan]);
    } else {
      const id = editing.id;
      update((list) => list.map((l) => (l.id === id ? loanFromDraft(d, id) : l)));
    }
    setEditing(null);
  };

  const deleteLoan = (id: string) => {
    update((list) => list.filter((l) => l.id !== id));
    setConfirmId(null);
    setEditing((e) => (e && e.mode === 'edit' && e.id === id ? null : e));
  };

  const editingLoan = editing?.mode === 'edit' ? loans.find((l) => l.id === editing.id) : undefined;
  const formInitial: LoanDraft | null =
    editing === null ? null : editing.mode === 'add' ? emptyDraft() : editingLoan ? draftFrom(editingLoan) : null;

  return (
    <div className="app-bg min-h-screen bg-page text-slate-900">
      <ModuleHeader title="Loans" blurb="Track balances & payoff" />

      <main aria-labelledby="view-title" className="mx-auto max-w-2xl space-y-4 overflow-x-clip px-3 pt-4 pb-10 sm:px-6 sm:pt-6">
        <section aria-label="Total owed" className="rounded-xl bg-tile-blue p-5 shadow-[var(--shadow-glow-blue)] sm:p-6">
          <div className="text-[13px] font-medium text-slate-700">Total outstanding</div>
          <div className="mt-1 break-words text-[28px] font-extrabold tabular-nums tracking-[-0.02em] text-slate-900 sm:text-3xl">
            {money(totalOutstanding(loans))}
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[13px] text-slate-700">
            <span>{loans.length === 1 ? '1 loan' : `${loans.length} loans`}</span>
            <span className="min-w-0 break-words tabular-nums">{money(totalMonthlyPayment(loans))} a month</span>
          </div>
        </section>

        <Card
          title="Loans"
          actions={
            <button type="button" onClick={() => { setConfirmId(null); setEditing({ mode: 'add' }); }} className={`${btnPrimary} min-h-11`}>
              <Plus size={16} strokeWidth={1.75} aria-hidden /> Add loan
            </button>
          }
        >
          {formInitial && (
            <div className="mb-4 border-b border-slate-200 pb-4">
              <LoanForm
                key={editing?.mode === 'edit' ? editing.id : 'new'}
                heading={editing?.mode === 'edit' ? 'Edit loan' : 'New loan'}
                initial={formInitial}
                onSave={saveDraft}
                onCancel={() => setEditing(null)}
              />
            </div>
          )}

          {loans.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No loans yet — add your first</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {loans.map((l) => (
                <LoanRow
                  key={l.id}
                  loan={l}
                  confirming={confirmId === l.id}
                  onEdit={() => {
                    setConfirmId(null);
                    setEditing({ mode: 'edit', id: l.id });
                  }}
                  onAskDelete={() => setConfirmId(l.id)}
                  onConfirmDelete={() => deleteLoan(l.id)}
                  onCancelDelete={() => setConfirmId(null)}
                />
              ))}
            </ul>
          )}
        </Card>

        <p className="pt-2 text-center text-xs text-slate-400">Saved on this device only.</p>
      </main>
    </div>
  );
}
