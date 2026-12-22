import { CircleQuestionMark, FlaskConical, Map as MapIcon } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { TOMOKO_UI } from "../../content/tomokoGuide";
import { UI_STRINGS } from "../../content/uiStrings";
import { useObservatoryStore } from "../../state/observatoryStore";
import { AudioControls } from "../components/AudioControls";
import { SettingsPopover } from "../components/SettingsPopover";
import { StereoXRPopover, type StereoXRPopoverProps } from "../components/StereoXRPopover";

export function HudTopBar({ onEnterXR, onExitXR, onToggleGyro }: StereoXRPopoverProps = {}) {
  const { locale, activeModal, tomokoOpen, toggleTomoko, toggleSagaMap, toggleHelp, openLab } =
    useObservatoryStore(
      useShallow((s) => ({
        locale: s.locale,
        activeModal: s.activeModal,
        tomokoOpen: s.tomokoOpen,
        toggleTomoko: s.toggleTomoko,
        toggleSagaMap: s.toggleSagaMap,
        toggleHelp: s.toggleHelp,
        openLab: s.openLab,
      })),
    );

  const ui = UI_STRINGS[locale];
  const tomokoUi = TOMOKO_UI[locale];

  return (
    <header
      data-hud-role="topbar"
      className="relative flex min-w-0 items-center justify-between gap-1 sm:gap-2"
    >
      {/* Left: Brand + Saga Map */}
      <div className="pointer-events-auto flex min-w-0 items-center gap-0.5 sm:gap-2">
        <div className="obs-bar flex shrink-0 items-center gap-1.5 rounded-xl px-1.5 py-1.5 sm:px-3">
          <span
            role="img"
            aria-label={ui.brand}
            title={ui.brand}
            className="shrink-0 font-editorial text-[10px] font-semibold tracking-tighter text-amber sm:text-base sm:tracking-widest"
          >
            <span className="hidden whitespace-nowrap sm:inline">{ui.brand}</span>
            <span
              aria-hidden="true"
              className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-amber/70 leading-none sm:hidden"
            >
              {ui.brand.charAt(0)}
            </span>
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
          className="obs-bar obs-topbar-btn flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-1 py-1.5 text-xs font-medium text-amber-bright transition hover:border-amber/50 sm:px-2.5 sm:py-2"
        >
          <MapIcon size={14} />
          <span className="hidden xl:inline">{ui.sagaMap}</span>
        </button>

        <button
          type="button"
          data-testid="lab-open-button"
          onClick={() => openLab()}
          title={
            locale === "ru"
              ? "Лаборатория: импорт, миссии, запись"
              : locale === "zh-CN"
                ? "实验室：导入、任务、录屏"
                : "Lab: Import, Missions, Share, Record"
          }
          aria-label={
            locale === "ru" ? "Лаборатория" : locale === "zh-CN" ? "实验室" : "Lab"
          }
          aria-expanded={activeModal === "lab"}
          aria-haspopup="dialog"
          className={`obs-bar obs-topbar-btn flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-1 py-1.5 text-xs font-medium transition sm:px-2.5 sm:py-2 ${
            activeModal === "lab"
              ? "border-cyan/70 bg-cyan/16 text-cyan-bright"
              : "text-cyan-bright hover:border-cyan/50"
          }`}
        >
          <FlaskConical size={14} />
          <span className="hidden xl:inline">
            {locale === "ru" ? "Лаб" : locale === "zh-CN" ? "实验" : "Lab"}
          </span>
        </button>
      </div>

      {/* Right: Tomoko Narrator Toggle + 3D/VR + Music Deck + Settings + Help */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5">
        <button
          type="button"
          data-testid="tomoko-toggle-button"
          onClick={toggleTomoko}
          aria-expanded={tomokoOpen}
          aria-controls="tomoko-narrator-panel"
          title={`${tomokoUi.name} — ${tomokoUi.subtitle}`}
          aria-label={tomokoUi.name}
          className={`obs-bar obs-topbar-btn relative flex shrink-0 items-center gap-1.5 rounded-xl px-1 py-1 text-xs font-medium transition sm:px-2 sm:py-1.5 ${
            tomokoOpen
              ? "border-amber/70 bg-amber/16 text-amber-bright"
              : "text-ink-secondary hover:border-cyan/50 hover:text-white"
          }`}
        >
          <span className="relative h-6 w-6 shrink-0 overflow-hidden rounded-full ring-1 ring-amber/50">
            <img
              src="./images/tomoko-avatar.webp"
              alt=""
              width={24}
              height={24}
              className="h-full w-full object-cover"
            />
          </span>
          <span className="hidden sm:inline">{tomokoUi.openButton}</span>
        </button>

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
          className="obs-bar obs-topbar-btn flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-1 py-1.5 text-xs font-medium text-ink-secondary transition hover:border-amber/45 hover:text-white sm:px-2.5 sm:py-2"
        >
          <CircleQuestionMark size={14} className="text-amber" />
          <span className="hidden xl:inline">{ui.helpButton}</span>
        </button>
      </div>
    </header>
  );
}
