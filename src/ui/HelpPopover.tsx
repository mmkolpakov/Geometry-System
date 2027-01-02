import { Compass } from "lucide-react";
import { UI_STRINGS } from "../content/uiStrings";
import { useObservatoryStore } from "../state/observatoryStore";
import { AudioControls } from "./components/AudioControls";
import { CloseButton } from "./primitives/PlatformPrimitives";
import { ModalDialog } from "./primitives/PlatformPrimitives";

export function HelpPopover({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const locale = useObservatoryStore((s) => s.locale);
  const act = useObservatoryStore((s) => s.act);
  const audioTheme = useObservatoryStore((s) => s.audioTheme);
  const startTour = useObservatoryStore((s) => s.startTour);

  const ui = UI_STRINGS[locale];
  const g = ui.helpGuide;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      titleId="help-dialog-title"
      testId="help-dialog"
      maxWidthClass="max-w-xl"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-white/12 pb-3">
        <h2
          id="help-dialog-title"
          className="font-editorial text-xl font-medium text-ink-primary"
        >
          {ui.helpDialogTitle}
        </h2>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            data-testid="replay-tour-button"
            onClick={() => {
              onClose();
              startTour();
            }}
            className="flex items-center gap-1 rounded-lg border border-amber/45 bg-amber/14 px-2.5 py-1 text-xs font-medium text-amber-bright transition hover:bg-amber/24"
          >
            <Compass size={13} />
            <span>{ui.replayTourButton}</span>
          </button>
          <CloseButton onClick={onClose} label={ui.close} />
        </div>
      </div>

      <div className="space-y-4 text-sm leading-relaxed">
        <section>
          <h3 className="text-xs font-semibold tracking-wider uppercase text-amber">
            {g.depthHeading}
          </h3>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-primary">
            {g.depthItems.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="text-xs font-semibold tracking-wider uppercase text-amber">
            {g.storyHeading}
          </h3>
          <p className="mt-1 text-ink-secondary">{g.storyBody}</p>
        </section>

        <section>
          <h3 className="text-xs font-semibold tracking-wider uppercase text-amber">
            {g.audioHeading}
          </h3>
          <p className="mt-1 text-ink-secondary">
            {ui.audioCurrentTrackLabel}{" "}
            <span className="font-semibold text-amber-bright">
              {ui.audioThemes[audioTheme]}
            </span>
          </p>
          <p className="mt-0.5 mb-2.5 text-amber-bright/90">{ui.audioActHint[act]}</p>
          <AudioControls />
        </section>

        <section>
          <h3 className="text-xs font-semibold tracking-wider uppercase text-amber">
            {g.shortcutsHeading}
          </h3>
          <p className="mt-1 text-ink-secondary">{g.shortcutsBody}</p>
        </section>

        <details className="obs-card rounded-xl px-3.5 py-2.5">
          <summary className="cursor-pointer text-xs font-semibold tracking-wider uppercase text-amber-bright">
            {g.techHeading}
          </summary>
          <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-ink-secondary">
            {g.techItems.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </details>
      </div>
    </ModalDialog>
  );
}
