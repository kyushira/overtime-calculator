import { useEffect, useState } from 'react';
import { isScrolledPast } from '../utils/scrolledPast';

/**
 * Attach `ref` to an element; `past` is true once it has scrolled out of view at the top.
 * False while no element is attached.
 */
export function useScrolledPast() {
  const [element, ref] = useState<HTMLElement | null>(null);
  const [past, setPast] = useState(false);

  useEffect(() => {
    if (!element) return;
    const observer = new IntersectionObserver((entries) => setPast(isScrolledPast(entries[entries.length - 1])));
    observer.observe(element);
    return () => {
      observer.disconnect();
      setPast(false);
    };
  }, [element]);

  return { ref, past };
}
