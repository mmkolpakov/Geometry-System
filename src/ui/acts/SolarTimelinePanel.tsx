import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  computePresetOrbitalSpeedScale,
  type StarSystemPresetV1,
} from "../../data/starSystems";
import { ASTRO, SOLAR_ERA_DEFAULT_YEARS, solarEraForYears } from "../../domain/constants";
import {
  COMMEMORATIVE_WINDOW_BADGE,
  formatLaunchDate,
  getEpochEntry,
  getEpochObjectStatus,
  getHistoricalOrbitalEntries,
  getSolarTimelineMilestones,
  isEpochObjectActive,
  solarYearsToCalendarYear,
} from "../../domain/epochLifecycle";
import {
  propagateDeepSpaceProbe,
  solarDate,
  solarYearsForCalendarYear,
  systemSnapshot,
} from "../../domain/systems";
import {
  SOLAR_ERA_IDS,
  useObservatoryStore,
  type DepthLevel,
  type SolarEra,
} from "../../state/observatoryStore";
import { SliderControl } from "../components/SliderControl";

type SolarLocale = "ru" | "en" | "zh-CN";

const SOLAR_ERAS_META = SOLAR_ERA_IDS.map((id) => ({
  id,
  testId: `era-${id}`,
}));

export const SOLAR_REFERENCE_ANCHOR = "2026-12-14";

export function formatSolarEraHeader(
  solarYears: number,
  solarEra: SolarEra,
  locale: SolarLocale,
): { liveDateIso: string; eraBadge: string } {
  const liveDateIso = solarDate(solarYears).toISOString().slice(0, 10);
  const refPrefix = UI_STRINGS[locale].archAudit.solarRef;
  const eraBadge =
    solarEra === "real-2026"
      ? `${refPrefix} · ${SOLAR_REFERENCE_ANCHOR}`
      : UI_STRINGS[locale].solarEras[solarEra].short;
  return { liveDateIso, eraBadge };
}

export function resolveEraFallbackBody(id: string, years: number, era: SolarEra) {
  return getEpochEntry(id) && !isEpochObjectActive(id, solarYearsToCalendarYear(years), era)
    ? "earth"
    : undefined;
}

const ORBITING_EPOCH_IDS = [
  ...getHistoricalOrbitalEntries().map(({ id }) => id),
  "iss",
  "tiangong",
  "arktika-m1",
];

function resolveEraHeroBody(nextEra: SolarEra): string {
  if (nextEra === "bunker-era") return "bunker-jupiter";
  if (nextEra === "crisis-deterrence") return "space-elevator";
  return "earth";
}

function formatExoplanetCadence(
  preset: StarSystemPresetV1,
  solarSpeed: number,
  locale: SolarLocale,
): string {
  let shortestPlanet: StarSystemPresetV1["planets"][number] | undefined;
  for (const planet of preset.planets) {
    if (
      Number.isFinite(planet.periodYears) &&
      planet.periodYears > 0 &&
      (!shortestPlanet || planet.periodYears < shortestPlanet.periodYears)
    ) {
      shortestPlanet = planet;
    }
  }
  if (!shortestPlanet || !Number.isFinite(shortestPlanet.periodYears) || shortestPlanet.periodYears <= 0) {
    return "";
  }

  const effectiveDaysPerSecond = solarSpeed * computePresetOrbitalSpeedScale(preset);
  const orbitSeconds =
    (shortestPlanet.periodYears * 365.256) / Math.max(effectiveDaysPerSecond, Number.EPSILON);
  const formatNumber = (value: number, digits: number) =>
    value.toFixed(digits).replace(".", UI_STRINGS[locale].archAudit.decimalSeparator);
  const planetShortName = shortestPlanet.id.split("-").pop() ?? shortestPlanet.name;
  const arch = UI_STRINGS[locale].archAudit;
  if (locale === "zh-CN") {
    return `约 ${formatNumber(effectiveDaysPerSecond, 2)} ${arch.solarSpeed} · ${planetShortName} 一周 ≈ ${Math.round(orbitSeconds)} ${arch.secUnit}`;
  }
  if (locale === "en") {
    return `~${formatNumber(effectiveDaysPerSecond, 2)} ${arch.solarSpeed} · ${planetShortName} orbit ≈ ${Math.round(orbitSeconds)} ${arch.secUnit}`;
  }
  return `~${formatNumber(effectiveDaysPerSecond, 2)} ${arch.solarSpeed} · 1 виток ${planetShortName} ≈ ${Math.round(orbitSeconds)} ${arch.secUnit}`;
}

