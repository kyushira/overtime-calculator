/**
 * Home module list: the ordered tiles on the Finance home page. Pure data and
 * functions, no React, so the order, routes and legacy-hash mapping can be tested.
 */

export type ModuleStatus = 'active' | 'soon';

export type ModuleIconName = 'Wallet' | 'Car' | 'Repeat' | 'PieChart';

export interface HomeModule {
  id: string;
  title: string;
  subtitle: string;
  /** Route for active modules; null for modules that are not built yet. */
  href: string | null;
  status: ModuleStatus;
  icon: ModuleIconName;
}

export const HOME_MODULES: readonly HomeModule[] = [
  { id: 'pay', title: 'Salary & OT', subtitle: 'Overtime, shift & CPF', href: '/pay', status: 'active', icon: 'Wallet' },
  { id: 'car', title: 'My Car', subtitle: 'COE, loan & sgcarmart', href: '/car', status: 'active', icon: 'Car' },
  { id: 'budget', title: 'Budgeting', subtitle: 'Plan monthly spend by category', href: '/budget', status: 'active', icon: 'PieChart' },
  { id: 'subscriptions', title: 'Subscriptions', subtitle: 'Active plans & cards used', href: '/subscriptions', status: 'active', icon: 'Repeat' },
];

/** Pay sub-tabs that moved from #hash on the old single page to /pay#hash. */
const PAY_HASH_TABS = ['calculator', 'breakdown', 'target', 'months', 'settings'] as const;

/**
 * Maps a hash from the old single-page app (#car, #breakdown, ...) to the
 * new route, so existing bookmarks still open the right screen. Null when the
 * hash is not a known old tab (the home page then stays as it is).
 */
export function legacyHashTarget(hash: string): string | null {
  const s = (hash ?? '').replace(/^#\/?/, '').toLowerCase();
  if (s === 'car') return '/car';
  if ((PAY_HASH_TABS as readonly string[]).includes(s)) return `/pay#${s}`;
  return null;
}
