import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { computePay } from '../../utils/computePay';
import { DEFAULT_CONFIG } from '../../utils/defaults';
import { initialForm } from '../../utils/initialForm';
import { SummaryBar } from './SummaryBar';

const result = computePay(initialForm(), DEFAULT_CONFIG).result;
const render = (visible: boolean, hidden = false) =>
  renderToStaticMarkup(createElement(SummaryBar, { visible, result, hidden, periodLabel: 'October 2026', netLabel: 'All marked shifts' }));

describe('SummaryBar', () => {
  it('renders nothing until it is needed', () => {
    expect(render(false)).toBe('');
  });

  it('is fixed (takes no layout height) and hidden from screen readers', () => {
    const html = render(true);
    expect(html).toMatch(/^<div aria-hidden="true" class="fixed /);
    expect(html).toContain('All marked shifts');
    expect(html).not.toContain('<button');
  });

  it('masks the amounts when pay is hidden', () => {
    expect(render(true, true)).not.toMatch(/\$\s?\d/);
  });
});
