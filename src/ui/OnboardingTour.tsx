import { ChevronLeft, ChevronRight, Sparkles, X } from "lucide-react";
import { useEffect } from "react";
import { UI_STRINGS } from "../content/uiStrings";
import { useObservatoryStore } from "../state/observatoryStore";

export function OnboardingTour() {
  const locale = useObservatoryStore((s) => s.locale);
  const tourOpen = useObservatoryStore((s) => s.tourOpen);
  const tourStep = useObservatoryStore((s) => s.tourStep);
  const presentationMode = useObservatoryStore((s) => s.presentationMode);
  const activeModal = useObservatoryStore((s) => s.activeModal);
  const closeTour = useObservatoryStore((s) => s.closeTour);
  const setTourStep = useObservatoryStore((s) => s.setTourStep);

  useEffect(() => {
    if (!tourOpen || activeModal !== "none") return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");
      if (e.key === "Escape") {
        e.preventDefault();
        closeTour(true);
      } else if (!inInput && e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        const st = useObservatoryStore.getState();
        const maxIdx = UI_STRINGS[st.locale].tourSteps.length - 1;
        if (st.tourStep >= maxIdx) closeTour(true);
        else setTourStep(st.tourStep + 1);
      } else if (!inInput && e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        const st = useObservatoryStore.getState();
        if (st.tourStep > 0) setTourStep(st.tourStep - 1);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [tourOpen, activeModal, closeTour, setTourStep]);

  if (!tourOpen || presentationMode || activeModal !== "none") return null;

  const ui = UI_STRINGS[locale];
  const steps = ui.tourSteps;
  const idx = Math.max(0, Math.min(steps.length - 1, tourStep));
  const step = steps[idx];
  const isLast = idx === steps.length - 1;

  return (
    <div
      className={["pointer-events-none fixed inset-x-3",
        "bottom-[max(1.5rem,calc(env(safe-area-inset-bottom)+1rem))] z-30 flex justify-center md:inset-x-auto md:bottom-10 md:left-1/2 md:-translate-x-1/2"].join(" ")}
    >
      <div
        role="region"
        data-testid="onboarding-tour"
        aria-label={ui.tourRegionLabel}
        className="obs-panel pointer-events-auto w-full max-w-[330px] rounded-2xl border-amber/45 bg-panel/95 p-3.5 text-ink-primary shadow-2xl backdrop-blur-xl"
      >
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div
            className="flex items-center gap-1.5 text-xs font-semibold text-amber"
            aria-label={`${ui.tourRegionLabel}: ${idx + 1} / ${steps.length}`}
          >
            <Sparkles size={13} aria-hidden="true" />
            <span className="font-mono-tabular" aria-hidden="true">
              {idx + 1} / {steps.length}
            </span>
            <span className="ml-1 flex items-center gap-1" aria-hidden="true">
              {steps.map((_, dotIdx) => (
                <span
                  key={dotIdx}
                  className={`h-1.5 rounded-full transition-all ${
                    dotIdx === idx ? "w-3.5 bg-amber" : "w-1.5 bg-white/25"
                  }`}
                />
              ))}
            </span>
          </div>
          <button
            type="button"
            data-testid="tour-close-button"
            onClick={() => closeTour(true)}
            aria-label={ui.tourSkip}
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg p-1 text-ink-muted transition hover:bg-white/10 hover:text-white"
          >
            <X size={14} />
          </button>
        </div>

        <h2 className="font-editorial text-sm font-semibold text-ink-primary">
          {step.title}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{step.body}</p>

        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="tour-skip-button"
            onClick={() => closeTour(true)}
            className="min-h-[36px] px-1 text-xs text-ink-muted underline-offset-2 hover:text-white hover:underline"
          >
            {ui.tourSkip}
          </button>

          <div className="flex items-center gap-1.5">
            {idx > 0 && (
              <button
                type="button"
                data-testid="tour-prev-button"
                onClick={() => setTourStep(idx - 1)}
                className="flex min-h-[36px] items-center gap-0.5 rounded-lg bg-white/8 px-2.5 py-1 text-xs text-ink-secondary hover:bg-white/16 hover:text-white"
              >
                <ChevronLeft size={13} />
                {ui.tourBack}
              </button>
            )}
            <button
              type="button"
              data-testid={isLast ? "tour-finish-button" : "tour-next-button"}
              onClick={() => (isLast ? closeTour(true) : setTourStep(idx + 1))}
              className="flex min-h-[36px] items-center gap-0.5 rounded-lg bg-amber px-3 py-1 text-xs font-semibold text-canvas transition hover:bg-amber-bright"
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
