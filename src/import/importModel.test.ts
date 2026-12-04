import { describe, expect, it } from 'vitest';
import type { Receipt } from '../receipts/receiptsModel';
import {
  dedupeKey,
  draftsToReceipts,
  mergeImport,
  txnsToDrafts,
  type ImportDraft,
} from './importModel';
import type { BankTxn } from './dbsMap';

function txn(over: Partial<BankTxn> & { desc: string }): BankTxn {
  return { date: '2026-11-05', debit: 0, credit: 0, ...over };
}

function receipt(over: Partial<Receipt> & { id: string }): Receipt {
  return { merchant: 'Shop', amount: 10, date: '2026-11-05', category: 'Other', ...over };
}

function draft(over: Partial<ImportDraft>): ImportDraft {
  return { merchant: 'Shop', date: '2026-11-05', amount: 10, category: 'Other', ...over };
}

describe('txnsToDrafts', () => {
  it('ignores credits and keeps only outflows', () => {
    const drafts = txnsToDrafts([
      txn({ desc: 'SALARY', credit: 3000 }),
      txn({ desc: 'NTUC FAIRPRICE', debit: 12.5 }),
    ]);
    expect(drafts).toEqual([{ merchant: 'NTUC FAIRPRICE', date: '2026-11-05', amount: 12.5, category: 'Food' }]);
  });

  it('rounds the amount to cents', () => {
    const [d] = txnsToDrafts([txn({ desc: 'SHELL', debit: 0.1 + 0.2 })]);
    expect(d.amount).toBe(0.3);
  });

  it('collapses whitespace in the merchant and trims it', () => {
    const [d] = txnsToDrafts([txn({ desc: '  SHELL    KALLANG  ', debit: 5 })]);
    expect(d.merchant).toBe('SHELL KALLANG');
  });

  it('truncates the merchant to 80 characters', () => {
    const [d] = txnsToDrafts([txn({ desc: 'X'.repeat(120), debit: 5 })]);
    expect(d.merchant).toHaveLength(80);
  });

  it('falls back to Bank transaction when the description is blank', () => {
    const [d] = txnsToDrafts([txn({ desc: '   ', debit: 5 })]);
    expect(d.merchant).toBe('Bank transaction');
  });

  it('categorises from the description', () => {
    const [d] = txnsToDrafts([txn({ desc: 'GRABFOOD*A1', debit: 9 })]);
    expect(d.category).toBe('Food');
  });
});

describe('dedupeKey', () => {
  it('joins date, lower-cased single-spaced merchant and amount in cents', () => {
    expect(dedupeKey({ date: '2026-11-05', merchant: '  NTUC   Fairprice ', amount: 12.5 })).toBe(
      '2026-11-05|ntuc fairprice|1250',
    );
  });

  it('treats amounts that round to the same cent as equal', () => {
    const a = dedupeKey({ date: '2026-11-05', merchant: 'Shop', amount: 12.499 });
    const b = dedupeKey({ date: '2026-11-05', merchant: 'Shop', amount: 12.5 });
    expect(a).toBe(b);
  });
});

describe('mergeImport', () => {
  it('adds every draft when nothing exists yet', () => {
    const drafts = [draft({ merchant: 'A' }), draft({ merchant: 'B' })];
    expect(mergeImport([], drafts)).toEqual({ added: drafts, skipped: 0 });
  });

  it('re-importing the same statement adds nothing', () => {
    const drafts = [draft({ merchant: 'A' }), draft({ merchant: 'B', amount: 3 })];
    const existing = draftsToReceipts(drafts, () => 'id');
    expect(mergeImport(existing, drafts)).toEqual({ added: [], skipped: 2 });
  });

  it('adds two identical same-day purchases in one file, both on the first import', () => {
    const coffee = draft({ merchant: 'Toast Box', amount: 4.5 });
    expect(mergeImport([], [coffee, coffee])).toEqual({ added: [coffee, coffee], skipped: 0 });
  });

  it('skips only the overlap when a later statement partly repeats earlier rows', () => {
    const jan = draft({ merchant: 'Jan', date: '2026-11-01' });
    const feb = draft({ merchant: 'Feb', date: '2026-11-02' });
    const newer = draft({ merchant: 'New', date: '2026-11-03' });
    const existing = draftsToReceipts([jan, feb], () => 'id');
    expect(mergeImport(existing, [jan, feb, newer])).toEqual({ added: [newer], skipped: 2 });
  });

  it('matches existing receipts case-insensitively and by cents', () => {
    const existing = [receipt({ id: '1', merchant: 'ntuc  fairprice', amount: 12.5, date: '2026-11-05' })];
    const incoming = [draft({ merchant: 'NTUC FAIRPRICE', amount: 12.499 })];
    expect(mergeImport(existing, incoming)).toEqual({ added: [], skipped: 1 });
  });

  it('counts existing duplicates so a single existing copy absorbs only one incoming copy', () => {
    const coffee = draft({ merchant: 'Toast Box', amount: 4.5 });
    const existing = draftsToReceipts([coffee], () => 'id');
    expect(mergeImport(existing, [coffee, coffee])).toEqual({ added: [coffee], skipped: 1 });
  });
});

describe('draftsToReceipts', () => {
  it('maps each draft to a receipt with a fresh id', () => {
    let n = 0;
    const out = draftsToReceipts(
      [draft({ merchant: 'A', amount: 1, category: 'Food' }), draft({ merchant: 'B', amount: 2 })],
      () => `id-${++n}`,
    );
    expect(out).toEqual([
      { id: 'id-1', merchant: 'A', amount: 1, date: '2026-11-05', category: 'Food' },
      { id: 'id-2', merchant: 'B', amount: 2, date: '2026-11-05', category: 'Other' },
    ]);
  });

  it('keeps a draft id when nothing else uses it', () => {
    const out = draftsToReceipts([draft({ id: 'json-1', merchant: 'A' })], () => 'fresh');
    expect(out[0].id).toBe('json-1');
  });

  it('replaces a draft id that is already taken by an existing receipt', () => {
    const out = draftsToReceipts([draft({ id: 'json-1' })], () => 'fresh', new Set(['json-1']));
    expect(out[0].id).toBe('fresh');
  });

  it('replaces a repeated draft id within one batch after its first use', () => {
    const out = draftsToReceipts(
      [draft({ id: 'dup', merchant: 'A' }), draft({ id: 'dup', merchant: 'B' })],
      () => 'fresh',
    );
    expect(out.map((r) => r.id)).toEqual(['dup', 'fresh']);
  });

  it('carries a non-empty note onto the receipt', () => {
    const out = draftsToReceipts([draft({ note: 'team lunch' })], () => 'fresh');
    expect(out[0].note).toBe('team lunch');
  });

  it('leaves note off the receipt when the draft has none', () => {
    const out = draftsToReceipts([draft({})], () => 'fresh');
    expect(out[0]).not.toHaveProperty('note');
  });

  it('gives CSV-style drafts (no id) a generated id', () => {
    let n = 0;
    const out = draftsToReceipts([draft({ merchant: 'A' }), draft({ merchant: 'B' })], () => `csv-${++n}`);
    expect(out.map((r) => r.id)).toEqual(['csv-1', 'csv-2']);
  });
});
