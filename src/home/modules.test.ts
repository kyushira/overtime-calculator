import { describe, expect, it } from 'vitest';
import { HOME_MODULES, legacyHashTarget } from './modules';

describe('HOME_MODULES', () => {
  it('lists the eleven modules in the agreed order with titles', () => {
    expect(HOME_MODULES.map((m) => m.title)).toEqual([
      'Salary & OT',
      'My Car',
      'Tax Claim',
      'Savings',
      'Loans',
      'Sinking Funds',
      'Credit Card',
      'Subscriptions',
      'Health',
      'Budgeting',
      'Receipt Tracker',
    ]);
  });

  it('has all eleven modules active, with routes in list order', () => {
    const active = HOME_MODULES.filter((m) => m.status === 'active');
    expect(active).toHaveLength(11);
    expect(active.map((m) => m.href)).toEqual([
      '/pay',
      '/car',
      '/tax',
      '/savings',
      '/loans',
      '/sinking-funds',
      '/credit-card',
      '/subscriptions',
      '/health',
      '/budget',
      '/receipts',
    ]);
  });

  it('places Budgeting immediately before Receipt Tracker and routes it to /budget', () => {
    const ids = HOME_MODULES.map((m) => m.id);
    const at = ids.indexOf('budget');
    expect(ids[at + 1]).toBe('receipts');
    expect(HOME_MODULES[at]).toMatchObject({ href: '/budget', status: 'active', icon: 'PieChart' });
  });

  it('has no coming-soon modules left', () => {
    expect(HOME_MODULES.filter((m) => m.status === 'soon')).toHaveLength(0);
  });

  it('routes loans, sinking funds and credit card to their pages', () => {
    const byId = (id: string) => HOME_MODULES.find((m) => m.id === id);
    expect(byId('loans')?.href).toBe('/loans');
    expect(byId('sinking')?.href).toBe('/sinking-funds');
    expect(byId('credit-card')?.href).toBe('/credit-card');
  });

  it('has unique ids', () => {
    const ids = HOME_MODULES.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('legacyHashTarget', () => {
  it('maps car and tax hashes to their routes', () => {
    expect(legacyHashTarget('#car')).toBe('/car');
    expect(legacyHashTarget('#tax')).toBe('/tax');
    expect(legacyHashTarget('#/car')).toBe('/car');
  });

  it('maps pay sub-tab hashes to /pay#tab', () => {
    expect(legacyHashTarget('#calculator')).toBe('/pay#calculator');
    expect(legacyHashTarget('#breakdown')).toBe('/pay#breakdown');
    expect(legacyHashTarget('#target')).toBe('/pay#target');
    expect(legacyHashTarget('#months')).toBe('/pay#months');
    expect(legacyHashTarget('#settings')).toBe('/pay#settings');
  });

  it('is case-insensitive', () => {
    expect(legacyHashTarget('#Months')).toBe('/pay#months');
  });

  it('returns null for empty or unknown hashes', () => {
    expect(legacyHashTarget('')).toBeNull();
    expect(legacyHashTarget('#')).toBeNull();
    expect(legacyHashTarget('#nope')).toBeNull();
    expect(legacyHashTarget('#savings')).toBeNull();
  });
});
