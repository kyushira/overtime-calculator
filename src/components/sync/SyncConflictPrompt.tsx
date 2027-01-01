import { useState } from 'react';
import type { ConflictChoice } from '../../sync/syncEngine';
import { formatRelative } from '../../sync/syncModel';
import { useNow, useSync } from '../../sync/useSync';
import { BottomSheet } from '../budget/BottomSheet';
import { btnGhost, btnOutline } from '../ui';

export interface ConflictDialogProps {
  uploaded: string;
  busy: boolean;
  error: string | null;
  onChoose(choice: ConflictChoice): void;
  onLater(): void;
}

/** Asks which copy to keep. Focus starts on "Decide later", so a stray Enter replaces nothing. */
export function ConflictDialog({ uploaded, busy, error, onChoose, onLater }: ConflictDialogProps) {
  return (
    <BottomSheet title="Which copy do you want to keep?" onClose={onLater}>
      <p className="text-[13px] text-slate-600">
        This device and the online copy (uploaded {uploaded}) are different, and choosing for you could lose changes.
        Nothing has been replaced yet. The copy you do not keep cannot be recovered.
      </p>
      <div className="mt-4 grid gap-3">
        <div>
          <button type="button" className={`${btnOutline} min-h-11 w-full`} disabled={busy} onClick={() => onChoose('local')}>
            Keep this device's data
          </button>
          <p className="mt-1 text-[12px] text-slate-500">
            Replaces the online copy. Your other devices will load this one.
          </p>
        </div>
        <div>
          <button type="button" className={`${btnOutline} min-h-11 w-full`} disabled={busy} onClick={() => onChoose('remote')}>
            Use the online copy
          </button>
          <p className="mt-1 text-[12px] text-slate-500">Replaces the data on this device.</p>
        </div>
        {error && (
          <p role="alert" className="text-[13px] text-bad">
            {error}
          </p>
        )}
        <button type="button" data-autofocus className={`${btnGhost} min-h-11`} onClick={onLater}>
          Decide later (sync stays paused)
        </button>
      </div>
    </BottomSheet>
  );
}

function OpenPrompt() {
  const { conflict, error, resolve, dismissPrompt } = useSync();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  if (!conflict) return null;

  const choose = async (choice: ConflictChoice) => {
    setBusy(true);
    await resolve(choice);
    setBusy(false);
  };

  return (
    <ConflictDialog
      uploaded={formatRelative(conflict.remoteUpdatedAt, now)}
      busy={busy}
      error={error}
      onChoose={(c) => void choose(c)}
      onLater={dismissPrompt}
    />
  );
}

/** Mounted once by SyncProvider, so the question can appear on any page. */
export function SyncConflictPrompt() {
  const { promptOpen } = useSync();
  return promptOpen ? <OpenPrompt /> : null;
}
