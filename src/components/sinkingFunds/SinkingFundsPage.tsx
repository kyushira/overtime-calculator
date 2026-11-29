import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import {
  draftFrom,
  emptyDraft,
  emptySinkingFunds,
  fundFromDraft,
  newFundId,
  overallFunded,
  parseSinkingFunds,
  SINKING_FUNDS_STORAGE_KEY,
  totalSaved,
  totalTarget,
  type SinkingFund,
  type SinkingFundDraft,
  type SinkingFundsState,
} from '../../sinkingFunds/sinkingFundsModel';
import { money } from '../../utils/format';
import { ModuleHeader } from '../ModuleHeader';
import { btnPrimary, Card } from '../ui';
import { FundForm } from './FundForm';
import { FundRow } from './FundRow';

/** null = list only; add = blank form; edit = form pre-filled for one fund. */
type Editing = { mode: 'add' } | { mode: 'edit'; id: string } | null;

/** Sinking Funds module: saved-vs-target hero, fund list, add/edit form, inline delete confirm. */
export function SinkingFundsPage() {
  const [state, setState] = useLocalStorage<SinkingFundsState>(SINKING_FUNDS_STORAGE_KEY, emptySinkingFunds(), parseSinkingFunds);
  const [editing, setEditing] = useState<Editing>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const funds = state.funds;
  const overall = overallFunded(funds);

  const update = (f: (list: SinkingFund[]) => SinkingFund[]) => setState((s) => ({ ...s, funds: f(s.funds) }));

  const saveDraft = (d: SinkingFundDraft) => {
    if (editing === null) return;
    if (editing.mode === 'add') {
      const fund = fundFromDraft(d, newFundId());
      update((list) => [...list, fund]);
    } else {
      const id = editing.id;
      update((list) => list.map((f) => (f.id === id ? fundFromDraft(d, id) : f)));
    }
    setEditing(null);
  };

  const deleteFund = (id: string) => {
    update((list) => list.filter((f) => f.id !== id));
    setConfirmId(null);
    setEditing((e) => (e && e.mode === 'edit' && e.id === id ? null : e));
  };

  const editingFund = editing?.mode === 'edit' ? funds.find((f) => f.id === editing.id) : undefined;
  const formInitial: SinkingFundDraft | null =
    editing === null ? null : editing.mode === 'add' ? emptyDraft() : editingFund ? draftFrom(editingFund) : null;

  return (
    <div className="app-bg min-h-screen bg-page text-slate-900">
      <ModuleHeader title="Sinking Funds" blurb="Future expense reserves" />

      <main aria-labelledby="view-title" className="mx-auto max-w-2xl space-y-4 overflow-x-clip px-3 pt-4 pb-10 sm:px-6 sm:pt-6">
        <section aria-label="Saved so far" className="rounded-xl bg-tile-lav p-5 shadow-[var(--shadow-glow-lav)] sm:p-6">
          <div className="text-[13px] font-medium text-slate-700">Total saved</div>
          <div className="mt-1 break-words text-[28px] font-extrabold tabular-nums tracking-[-0.02em] text-slate-900 sm:text-3xl">
            {money(totalSaved(funds))}
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[13px] text-slate-700">
            <span className="min-w-0 break-words tabular-nums">of {money(totalTarget(funds))} target</span>
            <span className="shrink-0 tabular-nums">{overall === null ? '—' : `${overall}% funded`}</span>
          </div>
        </section>

        <Card
          title="Funds"
          actions={
            <button type="button" onClick={() => { setConfirmId(null); setEditing({ mode: 'add' }); }} className={`${btnPrimary} min-h-11`}>
              <Plus size={16} strokeWidth={1.75} aria-hidden /> Add fund
            </button>
          }
        >
          {formInitial && (
            <div className="mb-4 border-b border-slate-200 pb-4">
              <FundForm
                key={editing?.mode === 'edit' ? editing.id : 'new'}
                heading={editing?.mode === 'edit' ? 'Edit fund' : 'New fund'}
                initial={formInitial}
                onSave={saveDraft}
                onCancel={() => setEditing(null)}
              />
            </div>
          )}

          {funds.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No sinking funds yet — add your first</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {funds.map((f) => (
                <FundRow
                  key={f.id}
                  fund={f}
                  confirming={confirmId === f.id}
                  onEdit={() => {
                    setConfirmId(null);
                    setEditing({ mode: 'edit', id: f.id });
                  }}
                  onAskDelete={() => setConfirmId(f.id)}
                  onConfirmDelete={() => deleteFund(f.id)}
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
