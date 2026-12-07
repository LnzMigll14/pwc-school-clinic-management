import type { ReactNode } from "react";

const TONES = {
  neutral: "bg-black/5",
  onDark: "bg-white/15",
  alert: "bg-alert-bg text-alert",
  ok: "bg-ok-bg text-ok",
};

/** Small pill for deltas and statuses. Red (alert) only for real alerts. */
export function Chip({
  tone = "neutral",
  children,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] font-bold ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
