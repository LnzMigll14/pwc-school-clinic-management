type Option<T extends string> = { value: T; label: string };

const STYLES = {
  segmented: {
    group: 'gap-1 rounded-[22px] bg-card-soft p-1',
    on: 'rounded-full px-5 py-2 font-semibold bg-card text-ink shadow-sm',
    off: 'rounded-full px-5 py-2 font-semibold text-muted hover:text-ink',
  },
  pills: {
    group: 'gap-2',
    on: 'rounded-full border border-maroon bg-maroon px-3.5 py-2 text-sm font-semibold text-maroon-ink',
    off: 'rounded-full border border-line bg-card px-3.5 py-2 text-sm font-semibold hover:bg-cream',
  },
};

/** Pill buttons where one is chosen (aria-pressed). Segmented for view switches, pills for form choices. */
export function PillGroup<T extends string>({
  options,
  value,
  onChange,
  label,
  className = '',
  variant = 'segmented',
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
  return (
    <div role="group" aria-label={label} aria-labelledby={labelledBy} className={`flex flex-wrap ${s.group} ${className}`}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} className={o.value === value ? s.on : s.off}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
