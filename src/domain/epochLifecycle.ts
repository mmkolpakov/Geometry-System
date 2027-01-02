import registry from "../data/epoch-lifecycle.v1.json" with { type: "json" };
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

export type EpochLocale = "ru" | "en" | "zh-CN";
export type EpochVisibilityState = "exact-flight" | "commemorative-window" | "inactive";

export const COMMEMORATIVE_WINDOW_BADGE: Readonly<Record<EpochLocale, string>> = {
  ru: "Памятное окно · реальный полёт",
  en: "Commemorative window · actual flight",
  "zh-CN": "纪念窗口 · 实际飞行",
};

const DAY_UNIT: Readonly<Record<EpochLocale, string>> = {
  ru: "сут",
  en: "d",
  "zh-CN": "天",
};

export function getEpochObjectStatus(
  id: string,
  calendarYear: number,
  era: SolarEra,
): EpochVisibilityState {
  const entry = byId.get(id);
  if (!entry || !entry.eras.includes(era)) return "inactive";
  const exactEnd = entry.endYear ?? Infinity;
  if (calendarYear >= entry.startYear && calendarYear <= exactEnd) {
    return "exact-flight";
  }
  if (entry.displayWindowYears) {
    const [winStart, winEnd] = entry.displayWindowYears;
    if (calendarYear >= winStart && calendarYear <= winEnd) {
      return "commemorative-window";
    }
  }
  return "inactive";
}

export function isEpochObjectActive(
  id: string,
  calendarYear: number,
  era: SolarEra,
): boolean {
  return getEpochObjectStatus(id, calendarYear, era) !== "inactive";
}

export function getHistoricalOrbitalEntries(): readonly EpochLifecycleEntry[] {
  return historical;
}

export function formatLaunchDate(iso: string, locale?: EpochLocale): string {
  const datePart = iso.slice(0, 10);
  if (!locale || locale === "en" || locale === "zh-CN") return datePart;
  const [y, m, d] = datePart.split("-");
  return d && m && y ? `${d}.${m}.${y}` : datePart;
}

export function formatEpochYears(
  entry: EpochLifecycleEntry,
  locale?: EpochLocale,
): string {
  const start = Math.floor(entry.startYear);
  if (entry.endYear === null) return `${start}–`;
  if (entry.provenance && entry.endYear - entry.startYear < 0.05) {
    const dateStr = formatLaunchDate(entry.provenance.launchIso, locale);
    return locale ? `${dateStr} · ${entry.provenance.durationLabel[locale]}` : dateStr;
  }
  const end = Math.floor(entry.endYear);
  if (entry.endYear - entry.startYear < 1.0 && entry.provenance?.endIso) {
    const launchMidnightMs = Date.parse(`${entry.provenance.launchIso.slice(0, 10)}T00:00:00Z`);
    const endMidnightMs = Date.parse(`${entry.provenance.endIso.slice(0, 10)}T00:00:00Z`);
    const days = Math.max(1, Math.round((endMidnightMs - launchMidnightMs) / ASTRO.MS_PER_DAY));
    const span = start === end ? `${start}` : `${start}–${end}`;
    const unit = locale ? DAY_UNIT[locale] : "d";
    return `${span} (${days} ${unit})`;
  }
  const isProjectedStart = entry.accuracy === "projected" && entry.startYear > 2026;
  const isProjectedEnd =
    entry.accuracy === "projected" ||
    (entry.accuracy === "real" && entry.provenance?.endIso == null);
  const startText = `${isProjectedStart ? "~" : ""}${start}`;
  const endText = `${isProjectedEnd ? "~" : ""}${end}`;
  return start === end ? startText : `${startText}–${endText}`;
}

interface MilestoneSpec {
  id: string;
  year: number;
  iso: string;
  ru: string;
  en: string;
  zh: string;
  focusBody: string;
}

