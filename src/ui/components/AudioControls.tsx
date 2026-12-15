import { Volume2, VolumeX } from "lucide-react";
import { UI_STRINGS } from "../../content/uiStrings";
import { cosmicAudio } from "../../engine/cosmicAudio";
import {
  AUDIO_THEME_IDS,
  useObservatoryStore,
  type AudioThemeId,
} from "../../state/observatoryStore";

/**
 * Shared sound toggle, volume slider, and motif selector used in both TopBar and HelpPopover.
 * Calls cosmicAudio synchronously inside click/change handlers so browsers unlock AudioContext cleanly.
 */
export function AudioControls({
  compact = false,
}: {
  compact?: boolean;
}) {
  const locale = useObservatoryStore((s) => s.locale);
  const act = useObservatoryStore((s) => s.act);
  const audioEnabled = useObservatoryStore((s) => s.audioEnabled);
  const audioVolume = useObservatoryStore((s) => s.audioVolume);
  const audioTheme = useObservatoryStore((s) => s.audioTheme);
  const toggleAudio = useObservatoryStore((s) => s.toggleAudio);
  const setAudioVolume = useObservatoryStore((s) => s.setAudioVolume);
  const setAudioTheme = useObservatoryStore((s) => s.setAudioTheme);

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

  const handleTheme = (t: AudioThemeId) => {
    setAudioTheme(t);
    cosmicAudio.setTheme(t);
  };

  if (compact) {
    return (
      <div className="obs-bar flex items-center gap-1.5 rounded-xl px-2 py-1 text-xs">
        <button
          type="button"
          data-testid="audio-toggle-button"
          onClick={handleToggle}
          title={audioEnabled ? ui.audioOn : ui.audioOff}
          aria-pressed={audioEnabled}
          className={`flex items-center gap-1 rounded-lg px-2 py-1 transition ${
            audioEnabled
              ? "bg-amber font-semibold text-canvas"
              : "text-ink-secondary hover:bg-white/10 hover:text-white"
          }`}
        >
          {audioEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          <span className="hidden lg:inline">
            {audioEnabled ? ui.audioShortOn : ui.audioShortOff}
          </span>
        </button>
        {audioEnabled && (
          <>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={audioVolume}
              onChange={(e) => handleVolume(parseFloat(e.target.value))}
              aria-label={ui.audioVolumeLabel}
              className="obs-slider hidden w-16 md:block"
            />
            <select
              value={audioTheme}
              onChange={(e) => handleTheme(e.target.value as AudioThemeId)}
              aria-label={ui.audioThemeLabel}
              className="hidden rounded-lg border border-white/12 bg-inset px-1.5 py-0.5 text-xs text-ink-primary lg:block"
            >
              {AUDIO_THEME_IDS.map((id) => (
                <option key={id} value={id}>
                  {ui.audioThemes[id]}
                </option>
              ))}
            </select>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs">
      <button
        type="button"
        onClick={handleToggle}
        aria-pressed={audioEnabled}
        className={`flex items-center gap-1 rounded-lg px-2 py-1 font-medium transition ${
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
      <label className="flex items-center gap-1.5 text-ink-secondary">
        <span>{ui.audioThemeLabel}</span>
        <select
          value={audioTheme}
          onChange={(e) => handleTheme(e.target.value as AudioThemeId)}
          aria-label={ui.audioThemeLabel}
          className="rounded-lg border border-white/15 bg-elevated px-2 py-0.5 text-xs text-ink-primary"
        >
          {AUDIO_THEME_IDS.map((id) => (
            <option key={id} value={id}>
              {ui.audioThemes[id]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
