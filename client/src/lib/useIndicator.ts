import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

/**
 * Positions one shared highlight behind the active child of a container, so selection slides
 * between options instead of jumping. `selector` finds the active child; `key` re-measures on change.
 * The first placement does not animate (no slide in from the corner).
 */
export function useIndicator<T extends HTMLElement>(selector: string, key: unknown) {
  const ref = useRef<T>(null);
  const [style, setStyle] = useState<CSSProperties>({ opacity: 0 });
  const placed = useRef(false);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const measure = () => {
      const el = box.querySelector<HTMLElement>(selector);
      if (!el) {
        placed.current = false; // reappearing later snaps into place instead of sliding from a stale spot
        return setStyle((s) => ({ ...s, opacity: 0 }));
      }
      setStyle({
        width: el.offsetWidth,
        height: el.offsetHeight,
        transform: `translate(${el.offsetLeft}px, ${el.offsetTop}px)`,
        opacity: 1,
        transition: placed.current ? undefined : 'none',
      });
      placed.current = true;
    };
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(box);
    document.fonts?.ready.then(measure);
    return () => ro?.disconnect();
  }, [selector, key]);

  return { ref, style };
}