const MILESTONE_SPECS: readonly MilestoneSpec[] = [
  {
    id: "1957",
    year: 1957,
    iso: "1957-10-04T20:00:00Z",
    ru: "Спутник-1",
    en: "Sputnik-1",
    zh: "斯普特尼克一号",
    focusBody: "sputnik-1",
  },
  {
    id: "1958",
    year: 1958,
    iso: "1958-02-02T12:00:00Z",
    ru: "Explorer 1 и «Спутник-2»",
    en: "Explorer 1 & Sputnik-2",
    zh: "探险者一号与斯普特尼克二号",
    focusBody: "explorer-1",
  },
  {
    id: "1960",
    year: 1960,
    iso: "1960-08-19T12:00:00Z",
    ru: "Белка и Стрелка",
    en: "Belka & Strelka",
    zh: "贝尔卡与斯特列尔卡",
    focusBody: "korabl-sputnik-2",
  },
  {
    id: "1961",
    year: 1961,
    iso: "1961-04-12T07:00:00Z",
    ru: "Восток-1 · Ю. Гагарин",
    en: "Vostok 1 · Y. Gagarin",
    zh: "东方一号 · 加加林",
    focusBody: "vostok-1",
  },
  {
    id: "1962",
    year: 1962,
    iso: "1962-02-20T17:00:00Z",
    ru: "Friendship 7 · Дж. Гленн",
    en: "Friendship 7 · J. Glenn",
    zh: "友谊七号 · 约翰·格伦",
    focusBody: "mercury-ma6",
  },
  {
    id: "1968",
    year: 1968,
    iso: "1968-12-24T12:00:00Z",
    ru: "Аполлон-8 у Луны",
    en: "Apollo 8 Lunar Orbit",
    zh: "阿波罗八号环月",
    focusBody: "apollo-8",
  },
  {
    id: "1969",
    year: 1969,
    iso: "1969-07-20T20:17:00Z",
    ru: "Аполлон-11 · Высадка",
    en: "Apollo 11 Landing",
    zh: "阿波罗11号登月",
    focusBody: "apollo-11",
  },
  {
    id: "1971",
    year: 1971,
    iso: "1971-05-01T12:00:00Z",
    ru: "Красный берег и «Салют-1»",
    en: "Red Coast & Salyut-1",
    zh: "红岸与礼炮一号",
    focusBody: "salyut-1",
  },
  {
    id: "1988",
    year: 1988,
    iso: "1988-11-15T04:30:00Z",
    ru: "«Мир» и «Буран»",
    en: "Mir & Buran",
    zh: "和平号与暴风雪",
    focusBody: "buran",
  },
  {
    id: "2001",
    year: 2001,
    iso: "2001-03-01T12:00:00Z",
    ru: "Сход «Мира» и МКС",
    en: "Mir Deorbit & ISS",
    zh: "和平号坠落与国际空间站",
    focusBody: "mir",
  },
  {
    id: "2026",
    year: 2026,
    iso: "2026-12-14T12:00:00Z",
    ru: "Наше время (VSOP87)",
    en: "Present (VSOP87)",
    zh: "当前 (VSOP87)",
    focusBody: "earth",
  },
  {
    id: "2035",
    year: 2035,
    iso: "2035-06-01T12:00:00Z",
    ru: "После схода МКС",
    en: "Post-ISS",
    zh: "国际空间站之后",
    focusBody: "earth",
  },
  {
    id: "2208",
    year: 2208,
    iso: "2208-07-02T12:00:00Z",
    ru: "Эра кризиса",
    en: "Crisis Era",
    zh: "危机纪元",
    focusBody: "doomsday-fleet",
  },
  {
    id: "2368",
    year: 2368,
    iso: "2368-07-02T12:00:00Z",
    ru: "Эра бункеров",
    en: "Bunker Era",
    zh: "掩体纪元",
    focusBody: "bunker-jupiter",
  },
];

const milestones = MILESTONE_SPECS.map((m) => ({
  id: m.id,
  year: m.year,
  solarYears:
    m.year === 2026
      ? ASTRO.SOLAR_DEFAULT_YEARS
      : (Date.parse(m.iso) - ASTRO.J2000_MS) / yearMs,
  era: (
    m.year < 2070
      ? "real-2026"
      : m.year < 2270
        ? "crisis-deterrence"
        : "bunker-era"
  ) as SolarEra,
  label: { ru: m.ru, en: m.en, "zh-CN": m.zh },
  focusBody: m.focusBody,
}));

export function getSolarTimelineMilestones() {
  return milestones;
}
function lerp(a: number, b: number, t: number) { return a + (b - a) * Math.max(0, Math.min(1, t)); }
export function getEarthCityLightsGainForYear(calendarYear: number): number {
  if (calendarYear >= 2208) return lerp(1.22, 0.18, (calendarYear - 2208) / 92);
  if (calendarYear >= 2026) return lerp(1, 1.22, (calendarYear - 2026) / 182);
  if (calendarYear >= 1988) return lerp(0.72, 1, (calendarYear - 1988) / 38);
  if (calendarYear >= 1971) return lerp(0.42, 0.72, (calendarYear - 1971) / 17);
  return lerp(0.22, 0.42, (calendarYear - 1957) / 14);
}
