export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  testId?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  colsClass = "grid-cols-2",
  activeClass = "bg-[#dfa854] font-semibold text-[#0b0e14]",
}: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (id: T) => void;
  colsClass?: string;
  activeClass?: string;
}) {
  return (
    <div className={`grid ${colsClass} gap-1.5`}>
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          data-testid={opt.testId}
          onClick={() => onChange(opt.id)}
          className={`rounded-lg px-2 py-1.5 text-[11px] transition ${
            value === opt.id
              ? activeClass
              : "bg-white/6 text-[#b8c6d8] hover:bg-white/12"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
