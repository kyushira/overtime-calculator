import Link from 'next/link';
import {
  formatRenewalDate,
  relativeDays,
  upcoming,
  UPCOMING_WINDOW_DAYS,
  type Subscription,
} from '../../subscriptions/subscriptionsModel';
import { money } from '../../utils/format';
import { btnOutline, Card } from '../ui';

/** How many renewals to list here; the rest are one link away on the Subscriptions page. */
const MAX_ROWS = 4;

interface Props {
  subscriptions: readonly Subscription[];
  /** Fixed for the visit, so the window and the "in X days" text agree with the page. */
  today: Date;
}

/**
 * Subscriptions renewing in the next 30 days, soonest first. Read only: editing happens on the
 * Subscriptions page, linked from here.
 */
export function UpcomingRenewalsCard({ subscriptions, today }: Props) {
  const due = upcoming(subscriptions, today, UPCOMING_WINDOW_DAYS);
  const shown = due.slice(0, MAX_ROWS);
  const more = due.length - shown.length;

  return (
    <Card
      index={2}
      title="Upcoming renewals"
      subtitle={`Next ${UPCOMING_WINDOW_DAYS} days`}
      actions={
        <Link href="/subscriptions" className={`${btnOutline} min-h-11`}>
          All subscriptions
        </Link>
      }
    >
      {shown.length === 0 ? (
        <p className="text-sm text-slate-500">No renewals in the next {UPCOMING_WINDOW_DAYS} days</p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {shown.map(({ sub, days }) => (
            <li key={sub.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <div className="truncate text-[15px] font-semibold text-slate-900">{sub.name}</div>
                <div className="text-xs tabular-nums text-slate-500">
                  {relativeDays(days)} · {formatRenewalDate(sub.nextRenewal)}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-semibold tabular-nums text-slate-900">{money(sub.cost)}</div>
                <div className="text-xs text-slate-500">{sub.cycle === 'yearly' ? 'per year' : 'per month'}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {more > 0 && (
        <p className="mt-3 text-sm text-slate-600">
          +{more} more in{' '}
          <Link href="/subscriptions" className="underline underline-offset-2 hover:text-slate-900">
            Subscriptions
          </Link>
        </p>
      )}
    </Card>
  );
}
