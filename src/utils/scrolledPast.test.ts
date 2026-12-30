import { describe, expect, it } from 'vitest';
import { isScrolledPast } from './scrolledPast';

const entry = (isIntersecting: boolean, bottom: number) => ({ isIntersecting, boundingClientRect: { bottom } });

describe('isScrolledPast', () => {
  it('is false while any of the element is on screen', () => {
    expect(isScrolledPast(entry(true, 404))).toBe(false);
    expect(isScrolledPast(entry(true, 0))).toBe(false);
  });

  it('is true once it has left through the top', () => {
    expect(isScrolledPast(entry(false, -1))).toBe(true);
    expect(isScrolledPast(entry(false, 0))).toBe(true);
  });

  it('is false when it is off screen below', () => {
    expect(isScrolledPast(entry(false, 1200))).toBe(false);
  });
});
