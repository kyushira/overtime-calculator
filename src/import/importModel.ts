/**
 * Turns bank transactions into receipt drafts and merges them into existing receipts without
 * creating duplicates. Pure: no I/O. The caller supplies ids, so tests stay deterministic.
 */
import { categorise } from './categorise';
import type { BankTxn } from './dbsMap';
import type { Category, Receipt } from '../receipts/receiptsModel';

export interface ImportDraft {
  /** Set when the source already carries a receipt id (JSON import). CSV drafts leave it unset. */
  id?: string;
  merchant: string;
  date: string;
  amount: number;
  category: Category;
  note?: string;
}

const MAX_MERCHANT = 80;
const FALLBACK_MERCHANT = 'Bank transaction';

function collapse(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/** Outflows only (debit > 0). Credits are ignored. */
export function txnsToDrafts(txns: readonly BankTxn[]): ImportDraft[] {
  const drafts: ImportDraft[] = [];
  for (const t of txns) {
    if (!(t.debit > 0)) continue;
    const cleaned = collapse(t.desc).slice(0, MAX_MERCHANT);
    drafts.push({
      merchant: cleaned === '' ? FALLBACK_MERCHANT : cleaned,
      date: t.date,
      amount: Math.round(t.debit * 100) / 100,
      category: categorise(t.desc),
    });
  }
  return drafts;
}

/** Identity used to recognise a transaction that is already stored. */
export function dedupeKey(r: { date: string; merchant: string; amount: number }): string {
  return `${r.date}|${collapse(r.merchant).toLowerCase()}|${Math.round(r.amount * 100)}`;
}

/**
 * Multiset dedupe against existing receipts only. Each stored receipt can absorb one matching
 * draft. Two identical purchases in a single file therefore both import on the first run,
 * and re-importing the same file adds nothing.
 */
export function mergeImport(
  existing: readonly Receipt[],
  drafts: readonly ImportDraft[],
): { added: ImportDraft[]; skipped: number } {
  const counts = new Map<string, number>();
  for (const r of existing) {
    const key = dedupeKey(r);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const added: ImportDraft[] = [];
  let skipped = 0;
  for (const d of drafts) {
    const key = dedupeKey(d);
    const n = counts.get(key) ?? 0;
    if (n > 0) {
      counts.set(key, n - 1);
      skipped++;
    } else {
      added.push(d);
    }
  }
  return { added, skipped };
}

/**
 * Builds receipts from drafts. A draft's own id is kept when it is set, not in `takenIds` (ids
 * already stored), and not used earlier in this batch; otherwise a fresh id is made.
 */
export function draftsToReceipts(
  drafts: readonly ImportDraft[],
  makeId: () => string,
  takenIds: ReadonlySet<string> = new Set(),
): Receipt[] {
  const used = new Set<string>();
  return drafts.map((d) => {
    const id = d.id && !takenIds.has(d.id) && !used.has(d.id) ? d.id : makeId();
    used.add(id);
    const receipt: Receipt = {
      id,
      merchant: d.merchant,
      amount: d.amount,
      date: d.date,
      category: d.category,
    };
    if (d.note) receipt.note = d.note;
    return receipt;
  });
}
