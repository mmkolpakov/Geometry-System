import { useMemo, useState } from "react";
import { UI_STRINGS } from "../../content/uiStrings";
import { useObservatoryStore } from "../../state/observatoryStore";
import type { ScreenLabel } from "../../engine/types";

interface AccessibleSceneTreeProps {
  labels: readonly ScreenLabel[];
  onActivate: (id: string) => string | null;
}

export function AccessibleSceneTree({ labels, onActivate }: AccessibleSceneTreeProps) {
  const locale = useObservatoryStore((s) => s.locale);
  const ui = UI_STRINGS[locale];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedText, setSelectedText] = useState("");
  const visibleLabels = useMemo(
    () => labels.filter((label) => label.visible).slice(0, 12),
    [labels],
  );
  const activate = (label: ScreenLabel) => {
    const activatedId = onActivate(label.id);
    if (activatedId) {
      setSelectedId(activatedId);
      setSelectedText(visibleLabels.find((item) => item.id === activatedId)?.text ?? label.text);
    }
  };

  if (visibleLabels.length === 0) return null;

  return (
    <section
      data-testid="accessible-scene-tree"
      aria-label={ui.accessibleSceneTitle}
      className={["sr-only fixed left-3 top-20 z-20 w-56 pointer-events-none rounded-xl border border-white/10 bg-panel-bar/85 p-2",
        "text-xs text-ink-primary shadow-xl backdrop-blur-md focus-within:not-sr-only focus-within:fixed focus-within:left-3",
        "focus-within:top-20 focus-within:z-30 focus-within:w-56 focus-within:p-2 focus-within:pointer-events-auto focus-within:h-auto focus-within:m-0 focus-within:overflow-visible focus-within:whitespace-normal focus-within:[clip-path:none]"].join(" ")}
    >
      <h2 className="px-2 py-1 font-semibold text-amber">{ui.accessibleSceneTitle}</h2>
      <p className="px-2 pb-1 text-micro text-ink-muted">{ui.accessibleSceneHint}</p>
      <nav aria-label={ui.accessibleSceneTitle}>
        <ul>
        {visibleLabels.map((label, index) => (
          <li key={label.id}>
            <button
              type="button"
              data-scene-label-id={label.id}
              className="block min-h-9 w-full rounded-lg px-2 py-1.5 text-left hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber"
              onClick={() => activate(label)}
              onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                activate(label);
                return;
              }
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const next = event.key === "ArrowDown" ? index + 1 : index - 1;
                const buttons = event.currentTarget.parentElement?.parentElement?.querySelectorAll<HTMLButtonElement>("button");
                buttons?.[Math.max(0, Math.min(next, (buttons.length ?? 1) - 1))]?.focus();
              }
              }}
            >
              <span className="block truncate">{label.text}</span>
              {label.subtext && <span className="block truncate text-micro text-ink-muted">{label.subtext}</span>}
            </button>
          </li>
        ))}
        </ul>
      </nav>
      <div className="sr-only" aria-live="polite">
        {selectedId && selectedText ? `${ui.selectedObjectAnnouncement}: ${selectedText}` : ""}
      </div>
    </section>
  );
}
