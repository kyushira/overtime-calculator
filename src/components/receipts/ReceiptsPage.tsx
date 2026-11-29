import { Plus } from 'lucide-react';
import { useState } from 'react';
import { tileTint } from '../../home/tints';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import {
  allTimeTotal,
  monthCategoryBreakdown,
  monthTotal,
  RECEIPTS_STORAGE_KEY,
  sanitiseReceipts,
  sortNewestFirst,
  type Receipt,
} from '../../receipts/receiptsModel';
import { toIsoDate } from '../../subscriptions/subscriptionsModel';
import { money } from '../../utils/format';
import { ModuleHeader } from '../ModuleHeader';
import { btnPrimary, Card } from '../ui';
import { ReceiptForm } from './ReceiptForm';
import { ReceiptRow } from './ReceiptRow';

const NONE: Receipt[] = [];

/** null = list only; new = blank form above the list; edit = form replaces one row. */
type Editor = { kind: 'new' } | { kind: 'edit'; id: string } | null;

/**
 * Receipt Tracker: this month's total, all-time total, this month's spend by category, and the
 * receipts list with add / edit / delete. Manual entry only; data lives in localStorage.
 */
export function ReceiptsPage() {
  const [receipts, setReceipts] = useLocalStorage<Receipt[]>(RECEIPTS_STORAGE_KEY, NONE, sanitiseReceipts);
  const [editor, setEditor] = useState<Editor>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const tint = tileTint('receipts');

  const today = new Date();
  const month = monthTotal(receipts, today);
  const allTime = allTimeTotal(receipts);
  const breakdown = monthCategoryBreakdown(receipts, today);
  const list = sortNewestFirst(receipts);

  const save = (r: Receipt) => {
    setReceipts((prev) => {
      const exists = prev.some((x) => x.id === r.id);
      return exists ? prev.map((x) => (x.id === r.id ? r : x)) : [...prev, r];
    });
    setEditor(null);
  };

  const remove = (id: string) => {
    setReceipts((prev) => prev.filter((x) => x.id !== id));
    setConfirmId(null);
    setEditor((e) => (e && e.kind === 'edit' && e.id === id ? null : e));
  };

  return (
    <div className="app-bg min-h-screen bg-page text-slate-900">
      <ModuleHeader title="Receipt Tracker" blurb="Scan & store receipts" />

      <main aria-labelledby="view-title" className="mx-auto max-w-2xl space-y-4 overflow-x-clip px-3 pt-4 pb-10 sm:px-6 sm:pt-6">
        <section aria-label="Receipt totals" className={`min-w-0 rounded-xl p-5 sm:p-6 ${tint.fill} ${tint.glow}`}>
          <div className="text-[13px] font-medium text-slate-700">Spent this month</div>
          <div className="mt-1 break-words text-[28px] font-extrabold tabular-nums tracking-[-0.02em] text-slate-900 sm:text-3xl">
            {money(month)}
          </div>
          <div className="mt-2 text-[13px] text-slate-700">
            All time <span className="font-semibold tabular-nums">{money(allTime)}</span>
          </div>

          <div className="mt-4 border-t border-slate-900/10 pt-3">
            <div className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-slate-600">By category, this month</div>
            {breakdown.length === 0 ? (
              <p className="text-sm text-slate-600">Nothing logged this month yet.</p>
            ) : (
              <ul className="space-y-1">
                {breakdown.map((b) => (
                  <li key={b.category} className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate text-slate-800">{b.category}</span>
                    <span className="shrink-0 tabular-nums font-semibold text-slate-900">{money(b.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <Card
          title="Receipts"
          subtitle={receipts.length > 0 ? `${receipts.length} ${receipts.length === 1 ? 'receipt' : 'receipts'}` : undefined}
          actions={
            <button
              type="button"
              onClick={() => {
                setConfirmId(null);
                setEditor({ kind: 'new' });
              }}
              disabled={editor !== null}
              className={`${btnPrimary} min-h-11`}
            >
              <Plus size={16} strokeWidth={1.75} aria-hidden />
              Add
            </button>
          }
        >
          {editor?.kind === 'new' && (
            <div className="mb-4 border-b border-slate-200 pb-4">
              <ReceiptForm initial={null} defaultDate={toIsoDate(today)} onSave={save} onCancel={() => setEditor(null)} />
            </div>
          )}

          {list.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No receipts yet — add your first</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {list.map((r) =>
                editor?.kind === 'edit' && editor.id === r.id ? (
                  <li key={r.id} className="py-3 first:pt-0 last:pb-0">
                    <ReceiptForm initial={r} defaultDate={r.date} onSave={save} onCancel={() => setEditor(null)} />
                  </li>
                ) : (
                  <ReceiptRow
                    key={r.id}
                    receipt={r}
                    confirming={confirmId === r.id}
                    editDisabled={editor !== null}
                    onEdit={() => {
                      setConfirmId(null);
                      setEditor({ kind: 'edit', id: r.id });
                    }}
                    onAskDelete={() => setConfirmId(r.id)}
                    onConfirmDelete={() => remove(r.id)}
                    onCancelDelete={() => setConfirmId(null)}
                  />
                ),
              )}
            </ul>
          )}
        </Card>

        <p className="pt-2 text-center text-xs text-slate-400">Saved on this device only. Totals are in SGD.</p>
      </main>
    </div>
  );
}