export function SolarTimelinePanel({
  locale,
  solarEra,
  solarSpeed,
  isCanonicalSolar,
  activePreset,
}: {
  locale: SolarLocale;
  solarEra: SolarEra;
  solarSpeed: number;
  isCanonicalSolar: boolean;
  activePreset: StarSystemPresetV1;
}) {
  const { setSolarTimeline, patch, requestFlyToSelected } = useObservatoryStore(
    useShallow((s) => ({
      setSolarTimeline: s.setSolarTimeline,
      patch: s.patch,
      requestFlyToSelected: s.requestFlyToSelected,
    })),
  );
  const ui = UI_STRINGS[locale];

  return (
    <div className="space-y-1.5 border-t border-[#e8cfa0]/12 pt-2.5">
      {isCanonicalSolar && (
        <>
          <SolarTimelineHeader locale={locale} solarEra={solarEra} />
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#e8cfa0]/14 bg-[#15120f] p-1">
            {SOLAR_ERAS_META.map(({ id, testId }) => {
              const active = solarEra === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-testid={testId}
                  aria-pressed={active}
                  onClick={() => {
                    const nextEra = id as SolarEra;
                    const nextYears = SOLAR_ERA_DEFAULT_YEARS[nextEra];
                    setSolarTimeline(nextYears, nextEra, resolveEraHeroBody(nextEra));
                    requestFlyToSelected();
                  }}
                  className={`min-h-[40px] rounded-lg px-2 py-1.5 text-xs transition [@media(pointer:fine)]:md:min-h-[32px] ${
                    active
                      ? "bg-[#f2e2be] font-semibold text-[#0c0a08] shadow-sm"
                      : "bg-transparent text-[#cfc5b4] hover:bg-[#f5efe2]/[0.06] hover:text-[#fffaf0]"
                  }`}
                >
                  {ui.solarEras[id].short}
                </button>
              );
            })}
          </div>
          <SolarYearSlider locale={locale} />
        </>
      )}
      <div className="space-y-1.5">
        <SliderControl
          label={ui.solarSpeedLabel}
          valueText={`${solarSpeed < 10 ? solarSpeed.toFixed(1) : Math.round(solarSpeed)} ${UI_STRINGS[locale].archAudit.solarSpeed}`}
          min={0.5}
          max={120}
          step={0.5}
          value={solarSpeed}
          onChange={(v) => patch({ solarSpeed: v })}
        />
        <div className="flex gap-1.5">
          {[2, 12, 60].map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={Math.abs(solarSpeed - preset) < 0.25}
              onClick={() => patch({ solarSpeed: preset })}
              className={`min-h-[40px] flex-1 rounded-lg border px-2 py-1 text-xs font-mono-tabular text-ink-primary transition [@media(pointer:fine)]:md:min-h-[32px] ${
                Math.abs(solarSpeed - preset) < 0.25
                  ? "border-amber/60 bg-amber/15 text-amber-bright"
                  : "border-white/12 bg-white/4 text-ink-secondary hover:bg-white/10"
              }`}
            >
              {preset} {UI_STRINGS[locale].archAudit.solarSpeed}
            </button>
          ))}
        </div>
        {!isCanonicalSolar && (
          <div
            data-testid="exo-orbital-cadence"
            className="obs-card rounded-xl px-3 py-2 text-xs leading-snug text-ink-secondary"
          >
            {formatExoplanetCadence(activePreset, solarSpeed, locale)}
          </div>
        )}
      </div>

      {isCanonicalSolar && <ActiveEpochCraftSummary locale={locale} />}
    </div>
  );
}

