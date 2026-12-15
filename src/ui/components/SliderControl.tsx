export function SliderControl({
  label,
  valueText,
  valueColorClass = "text-[#dfa854]",
  min,
  max,
  step,
  value,
  onChange,
  hint,
}: {
  label: string;
  valueText: string;
  valueColorClass?: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  hint?: string;
}) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px] text-[#b4c2d4]">
        <span>{label}</span>
        <span className={`font-mono ${valueColorClass}`}>{valueText}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-[#dfa854]"
        aria-label={label}
      />
      {hint && <p className="mt-0.5 text-[10px] text-[#7c8ca1]">{hint}</p>}
    </div>
  );
}
