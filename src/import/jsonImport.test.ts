import { describe, expect, it } from 'vitest';
import { parseReceiptsJson } from './jsonImport';

const NOT_RECEIPTS = 'Not a recognisable receipts file.';
const NONE_VALID = 'No valid receipts found in this file.';

/** Deterministic ids: gen-1, gen-2, ... in the order makeId is called. */
function counterId() {
  let n = 0;
  return () => `gen-${++n}`;
}

describe('parseReceiptsJson', () => {
  it('parses a valid array into drafts, keeping fields, category and note', () => {
    const text = JSON.stringify([
      { id: 'a1', merchant: '  NTUC FairPrice ', amount: 12.5, date: '2026-11-05', category: 'Food', note: ' weekly shop ' },
    ]);
    expect(parseReceiptsJson(text, counterId())).toEqual({
      ok: true,
      drafts: [{ id: 'a1', merchant: 'NTUC FairPrice', amount: 12.5, date: '2026-11-05', category: 'Food', note: 'weekly shop' }],
    });
  });

  it('leaves out note when the row has none', () => {
    const text = JSON.stringify([{ id: 'a1', merchant: 'Shop', amount: 3, date: '2026-11-05', category: 'Food' }]);
    const result = parseReceiptsJson(text, counterId());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.drafts[0]).not.toHaveProperty('note');
  });

  it('drops malformed rows and keeps the valid ones', () => {
    const text = JSON.stringify([
      { id: 'bad-1', merchant: '   ', amount: 5, date: '2026-11-05' },
      { id: 'bad-2', amount: 5, date: '2026-11-05' },
      { id: 'bad-3', merchant: 'Zero', amount: 0, date: '2026-11-05' },
      { id: 'bad-4', merchant: 'Neg', amount: -4, date: '2026-11-05' },
      { id: 'bad-5', merchant: 'Str', amount: '12.5', date: '2026-11-05' },
      { id: 'bad-6', merchant: 'Null', amount: null, date: '2026-11-05' },
      { id: 'bad-7', merchant: 'Bad date', amount: 5, date: '2026-13-40' },
      { id: 'bad-8', merchant: 'Slash date', amount: 5, date: '12/01/2026' },
      null,
      5,
      { id: 'ok', merchant: 'Valid', amount: 5, date: '2026-11-05' },
    ]);
    const result = parseReceiptsJson(text, counterId());
    expect(result).toEqual({
      ok: true,
      drafts: [{ id: 'ok', merchant: 'Valid', amount: 5, date: '2026-11-05', category: 'Other' }],
    });
  });

  it('gives a generated id to rows whose id is missing, blank or not a string, and keeps a provided id', () => {
    const text = JSON.stringify([
      { merchant: 'Missing', amount: 1, date: '2026-11-05' },
      { id: '   ', merchant: 'Blank', amount: 2, date: '2026-11-05' },
      { id: 42, merchant: 'Number', amount: 3, date: '2026-11-05' },
      { id: 'keep', merchant: 'Kept', amount: 4, date: '2026-11-05' },
    ]);
    const result = parseReceiptsJson(text, counterId());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.drafts.map((d) => d.id)).toEqual(['gen-1', 'gen-2', 'gen-3', 'keep']);
  });

  it('maps an unknown or missing category to Other', () => {
    const text = JSON.stringify([
      { id: 'a', merchant: 'Unknown', amount: 1, date: '2026-11-05', category: 'Groceries' },
      { id: 'b', merchant: 'Missing', amount: 2, date: '2026-11-05' },
    ]);
    const result = parseReceiptsJson(text, counterId());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.drafts.map((d) => d.category)).toEqual(['Other', 'Other']);
  });

  it('rejects text that is not valid JSON', () => {
    expect(parseReceiptsJson('[{"merchant":', counterId())).toEqual({ ok: false, error: NOT_RECEIPTS });
  });

  it('rejects JSON that is not an array (object, string, number, null)', () => {
    const id = counterId();
    expect(parseReceiptsJson('{"id":"x"}', id)).toEqual({ ok: false, error: NOT_RECEIPTS });
    expect(parseReceiptsJson('"hello"', id)).toEqual({ ok: false, error: NOT_RECEIPTS });
    expect(parseReceiptsJson('42', id)).toEqual({ ok: false, error: NOT_RECEIPTS });
    expect(parseReceiptsJson('null', id)).toEqual({ ok: false, error: NOT_RECEIPTS });
  });

  it('reports no valid receipts for an empty array', () => {
    expect(parseReceiptsJson('[]', counterId())).toEqual({ ok: false, error: NONE_VALID });
  });

  it('reports no valid receipts when every row is invalid', () => {
    const text = JSON.stringify([{ merchant: 'Zero', amount: 0, date: '2026-11-05' }, null]);
    expect(parseReceiptsJson(text, counterId())).toEqual({ ok: false, error: NONE_VALID });
  });
});