function formatSolarYear(year: number, locale: SolarLocale) {
  return `${year} ${UI_STRINGS[locale].archAudit.solarYearUnit}`;
}

function SolarTimelineHeader({
  locale,
  solarEra,
}: {
  locale: SolarLocale;
  solarEra: SolarEra;
}) {
  const solarYears = useObservatoryStore((s) => s.solarYears);
  const { liveDateIso, eraBadge } = formatSolarEraHeader(solarYears, solarEra, locale);
  const ui = UI_STRINGS[locale];
  return (
    <div className="flex flex-col gap-1 text-xs text-[#dfd7c8]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[#cfc5b4]">{ui.solarEraLabel}</span>
        <span className="font-mono-tabular text-[12.5px] font-medium text-[#f2ddb2]">
          {liveDateIso}
        </span>
      </div>
      <span
        data-testid="solar-era-badge"
        className="min-w-0 truncate whitespace-nowrap font-mono-tabular text-[11.5px] leading-snug text-[#c7b99e]"
      >
        {eraBadge}
      </span>
    </div>
  );
}

const YEAR_SLIDER_KNOTS = [1957, 1988, 2026, 2208, 2420] as const;
const YEAR_SLIDER_SEGMENTS = YEAR_SLIDER_KNOTS.length - 1;
const YEAR_SLIDER_MAX = 1000;

/** Piecewise-linear year <-> slider position so milestone ticks sit at exact 0/25/50/75/100%. */
export function calendarYearToSliderPos(year: number): number {
  const clamped = Math.max(YEAR_SLIDER_KNOTS[0], Math.min(YEAR_SLIDER_KNOTS[YEAR_SLIDER_SEGMENTS], year));
  for (let i = 0; i < YEAR_SLIDER_SEGMENTS; i++) {
    const a = YEAR_SLIDER_KNOTS[i];
    const b = YEAR_SLIDER_KNOTS[i + 1];
    if (clamped <= b || i === YEAR_SLIDER_SEGMENTS - 1) {
      return Math.round(((i + (clamped - a) / Math.max(1, b - a)) / YEAR_SLIDER_SEGMENTS) * YEAR_SLIDER_MAX);
    }
  }
  return YEAR_SLIDER_MAX;
}

export function sliderPosToCalendarYear(pos: number): number {
  const scaled = (Math.max(0, Math.min(YEAR_SLIDER_MAX, pos)) / YEAR_SLIDER_MAX) * YEAR_SLIDER_SEGMENTS;
  const idx = Math.min(YEAR_SLIDER_SEGMENTS - 1, Math.floor(scaled));
  return Math.round(YEAR_SLIDER_KNOTS[idx] + (scaled - idx) * (YEAR_SLIDER_KNOTS[idx + 1] - YEAR_SLIDER_KNOTS[idx]));
}

function SolarYearSlider({ locale }: { locale: SolarLocale }) {
  const calendarYear = useObservatoryStore((s) => solarDate(s.solarYears).getUTCFullYear());
  const setSolarTimeline = useObservatoryStore((s) => s.setSolarTimeline);
  const sliderPos = calendarYearToSliderPos(calendarYear);
  return (
    <SliderControl
      label={locale === "zh-CN" ? "年份" : locale === "en" ? "Year" : "Год"}
      valueText={formatSolarYear(calendarYear, locale)}
      ariaValueText={formatSolarYear(calendarYear, locale)}
      min={0}
      max={YEAR_SLIDER_MAX}
      step={1}
      value={sliderPos}
      marks={YEAR_SLIDER_KNOTS.map((yr, idx) => ({
        value: Math.round((idx / YEAR_SLIDER_SEGMENTS) * YEAR_SLIDER_MAX),
        label: String(yr),
      }))}
      onChange={(pos) => {
        const ceYear = sliderPosToCalendarYear(pos);
        const milestone = getSolarTimelineMilestones().find((m) => m.year === ceYear);
        const nextYears = milestone?.solarYears ?? solarYearsForCalendarYear(ceYear);
        const nextEra = milestone?.era ?? solarEraForYears(nextYears);
        const { selectedSolarBody } = useObservatoryStore.getState();
        setSolarTimeline(nextYears, nextEra, resolveEraFallbackBody(selectedSolarBody, nextYears, nextEra));
      }}
    />
  );
}

