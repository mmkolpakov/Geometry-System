import { AudioLines, ChevronDown, Volume2, VolumeX } from "lucide-react";
import { ACT_DEFAULT_TRACK } from "../../content/acts.manifest";
import { UI_STRINGS } from "../../content/uiStrings";
import { cosmicAudio } from "../../engine/cosmicAudio";
import { useDismissablePopover } from "../../hooks/useDismissablePopover";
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

  const { open: deckOpen, setOpen: setDeckOpen, wrapRef, triggerRef: deckBtnRef } =
    useDismissablePopover();
  const ui = UI_STRINGS[locale];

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
        <div className="flex items-center gap-0.5 rounded-full border border-accent/20 bg-panel-card/78 p-0.5 sm:obs-bar sm:rounded-xl text-xs">
          <button
            type="button"
            data-testid="audio-toggle-button"
            onClick={handleToggle}
            title={audioEnabled ? ui.audioOn : ui.audioOff}
            aria-label={audioEnabled ? ui.audioOn : ui.audioOff}
            aria-pressed={audioEnabled}
            className={`obs-topbar-btn flex min-h-[40px] min-w-[clamp(32px,calc(20vw-32px),40px)] shrink-0 items-center justify-center gap-1 rounded-full px-1.5 py-1 transition sm:min-h-0 sm:min-w-0 sm:w-auto sm:rounded-lg sm:px-2 sm:py-1.5 ${
              audioEnabled
                ? "bg-cta-warm font-semibold text-cta-ink"
                : "text-ink-warm-body hover:bg-accent/12 hover:text-ink-strong"
            }`}
          >
            {audioEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            <span className="hidden lg:inline">
              {audioEnabled ? ui.audioShortOn : ui.audioShortOff}
            </span>
          </button>
          <span aria-hidden="true" className="h-4 w-px bg-accent/16 sm:hidden" />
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
                ? "bg-accent/18 text-ink-strong"
                : "text-ink-warm-body hover:bg-accent/12 hover:text-ink-strong"
            }`}
          >
            <AudioLines size={13} className="text-accent-strong" />
            <ChevronDown size={12} className="hidden sm:inline" />
          </button>
        </div>

        {deckOpen && (
          <div
            role="dialog"
            aria-modal="false"
            data-testid="music-deck-popover"
            aria-label={ui.audioDeckTitle}
            className={["obs-panel overscroll-contain absolute inset-x-0 top-full z-(--z-popover) mt-2 flex max-h-[min(76dvh,calc(100dvh-5rem))] w-auto flex-col",
              "overflow-hidden rounded-2xl p-3 text-xs text-ink-primary shadow-2xl sm:left-auto sm:right-0 sm:w-76 sm:max-h-[min(560px,calc(100dvh-5rem))]"].join(" ")}
          >
            <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
              <span className="font-semibold tracking-wider uppercase text-amber">
                {ui.audioDeckTitle}
              </span>
              <span className="truncate font-mono-tabular text-micro text-cyan">
                {audioTheme === "auto"
                  ? ui.audioThemes[ACT_DEFAULT_TRACK[act]]
                  : ui.audioThemes[audioTheme]}
              </span>
            </div>

            <div className="obs-scroll min-h-0 flex-1 overflow-y-auto pr-1">
              <div className="grid grid-cols-1 gap-1 pb-1">
                {AUDIO_THEME_IDS.map((id) => {
                  const active = audioTheme === id;
                  const resolvedLabel =
                    id === "auto"
                      ? `${ui.audioThemes.auto} (${ui.audioThemes[ACT_DEFAULT_TRACK[act]]})`
                      : ui.audioThemes[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      data-testid={`audio-track-${id}`}
                      aria-pressed={active}
                      onClick={() => handleThemeSelect(id)}
                      className={`flex min-h-[40px] sm:min-h-[34px] items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left transition ${
                        active
                          ? "border-amber/70 bg-amber/16 font-semibold text-amber-bright"
                          : "border-white/10 bg-white/4 text-ink-secondary hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <span className="truncate">{resolvedLabel}</span>
                      {active && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-2 shrink-0 space-y-1.5 border-t border-white/10 pt-2">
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
                  data-testid="audio-volume-slider"
                  className="obs-slider w-36"
                />
              </label>
              <div className="flex items-center justify-between text-micro text-ink-muted">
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
