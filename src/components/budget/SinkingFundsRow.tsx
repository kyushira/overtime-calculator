import Link from 'next/link';
import { useId, useState } from 'react';
import type { SinkingFundRow } from '../../budget/budgetModel';
import { formatSGD } from '../../budget/budgetView';
import { ItemRow } from './ItemRow';

/** Saved-so-far ring: a track with a good-coloured arc. The label carries the number. */
function SavedRing({ fraction }: { fraction: number }) {
  return (
    <svg role="img" aria-label={`${Math.round(fraction * 100)}% saved so far`} viewBox="0 0 36 36" className="size-9 shrink-0 -rotate-90">
      <circle cx="18" cy="18" r="15" fill="none" strokeWidth="4" className="stroke-chart-track" />
      {fraction > 0 && (
        <circle
          cx="18"
          cy="18"
          r="15"
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${fraction * 100} 100`}
          className="stroke-good"
        />
      )}
    </svg>
  );
}

/** One fund: "Road tax S$742/yr → S$62/mo · due Mar", its ring, and a My Car chip when linked. */
function FundLine({ fund }: { fund: SinkingFundRow }) {
  return (
    <li className="flex min-h-[52px] items-center gap-3 py-2">
      <SavedRing fraction={fund.savedFraction} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-sm font-medium text-slate-900">{fund.name}</span>
          {fund.linked === 'car' && (
            <Link
              href="/car"
              className="inline-flex min-h-7 items-center rounded-full bg-blue-bg px-2.5 text-xs font-medium text-blue transition duration-150 ease-out hover:brightness-95 active:scale-[0.97]"
            >
              My Car
            </Link>
          )}
        </span>
        <span className="block text-xs tabular-nums text-slate-500">
          {`${formatSGD(fund.annual)}/yr → ${formatSGD(fund.monthly)}/mo · due ${fund.dueLabel}`}
        </span>
      </span>
    </li>
  );
}

/**
 * The grouped sub-row in Needs: "Set aside yearly costs · S$185/mo". Expands to each fund.
 * The fund list is read-only here; editing a fund is wired with the category sheet.
 */
export function SinkingFundsRow({ funds, monthly }: { funds: SinkingFundRow[]; monthly: number }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const count = funds.length;
  return (
    <ItemRow
      icon="CalendarClock"
      bucket="needs"
      name="Set aside yearly costs"
      meta={`${count} ${count === 1 ? 'fund' : 'funds'} · yearly bills`}
      amount={`${formatSGD(monthly)}/mo`}
      onPress={() => setOpen((o) => !o)}
      expanded={open}
      panelId={panelId}
    >
      {open && (
        <ul id={panelId} className="mb-2 ml-12 divide-y divide-slate-200 rounded-lg bg-slate-50 px-3">
          {funds.map((f) => (
            <FundLine key={f.id} fund={f} />
          ))}
        </ul>
      )}
    </ItemRow>
  );
}