function formatGeoCoord(latDeg: number, lonDeg: number): string {
  const ns = latDeg >= 0 ? "N" : "S";
  const ew = lonDeg >= 0 ? "E" : "W";
  return `${Math.abs(latDeg).toFixed(1)}°${ns}, ${Math.abs(lonDeg).toFixed(1)}°${ew}`;
}

function ActiveEpochCraftSummary({ locale }: { locale: SolarLocale }) {
  const calendarYear = useObservatoryStore((s) =>
    solarYearsToCalendarYear(
      s.solarPlaying ? Math.round(s.solarYears * 1461) / 1461 : s.solarYears,
    ),
  );
  const solarEra = useObservatoryStore((s) => s.solarEra);
  const selectedSolarBody = useObservatoryStore((s) => s.selectedSolarBody);
  const { summary, focusedEntry, focusedStatus } = useMemo(() => {
    const activeEntries = ORBITING_EPOCH_IDS.flatMap((id) => {
      const entry = getEpochEntry(id);
      return entry && isEpochObjectActive(id, calendarYear, solarEra) ? [entry] : [];
    });
    const prefix = UI_STRINGS[locale].archAudit.solarOrbitPrefix;
    const selected = getEpochEntry(selectedSolarBody);
    const activeSelected =
      selected && isEpochObjectActive(selected.id, calendarYear, solarEra)
        ? selected
        : undefined;
    const featured =
      activeSelected ??
      activeEntries.find((e) => e.provenance && e.displayWindowYears) ??
      activeEntries.find((e) => e.provenance) ??
      activeEntries[0];
    const status = featured
      ? getEpochObjectStatus(featured.id, calendarYear, solarEra)
      : "inactive";
    return {
      summary: `${prefix} · ${activeEntries.map((e) => e.name[locale]).join(" · ") || "—"}`,
      focusedEntry: featured,
      focusedStatus: status,
    };
  }, [calendarYear, solarEra, selectedSolarBody, locale]);
  const prov = focusedEntry?.provenance;
  const launchDateStr = prov ? formatLaunchDate(prov.launchIso, locale) : "";
  const endDateStr = prov?.endIso ? formatLaunchDate(prov.endIso, locale) : "";
  const dateRangeStr =
    endDateStr && endDateStr !== launchDateStr
      ? `${launchDateStr} – ${endDateStr}`
      : launchDateStr;
  return (
    <div
      data-testid="active-epoch-craft-summary"
      className="space-y-1 px-2 py-1 text-[11px] leading-snug font-mono-tabular text-[#c7b99e]"
      aria-live="polite"
    >
      <div>{summary}</div>
      {focusedEntry && (
        <div
          data-testid="epoch-craft-provenance"
          className="space-y-0.5 border-t border-[#e8cfa0]/10 pt-1 text-[10.5px] text-[#b9ab90]"
        >
          {prov && (
            <>
              <div className="truncate text-[#e5d5b5]">
                {focusedEntry.name[locale]} · {dateRangeStr} · {prov.durationLabel[locale]}
              </div>
              {focusedStatus === "commemorative-window" && (
                <div
                  data-testid="commemorative-window-badge"
                  className="inline-flex items-center rounded border border-[#e8cfa0]/35 bg-[#e8cfa0]/10 px-1.5 py-0.5 text-[10px] text-[#f2ddb2]"
                >
                  {COMMEMORATIVE_WINDOW_BADGE[locale]}: {dateRangeStr}
                </div>
              )}
              <div className="truncate">
                {prov.launchSite.name[locale]}{" "}
                {formatGeoCoord(prov.launchSite.latDeg, prov.launchSite.lonDeg)}
                {prov.endSite
                  ? ` → ${prov.endSite.name[locale]} ${formatGeoCoord(prov.endSite.latDeg, prov.endSite.lonDeg)}`
                  : ""}
              </div>
              <div className="truncate text-[#9e917a]">
                COSPAR {prov.cosparId}
                {prov.noradId ? ` · NORAD ${prov.noradId}` : ""}
              </div>
            </>
          )}
          <div data-testid="epoch-craft-lifecycle-note" className="text-[#c7b99e]/90">
            {focusedEntry.lifecycleNote[locale]}
          </div>
        </div>
      )}
    </div>
  );
}

