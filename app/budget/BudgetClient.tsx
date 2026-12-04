'use client';

import dynamic from 'next/dynamic';

// Reads localStorage during render, so the screen is client-only (same reason as HealthClient).
// ssr:false is only allowed in a Client Component.
const BudgetPage = dynamic(() => import('../../src/components/budget/BudgetPage').then((m) => m.BudgetPage), { ssr: false });

export default function BudgetClient() {
  return <BudgetPage />;
}
