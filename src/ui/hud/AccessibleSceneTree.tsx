import { useEffect, useMemo, useState } from "react";
import { UI_STRINGS } from "../../content/uiStrings";
import { useObservatoryStore } from "../../state/observatoryStore";
import type { ScreenLabel } from "../../engine/types";

interface AccessibleSceneTreeProps {
  labels: readonly ScreenLabel[];
  onActivate: (id: string) => boolean;
}

export function AccessibleSceneTree({ labels, onActivate }: AccessibleSceneTreeProps) {
  const locale = useObservatoryStore((s) => s.locale);
  const ui = UI_STRINGS[locale];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const visibleLabels = useMemo(
    () => labels.filter((label) => label.visible).slice(0, 12),
    [labels],
  );
  const selected = visibleLabels.find((label) => label.id === selectedId);

  useEffect(() => {
    if (selectedId && !visibleLabels.some((label) => label.id === selectedId)) setSelectedId(null);
  }, [selectedId, visibleLabels]);

  const activate = (label: ScreenLabel) => {
    if (onActivate(label.id)) setSelectedId(label.id);
  };

  if (visibleLabels.length === 0) return null;

  return (
    <section
      data-testid="accessible-scene-tree"
      aria-label={ui.accessibleSceneTitle}
      className="sr-only fixed left-3 top-20 z-20 w-56 pointer-events-none rounded-xl border border-white/10 bg-[#0b0a08]/85 p-2 text-xs text-ink-primary shadow-xl backdrop-blur-md focus-within:not-sr-only focus-within:pointer-events-auto"
    >
      <h2 className="px-2 py-1 font-semibold text-amber">{ui.accessibleSceneTitle}</h2>
      <p className="px-2 pb-1 text-[10px] text-ink-muted">{ui.accessibleSceneHint}</p>
      <nav aria-label={ui.accessibleSceneTitle}>
        <ul>
        {visibleLabels.map((label, index) => (
          <li key={label.id}>
            <button
              type="button"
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
              {label.subtext && <span className="block truncate text-[10px] text-ink-muted">{label.subtext}</span>}
            </button>
          </li>
        ))}
        </ul>
      </nav>
      <div className="sr-only" aria-live="polite">
        {selected ? `${ui.selectedObjectAnnouncement}: ${selected.text}` : ""}
      </div>
    </section>
  );
}
