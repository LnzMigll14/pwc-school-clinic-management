type Option<T extends string> = { value: T; label: string };

/** Segmented pill buttons; the chosen one is aria-pressed. */
export function PillGroup<T extends string>({ options, value, onChange, label, className = '' }: { options: readonly Option<T>[]; value: T | undefined; onChange: (v: T) => void; label: string; className?: string }) {
  return (
    <div role="group" aria-label={label} className={`flex flex-wrap gap-1 rounded-[22px] bg-card-soft p-1 ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-5 py-2 font-semibold ${o.value === value ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
