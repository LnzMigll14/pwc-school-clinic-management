import { useEffect, useRef, useState } from 'react';

const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A number that counts to `value` (from 0 on first load, then from the previous value).
 * While it ticks, screen readers get only the final value; once done it is one plain number.
 */
export function CountUp({ value, duration = 900 }: { value: number; duration?: number }) {
  const [shown, setShown] = useState(() => (reduceMotion() ? value : 0));
  const from = useRef(shown);

  useEffect(() => {
    if (reduceMotion() || typeof requestAnimationFrame !== 'function') return setShown(value);
    const start = performance.now();
    const a = from.current;
    let frame = requestAnimationFrame(function tick() {
      const t = Math.min(Math.max((performance.now() - start) / duration, 0), 1);
      const n = Math.round(a + (value - a) * (1 - Math.pow(2, -10 * t))); // ease-out expo
      from.current = n;
      setShown(n);
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  if (shown === value) return <span className="tabular">{value}</span>;
  return (
    <>
      <span aria-hidden="true" className="tabular">
        {shown}
      </span>
      <span className="sr-only">{value}</span>
    </>
  );
}
