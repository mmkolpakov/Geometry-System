import { Eye } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../content/uiStrings";
import { presetModelAuPerUnit } from "../domain/nbody3d";
import { evaluateCCCStage } from "../domain/sagaPhysics";
import type { PulseSoundKind } from "../engine/cosmicAudio";
import type { PhysicsController } from "../hooks/usePhysicsWorker";
import { useObservatoryStore } from "../state/observatoryStore";
import { HelpPopover } from "./HelpPopover";
import { HudActStepper } from "./hud/HudActStepper";
import { HudCanvasDock } from "./hud/HudCanvasDock";
import { HudInspector } from "./hud/HudInspector";
import { HudTopBar } from "./hud/HudTopBar";
import { OnboardingTour } from "./OnboardingTour";
import { SagaMapOverlay } from "./SagaMapOverlay";

function useCompactScaleReadout(): string {
  return useObservatoryStore((s) => {
    const ui = UI_STRINGS[s.locale];
    switch (s.act) {
      case "red-coast":
        return s.solarPhysicalScale
          ? `${ui.scalePhysical} · 0.4–30 ${ui.units.au}`
          : `${ui.scaleOverview} · 0.4–170 ${ui.units.au}`;
      case "three-suns":
        return `1 u ≈ ${presetModelAuPerUnit(s.triplePreset).toFixed(2)} ${ui.units.au}`;
      case "surface-sky":
        return `${ui.tempLabel}: ${s.sim.sky.equilibriumTempK.toFixed(0)} K · ${s.surfaceFov.toFixed(0)}°`;
      case "droplet-qcd":
        return s.dropletView === "pasta" ? "fm (10⁻¹⁵ m)" : "3.5 m · 10³ km";
      case "dark-forest":
        return `1 u = 1 ${ui.units.ly}`;
      case "photoid-time":
        return `r_s/r = ${s.dilationRsRatio.toFixed(2)}`;
      case "geometry-cosmos":
        return s.warpMode
          ? `v_s = ${s.warpBeta.toFixed(2)}c`
          : `K = ${s.curvatureK.toFixed(2)}`;
      case "dimensions":
        return s.dimMode === "slice4d"
          ? `w = ${s.sliceW.toFixed(2)}`
          : `π = ${Math.round(s.flattenProgress * 100)}%`;
      case "pocket-universe":
        return `b₀ = ${s.wormholeThroat.toFixed(2)} · −${s.pocketMassWithdrawnPct}%`;
      case "redemption-time":
        return `${evaluateCCCStage(s.cccProgress).effectiveDimensions.toFixed(1)}D · CCC`;
    }
  });
}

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

  const scaleReadout = useCompactScaleReadout();
  const ui = UI_STRINGS[locale];

  if (presentationMode) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={togglePresentationMode}
            className="obs-bar pointer-events-auto flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs text-ink-primary transition hover:border-amber/50"
          >
            <Eye size={14} className="text-amber" />
            <span>{ui.exitPresentation}</span>
          </button>
        </div>
        <div className="flex justify-end">
          <span className="obs-bar rounded-xl px-2.5 py-1 font-mono-tabular text-xs text-ink-secondary">
            {scaleReadout}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-3.5">
      <HudTopBar />

      <div className="relative my-2 flex min-h-0 flex-1 items-start justify-between gap-2">
        <HudInspector
          scaleReadout={scaleReadout}
          physics={physics}
          onPulseSound={onPulseSound}
        />
        <HudCanvasDock />
      </div>

      <HudActStepper scaleReadout={scaleReadout} />

      <OnboardingTour />
      <SagaMapOverlay />
      <HelpPopover open={activeModal === "help"} onClose={closeModal} />
    </div>
  );
}
