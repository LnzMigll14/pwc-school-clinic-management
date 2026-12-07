import { useId, useState } from "react";
import { X } from "lucide-react";
import { inputClass } from "./Field";

/** Enter (or leaving the box) adds a tag; × removes one. */
export function TagInput({
  label,
  value,
  onChange,
  error,
  placeholder,
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  error?: string;
  placeholder?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const add = () => {
    const t = draft.trim();
    if (t && !value.some((v) => v.toLowerCase() === t.toLowerCase()))
      onChange([...value, t]);
    setDraft("");
  };
  return (
    <div className="mb-4">
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {value.map((t) => (
            <li
              key={t}
              className="inline-flex items-center gap-1 rounded-full bg-card-soft py-0.5 pr-1 pl-3 text-sm font-semibold"
            >
              <span className="break-all">{t}</span>
              <button
                type="button"
                aria-label={`Remove ${t}`}
                className="press grid h-6 w-6 place-items-center rounded-full hover:bg-black/10"
                onClick={() => onChange(value.filter((v) => v !== t))}
              >
                <X aria-hidden="true" size={14} strokeWidth={2.5} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={id}
        className={inputClass}
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-err` : `${id}-hint`}
      />
      {error ? (
        <p id={`${id}-err`} role="alert" className="mt-1 text-xs text-alert">
          {error}
        </p>
      ) : (
        <p id={`${id}-hint`} className="mt-1 text-xs text-muted">
          Press Enter to add each one.
        </p>
      )}
    </div>
  );
}
