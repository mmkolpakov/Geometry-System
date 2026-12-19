import { Compass } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  formatEarthDuration,
  presetDaysPerSimUnit,
  TRIPLE_PRESET_IDS,
  TRISOLARIS_BASE_DAY_SEC,
} from "../../domain/nbody3d";
import {
  useObservatoryStore,
  type DepthLevel,
  type SurfaceAimTarget,
} from "../../state/observatoryStore";
import { SegmentedControl } from "../components/SegmentedControl";
import { SliderControl } from "../components/SliderControl";

function SurfaceSkyHeaderReadout() {
  const { locale, surfaceSkyAltOffsetDeg, sim } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      surfaceSkyAltOffsetDeg: s.surfaceSkyAltOffsetDeg,
      sim: s.sim,
    })),
  );
  const ui = UI_STRINGS[locale];
  const sky = sim.sky;
  const wrappedDeg = ((sky.planetSpinDeg % 360) + 360) % 360;
  const totalMins = Math.floor((wrappedDeg / 360) * 24 * 60);
  const clockHH = String(Math.floor(totalMins / 60) % 24).padStart(2, "0");
  const clockMM = String(totalMins % 60).padStart(2, "0");
  const trisolaranDays = sky.elapsedRotations.toFixed(1);
  const solUnit = locale === "ru" ? "сут." : locale === "zh-CN" ? "日" : "sol";
  const renderedAlt = (rawDeg: number) =>
    Math.max(-85, Math.min(85, rawDeg + surfaceSkyAltOffsetDeg));
  const visibleSunsCount = sky.stars.filter((s) => renderedAlt(s.altitudeDeg) > 0).length;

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
    <>
      <div className={`rounded-xl border px-3 py-2 text-[11px] leading-snug font-medium sm:text-xs ${eraCls}`}>
        {eraText}
      </div>

      {/* Clear Planetary Clock, Visible Suns & Orbital Cycle */}
      <div className="obs-card grid grid-cols-3 gap-1.5 rounded-xl p-2 font-mono-tabular text-[11px]">
        <div className="flex flex-col justify-between">
          <div className="text-[10px] leading-tight text-ink-muted">
            {locale === "ru" ? "Сутки планеты" : locale === "zh-CN" ? "行星地方时" : "Local Solar"}
          </div>
          <div className="mt-0.5 text-sm font-semibold text-amber-bright">
            {clockHH}:{clockMM}
          </div>
        </div>
        <div className="flex flex-col justify-between">
          <div className="text-[10px] leading-tight text-ink-muted">
            {locale === "ru" ? "Обороты" : locale === "zh-CN" ? "自转日数" : "Rotation"}
          </div>
          <div className="mt-0.5 text-sm font-semibold text-cyan-bright">
            {trisolaranDays} {solUnit}
          </div>
        </div>
        <div className="flex flex-col justify-between">
          <div className="text-[10px] leading-tight text-ink-muted">
            {locale === "ru" ? "Над горизонтом" : locale === "zh-CN" ? "地平线上" : "Suns Visible"}
          </div>
          <div className="mt-0.5 text-sm font-semibold text-ink-primary">
            {visibleSunsCount} / 3
          </div>
        </div>
      </div>
    </>
  );
}

function SurfaceSkySpeedSummary({
  triplePreset,
  tripleSpeed,
}: {
  triplePreset: (typeof TRIPLE_PRESET_IDS)[number];
  tripleSpeed: number;
}) {
  const { locale, simTime } = useObservatoryStore(
    useShallow((s) => ({ locale: s.locale, simTime: s.sim.time })),
  );
  const solUnit = locale === "ru" ? "сут." : locale === "zh-CN" ? "日" : "sol";
  const secUnit = locale === "ru" ? "с" : locale === "zh-CN" ? "秒" : "s";
  const daySec = Math.round(TRISOLARIS_BASE_DAY_SEC / Math.max(0.05, tripleSpeed));
  const orbitalElapsed = formatEarthDuration(
    simTime * presetDaysPerSimUnit(triplePreset),
    locale,
  );
  return (
    <span className="ml-auto font-mono-tabular text-[10px] text-ink-muted">
      1 {solUnit} ≈ {daySec} {secUnit} · {orbitalElapsed}
    </span>
  );
}

