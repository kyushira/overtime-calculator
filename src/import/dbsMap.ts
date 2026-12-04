/**
 * Maps DBS bank statement CSV rows (already parsed into cells) to bank transactions.
 * Pure: no I/O. Column detection is by header text, so the layout can vary between exports.
 */
import { parseStatementDate } from './dates';

export interface BankTxn {
  /** yyyy-mm-dd */
  date: string;
  desc: string;
  debit: number;
  credit: number;
}

export type MapResult = { ok: true; txns: BankTxn[] } | { ok: false; error: string };

const HEADER_SCAN_ROWS = 15;
const NO_HEADER_ERROR =
  'No recognisable header row (need a Date column and a Debit/Credit or Amount column).';

/**
 * Parses one amount cell. Strips $, SGD, commas and spaces. Parentheses or a leading minus
 * mean negative. Blank or unparseable text is 0.
 */
export function parseAmount(s: string): number {
  let t = s.replace(/SGD|\$|,|\s/gi, '');
  let negative = false;
  if (/^\(.*\)$/.test(t)) {
    negative = true;
    t = t.slice(1, -1);
  }
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return 0;
  const n = Number(t);
  if (!Number.isFinite(n)) return 0;
  return negative ? -Math.abs(n) : n;
}

interface Columns {
  date: number;
  desc: number[];
  debit: number | null;
  credit: number | null;
  amount: number | null;
}

/** Index of the first cell whose text matches `re` and is not already in `used`. */
function firstFree(cells: string[], re: RegExp, used: Set<number>): number | null {
  for (let i = 0; i < cells.length; i++) {
    if (!used.has(i) && re.test(cells[i].trim())) return i;
  }
  return null;
}

/** Column map for a header row, or null when the row is not a usable header. */
function mapHeader(header: string[]): Columns | null {
  const cells = header.map((c) => c.trim());
  const used = new Set<number>();

  // Prefer a date column that is not the value date. Fall back to any date column.
  let date: number | null = null;
  for (let i = 0; i < cells.length; i++) {
    if (/date/i.test(cells[i]) && !/value/i.test(cells[i])) {
      date = i;
      break;
    }
  }
  if (date === null) date = firstFree(cells, /date/i, used);
  if (date === null) return null;
  used.add(date);

  const debit = firstFree(cells, /debit|withdraw/i, used);
  if (debit !== null) used.add(debit);
  const credit = firstFree(cells, /credit|deposit/i, used);
  if (credit !== null) used.add(credit);

  // A single signed amount column only applies when there are no separate debit/credit columns.
  let amount: number | null = null;
  if (debit === null && credit === null) {
    amount = firstFree(cells, /amount/i, used);
    if (amount === null) return null;
    used.add(amount);
  }

  const desc: number[] = [];
  for (let i = 0; i < cells.length; i++) {
    if (!used.has(i) && /description|details|transaction|particulars|narrative|reference/i.test(cells[i])) {
      desc.push(i);
    }
  }

  return { date, desc, debit, credit, amount };
}

export function mapDbsRows(rows: string[][]): MapResult {
  let headerIndex = -1;
  let columns: Columns | null = null;
  const scanTo = Math.min(rows.length, HEADER_SCAN_ROWS);
  for (let r = 0; r < scanTo; r++) {
    const row = rows[r];
    const hasDate = row.some((c) => /date/i.test(c));
    const hasMoney = row.some((c) => /debit|withdraw|credit|deposit|amount/i.test(c));
    if (!hasDate || !hasMoney) continue;
    columns = mapHeader(row);
    if (columns) {
      headerIndex = r;
      break;
    }
  }
  if (headerIndex < 0 || columns === null) return { ok: false, error: NO_HEADER_ERROR };

  const txns: BankTxn[] = [];
  for (const row of rows.slice(headerIndex + 1)) {
    const date = parseStatementDate(row[columns.date] ?? '');
    if (date === null) continue;

    const desc = columns.desc
      .map((i) => (row[i] ?? '').trim())
      .filter((v) => v !== '')
      .join(' ');

    let debit = 0;
    let credit = 0;
    if (columns.debit !== null || columns.credit !== null) {
      // Separate columns are unsigned by design, so take the magnitude.
      if (columns.debit !== null) debit = Math.abs(parseAmount(row[columns.debit] ?? ''));
      if (columns.credit !== null) credit = Math.abs(parseAmount(row[columns.credit] ?? ''));
    } else if (columns.amount !== null) {
      const signed = parseAmount(row[columns.amount] ?? '');
      if (signed < 0) debit = -signed;
      else if (signed > 0) credit = signed;
    }

    txns.push({ date, desc, debit, credit });
  }
  return { ok: true, txns };
}
