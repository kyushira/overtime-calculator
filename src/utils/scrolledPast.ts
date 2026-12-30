/**
 * True once an element has scrolled completely out through the TOP of the viewport. Takes the
 * fields of an IntersectionObserverEntry, so it follows the element's real height.
 */
export function isScrolledPast(entry: { isIntersecting: boolean; boundingClientRect: { bottom: number } }): boolean {
  return !entry.isIntersecting && entry.boundingClientRect.bottom <= 0;
}
