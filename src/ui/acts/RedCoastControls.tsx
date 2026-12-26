import { ChevronDown, Radio } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  computeStarSystemHash,
  computePresetOrbitalSpeedScale,
  getStarSystemPreset,
  listStarSystemPresets,
  SOLAR_SYSTEM_PRESET,
  SOLAR_SYSTEM_PRESET_HASH,
  type StarSystemPresetV1,
} from "../../data/starSystems";
import { ASTRO, SOLAR_ERA_DEFAULT_YEARS, solarEraForYears } from "../../domain/constants";
import {
  formatEpochYears,
  getEpochEntry,
  getHistoricalOrbitalEntries,
  getSolarTimelineMilestones,
  isEpochObjectActive,
  solarYearsToCalendarYear,
} from "../../domain/epochLifecycle";
import {
  PLANET_MOON_COUNTS_2026,
  propagateDeepSpaceProbe,
  solarDate,
  solarYearsForCalendarYear,
  SYSTEM_BODIES,
  systemSnapshot,
} from "../../domain/systems";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import {
  SOLAR_ERA_IDS,
  useObservatoryStore,
  type DepthLevel,
  type SolarEra,
  type SolarFramePreset,
} from "../../state/observatoryStore";
import { AdvancedDetails } from "../components/AdvancedDetails";
import { SliderControl } from "../components/SliderControl";

const SOLAR_ERAS_META = SOLAR_ERA_IDS.map((id) => ({
  id,
  testId: `era-${id}`,
}));
export const SOLAR_REFERENCE_ANCHOR = "2026-12-14";

export function formatSolarEraHeader(
  solarYears: number,
  solarEra: SolarEra,
  locale: "ru" | "en" | "zh-CN",
): { liveDateIso: string; eraBadge: string } {
  const liveDateIso = solarDate(solarYears).toISOString().slice(0, 10);
  const refPrefix = UI_STRINGS[locale].archAudit.solarRef;
  const eraBadge =
    solarEra === "real-2026"
      ? `${refPrefix} · ${SOLAR_REFERENCE_ANCHOR}`
      : UI_STRINGS[locale].solarEras[solarEra].short;
  return { liveDateIso, eraBadge };
}

const EXO_FRAME_LABELS = {
  ru: {
    inner: "Ближние орбиты",
    earth: "Обитаемая зона",
    outer: "Внешние орбиты",
    full: "Вся система",
  },
  en: {
    inner: "Inner orbits",
    earth: "Habitable zone",
    outer: "Outer orbits",
    full: "Full system",
  },
  "zh-CN": {
    inner: "内层轨道",
    earth: "宜居带",
    outer: "外层轨道",
    full: "全星系",
  },
} as const;

function formatExoplanetCadence(
  preset: StarSystemPresetV1,
  solarSpeed: number,
  locale: "ru" | "en" | "zh-CN",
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
  if (locale === "zh-CN") return `约 ${formatNumber(effectiveDaysPerSecond, 2)} ${arch.solarSpeed} · ${planetShortName} 一周 ≈ ${Math.round(orbitSeconds)} ${arch.secUnit}`;
  if (locale === "en") return `~${formatNumber(effectiveDaysPerSecond, 2)} ${arch.solarSpeed} · ${planetShortName} orbit ≈ ${Math.round(orbitSeconds)} ${arch.secUnit}`;
  return `~${formatNumber(effectiveDaysPerSecond, 2)} ${arch.solarSpeed} · 1 виток ${planetShortName} ≈ ${Math.round(orbitSeconds)} ${arch.secUnit}`;
}

