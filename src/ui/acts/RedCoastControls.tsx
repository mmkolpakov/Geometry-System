import { ChevronDown, Radio } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { UI_STRINGS } from "../../content/uiStrings";
import {
  computeStarSystemHash,
  getStarSystemPreset,
  listStarSystemPresets,
  SOLAR_SYSTEM_PRESET,
  SOLAR_SYSTEM_PRESET_HASH,
} from "../../data/starSystems";
import { ASTRO } from "../../domain/constants";
import {
  formatEpochYears,
  getEpochEntry,
  getHistoricalOrbitalEntries,
  isEpochObjectActive,
  solarYearsToCalendarYear,
} from "../../domain/epochLifecycle";
import { PLANET_MOON_COUNTS_2026, SYSTEM_BODIES } from "../../domain/systems";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import {
  useObservatoryStore,
  type DepthLevel,
  type SolarFramePreset,
} from "../../state/observatoryStore";
import { AdvancedDetails } from "../primitives/PlatformPrimitives";
import { DeepSpaceProbeCards, SolarTimelinePanel } from "./SolarTimelinePanel";

export { formatSolarEraHeader, SOLAR_REFERENCE_ANCHOR } from "./SolarTimelinePanel";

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

const TARGET_ORDER: readonly string[] = [
  ...SYSTEM_BODIES.solar.map((b) => b.id),
  "ceres", "vesta", "pallas", "halley", "churyumov", "encke", "tsuchinshan", "pluto",
  "moon", "phobos", "deimos", "io", "europa", "ganymede", "callisto",
  "enceladus", "rhea", "titan", "iapetus", "titania", "oberon", "triton", "charon",
];

const EPOCH_TARGETS = [
  ...getHistoricalOrbitalEntries().map(({ id }) => id),
  "voyager-1", "voyager-2", "new-horizons",
  "iss", "tiangong", "arktika-m1",
  "jwst", "parker", "tesla-roadster", "europa-clipper",
  "space-elevator", "gw-earth", "staircase-probe", "gravity-bluespace", "doomsday-fleet",
  "bunker-jupiter", "halo-city", "bunker-saturn", "bunker-uranus", "bunker-neptune", "pluto-vault",
] as const;

const ORBITAL_SHORTCUTS = [
  { id: "iss", target: "iss", tone: "cyan" },
  { id: "tiangong", target: "tiangong", tone: "amber" },
  { id: "arktika-m1", target: "arktika-m1", tone: "amber" },
  { id: "glonass", target: "earth", tone: "cyan" },
  { id: "starlink", target: "earth", tone: "cyan" },
] as const;

const EPOCH_IDS = [...new Set([...EPOCH_TARGETS, ...ORBITAL_SHORTCUTS.map(({ id }) => id)])];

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
            className="w-full min-w-0 truncate cursor-pointer appearance-none rounded-xl border border-accent/18 bg-panel-raised px-3 py-2 pr-8 text-base font-medium text-ink-warm transition hover:border-accent/35 focus:border-accent-strong/65 focus:outline-none md:text-xs"
          >
            {starSystemOptions.map((opt) => (
              <option key={opt.id} value={opt.id} className="bg-panel-raised text-ink-warm">
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-warm-muted"
          />
        </div>
        {!isCanonicalSolar && activePreset.stars[0] && (
          <div
            data-testid="exo-system-meta"
            className="obs-card flex flex-wrap items-center justify-between gap-1 rounded-xl px-2.5 py-1.5 font-mono-tabular text-xs text-ink-warm-muted"
          >
            <span className="truncate text-accent-strong">{activePreset.epoch}</span>
            <span className="shrink-0 text-ink-warm-muted">
              {Math.round(activePreset.stars[0].tempK)} K ·{" "}
              {activePreset.planets.filter((p) => p.category === "major").length}{" "}
              {locale === "zh-CN" ? "行星" : locale === "en" ? "pl." : "пл."}
            </span>
          </div>
        )}
      </div>

      {/* Solar System Era Switcher, Timeline, Speed & Historical Craft Provenance */}
      <SolarTimelinePanel
        locale={locale}
        solarEra={solarEra}
        solarSpeed={solarSpeed}
        isCanonicalSolar={isCanonicalSolar}
        activePreset={activePreset}
      />

      {isCanonicalSolar && (
        <div className="flex flex-wrap items-center gap-2 border-t border-accent/12 pt-3.5">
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
        </div>
      )}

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
                    patch({ selectedSolarBody: item.target, solarFramePreset: null });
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
        <button
          type="button"
          data-testid="solar-scale-toggle"
          aria-pressed={solarPhysicalScale}
          onClick={() => {
            patch({ solarPhysicalScale: !solarPhysicalScale, solarFramePreset: null });
            requestFlyToSelected();
          }}
          className={`rounded-lg border px-2.5 py-1.5 text-xs transition ${
            solarPhysicalScale
              ? "border-cyan/50 bg-cyan/14 text-cyan-bright"
              : "border-white/12 bg-white/4 text-ink-secondary hover:bg-white/10"
          }`}
        >
          {solarPhysicalScale && isCanonicalSolar ? ui.scalePhysical : ui.scaleOrrery}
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
              className={`min-w-0 truncate rounded-lg border px-2 py-1 text-micro leading-snug font-medium transition ${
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
              className={`min-w-0 truncate rounded-lg border px-2 py-1 text-micro leading-snug font-medium transition ${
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
                { id: "earth", label: isCanonicalSolar ? ui.frameEarth : EXO_FRAME_LABELS[locale].earth },
                { id: "outer", label: isCanonicalSolar ? ui.frameOuter : EXO_FRAME_LABELS[locale].outer },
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
                    const name =
                      id === "iss" || id === "tiangong"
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
              onClick={() => {
                patch({ solarFramePreset: null });
                requestFlyToSelected();
              }}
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
    <div className="flex items-center justify-between border-t border-white/10 pt-2 font-mono-tabular text-caption">
      <span className="text-cyan-bright">
        c · Δt = {formatDecimal(lightPulseHours)} {ui.units.h}
      </span>
      <span className="text-amber-bright">
        {formatDecimal(lightPulseHours * ASTRO.AU_PER_LIGHT_HOUR)} {ui.units.au}
      </span>
    </div>
  );
}
