import { RotateCcw, Zap, Download, ChartColumn } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  formatEarthDuration,
  formatEarthRate,
  INTEGRATOR_IDS,
  presetDaysPerSimUnit,
  TRIPLE_PRESET_IDS,
  TRISOLARIS_UNITS_PER_SEC,
} from "../../domain/nbody3d";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import type { PhysicsController } from "../../hooks/usePhysicsWorker";
import { useObservatoryStore, type DepthLevel } from "../../state/observatoryStore";
import { AdvancedDetails } from "../components/AdvancedDetails";
import { SegmentedControl } from "../components/SegmentedControl";
import { SliderControl } from "../components/SliderControl";
import { EnergyDriftPlot, PoincarePlot, ShapeSpherePlot, StoneLeighChart } from "../ScientificPlots";

function ThreeSunsCsvButton({
  triplePreset,
  integrator,
  label,
}: {
  triplePreset: string;
  integrator: string;
  label: string;
}) {
  const handleExportCsv = () => {
    const sim = useObservatoryStore.getState().sim;
    const header = "time,energy_drift,angular_drift,twin_rms,lyapunov\n";
    const row = `${sim.time.toFixed(4)},${sim.energyDrift.toExponential(6)},${sim.angularDrift.toExponential(6)},${sim.twinRms.toExponential(6)},${sim.lyapunovEst.toFixed(4)}\n`;
    const hist = sim.energyHistory
      .map((pt) => `# hist t=${pt.t.toFixed(3)} log10_drift=${pt.logDrift.toFixed(4)}`)
      .join("\n");
    const blob = new Blob([header, row, hist], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ephemeris-${triplePreset}-${integrator}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <button
      type="button"
      onClick={handleExportCsv}
      className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/4 px-2.5 py-1.5 text-xs text-ink-secondary transition hover:bg-white/10"
    >
      <Download size={13} />
      <span>{label}</span>
    </button>
  );
}

function ThreeSunsElapsedCard({
  triplePreset,
  triplePlaying,
  tripleSpeed,
}: {
  triplePreset: (typeof TRIPLE_PRESET_IDS)[number];
  triplePlaying: boolean;
  tripleSpeed: number;
}) {
  const { locale, simTime } = useObservatoryStore(
    useShallow((s) => ({ locale: s.locale, simTime: s.sim.time })),
  );
  const daysPerUnit = presetDaysPerSimUnit(triplePreset);
  const daysPerSec = TRISOLARIS_UNITS_PER_SEC * tripleSpeed * daysPerUnit;
  const elapsedLabel =
    locale === "ru" ? "Время орбит" : locale === "zh-CN" ? "轨道时间" : "Orbital time";
  const paceLabel =
    locale === "ru" ? "Темп" : locale === "zh-CN" ? "时间比例" : "Time scale";
  const pauseLabel =
    locale === "ru" ? "Пауза" : locale === "zh-CN" ? "已暂停" : "Paused";

  return (
    <div className="obs-card grid grid-cols-2 gap-1.5 rounded-xl px-2.5 py-1.5 font-mono-tabular text-[11px]">
      <div>
        <div className="text-[10px] text-ink-muted">{elapsedLabel}</div>
        <div className="text-xs font-semibold text-amber-bright">
          {formatEarthDuration(simTime * daysPerUnit, locale)}
        </div>
      </div>
      <div>
        <div className="text-[10px] text-ink-muted">{paceLabel}</div>
        <div className="text-xs font-semibold text-cyan-bright">
          {triplePlaying ? formatEarthRate(daysPerSec, locale) : pauseLabel}
        </div>
      </div>
    </div>
  );
}

function ThreeSunsTelemetry({
  depth,
  physics,
}: {
  depth: DepthLevel;
  physics: PhysicsController;
}) {
  const { locale, sim, ensembleResult, ensembleRunning } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      sim: s.sim,
      ensembleResult: s.ensembleResult,
      ensembleRunning: s.ensembleRunning,
    })),
  );
  const ui = UI_STRINGS[locale];

  return (
    <>
      <div className="grid grid-cols-2 gap-1.5 font-mono-tabular text-xs">
        <div className="obs-card rounded-xl px-2.5 py-1.5">
          <div className="text-[11px] text-ink-muted">{ui.energyDriftLabel}</div>
          <div className="text-cyan">{sim.energyDrift.toExponential(2)}</div>
        </div>
        <div className="obs-card rounded-xl px-2.5 py-1.5">
          <div className="text-[11px] text-ink-muted">{ui.twinRmsLabel}</div>
          <div className="text-amber">{sim.twinRms.toFixed(3)}</div>
        </div>
        <div className="obs-card rounded-xl px-2.5 py-1.5">
          <div className="text-[11px] text-ink-muted">{ui.angMomDriftLabel}</div>
          <div className="text-cyan">{sim.angularDrift.toExponential(2)}</div>
        </div>
        <div className="obs-card rounded-xl px-2.5 py-1.5">
          <div className="text-[11px] text-ink-muted">{ui.lyapunovLabel}</div>
          <div className="text-amber">{sim.lyapunovEst.toFixed(3)}</div>
        </div>
      </div>

      <EnergyDriftPlot history={sim.energyHistory} label={ui.energyDriftLabel} />

      <ShapeSpherePlot
        trace={sim.shapeTrace}
        title={ui.shapeSphereTitle}
        hint={ui.shapeSphereHint}
      />

      {depth === "L3" && (
        <>
          <PoincarePlot points={sim.poincarePoints} title={ui.poincareTitle} />
          <button
            type="button"
            disabled={ensembleRunning}
            onClick={() => physics.runEnsemble()}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber/40 bg-amber/12 px-3 py-2 text-xs font-medium text-amber-bright transition hover:bg-amber/22 disabled:opacity-50"
          >
            <ChartColumn size={14} />
            <span>
              {ensembleRunning ? ui.runningEnsemble : ui.runEnsemble}
            </span>
          </button>
          {ensembleResult && (
            <StoneLeighChart
              result={ensembleResult}
              title={ui.stoneLeighTitle}
              locale={locale}
            />
          )}
        </>
      )}
    </>
  );
}

