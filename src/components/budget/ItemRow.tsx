import { Bus, CalendarClock, Clapperboard, HeartPulse, PiggyBank, Receipt, Repeat, ShoppingBag, Tag, Utensils, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Bucket } from '../../budget/budgetModel';
import { BUCKET_TONE } from '../../budget/budgetTones';
import type { CategoryIconKey } from '../../budget/budgetView';

const ICONS: Record<CategoryIconKey, LucideIcon> = {
  Utensils,
  Bus,
  Receipt,
  HeartPulse,
  Clapperboard,
  ShoppingBag,
  PiggyBank,
  Repeat,
  CalendarClock,
  Tag,
};

/**
 * One 52px row in a bucket: icon in the bucket's tint, name, a small meta line and the amount on
 * the right. With onPress the row is a button; children render under it (e.g. an expanded list).
 */
export function ItemRow({ icon, bucket, name, meta, amount, onPress, expanded, panelId, children }: {
  icon: CategoryIconKey;
  bucket: Bucket;
  name: string;
  meta: string;
  amount: string;
  onPress?: () => void;
  /** Set on a row that expands a panel. aria-controls points at the panel only while it is rendered. */
  expanded?: boolean;
  panelId?: string;
  children?: ReactNode;
}) {
  const Icon = ICONS[icon];
  const inner = (
    <>
      <span aria-hidden className={`grid size-9 shrink-0 place-items-center rounded-full ${BUCKET_TONE[bucket].chip}`}>
        <Icon size={18} strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="truncate text-[15px] font-medium text-slate-900">{name}</span>
        </span>
        <span className="block truncate text-xs text-slate-500">{meta}</span>
      </span>
      <span className="shrink-0 text-right text-[15px] font-semibold tabular-nums text-slate-900">{amount}</span>
    </>
  );
  const base = 'flex min-h-[52px] w-full items-center gap-3 py-2';
  return (
    <li>
      {onPress ? (
        <button
          type="button"
          onClick={onPress}
          aria-expanded={expanded}
          aria-controls={expanded && panelId ? panelId : undefined}
          className={`${base} rounded-lg text-left transition duration-150 ease-out hover:bg-slate-50 active:bg-slate-100`}
        >
          {inner}
        </button>
      ) : (
        <div className={base}>{inner}</div>
      )}
      {children}
    </li>
  );
}
