import { Compass, Volume2, X } from "lucide-react";
import { useEffect } from "react";
import { UI_STRINGS } from "../content/uiStrings";
import {
  useObservatoryStore,
  type AudioThemeId,
} from "../state/observatoryStore";

export function HelpPopover({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const locale = useObservatoryStore((s) => s.locale);
  const act = useObservatoryStore((s) => s.act);
  const audioEnabled = useObservatoryStore((s) => s.audioEnabled);
  const audioVolume = useObservatoryStore((s) => s.audioVolume);
  const audioTheme = useObservatoryStore((s) => s.audioTheme);
  const toggleAudio = useObservatoryStore((s) => s.toggleAudio);
  const setAudioVolume = useObservatoryStore((s) => s.setAudioVolume);
  const setAudioTheme = useObservatoryStore((s) => s.setAudioTheme);
  const startTour = useObservatoryStore((s) => s.startTour);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const ui = UI_STRINGS[locale];
  const g = ui.helpGuide;

  return (
    <div
      data-testid="help-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-dialog-title"
      className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#06080c]/78 p-4"
      onClick={onClose}
    >
      <div
        className="obs-panel obs-scroll max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl p-6 text-[#d4dce7]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between border-b border-white/12 pb-3">
          <h2
            id="help-dialog-title"
            className="font-editorial text-xl font-medium text-[#f4f7fb]"
          >
            {ui.helpDialogTitle}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="replay-tour-button"
              onClick={() => {
                onClose();
                startTour();
              }}
              className="flex items-center gap-1 rounded-lg border border-[#dfa854]/45 bg-[#dfa854]/14 px-2.5 py-1 text-xs font-medium text-[#f4d498] hover:bg-[#dfa854]/24"
            >
              <Compass size={13} />
              <span>{ui.replayTourButton}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={ui.close}
              className="rounded-lg bg-white/10 p-1.5 text-[#d4dce7] hover:bg-white/20 hover:text-white"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="space-y-4 text-sm leading-relaxed">
          <section>
            <h3 className="text-xs font-semibold tracking-wider uppercase text-[#dfa854]">
              {g.depthHeading}
            </h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[#dce4ef]">
              {g.depthItems.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="text-xs font-semibold tracking-wider uppercase text-[#dfa854]">
              {g.storyHeading}
            </h3>
            <p className="mt-1 text-[#d4dce7]">{g.storyBody}</p>
          </section>

          <section>
            <h3 className="text-xs font-semibold tracking-wider uppercase text-[#dfa854]">
              {g.audioHeading}
            </h3>
            <p className="mt-1 text-[#b8c6d8]">{ui.audioCurrentTrackLabel}</p>
            <p className="mt-0.5 text-[#72c4dc]">{ui.audioActHint[act]}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs">
              <button
                type="button"
                onClick={toggleAudio}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 font-medium ${
                  audioEnabled
                    ? "bg-[#dfa854] text-[#0b0e14]"
                    : "bg-white/10 text-[#dce4ef] hover:bg-white/16"
                }`}
              >
                <Volume2 size={13} />
                <span>{audioEnabled ? ui.audioShortOn : ui.audioShortOff}</span>
              </button>
              <label className="flex items-center gap-2 text-[#b8c6d8]">
                <span>{ui.audioVolumeLabel}</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={audioVolume}
                  onChange={(e) => setAudioVolume(parseFloat(e.target.value))}
                  aria-label={ui.audioVolumeLabel}
                  className="w-24 accent-[#dfa854]"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[#b8c6d8]">
                <span>{ui.audioThemeLabel}</span>
                <select
                  value={audioTheme}
                  onChange={(e) => setAudioTheme(e.target.value as AudioThemeId)}
                  aria-label={ui.audioThemeLabel}
                  className="rounded-md border border-white/15 bg-[#12161f] px-2 py-0.5 text-xs text-[#f4f7fb]"
                >
                  {(["auto", "interstellar", "kino-pulse", "solaris-80s"] as const).map(
                    (id) => (
                      <option key={id} value={id}>
                        {ui.audioThemes[id]}
                      </option>
                    ),
                  )}
                </select>
              </label>
            </div>
          </section>

          <section>
            <h3 className="text-xs font-semibold tracking-wider uppercase text-[#dfa854]">
              {g.shortcutsHeading}
            </h3>
            <p className="mt-1 text-[#d4dce7]">{g.shortcutsBody}</p>
          </section>

          <details className="rounded-xl border border-white/10 bg-white/4 px-3.5 py-2.5">
            <summary className="cursor-pointer text-xs font-semibold tracking-wider uppercase text-[#72c4dc]">
              {g.techHeading}
            </summary>
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[#b8c6d8]">
              {g.techItems.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          </details>
        </div>
      </div>
    </div>
  );
}
