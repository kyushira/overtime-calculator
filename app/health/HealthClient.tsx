'use client';

import dynamic from 'next/dynamic';

// The items load from localStorage during render, so the page is client-only
// (same reason as CreditCardClient). ssr:false is only allowed in a Client Component.
const HealthPage = dynamic(() => import('../../src/components/health/HealthPage').then((m) => m.HealthPage), { ssr: false });

export default function HealthClient() {
  return <HealthPage />;
}
