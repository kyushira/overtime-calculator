'use client';

import dynamic from 'next/dynamic';

// The funds load from localStorage during render, so the page is client-only
// (same reason as SavingsClient). ssr:false is only allowed in a Client Component.
const SinkingFundsPage = dynamic(
  () => import('../../src/components/sinkingFunds/SinkingFundsPage').then((m) => m.SinkingFundsPage),
  { ssr: false },
);

export default function SinkingFundsClient() {
  return <SinkingFundsPage />;
}
