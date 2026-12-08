import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

const UNSET = Symbol();

/**
 * Positions one shared highlight behind the active child of a container, so selection slides
 * between options instead of jumping. `selector` finds the active child; `key` re-measures on change.
 * It slides only when `key` changes while the highlight is visible; the first placement and
 * re-measures after resizes or font loads snap into place, so nothing slides on page load.
 */
export function useIndicator<T extends HTMLElement>(selector: string, key: unknown) {
  const ref = useRef<T>(null);
  const [style, setStyle] = useState<CSSProperties>({ opacity: 0 });
  const lastKey = useRef<unknown>(UNSET);

  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    let animate = lastKey.current !== UNSET && lastKey.current !== key;
    lastKey.current = key;
    const measure = () => {
      // First visible match: a hidden duplicate (e.g. a nav item shown only on wider screens) has no size.
      const el = [...box.querySelectorAll<HTMLElement>(selector)].find((x) => x.offsetWidth > 0);
      if (!el) return setStyle((s) => (s.opacity === 0 ? s : { ...s, opacity: 0 }));
      const next = { width: el.offsetWidth, height: el.offsetHeight, transform: `translate(${el.offsetLeft}px, ${el.offsetTop}px)`, opacity: 1 };
      const slide = animate;
      animate = false;
      // Same spot (e.g. the observer's first callback): keep the current style so a running slide isn't cut short.
      setStyle((s) =>
        s.width === next.width && s.height === next.height && s.transform === next.transform && s.opacity === 1
          ? s
          : { ...next, transition: slide && s.opacity === 1 ? undefined : 'none' },
      );
    };
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(box);
    document.fonts?.ready.then(measure);
    return () => ro?.disconnect();
  }, [selector, key]);

  return { ref, style };
}
