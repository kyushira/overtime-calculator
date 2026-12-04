import { describe, expect, it } from 'vitest';
import { mapDbsRows, parseAmount } from './dbsMap';

describe('parseAmount', () => {
  it('reads a plain number', () => {
    expect(parseAmount('12.50')).toBe(12.5);
  });

  it('strips $, SGD, commas and spaces', () => {
    expect(parseAmount('$1,234.00')).toBe(1234);
    expect(parseAmount('SGD 1,234.50')).toBe(1234.5);
  });

  it('reads parentheses as negative', () => {
    expect(parseAmount('(12.50)')).toBe(-12.5);
    expect(parseAmount('($12.50)')).toBe(-12.5);
  });

  it('reads a leading minus as negative', () => {
    expect(parseAmount('-7.25')).toBe(-7.25);
    expect(parseAmount('-$7.25')).toBe(-7.25);
  });

  it('returns 0 for blank or garbage', () => {
    expect(parseAmount('')).toBe(0);
    expect(parseAmount('   ')).toBe(0);
    expect(parseAmount('n/a')).toBe(0);
  });
});

describe('mapDbsRows', () => {
  it('maps the real DBS iBanking debit/credit layout with split reference columns', () => {
    const rows = [
      ['Transaction Date', 'Reference', 'Debit Amount', 'Credit Amount', 'Transaction Ref1', 'Transaction Ref2', 'Transaction Ref3'],
      ['05 Nov 2026', 'FP-1', '12.50', '', 'NTUC FAIRPRICE', 'TAMPINES', ''],
      ['06 Nov 2026', 'SAL', '', '3,000.00', 'SALARY', 'ACME PTE', ''],
    ];
    expect(mapDbsRows(rows)).toEqual({
      ok: true,
      txns: [
        { date: '2026-11-05', desc: 'FP-1 NTUC FAIRPRICE TAMPINES', debit: 12.5, credit: 0 },
        { date: '2026-11-06', desc: 'SAL SALARY ACME PTE', debit: 0, credit: 3000 },
      ],
    });
  });

  it('maps Date/Description/Withdrawals/Deposits headers', () => {
    const rows = [
      ['Date', 'Description', 'Withdrawals (SGD)', 'Deposits (SGD)'],
      ['01/11/2026', 'SHELL  KALLANG', '45.00', ''],
      ['02/11/2026', 'INTEREST', '', '0.12'],
    ];
    expect(mapDbsRows(rows)).toEqual({
      ok: true,
      txns: [
        { date: '2026-11-01', desc: 'SHELL  KALLANG', debit: 45, credit: 0 },
        { date: '2026-11-02', desc: 'INTEREST', debit: 0, credit: 0.12 },
      ],
    });
  });

  it('reads a single signed Amount column: negative is a debit, positive a credit', () => {
    const rows = [
      ['Date', 'Details', 'Amount'],
      ['03/11/2026', 'GRABFOOD', '-18.90'],
      ['04/11/2026', 'REFUND', '18.90'],
    ];
    expect(mapDbsRows(rows)).toEqual({
      ok: true,
      txns: [
        { date: '2026-11-03', desc: 'GRABFOOD', debit: 18.9, credit: 0 },
        { date: '2026-11-04', desc: 'REFUND', debit: 0, credit: 18.9 },
      ],
    });
  });

  it('skips preamble rows above the header', () => {
    const rows = [
      ['Account Details For:', 'DBS Multiplier'],
      ['Account number', '123-456789-0'],
      [],
      ['Date', 'Description', 'Debit', 'Credit'],
      ['07/11/2026', 'KOPITIAM', '3.20', ''],
    ];
    const out = mapDbsRows(rows);
    expect(out).toEqual({
      ok: true,
      txns: [{ date: '2026-11-07', desc: 'KOPITIAM', debit: 3.2, credit: 0 }],
    });
  });

  it('skips footer and total rows whose date does not parse', () => {
    const rows = [
      ['Date', 'Description', 'Debit', 'Credit'],
      ['07/11/2026', 'KOPITIAM', '3.20', ''],
      ['', '', '', ''],
      ['Total', '', '3.20', '0.00'],
    ];
    const out = mapDbsRows(rows);
    expect(out.ok && out.txns.length).toBe(1);
  });

  it('treats blank amount cells as 0', () => {
    const rows = [
      ['Date', 'Description', 'Debit', 'Credit'],
      ['07/11/2026', 'NOTHING', '', ''],
    ];
    expect(mapDbsRows(rows)).toEqual({
      ok: true,
      txns: [{ date: '2026-11-07', desc: 'NOTHING', debit: 0, credit: 0 }],
    });
  });

  it('prefers Transaction Date over Value Date', () => {
    const rows = [
      ['Value Date', 'Transaction Date', 'Description', 'Debit'],
      ['08/11/2026', '07/11/2026', 'BUS', '2.10'],
    ];
    const out = mapDbsRows(rows);
    expect(out.ok && out.txns[0].date).toBe('2026-11-07');
  });

  it('returns an error when there is no recognisable header', () => {
    expect(mapDbsRows([['foo', 'bar'], ['1', '2']])).toEqual({
      ok: false,
      error: 'No recognisable header row (need a Date column and a Debit/Credit or Amount column).',
    });
  });

  it('returns ok with an empty list when the header has no data rows', () => {
    expect(mapDbsRows([['Date', 'Description', 'Debit', 'Credit']])).toEqual({ ok: true, txns: [] });
  });
});