const TARGET_ORDER: readonly string[] = [
  ...SYSTEM_BODIES.solar.map((b) => b.id),
  "ceres",
  "vesta",
  "pallas",
  "halley",
  "churyumov",
  "encke",
  "tsuchinshan",
  "pluto",
  "moon",
  "phobos",
  "deimos",
  "io",
  "europa",
  "ganymede",
  "callisto",
  "enceladus",
  "rhea",
  "titan",
  "iapetus",
  "titania",
  "oberon",
  "triton",
  "charon",
];
const EPOCH_TARGETS = [
  ...getHistoricalOrbitalEntries().map(({ id }) => id),
  "voyager-1",
  "voyager-2",
  "new-horizons",
  "iss",
  "tiangong",
  "arktika-m1",
  "jwst",
  "parker",
  "tesla-roadster",
  "europa-clipper",
  "space-elevator",
  "gw-earth",
  "staircase-probe",
  "gravity-bluespace",
  "doomsday-fleet",
  "bunker-jupiter",
  "halo-city",
  "bunker-saturn",
  "bunker-uranus",
  "bunker-neptune",
  "pluto-vault",
] as const;

const ORBITAL_SHORTCUTS = [
  { id: "iss", target: "iss", tone: "cyan" },
  { id: "tiangong", target: "tiangong", tone: "amber" },
  { id: "arktika-m1", target: "arktika-m1", tone: "amber" },
  { id: "glonass", target: "earth", tone: "cyan" },
  { id: "starlink", target: "earth", tone: "cyan" },
] as const;
const EPOCH_IDS = [...new Set([...EPOCH_TARGETS, ...ORBITAL_SHORTCUTS.map(({ id }) => id)])];
const ORBITING_EPOCH_IDS = [
...getHistoricalOrbitalEntries().map(({ id }) => id), "iss", "tiangong", "arktika-m1",
];

