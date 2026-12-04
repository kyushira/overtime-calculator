/**
 * Maps a bank statement description to a receipt Category by keyword. Pure: no I/O.
 *
 * To teach the importer a new merchant, add a row to CATEGORY_RULES. Keywords are matched
 * case-insensitively on word boundaries, and when several keywords match the longest wins,
 * so GRABFOOD (Food) beats GRAB (Transport).
 */
import type { Category } from '../receipts/receiptsModel';

export interface CategoryRule {
  keyword: string;
  category: Category;
}

export const CATEGORY_RULES: CategoryRule[] = [
  // Food
  { keyword: 'FAIRPRICE', category: 'Food' },
  { keyword: 'NTUC', category: 'Food' },
  { keyword: 'COLD STORAGE', category: 'Food' },
  { keyword: 'SHENG SIONG', category: 'Food' },
  { keyword: 'GIANT', category: 'Food' },
  { keyword: 'DON DON DONKI', category: 'Food' },
  { keyword: 'GRABFOOD', category: 'Food' },
  { keyword: 'GRAB FOOD', category: 'Food' },
  { keyword: 'DELIVEROO', category: 'Food' },
  { keyword: 'FOODPANDA', category: 'Food' },
  { keyword: 'KOPITIAM', category: 'Food' },
  { keyword: 'HAWKER', category: 'Food' },
  { keyword: 'MCDONALD', category: 'Food' },
  { keyword: 'STARBUCKS', category: 'Food' },
  { keyword: 'TOAST BOX', category: 'Food' },
  { keyword: 'YA KUN', category: 'Food' },

  // Transport
  { keyword: 'SHELL', category: 'Transport' },
  { keyword: 'SPC', category: 'Transport' },
  { keyword: 'ESSO', category: 'Transport' },
  { keyword: 'CALTEX', category: 'Transport' },
  { keyword: 'EZ-LINK', category: 'Transport' },
  { keyword: 'EZLINK', category: 'Transport' },
  { keyword: 'SIMPLYGO', category: 'Transport' },
  { keyword: 'BUS/MRT', category: 'Transport' },
  { keyword: 'GRAB', category: 'Transport' },
  { keyword: 'COMFORTDELGRO', category: 'Transport' },
  { keyword: 'CDG', category: 'Transport' },
  { keyword: 'GOJEK', category: 'Transport' },
  { keyword: 'TADA', category: 'Transport' },

  // Shopping
  { keyword: 'SHOPEE', category: 'Shopping' },
  { keyword: 'LAZADA', category: 'Shopping' },
  { keyword: 'AMAZON', category: 'Shopping' },
  { keyword: 'QOO10', category: 'Shopping' },
  { keyword: 'TAOBAO', category: 'Shopping' },
  { keyword: 'UNIQLO', category: 'Shopping' },
  { keyword: 'IKEA', category: 'Shopping' },
  { keyword: 'COURTS', category: 'Shopping' },
  { keyword: 'CHALLENGER', category: 'Shopping' },

  // Bills
  { keyword: 'SP GROUP', category: 'Bills' },
  { keyword: 'SP SERVICES', category: 'Bills' },
  { keyword: 'SINGPOWER', category: 'Bills' },
  { keyword: 'SINGTEL', category: 'Bills' },
  { keyword: 'STARHUB', category: 'Bills' },
  { keyword: 'M1', category: 'Bills' },
  { keyword: 'GENECO', category: 'Bills' },
  { keyword: 'SENOKO', category: 'Bills' },
  { keyword: 'TOWN COUNCIL', category: 'Bills' },
  { keyword: 'IRAS', category: 'Bills' },
  { keyword: 'CPF', category: 'Bills' },

  // Entertainment
  { keyword: 'NETFLIX', category: 'Entertainment' },
  { keyword: 'SPOTIFY', category: 'Entertainment' },
  { keyword: 'DISNEY', category: 'Entertainment' },
  { keyword: 'YOUTUBE', category: 'Entertainment' },
  { keyword: 'STEAM', category: 'Entertainment' },
  { keyword: 'GOLDEN VILLAGE', category: 'Entertainment' },
  { keyword: 'SHAW', category: 'Entertainment' },
  { keyword: 'CATHAY', category: 'Entertainment' },

  // Health
  { keyword: 'GUARDIAN', category: 'Health' },
  { keyword: 'WATSONS', category: 'Health' },
  { keyword: 'UNITY', category: 'Health' },
  { keyword: 'RAFFLES MEDICAL', category: 'Health' },
  { keyword: 'POLYCLINIC', category: 'Health' },
  { keyword: 'DENTAL', category: 'Health' },
  { keyword: 'CLINIC', category: 'Health' },
  { keyword: 'MOUNT ELIZABETH', category: 'Health' },
  { keyword: 'MOUNT ALVERNIA', category: 'Health' },
];

/** Upper-case, single-spaced form used for both keywords and descriptions. */
function normalise(s: string): string {
  return s.toUpperCase().replace(/\s+/g, ' ').trim();
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Keyword must not be preceded or followed by a letter or digit. */
function matchesOnBoundary(haystack: string, keyword: string): boolean {
  const re = new RegExp(`(?<![A-Z0-9])${escapeRegex(keyword)}(?![A-Z0-9])`);
  return re.test(haystack);
}

export function categorise(desc: string): Category {
  const text = normalise(desc);
  let best: CategoryRule | null = null;
  for (const rule of CATEGORY_RULES) {
    const kw = normalise(rule.keyword);
    if (best !== null && kw.length <= normalise(best.keyword).length) continue;
    if (matchesOnBoundary(text, kw)) best = rule;
  }
  return best ? best.category : 'Other';
}
