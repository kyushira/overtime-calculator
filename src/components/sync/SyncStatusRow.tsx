import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useNow, useSync } from '../../sync/useSync';
import { syncStatusText } from '../../sync/syncModel';

/** Small, quiet link on Home to the /sync screen. Shows link state and last sync time. */
export function SyncStatusRow() {
  const { ready, state, status } = useSync();
  const now = useNow();
  if (!ready) return null;
  return (
    <Link
      href="/sync"
      className="glass home-sync flex min-h-11 items-center justify-between gap-2 px-3 text-[13px] text-home-sub transition duration-150 ease-out hover:text-home-title active:scale-[0.99]"
    >
      <span className="truncate">{syncStatusText(state, status, now)}</span>
      <ChevronRight size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-home-chevron" />
    </Link>
  );
}
