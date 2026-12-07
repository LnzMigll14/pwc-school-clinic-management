/** Placeholder seal (not the school's official seal image). */
export function Seal({ size = 46 }: { size?: number }) {
  return (
    <div
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-full bg-maroon font-bold text-cream"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.28,
        boxShadow:
          "inset 0 0 0 3px var(--maroon), inset 0 0 0 4px var(--cream)",
      }}
    >
      PWC
    </div>
  );
}
