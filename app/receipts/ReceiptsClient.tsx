'use client';

import dynamic from 'next/dynamic';

// Reads localStorage during render, so the screen is client-only (same reason as
// SubscriptionsClient and CreditCardPage). ssr:false is only allowed in a Client Component.
const ReceiptsPage = dynamic(() => import('../../src/components/receipts/ReceiptsPage').then((m) => m.ReceiptsPage), {
  ssr: false,
});

export default function ReceiptsClient() {
  return <ReceiptsPage />;
}
