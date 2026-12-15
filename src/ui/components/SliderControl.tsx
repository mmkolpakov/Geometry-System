export function SliderControl({
  label,
  valueText,
  tone = "amber",
  min,
  max,
  step,
  value,
  onChange,
  hint,
  testId,
  valueClassName = "",
}: {
  label: string;
  valueText: string;
  tone?: "amber" | "cyan" | undefined;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  hint?: string | undefined;
  testId?: string | undefined;
  valueClassName?: string | undefined;
}) {
  const valColor = tone === "cyan" ? "text-cyan" : "text-amber";
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs text-ink-secondary">
        <span>{label}</span>
        <span className={`font-mono-tabular ${valColor} ${valueClassName}`}>
          {valueText}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        data-testid={testId}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="obs-slider w-full"
        aria-label={label}
      />
      {hint && <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}
