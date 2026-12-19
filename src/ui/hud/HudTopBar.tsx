import { CircleQuestionMark, Map as MapIcon } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { DEPTH_LEVELS, useObservatoryStore } from "../../state/observatoryStore";
import { AudioControls } from "../components/AudioControls";
import { SettingsPopover } from "../components/SettingsPopover";
import { StereoXRPopover, type StereoXRPopoverProps } from "../components/StereoXRPopover";

export function HudTopBar({ onEnterXR, onExitXR, onToggleGyro }: StereoXRPopoverProps = {}) {
  const { locale, depth, activeModal, setDepth, toggleSagaMap, toggleHelp } =
    useObservatoryStore(
      useShallow((s) => ({
        locale: s.locale,
        depth: s.depth,
        activeModal: s.activeModal,
        setDepth: s.setDepth,
        toggleSagaMap: s.toggleSagaMap,
        toggleHelp: s.toggleHelp,
      })),
    );

  const ui = UI_STRINGS[locale];

  return (
    <header
      data-hud-role="topbar"
      className="relative flex flex-wrap items-center justify-between gap-1.5 sm:gap-2"
    >
      {/* Order 1: Brand + Saga Map */}
      <div className="pointer-events-auto order-1 flex min-w-0 items-center gap-1 sm:gap-2">
        <div className="obs-bar flex min-w-0 items-center gap-2 rounded-xl px-2 py-1.5 sm:px-3">
          <span className="truncate font-editorial text-[11px] font-semibold tracking-tight text-amber sm:text-base sm:tracking-widest">
            {ui.brand}
          </span>
          <span className="hidden h-3.5 w-px bg-white/15 xl:inline-block" />
          <span className="hidden text-xs text-ink-secondary xl:inline">
            {ui.subtitle}
          </span>
        </div>

        <button
          type="button"
          data-testid="saga-map-button"
          onClick={toggleSagaMap}
          title={ui.sagaMap}
          aria-label={ui.sagaMap}
          aria-expanded={activeModal === "saga-map"}
          aria-haspopup="dialog"
          className="obs-bar obs-topbar-btn flex items-center justify-center gap-1.5 rounded-xl px-1.5 py-1.5 text-xs font-medium text-amber-bright transition hover:border-amber/50 sm:px-2.5 sm:py-2"
        >
          <MapIcon size={14} />
          <span className="hidden xl:inline">{ui.sagaMap}</span>
        </button>
      </div>

      {/* Order 3 (mobile Row 2) / Order 2 (sm+): Explanation Depth (L1 / L2 / L3) */}
      <div className="pointer-events-auto order-3 flex w-full items-center sm:order-2 sm:w-auto">
        <div
          role="group"
          aria-label={ui.depthGroupLabel}
          className="obs-bar grid w-full grid-cols-3 items-center gap-0.5 rounded-xl p-0.5 sm:flex sm:w-auto"
        >
          {DEPTH_LEVELS.map((lvl) => {
            const active = depth === lvl;
            return (
              <button
                key={lvl}
                type="button"
                data-testid={`depth-${lvl}`}
                aria-pressed={active}
                title={ui.depthLabels[lvl].hint}
                onClick={() => setDepth(lvl)}
                className={`rounded-lg px-2 py-1.5 text-center text-[11px] font-medium transition sm:px-2.5 sm:text-xs ${
                  active
                    ? "bg-amber font-semibold text-canvas"
                    : "text-ink-secondary hover:bg-white/8 hover:text-white"
                }`}
              >
                {ui.depthLabels[lvl].short}
              </button>
            );
          })}
        </div>
      </div>

      {/* Order 2 (mobile Row 1 right) / Order 3 (sm+): 3D/VR + Music Deck + Settings + Help */}
      <div className="pointer-events-auto order-2 flex shrink-0 items-center gap-0.5 sm:order-3 sm:gap-1.5">
        <StereoXRPopover
          onEnterXR={onEnterXR}
          onExitXR={onExitXR}
          onToggleGyro={onToggleGyro}
        />
        <AudioControls compact />
        <SettingsPopover />

        <button
          type="button"
          data-testid="help-button"
          onClick={toggleHelp}
          title={ui.helpButton}
          aria-label={ui.helpButton}
          aria-expanded={activeModal === "help"}
          aria-haspopup="dialog"
          className="obs-bar obs-topbar-btn flex items-center justify-center gap-1.5 rounded-xl px-1.5 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-amber/45 hover:text-white sm:px-2.5 sm:py-2"
        >
          <CircleQuestionMark size={14} className="text-amber" />
          <span className="hidden xl:inline">{ui.helpButton}</span>
        </button>
      </div>
    </header>
  );
}