function SurfaceSkyFooterTelemetry({ depth }: { depth: DepthLevel }) {
  const { locale, surfaceSkyAltOffsetDeg, sim } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      surfaceSkyAltOffsetDeg: s.surfaceSkyAltOffsetDeg,
      sim: s.sim,
    })),
  );
  const ui = UI_STRINGS[locale];
  const sky = sim.sky;
  const renderedAlt = (rawDeg: number) =>
    Math.max(-85, Math.min(85, rawDeg + surfaceSkyAltOffsetDeg));

  return (
    <>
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
                {ui.sunWord} {String.fromCharCode(65 + idx)} · {star.tempK.toFixed(0)} K
              </span>
              <span className="shrink-0 text-amber">
                {ui.altShort} {renderedAlt(star.altitudeDeg).toFixed(1)}° · F={star.flux.toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function SurfaceSkyControls({ depth }: { depth: DepthLevel }) {
  const {
    locale,
    triplePreset,
    tripleSpeed,
    surfaceFov,
    requestSurfaceAim,
    patch,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      triplePreset: s.triplePreset,
      tripleSpeed: s.tripleSpeed,
      surfaceFov: s.surfaceFov,
      requestSurfaceAim: s.requestSurfaceAim,
      patch: s.patch,
    })),
  );

  const ui = UI_STRINGS[locale];

  return (
    <div className="space-y-3">
      <SurfaceSkyHeaderReadout />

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
          valueText={`${(54 / Math.max(14, surfaceFov)).toFixed(1)}× (${surfaceFov.toFixed(0)}°)`}
          tone="cyan"
          min={1.0}
          max={4.0}
          step={0.1}
          value={Math.min(4.0, Math.max(1.0, 54 / Math.max(14, surfaceFov)))}
          onChange={(mag) => patch({ surfaceFov: Math.max(14, Math.min(80, Math.round((54 / mag) * 10) / 10)) })}
        />

        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: "ziggurat", label: ui.aimZiggurat },
              { id: "colonnade", label: ui.aimColonnade },
              { id: "sun-0", label: ui.aimSunA },
              { id: "sun-1", label: ui.aimSunB },
              { id: "sun-2", label: ui.aimSunC },
            ] as { id: SurfaceAimTarget; label: string }[]
          ).map((item, idx) => (
            <button
              key={item.id}
              type="button"
              data-testid={`aim-${item.id}`}
              title={item.label}
              onClick={() => requestSurfaceAim(item.id)}
              className={`flex min-w-0 items-center justify-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2 py-1.5 text-[11px] leading-tight text-ink-secondary transition hover:border-amber/50 hover:text-amber-bright ${
                idx === 4 ? "col-span-2" : ""
              }`}
            >
              <Compass size={11} className="shrink-0" />
              <span className="text-center leading-tight">{item.label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[0.25, 1, 3].map((spd) => (
            <button
              key={spd}
              type="button"
              aria-pressed={Math.abs(tripleSpeed - spd) < 0.08}
              onClick={() => patch({ tripleSpeed: spd })}
              className={`rounded-lg border px-2 py-1 text-[11px] font-mono-tabular transition ${
                Math.abs(tripleSpeed - spd) < 0.08
                  ? "border-amber/60 bg-amber/15 text-amber-bright"
                  : "border-white/12 bg-white/4 text-ink-secondary hover:bg-white/10"
              }`}
            >
              {spd}×
            </button>
          ))}
          <SurfaceSkySpeedSummary triplePreset={triplePreset} tripleSpeed={tripleSpeed} />
        </div>
      </div>

      <SurfaceSkyFooterTelemetry depth={depth} />
    </div>
  );
}
