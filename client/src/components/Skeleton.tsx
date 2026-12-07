import type { CSSProperties, ReactNode } from 'react';

/** One placeholder shape. Size it with className (h-*, w-*, rounded-*). */
export function Skeleton({ className = '', dark = false, style }: { className?: string; dark?: boolean; style?: CSSProperties }) {
  return <span aria-hidden="true" style={style} className={`skeleton block rounded-lg ${dark ? 'skeleton-dark' : ''} ${className}`} />;
}

/** Wraps placeholders so screen readers hear one "Loading" instead of nothing. */
export function Loading({ label = 'Loading', className = '', children }: { label?: string; className?: string; children?: ReactNode }) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className={className}>
      {children}
    </div>
  );
}

// Varied widths so rows read as names, not a grid of identical bars.
const WIDTHS = ['w-1/2', 'w-2/5', 'w-3/5', 'w-1/3', 'w-[45%]'];

/** List placeholder: a two-line text block and a trailing pill per row, matching the app's list rows. */
export function SkeletonRows({ rows = 5, label }: { rows?: number; label?: string }) {
  return (
    <Loading label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-t border-line py-3.5 first:border-0">
          <div className="flex-1 space-y-2">
            <Skeleton className={`h-4 ${WIDTHS[i % WIDTHS.length]}`} />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </Loading>
  );
}

/** Form or detail page placeholder: title, then a card of label + field pairs. */
export function SkeletonPage({ fields = 4 }: { fields?: number }) {
  return (
    <Loading className="mt-7">
      <Skeleton className="mb-6 h-10 w-72" />
      <div className="max-w-[860px] space-y-5 rounded-[28px] bg-card p-6">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-12 rounded-[14px]" />
          </div>
        ))}
      </div>
    </Loading>
  );
}
