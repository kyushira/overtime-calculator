import { Plus } from 'lucide-react';
import { useState } from 'react';
import {
  cardFromDraft,
  CREDIT_CARD_STORAGE_KEY,
  draftFrom,
  emptyCards,
  emptyDraft,
  newCardId,
  overallUtilization,
  parseCards,
  totalBalance,
  totalLimit,
  usageLevel,
  type CreditCard,
  type CreditCardDraft,
  type CreditCardsState,
} from '../../creditCard/creditCardModel';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import { money } from '../../utils/format';
import { ModuleHeader } from '../ModuleHeader';
import { Badge, btnPrimary, Card } from '../ui';
import { CardForm } from './CardForm';
import { CardRow } from './CardRow';

/** null = list only; add = blank form; edit = form pre-filled for one card. */
type Editing = { mode: 'add' } | { mode: 'edit'; id: string } | null;

/** Credit Card module: balance vs limit hero with a usage warning, card list, add/edit form, inline delete confirm. */
export function CreditCardPage() {
  const [state, setState] = useLocalStorage<CreditCardsState>(CREDIT_CARD_STORAGE_KEY, emptyCards(), parseCards);
  const [editing, setEditing] = useState<Editing>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const cards = state.cards;
  const balance = totalBalance(cards);
  const limit = totalLimit(cards);
  const overall = overallUtilization(cards);
  const level = usageLevel(balance, limit);

  const update = (f: (list: CreditCard[]) => CreditCard[]) => setState((s) => ({ ...s, cards: f(s.cards) }));

  const saveDraft = (d: CreditCardDraft) => {
    if (editing === null) return;
    if (editing.mode === 'add') {
      const card = cardFromDraft(d, newCardId());
      update((list) => [...list, card]);
    } else {
      const id = editing.id;
      update((list) => list.map((c) => (c.id === id ? cardFromDraft(d, id) : c)));
    }
    setEditing(null);
  };

  const deleteCard = (id: string) => {
    update((list) => list.filter((c) => c.id !== id));
    setConfirmId(null);
    setEditing((e) => (e && e.mode === 'edit' && e.id === id ? null : e));
  };

  const editingCard = editing?.mode === 'edit' ? cards.find((c) => c.id === editing.id) : undefined;
  const formInitial: CreditCardDraft | null =
    editing === null ? null : editing.mode === 'add' ? emptyDraft() : editingCard ? draftFrom(editingCard) : null;

  return (
    <div className="app-bg min-h-screen bg-page text-slate-900">
      <ModuleHeader title="Credit Card" blurb="Log usage & payments" />

      <main aria-labelledby="view-title" className="mx-auto max-w-2xl space-y-4 overflow-x-clip px-3 pt-4 pb-10 sm:px-6 sm:pt-6">
        <section aria-label="Card balances" className="rounded-xl bg-tile-peach p-5 shadow-[var(--shadow-glow-peach)] sm:p-6">
          <div className="text-[13px] font-medium text-slate-700">Total balance</div>
          <div className="mt-1 break-words text-[28px] font-extrabold tabular-nums tracking-[-0.02em] text-slate-900 sm:text-3xl">
            {money(balance)}
          </div>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[13px] text-slate-700">
            <span className="min-w-0 break-words tabular-nums">of {money(limit)} limit</span>
            <span className="shrink-0 tabular-nums">{overall === null ? '—' : `${overall}% used`}</span>
          </div>
          {level === 'high' && (
            <div role="status" className="mt-3">
              <Badge tone="red">Over 80% of your limit is used</Badge>
            </div>
          )}
          {level === 'warn' && (
            <div role="status" className="mt-3">
              <Badge tone="amber">Over half your limit is used</Badge>
            </div>
          )}
        </section>

        <Card
          title="Cards"
          actions={
            <button type="button" onClick={() => { setConfirmId(null); setEditing({ mode: 'add' }); }} className={`${btnPrimary} min-h-11`}>
              <Plus size={16} strokeWidth={1.75} aria-hidden /> Add card
            </button>
          }
        >
          {formInitial && (
            <div className="mb-4 border-b border-slate-200 pb-4">
              <CardForm
                key={editing?.mode === 'edit' ? editing.id : 'new'}
                heading={editing?.mode === 'edit' ? 'Edit card' : 'New card'}
                initial={formInitial}
                onSave={saveDraft}
                onCancel={() => setEditing(null)}
              />
            </div>
          )}

          {cards.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No cards yet — add your first</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {cards.map((c) => (
                <CardRow
                  key={c.id}
                  card={c}
                  confirming={confirmId === c.id}
                  onEdit={() => {
                    setConfirmId(null);
                    setEditing({ mode: 'edit', id: c.id });
                  }}
                  onAskDelete={() => setConfirmId(c.id)}
                  onConfirmDelete={() => deleteCard(c.id)}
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
