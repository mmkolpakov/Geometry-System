import { CircleQuestionMark } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { OBSERVATORY_ACTS } from "../../content/acts";
import { TOMOKO_UI } from "../../content/tomokoGuide";
import { UI_STRINGS } from "../../content/uiStrings";
import { useObservatoryStore } from "../../state/observatoryStore";
import { AudioControls } from "../components/AudioControls";
import { SettingsPopover } from "../components/SettingsPopover";
import { StereoXRPopover, type StereoXRPopoverProps } from "../components/StereoXRPopover";

export function HudTopBar({ onEnterXR, onExitXR, onToggleGyro }: StereoXRPopoverProps = {}) {
  const {
    locale,
    act,
    activeModal,
    tomokoOpen,
    toggleTomoko,
    toggleSagaMap,
    toggleHelp,
    openLab,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      act: s.act,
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
  const currentAct =
    OBSERVATORY_ACTS.find((a) => a.id === act) ?? OBSERVATORY_ACTS[0];

  const tocLabel =
    locale === "ru" ? "Оглавление" : locale === "zh-CN" ? "目录" : "Chapters";
  const labLabel =
    locale === "ru" ? "Лаборатория" : locale === "zh-CN" ? "实验室" : "Lab";
  const mobileBrand = locale === "zh-CN" ? "星历" : ui.brand;

  return (
    <header
      data-hud-role="topbar"
      className="relative flex h-12 min-w-0 items-center justify-between gap-1.5 sm:h-14 sm:gap-2"
    >
      {/* Left: Editorial brand wordmark preserved across mobile + desktop (G6 mobile lockup) */}
      <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
        <span
          role="img"
          data-testid="topbar-brand-wordmark"
          aria-label={ui.brand}
          title={ui.brand}
          className="shrink-0 whitespace-nowrap text-[clamp(0.625rem,3.1vw,0.71875rem)] tracking-[0.04em] text-[#f5f0e6] sm:text-[0.96875rem] sm:tracking-[0.18em]"
          style={{ fontVariationSettings: '"wght" 500' }}
        >
          <span className="sm:hidden">{mobileBrand}</span>
          <span className="hidden sm:inline">{ui.brand}</span>
        </span>
        <span className="hidden h-3.5 w-px bg-[#e8cfa0]/18 lg:inline-block" />
        <div className="hidden min-w-0 items-baseline gap-2.5 lg:flex">
          <span className="shrink-0 font-mono-tabular text-[0.8125rem] font-medium text-amber-bright">
            {`${currentAct.index} / ${OBSERVATORY_ACTS.length}`}
          </span>
          <span
            title={currentAct.title[locale]}
            className="hidden min-w-0 truncate text-[0.84375rem] text-ink-secondary xl:inline 2xl:hidden"
          >
            {currentAct.shortNav[locale]}
          </span>
          <span className="hidden min-w-0 truncate text-[0.84375rem] text-ink-secondary 2xl:inline">
            {currentAct.title[locale]}
          </span>
        </div>
      </div>

      {/* Right: Quiet 2026->2030 hairline navigation with single mobile baseline */}
      <nav
        aria-label="Observatory navigation"
        className="pointer-events-auto flex min-w-0 shrink-0 items-center justify-end gap-0.5 sm:w-auto sm:gap-1.5 lg:gap-3"
      >
        {/* C1: Tomoko museum 4:5 portrait trigger (uniform 44px mobile touch target) */}
        <button
          type="button"
          data-testid="tomoko-toggle-button"
          onClick={toggleTomoko}
          aria-expanded={tomokoOpen}
          aria-controls="tomoko-narrator-panel"
          title={`${tomokoUi.name} (T)`}
          aria-label={tomokoUi.name}
          className={`obs-touch-target inline-flex min-h-[44px] min-w-[44px] justify-center rounded-full border sm:min-h-0 sm:min-w-0 sm:rounded-none sm:border-0 sm:border-b-[1.5px] shrink-0 items-center gap-1.5 px-0.5 py-1 text-[0.8125rem] transition sm:gap-2 sm:px-1 sm:text-[0.875rem] ${
            tomokoOpen
              ? "border-amber text-ink-primary"
              : "border-white/14 bg-white/4 text-ink-secondary hover:text-ink-primary sm:border-transparent sm:bg-transparent"
          }`}
        >
          <span className="obs-tomoko-frame block h-[26px] w-[21px] shrink-0">
            <img
              src="./images/tomoko-avatar.webp"
              alt=""
              draggable={false}
              className="block h-full w-full object-cover object-top"
            />
          </span>
          {/* Name label collapses below sm so mobile keeps brand + uniform 44px targets on 1 row */}
          <span className="hidden sm:inline">{tomokoUi.openButton}</span>
        </button>

        <span className="hidden h-3 w-px shrink-0 bg-white/10 sm:inline-block" />

        {/* C9: Canonical 10-act Saga Map / Table of Contents */}
        <button
          type="button"
          data-testid="saga-map-button"
          onClick={toggleSagaMap}
          title={`${ui.sagaMap} (M)`}
          aria-label={ui.sagaMap}
          aria-expanded={activeModal === "saga-map"}
          aria-haspopup="dialog"
          className={`obs-touch-target inline-flex min-h-[44px] min-w-[44px] justify-center rounded-full border sm:min-h-0 sm:min-w-0 sm:rounded-none sm:border-0 sm:border-b-[1.5px] shrink-0 items-center gap-1 px-0.5 py-1 text-[0.75rem] transition sm:px-1 sm:text-[0.875rem] ${
            activeModal === "saga-map"
              ? "border-amber text-ink-primary"
              : "border-white/14 bg-white/4 text-ink-secondary hover:text-ink-primary sm:border-transparent sm:bg-transparent"
          }`}
        >
          <span className="hidden sm:inline">{tocLabel}</span>
          <span className="inline-flex items-center sm:hidden font-mono-tabular text-[0.75rem] font-medium text-amber-bright">
            {String(currentAct.index).padStart(2, "0")}/{String(OBSERVATORY_ACTS.length).padStart(2, "0")}
            <span aria-hidden="true" className="ml-0.5 text-[0.6875rem] text-[#cbd7e6]">▾</span>
          </span>
        </button>

        <span className="hidden h-3 w-px shrink-0 bg-white/10 sm:inline-block" />

        {/* C4 + C5: Observatory Lab (7 importers, presets, missions, compare, share, record) */}
        <button
          type="button"
          data-testid="lab-open-button"
          onClick={() => openLab()}
          title={labLabel}
          aria-label={labLabel}
          aria-expanded={activeModal === "lab"}
          aria-haspopup="dialog"
          className={`obs-touch-target hidden shrink-0 items-center border-b-[1.5px] px-0.5 py-1 text-[0.8125rem] transition sm:inline-flex sm:px-1 sm:text-[0.875rem] ${
            activeModal === "lab"
              ? "border-[#e8cfa0] text-ink-primary"
              : "border-transparent text-ink-secondary hover:text-ink-primary"
          }`}
        >
          <span>{labLabel}</span>
        </button>

        <span className="hidden h-3 w-px shrink-0 bg-white/10 sm:inline-block" />

        {/* C2 + C7 + C8 + C10: Quiet Media / View controls cluster */}
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <AudioControls compact />
          <div className="hidden md:block">
            <StereoXRPopover
              onEnterXR={onEnterXR}
              onExitXR={onExitXR}
              onToggleGyro={onToggleGyro}
            />
          </div>
          <SettingsPopover />
          <button
            type="button"
            data-testid="help-button"
            onClick={toggleHelp}
            title={ui.helpButton}
            aria-label={ui.helpButton}
            aria-expanded={activeModal === "help"}
            aria-haspopup="dialog"
            className="obs-touch-target hidden items-center justify-center rounded-[2px] p-1.5 text-ink-secondary transition hover:text-ink-primary lg:inline-flex"
          >
            <CircleQuestionMark size={15} />
          </button>
        </div>
      </nav>
    </header>
  );
}
