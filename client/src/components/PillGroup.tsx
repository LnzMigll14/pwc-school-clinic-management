import { useIndicator } from "../lib/useIndicator";

type Option<T extends string> = { value: T; label: string };

const STYLES = {
  segmented: {
    group: "gap-1 rounded-[22px] bg-card-soft p-1",
    on: "text-ink",
    off: "text-muted hover:text-ink",
    base: "press relative z-10 rounded-full px-5 py-2 font-semibold",
  },
  pills: {
    group: "gap-2",
    on: "border-maroon bg-maroon text-maroon-ink",
    off: "border-line bg-card hover:border-[#C9BFB6] hover:bg-cream",
    base: "press rounded-full border px-3.5 py-2 text-sm font-semibold",
  },
};

/** Pill buttons where one is chosen (aria-pressed). Segmented for view switches (a highlight slides between them), pills for form choices. */
export function PillGroup<T extends string>({
  options,
  value,
  onChange,
  label,
  className = "",
  variant = "segmented",
  labelledBy,
}: {
  options: readonly Option<T>[];
  value: T | undefined;
  onChange: (v: T) => void;
  label?: string;
  className?: string;
  variant?: keyof typeof STYLES;
  labelledBy?: string;
}) {
  const s = STYLES[variant];
  const segmented = variant === "segmented";
  const { ref, style } = useIndicator<HTMLDivElement>(
    '[aria-pressed="true"]',
    `${value}|${options.map((o) => o.label).join()}`,
  );
  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      aria-labelledby={labelledBy}
      className={`relative flex flex-wrap ${s.group} ${className}`}
    >
      {segmented && (
        <span
          aria-hidden="true"
          className="indicator pointer-events-none absolute top-0 left-0 rounded-full bg-card shadow-[0_1px_2px_rgb(34_27_27/0.08),0_2px_6px_-2px_rgb(34_27_27/0.08)]"
          style={style}
        />
      )}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`${s.base} ${o.value === value ? s.on : s.off}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
