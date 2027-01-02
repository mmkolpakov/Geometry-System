import { useMemo } from "react";
import { Pause, Play } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { POLYTOPES_4D, slicePolytope4D, type PolytopeId } from "../../domain/geometry4d";
import {
  DIM_OBJECT_IDS,
  useObservatoryStore,
  type DepthLevel,
  type DimObjectId,
} from "../../state/observatoryStore";
import { AdvancedDetails } from "../primitives/PlatformPrimitives";
import { SegmentedControl } from "../primitives/PlatformPrimitives";
import { SliderControl } from "../primitives/PlatformPrimitives";

export function DimensionsControls({ depth }: { depth: DepthLevel }) {
  const {
    locale,
    dimMode,
    dimObject,
    dimPlaying,
    dimIsoclinic,
    sliceW,
    rotXW,
    rotYW,
    rotZW,
    dimSliceStats,
    flattenProgress,
    flattenAnimating,
    patch,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      dimMode: s.dimMode,
      dimObject: s.dimObject,
      dimPlaying: s.dimPlaying,
      dimIsoclinic: s.dimIsoclinic,
      sliceW: s.sliceW,
      rotXW: s.rotXW,
      rotYW: s.rotYW,
      rotZW: s.rotZW,
      dimSliceStats: s.dimSliceStats,
      flattenProgress: s.flattenProgress,
      flattenAnimating: s.flattenAnimating,
      patch: s.patch,
    })),
  );

  const ui = UI_STRINGS[locale];
  const isPolytope =
    dimObject === "tesseract" || dimObject === "cell16" || dimObject === "cell24";
  const fallbackSliceStats = useMemo(() => {
    if (!isPolytope || dimSliceStats) return null;
    const angles = dimIsoclinic
      ? { xw: rotXW, yz: rotXW, yw: 0, zw: 0 }
      : { xw: rotXW, yw: rotYW, zw: rotZW };
    return slicePolytope4D(
      POLYTOPES_4D[dimObject as PolytopeId],
      angles,
      sliceW,
    );
  }, [isPolytope, dimSliceStats, dimIsoclinic, dimObject, rotXW, rotYW, rotZW, sliceW]);
  const sliceStats = isPolytope ? (dimSliceStats ?? fallbackSliceStats) : null;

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
          <div className="grid grid-cols-2 gap-1.5 xl:grid-cols-3">
            {DIM_OBJECT_IDS.map((id: DimObjectId) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  patch({
                    dimObject: id,
                    dimIsoclinic: id === "hopf",
                  })
                }
                aria-pressed={dimObject === id}
                className={`rounded-lg border px-2 py-1.5 text-micro leading-tight font-medium transition ${
                  dimObject === id
                    ? "border-cyan/60 bg-cyan/15 text-cyan-bright"
                    : "border-white/12 bg-white/4 text-ink-secondary hover:bg-white/10"
                }`}
              >
                {ui.dimObjects[id]}
              </button>
            ))}
          </div>

          {dimObject !== "hopf" && (
            <SliderControl
              label={depth === "L1" ? ui.sliceWL1Label : ui.wCoordLabel}
              valueText={`w = ${sliceW.toFixed(2)}`}
              tone="cyan"
              min={-1.15}
              max={1.15}
              step={0.05}
              value={sliceW}
              zeroSnapTolerance={0.05}
              marks={[
                { value: -1, label: "−1" },
                { value: 0, label: "0" },
                { value: 1, label: "+1" },
              ]}
              hint={depth === "L1" ? undefined : ui.controlHints.sliceW}
              onChange={(v) => patch({ sliceW: v })}
            />
          )}
          <AdvancedDetails locale={locale} count={5}>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => patch({ dimPlaying: !dimPlaying })}
                aria-pressed={dimPlaying}
                className={`flex flex-1 items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                  dimPlaying
                    ? "border-cyan/55 bg-cyan/12 text-cyan-bright"
                    : "border-white/12 bg-white/5 text-ink-secondary hover:bg-white/10"
                }`}
              >
                {dimPlaying ? <Pause size={12} /> : <Play size={12} />}
                <span>{ui.dimAutoRotateLabel}</span>
              </button>
              {dimObject !== "vault4d" && (
                <button
                  type="button"
                  onClick={() => patch({ dimIsoclinic: !dimIsoclinic })}
                  aria-pressed={dimIsoclinic}
                  className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                    dimIsoclinic
                      ? "border-amber/60 bg-amber/15 text-amber-bright"
                      : "border-white/12 bg-white/5 text-ink-secondary hover:bg-white/10"
                  }`}
                >
                  {ui.dimIsoclinicLabel}
                </button>
              )}
            </div>
            {dimObject !== "vault4d" && (
              <>
                <SliderControl
                  label={depth === "L1" ? ui.thetaXWL1Label : ui.thetaXWLabel}
                  valueText={`${rotXW.toFixed(2)} ${ui.units.rad}`}
                  min={0}
                  max={6.28}
                  step={0.05}
                  value={rotXW}
                  onChange={(v) => patch({ rotXW: v })}
                />
                {depth !== "L1" && !dimIsoclinic && (
                  <>
                    <SliderControl
                      label={ui.thetaYWLabel}
                      valueText={`${rotYW.toFixed(2)} ${ui.units.rad}`}
                      min={0}
                      max={6.28}
                      step={0.05}
                      value={rotYW}
                      onChange={(v) => patch({ rotYW: v })}
                    />
                    <SliderControl
                      label={ui.thetaZWLabel}
                      valueText={`${rotZW.toFixed(2)} ${ui.units.rad}`}
                      min={0}
                      max={6.28}
                      step={0.05}
                      value={rotZW}
                      onChange={(v) => patch({ rotZW: v })}
                    />
                  </>
                )}
              </>
            )}
            {sliceStats && (
              <div className="obs-card flex items-center justify-between rounded-xl px-3 py-2 font-mono-tabular text-xs">
                <span className="text-ink-secondary">{ui.sliceTopologyLabel}</span>
                <span className="text-cyan-bright">
                  V={sliceStats.vCount} · E={sliceStats.eCount} · F={sliceStats.fCount} · χ={sliceStats.euler3D}
                </span>
              </div>
            )}
          </AdvancedDetails>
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
            onChange={(v) => patch({ flattenProgress: v, flattenAnimating: false })}
          />
          <AdvancedDetails locale={locale} count={3}>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={flattenAnimating}
                onClick={() =>
                  patch(
                    flattenAnimating
                      ? { flattenAnimating: false }
                      : {
                          flattenAnimating: true,
                          flattenProgress:
                            flattenProgress >= 0.99 ? 0 : flattenProgress,
                        },
                  )
                }
                className={`flex min-w-[140px] flex-1 items-center justify-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  flattenAnimating
                    ? "border-amber/60 bg-amber/15 text-amber-bright"
                    : "border-white/12 bg-white/5 text-ink-primary hover:bg-white/10"
                }`}
              >
                {flattenAnimating ? <Pause size={12} className="shrink-0" /> : <Play size={12} className="shrink-0" />}
                <span>{flattenAnimating ? ui.pauseCollapse : ui.animateCollapse}</span>
              </button>
              <button
                type="button"
                onClick={() => patch({ flattenProgress: 0, flattenAnimating: false })}
                className="rounded-lg border border-white/12 bg-white/4 px-2.5 py-1.5 text-xs text-ink-secondary transition hover:bg-white/10"
              >
                {ui.flattenSnapZero}
              </button>
              <button
                type="button"
                onClick={() => patch({ flattenProgress: 1, flattenAnimating: false })}
                className="rounded-lg border border-cyan/40 bg-cyan/12 px-2.5 py-1.5 text-xs text-cyan-bright transition hover:bg-cyan/22"
              >
                {ui.flattenSnapFull}
              </button>
            </div>
          </AdvancedDetails>
        </div>
      )}
    </div>
  );
}
