import { describe, expect, it } from 'vitest';
import { MENU_GAP_ABOVE, MENU_GAP_BELOW, menuPlacement, VIEW_MARGIN } from './menuPlacement';

const VP = { width: 390, height: 844 };
const MENU = { width: 268, height: 300 };
const cell = (top: number, left: number, width = 46, height = 44) => ({ top, left, width, height, bottom: top + height });

describe('menuPlacement', () => {
  it('opens below a cell in the top part of the screen', () => {
    const c = cell(300, 100);
    const p = menuPlacement(c, VP, MENU);
    expect(p.above).toBe(false);
    expect(p.top).toBe(c.bottom + MENU_GAP_BELOW);
  });

  it('opens above a cell in the bottom third of the screen', () => {
    const c = cell(700, 100); // centre 722 > 2/3 of 844
    const p = menuPlacement(c, VP, MENU);
    expect(p.above).toBe(true);
    expect(p.top).toBe(c.top - MENU_GAP_ABOVE - MENU.height);
    expect(p.top + MENU.height).toBeLessThanOrEqual(c.top);
  });

  it('keeps a bottom-third cell on screen when neither side fits', () => {
    const p = menuPlacement(cell(290, 100), { width: 390, height: 420 }, { width: 268, height: 280 });
    expect(p.above).toBe(true);
    expect(p.top).toBe(VIEW_MARGIN);
  });

  it('flips above when a top-part cell has no room below', () => {
    // centre 322 <= 2/3 of 600; below would end at 608 > 592; above ends at 270.
    const p = menuPlacement(cell(300, 100), { width: 390, height: 600 }, { width: 268, height: 250 });
    expect(p.above).toBe(true);
    expect(p.top).toBe(300 - MENU_GAP_ABOVE - 250);
  });

  it('clamps horizontally inside the viewport margin on both edges', () => {
    const left = menuPlacement(cell(300, 0), VP, MENU);
    expect(left.left).toBe(VIEW_MARGIN);
    const right = menuPlacement(cell(300, 380), VP, MENU);
    expect(right.left).toBe(VP.width - VIEW_MARGIN - MENU.width);
  });

  it('centres on the cell when there is room, and keeps the origin on the cell', () => {
    const c = cell(300, 200, 46);
    const p = menuPlacement(c, VP, MENU);
    expect(p.left).toBe(200 + 23 - 134);
    expect(p.originX).toBeCloseTo(134);
  });

  it('keeps the menu inside the viewport vertically even when it is taller than the screen', () => {
    const p = menuPlacement(cell(300, 100), { width: 390, height: 200 }, { width: 268, height: 400 });
    expect(p.top).toBe(VIEW_MARGIN);
  });
});
