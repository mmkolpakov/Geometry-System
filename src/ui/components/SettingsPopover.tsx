import { Check, EyeOff, RotateCcw, Settings, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  LOCALES,
  SPOILER_TIERS,
  useObservatoryStore,
  type Locale,
  type SpoilerTier,
} from "../../state/observatoryStore";

const LOCALE_LABELS: Record<Locale, string> = {
  ru: "RU",
  en: "EN",
  "zh-CN": "中文",
};

export function SettingsPopover() {
  const { locale, spoilerTier, setLocale, setSpoilerTier, requestCameraReset, togglePresentationMode } =
    useObservatoryStore(
      useShallow((s) => ({
        locale: s.locale,
        spoilerTier: s.spoilerTier,
        setLocale: s.setLocale,
        setSpoilerTier: s.setSpoilerTier,
        requestCameraReset: s.requestCameraReset,
        togglePresentationMode: s.togglePresentationMode,
      })),
    );

  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const ui = UI_STRINGS[locale];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(t);
  }, [copied]);

  const handleCopyShare = async () => {
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(window.location.href);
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
        aria-label={ui.settingsButton}
        title={ui.settingsTitle}
        className={`obs-bar obs-topbar-btn flex items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium transition sm:gap-1.5 sm:px-2.5 sm:py-2 ${
          open ? "border-amber/55 text-white" : "text-ink-secondary hover:text-white"
        }`}
      >
        <Settings size={14} className="text-amber" />
        <span className="hidden font-mono-tabular uppercase sm:inline">{LOCALE_LABELS[locale]}</span>
      </button>

      {open && (
        <div
          role="dialog"
          data-testid="settings-popover"
          aria-label={ui.settingsTitle}
          className="obs-panel obs-scroll absolute inset-x-0 top-full z-40 mt-2 max-h-[min(68dvh,calc(100dvh-5rem))] w-auto space-y-3 overflow-y-auto rounded-2xl p-3.5 text-xs text-ink-primary shadow-2xl sm:left-auto sm:right-0 sm:w-72"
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

          <div className="grid grid-cols-1 gap-1.5 border-t border-white/10 pt-2.5">
            <button
              type="button"
              onClick={() => {
                requestCameraReset();
                setOpen(false);
              }}
              className="obs-touch-target flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-ink-secondary transition hover:bg-white/12 hover:text-white"
            >
              <RotateCcw size={13} className="shrink-0 text-amber" />
              <span>{ui.resetView}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyShare()}
              className="obs-touch-target flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-ink-secondary transition hover:bg-white/12 hover:text-white"
            >
              {copied ? <Check size={13} className="shrink-0 text-ok" /> : <Share2 size={13} className="shrink-0 text-cyan" />}
              <span>{copied ? ui.copied : ui.share}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                togglePresentationMode();
                setOpen(false);
              }}
              className="obs-touch-target flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-ink-secondary transition hover:bg-white/12 hover:text-white"
            >
              <EyeOff size={13} className="shrink-0 text-ink-muted" />
              <span>{ui.presentation}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
