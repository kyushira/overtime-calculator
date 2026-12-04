/**
 * Parses a JSON receipts file (an array shaped like stored receipts) into import drafts. Pure: no
 * I/O. Each row goes through the same sanitiser as stored data, so a row is kept only if it would
 * also survive a reload. The caller supplies makeId for rows without a usable id.
 */
import type { Receipt } from '../receipts/receiptsModel';
import { sanitiseOne } from '../receipts/receiptsModel';
import type { ImportDraft } from './importModel';

const NOT_RECEIPTS = 'Not a recognisable receipts file.';
const NONE_VALID = 'No valid receipts found in this file.';

export type ParseReceiptsJsonResult = { ok: true; drafts: ImportDraft[] } | { ok: false; error: string };

/** Plain objects missing a non-blank string id get a fresh one; anything else passes through. */
function withUsableId(item: unknown, makeId: () => string): unknown {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) return item;
  const rec = item as Record<string, unknown>;
  if (typeof rec.id === 'string' && rec.id.trim() !== '') return item;
  return { ...rec, id: makeId() };
}

function toDraft(r: Receipt): ImportDraft {
  return {
    id: r.id,
    merchant: r.merchant,
    date: r.date,
    amount: r.amount,
    category: r.category,
    ...(r.note !== undefined ? { note: r.note } : {}),
  };
}

export function parseReceiptsJson(text: string, makeId: () => string): ParseReceiptsJsonResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: NOT_RECEIPTS };
  }
  if (!Array.isArray(parsed)) return { ok: false, error: NOT_RECEIPTS };

  const drafts: ImportDraft[] = [];
  for (const item of parsed) {
    const r = sanitiseOne(withUsableId(item, makeId));
    // Zero is valid for storage but a zero-amount import row is noise, so it is dropped here.
    if (r && r.amount > 0) drafts.push(toDraft(r));
  }
  if (drafts.length === 0) return { ok: false, error: NONE_VALID };
  return { ok: true, drafts };
}
