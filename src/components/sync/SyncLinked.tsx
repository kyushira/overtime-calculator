import { useState } from 'react';
import { useNow, useSync } from '../../sync/useSync';
import { formatRelative } from '../../sync/syncModel';
import { Card, btnGhost, btnOutline, btnPrimary } from '../ui';

/** Linked view: the code, last-synced time, Sync now, and Unlink. */
export function SyncLinked() {
  const { state, status, error, syncNow, unlink } = useSync();
  const now = useNow();
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const code = state.code ?? '';
  const syncing = status === 'syncing';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied('ok');
    } catch {
      setCopied('failed');
    }
    window.setTimeout(() => setCopied(null), 2000);
  };

  const lastSynced = state.lastSyncedAt === null ? 'Not synced yet' : `Last synced ${formatRelative(state.checkedAt ?? state.lastSyncedAt, now)}`;

  return (
    <div className="mt-4 grid gap-4">
      <Card title={`Linked · ${code}`} subtitle="Use this code on your other devices to load the same data." index={0}>
        <div className="flex flex-wrap items-center gap-3">
          <p
            aria-label={`Sync code ${code.split('').join(' ')}`}
            className="font-mono text-[26px] font-semibold tracking-[0.14em] text-slate-900 tabular-nums"
          >
            {code}
          </p>
          <button type="button" className={btnOutline} onClick={() => void copy()}>
            Copy code
          </button>
        </div>
        <span role="status" aria-live="polite" className="mt-2 block text-[13px] text-slate-500">
          {copied === 'ok' ? 'Code copied.' : copied === 'failed' ? 'Copy failed. Select the code and copy it.' : ''}
        </span>
        <p className="mt-4 text-[13px] text-slate-500">{lastSynced}</p>
        {status === 'error' || status === 'offline' ? (
          <p role="alert" className="mt-1 text-[13px] text-bad">
            {error ?? 'Sync failed. Try again.'}
          </p>
        ) : status === 'conflict' ? (
          <p role="status" className="mt-1 text-[13px] text-bad">
            Sync is paused: this device and the online copy both changed. Press Sync now to choose which to keep.
          </p>
        ) : syncing ? (
          <p role="status" className="mt-1 text-[13px] text-slate-500">
            Syncing…
          </p>
        ) : null}
        <p className="mt-4 text-[12px] text-slate-400">
          Anyone with this code can read your synced data. Keep it private.
        </p>
      </Card>

      <Card title="Devices" subtitle="Sync now checks the online copy, then uploads or loads changes." index={1}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} onClick={() => void syncNow()} disabled={syncing}>
            Sync now
          </button>
          {confirming ? (
            <>
              <button type="button" className={btnOutline} onClick={() => { unlink(); setConfirming(false); }}>
                Unlink this device
              </button>
              <button type="button" className={btnGhost} onClick={() => setConfirming(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" className={btnOutline} onClick={() => setConfirming(true)}>
              Unlink
            </button>
          )}
        </div>
        {confirming && (
          <p className="mt-3 text-[13px] text-slate-500">
            Unlinking stops syncing on this device. Your data stays here.
          </p>
        )}
      </Card>
    </div>
  );
}
