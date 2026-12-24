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
    hudCollapsed,
    toggleTomoko,
    toggleHudCollapsed,
    toggleSagaMap,
    toggleHelp,
    openLab,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      act: s.act,
      activeModal: s.activeModal,
      tomokoOpen: s.tomokoOpen,
      hudCollapsed: s.hudCollapsed,
      toggleTomoko: s.toggleTomoko,
      toggleHudCollapsed: s.toggleHudCollapsed,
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
  const consoleLabel =
    locale === "ru" ? "Пульт" : locale === "zh-CN" ? "控制台" : "Console";
  const labLabel =
    locale === "ru" ? "Лаборатория" : locale === "zh-CN" ? "实验室" : "Lab";

  return (
    <header
      data-hud-role="topbar"
      className="relative flex h-12 min-w-0 items-center gap-2 sm:h-14 sm:justify-between"
    >
      {/* Left: Quiet editorial brand + current chapter crumb (brand from sm, crumb from lg) */}
      <div className="hidden min-w-0 items-center gap-3 sm:flex">
        <span
          role="img"
          aria-label={ui.brand}
          title={ui.brand}
          className="min-w-0 truncate text-[15px] tracking-[-0.01em] text-ink-primary sm:text-[16px]"
          style={{ fontVariationSettings: '"wght" 570' }}
        >
          {ui.brand}
        </span>
        <span className="hidden h-3.5 w-px bg-white/10 lg:inline-block" />
        <div className="hidden min-w-0 items-baseline gap-2.5 lg:flex">
          <span className="shrink-0 font-mono-tabular text-[13px] font-medium text-amber-bright">
            {`${currentAct.index} / ${OBSERVATORY_ACTS.length}`}
          </span>
          <span className="hidden truncate text-[13.5px] text-ink-secondary xl:inline">
            {currentAct.title[locale]}
          </span>
        </div>
      </div>

      {/* Right: Quiet 2026->2030 hairline navigation with stable mobile spacing */}
      <nav
        aria-label="Observatory navigation"
        className="pointer-events-auto flex w-full min-w-0 shrink-0 items-center gap-2 sm:w-auto sm:justify-end sm:gap-1.5 lg:gap-3"
      >
        {/* C1: Tomoko museum 4:5 portrait trigger (no AI circle, no animate-pulse) */}
        <button
          type="button"
          data-testid="tomoko-toggle-button"
          onClick={toggleTomoko}
          aria-expanded={tomokoOpen}
          aria-controls="tomoko-narrator-panel"
          title={`${tomokoUi.name} (T)`}
          aria-label={tomokoUi.name}
          className={`obs-touch-target inline-flex shrink-0 items-center gap-1.5 border-b-[1.5px] px-0.5 py-1 text-[13px] transition sm:gap-2 sm:px-1 sm:text-[14px] ${
            tomokoOpen
              ? "border-amber text-ink-primary"
              : "border-transparent text-ink-secondary hover:text-ink-primary"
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
          {/* Name label collapses below 400px so the 360px topbar keeps every control on one row */}
          <span className="max-[400px]:hidden">{tomokoUi.openButton}</span>
        </button>

        <span className="h-3 w-px shrink-0 bg-white/10" />

        {/* C9: Canonical 10-act Saga Map / Table of Contents */}
        <button
          type="button"
          data-testid="saga-map-button"
          onClick={toggleSagaMap}
          title={ui.sagaMap}
          aria-label={ui.sagaMap}
          aria-expanded={activeModal === "saga-map"}
          aria-haspopup="dialog"
          className={`obs-touch-target inline-flex shrink-0 items-center border-b-[1.5px] px-0.5 py-1 text-[13px] transition sm:px-1 sm:text-[14px] ${
            activeModal === "saga-map"
              ? "border-amber text-ink-primary"
              : "border-transparent text-ink-secondary hover:text-ink-primary"
          }`}
        >
          <span className="hidden sm:inline">{tocLabel}</span>
          <span className="sm:hidden">
            {locale === "ru" ? "Главы" : tocLabel}{" "}
            <span className="font-mono-tabular text-[11px] text-amber-bright/90">
              {String(currentAct.index).padStart(2, "0")}/{String(OBSERVATORY_ACTS.length).padStart(2, "0")}
            </span>
          </span>
        </button>

        <span className="h-3 w-px shrink-0 bg-white/10" />

        {/* C3 + C6: Engineering Console drawer (mutually exclusive with Tomoko, hotkey P) */}
        <button
          type="button"
          data-testid="hud-expand-button"
          onClick={toggleHudCollapsed}
          aria-expanded={!hudCollapsed}
          aria-controls="observatory-inspector"
          title={`${consoleLabel} (C)`}
          aria-label={consoleLabel}
          className={`obs-touch-target inline-flex shrink-0 items-center border-b-[1.5px] px-0.5 py-1 text-[13px] transition sm:px-1 sm:text-[14px] ${
            !hudCollapsed
              ? "border-cyan-bright text-ink-primary"
              : "border-transparent text-ink-secondary hover:text-ink-primary"
          }`}
        >
          <span>{consoleLabel}</span>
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
          className={`obs-touch-target hidden shrink-0 items-center border-b-[1.5px] px-0.5 py-1 text-[13px] transition sm:inline-flex sm:px-1 sm:text-[14px] ${
            activeModal === "lab"
              ? "border-cyan-bright text-ink-primary"
              : "border-transparent text-ink-secondary hover:text-ink-primary"
          }`}
        >
          <span>{labLabel}</span>
        </button>

        <span className="h-3 w-px shrink-0 bg-white/10" />

        {/* C2 + C7 + C8 + C10: Quiet Media / View controls cluster */}
        <div className="flex shrink-0 items-center gap-1">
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
