import { describe, expect, it } from 'vitest';
import { maskMoneyInText, MASK_SGD } from './maskMoneyInText';

describe('maskMoneyInText', () => {
  it('masks a single S$ amount in a status line and keeps the words', () => {
    expect(maskMoneyInText('S$240 over in Wants')).toBe(`${MASK_SGD} over in Wants`);
    expect(maskMoneyInText('S$310 unassigned')).toBe(`${MASK_SGD} unassigned`);
  });

  it('masks every amount in a range line, including thousands and cents', () => {
    expect(maskMoneyInText('S$1,200 of S$5,000.50')).toBe(`${MASK_SGD} of ${MASK_SGD}`);
  });

  it('masks signed forms', () => {
    expect(maskMoneyInText('−S$60 short')).toBe(`${MASK_SGD} short`);
    expect(maskMoneyInText('+S$60 over')).toBe(`${MASK_SGD} over`);
  });

  it('leaves text without money untouched', () => {
    expect(maskMoneyInText('On plan')).toBe('On plan');
    expect(maskMoneyInText('42% free · 5 days to payday')).toBe('42% free · 5 days to payday');
    expect(maskMoneyInText('Add your salary to start a plan')).toBe('Add your salary to start a plan');
  });
});
