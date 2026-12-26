/**
 * Where the OT hold menu goes (spec 4.2). Viewport coordinates: the menu is position: fixed on
 * <body>. Pure, so it can be unit tested without a DOM.
 *
 * - width   = card width − 32 (the menu aligns with the calendar grid)
 * - left    = card left + 16, clamped 16px from both phone edges
 * - top     = the calendar ROW's bottom + 8 (below); if that leaves < 16px at the bottom, flip above
 *             the row, 8px clear of its top
 * - neither side fits: take the side with more room, then clamp top inside the 16px margins
 * - caretX  = held cell centre − menu left, clamped 24px from the menu corners
 */

export interface Rect {
  top: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
}

export interface PlacementInput {
  /** The held day cell (its horizontal centre anchors the caret). */
  cell: Rect;
  /** The calendar row that holds the cell. */
  row: { top: number; bottom: number };
  /** The calendar card (the menu is inset 16px from its sides). */
  card: { left: number; width: number };
  viewport: { width: number; height: number };
  /** Rendered menu height. */
  menuHeight: number;
}

export interface Placement {
  top: number;
  left: number;
  width: number;
  /** True when the menu sits above the calendar row. */
  flip: boolean;
  /** Caret centre, measured from the menu's left edge. */
  caretX: number;
}

/** Inset of the menu from the phone edges, and from the calendar card's sides. */
export const EDGE = 16;
/** Gap between the calendar row and the menu, on either side. */
export const ROW_GAP = 8;
/** The caret keeps this distance from the menu's corners. */
export const CARET_INSET = 24;

export function menuPlacement({ cell, row, card, viewport, menuHeight }: PlacementInput): Placement {
  const vw = viewport.width;
  const vh = viewport.height;
  const h = menuHeight;

  const width = card.width - 2 * EDGE;

  const left = clamp(card.left + EDGE, EDGE, vw - EDGE - width);

  const belowTop = row.bottom + ROW_GAP;
  const aboveTop = row.top - ROW_GAP - h;
  const bottomLimit = vh - EDGE; // a menu's bottom edge must sit at or above this line
  const belowFits = belowTop + h <= bottomLimit;
  const aboveFits = aboveTop >= EDGE;

  let flip: boolean;
  let top: number;
  if (belowFits) {
    flip = false;
    top = belowTop;
  } else if (aboveFits) {
    flip = true;
    top = aboveTop;
  } else {
    // Neither side fits whole: open on the side with more room, then clamp.
    const roomBelow = bottomLimit - belowTop;
    const roomAbove = row.top - ROW_GAP - EDGE;
    flip = roomAbove > roomBelow;
    top = flip ? aboveTop : belowTop;
  }
  top = clamp(top, EDGE, vh - EDGE - h);

  const caretX = clamp(cell.left + cell.width / 2 - left, CARET_INSET, width - CARET_INSET);

  return { top, left, width, flip, caretX };
}

/** Clamp `v` into [lo, hi]; when the range is empty (hi < lo), `lo` wins. */
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(v, hi));
}
