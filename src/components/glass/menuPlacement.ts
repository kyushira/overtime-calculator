/**
 * Where the OT hold menu goes relative to the pressed day cell (viewport coordinates,
 * the menu is position: fixed). Pure, so it can be unit tested without a DOM.
 *
 * Rule (Liquid Glass spec §4): open below the cell; open above it when the cell sits
 * in the bottom third of the viewport. Whichever side is chosen, fall back to the other
 * side if the menu does not fit, then clamp inside the viewport margin.
 */

export interface CellRect {
  top: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Placement {
  top: number;
  left: number;
  /** True when the menu sits above the cell. */
  above: boolean;
  /** Transform origin x inside the menu, so the pop-in grows from the cell. */
  originX: number;
}

/** Gap between the cell and a menu shown above it (clears the thumb). */
export const MENU_GAP_ABOVE = 30;
/** Gap between the cell and a menu shown below it. */
export const MENU_GAP_BELOW = 14;
/** Minimum distance from any viewport edge. */
export const VIEW_MARGIN = 8;

export function menuPlacement(cell: CellRect, viewport: Size, menu: Size): Placement {
  const { width: vw, height: vh } = viewport;
  const { width: w, height: h } = menu;

  const cellCentreY = cell.top + cell.height / 2;
  const inBottomThird = cellCentreY > (vh * 2) / 3;

  const aboveTop = cell.top - MENU_GAP_ABOVE - h;
  const belowTop = cell.bottom + MENU_GAP_BELOW;
  const aboveFits = aboveTop >= VIEW_MARGIN;
  const belowFits = belowTop + h <= vh - VIEW_MARGIN;

  let above: boolean;
  if (inBottomThird) above = aboveFits || !belowFits;
  else above = !belowFits && aboveFits;

  const rawTop = above ? aboveTop : belowTop;
  const maxTop = vh - VIEW_MARGIN - h;
  const top = maxTop < VIEW_MARGIN ? VIEW_MARGIN : Math.max(VIEW_MARGIN, Math.min(rawTop, maxTop));

  const cx = cell.left + cell.width / 2;
  const maxLeft = vw - VIEW_MARGIN - w;
  const left = maxLeft < VIEW_MARGIN ? VIEW_MARGIN : Math.max(VIEW_MARGIN, Math.min(cx - w / 2, maxLeft));

  return { top, left, above, originX: Math.max(0, Math.min(w, cx - left)) };
}