export function DeepSpaceProbeCards({
  locale,
  depth,
  activeIds,
}: {
  locale: SolarLocale;
  depth: DepthLevel;
  activeIds: readonly string[];
}) {
  const { quantizedSolarYears, spacecraft, selectedSolarBody, patch, requestFlyToSelected } =
    useObservatoryStore(
      useShallow((s) => ({
        quantizedSolarYears: Math.round(s.solarYears * 20) / 20,
        spacecraft: s.spacecraft,
        selectedSolarBody: s.selectedSolarBody,
        patch: s.patch,
        requestFlyToSelected: s.requestFlyToSelected,
      })),
    );
  const earthSnap = useMemo(
    () =>
      systemSnapshot("solar", quantizedSolarYears).bodies.find(
        (b) => b.id === "earth",
      ),
    [quantizedSolarYears],
  );
  const activeProbes = spacecraft.filter((sc) => activeIds.includes(sc.id));
  if (activeProbes.length === 0) return null;
  const ui = UI_STRINGS[locale];
  const formatDecimal = (value: number) =>
    value.toFixed(1).replace(".", UI_STRINGS[locale].archAudit.decimalSeparator);
  return (
    <div className="space-y-1.5">
      {depth !== "L1" && (
        <div className="text-[11px] text-ink-muted">{ui.probeEpochBadge}</div>
      )}
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 md:grid-cols-1 lg:grid-cols-3">
        {activeProbes.map((sc) => {
          const prop = propagateDeepSpaceProbe(sc, quantizedSolarYears);
          const earthPos = earthSnap?.position;
          const earthLightHours = earthPos
            ? Math.hypot(
                prop.positionAu.x - earthPos.x,
                prop.positionAu.y - earthPos.y,
                prop.positionAu.z - earthPos.z,
              ) / ASTRO.AU_PER_LIGHT_HOUR
            : prop.lightHours;
          const isOneLightDay = sc.id === "voyager-1" && earthLightHours >= 24;
          const selected = selectedSolarBody === sc.id;
          return (
            <button
              key={sc.id}
              type="button"
              data-testid={`sc-card-${sc.id}`}
              aria-pressed={selected}
              onClick={() => {
                patch({ selectedSolarBody: sc.id });
                requestFlyToSelected();
              }}
              className={`min-w-0 overflow-hidden rounded-xl border px-2 py-1.5 text-left transition ${
                selected
                  ? "border-amber/75 bg-amber/12"
                  : "border-white/10 bg-white/4 hover:border-white/25 hover:bg-white/8"
              }`}
            >
              <div
                title={sc.name[locale]}
                className="truncate text-[11px] font-medium text-ink-primary"
              >
                {sc.name[locale]}
              </div>
              <div className="mt-0.5 font-mono-tabular text-xs text-cyan">
                {formatDecimal(prop.distanceAu)} {ui.units.au}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 font-mono-tabular text-[11px] text-ink-muted">
                <span>
                  {formatDecimal(prop.lightHours)} {ui.units.lh}
                </span>
                {isOneLightDay && (
                  <span
                    data-testid="voyager-1ld-badge"
                    title={ui.probeEpochBadge}
                    className="whitespace-nowrap rounded bg-amber/20 px-1 py-0.5 text-[9.5px] font-semibold leading-none text-amber-bright"
                  >
                    {ui.voyagerOneLightDayBadge}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
