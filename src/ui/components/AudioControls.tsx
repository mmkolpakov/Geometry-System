import { AudioLines, ChevronDown, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { UI_STRINGS } from "../../content/uiStrings";
import { cosmicAudio } from "../../engine/cosmicAudio";
import {
  AUDIO_THEME_IDS,
  useObservatoryStore,
  type AudioThemeId,
} from "../../state/observatoryStore";

/**
 * Sound toggle, volume slider, and 10-option (Auto + 9 symphonic scores) Music Deck popover shared between TopBar & HelpPopover.
 * Synchronously invokes cosmicAudio inside user click/change events so browsers unlock AudioContext cleanly.
 */
export function AudioControls({ compact = false }: { compact?: boolean }) {
  const locale = useObservatoryStore((s) => s.locale);
  const act = useObservatoryStore((s) => s.act);
  const audioEnabled = useObservatoryStore((s) => s.audioEnabled);
  const audioVolume = useObservatoryStore((s) => s.audioVolume);
  const audioTheme = useObservatoryStore((s) => s.audioTheme);
  const toggleAudio = useObservatoryStore((s) => s.toggleAudio);
  const setAudioVolume = useObservatoryStore((s) => s.setAudioVolume);
  const setAudioTheme = useObservatoryStore((s) => s.setAudioTheme);

  const [deckOpen, setDeckOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const deckBtnRef = useRef<HTMLButtonElement | null>(null);
  const ui = UI_STRINGS[locale];

  useEffect(() => {
    if (!deckOpen) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setDeckOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDeckOpen(false);
        deckBtnRef.current?.focus();
      }
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [deckOpen]);

  const handleToggle = () => {
    const next = !audioEnabled;
    cosmicAudio.toggleFromUserGesture(next, act, audioVolume, audioTheme);
    toggleAudio();
  };

  const handleVolume = (v: number) => {
    setAudioVolume(v);
    cosmicAudio.setVolume(v);
  };

  const handleThemeSelect = (t: AudioThemeId) => {
    setAudioTheme(t);
    if (!audioEnabled) {
      cosmicAudio.toggleFromUserGesture(true, act, audioVolume, t);
      toggleAudio();
    } else {
      cosmicAudio.setTheme(t);
    }
  };

  if (compact) {
    return (
      <div ref={wrapRef} className="flex items-center sm:relative">
        <div className="flex items-center gap-0.5 rounded-full border border-[#e8cfa0]/20 bg-[#0d0b09]/78 p-0.5 sm:obs-bar sm:rounded-xl text-xs">
          <button
            type="button"
            data-testid="audio-toggle-button"
            onClick={handleToggle}
            title={audioEnabled ? ui.audioOn : ui.audioOff}
            aria-label={audioEnabled ? ui.audioOn : ui.audioOff}
            aria-pressed={audioEnabled}
            className={`obs-topbar-btn flex min-h-[40px] min-w-[clamp(32px,calc(20vw-32px),40px)] shrink-0 items-center justify-center gap-1 rounded-full px-1.5 py-1 transition sm:min-h-0 sm:min-w-0 sm:w-auto sm:rounded-lg sm:px-2 sm:py-1.5 ${
              audioEnabled
                ? "bg-[#f2e2be] font-semibold text-[#0c0a08]"
                : "text-[#d7cfc0] hover:bg-[#e8cfa0]/12 hover:text-[#fffaf0]"
            }`}
          >
            {audioEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            <span className="hidden lg:inline">
              {audioEnabled ? ui.audioShortOn : ui.audioShortOff}
            </span>
          </button>
          <span aria-hidden="true" className="h-4 w-px bg-[#e8cfa0]/16 sm:hidden" />
          <button
            ref={deckBtnRef}
            type="button"
            data-testid="music-deck-button"
            onClick={() => setDeckOpen((v) => !v)}
            aria-expanded={deckOpen}
            aria-label={ui.audioDeckTitle}
            title={ui.audioThemes[audioTheme]}
            className={`obs-topbar-btn flex min-h-[40px] min-w-[clamp(32px,calc(20vw-32px),40px)] items-center justify-center gap-0.5 rounded-full px-1 py-1 transition sm:min-h-0 sm:min-w-0 sm:gap-1 sm:rounded-lg sm:px-1.5 sm:py-1.5 ${
              deckOpen
                ? "bg-[#e8cfa0]/18 text-[#fffaf0]"
                : "text-[#d7cfc0] hover:bg-[#e8cfa0]/12 hover:text-[#fffaf0]"
            }`}
          >
            <AudioLines size={13} className="text-[#f2ddb2]" />
            <ChevronDown size={12} className="hidden sm:inline" />
          </button>
        </div>

        {deckOpen && (
          <div
            role="dialog"
            aria-modal="false"
            data-testid="music-deck-popover"
            aria-label={ui.audioDeckTitle}
            className="obs-panel obs-scroll overscroll-contain absolute inset-x-0 top-full z-40 mt-2 max-h-[min(68dvh,calc(100dvh-5rem))] w-auto space-y-2.5 overflow-y-auto rounded-2xl p-3.5 text-xs text-ink-primary shadow-2xl sm:left-auto sm:right-0 sm:w-72 sm:max-h-[min(420px,calc(100dvh-5rem))]"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold tracking-wider uppercase text-amber">
                {ui.audioDeckTitle}
              </span>
              <span className="font-mono-tabular text-[11px] text-cyan">
                {ui.audioThemes[audioTheme]}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-1">
              {AUDIO_THEME_IDS.map((id) => {
                const active = audioTheme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`audio-track-${id}`}
                    aria-pressed={active}
                    onClick={() => handleThemeSelect(id)}
                    className={`flex min-h-[38px] items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                      active
                        ? "border-amber/70 bg-amber/16 font-semibold text-amber-bright"
                        : "border-white/10 bg-white/4 text-ink-secondary hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <span>{ui.audioThemes[id]}</span>
                    {active && <span className="h-1.5 w-1.5 rounded-full bg-amber" />}
                  </button>
                );
              })}
            </div>

            <div className="border-t border-white/10 pt-2 space-y-1.5">
              <label className="flex items-center justify-between gap-2 text-ink-secondary">
                <span>{ui.audioVolumeLabel}</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={audioVolume}
                  onChange={(e) => handleVolume(parseFloat(e.target.value))}
                  aria-label={ui.audioVolumeLabel}
                  className="obs-slider w-36"
                />
              </label>
              <div className="flex items-center justify-between text-[10px] text-ink-muted">
                <span>ACE Music V1 Flash · Open Audio</span>
                <a
                  href="https://acemusic.ai"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-white/25 underline-offset-2 hover:text-amber-bright"
                >
                  ACE Music
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/5 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleToggle}
          aria-pressed={audioEnabled}
          className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium transition ${
            audioEnabled
              ? "bg-amber text-canvas"
              : "bg-white/10 text-ink-primary hover:bg-white/16"
          }`}
        >
          <Volume2 size={13} />
          <span>{audioEnabled ? ui.audioShortOn : ui.audioShortOff}</span>
        </button>
        <label className="flex items-center gap-2 text-ink-secondary">
          <span>{ui.audioVolumeLabel}</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={audioVolume}
            onChange={(e) => handleVolume(parseFloat(e.target.value))}
            aria-label={ui.audioVolumeLabel}
            className="obs-slider w-24"
          />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {AUDIO_THEME_IDS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={audioTheme === id}
            onClick={() => handleThemeSelect(id)}
            className={`rounded-lg border px-2 py-1 text-left transition ${
              audioTheme === id
                ? "border-amber/65 bg-amber/15 font-semibold text-amber-bright"
                : "border-white/10 bg-white/4 text-ink-secondary hover:bg-white/10"
            }`}
          >
            {ui.audioThemes[id]}
          </button>
        ))}
      </div>
    </div>
  );
}