export function RedCoastControls({
  depth,
  onPulseSound,
}: {
  depth: DepthLevel;
  onPulseSound: (kind?: PulseSoundKind) => void;
}) {
  const {
    locale,
    solarEra,
    solarPhysicalScale,
    showSolarOrbits,
    solarSpeed,
    solarFramePreset,
    selectedSolarBody,
    lightPulseActive,
    orbitals,
    activeStarSystemId,
    customStarSystem,
    setSolarTimeline,
    setActiveStarSystem,
    patch,
    requestFlyToSelected,
    requestSolarFrame,
  } = useObservatoryStore(
    useShallow((s) => ({
      locale: s.locale,
      solarEra: s.solarEra,
      solarPhysicalScale: s.solarPhysicalScale,
      showSolarOrbits: s.showSolarOrbits,
      solarSpeed: s.solarSpeed,
      solarFramePreset: s.solarFramePreset,
      selectedSolarBody: s.selectedSolarBody,
      lightPulseActive: s.lightPulseActive,
      orbitals: s.orbitals,
      activeStarSystemId: s.activeStarSystemId,
      customStarSystem: s.customStarSystem,
      setSolarTimeline: s.setSolarTimeline,
      setActiveStarSystem: s.setActiveStarSystem,
      patch: s.patch,
      requestFlyToSelected: s.requestFlyToSelected,
      requestSolarFrame: s.requestSolarFrame,
    })),
  );

  const ui = UI_STRINGS[locale];
  const [activeStripId, setActiveStripId] = useState<string | null>(null);
  const activePreset = useMemo(
    () => getStarSystemPreset(activeStarSystemId, customStarSystem),
    [activeStarSystemId, customStarSystem],
  );
  const isCanonicalSolar = useMemo(
    () =>
      activePreset.id === SOLAR_SYSTEM_PRESET.id &&
      computeStarSystemHash(activePreset) === SOLAR_SYSTEM_PRESET_HASH,
    [activePreset],
  );
  const starSystemOptions = useMemo(() => {
    const builtins = listStarSystemPresets();
    if (!customStarSystem) {
      return builtins.map((p) => ({ id: p.id, label: p.name[locale] }));
    }
    const replacesBuiltin = builtins.some((b) => b.id === customStarSystem.id);
    const base = builtins.map((p) =>
      p.id === customStarSystem.id
        ? { id: p.id, label: `${customStarSystem.name[locale]} (${ui.starSystemCustomTag})` }
        : { id: p.id, label: p.name[locale] },
    );
    if (!replacesBuiltin) {
      base.push({
        id: customStarSystem.id,
        label: `${customStarSystem.name[locale]} (${ui.starSystemCustomTag})`,
      });
    }
    return base;
  }, [customStarSystem, locale, ui.starSystemCustomTag]);

  const presetBodyOptions = useMemo(() => {
    if (isCanonicalSolar) return null;
    const items: { id: string; label: string }[] = [];
    const majorIds = new Set<string>();
    for (const s of activePreset.stars) items.push({ id: s.id, label: s.name });
    for (const p of activePreset.planets) {
      if (p.category === "major") {
        majorIds.add(p.id);
        items.push({ id: p.id, label: p.name });
      }
    }
    for (const m of activePreset.moons) {
      if (majorIds.has(m.parentId)) {
        const localized = Object.prototype.hasOwnProperty.call(ui.solarBodyNames, m.id)
          ? ui.solarBodyNames[m.id as keyof typeof ui.solarBodyNames]
          : m.id.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        items.push({ id: m.id, label: localized });
      }
    }
    return items;
  }, [isCanonicalSolar, activePreset, ui.solarBodyNames]);

  const primaryStarId = activePreset.stars[0]?.id ?? "sun";
  const focusPlanetId =
    activePreset.framePresets.earth.bodyId ??
    activePreset.planets[0]?.id ??
    primaryStarId;
  const focusPlanetName =
    activePreset.planets.find((p) => p.id === focusPlanetId)?.name ?? focusPlanetId;

  const activeIds = useObservatoryStore(
    useShallow((s) => {
      if (!isCanonicalSolar) return [];
      const calendarYear = solarYearsToCalendarYear(s.solarYears);
      return EPOCH_IDS.filter((id) => isEpochObjectActive(id, calendarYear, s.solarEra));
    }),
  );
  const eraTargets = useMemo(() => [
    ...TARGET_ORDER,
    ...EPOCH_TARGETS.filter((id) => activeIds.includes(id)),
  ], [activeIds]);
  const shortcuts = ORBITAL_SHORTCUTS.filter(({ id }) => activeIds.includes(id));

  useEffect(() => {
    if (isCanonicalSolar && getEpochEntry(selectedSolarBody) && !activeIds.includes(selectedSolarBody)) {
      patch({ selectedSolarBody: "earth", solarFramePreset: null });
    }
  }, [activeIds, isCanonicalSolar, selectedSolarBody, patch]);

  const resolveEraHeroBody = (nextEra: SolarEra): string => {
    if (nextEra === "bunker-era") return "bunker-jupiter";
    if (nextEra === "crisis-deterrence") return "space-elevator";
    return "earth";
  };

  return (
    <div className="space-y-2.5 md:space-y-3">
      {/* Star System Preset Selector */}
      <div className="space-y-1">
        <div className="text-xs text-ink-secondary">{ui.starSystemPresetLabel}</div>
        <div className="relative">
          <select
            aria-label={ui.starSystemPresetLabel}
            data-testid="star-system-select"
            value={activePreset.id}
            onChange={(e) => setActiveStarSystem(e.target.value)}
            className="w-full min-w-0 truncate cursor-pointer appearance-none rounded-xl border border-[#e8cfa0]/18 bg-[#15120f] px-3 py-2 pr-8 text-base font-medium text-[#f5f0e6] transition hover:border-[#e8cfa0]/35 focus:border-[#f2ddb2]/65 focus:outline-none md:text-xs"
          >
            {starSystemOptions.map((opt) => (
              <option key={opt.id} value={opt.id} className="bg-[#110f0d] text-[#f5f0e6]">
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#cfc5b4]"
          />
        </div>
        {!isCanonicalSolar && activePreset.stars[0] && (
          <div
            data-testid="exo-system-meta"
            className="obs-card flex flex-wrap items-center justify-between gap-1 rounded-xl px-2.5 py-1.5 font-mono-tabular text-xs text-[#cfc5b4]"
          >
            <span className="truncate text-[#f2ddb2]">{activePreset.epoch}</span>
            <span className="shrink-0 text-[#d7cbb8]">
              {Math.round(activePreset.stars[0].tempK)} K ·{" "}
              {activePreset.planets.filter((p) => p.category === "major").length}{" "}
              {locale === "zh-CN" ? "行星" : locale === "en" ? "pl." : "пл."}
            </span>
          </div>
        )}
      </div>

      {/* Solar System Era Switcher (flat hairline section — G3 zero nested box soup) */}
      <div className="space-y-1.5 border-t border-[#e8cfa0]/12 pt-2.5">
        {isCanonicalSolar && <>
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
        </>}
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

      <div className="flex flex-wrap items-center gap-2 border-t border-[#e8cfa0]/12 pt-3.5">
        {isCanonicalSolar && (
          <button
            type="button"
            aria-pressed={lightPulseActive}
            onClick={() => {
              if (lightPulseActive) {
                patch({ lightPulseActive: false });
              } else {
                patch({ lightPulseActive: true, lightPulseHours: 0.05 });
                onPulseSound("radio");
              }
            }}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              lightPulseActive
                ? "border-cyan/60 bg-cyan/16 text-cyan-bright"
                : "border-white/15 bg-white/6 text-ink-secondary hover:bg-white/12"
            }`}
          >
            <Radio size={13} />
            <span>{ui.lightPulse}</span>
          </button>
        )}

        <button
          type="button"
          data-testid="solar-scale-toggle"
          aria-pressed={solarPhysicalScale}
          onClick={() => patch({ solarPhysicalScale: !solarPhysicalScale })}
          className={`rounded-lg border px-2.5 py-1.5 text-xs transition ${
            solarPhysicalScale
              ? "border-amber/60 bg-amber/16 text-amber-bright"
              : "border-white/12 bg-white/4 text-ink-secondary hover:bg-white/10"
          }`}
        >
          {solarPhysicalScale ? ui.scalePhysical : ui.scaleOverview}
        </button>

      </div>
      {isCanonicalSolar && solarEra === "crisis-deterrence" && (
        <button
          type="button"
          data-testid="jump-to-doomsday-btn"
          onClick={() =>
            patch({
              act: "droplet-qcd",
              dropletView: "exterior",
              dropletScenario: "battle",
            })
          }
          className="w-full rounded-xl border border-amber/40 bg-amber/12 px-3 py-1.5 text-xs font-medium text-amber-bright transition hover:bg-amber/22"
        >
          {ui.jumpToDoomsdayBtn}
        </button>
      )}

      {isCanonicalSolar && solarEra === "bunker-era" && (
        <button
          type="button"
          data-testid="jump-to-photoid-btn"
          onClick={() =>
            patch({
              act: "photoid-time",
              photoidMode: "strike",
            })
          }
          className="w-full rounded-xl border border-amber/40 bg-amber/12 px-3 py-1.5 text-xs font-medium text-amber-bright transition hover:bg-amber/22"
        >
          {ui.jumpToPhotoidBtn}
        </button>
      )}

      {isCanonicalSolar && <LightPulseBanner locale={locale} />}

      <AdvancedDetails locale={locale} count={7}>
        {/* Real 2026 Orbital Strip */}
        {shortcuts.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {shortcuts.map((item) => {
              const selected =
                item.target === "earth"
                  ? selectedSolarBody === "earth" && activeStripId === item.id
                  : selectedSolarBody === item.target;
              const activeCls =
                item.tone === "amber"
                  ? "border-amber bg-amber/15 text-amber-bright"
                  : "border-cyan bg-cyan/15 text-cyan-bright";
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`orbital-btn-${item.id}`}
                  aria-pressed={selected}
                  onClick={() => {
                    setActiveStripId(item.id);
                    patch({ selectedSolarBody: item.target });
                    requestFlyToSelected();
                  }}
                    className={`flex min-h-[40px] flex-initial items-center whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-center text-xs leading-snug font-medium text-ink-primary transition [@media(pointer:fine)]:md:min-h-[32px] ${
                    selected
                      ? activeCls
                      : "border-white/12 bg-white/4 text-ink-secondary hover:border-white/25 hover:text-ink-primary"
                  }`}
                >
                  {ui.orbitalStripLabels[item.id]}
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          data-testid="solar-orbits-toggle"
          aria-pressed={showSolarOrbits}
          onClick={() => patch({ showSolarOrbits: !showSolarOrbits })}
          className={`rounded-lg border px-2.5 py-1.5 text-xs transition ${
            showSolarOrbits
              ? "border-cyan/50 bg-cyan/14 text-cyan-bright"
              : "border-white/12 bg-white/4 text-ink-secondary hover:bg-white/10"
          }`}
        >
          {UI_STRINGS[locale].archAudit.solarOrbits}
        </button>

        {/* Live Surface / Atmosphere Close-Ups & System Framing */}
        <div className="space-y-1">
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              data-testid="solar-live-sun"
              aria-pressed={selectedSolarBody === (isCanonicalSolar ? "sun" : primaryStarId) && !solarFramePreset}
              onClick={() => {
                patch({
                  selectedSolarBody: isCanonicalSolar ? "sun" : primaryStarId,
                  solarFramePreset: null,
                });
                requestFlyToSelected();
              }}
              className={`min-w-0 truncate rounded-lg border px-2 py-1 text-[11px] leading-snug font-medium transition ${
                selectedSolarBody === (isCanonicalSolar ? "sun" : primaryStarId) && !solarFramePreset
                  ? "border-amber/70 bg-amber/18 text-amber-bright"
                  : "border-amber/25 bg-amber/6 text-amber-bright/90 hover:bg-amber/14"
              }`}
            >
              {isCanonicalSolar
                ? UI_STRINGS[locale].archAudit.solarCloseSun
                : activePreset.stars[0]?.name ?? primaryStarId}
            </button>
            <button
              type="button"
              data-testid="solar-live-jupiter"
              aria-pressed={selectedSolarBody === (isCanonicalSolar ? "jupiter" : focusPlanetId) && !solarFramePreset}
              onClick={() => {
                patch({
                  selectedSolarBody: isCanonicalSolar ? "jupiter" : focusPlanetId,
                  solarFramePreset: null,
                });
                requestFlyToSelected();
              }}
              className={`min-w-0 truncate rounded-lg border px-2 py-1 text-[11px] leading-snug font-medium transition ${
                selectedSolarBody === (isCanonicalSolar ? "jupiter" : focusPlanetId) && !solarFramePreset
                  ? "border-amber/70 bg-amber/18 text-amber-bright"
                  : "border-amber/25 bg-amber/6 text-amber-bright/90 hover:bg-amber/14"
              }`}
            >
              {isCanonicalSolar
                ? UI_STRINGS[locale].archAudit.solarCloseJupiter
                : focusPlanetName}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {(
              [
                { id: "inner", label: isCanonicalSolar ? ui.frameInner : EXO_FRAME_LABELS[locale].inner },
                {
                  id: "earth",
                  label: isCanonicalSolar
                    ? ui.frameEarth
                    : EXO_FRAME_LABELS[locale].earth,
                },
                {
                  id: "outer",
                  label: isCanonicalSolar
                    ? ui.frameOuter
                    : EXO_FRAME_LABELS[locale].outer,
                },
                { id: "full", label: isCanonicalSolar ? ui.frameFull : EXO_FRAME_LABELS[locale].full },
              ] as { id: SolarFramePreset; label: string }[]
            ).map((fr) => (
              <button
                key={fr.id}
                type="button"
                data-testid={`solar-frame-${fr.id}`}
                aria-pressed={solarFramePreset === fr.id}
                onClick={() => requestSolarFrame(fr.id)}
                className={`min-h-[40px] min-w-0 rounded-lg border px-2 py-1 text-xs leading-snug font-medium text-ink-primary transition [@media(pointer:fine)]:md:min-h-[32px] ${
                  solarFramePreset === fr.id
                    ? "border-cyan/60 bg-cyan/15 text-cyan-bright"
                    : "border-white/12 bg-white/4 text-ink-secondary hover:bg-white/10 hover:text-white"
                }`}
              >
                {fr.label}
              </button>
            ))}
          </div>
        </div>

        {/* Target Fly-To Selector & secondary telemetry */}
        <div className="space-y-1">
          <div className="text-xs text-ink-secondary">{ui.solarTargetLabel}</div>
          <div className="flex items-center gap-1.5">
            <select
              aria-label={ui.solarTargetLabel}
              data-testid="solar-target-select"
              value={selectedSolarBody}
              onChange={(e) => {
                patch({ selectedSolarBody: e.target.value, solarFramePreset: null });
                requestFlyToSelected();
              }}
              className="min-w-0 flex-1 truncate cursor-pointer rounded-lg border border-white/12 bg-inset px-2.5 py-1.5 text-base font-medium text-ink-primary md:text-xs"
            >
              {presetBodyOptions
                ? presetBodyOptions.map((item) => (
                    <option key={item.id} value={item.id} className="bg-surface">
                      {item.label}
                    </option>
                  ))
                : eraTargets.map((id) => {
                  const entry = getEpochEntry(id);
                  const name = id === "iss" || id === "tiangong"
                    ? ui.orbitalStripLabels[id]
                    : ui.solarBodyNames[id as keyof typeof ui.solarBodyNames] ?? entry?.name[locale] ?? id;
                  return (
                    <option key={id} value={id} className="bg-surface">
                      {entry ? `${name} (${formatEpochYears(entry, locale)})` : name}
                    </option>
                  );
                })}
            </select>
            <button
              type="button"
              onClick={() => requestFlyToSelected()}
              className="min-h-[40px] shrink-0 rounded-lg border border-amber/40 bg-amber/12 px-2.5 py-1.5 text-xs font-medium text-amber-bright transition hover:bg-amber/22 [@media(pointer:fine)]:md:min-h-[32px]"
            >
              {ui.flyTo}
            </button>
          </div>
        </div>

        {isCanonicalSolar &&
          depth !== "L1" &&
          Object.prototype.hasOwnProperty.call(PLANET_MOON_COUNTS_2026, selectedSolarBody) && (
          <div className="obs-card flex items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-xs">
            <span className="min-w-0 leading-snug text-ink-secondary">{ui.planetMoonsLabel}</span>
            <span className="shrink-0 font-mono-tabular font-semibold text-cyan-bright">
              {PLANET_MOON_COUNTS_2026[selectedSolarBody as keyof typeof PLANET_MOON_COUNTS_2026]}
            </span>
          </div>
        )}

        {/* Voyager 1 / 2 & New Horizons Deep-Space Probe Cards (isolated subscriber) */}
        {isCanonicalSolar && <DeepSpaceProbeCards locale={locale} depth={depth} activeIds={activeIds} />}
      </AdvancedDetails>

      {isCanonicalSolar && orbitals && depth === "L3" && (
        <div className="obs-card rounded-xl px-3 py-2 text-xs text-ink-secondary">
          <span className="font-mono-tabular text-cyan">
            {orbitals.sources.gp} · {orbitals.sources.ephemeris}
          </span>
        </div>
      )}
    </div>
  );
}

function formatSolarYear(year: number, locale: "ru" | "en" | "zh-CN") {
  return `${year} ${UI_STRINGS[locale].archAudit.solarYearUnit}`;
}

function SolarTimelineHeader({
  locale,
  solarEra,
}: {
  locale: "ru" | "en" | "zh-CN";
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

export function resolveEraFallbackBody(id: string, years: number, era: SolarEra) {
  return getEpochEntry(id) && !isEpochObjectActive(id, solarYearsToCalendarYear(years), era)
    ? "earth" : undefined;
}

function SolarYearSlider({
  locale,
}: {
  locale: "ru" | "en" | "zh-CN";
}) {
  const calendarYear = useObservatoryStore((s) => solarDate(s.solarYears).getUTCFullYear());
  const setSolarTimeline = useObservatoryStore((s) => s.setSolarTimeline);
  return (
    <SliderControl
      label={locale === "zh-CN" ? "年份" : locale === "en" ? "Year" : "Год"}
      valueText={formatSolarYear(calendarYear, locale)}
      min={1957}
      max={2420}
      step={1}
      value={Math.max(1957, Math.min(2420, calendarYear))}
      marks={[
        { value: 1957, label: "1957" },
        { value: 1988, label: "1988" },
        { value: 2026, label: "2026" },
        { value: 2208, label: "2208" },
        { value: 2420, label: "2420" },
      ]}
      onChange={(ceYear) => {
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

function formatProvenanceDate(iso: string, locale: "ru" | "en" | "zh-CN"): string {
  const datePart = iso.slice(0, 10);
  if (locale === "en" || locale === "zh-CN") return datePart;
  const [y, m, d] = datePart.split("-");
  return d && m && y ? `${d}.${m}.${y}` : datePart;
}

function ActiveEpochCraftSummary({ locale }: { locale: "ru" | "en" | "zh-CN" }) {
  const dayQuantizedYear = useObservatoryStore(
    (s) => Math.round(solarYearsToCalendarYear(s.solarYears) * 365.25) / 365.25,
  );
  const solarEra = useObservatoryStore((s) => s.solarEra);
  const selectedSolarBody = useObservatoryStore((s) => s.selectedSolarBody);
  const { summary, focusedEntry } = useMemo(() => {
    const activeEntries = ORBITING_EPOCH_IDS.flatMap((id) => {
      const entry = getEpochEntry(id);
      return entry && isEpochObjectActive(id, dayQuantizedYear, solarEra) ? [entry] : [];
    });
    const prefix = UI_STRINGS[locale].archAudit.solarOrbitPrefix;
    const selected = getEpochEntry(selectedSolarBody);
    const activeSelected =
      selected && selected.provenance && isEpochObjectActive(selected.id, dayQuantizedYear, solarEra)
        ? selected
        : undefined;
    const featured =
      activeSelected ??
      activeEntries.find((e) => e.provenance && e.displayWindowYears) ??
      activeEntries.find((e) => e.provenance);
    return {
      summary: `${prefix} · ${activeEntries.map((e) => e.name[locale]).join(" · ") || "—"}`,
      focusedEntry: featured,
    };
  }, [dayQuantizedYear, solarEra, selectedSolarBody, locale]);
  const prov = focusedEntry?.provenance;
  return (
    <div data-testid="active-epoch-craft-summary" className="space-y-1 px-2 py-1 text-[11px] leading-snug font-mono-tabular text-[#c7b99e]" aria-live="polite">
      <div>{summary}</div>
      {focusedEntry && prov && (
        <div
          data-testid="epoch-craft-provenance"
          className="space-y-0.5 border-t border-[#e8cfa0]/10 pt-1 text-[10.5px] text-[#b9ab90]"
        >
          <div className="truncate text-[#e5d5b5]">
            {focusedEntry.name[locale]} · {formatProvenanceDate(prov.launchIso, locale)} · {prov.durationLabel[locale]}
          </div>
          <div className="truncate">
            {prov.launchSite.name[locale]} {formatGeoCoord(prov.launchSite.latDeg, prov.launchSite.lonDeg)}
            {prov.endSite
              ? ` → ${prov.endSite.name[locale]} ${formatGeoCoord(prov.endSite.latDeg, prov.endSite.lonDeg)}`
              : ""}
          </div>
          <div className="truncate text-[#9e917a]">
            COSPAR {prov.cosparId}
            {prov.noradId ? ` · NORAD ${prov.noradId}` : ""}
          </div>
        </div>
      )}
    </div>
  );
}

function LightPulseBanner({ locale }: { locale: "ru" | "en" | "zh-CN" }) {
  const { lightPulseActive, lightPulseHours } = useObservatoryStore(
    useShallow((s) => ({
      lightPulseActive: s.lightPulseActive,
      lightPulseHours: s.lightPulseHours,
    })),
  );
  if (!lightPulseActive) return null;
  const ui = UI_STRINGS[locale];
  const formatDecimal = (value: number) =>
    value.toFixed(1).replace(".", UI_STRINGS[locale].archAudit.decimalSeparator);
  return (
    <div className="flex items-center justify-between border-t border-white/10 pt-2 font-mono-tabular text-[12px]">
      <span className="text-[#8be0ff]">
        c · Δt = {formatDecimal(lightPulseHours)} {ui.units.h}
      </span>
      <span className="text-amber-bright">
        {formatDecimal(lightPulseHours * ASTRO.AU_PER_LIGHT_HOUR)} {ui.units.au}
      </span>
    </div>
  );
}

function DeepSpaceProbeCards({
  locale,
  depth,
  activeIds,
}: {
  locale: "ru" | "en" | "zh-CN";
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
