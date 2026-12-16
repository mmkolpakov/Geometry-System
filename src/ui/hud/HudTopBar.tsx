import { HelpCircle, Map as MapIcon } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { DEPTH_LEVELS, useObservatoryStore } from "../../state/observatoryStore";
import { AudioControls } from "../components/AudioControls";
import { SettingsPopover } from "../components/SettingsPopover";

export function HudTopBar() {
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
      {/* Group 1 & 2: Brand + Saga Map + Explanation Depth (L1 / L2 / L3) */}
      <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
        <div className="obs-bar flex items-center gap-2 rounded-xl px-2.5 py-1.5 sm:px-3">
          <span className="font-editorial text-sm font-semibold tracking-widest text-amber sm:text-base">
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
          aria-pressed={activeModal === "saga-map"}
          className="obs-bar obs-touch-target flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-amber-bright transition hover:border-amber/50"
        >
          <MapIcon size={14} />
          <span className="hidden xl:inline">{ui.sagaMap}</span>
        </button>

        <div
          role="group"
          aria-label={ui.depthGroupLabel}
          className="obs-bar flex items-center gap-0.5 rounded-xl p-0.5"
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
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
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

      {/* Group 3, 4 & 5: Music Deck + Settings Popover + Help */}
      <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
        <AudioControls compact />
        <SettingsPopover />

        <button
          type="button"
          data-testid="help-button"
          onClick={toggleHelp}
          title={ui.helpButton}
          aria-label={ui.helpButton}
          aria-pressed={activeModal === "help"}
          className="obs-bar obs-touch-target flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-ink-secondary transition hover:border-amber/45 hover:text-white"
        >
          <HelpCircle size={14} className="text-amber" />
          <span className="hidden xl:inline">{ui.helpButton}</span>
        </button>
      </div>
    </header>
  );
}
