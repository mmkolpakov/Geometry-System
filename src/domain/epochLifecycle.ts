import registry from "../data/epoch-lifecycle.v1.json";
import { SOLAR_SYSTEM_PRESET } from "../data/starSystems";
import { ASTRO } from "./constants";
import type { SolarEra } from "../state/observatoryStore";

type EpochKind = "station" | "shuttle" | "satellite" | "constellation" | "probe" | "megastructure" | "fleet";
type EpochAccuracy = "real" | "projected" | "novel-canon";
type LocalizedText = { ru: string; en: string; "zh-CN": string };
interface EpochSiteMetadata {
  name: LocalizedText;
  latDeg: number;
  lonDeg: number;
}
interface EpochProvenance {
  catalog: string;
  cosparId: string;
  noradId?: number;
  launchIso: string;
  endIso?: string | null;
  durationLabel: LocalizedText;
  launchSite: EpochSiteMetadata;
  endSite?: EpochSiteMetadata;
}
export type HistoricalModelKind =
  | "sputnik"
  | "sputnik-2"
  | "explorer"
  | "vanguard"
  | "vostok"
  | "mercury"
  | "salyut"
  | "skylab"
  | "mir"
  | "buran"
  | "shuttle"
  | "hubble"
  | "molniya"
  | "apollo"
  | "gateway"
  | "lunar-city"
  | "space-city";
export interface EpochLifecycleEntry {
  id: string;
  kind: EpochKind;
  accuracy: EpochAccuracy;
  startYear: number;
  endYear: number | null;
  displayWindowYears?: [number, number];
  eras: SolarEra[];
  historicalOrbital?: {
    perigeeKm: number;
    apogeeKm: number;
    inclinationDeg: number;
    raanDeg: number;
    meanMotionRevPerDay: number;
    eccentricity: number;
    argPericenterDeg: number;
    modelKind: HistoricalModelKind;
    center?: "moon" | "earth-moon";
  };
  provenance?: EpochProvenance;
  name: LocalizedText;
  lifecycleNote: LocalizedText;
}
const EARTH_OVERVIEW_RADIUS =
  SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")?.visual.overviewRadius ?? 0.068;

/** Compress real Earth-orbit altitudes while preserving ordering and perigee clearance. */
export function computeHistoricalOrbitVisRadius(
  perigeeKm: number,
  apogeeKm: number,
  eccentricity: number,
): number {
  const earthR = EARTH_OVERVIEW_RADIUS;
  const meanAltitudeKm = Math.max(0, (perigeeKm + apogeeKm) * 0.5);
  const compressedAltitude = 0.044 * Math.log1p(meanAltitudeKm / 200);
  const semiMajorClearance = (earthR * 1.32) / Math.max(0.02, 1 - eccentricity);
  return Math.max(earthR + compressedAltitude, semiMajorClearance);
}
const entries = registry.entries as EpochLifecycleEntry[];
const byId = new Map(entries.map((entry) => [entry.id, entry]));
const historical = entries.filter(entry => entry.historicalOrbital);
const yearMs = ASTRO.MS_PER_DAY * ASTRO.JULIAN_YEAR_DAYS;
// Reuse a UTC calendar for the synchronous render loop, including leap centuries.
const calendar = new Date(0);
export function solarYearsToCalendarYear(solarYears: number): number {
  const ms = calendar.setTime(ASTRO.J2000_MS + solarYears * yearMs);
  const year = calendar.getUTCFullYear();
  const start = Date.UTC(year, 0, 1);
  return year + (ms - start) / (Date.UTC(year + 1, 0, 1) - start);
}
/** Julian date of the displayed UTC day's opening midnight. */
export function solarYearsToJulianDate(solarYears: number): number {
  return 2440587.5 + Math.floor((ASTRO.J2000_MS + solarYears * yearMs) / ASTRO.MS_PER_DAY);
}
export function getEpochEntry(id: string): EpochLifecycleEntry | undefined {
  return byId.get(id);
}

