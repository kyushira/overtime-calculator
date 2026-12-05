/**
 * Geometry shared by the sticky assign bar and the undo toast that lifts above it.
 *
 * Tailwind only generates classes it can see whole in source, so the class strings are spelled
 * out here. barLayout.test.ts checks that the lifted toast sits exactly at the bar's visible top
 * plus the gap, so the numbers cannot drift apart.
 */

/** Height of the assign bar's row (min-h-14). */
export const ASSIGN_BAR_HEIGHT_PX = 56;
/** Clear space between the undo toast's bottom edge and the bar's top edge. */
export const TOAST_GAP_PX = 8;
/** Desktop: the bar box sits at bottom 0 and its padding (lg:pb-4) lifts the visible row. */
export const ASSIGN_BAR_DESKTOP_PAD_PX = 16;

/**
 * `mb-0` cancels the parent's `space-y-3`, which otherwise adds 12px of margin to the bar while
 * the toast follows it in the DOM and would pull the fixed bar up.
 */
export const ASSIGN_BAR_POSITION = 'mb-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-0 lg:pb-4';

/** Undo toast lifted above the bar: 4.5rem nav + 56px bar + 8px gap = 8.5rem; desktop 16px + 56px + 8px = 5rem. */
export const UNDO_LIFTED_POSITION = 'mb-0 bottom-[calc(8.5rem+env(safe-area-inset-bottom))] lg:bottom-[5rem]';

/** Clear space the assign bar keeps above the last content row. */
export const BAR_CLEARANCE_PX = 80;

/**
 * Bottom padding for the Budgeting scroll content, so the last row ends at least BAR_CLEARANCE_PX
 * above the bar's visible top when scrolled to the bottom. Mobile: 4.5rem nav + 56px bar + 80px
 * clearance + safe-area inset = 13rem + env (72 + 56 + 80 = 208px). Desktop: the bar box's lg:pb-4
 * (16px) + 56px row + 80px clearance = 152px = 9.5rem.
 */
export const BUDGET_SCROLL_PAD = 'pb-[calc(13rem+env(safe-area-inset-bottom))] lg:pb-[9.5rem]';

/** Undo toast at rest, above the bottom nav (mobile) or at the desktop edge. */
export const UNDO_REST_POSITION = 'mb-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-6';
