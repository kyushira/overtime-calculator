import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv';

describe('parseCsv', () => {
  it('splits simple comma-separated rows', () => {
    expect(parseCsv('a,b,c\n1,2,3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('keeps commas inside quoted fields', () => {
    expect(parseCsv('"Doe, Jane",12.50')).toEqual([['Doe, Jane', '12.50']]);
  });

  it('keeps newlines inside quoted fields', () => {
    expect(parseCsv('"line one\nline two",x\ny,z')).toEqual([
      ['line one\nline two', 'x'],
      ['y', 'z'],
    ]);
  });

  it('turns a doubled quote inside a quoted field into one quote', () => {
    expect(parseCsv('"say ""hi""",ok')).toEqual([['say "hi"', 'ok']]);
  });

  it('treats CRLF as a row break', () => {
    expect(parseCsv('a,b\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('treats bare CR as a row break', () => {
    expect(parseCsv('a,b\r1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('skips lines that are entirely blank', () => {
    expect(parseCsv('a,b\n\n   \n,\n1,2\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });

  it('strips a leading byte-order mark', () => {
    expect(parseCsv('\uFEFFDate,Amount\n1,2')).toEqual([
      ['Date', 'Amount'],
      ['1', '2'],
    ]);
  });

  it('returns no rows for empty input', () => {
    expect(parseCsv('')).toEqual([]);
  });

  it('keeps empty middle fields as empty strings', () => {
    expect(parseCsv('a,,c')).toEqual([['a', '', 'c']]);
  });
});
