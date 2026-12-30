import { useEffect, useMemo, useState } from "react";
import { UI_STRINGS } from "../../content/uiStrings";
import { useObservatoryStore } from "../../state/observatoryStore";
import type { ScreenLabel } from "../../engine/types";

interface AccessibleSceneTreeProps {
  labels: readonly ScreenLabel[];
  onActivate: (id: string) => boolean;
  onCameraKey: (code: string) => boolean;
}

export function AccessibleSceneTree({ labels, onActivate, onCameraKey }: AccessibleSceneTreeProps) {
  const locale = useObservatoryStore((s) => s.locale);
  const ui = UI_STRINGS[locale];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const visibleLabels = useMemo(
    () => labels.filter((label) => label.visible).slice(0, 12),
    [labels],
  );
  const availableLabels = visibleLabels.length > 0 ? visibleLabels : labels.slice(0, 12);
  const selected = availableLabels.find((label) => label.id === selectedId) ?? availableLabels[0];

  useEffect(() => {
    if (selectedId && !availableLabels.some((label) => label.id === selectedId)) setSelectedId(null);
  }, [selectedId, availableLabels]);

  const activate = (label: ScreenLabel) => {
    setSelectedId(label.id);
    onActivate(label.id);
  };

  if (availableLabels.length === 0) return null;

  return (
    <section
      data-testid="accessible-scene-tree"
      aria-label={ui.accessibleSceneTitle}
      className="pointer-events-auto fixed left-3 top-20 z-20 w-56 rounded-xl border border-white/10 bg-[#0b0a08]/85 p-2 text-xs text-ink-primary shadow-xl backdrop-blur-md"
    >
      <h2 className="px-2 py-1 font-semibold text-amber">{ui.accessibleSceneTitle}</h2>
      <p className="px-2 pb-1 text-[10px] text-ink-muted">{ui.accessibleSceneHint}</p>
      <div role="tree" aria-label={ui.accessibleSceneTitle}>
        {availableLabels.map((label) => (
          <button
            key={label.id}
            type="button"
            role="treeitem"
            aria-selected={selected?.id === label.id}
            tabIndex={selected?.id === label.id ? 0 : -1}
            className="block min-h-9 w-full rounded-lg px-2 py-1.5 text-left hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber"
            onFocus={() => setSelectedId(label.id)}
            onClick={() => activate(label)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                activate(label);
                return;
              }
              if (event.key.startsWith("Arrow")) {
                event.preventDefault();
                onCameraKey(event.code);
              }
            }}
          >
            <span className="block truncate">{label.text}</span>
            {label.subtext && <span className="block truncate text-[10px] text-ink-muted">{label.subtext}</span>}
          </button>
        ))}
      </div>
      <div className="sr-only" aria-live="polite">
        {selected ? `${ui.selectedObjectAnnouncement}: ${selected.text}` : ""}
      </div>
    </section>
  );
}
