import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "light";
  size?: "sm" | "md";
};

const VARIANTS = {
  primary: "bg-maroon text-maroon-ink border-maroon hover:bg-maroon-deep",
  secondary: "bg-card text-ink border-line hover:bg-cream",
  light: "bg-maroon-ink text-maroon-deep border-maroon-ink hover:bg-white",
};

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  type = "button",
  ...rest
}: Props) {
  const sz = size === "sm" ? "px-3.5 py-1.5 text-[13px]" : "px-5 py-3";
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 press rounded-full border font-semibold ${sz} ${VARIANTS[variant]} ${className}`}
      {...rest}
    />
  );
}
