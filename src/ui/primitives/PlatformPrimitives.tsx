import { useEffect, useRef, type ReactNode } from "react";
import { ChevronDown, X } from "lucide-react";
import type { Locale } from "../../state/observatoryStore";

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  testId?: string | undefined;
}

export interface SliderMark {
  value: number;
  label: string;
}

const SUMMARY_LABELS: Record<Locale, string> = {
  ru: "Параметры модели",
  en: "Model parameters",
  "zh-CN": "模型参数",
};

export function ModalDialog({
  open,
  onClose,
  titleId,
  testId,
  maxWidthClass = "max-w-xl",
  fullBleed = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  titleId: string;
  testId?: string;
  maxWidthClass?: string;
  fullBleed?: boolean;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const backdropDownRef = useRef(false);
  const programmaticCloseRef = useRef(false);
  const dialogWasOpenRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!open) {
      if (dialog.open) {
        programmaticCloseRef.current = true;
        dialog.close();
      }
      return;
    }
    programmaticCloseRef.current = false;
    dialogWasOpenRef.current = true;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    if (!dialog.open) {
      dialog.showModal?.();
      dialog.setAttribute("open", "");
    }
    dialog.focus({ preventScroll: true });
    return () => {
      if (dialog.open) {
        programmaticCloseRef.current = true;
        dialog.close();
      } else dialog.removeAttribute("open");
      previousFocusRef.current?.focus?.({ preventScroll: true });
      previousFocusRef.current = null;
    };
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      data-testid={testId}
      aria-modal="true"
      aria-labelledby={titleId}
      {...({ closedby: "any" } as Record<string, string>)}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (programmaticCloseRef.current) {
          programmaticCloseRef.current = false;
          return;
        }
        if (dialogWasOpenRef.current) {
          dialogWasOpenRef.current = false;
          onClose();
        }
      }}
      onPointerDown={(event) => {
        backdropDownRef.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        const closeBackdrop =
          backdropDownRef.current && event.target === event.currentTarget;
        backdropDownRef.current = false;
        if (closeBackdrop) onClose();
      }}
      className={
        fullBleed
          ? "obs-modal obs-modal-fullbleed pointer-events-auto text-ink-secondary"
          : `obs-modal pointer-events-auto w-full ${maxWidthClass} text-ink-secondary`
      }
    >
      {open && (
        <div
          className={
            fullBleed
              ? "h-full w-full overflow-hidden rounded-xl border border-accent/14 bg-panel-sunken text-ink-secondary shadow-2xl"
              : "obs-panel obs-scroll max-h-[86dvh] w-full overflow-y-auto rounded-2xl bg-panel-bar/96 p-5 sm:p-6 text-ink-secondary backdrop-blur-xl"
          }
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          {children}
        </div>
      )}
    </dialog>
  );
}

