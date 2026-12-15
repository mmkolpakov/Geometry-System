import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { useObservatoryStore, type DepthLevel } from "../../state/observatoryStore";
import { SegmentedControl } from "../components/SegmentedControl";
import { SliderControl } from "../components/SliderControl";

export function DimensionsControls({ depth }: { depth: DepthLevel }) {
  const { locale, dimMode, sliceW, rotXW, rotYW, flattenProgress, patch } =
    useObservatoryStore(
      useShallow((s) => ({
        locale: s.locale,
        dimMode: s.dimMode,
        sliceW: s.sliceW,
        rotXW: s.rotXW,
        rotYW: s.rotYW,
        flattenProgress: s.flattenProgress,
        patch: s.patch,
      })),
    );

  const ui = UI_STRINGS[locale];

  return (
    <div className="space-y-3">
      <SegmentedControl
        value={dimMode}
        onChange={(id) => patch({ dimMode: id })}
        options={[
          { id: "slice4d", label: ui.slice4dLabel },
          { id: "flatten2d", label: ui.flatten2dLabel },
        ]}
      />

      {dimMode === "slice4d" ? (
        <div className="space-y-2.5">
          <SliderControl
            label={depth === "L1" ? ui.sliceWL1Label : ui.wCoordLabel}
            valueText={`w = ${sliceW.toFixed(2)}`}
            tone="cyan"
            min={-1.15}
            max={1.15}
            step={0.05}
            value={sliceW}
            hint={depth === "L1" ? undefined : ui.controlHints.sliceW}
            onChange={(v) => patch({ sliceW: v })}
          />
          <SliderControl
            label="θ_XW"
            valueText={`${rotXW.toFixed(2)} ${ui.units.rad}`}
            min={0}
            max={6.28}
            step={0.05}
            value={rotXW}
            onChange={(v) => patch({ rotXW: v })}
          />
          {depth !== "L1" && (
            <SliderControl
              label="θ_YW"
              valueText={`${rotYW.toFixed(2)} ${ui.units.rad}`}
              min={0}
              max={6.28}
              step={0.05}
              value={rotYW}
              onChange={(v) => patch({ rotYW: v })}
            />
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          <SliderControl
            label={depth === "L1" ? ui.flattenL1Label : ui.flattenLabel}
            valueText={`${Math.round(flattenProgress * 100)}%`}
            tone="cyan"
            min={0}
            max={1}
            step={0.02}
            value={flattenProgress}
            hint={depth === "L1" ? undefined : ui.controlHints.flatten}
            onChange={(v) => patch({ flattenProgress: v })}
          />
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => patch({ flattenProgress: 0 })}
              className="rounded-lg border border-white/12 bg-white/4 px-2.5 py-1.5 text-xs text-ink-secondary transition hover:bg-white/10"
            >
              {ui.flattenSnapZero}
            </button>
            <button
              type="button"
              onClick={() => patch({ flattenProgress: 1 })}
              className="rounded-lg border border-cyan/40 bg-cyan/12 px-2.5 py-1.5 text-xs text-cyan-bright transition hover:bg-cyan/22"
            >
              {ui.flattenSnapFull}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
