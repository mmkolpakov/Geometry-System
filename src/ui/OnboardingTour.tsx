import { ChevronLeft, ChevronRight, Sparkles, X } from "lucide-react";
import { useEffect } from "react";
import { UI_STRINGS } from "../content/uiStrings";
import { useObservatoryStore } from "../state/observatoryStore";

export function OnboardingTour() {
  const locale = useObservatoryStore((s) => s.locale);
  const tourOpen = useObservatoryStore((s) => s.tourOpen);
  const tourStep = useObservatoryStore((s) => s.tourStep);
  const presentationMode = useObservatoryStore((s) => s.presentationMode);
  const sagaMapOpen = useObservatoryStore((s) => s.sagaMapOpen);
  const closeTour = useObservatoryStore((s) => s.closeTour);
  const setTourStep = useObservatoryStore((s) => s.setTourStep);

  useEffect(() => {
    if (!tourOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTour(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tourOpen, closeTour]);

  if (!tourOpen || presentationMode || sagaMapOpen) return null;

  const ui = UI_STRINGS[locale];
  const steps = ui.tourSteps;
  const idx = Math.max(0, Math.min(steps.length - 1, tourStep));
  const step = steps[idx];
  const isLast = idx === steps.length - 1;

  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-14 z-[25] flex justify-center sm:inset-x-auto sm:right-4 sm:bottom-14 sm:justify-end">
      <div
        role="region"
        data-testid="onboarding-tour"
        aria-label={ui.tourRegionLabel}
        className="obs-panel pointer-events-auto w-full max-w-[330px] rounded-xl border border-[#dfa854]/45 bg-[#0d1119]/92 p-3.5 text-[#dce4ef] shadow-2xl"
      >
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#dfa854]">
            <Sparkles size={13} />
            <span>
              {idx + 1} / {steps.length}
            </span>
          </div>
          <button
            type="button"
            data-testid="tour-close-button"
            onClick={() => closeTour(true)}
            aria-label={ui.tourSkip}
            className="rounded-md p-1 text-[#9fb0c7] hover:bg-white/10 hover:text-white"
          >
            <X size={14} />
          </button>
        </div>

        <h2 className="font-editorial text-sm font-semibold text-[#f5f8fc]">
          {step.title}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[#c9d4e3]">{step.body}</p>

        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="tour-skip-button"
            onClick={() => closeTour(true)}
            className="text-[11px] text-[#9fb0c7] underline-offset-2 hover:text-white hover:underline"
          >
            {ui.tourSkip}
          </button>

          <div className="flex items-center gap-1.5">
            {idx > 0 && (
              <button
                type="button"
                data-testid="tour-prev-button"
                onClick={() => setTourStep(idx - 1)}
                className="flex items-center gap-0.5 rounded-lg bg-white/8 px-2 py-1 text-[11px] text-[#d8e1ed] hover:bg-white/16"
              >
                <ChevronLeft size={13} />
                {ui.tourBack}
              </button>
            )}
            <button
              type="button"
              data-testid={isLast ? "tour-finish-button" : "tour-next-button"}
              onClick={() => (isLast ? closeTour(true) : setTourStep(idx + 1))}
              className="flex items-center gap-0.5 rounded-lg bg-[#dfa854] px-2.5 py-1 text-[11px] font-semibold text-[#0b0e14] hover:bg-[#eab86a]"
            >
              {isLast ? ui.tourFinish : ui.tourNext}
              {!isLast && <ChevronRight size={13} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
