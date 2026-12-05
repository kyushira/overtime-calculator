import type { SliceKey } from '../../budget/dashboardModel';

/**
 * One colour per slice, used by the donut, the legend swatches and the split bar, so a
 * category reads the same in all three. Every value is an existing chart token from index.css
 * that has a :root.dark override (no new hex). In donut order (Subscriptions, Bills, Food,
 * Transport, Shopping, Health, Entertainment, Other, Unassigned) neighbours alternate hue
 * family: rose, grey, orange, blue, violet, green, red, ink, grey.
 * Other uses ink (near-black in light, near-white in dark): the deep indigo accent-dark is too
 * dark to see on the dark page. Unassigned is the neutral track colour.
 */
export const SLICE_COLORS: Record<SliceKey, string> = {
  subscriptions: 'var(--color-chart-sunday)',
  Bills: 'var(--color-chart-basic)',
  Food: 'var(--color-chart-saturday)',
  Transport: 'var(--color-chart-ph)',
  Shopping: 'var(--color-chart-weekday)',
  Health: 'var(--color-chart-allowance)',
  Entertainment: 'var(--color-chart-deduction)',
  Other: 'var(--color-ink)',
  unassigned: 'var(--color-chart-track)',
};

/** CSS colour for a slice key. */
export function sliceColor(key: SliceKey): string {
  return SLICE_COLORS[key];
}
