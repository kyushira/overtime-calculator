import { describe, expect, it } from 'vitest';
import { parseStatementDate } from './dates';

describe('parseStatementDate', () => {
  it('reads DD/MM/YYYY as day-first', () => {
    expect(parseStatementDate('05/11/2026')).toBe('2026-11-05');
  });

  it('reads single-digit day and month in DD/MM/YYYY form', () => {
    expect(parseStatementDate('5/1/2026')).toBe('2026-01-05');
  });

  it('reads DD-MM-YYYY with dash separators', () => {
    expect(parseStatementDate('25-12-2026')).toBe('2026-12-25');
  });

  it('passes through YYYY-MM-DD', () => {
    expect(parseStatementDate('2026-11-05')).toBe('2026-11-05');
  });

  it('reads DBS-style DD Mon YYYY', () => {
    expect(parseStatementDate('05 Nov 2026')).toBe('2026-11-05');
  });

  it('accepts month names case-insensitively', () => {
    expect(parseStatementDate('5 JAN 2026')).toBe('2026-01-05');
  });

  it('trims surrounding whitespace before parsing', () => {
    expect(parseStatementDate('  05/11/2026  ')).toBe('2026-11-05');
  });

  it('rejects impossible calendar dates', () => {
    expect(parseStatementDate('31/02/2026')).toBeNull();
    expect(parseStatementDate('2026-02-31')).toBeNull();
  });

  it('rejects blank and non-date text', () => {
    expect(parseStatementDate('')).toBeNull();
    expect(parseStatementDate('   ')).toBeNull();
    expect(parseStatementDate('Total')).toBeNull();
  });

  it('rejects an unknown month name', () => {
    expect(parseStatementDate('05 Foo 2026')).toBeNull();
  });

  it('rejects mixed separators', () => {
    expect(parseStatementDate('05/11-2026')).toBeNull();
  });
});
