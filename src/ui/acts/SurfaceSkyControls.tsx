import { Compass } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import { TRIPLE_PRESET_IDS } from "../../domain/nbody3d";
import {
  useObservatoryStore,
  type DepthLevel,
  type SurfaceAimTarget,
} from "../../state/observatoryStore";
import { SegmentedControl } from "../components/SegmentedControl";
import { SliderControl } from "../components/SliderControl";

export function SurfaceSkyControls({ depth }: { depth: DepthLevel }) {
  const { locale, triplePreset, triplePlaying, surfaceFov, sim, requestSurfaceAim, patch } =
    useObservatoryStore(
      useShallow((s) => ({
        locale: s.locale,
        triplePreset: s.triplePreset,
        triplePlaying: s.triplePlaying,
        surfaceFov: s.surfaceFov,
        sim: s.sim,
        requestSurfaceAim: s.requestSurfaceAim,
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

      <div className="space-y-2 rounded-xl border border-white/10 bg-white/4 p-2.5">
        <SliderControl
          label={ui.surfaceZoomLabel}
          valueText={`${(58 / Math.max(14, surfaceFov)).toFixed(1)}× (${surfaceFov.toFixed(0)}°)`}
          tone="cyan"
          min={1.0}
          max={4.0}
          step={0.1}
          value={Math.min(4.0, Math.max(1.0, 58 / Math.max(14, surfaceFov)))}
          onChange={(mag) => patch({ surfaceFov: Math.max(14, Math.min(80, Math.round((58 / mag) * 10) / 10)) })}
        />

        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: "ziggurat", label: ui.aimZiggurat },
              { id: "sun-0", label: ui.aimSunA },
              { id: "sun-1", label: ui.aimSunB },
              { id: "sun-2", label: ui.aimSunC },
            ] as { id: SurfaceAimTarget; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`aim-${item.id}`}
              onClick={() => requestSurfaceAim(item.id)}
              className="flex min-w-0 items-center justify-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2 py-1.5 text-[11px] leading-snug text-ink-secondary transition hover:border-amber/50 hover:text-amber-bright"
            >
              <Compass size={11} className="shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => patch({ triplePlaying: !triplePlaying })}
          className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/6 px-3 py-1 text-xs font-medium text-ink-primary transition hover:bg-white/12"
        >
          <span>{triplePlaying ? ui.pause : ui.play}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-xs">
        <div className="obs-card rounded-xl px-2.5 py-1.5">
          <div className="text-[11px] text-ink-muted">{ui.fluxLabel}</div>
          <div className="text-amber">
            {sky.totalFluxSolar.toFixed(2)} S<sub>☉</sub>
          </div>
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
          <div className="obs-card flex flex-wrap justify-between gap-2 rounded-xl px-2.5 py-1.5">
            <span className="text-ink-muted">{ui.minClearanceLabel}</span>
            <span className="shrink-0 text-ink-primary">
              {sim.diagnostics.minStarClearance.toFixed(2)}
            </span>
          </div>
          {sky.stars.map((star, idx) => (
            <div
              key={star.id}
              className="obs-card flex flex-wrap items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-ink-secondary"
            >
              <span>
                {ui.sunWord} {idx + 1} · {star.tempK.toFixed(0)} K
              </span>
              <span className="shrink-0 text-amber">
                {ui.altShort} {star.altitudeDeg.toFixed(1)}° · F={star.flux.toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
