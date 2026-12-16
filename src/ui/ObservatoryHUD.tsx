import { Eye } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../content/uiStrings";
import type { PulseSoundKind } from "../engine/cosmicAudio";
import type { PhysicsController } from "../hooks/usePhysicsWorker";
import { useObservatoryStore } from "../state/observatoryStore";
import { HelpPopover } from "./HelpPopover";
import { CompactScaleReadout } from "./hud/CompactScaleReadout";
import { HudActStepper } from "./hud/HudActStepper";
import { HudCanvasDock } from "./hud/HudCanvasDock";
import { HudInspector } from "./hud/HudInspector";
import { HudTopBar } from "./hud/HudTopBar";
import { OnboardingTour } from "./OnboardingTour";
import { SagaMapOverlay } from "./SagaMapOverlay";

export function ObservatoryHUD({
  physics,
  onPulseSound,
}: {
  physics: PhysicsController;
  onPulseSound: (kind?: PulseSoundKind) => void;
}) {
  const { locale, presentationMode, activeModal, togglePresentationMode, closeModal } =
    useObservatoryStore(
      useShallow((s) => ({
        locale: s.locale,
        presentationMode: s.presentationMode,
        activeModal: s.activeModal,
        togglePresentationMode: s.togglePresentationMode,
        closeModal: s.closeModal,
      })),
    );

  const ui = UI_STRINGS[locale];

  if (presentationMode) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={togglePresentationMode}
            className="obs-bar obs-touch-target pointer-events-auto flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs text-ink-primary transition hover:border-amber/50"
          >
            <Eye size={14} className="text-amber" />
            <span>{ui.exitPresentation}</span>
          </button>
        </div>
        <div className="flex justify-end">
          <span className="obs-bar rounded-xl px-2.5 py-1 font-mono-tabular text-xs text-ink-secondary">
            <CompactScaleReadout />
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between pt-[max(0.625rem,env(safe-area-inset-top))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(0.625rem,env(safe-area-inset-bottom))] pl-[max(0.625rem,env(safe-area-inset-left))] sm:p-3.5">
      <HudTopBar />

      <div className="relative my-2 flex min-h-0 flex-1 items-start justify-between gap-2">
        <HudInspector physics={physics} onPulseSound={onPulseSound} />
        <HudCanvasDock />
      </div>

      <HudActStepper />

      <OnboardingTour />
      <SagaMapOverlay />
      <HelpPopover open={activeModal === "help"} onClose={closeModal} />
    </div>
  );
}