export function ThreeSunsControls({
  depth,
  physics,
  onPulseSound,
}: {
  depth: DepthLevel;
  physics: PhysicsController;
  onPulseSound: (kind?: PulseSoundKind) => void;
}) {
  const {
    locale,
    triplePreset,
    integrator,
    triplePlaying,
    tripleSpeed,
    perturbationVx,
    showPotentialGrid,
    showVectors,
    patch,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      triplePreset: s.triplePreset,
      integrator: s.integrator,
      triplePlaying: s.triplePlaying,
      tripleSpeed: s.tripleSpeed,
      perturbationVx: s.perturbationVx,
      showPotentialGrid: s.showPotentialGrid,
      showVectors: s.showVectors,
      patch: s.patch,
    })),
  );

  const ui = UI_STRINGS[locale];

  return (
    <div className="space-y-3">
      <SegmentedControl
        colsClass="grid-cols-2"
        value={triplePreset}
        onChange={(id) => {
          patch({ triplePreset: id });
          onPulseSound("chime");
        }}
        options={TRIPLE_PRESET_IDS.map((id) => ({
          id,
          label: ui.presets[id],
        }))}
      />

      <ThreeSunsElapsedCard
        triplePreset={triplePreset}
        triplePlaying={triplePlaying}
        tripleSpeed={tripleSpeed}
      />

      <AdvancedDetails locale={locale} count={5}>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => physics.reset()}
            className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/4 px-2.5 py-1.5 text-xs text-ink-secondary transition hover:bg-white/10"
          >
            <RotateCcw size={13} />
            <span>{ui.reset}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              physics.kickStar();
              onPulseSound("chirp");
            }}
            className="flex items-center gap-1 rounded-lg border border-amber/40 bg-amber/12 px-2.5 py-1.5 text-xs font-medium text-amber-bright transition hover:bg-amber/22"
          >
            <Zap size={13} />
            <span>{ui.kickStar}</span>
          </button>

          {depth !== "L1" && (
            <ThreeSunsCsvButton
              triplePreset={triplePreset}
              integrator={integrator}
              label={ui.exportCsv}
            />
          )}
        </div>

        <SliderControl
          label={ui.tripleSpeedLabel}
          valueText={`${tripleSpeed.toFixed(1)}×`}
          min={0.1}
          max={4.0}
          step={0.1}
          value={tripleSpeed}
          onChange={(v) => patch({ tripleSpeed: v })}
        />

        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-secondary">
          <input
            type="checkbox"
            checked={showPotentialGrid}
            onChange={(e) => patch({ showPotentialGrid: e.target.checked })}
            className="accent-amber"
          />
          <span>{ui.potentialGrid}</span>
        </label>
      </AdvancedDetails>

      <SliderControl
        label={depth === "L1" ? ui.perturbationL1Label : ui.perturbationLabel}
        valueText={
          perturbationVx === 0
            ? ui.perturbationOff
            : `Δvₓ = ${perturbationVx.toFixed(4)}`
        }
        tone="cyan"
        min={0}
        max={0.05}
        step={0.001}
        value={perturbationVx}
        hint={depth === "L1" ? undefined : ui.controlHints.perturbation}
        onChange={(v) => patch({ perturbationVx: v })}
      />

      {/* This selector stays visible because the matrix clicks it directly. */}
      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-secondary">
        <input
          type="checkbox"
          data-testid="velocity-vectors-checkbox"
          checked={showVectors}
          onChange={(e) => patch({ showVectors: e.target.checked })}
          className="accent-cyan"
        />
        <span>{ui.velocityVectors}</span>
      </label>

      {depth !== "L1" && (
        <>
          <div className="space-y-1">
            <div className="text-xs text-ink-muted">{ui.integratorLabel}</div>
            <SegmentedControl
              tone="cyan"
              value={integrator}
              onChange={(id) => patch({ integrator: id })}
              options={INTEGRATOR_IDS.map((id) => ({
                id,
                label: id === "yoshida4" ? ui.yoshidaSympLabel : "RK4",
              }))}
            />
            {depth === "L3" && (
              <p className="text-xs text-ink-muted">{ui.controlHints.integrator}</p>
            )}
          </div>

          <ThreeSunsTelemetry depth={depth} physics={physics} />
        </>
      )}
    </div>
  );
}
