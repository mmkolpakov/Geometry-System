import { Check, CircleQuestionMark, EyeOff, FlaskConical, RotateCcw, Settings, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { useDismissablePopover } from "../../hooks/useDismissablePopover";
import {
  LOCALES,
  PERFORMANCE_MODES,
  SPOILER_TIERS,
  useObservatoryStore,
  serializeObservatoryQuery,
  type Locale,
  type PerformanceMode,
  type SpoilerTier,
} from "../../state/observatoryStore";
import { Popover } from "../primitives/PlatformPrimitives";
const LOCALE_LABELS: Record<Locale, string> = {
  ru: "RU",
  en: "EN",
  "zh-CN": "中文",
};
export function SettingsPopover() {
  const {
    locale,
    spoilerTier,
    performanceMode,
    showFpsMeter,
    characterShortcutsEnabled,
    setLocale,
    setSpoilerTier,
    setPerformanceMode,
    toggleFpsMeter,
    toggleCharacterShortcuts,
    requestCameraReset,
    togglePresentationMode,
    openLab,
    toggleHelp,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      spoilerTier: s.spoilerTier,
      performanceMode: s.performanceMode,
      showFpsMeter: s.showFpsMeter,
      characterShortcutsEnabled: s.characterShortcutsEnabled,
      setLocale: s.setLocale,
      setSpoilerTier: s.setSpoilerTier,
      setPerformanceMode: s.setPerformanceMode,
      toggleFpsMeter: s.toggleFpsMeter,
      toggleCharacterShortcuts: s.toggleCharacterShortcuts,
      requestCameraReset: s.requestCameraReset,
      togglePresentationMode: s.togglePresentationMode,
      openLab: s.openLab,
      toggleHelp: s.toggleHelp,
    })),
  );
  const { open, setOpen, wrapRef, triggerRef } = useDismissablePopover();
  const [copied, setCopied] = useState(false);
  const ui = UI_STRINGS[locale];
  const labLabel =
    ui.archAudit.lab;
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(t);
  }, [copied]);
  const handleCopyShare = async () => {
    try {
      if (!navigator.clipboard?.writeText) return;
      const query = serializeObservatoryQuery(useObservatoryStore.getState());
      const url = `${window.location.origin}${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };
  return (
    <div ref={wrapRef} className="sm:relative">
      <button
        ref={triggerRef}
        type="button"
        data-testid="settings-button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`${ui.settingsButton} (${LOCALE_LABELS[locale]})`}
        title={ui.settingsTitle}
        className={`obs-bar obs-topbar-btn flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-full border border-white/14 bg-white/4 px-1 py-1.5 text-xs font-medium transition sm:min-h-0 sm:min-w-0 sm:gap-1.5 sm:rounded-xl sm:px-2.5 sm:py-2 ${
          open ? "border-amber/55 text-white" : "text-ink-secondary hover:text-white"
        }`}
      >
        <Settings size={14} className={open ? "text-amber" : "text-ink-secondary"} />
        <span className="hidden font-mono-tabular uppercase sm:inline">{LOCALE_LABELS[locale]}</span>
      </button>
      <Popover open={open}
          role="dialog"
          data-testid="settings-popover"
          aria-label={ui.settingsTitle}
          className={["obs-panel obs-scroll absolute inset-x-0 top-full z-(--z-popover) mt-2 max-h-[min(78dvh,calc(100dvh-5rem))] w-auto space-y-3",
            "overflow-y-auto rounded-2xl bg-panel-bar/96 p-3.5 text-xs text-ink-primary shadow-2xl backdrop-blur-xl sm:left-auto sm:right-0 sm:w-72"].join(" ")}
        >
          <div className="font-semibold tracking-wider uppercase text-amber">
            {ui.settingsTitle}
          </div>
          <div className="space-y-1">
            <div className="text-ink-muted">{ui.languageLabel}</div>
            <div
              className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-white/4 p-1"
              role="group"
              aria-label={ui.languageLabel}
            >
              {LOCALES.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  data-testid={`lang-${loc}`}
                  aria-pressed={locale === loc}
                  onClick={() => setLocale(loc)}
                  className={`rounded-lg px-2 py-1.5 font-medium transition ${
                    locale === loc
                      ? "bg-amber font-semibold text-canvas"
                      : "text-ink-secondary hover:bg-white/8 hover:text-white"
                  }`}
                >
                  {LOCALE_LABELS[loc]}
                </button>
              ))}
            </div>
          </div>
          <label className="block space-y-1">
            <span className="text-ink-muted">{ui.spoilerGroupLabel}</span>
            <select
              aria-label={ui.spoilerGroupLabel}
              data-testid="spoiler-select"
              value={spoilerTier}
              onChange={(e) => setSpoilerTier(e.target.value as SpoilerTier)}
              className="w-full cursor-pointer rounded-xl border border-white/12 bg-inset px-2.5 py-2 text-base font-medium text-ink-primary md:py-1.5 md:text-xs"
            >
              {SPOILER_TIERS.map((tier) => (
                <option key={tier} value={tier} className="bg-surface">
                  {ui.spoilerLabels[tier]}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-1">
            <div className="text-ink-muted">{ui.performanceLabel}</div>
            <div
              className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-white/4 p-1"
              role="group"
              aria-label={ui.performanceLabel}
            >
              {PERFORMANCE_MODES.map((mode: PerformanceMode) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`perf-${mode}`}
                  aria-pressed={performanceMode === mode}
                  onClick={() => setPerformanceMode(mode)}
                  className={`rounded-lg px-1.5 py-1.5 font-medium transition ${
                    performanceMode === mode
                      ? "bg-amber font-semibold text-canvas"
                      : "text-ink-secondary hover:bg-white/8 hover:text-white"
                  }`}
                >
                  {ui.performanceModes[mode]}
                </button>
              ))}
            </div>
            <button
              type="button"
              data-testid="fps-meter-toggle"
              aria-pressed={showFpsMeter}
              onClick={toggleFpsMeter}
              className={`obs-touch-target flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition ${
                showFpsMeter
                  ? "border-accent/50 bg-accent/10 text-accent-paper"
                  : "border-white/10 bg-white/5 text-ink-secondary hover:bg-white/12 hover:text-white"
              }`}
            >
              <span>{ui.fpsMeterLabel}</span>
              <span
                aria-hidden="true"
                className={`relative h-4 w-7 shrink-0 rounded-full transition ${
                  showFpsMeter ? "bg-accent/75" : "bg-white/15"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${
                    showFpsMeter ? "left-3.5" : "left-0.5"
                  }`}
                />
              </span>
            </button>
            <button
              type="button"
              data-testid="character-shortcuts-toggle"
              aria-pressed={characterShortcutsEnabled}
              onClick={toggleCharacterShortcuts}
              className={`obs-touch-target flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition ${
                characterShortcutsEnabled
                  ? "border-accent/50 bg-accent/10 text-accent-paper"
                  : "border-white/10 bg-white/5 text-ink-secondary hover:bg-white/12 hover:text-white"
              }`}
            >
              <span className="text-left">
                <span className="block">{ui.characterShortcutsLabel}</span>
                <span className="mt-0.5 block text-micro text-ink-muted">{ui.characterShortcutsHint}</span>
              </span>
              <span aria-hidden="true" className={`relative h-4 w-7 shrink-0 rounded-full transition ${characterShortcutsEnabled ? "bg-accent/75" : "bg-white/15"}`}>
                <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${characterShortcutsEnabled ? "left-3.5" : "left-0.5"}`} />
              </span>
            </button>
          </div>
          <div className="grid grid-cols-1 gap-1.5 border-t border-white/10 pt-2.5">
            <button
              type="button"
              data-testid="settings-lab-button"
              onClick={() => {
                openLab();
                setOpen(false);
              }}
              className={["obs-touch-target flex items-center gap-2 rounded-lg border border-accent/25",
                "bg-accent/8 px-3 py-2 text-xs text-accent-paper transition hover:bg-accent/16 sm:hidden"].join(" ")}
            >
              <FlaskConical size={13} className="shrink-0 text-amber" />
              <span>{labLabel}</span>
            </button>
            <button
              type="button"
              data-testid="settings-help-button"
              onClick={() => {
                toggleHelp();
                setOpen(false);
              }}
              className={["obs-touch-target flex items-center gap-2 rounded-lg border border-white/10 bg-white/5",
                "px-3 py-2 text-xs text-ink-secondary transition hover:bg-white/12 hover:text-white lg:hidden"].join(" ")}
            >
              <CircleQuestionMark size={13} className="shrink-0 text-ink-muted" />
              <span>{ui.helpButton}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                requestCameraReset();
                setOpen(false);
              }}
              className={["obs-touch-target flex items-center gap-2 rounded-lg border border-white/10",
                "bg-white/5 px-3 py-2 text-xs text-ink-secondary transition hover:bg-white/12 hover:text-white"].join(" ")}
            >
              <RotateCcw size={13} className="shrink-0 text-amber" />
              <span>{ui.resetView}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyShare()}
              className={["obs-touch-target flex items-center gap-2 rounded-lg border border-white/10",
                "bg-white/5 px-3 py-2 text-xs text-ink-secondary transition hover:bg-white/12 hover:text-white"].join(" ")}
            >
              {copied ? <Check size={13} className="shrink-0 text-ok" /> : <Share2 size={13} className="shrink-0 text-accent" />}
              <span>{copied ? ui.copied : ui.share}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                togglePresentationMode();
                setOpen(false);
              }}
              className={["obs-touch-target flex items-center gap-2 rounded-lg border border-white/10",
                "bg-white/5 px-3 py-2 text-xs text-ink-secondary transition hover:bg-white/12 hover:text-white"].join(" ")}
            >
              <EyeOff size={13} className="shrink-0 text-ink-muted" />
              <span>{ui.presentation}</span>
            </button>
          </div>
        </Popover>
    </div>
  );
}
