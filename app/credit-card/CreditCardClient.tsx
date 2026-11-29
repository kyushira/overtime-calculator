'use client';

import dynamic from 'next/dynamic';

// The cards load from localStorage during render, so the page is client-only
// (same reason as SavingsClient). ssr:false is only allowed in a Client Component.
const CreditCardPage = dynamic(() => import('../../src/components/creditCard/CreditCardPage').then((m) => m.CreditCardPage), { ssr: false });

export default function CreditCardClient() {
  return <CreditCardPage />;
}
