import { Play, Pause } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { TRIPLE_PRESET_IDS } from "../../domain/nbody3d";
import { useObservatoryStore, type DepthLevel } from "../../state/observatoryStore";
import { SegmentedControl } from "../components/SegmentedControl";

export function SurfaceSkyControls({ depth }: { depth: DepthLevel }) {
  const { locale, triplePreset, triplePlaying, sim, patch } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      triplePreset: s.triplePreset,
      triplePlaying: s.triplePlaying,
      sim: s.sim,
      patch: s.patch,
    })),
  );

  const ui = UI_STRINGS[locale];
  const sky = sim.sky;
  const eraText =
    sky.era === "frozen"
      ? ui.eraFrozen
      : sky.era === "scorching"
        ? ui.eraScorching
        : ui.eraStable;
  const eraCls =
    sky.era === "scorching"
      ? "border-danger/50 bg-danger/12 text-danger"
      : sky.era === "frozen"
        ? "border-cyan/50 bg-cyan/12 text-cyan-bright"
        : "border-ok/45 bg-ok/12 text-ok";

  return (
    <div className="space-y-3">
      <div className={`rounded-xl border px-3 py-2 text-xs font-medium ${eraCls}`}>
        {eraText}
      </div>

      <SegmentedControl
        colsClass="grid-cols-2"
        value={triplePreset}
        onChange={(id) => patch({ triplePreset: id })}
        options={TRIPLE_PRESET_IDS.map((id) => ({
          id,
          label: ui.presets[id],
        }))}
      />

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => patch({ triplePlaying: !triplePlaying })}
          className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/6 px-3 py-1.5 text-xs font-medium text-ink-primary transition hover:bg-white/12"
        >
          {triplePlaying ? <Pause size={13} /> : <Play size={13} />}
          <span>{triplePlaying ? ui.pause : ui.play}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-xs">
        <div className="obs-card rounded-xl px-2.5 py-1.5">
          <div className="text-[11px] text-ink-muted">{ui.fluxLabel}</div>
          <div className="text-amber">{sky.totalFluxSolar.toFixed(2)} S₀</div>
        </div>
        <div className="obs-card rounded-xl px-2.5 py-1.5">
          <div className="text-[11px] text-ink-muted">{ui.tempLabel}</div>
          <div className="text-cyan">
            {sky.equilibriumTempK.toFixed(0)} K (
            {(sky.equilibriumTempK - 273.15).toFixed(0)}°C)
          </div>
        </div>
      </div>

      {depth !== "L1" && (
        <div className="space-y-1 font-mono-tabular text-xs">
          <div className="obs-card flex justify-between rounded-xl px-2.5 py-1.5">
            <span className="text-ink-muted">{ui.minClearanceLabel}</span>
            <span className="text-ink-primary">
              {sim.diagnostics.minStarClearance.toFixed(2)}
            </span>
          </div>
          {sky.stars.map((star, idx) => (
            <div
              key={star.id}
              className="obs-card flex items-center justify-between rounded-xl px-2.5 py-1.5 text-ink-secondary"
            >
              <span>
                {ui.sunWord} {idx + 1} · {star.tempK.toFixed(0)} K
              </span>
              <span className="text-amber">
                {ui.altShort} {star.altitudeDeg.toFixed(1)}° · F={star.flux.toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
