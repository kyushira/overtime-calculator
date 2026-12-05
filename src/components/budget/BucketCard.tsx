import { ChevronDown } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { BUCKET_LABEL, deltaPillText, type Bucket, type BucketSummary } from '../../budget/budgetModel';
import { deltaTone, formatSGD, miniBarFraction } from '../../budget/budgetView';
import { BUCKET_TONE } from '../../budget/budgetTones';

const PILL: Record<'bad' | 'sat' | 'good' | 'muted', string> = {
  bad: 'bg-bad-bg text-bad',
  sat: 'bg-sat-bg text-sat',
  good: 'bg-good-bg text-good',
  muted: 'bg-slate-100 text-slate-600',
};

/**
 * One bucket as a card: a collapsed header (name, target, budgeted amount, delta pill, mini bar)
 * and the rows when open. Open state is owned by the page, so it can open a bucket on its own
 * (off target, or the Review action). The tap target is the whole header, at least 44px tall.
 */
export function BucketCard({ id, bucket, summary, open, onToggle, children }: {
  id: string;
  bucket: Bucket;
  summary: BucketSummary;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const panelId = useId();
  const tone = BUCKET_TONE[bucket];
  const over = summary.status === 'over';
  const delta = deltaTone(summary.status);
  const fraction = miniBarFraction(summary);

  return (
    <section
      id={id}
      className={`min-w-0 overflow-hidden rounded-xl border border-card-border border-l-4 bg-surface shadow-[var(--shadow-card)] ${over ? 'border-l-bad' : tone.edge}`}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={onToggle}
        className="flex min-h-[72px] w-full flex-col gap-2.5 p-4 text-left transition duration-150 ease-out hover:bg-slate-50 active:bg-slate-100"
      >
        <span className="flex w-full items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold text-slate-900">{BUCKET_LABEL[bucket]}</span>
            <span className="block text-[13px] tabular-nums text-slate-500">
              {`target ${summary.targetPct}% · ${formatSGD(summary.targetAmount)}`}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <span className="flex flex-col items-end">
              <span className="text-[15px] font-semibold tabular-nums text-slate-900">{formatSGD(summary.budgeted)}</span>
              <span className={`mt-0.5 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${PILL[over ? 'bad' : delta]}`}>
                {deltaPillText(summary, formatSGD)}
              </span>
            </span>
            <ChevronDown
              size={18}
              strokeWidth={1.75}
              aria-hidden
              className={`text-slate-400 transition-transform duration-200 ease-[var(--ease-out-soft)] motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
            />
          </span>
        </span>
        <span aria-hidden className="block h-1.5 w-full overflow-hidden rounded-full bg-chart-track">
          <span className={`block h-full rounded-full ${over ? 'bg-bad' : tone.fill}`} style={{ width: `${fraction * 100}%` }} />
        </span>
      </button>

      {open && (
        <ul id={panelId} className="divide-y divide-slate-200 border-t border-slate-200 px-4">
          {children}
        </ul>
      )}
    </section>
  );
}
