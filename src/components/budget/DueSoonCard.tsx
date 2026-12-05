import { useId, useState } from 'react';
import { formatRenewalDate, relativeDays, UPCOMING_WINDOW_DAYS } from '../../subscriptions/subscriptionsModel';
import { formatSGD, type DueSoon } from '../../budget/budgetView';
import { ItemRow } from './ItemRow';

/** The renewals, each with its name, when it renews and its cost. Shared by DueSoonCard and the Subscriptions row. */
export function RenewalList({ items }: { items: DueSoon['items'] }) {
  return (
    <ul className="mb-2 divide-y divide-slate-200 rounded-lg bg-slate-50 px-3">
      {items.map(({ sub, days }) => (
        <li key={sub.id} className="flex min-h-[52px] items-center justify-between gap-3 py-2">
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-slate-900">{sub.name}</span>
            <span className="block text-xs tabular-nums text-slate-500">
              {`${relativeDays(days)} · ${formatRenewalDate(sub.nextRenewal)}`}
            </span>
          </span>
          <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">{formatSGD(sub.cost)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Renewals in the next 30 days as one collapsed row; tap to list them. Hidden when none are due.
 * Read-only: the Subscriptions page is where renewals are edited.
 */
export function DueSoonCard({ due }: { due: DueSoon }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  if (due.count === 0) return null;
  const next = due.items[0];
  const noun = due.count === 1 ? 'renewal' : 'renewals';

  return (
    <section aria-label="Due soon" className="rounded-xl border border-card-border bg-surface shadow-[var(--shadow-card)]">
      <ul className="px-4">
        <ItemRow
          icon="CalendarClock"
          bucket="needs"
          name={`${due.count} ${noun} in ${UPCOMING_WINDOW_DAYS} days · ${formatSGD(due.total)}`}
          meta={`Next: ${next.sub.name}, ${relativeDays(next.days)} · ${formatRenewalDate(next.sub.nextRenewal)}`}
          amount={formatSGD(due.total)}
          onPress={() => setOpen((o) => !o)}
          expanded={open}
          panelId={panelId}
        >
          {open && (
            <div id={panelId}>
              <RenewalList items={due.items} />
            </div>
          )}
        </ItemRow>
      </ul>
    </section>
  );
}
