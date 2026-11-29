import { Plus } from 'lucide-react';
import { useState } from 'react';
import { tileTint } from '../../home/tints';
import {
  countsByType,
  countsLabel,
  EXPIRING_WINDOW_DAYS,
  expiringSoon,
  HEALTH_STORAGE_KEY,
  sanitiseHealth,
  type HealthItem,
} from '../../health/healthModel';
import { useLocalStorage } from '../../hooks/useLocalStorage';
import { formatRenewalDate, relativeDays } from '../../subscriptions/subscriptionsModel';
import { ModuleHeader } from '../ModuleHeader';
import { Badge, btnPrimary, Card } from '../ui';
import { HealthForm } from './HealthForm';
import { HealthRow } from './HealthRow';

const NONE: HealthItem[] = [];

/** null = no form open; new = blank form above the list; edit = form replaces one row. */
type Editor = { kind: 'new' } | { kind: 'edit'; id: string } | null;

/** Soonest due date first, then name. Stored dates are valid yyyy-mm-dd, so string order is date order. */
function sortByDue(items: readonly HealthItem[]): HealthItem[] {
  return [...items].sort((a, b) => a.nextDue.localeCompare(b.nextDue) || a.name.localeCompare(b.name));
}

/**
 * Health module: summary of what is on file, items expiring in the next 90 days, the full list
 * with add / edit / delete. Data lives in localStorage on this device.
 */
export function HealthPage() {
  const [items, setItems] = useLocalStorage<HealthItem[]>(HEALTH_STORAGE_KEY, NONE, sanitiseHealth);
  const [editor, setEditor] = useState<Editor>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const tint = tileTint('health');

  const today = new Date();
  const expiring = expiringSoon(items, today, EXPIRING_WINDOW_DAYS);
  const list = sortByDue(items);
  const counts = countsByType(items);

  const save = (item: HealthItem) => {
    setItems((prev) => {
      const exists = prev.some((i) => i.id === item.id);
      return exists ? prev.map((i) => (i.id === item.id ? item : i)) : [...prev, item];
    });
    setEditor(null);
  };

  const remove = (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    setConfirmId(null);
    setEditor((e) => (e && e.kind === 'edit' && e.id === id ? null : e));
  };

  const openNew = () => {
    setConfirmId(null);
    setEditor({ kind: 'new' });
  };

  const openEdit = (id: string) => {
    setConfirmId(null);
    setEditor({ kind: 'edit', id });
  };

  return (
    <div className="app-bg min-h-screen bg-page text-slate-900">
      <ModuleHeader title="Health" blurb="Checkups, insurance & certificates" />

      <main aria-labelledby="view-title" className="mx-auto max-w-2xl space-y-4 overflow-x-clip px-3 pt-4 pb-10 sm:px-6 sm:pt-6">
        <section aria-label="Health summary" className={`rounded-xl ${tint.fill} p-5 ${tint.glow} sm:p-6`}>
          <div className="text-[13px] font-medium text-slate-700">On file</div>
          <div className="mt-1 break-words text-[20px] font-bold tracking-[-0.02em] text-slate-900 sm:text-2xl">
            {countsLabel(counts)}
          </div>
        </section>

        <Card index={1} title="Expiring soon" subtitle={`Next ${EXPIRING_WINDOW_DAYS} days`}>
          {expiring.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing expires in the next {EXPIRING_WINDOW_DAYS} days.</p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {expiring.map(({ item, days }) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-medium text-slate-900">{item.name}</div>
                    <div className="text-xs tabular-nums text-slate-500">{formatRenewalDate(item.nextDue)}</div>
                  </div>
                  <div className="shrink-0">
                    <Badge tone="blue" dot={false}>
                      {relativeDays(days)}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {editor?.kind === 'new' && <HealthForm initial={null} onSave={save} onCancel={() => setEditor(null)} />}

        <Card
          index={2}
          title="All items"
          subtitle={items.length > 0 ? `${items.length} ${items.length === 1 ? 'item' : 'items'}` : undefined}
          actions={
            <button type="button" onClick={openNew} disabled={editor !== null} className={`${btnPrimary} min-h-11`}>
              <Plus size={16} strokeWidth={1.75} aria-hidden />
              Add
            </button>
          }
          flush
        >
          {list.length === 0 ? (
            <div className="px-4 pb-5 sm:px-5">
              <p className="text-sm text-slate-500">No items yet — add your first.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 border-t border-slate-200">
              {list.map((item) => {
                if (editor?.kind === 'edit' && editor.id === item.id) {
                  return (
                    <li key={item.id} className="p-4 sm:p-5">
                      <HealthForm initial={item} onSave={save} onCancel={() => setEditor(null)} />
                    </li>
                  );
                }
                return (
                  <HealthRow
                    key={item.id}
                    item={item}
                    confirming={confirmId === item.id}
                    disabled={editor !== null}
                    onEdit={() => openEdit(item.id)}
                    onAskDelete={() => setConfirmId(item.id)}
                    onConfirmDelete={() => remove(item.id)}
                    onCancelDelete={() => setConfirmId(null)}
                  />
                );
              })}
            </ul>
          )}
        </Card>

        <p className="pt-2 text-center text-xs text-slate-400">Saved on this device only.</p>
      </main>
    </div>
  );
}
