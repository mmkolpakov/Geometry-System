import { useEffect, useRef, type ReactNode } from "react";

export interface SliderMark {
  value: number;
  label: string;
}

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
  marks,
  zeroSnapTolerance = 0,
  ariaValueText,
}: {
  label: string;
  valueText: ReactNode;
  tone?: "amber" | "cyan" | undefined;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
  hint?: string | undefined;
  testId?: string | undefined;
  valueClassName?: string | undefined;
  marks?: SliderMark[] | undefined;
  zeroSnapTolerance?: number | undefined;
  ariaValueText?: string | undefined;
}) {
  const valColor = tone === "cyan" ? "text-cyan" : "text-amber";
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanupDragRef.current?.(), []);

  const handlePointerDown = (e: React.PointerEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const panel = el.closest('[data-hud-role="inspector"]') as HTMLElement | null;
    if (!panel) return;
    panel.dataset.sliderDragging = "true";
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events in tests
    }
    const release = () => {
      delete panel.dataset.sliderDragging;
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
      cleanupDragRef.current = null;
    };
    cleanupDragRef.current?.();
    cleanupDragRef.current = release;
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
  };

  const handleInputChange = (raw: number) => {
    const snapped =
      zeroSnapTolerance > 0 && Math.abs(raw) <= zeroSnapTolerance ? 0 : raw;
    onChange(snapped);
  };

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-xs text-ink-secondary">
        <span className="min-w-0 leading-snug">{label}</span>
        <span className={`shrink-0 font-mono-tabular ${valColor} ${valueClassName}`}>
          {valueText}
        </span>
      </div>
      <input
        ref={inputRef}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        data-testid={testId}
        onPointerDown={handlePointerDown}
        onChange={(e) => handleInputChange(parseFloat(e.target.value))}
        className="obs-slider w-full"
        aria-label={label}
        aria-valuetext={ariaValueText}
      />
      {marks && marks.length > 0 && (
        <div className="mt-1 flex items-center justify-between gap-1 font-mono-tabular text-micro text-ink-secondary">
          {marks.map((m) => {
            const active = Math.abs(value - m.value) <= Math.max(step * 0.55, 0.01);
            return (
              <button
                key={m.label}
                type="button"
                onClick={() => onChange(m.value)}
                className={`rounded px-1.5 py-0.5 transition hover:bg-white/10 hover:text-white ${
                  active ? `${valColor} font-semibold` : "text-ink-secondary"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      )}
      {hint && <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}
