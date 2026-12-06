'use client';

import dynamic from 'next/dynamic';

// Reads the sync state from localStorage after mount, so the screen is client-only
// (same reason as SubscriptionsClient). ssr:false is only allowed in a Client Component.
const SyncPage = dynamic(() => import('../../src/components/sync/SyncPage').then((m) => m.SyncPage), { ssr: false });

export default function SyncClient() {
  return <SyncPage />;
}
