export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  testId?: string | undefined;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  colsClass = "grid-cols-2",
  tone = "amber",
}: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (id: T) => void;
  colsClass?: string | undefined;
  tone?: "amber" | "cyan" | undefined;
}) {
  const activeCls =
    tone === "cyan"
      ? "bg-cyan font-semibold text-canvas"
      : "bg-amber font-semibold text-canvas";

  return (
    <div className={`grid ${colsClass} gap-1.5`}>
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            data-testid={opt.testId}
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`min-w-0 rounded-lg px-2 py-1.5 text-center text-xs leading-snug break-words transition ${
              active
                ? activeCls
                : "bg-white/6 text-ink-secondary hover:bg-white/12 hover:text-ink-primary"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
