import { useState, type FormEvent } from 'react';
import { useSync } from '../../sync/useSync';
import { isValidCode, normalizeCode } from '../../sync/syncModel';
import { Card, btnOutline, btnPrimary, inputClass } from '../ui';

const CODE_ERROR = 'Enter the 8-character code, like K7P2-M9QX.';

/** Unlinked view: start a new link on this device, or join one with a code from another device. */
export function SyncUnlinked() {
  return (
    <div className="mt-4 grid gap-4">
      <CreateLinkCard />
      <EnterCodeCard />
    </div>
  );
}

function CreateLinkCard() {
  const { createLink } = useSync();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    const res = await createLink();
    // On success the page switches to the linked view, which shows the new code.
    if (!res.ok) {
      setError(res.error);
      setBusy(false);
    }
  };

  return (
    <Card title="Create link" subtitle="Start syncing from this device. You will get a code to use on your other devices." index={0}>
      <button type="button" className={btnPrimary} onClick={() => void create()} disabled={busy}>
        {busy ? 'Creating…' : 'Create link'}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-[13px] text-bad">
          {error}
        </p>
      )}
    </Card>
  );
}

function EnterCodeCard() {
  const { link } = useSync();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputId = 'sync-code-input';
  const errorId = 'sync-code-error';

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = normalizeCode(value);
    if (!isValidCode(code)) {
      setError(CODE_ERROR);
      return;
    }
    setBusy(true);
    setError(null);
    const res = await link(code, { pullFirst: true });
    // On success the app reloads with the synced data, so only the failure path resets the form.
    if (!res.ok) {
      setError(res.error);
      setBusy(false);
    }
  };

  return (
    <Card title="Enter code" subtitle="Already synced on another device? Enter its code to load the same data here." index={1}>
      <form onSubmit={(e) => void submit(e)} noValidate className="grid gap-3">
        <div className="block min-w-0">
          <label htmlFor={inputId} className="mb-1.5 block text-[13px] font-medium text-slate-700">
            Sync code
          </label>
          <input
            id={inputId}
            type="text"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            placeholder="K7P2-M9QX"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={`${inputClass(error ?? undefined)} font-mono uppercase tracking-[0.12em]`}
          />
          {error && (
            <span id={errorId} role="alert" className="mt-1 block text-xs text-bad">
              {error}
            </span>
          )}
        </div>
        <div>
          <button type="submit" className={btnOutline} disabled={busy}>
            {busy ? 'Linking…' : 'Link this device'}
          </button>
        </div>
      </form>
    </Card>
  );
}
