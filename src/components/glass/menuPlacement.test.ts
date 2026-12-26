import { describe, expect, it } from 'vitest';
import { menuPlacement, type PlacementInput } from './menuPlacement';

// Spec 4.2 geometry. Phone 390x844. Card 358 wide at x=16 (16px side margins).
// Menu = card width - 32 = 326, left = card.left + 16 = 32, clamped 16px from the phone edges.
const VP = { width: 390, height: 844 };
const CARD = { left: 16, width: 358 };

/** A calendar row 44px tall; the held cell sits in it. */
const row = (top: number) => ({ top, bottom: top + 44 });
/** A 46px-wide cell whose left edge is `left`, inside the row at `top`. */
const cell = (left: number, top: number) => ({ left, width: 46, top, bottom: top + 44, height: 44 });

function place(over: Partial<PlacementInput> = {}) {
  const base: PlacementInput = { cell: cell(200, 300), row: row(300), card: CARD, viewport: VP, menuHeight: 300 };
  return menuPlacement({ ...base, ...over });
}

describe('menuPlacement (spec 4.2)', () => {
  it('sets width to the card width minus 32px', () => {
    expect(place().width).toBe(326);
    expect(place({ card: { left: 16, width: 300 } }).width).toBe(268);
  });

  it('left is card.left + 16 when that fits inside the phone margins', () => {
    expect(place().left).toBe(32);
  });

  it('clamps left to 16px from the left edge', () => {
    expect(place({ card: { left: -10, width: 358 } }).left).toBe(16);
  });

  it('clamps left so the menu keeps 16px from the right edge', () => {
    // desired 116, but max = 390 - 16 - 326 = 48
    expect(place({ card: { left: 100, width: 358 } }).left).toBe(48);
  });

  it('places the menu 8px below the calendar row when it fits', () => {
    const p = place({ row: row(300), menuHeight: 300 }); // 352 + 300 = 652 <= 828
    expect(p.flip).toBe(false);
    expect(p.top).toBe(344 + 8);
  });

  it('flips above the row, 8px clear of its top, when the menu would run off the bottom', () => {
    const p = place({ row: row(700), menuHeight: 300 }); // below: 752 + 300 > 828
    expect(p.flip).toBe(true);
    expect(p.top).toBe(700 - 8 - 300);
  });

  it('keeps 16px clear of the bottom edge when the menu fits below', () => {
    // below top 352, height 476 -> bottom 828 = vh - 16, fits exactly
    const p = place({ row: row(300), menuHeight: 476 });
    expect(p.flip).toBe(false);
    expect(p.top + 476).toBeLessThanOrEqual(VP.height - 16);
  });

  it('when neither side fits, takes the side with more room and clamps inside 16px margins', () => {
    // vh 420, row 290-334, menu 280: below top 342 (342+280 > 404); above top 2 (< 16).
    // Room above = 290 - 8 - 16 = 266, room below = 404 - 342 = 62 -> above, clamped to 16.
    const p = place({ viewport: { width: 390, height: 420 }, row: row(290), cell: cell(200, 290), menuHeight: 280 });
    expect(p.flip).toBe(true);
    expect(p.top).toBe(16);
  });

  it('when neither side fits and below has more room, stays below and clamps', () => {
    // vh 200, row 20-64, menu 400 (taller than the screen): below has room, above has none.
    const p = place({ viewport: { width: 390, height: 200 }, row: row(20), cell: cell(200, 20), menuHeight: 400 });
    expect(p.flip).toBe(false);
    expect(p.top).toBe(16);
  });

  it('centres the caret on the held cell, measured from the menu left', () => {
    // cell centre = 200 + 23 = 223; menu left 32 -> caret 191
    expect(place().caretX).toBe(191);
  });

  it('clamps the caret to 24px from the menu left edge', () => {
    // cell centre 39 -> 39 - 32 = 7 -> 24
    expect(place({ cell: cell(16, 300) }).caretX).toBe(24);
  });

  it('clamps the caret to 24px from the menu right edge', () => {
    // cell centre 343 -> 343 - 32 = 311 -> width 326 - 24 = 302
    expect(place({ cell: cell(320, 300) }).caretX).toBe(302);
  });

  it('caret x is the same whichever side the menu opens on', () => {
    const below = place({ row: row(300), cell: cell(200, 300) });
    const above = place({ row: row(700), cell: cell(200, 700) });
    expect(above.flip).toBe(true);
    expect(above.caretX).toBe(below.caretX);
  });
});
