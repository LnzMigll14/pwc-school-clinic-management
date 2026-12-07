import { useId, type InputHTMLAttributes, type ReactNode } from "react";

export const inputClass =
  "w-full rounded-[14px] border border-line bg-cream px-3.5 py-2.5 aria-[invalid=true]:border-alert aria-[invalid=true]:bg-alert-bg";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: ReactNode;
  error?: string;
  hint?: ReactNode;
};

export function Field({
  label,
  error,
  hint,
  id,
  className = "",
  ...rest
}: Props) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <div className={`mb-4 ${className}`}>
      <label htmlFor={inputId} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      <input
        id={inputId}
        className={inputClass}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-err` : undefined}
        {...rest}
      />
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && (
        <p
          id={`${inputId}-err`}
          role="alert"
          className="mt-1 text-xs text-alert"
        >
          {error}
        </p>
      )}
    </div>
  );
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="mb-4 rounded-[14px] bg-alert-bg px-4 py-2.5 text-sm font-semibold text-alert"
    >
      {message}
    </p>
  );
}
