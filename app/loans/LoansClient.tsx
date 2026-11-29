'use client';

import dynamic from 'next/dynamic';

// The loans load from localStorage during render, so the page is client-only
// (same reason as SavingsClient). ssr:false is only allowed in a Client Component.
const LoansPage = dynamic(() => import('../../src/components/loans/LoansPage').then((m) => m.LoansPage), { ssr: false });

export default function LoansClient() {
  return <LoansPage />;
}
