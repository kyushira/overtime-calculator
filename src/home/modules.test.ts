import { describe, expect, it } from 'vitest';
import { HOME_MODULES, legacyHashTarget } from './modules';

describe('HOME_MODULES', () => {
  it('lists the four modules in the agreed order with titles', () => {
    expect(HOME_MODULES.map((m) => m.title)).toEqual(['Salary & OT', 'My Car', 'Budgeting', 'Subscriptions']);
  });

  it('has all four modules active, with routes in list order', () => {
    const active = HOME_MODULES.filter((m) => m.status === 'active');
    expect(active).toHaveLength(4);
    expect(active.map((m) => m.href)).toEqual(['/pay', '/car', '/budget', '/subscriptions']);
  });

  it('routes Budgeting to /budget with the PieChart icon', () => {
    const ids = HOME_MODULES.map((m) => m.id);
    const at = ids.indexOf('budget');
    expect(HOME_MODULES[at]).toMatchObject({ href: '/budget', status: 'active', icon: 'PieChart' });
  });

  it('has no coming-soon modules left', () => {
    expect(HOME_MODULES.filter((m) => m.status === 'soon')).toHaveLength(0);
  });

  it('has unique ids', () => {
    const ids = HOME_MODULES.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('legacyHashTarget', () => {
  it('maps the car hash to its route', () => {
    expect(legacyHashTarget('#car')).toBe('/car');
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

  it('returns null for empty or unknown hashes, including removed modules', () => {
    expect(legacyHashTarget('')).toBeNull();
    expect(legacyHashTarget('#')).toBeNull();
    expect(legacyHashTarget('#nope')).toBeNull();
    expect(legacyHashTarget('#savings')).toBeNull();
    expect(legacyHashTarget('#tax')).toBeNull();
  });
});
