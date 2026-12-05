import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATEGORIES } from '../../budget/budgetModel';
import type { SliceKey } from '../../budget/dashboardModel';
import { SLICE_COLORS, sliceColor } from './categoryColors';

const KEYS: SliceKey[] = [...CATEGORIES, 'subscriptions', 'unassigned'];

/** Text of the first `{ … }` block that starts at or after `marker` (flat blocks only). */
function block(css: string, marker: string): string {
  const start = css.indexOf(marker);
  if (start < 0) return '';
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open));
}

describe('SLICE_COLORS', () => {
  it('gives every category, Subscriptions and Unassigned a colour', () => {
    for (const key of KEYS) {
      expect(sliceColor(key)).toMatch(/^var\(--color-[a-z-]+\)$/);
    }
  });

  it('gives each slice a distinct colour', () => {
    const values = KEYS.map((k) => SLICE_COLORS[k]);
    expect(new Set(values).size).toBe(values.length);
  });

  it('only uses chart/ink tokens that exist in both themes of index.css', () => {
    const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');
    const theme = block(css, '@theme');
    const dark = block(css, ':root.dark');
    for (const value of Object.values(SLICE_COLORS)) {
      const name = /var\((--color-[a-z-]+)\)/.exec(value)?.[1];
      expect(name, value).toBeDefined();
      expect(theme, `${name} in @theme`).toMatch(new RegExp(`${name}:`));
      expect(dark, `${name} in :root.dark`).toMatch(new RegExp(`${name}:`));
    }
  });
});
