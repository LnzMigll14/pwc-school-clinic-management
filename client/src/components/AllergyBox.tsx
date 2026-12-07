import { TriangleAlert } from "lucide-react";

/** Allergies stand out wherever a student appears. Renders nothing when there are none. */
export function AllergyBox({
  allergies,
  variant = "box",
  prefix = "Allergy",
  hint,
}: {
  allergies: string[];
  variant?: "box" | "chip";
  prefix?: string;
  hint?: string;
}) {
  if (!allergies.length) return null;
  const text = `${prefix}: ${allergies.join(", ")}`;
  if (variant === "chip")
    return (
      <span className="mt-1 inline-block rounded-full bg-[#F9D9D5] px-2.5 py-0.5 text-xs font-bold text-[#7A1A12]">
        {text}
      </span>
    );
  return (
    <div className="mb-4 flex gap-2.5 rounded-[18px] bg-[#F9D9D5] px-4 py-3 font-semibold text-[#7A1A12]">
      <TriangleAlert
        aria-hidden="true"
        size={18}
        strokeWidth={2.25}
        className="mt-0.5 shrink-0"
      />
      <div>
        {text}
        {hint && <small className="block font-normal opacity-80">{hint}</small>}
      </div>
    </div>
  );
}
