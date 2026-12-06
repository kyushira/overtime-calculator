import { ModuleHeader } from '../ModuleHeader';
import { useSync } from '../../sync/useSync';
import { SyncLinked } from './SyncLinked';
import { SyncUnlinked } from './SyncUnlinked';

/** The /sync screen: create or join a link, or manage the linked device. */
export function SyncPage() {
  const { ready, linked } = useSync();
  return (
    <div className="app-bg min-h-screen bg-page text-slate-900">
      <ModuleHeader title="Sync" blurb="Keep your data on your devices" />
      <main className="mx-auto max-w-xl px-3 pt-4 pb-10 sm:px-6 sm:pt-6">
        <p className="text-[13px] text-slate-500">
          Your data is encrypted on this device before it syncs. The server only ever stores ciphertext.
        </p>
        {ready && (linked ? <SyncLinked /> : <SyncUnlinked />)}
      </main>
    </div>
  );
}