export function CloseButton({
  onClick,
  label,
  testId,
}: {
  onClick: () => void;
  label: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      aria-label={label}
      className="obs-touch-target min-h-11 min-w-11 flex items-center justify-center rounded-lg bg-white/10 p-1.5 text-ink-secondary transition hover:bg-white/20 hover:text-white"
    >
      <X size={16} />
    </button>
  );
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
  const activeCls = tone === "cyan" ? "bg-cyan" : "bg-amber";
  return (
    <div className={`grid ${colsClass} gap-1.5`} role="group">
      {options.map((option) => {
        const active = value === option.id;
        return (
          <button
            key={option.id}
            type="button"
            data-testid={option.testId}
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={`obs-touch-target min-h-11 min-w-11 rounded-lg px-2 py-1.5 text-center text-xs leading-snug break-words transition ${active ? `${activeCls} font-semibold text-canvas` : "bg-white/6 text-ink-secondary hover:bg-white/12 hover:text-ink-primary"}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function AdvancedDetails({
  locale,
  count,
  children,
}: {
  locale: Locale;
  count?: number;
  children: ReactNode;
}) {
  return (
    <details
      data-testid="console-advanced-details"
      className="obs-advanced-details border-t border-white/10 pt-2.5"
    >
      <summary className={["obs-advanced-summary flex cursor-pointer select-none items-center",
        "justify-between gap-2 text-micro font-medium text-ink-secondary transition hover:text-ink-primary"].join(" ")}>
        <span>
          {SUMMARY_LABELS[locale]}{" "}
          {count !== undefined && (
            <span
              aria-hidden="true"
              className="ml-1 font-mono-tabular text-micro text-ink-muted"
            >
              ({count})
            </span>
          )}
        </span>
        <ChevronDown
          aria-hidden="true"
          size={14}
          className="obs-advanced-chevron text-ink-muted"
        />
      </summary>
      <div className="mt-2.5 space-y-3">{children}</div>
    </details>
  );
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
  const panelRef = useRef<HTMLElement | null>(null);
  const valColor = tone === "cyan" ? "text-cyan" : "text-amber";
  useEffect(
    () => () => {
      if (panelRef.current) delete panelRef.current.dataset.sliderDragging;
    },
    [],
  );
  const release = () => {
    if (panelRef.current) delete panelRef.current.dataset.sliderDragging;
    window.removeEventListener("pointerup", release);
    window.removeEventListener("pointercancel", release);
    window.removeEventListener("blur", release);
  };
  const handlePointerDown = (event: React.PointerEvent<HTMLInputElement>) => {
    panelRef.current = event.currentTarget.closest(
      '[data-hud-role="inspector"]',
    ) as HTMLElement | null;
    if (!panelRef.current) return;
    panelRef.current.dataset.sliderDragging = "true";
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* synthetic pointer events */
    }
    release();
    panelRef.current.dataset.sliderDragging = "true";
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
  };
  const handleInputChange = (raw: number) =>
    onChange(
      zeroSnapTolerance > 0 && Math.abs(raw) <= zeroSnapTolerance ? 0 : raw,
    );
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-xs text-ink-secondary">
        <span className="min-w-0 leading-snug">{label}</span>
        <span
          className={`shrink-0 font-mono-tabular ${valColor} ${valueClassName}`}
        >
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
        onPointerDown={handlePointerDown}
        onChange={(event) => handleInputChange(parseFloat(event.target.value))}
        className="obs-slider w-full"
        aria-label={label}
        aria-valuetext={ariaValueText}
      />
      {marks && marks.length > 0 && (
        <div className="mt-1 flex items-center justify-between gap-1 font-mono-tabular text-micro text-ink-secondary">
          {marks.map((mark) => {
            const active =
              Math.abs(value - mark.value) <= Math.max(step * 0.55, 0.01);
            return (
              <button
                key={mark.label}
                type="button"
                onClick={() => onChange(mark.value)}
                className={`rounded px-1.5 py-0.5 transition hover:bg-white/10 hover:text-white ${active ? `${valColor} font-semibold` : "text-ink-secondary"}`}
              >
                {mark.label}
              </button>
            );
          })}
        </div>
      )}
      {hint && <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}

export function Popover({
  open,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { open: boolean }) {
  const popoverRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = popoverRef.current as
      | (HTMLDivElement & {
          showPopover?: () => void;
          hidePopover?: () => void;
        })
      | null;
    if (!element) return;
    if (open) {
      if (typeof element.showPopover === "function") {
        try {
          element.showPopover();
        } catch {
          element.removeAttribute("popover");
        }
      } else {
        element.removeAttribute("popover");
      }
    } else if (typeof element.hidePopover === "function") {
      try {
        element.hidePopover();
      } catch {
        element.removeAttribute("popover");
      }
    }
  }, [open]);
  return open ? (
    <div ref={popoverRef} {...props} data-popover="manual">
      {children}
    </div>
  ) : null;
}