export function isEpochObjectActive(
  id: string,
  calendarYear: number,
  era: SolarEra,
): boolean {
  const entry = byId.get(id);
  if (!entry || !entry.eras.includes(era)) return false;
  const start = entry.displayWindowYears?.[0] ?? entry.startYear;
  const end = entry.displayWindowYears?.[1] ?? entry.endYear ?? Infinity;
  return calendarYear >= start && calendarYear <= end;
}

export function getHistoricalOrbitalEntries(): readonly EpochLifecycleEntry[] {
  return historical;
}
export function formatLaunchDate(iso: string, locale?: "ru" | "en" | "zh-CN"): string {
  const datePart = iso.slice(0, 10);
  if (!locale || locale === "en" || locale === "zh-CN") return datePart;
  const [y, m, d] = datePart.split("-");
  return d && m && y ? `${d}.${m}.${y}` : datePart;
}
export function formatEpochYears(
  entry: EpochLifecycleEntry,
  locale?: "ru" | "en" | "zh-CN",
): string {
  const start = Math.floor(entry.startYear);
  if (entry.endYear === null) return `${start}–`;
  if (entry.provenance && entry.endYear - entry.startYear < 0.05) {
    const dateStr = formatLaunchDate(entry.provenance.launchIso, locale);
    return locale ? `${dateStr} · ${entry.provenance.durationLabel[locale]}` : dateStr;
  }
  const end = Math.floor(entry.endYear);
  return start === end ? `${start}` : `${start}–${entry.id === "iss" ? "~" : ""}${end}`;
}
const milestoneData = [
  ["1957",1957,"1957-10-04","Sputnik-1","Спутник-1","Sputnik-1","Sputnik-1"],
  ["1971",1971,"1971-05-01","Red Coast & Salyut-1","Красный берег и «Салют-1»","Red Coast & Salyut-1","红岸与礼炮一号"],
  ["1988",1988,"1988-11-15","Mir & Buran","«Мир» и «Буран»","Mir & Buran","和平号与暴风雪"],
  ["2001",2001,"2001-03-01","Mir Deorbit & ISS","Сход «Мира» и МКС","Mir Deorbit & ISS","和平号坠落与国际空间站"],
  ["2026",2026,"2026-12-14","Present DE440","Наше время (DE440)","Present DE440","当前 DE440"],
  ["2035",2035,"2035-06-01","Post-ISS","После схода МКС","Post-ISS","国际空间站之后"],
  ["2208",2208,"2208-07-02","Crisis Era","Эра кризиса","Crisis Era","危机纪元"],
  ["2368",2368,"2368-07-02","Bunker Era","Эра бункеров","Bunker Era","掩体纪元"],
] as const;
const milestones = milestoneData.map(([id, year, date, en, ru, , zh]) => ({
  id, year,
  solarYears: year === 2026 ? ASTRO.SOLAR_DEFAULT_YEARS : (Date.parse(`${date}T12:00:00Z`) - ASTRO.J2000_MS) / yearMs,
  era: (year < 2070 ? "real-2026" : year < 2270 ? "crisis-deterrence" : "bunker-era") as SolarEra,
  label: { ru, en, "zh-CN": zh },
  focusBody: id === "1957" ? "sputnik-1" : id === "1971" ? "salyut-1" : id === "1988" ? "buran" : id === "2001" ? "mir" : id === "2208" ? "doomsday-fleet" : id === "2368" ? "bunker-jupiter" : "earth",
}));
export function getSolarTimelineMilestones() { return milestones; }
function lerp(a: number, b: number, t: number) { return a + (b - a) * Math.max(0, Math.min(1, t)); }
export function getEarthCityLightsGainForYear(calendarYear: number): number {
  if (calendarYear >= 2208) return lerp(1.22, 0.18, (calendarYear - 2208) / 92);
  if (calendarYear >= 2026) return lerp(1, 1.22, (calendarYear - 2026) / 182);
  if (calendarYear >= 1988) return lerp(0.72, 1, (calendarYear - 1988) / 38);
  if (calendarYear >= 1971) return lerp(0.42, 0.72, (calendarYear - 1971) / 17);
  return lerp(0.22, 0.42, (calendarYear - 1957) / 14);
}
