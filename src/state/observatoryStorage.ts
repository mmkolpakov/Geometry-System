import {
  AUDIO_THEME_IDS,
  DEFAULT_COSMIC_MEMORY,
  DEFAULT_OBSERVATORY_PARAMS,
  PERFORMANCE_MODES,
  type AudioThemeId,
  type CosmicMemory,
  type PerformanceMode,
} from "./observatoryTypes";
function getLocalStorageSafe(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readStringStorage(key: string): string | null {
  try {
    return getLocalStorageSafe()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStringStorage(key: string, value: string): void {
  try {
    getLocalStorageSafe()?.setItem(key, value);
  } catch {
    // Storage may be unavailable in private browsing.
  }
}

export function readNumberStorage(key: string, fallback: number, min: number, max: number): number {
  const raw = readStringStorage(key);
  if (raw === null || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

export function readEnumStorage<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const raw = readStringStorage(key);
  return raw !== null && (allowed as readonly string[]).includes(raw) ? raw as T : fallback;
}

const TOUR_STORAGE_KEY = "ephemeris:tour:v1:done";
const AUDIO_VOL_KEY = "ephemeris:audio:vol";
const AUDIO_THEME_KEY = "ephemeris:audio:theme";
const STEREO_IPD_KEY = "ephemeris:stereo:ipd";
const STEREO_DEPTH_KEY = "ephemeris:stereo:depth";
const PERF_MODE_KEY = "ephemeris:perf:mode";
export const COSMIC_MEMORY_STORAGE_KEY = "ephemeris:cosmic-memory:v1";

const POCKET_MASS_FATES = ["pending", "closed-rebirth", "open-heatdeath"] as const;

export function readCosmicMemoryStorage(testMode: boolean): CosmicMemory {
  if (testMode) return { ...DEFAULT_COSMIC_MEMORY };
  try {
    const storage = globalThis.localStorage;
    const raw = storage?.getItem(COSMIC_MEMORY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_COSMIC_MEMORY };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { ...DEFAULT_COSMIC_MEMORY };
    const rec = parsed as Record<string, unknown>;
    if (rec.version !== 1) return { ...DEFAULT_COSMIC_MEMORY };
    const fate =
      typeof rec.pocketMassFate === "string" &&
      (POCKET_MASS_FATES as readonly string[]).includes(rec.pocketMassFate)
        ? (rec.pocketMassFate as CosmicMemory["pocketMassFate"])
        : "pending";
    return {
      redCoastTransmitted: rec.redCoastTransmitted === true,
      dropletFleetSilenced: rec.dropletFleetSilenced === true,
      photoidStarShattered: rec.photoidStarShattered === true,
      foilCollapseWitnessed: rec.foilCollapseWitnessed === true,
      pocketMassFate: fate,
    };
  } catch {
    return { ...DEFAULT_COSMIC_MEMORY };
  }
}

export function writeCosmicMemoryStorage(memory: CosmicMemory, testMode: boolean): void {
  if (testMode) return;
  try {
    const storage = globalThis.localStorage;
    storage?.setItem(
      COSMIC_MEMORY_STORAGE_KEY,
      JSON.stringify({ version: 1, ...memory }),
    );
  } catch {
    // Ignore Safari private mode / quota / non-browser storage errors
  }
}

export function clearCosmicMemoryStorage(testMode: boolean): void {
  if (testMode) return;
  try {
    const storage = globalThis.localStorage;
    storage?.removeItem(COSMIC_MEMORY_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function readInitialObservatoryStorage(): {
  audioVolume: number;
  audioTheme: AudioThemeId;
  stereoIpdMm: number;
  stereoDepthScale: number;
  performanceMode: PerformanceMode;
} {
  return {
    audioVolume: readNumberStorage(
      AUDIO_VOL_KEY,
      DEFAULT_OBSERVATORY_PARAMS.audioVolume,
      0,
      1,
    ),
    audioTheme: readEnumStorage(
      AUDIO_THEME_KEY,
      AUDIO_THEME_IDS,
      DEFAULT_OBSERVATORY_PARAMS.audioTheme,
    ),
    stereoIpdMm: readNumberStorage(
      STEREO_IPD_KEY,
      DEFAULT_OBSERVATORY_PARAMS.stereoIpdMm,
      56,
      74,
    ),
    stereoDepthScale: readNumberStorage(
      STEREO_DEPTH_KEY,
      DEFAULT_OBSERVATORY_PARAMS.stereoDepthScale,
      0.5,
      2.0,
    ),
    performanceMode: readEnumStorage(
      PERF_MODE_KEY,
      PERFORMANCE_MODES,
      "auto",
    ),
  };
}

export function writeAudioVolumeStorage(clamped: number): void {
  writeStringStorage(AUDIO_VOL_KEY, clamped.toFixed(2));
}

export function writeAudioThemeStorage(audioTheme: AudioThemeId): void {
  writeStringStorage(AUDIO_THEME_KEY, audioTheme);
}

export function writeStereoIpdStorage(clamped: number): void {
  writeStringStorage(STEREO_IPD_KEY, String(clamped));
}

export function writeStereoDepthScaleStorage(clamped: number): void {
  writeStringStorage(STEREO_DEPTH_KEY, clamped.toFixed(2));
}

export function writePerformanceModeStorage(mode: PerformanceMode): void {
  writeStringStorage(PERF_MODE_KEY, mode);
}

export function writeTourDoneStorage(): void {
  writeStringStorage(TOUR_STORAGE_KEY, "1");
}
