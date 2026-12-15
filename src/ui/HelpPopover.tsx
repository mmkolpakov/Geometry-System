import { X } from "lucide-react";
import { useEffect } from "react";
import { UI_STRINGS } from "../content/uiStrings";
import { useObservatoryStore } from "../state/observatoryStore";

export function HelpPopover({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const locale = useObservatoryStore((s) => s.locale);
  const act = useObservatoryStore((s) => s.act);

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
          <button
            type="button"
            onClick={onClose}
            aria-label={ui.close}
            className="rounded-lg bg-white/10 p-1.5 text-[#d4dce7] hover:bg-white/20 hover:text-white"
          >
            <X size={16} />
          </button>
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
          </section>

          <section>
            <h3 className="text-xs font-semibold tracking-wider uppercase text-[#dfa854]">
              {g.shortcutsHeading}
            </h3>
            <p className="mt-1 text-[#d4dce7]">{g.shortcutsBody}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
