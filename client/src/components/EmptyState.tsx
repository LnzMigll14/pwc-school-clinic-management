import type { ReactNode } from "react";

/** className replaces the default alignment and colour (e.g. on dark cards). */
export function EmptyState({
  children,
  className = "text-center text-muted",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <p className={`py-6 ${className}`}>{children}</p>;
}
