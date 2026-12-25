import { create } from "zustand";
import { SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import type { OrbitalElement } from "../domain/kepler";
import type {
  Body3D,
  Diagnostics3D,
  IntegratorId,
  PoincarePoint,
  StoneLeighEnsembleResult,
  SurfaceSkyState,
  TriplePresetId,
} from "../domain/nbody3d";
import {
  computeMontgomeryShapePoint,
  computeSurfaceSky,
  createTriplePreset,
  diagnostics3D,
  INTEGRATOR_IDS,
  presetModelAuPerUnit,
  presetSofteningSq,
  TRIPLE_PRESET_IDS,
} from "../domain/nbody3d";
import { COSMOLOGY_PRESETS } from "../domain/frontier";
import { PHOTOID_CANONICAL_STRIKE } from "../domain/sagaPhysics";
import type {
  ClassroomMission,
  CustomNBodySystem,
  ImportProvenance,
  NormalizedObservatoryImport,
} from "../domain/importers/types";
import type { CustomSceneProfileMap } from "../data/sceneProfiles";
import {
  BUILTIN_STAR_SYSTEM_PRESETS,
  DEFAULT_STAR_SYSTEM_ID,
  getStarSystemPreset,
  hasBuiltinStarSystemPreset,
  type StarSystemPresetV1,
} from "../data/starSystems";
import {
  GPU_BACKEND_PREFS,
  type GpuBackendPreference,
} from "../engine/gpu/webgpuGate";
import {
  readEnumStorage,
  readNumberStorage,
  writeStringStorage,
} from "./storage";

export const LOCALES = ["ru", "en", "zh-CN"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEPTH_LEVELS = ["L1", "L2", "L3"] as const;
export type DepthLevel = (typeof DEPTH_LEVELS)[number];

export const SPOILER_TIERS = [
  "cosmos",
  "book1",
  "trilogy",
  "redemption",
] as const;
export type SpoilerTier = (typeof SPOILER_TIERS)[number];

export const SOLAR_ERA_IDS = [
  "real-2026",
  "crisis-deterrence",
  "bunker-era",
] as const;
export type SolarEra = (typeof SOLAR_ERA_IDS)[number];

export const AUDIO_THEME_IDS = [
  "auto",
  "interstellar",
  "vangelis-cosmos",
  "kino-pulse",
  "solaris-80s",
  "glass-minimal",
  "red-coast-elegy",
  "droplet-menace",
  "bunker-requiem",
  "arrival-eternity",
] as const;
export type AudioThemeId = (typeof AUDIO_THEME_IDS)[number];

export const COSMOLOGY_PRESET_IDS = [
  "lcdm",
  "desi-2026",
  "closed-recollapse",
] as const;
export type CosmologyPresetId = (typeof COSMOLOGY_PRESET_IDS)[number];

export const DROPLET_SCENARIOS = ["battle", "swordholder", "inspect"] as const;
export type DropletScenario = (typeof DROPLET_SCENARIOS)[number];

export const DIM_OBJECT_IDS = [
  "tesseract",
  "cell16",
  "cell24",
  "hopf",
  "vault4d",
] as const;
export type DimObjectId = (typeof DIM_OBJECT_IDS)[number];

export const WORMHOLE_VIEW_IDS = ["embedding", "portal3d"] as const;
export type WormholeViewId = (typeof WORMHOLE_VIEW_IDS)[number];

export const ACT10_VIEW_IDS = [
  "calabi-yau",
  "compactification",
  "ccc-aeons",
] as const;
export type Act10ViewId = (typeof ACT10_VIEW_IDS)[number];

export const STEREO_MODES = ["off", "sbs", "anaglyph", "xr"] as const;
export type StereoMode = (typeof STEREO_MODES)[number];

export const PERFORMANCE_MODES = ["auto", "quality", "eco"] as const;
export type PerformanceMode = (typeof PERFORMANCE_MODES)[number];

export const GEOMETRY_PROBE_IDS = ["triangle", "circle", "parallels"] as const;
export type GeometryProbeId = (typeof GEOMETRY_PROBE_IDS)[number];
export type XrRuntimeStatus =
  | "idle"
  | "requesting"
  | "presenting"
  | "unsupported"
  | "error";

export type LabTabId = "import" | "missions" | "stars" | "compare" | "record";
export type ActiveModal = "none" | "saga-map" | "help" | "lab";

const TOUR_STORAGE_KEY = "ephemeris:tour:v1:done";
const AUDIO_VOL_KEY = "ephemeris:audio:vol";
const AUDIO_THEME_KEY = "ephemeris:audio:theme";
const STEREO_IPD_KEY = "ephemeris:stereo:ipd";
const STEREO_DEPTH_KEY = "ephemeris:stereo:depth";
const PERF_MODE_KEY = "ephemeris:perf:mode";
export const COSMIC_MEMORY_STORAGE_KEY = "ephemeris:cosmic-memory:v1";

export const ACT_ORDER = [
  "red-coast",
  "three-suns",
  "surface-sky",
  "droplet-qcd",
  "dark-forest",
  "photoid-time",
  "geometry-cosmos",
  "dimensions",
  "pocket-universe",
  "redemption-time",
] as const;

export interface CosmicMemory {
  redCoastTransmitted: boolean;
  dropletFleetSilenced: boolean;
  photoidStarShattered: boolean;
  foilCollapseWitnessed: boolean;
  pocketMassFate: "pending" | "closed-rebirth" | "open-heatdeath";
}

export const DEFAULT_COSMIC_MEMORY: CosmicMemory = {
  redCoastTransmitted: false,
  dropletFleetSilenced: false,
  photoidStarShattered: false,
  foilCollapseWitnessed: false,
  pocketMassFate: "pending",
};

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

export type SolarFramePreset = "inner" | "earth" | "outer" | "full";
export type SurfaceAimTarget = "ziggurat" | "colonnade" | "sun-0" | "sun-1" | "sun-2";

export type ActId = (typeof ACT_ORDER)[number];

export const DEFAULT_OBSERVATORY_PARAMS = {
  locale: "ru" as Locale,
  depth: "L1" as DepthLevel,
  spoilerTier: "redemption" as SpoilerTier,
  act: "red-coast" as ActId,
  solarEra: "real-2026" as SolarEra,
  triplePreset: "chaotic" as TriplePresetId,
  integrator: "yoshida4" as IntegratorId,
  perturbationVx: 0,
  radioYear: 2026,
  dropletView: "exterior" as const,
  warpMode: false,
  dimMode: "slice4d" as const,
  cosmologyPreset: "desi-2026" as CosmologyPresetId,
  curvatureK: 1.0,
  pocketMassWithdrawnPct: 14,
  cccProgress: 0.32,
  audioVolume: 0.72,
  audioTheme: "auto" as AudioThemeId,
  stereoMode: "off" as StereoMode,
  stereoIpdMm: 64,
  stereoDepthScale: 1.0,
} as const;

export interface CatalogMeta {
  generatedAt: string;
  starCatalogSource: string;
  starCount: number;
  nearbyStarsUnder130Ly: number;
  exoplanetSource: string;
  exoplanetSystemCount: number;
  exoplanetCount: number;
  spacecraftSource: string;
}

export interface LandmarkStar {
  id: string;
  name: Record<Locale, string>;
  ra: number;
  dec: number;
  distLy: number;
  tempK: number;
  spectral: string;
  absMag: number;
  highlight?: boolean;
  fictionalMarker?: boolean;
  position: [number, number, number];
  note: Record<Locale, string>;
}

export interface HRStarSample {
  tempK: number;
  lumScale: number;
  distLy: number;
}

export interface SpacecraftEntry {
  id: string;
  name: Record<Locale, string>;
  launchYear: number;
  epoch: string;
  positionAu: { x: number; y: number; z: number };
  velocityAuDay: { x: number; y: number; z: number };
  distanceAu: number;
  speedKmS: number;
  oneWayLightHours: number;
}

export type { OrbitalElement };

export interface DeepSpaceProbe {
  id: string;
  command: string;
  epoch: string;
  name: Record<Locale, string>;
  positionAu: { x: number; y: number; z: number };
  velocityAuDay: { x: number; y: number; z: number };
  distanceAu: number;
}

export interface OrbitalCatalog {
  generatedAt: string;
  epoch: string;
  sources: { gp: string; ephemeris: string };
  stations: OrbitalElement[];
  glonass: OrbitalElement[];
  starlinkTotalCount: number;
  starlinkSample: OrbitalElement[];
  pluto: DeepSpaceProbe;
  deepSpace: DeepSpaceProbe[];
}

export interface SimTelemetry {
  time: number;
  bodies: Body3D[];
  ghostBodies: Body3D[] | null;
  diagnostics: Diagnostics3D;
  initialEnergy: number;
  energyDrift: number;
  angularDrift: number;
  twinRms: number;
  lyapunovEst: number;
  sky: SurfaceSkyState;
  energyHistory: { t: number; logDrift: number }[];
  poincarePoints: PoincarePoint[];
  shapeTrace: [number, number, number][];
}

export interface ObservatoryState {
  locale: Locale;
  depth: DepthLevel;
  spoilerTier: SpoilerTier;
  act: ActId;
  presentationMode: boolean;
  /** URL-driven deterministic verification controls. */
  testMode: boolean;
  testSeed: number | null;
  testTime: number | null;
  testFreeze: boolean;
  presentationCaptions: boolean;
  truthOverlay: boolean;
  labTab: LabTabId;
  activeModal: ActiveModal;
  customOrbitals: OrbitalElement[];
  customTripleSystem: CustomNBodySystem | null;
  customMissions: ClassroomMission[];
  customSceneProfiles: CustomSceneProfileMap;
  activeStarSystemId: string;
  customStarSystem: StarSystemPresetV1 | null;
  configRevision: number;
  importProvenance: ImportProvenance | null;
  canonicalLandmarks: LandmarkStar[];
  audioEnabled: boolean;
  audioVolume: number;
  audioTheme: AudioThemeId;
  stereoMode: StereoMode;
  stereoIpdMm: number;
  stereoDepthScale: number;
  /** Adaptive render governor mode: `auto` (DRS), `quality` (full DPR), `eco` (DPR <= 1). */
  performanceMode: PerformanceMode;
  /** Progressive WebGPU compute backend preference (`auto` | `webgl2` | `webgpu`). */
  gpuBackendPreference: GpuBackendPreference;
  /** Optional live FPS / render telemetry badge (off by default). */
  showFpsMeter: boolean;
  gyroEnabled: boolean;
  xrSupported: boolean;
  xrStatus: XrRuntimeStatus;
  xrError: string | null;
  hudCollapsed: boolean;
  tomokoOpen: boolean;
  theoryCollapsed: boolean;
  tourOpen: boolean;
  tourStep: number;
  actActionDone: Partial<Record<ActId, boolean>>;
  cosmicMemory: CosmicMemory;
  directorPresetId: string | null;
  directorPresetCounter: number;
  eraCardCounter: number;
  cameraResetCounter: number;
  cameraZoomDelta: number;
  cameraZoomCounter: number;
  flyToCounter: number;

  catalogMeta: CatalogMeta | null;
  landmarks: LandmarkStar[];
  spacecraft: SpacecraftEntry[];
  orbitals: OrbitalCatalog | null;
  hrStars: HRStarSample[];

  // Act 01: Solar System, Real 2026 Orbitals & Three-Body Solar Epochs
  solarEra: SolarEra;
  solarYears: number;
  solarYearsRev: number;
  solarPhysicalScale: boolean;
  showSolarOrbits: boolean;
  solarPlaying: boolean;
  solarSpeed: number;
  selectedSolarBody: string;
  solarFramePreset: "inner" | "earth" | "outer" | "full" | null;
  solarFrameCounter: number;
  lightPulseActive: boolean;
  lightPulseHours: number;

  // Act 02 & 03: Three Suns & Planetary Surface Sky
  triplePreset: TriplePresetId;
  integrator: IntegratorId;
  triplePlaying: boolean;
  tripleSpeed: number;
  perturbationVx: number;
  showPotentialGrid: boolean;
  showVectors: boolean;
  surfaceFov: number;
  surfaceSkyAltOffsetDeg: number;
  surfaceAimTarget: SurfaceAimTarget | null;
  surfaceAimCounter: number;
  sim: SimTelemetry;
  ensembleResult: StoneLeighEnsembleResult | null;
  ensembleRunning: boolean;

  // Act 04: Strong Force, The Droplet, Swordholder Strike & Nuclear Pasta
  dropletView: "exterior" | "pasta";
  dropletScenario: DropletScenario;
  pastaLogDensity: number;

  // Act 05: Dark Forest & Gaia Neighborhood
  radioYear: number;
  selectedLandmarkId: string;
  techDoublingYears: number;
  aliceAngleDeg: number;

  // Act 06: Relativistic Photoid & Time Dilation
  photoidMode: "strike" | "dilation";
  photoidMassExp: number;
  photoidSpeedNines: number;
  dilationSpeedNines: number;
  dilationRsRatio: number;
  photoidFocus: "system" | "gargantua";
  photoidFocusCounter: number;
  photoidReplayCounter: number;

  // Act 07: Curvature, Warp Drive, GW & Cosmology 2026
  curvatureK: number;
  geometryProbe: GeometryProbeId;
  triangleScale: number;
  measuredHolonomyDeg: number | null;
  gwRipples: boolean;
  warpMode: boolean;
  warpBeta: number;
  cosmologyPreset: CosmologyPresetId;
  w0: number;
  wa: number;
  omegaM: number;
  omegaL: number;

  // Act 08: 4D Hyperslice & 2D Projection
  dimMode: "slice4d" | "flatten2d";
  dimObject: DimObjectId;
  dimPlaying: boolean;
  dimIsoclinic: boolean;
  sliceW: number;
  rotXW: number;
  rotYW: number;
  rotZW: number;
  dimSliceStats: { vCount: number; eCount: number; fCount: number; euler3D: number } | null;
  flattenProgress: number;
  flattenAnimating: boolean;

  // Act 09: Pocket Universes & Cosmic Mass Ledger
  pocketMassWithdrawnPct: number;
  wormholeThroat: number;
  wormholeView: WormholeViewId;

  // Act 10: Redemption of Time — 10D Calabi-Yau & Penrose CCC
  cccProgress: number;
  calabiYauAlpha: number;
  act10View: Act10ViewId;

  // Actions
  setLocale: (locale: Locale) => void;
  setDepth: (depth: DepthLevel) => void;
  setSpoilerTier: (tier: SpoilerTier) => void;
  setAct: (act: ActId) => void;
  stepAct: (delta: -1 | 1) => void;
  togglePresentationMode: () => void;
  togglePresentationCaptions: () => void;
  toggleTruthOverlay: () => void;
  openLab: (tab?: LabTabId) => void;
  applyImportedConfig: (imp: NormalizedObservatoryImport) => void;
  resetCanonicalConfig: () => void;
  applyDeepLinkQuery: (queryStr: string) => void;
  setActiveModal: (modal: ActiveModal) => void;
  toggleSagaMap: () => void;
  toggleHelp: () => void;
  closeModal: () => void;
  toggleAudio: () => void;
  setAudioVolume: (v: number) => void;
  setAudioTheme: (theme: AudioThemeId) => void;
  setStereoMode: (mode: StereoMode) => void;
  setStereoIpdMm: (mm: number) => void;
  setStereoDepthScale: (scale: number) => void;
  setPerformanceMode: (mode: PerformanceMode) => void;
  toggleFpsMeter: () => void;
  setGyroEnabled: (enabled: boolean) => void;
  setXrRuntime: (partial: {
    xrSupported?: boolean;
    xrStatus?: XrRuntimeStatus;
    xrError?: string | null;
  }) => void;
  toggleHudCollapsed: () => void;
  toggleTomoko: () => void;
  setTomokoOpen: (open: boolean) => void;
  markActActionDone: (act: ActId) => void;
  recordCosmicMemory: (partial: Partial<CosmicMemory>) => void;
  resetCosmicMemory: () => void;
  requestDirectorPreset: (presetId: string) => void;
  triggerEraCard: () => void;
  startTour: () => void;
  closeTour: (markDone?: boolean) => void;
  setTourStep: (step: number) => void;
  requestCameraReset: () => void;
  requestCameraZoom: (delta: number) => void;
  requestFlyToSelected: () => void;
  requestSolarFrame: (preset: "inner" | "earth" | "outer" | "full") => void;
  requestSurfaceAim: (target: SurfaceAimTarget) => void;
  requestPhotoidFocus: (focus: "system" | "gargantua") => void;
  requestPhotoidReplay: () => void;
  setCatalogData: (
    meta: CatalogMeta,
    landmarks: LandmarkStar[],
    spacecraft: SpacecraftEntry[],
  ) => void;
  setOrbitals: (orbitals: OrbitalCatalog) => void;
  setHrStars: (hrStars: HRStarSample[]) => void;
  setSolarTimeline: (years: number, nextEra?: SolarEra, fallbackBody?: string) => void;
  setActiveStarSystem: (presetId: string) => void;
  patch: (partial: Partial<ObservatoryState>) => void;
  pushSimState: (
    next: Omit<SimTelemetry, "energyHistory" | "poincarePoints" | "shapeTrace">,
    poincare: PoincarePoint | null,
    shapePoint: [number, number, number] | null,
    resetHistory?: boolean,
  ) => void;
  setCosmologyPreset: (preset: CosmologyPresetId) => void;
}

function parseFiniteParam(
  q: URLSearchParams,
  key: string,
  min: number,
  max: number,
): number | null {
  const raw = q.get(key);
  if (raw === null || raw.trim() === "") return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

function isOneOf<T extends string>(
  raw: string | null,
  allowed: readonly T[],
): raw is T {
  return raw !== null && (allowed as readonly string[]).includes(raw);
}

export function parseObservatoryQuery(search: string): Partial<ObservatoryState> {
  if (!search) return {};
  const q = new URLSearchParams(search);
  const out: Partial<ObservatoryState> = {};

  if (q.get("testMode") === "1") {
    out.testMode = true;
    const seed = parseFiniteParam(q, "seed", -2147483648, 2147483647);
    const testTime = parseFiniteParam(q, "t", -1_000_000_000, 1_000_000_000);
    out.testSeed = seed === null ? null : Math.trunc(seed);
    out.testTime = testTime;
    out.testFreeze = q.get("freeze") === "1";
    if (q.get("clean") === "1") out.presentationMode = true;
  }

  const lang = q.get("lang");
  if (isOneOf(lang, LOCALES)) out.locale = lang;

  const depth = q.get("depth");
  if (isOneOf(depth, DEPTH_LEVELS)) out.depth = depth;

  const tier = q.get("story");
  if (isOneOf(tier, SPOILER_TIERS)) out.spoilerTier = tier;

  const act = q.get("act");
  if (isOneOf(act, ACT_ORDER)) out.act = act;

  const era = q.get("era");
  if (isOneOf(era, SOLAR_ERA_IDS)) {
    out.solarEra = era;
    out.solarYears = SOLAR_ERA_DEFAULT_YEARS[era];
    out.selectedSolarBody =
      era === "bunker-era"
        ? "bunker-jupiter"
        : era === "crisis-deterrence"
          ? "space-elevator"
          : "earth";
  }
  const starSystem = q.get("starSystem");
  if (starSystem && hasBuiltinStarSystemPreset(starSystem)) {
    const sysPreset = BUILTIN_STAR_SYSTEM_PRESETS[starSystem];
    out.activeStarSystemId = sysPreset.id;
    out.selectedSolarBody =
      sysPreset.framePresets.earth.bodyId ??
      sysPreset.planets[0]?.id ??
      sysPreset.stars[0]?.id ??
      "earth";
  }
  if (q.get("phys") === "1") out.solarPhysicalScale = true;

  const preset = q.get("preset");
  if (isOneOf(preset, TRIPLE_PRESET_IDS)) out.triplePreset = preset;

  const aim = q.get("aim");
  if (
    aim === "ziggurat" ||
    aim === "colonnade" ||
    aim === "sun-0" ||
    aim === "sun-1" ||
    aim === "sun-2"
  ) {
    out.surfaceAimTarget = aim;
  }

  const intg = q.get("int");
  if (isOneOf(intg, INTEGRATOR_IDS)) out.integrator = intg;

  const dv = parseFiniteParam(q, "dv", 0, 0.2);
  if (dv !== null) out.perturbationVx = dv;

  const radio = parseFiniteParam(q, "radio", 1936, 2210);
  if (radio !== null) out.radioYear = Math.round(radio);

  if (q.get("pasta") === "1") out.dropletView = "pasta";
  else if (q.get("pasta") === "0") out.dropletView = "exterior";
  const scenario = q.get("scenario");
  if (scenario === "battle" || scenario === "swordholder" || scenario === "inspect") {
    out.dropletScenario = scenario;
    if (q.get("pasta") !== "1") out.dropletView = "exterior";
  }

  const photoid = q.get("photoid");
  if (photoid === "strike" || photoid === "dilation") out.photoidMode = photoid;

  if (q.get("gw") === "1") out.gwRipples = true;
  else if (q.get("gw") === "0") out.gwRipples = false;
  if (q.get("warp") === "1") out.warpMode = true;
  else if (q.get("warp") === "0") out.warpMode = false;

  const dim = q.get("dim");
  if (dim === "flatten2d" || dim === "slice4d") out.dimMode = dim;
  const dimObj = q.get("dimObj");
  if (
    dimObj === "tesseract" ||
    dimObj === "cell16" ||
    dimObj === "cell24" ||
    dimObj === "hopf" ||
    dimObj === "vault4d"
  ) {
    out.dimObject = dimObj;
    if (dim !== "flatten2d") out.dimMode = "slice4d";
  }

  const wormhole = q.get("wormhole");
  if (wormhole === "portal3d" || wormhole === "embedding") out.wormholeView = wormhole;
  else if (wormhole === "flamm") out.wormholeView = "embedding";

  const act10 = q.get("act10");
  if (act10 === "calabi-yau" || act10 === "compactification" || act10 === "ccc-aeons") {
    out.act10View = act10;
  }
  const redemption = q.get("redemption");
  if (
    redemption === "calabi-yau" ||
    redemption === "compactification" ||
    redemption === "ccc-aeons"
  ) {
    out.act10View = redemption;
  }

  const cosmo = q.get("cosmo");
  if (isOneOf(cosmo, COSMOLOGY_PRESET_IDS)) out.cosmologyPreset = cosmo;

  const k = parseFiniteParam(q, "k", -1, 1);
  if (k !== null) {
    out.curvatureK = k;
    if (q.get("warp") === null && q.get("gw") === null) {
      out.warpMode = false;
      out.gwRipples = false;
    }
  }

  const probe = q.get("probe");
  if (isOneOf(probe, GEOMETRY_PROBE_IDS)) {
    out.geometryProbe = probe;
    if (q.get("warp") === null && q.get("gw") === null) {
      out.warpMode = false;
      out.gwRipples = false;
    }
  }

  const wd = parseFiniteParam(q, "wd", 0, 44);
  if (wd !== null) out.pocketMassWithdrawnPct = Math.round(wd);

  const ccc = parseFiniteParam(q, "ccc", 0, 1);
  if (ccc !== null) out.cccProgress = ccc;

  // Only allow passive 3D stereo modes from URL (never auto-launch WebXR without a user gesture)
  const stereo = q.get("stereo");
  if (stereo === "sbs" || stereo === "anaglyph") out.stereoMode = stereo;

  // Render governor override: `?perf=auto|quality|eco`, `?gpu=webgl2|auto|webgpu`, and `?fps=1`
  const perf = q.get("perf");
  if (isOneOf(perf, PERFORMANCE_MODES)) out.performanceMode = perf;
  const gpu = q.get("gpu");
  if (isOneOf(gpu, GPU_BACKEND_PREFS)) out.gpuBackendPreference = gpu;
  if (q.get("fps") === "1") out.showFpsMeter = true;

  if (q.get("truth") === "1") out.truthOverlay = true;
  const tool = q.get("tool");
  if (tool === "import" || tool === "missions" || tool === "stars" || tool === "compare" || tool === "record") {
    out.activeModal = "lab";
    out.labTab = tool;
  }
  const year = parseFiniteParam(q, "year", 1900, 2210);
  if (year !== null) out.radioYear = Math.round(year);
  const mode = q.get("mode");
  if (mode === "strike" || mode === "dilation") out.photoidMode = mode;
  const droplet = q.get("droplet");
  if (droplet === "exterior" || droplet === "pasta") out.dropletView = droplet;
  const flatten = parseFiniteParam(q, "flatten", 0, 1);
  if (flatten !== null) {
    out.flattenProgress = flatten;
    out.flattenAnimating = false;
  }

  return out;
}

export function serializeObservatoryQuery(state: ObservatoryState): string {
  const q = new URLSearchParams();
  if (state.locale !== DEFAULT_OBSERVATORY_PARAMS.locale) q.set("lang", state.locale);
  if (state.act !== DEFAULT_OBSERVATORY_PARAMS.act) q.set("act", state.act);
  if (state.depth !== DEFAULT_OBSERVATORY_PARAMS.depth) q.set("depth", state.depth);
  if (state.spoilerTier !== DEFAULT_OBSERVATORY_PARAMS.spoilerTier) {
    q.set("story", state.spoilerTier);
  }
  if (
    state.act === "red-coast" &&
    state.solarEra !== DEFAULT_OBSERVATORY_PARAMS.solarEra
  ) {
    q.set("era", state.solarEra);
  }
  if (state.act === "red-coast" && state.solarPhysicalScale) {
    q.set("phys", "1");
  }
  if (
    state.act === "red-coast" &&
    state.activeStarSystemId !== DEFAULT_STAR_SYSTEM_ID &&
    hasBuiltinStarSystemPreset(state.activeStarSystemId)
  ) {
    q.set("starSystem", state.activeStarSystemId);
  }
  if (state.act === "three-suns" || state.act === "surface-sky") {
    if (state.triplePreset !== DEFAULT_OBSERVATORY_PARAMS.triplePreset) {
      q.set("preset", state.triplePreset);
    }
    if (state.integrator !== DEFAULT_OBSERVATORY_PARAMS.integrator) {
      q.set("int", state.integrator);
    }
    if (state.perturbationVx > 0) q.set("dv", String(state.perturbationVx));
  }
  if (
    state.act === "dark-forest" &&
    state.radioYear !== DEFAULT_OBSERVATORY_PARAMS.radioYear
  ) {
    q.set("radio", String(state.radioYear));
  }
  if (state.act === "droplet-qcd" && state.dropletView === "pasta") {
    q.set("pasta", "1");
  }
  if (state.act === "geometry-cosmos") {
    if (state.gwRipples) q.set("gw", "1");
    if (state.warpMode) q.set("warp", "1");
    if (Math.abs(state.curvatureK - DEFAULT_OBSERVATORY_PARAMS.curvatureK) > 0.01) {
      q.set("k", state.curvatureK.toFixed(2));
    }
    if (state.geometryProbe !== "triangle") {
      q.set("probe", state.geometryProbe);
    }
    if (state.cosmologyPreset !== DEFAULT_OBSERVATORY_PARAMS.cosmologyPreset) {
      q.set("cosmo", state.cosmologyPreset);
    }
  }
  if (state.act === "dimensions" && state.dimMode === "flatten2d") {
    q.set("dim", "flatten2d");
  }
  if (
    state.act === "pocket-universe" &&
    state.pocketMassWithdrawnPct !== DEFAULT_OBSERVATORY_PARAMS.pocketMassWithdrawnPct
  ) {
    q.set("wd", String(state.pocketMassWithdrawnPct));
  }
  if (
    state.act === "redemption-time" &&
    Math.abs(state.cccProgress - DEFAULT_OBSERVATORY_PARAMS.cccProgress) > 0.01
  ) {
    q.set("ccc", state.cccProgress.toFixed(2));
  }
  if (state.stereoMode === "sbs" || state.stereoMode === "anaglyph") {
    q.set("stereo", state.stereoMode);
  }
  if (state.truthOverlay) {
    q.set("truth", "1");
  }
  return q.toString();
}

const initialSearch =
  typeof globalThis.location !== "undefined" ? globalThis.location.search : "";
const urlInit = parseObservatoryQuery(initialSearch);
const initPreset: TriplePresetId =
  urlInit.triplePreset ?? DEFAULT_OBSERVATORY_PARAMS.triplePreset;
const initDv = urlInit.perturbationVx ?? DEFAULT_OBSERVATORY_PARAMS.perturbationVx;
const initialBodies = createTriplePreset(initPreset, 0);
const initialGhostBodies = initDv > 0 ? createTriplePreset(initPreset, initDv) : null;
const initialSoftSq = presetSofteningSq(initPreset);
const initialDiag = diagnostics3D(initialBodies, initialSoftSq);
const initCosmoPreset =
  urlInit.cosmologyPreset ?? DEFAULT_OBSERVATORY_PARAMS.cosmologyPreset;
const initialAudioVol = readNumberStorage(
  AUDIO_VOL_KEY,
  DEFAULT_OBSERVATORY_PARAMS.audioVolume,
  0,
  1,
);
const initialAudioTheme = readEnumStorage(
  AUDIO_THEME_KEY,
  AUDIO_THEME_IDS,
  DEFAULT_OBSERVATORY_PARAMS.audioTheme,
);
const initialStereoIpdMm = readNumberStorage(
  STEREO_IPD_KEY,
  DEFAULT_OBSERVATORY_PARAMS.stereoIpdMm,
  56,
  74,
);
const initialStereoDepthScale = readNumberStorage(
  STEREO_DEPTH_KEY,
  DEFAULT_OBSERVATORY_PARAMS.stereoDepthScale,
  0.5,
  2.0,
);
const initialPerformanceMode = readEnumStorage(
  PERF_MODE_KEY,
  PERFORMANCE_MODES,
  "auto",
);

export const useObservatoryStore = create<ObservatoryState>((set, get) => ({
  locale: urlInit.locale ?? DEFAULT_OBSERVATORY_PARAMS.locale,
  depth: urlInit.depth ?? DEFAULT_OBSERVATORY_PARAMS.depth,
  spoilerTier: urlInit.spoilerTier ?? DEFAULT_OBSERVATORY_PARAMS.spoilerTier,
  act: urlInit.act ?? DEFAULT_OBSERVATORY_PARAMS.act,
  presentationMode: urlInit.presentationMode ?? false,
  testMode: urlInit.testMode ?? false,
  testSeed: urlInit.testSeed ?? null,
  testTime: urlInit.testTime ?? null,
  testFreeze: urlInit.testFreeze ?? false,
  presentationCaptions: false,
  truthOverlay: urlInit.truthOverlay ?? false,
  labTab: urlInit.labTab ?? "import",
  activeModal: urlInit.activeModal ?? "none",
  customOrbitals: [],
  customTripleSystem: null,
  customMissions: [],
  customSceneProfiles: {},
  activeStarSystemId: urlInit.activeStarSystemId ?? DEFAULT_STAR_SYSTEM_ID,
  customStarSystem: null,
  configRevision: 0,
  importProvenance: null,
  canonicalLandmarks: [],
  audioEnabled: false,
  audioVolume: initialAudioVol,
  audioTheme: initialAudioTheme,
  stereoMode: urlInit.stereoMode ?? DEFAULT_OBSERVATORY_PARAMS.stereoMode,
  stereoIpdMm: initialStereoIpdMm,
  stereoDepthScale: initialStereoDepthScale,
  performanceMode: urlInit.performanceMode ?? initialPerformanceMode,
  gpuBackendPreference: urlInit.gpuBackendPreference ?? "auto",
  showFpsMeter: urlInit.showFpsMeter ?? false,
  gyroEnabled: false,
  xrSupported: false,
  xrStatus: "idle",
  xrError: null,
  hudCollapsed: true,
  tomokoOpen: false,
  theoryCollapsed: false,
  tourOpen: false,
  tourStep: 0,
  actActionDone: {},
  cosmicMemory: readCosmicMemoryStorage(Boolean(urlInit.testMode)),
  directorPresetId: null,
  directorPresetCounter: 0,
  eraCardCounter: 0,
  cameraResetCounter: 0,
  cameraZoomDelta: 0,
  cameraZoomCounter: 0,
  flyToCounter: 0,

  catalogMeta: null,
  landmarks: [],
  spacecraft: [],
  orbitals: null,
  hrStars: [],

  solarEra: urlInit.solarEra ?? DEFAULT_OBSERVATORY_PARAMS.solarEra,
  solarYears: SOLAR_ERA_DEFAULT_YEARS[urlInit.solarEra ?? DEFAULT_OBSERVATORY_PARAMS.solarEra],
  solarYearsRev: 0,
  solarPhysicalScale: urlInit.solarPhysicalScale ?? false,
  showSolarOrbits: true,
  solarPlaying: true,
  solarSpeed: 2,
  selectedSolarBody: urlInit.selectedSolarBody ?? "earth",
  solarFramePreset: null,
  solarFrameCounter: 0,
  lightPulseActive: false,
  lightPulseHours: 0.0,

  triplePreset: initPreset,
  integrator: urlInit.integrator ?? DEFAULT_OBSERVATORY_PARAMS.integrator,
  triplePlaying: true,
  tripleSpeed:
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      ? 0.35
      : 1.0,
  perturbationVx: initDv,
  showPotentialGrid: false,
  showVectors: false,
  surfaceFov: 58,
  surfaceSkyAltOffsetDeg: 0,
  surfaceAimTarget: null,
  surfaceAimCounter: 0,
  sim: {
    time: 0,
    bodies: initialBodies,
    ghostBodies: initialGhostBodies,
    diagnostics: initialDiag,
    initialEnergy: initialDiag.energy,
    energyDrift: 0,
    angularDrift: 0,
    twinRms: 0,
    lyapunovEst: 0,
    sky: computeSurfaceSky(
      initialBodies,
      0,
      0.3,
      presetModelAuPerUnit(initPreset),
    ),
    energyHistory: [{ t: 0, logDrift: -12 }],
    poincarePoints: [],
    shapeTrace: [computeMontgomeryShapePoint(initialBodies)],
  },
  ensembleResult: null,
  ensembleRunning: false,

  dropletView: urlInit.dropletView ?? DEFAULT_OBSERVATORY_PARAMS.dropletView,
  dropletScenario: urlInit.dropletScenario ?? ("battle" as DropletScenario),
  pastaLogDensity: 13.75,

  radioYear: urlInit.radioYear ?? DEFAULT_OBSERVATORY_PARAMS.radioYear,
  selectedLandmarkId: "alpha-cen-a",
  techDoublingYears: 25,
  aliceAngleDeg: 45,

  photoidMode: urlInit.photoidMode ?? "strike",
  photoidMassExp: PHOTOID_CANONICAL_STRIKE.massExp,
  photoidSpeedNines: PHOTOID_CANONICAL_STRIKE.speedNines,
  dilationSpeedNines: 8,
  dilationRsRatio: 0.35,
  photoidFocus: urlInit.photoidMode === "dilation" ? "gargantua" : "system",
  photoidFocusCounter: 0,
  photoidReplayCounter: 0,

  curvatureK: urlInit.curvatureK ?? DEFAULT_OBSERVATORY_PARAMS.curvatureK,
  geometryProbe: urlInit.geometryProbe ?? "triangle",
  triangleScale: 0.85,
  measuredHolonomyDeg: null,
  gwRipples: urlInit.gwRipples ?? false,
  warpMode: urlInit.warpMode ?? DEFAULT_OBSERVATORY_PARAMS.warpMode,
  warpBeta: 0.65,
  cosmologyPreset: initCosmoPreset,
  ...COSMOLOGY_PRESETS[initCosmoPreset],

  dimMode: urlInit.dimMode ?? DEFAULT_OBSERVATORY_PARAMS.dimMode,
  dimObject: urlInit.dimObject ?? "vault4d",
  dimPlaying: true,
  dimIsoclinic: urlInit.dimObject === "hopf",
  sliceW: 0.0,
  rotXW: 0.55,
  rotYW: 0.35,
  rotZW: 0.35,
  dimSliceStats: null,
  flattenProgress: urlInit.flattenProgress ?? 0.0,
  flattenAnimating: false,

  pocketMassWithdrawnPct:
    urlInit.pocketMassWithdrawnPct ??
    DEFAULT_OBSERVATORY_PARAMS.pocketMassWithdrawnPct,
  wormholeThroat: 0.55,
  wormholeView: urlInit.wormholeView ?? "portal3d",

  cccProgress: urlInit.cccProgress ?? DEFAULT_OBSERVATORY_PARAMS.cccProgress,
  calabiYauAlpha: 0.55,
  act10View: urlInit.act10View ?? "calabi-yau",

  setLocale: (locale) => set({ locale }),
  setDepth: (depth) => set({ depth }),
  setSpoilerTier: (spoilerTier) => set({ spoilerTier }),
  setAct: (act) =>
    set((s) => ({
      act,
      activeModal: "none",
      directorPresetId: null,
      eraCardCounter: s.act === act ? s.eraCardCounter : s.eraCardCounter + 1,
    })),
  stepAct: (delta) => {
    const s = get();
    const idx = ACT_ORDER.indexOf(s.act);
    const nextIdx = (idx + delta + ACT_ORDER.length) % ACT_ORDER.length;
    set({
      act: ACT_ORDER[nextIdx],
      activeModal: "none",
      directorPresetId: null,
      eraCardCounter: s.eraCardCounter + 1,
    });
  },
  togglePresentationMode: () =>
    set((s) => ({
      presentationMode: !s.presentationMode,
      activeModal: "none",
    })),
  togglePresentationCaptions: () =>
    set((s) => ({
      presentationCaptions: !s.presentationCaptions,
    })),
  toggleTruthOverlay: () =>
    set((s) => ({
      truthOverlay: !s.truthOverlay,
    })),
  openLab: (tab) =>
    set((s) => ({
      activeModal: s.activeModal === "lab" && (!tab || s.labTab === tab) ? "none" : "lab",
      labTab: tab ?? s.labTab,
    })),
  applyImportedConfig: (imp) =>
    set((s) => {
      const next: Partial<ObservatoryState> = {
        importProvenance: imp.provenance,
      };
      if (imp.orbitals?.length) {
        next.customOrbitals = imp.orbitals;
        if (s.orbitals) {
          const existingIds = new Set(imp.orbitals.map((o) => o.id));
          next.orbitals = {
            ...s.orbitals,
            stations: [
              ...s.orbitals.stations.filter((st) => !existingIds.has(st.id)),
              ...imp.orbitals,
            ],
          };
        }
        next.act = "red-coast";
        next.solarEra = "real-2026";
      }
      if (imp.tripleSystem) {
        next.customTripleSystem = imp.tripleSystem;
        if (s.act !== "three-suns" && s.act !== "surface-sky") {
          next.act = "three-suns";
        }
      }
      if (imp.landmarks?.length) {
        const base = s.canonicalLandmarks.length ? s.canonicalLandmarks : s.landmarks;
        const added: LandmarkStar[] = imp.landmarks.map((st) => ({
          id: st.id,
          name: { ru: st.name, en: st.name, "zh-CN": st.name },
          ra: st.ra,
          dec: st.dec,
          distLy: st.distLy,
          tempK: st.tempK,
          spectral: st.spectral,
          absMag: st.absMag,
          highlight: true,
          position: st.position,
          note: { ru: st.note, en: st.note, "zh-CN": st.note },
        }));
        const addedIds = new Set(added.map((a) => a.id));
        next.landmarks = [...base.filter((b) => !addedIds.has(b.id)), ...added];
        next.selectedLandmarkId = added[0].id;
        next.act = "dark-forest";
      }
      if (imp.cosmology) {
        next.omegaM = imp.cosmology.omegaM;
        next.omegaL = imp.cosmology.omegaL;
        next.w0 = imp.cosmology.w0;
        next.wa = imp.cosmology.wa;
        if (imp.cosmology.curvatureK !== undefined) {
          next.curvatureK = imp.cosmology.curvatureK;
        }
        next.act = "geometry-cosmos";
      }
      if (imp.missions?.length) {
        const ids = new Set(imp.missions.map((m) => m.id));
        next.customMissions = [
          ...s.customMissions.filter((m) => !ids.has(m.id)),
          ...imp.missions,
        ];
      }
      if (imp.sceneProfiles && Object.keys(imp.sceneProfiles).length > 0) {
        const mergedProfiles = { ...s.customSceneProfiles };
        for (const [actKey, ov] of Object.entries(imp.sceneProfiles)) {
          if (!ov) continue;
          const k = actKey as ActId;
          const prev = mergedProfiles[k];
          mergedProfiles[k] = {
            camera: ov.camera
              ? { ...prev?.camera, ...ov.camera }
              : prev?.camera,
            environment: ov.environment
              ? { ...prev?.environment, ...ov.environment }
              : prev?.environment,
          };
        }
        next.customSceneProfiles = mergedProfiles;
      }
      if (imp.starSystem) {
        next.customStarSystem = imp.starSystem;
        next.activeStarSystemId = imp.starSystem.id;
        const focusId =
          imp.starSystem.framePresets.earth.bodyId ??
          imp.starSystem.planets[0]?.id ??
          imp.starSystem.stars[0]?.id ??
          "earth";
        next.selectedSolarBody = focusId;
        next.solarFramePreset = "full";
        next.solarFrameCounter = s.solarFrameCounter + 1;
        next.directorPresetId = null;
        if (!imp.tripleSystem && !imp.landmarks?.length && !imp.cosmology) {
          next.act = "red-coast";
        }
      }
      next.configRevision = s.configRevision + 1;
      return next;
    }),
  setActiveStarSystem: (presetId) =>
    set((s) => {
      const target = getStarSystemPreset(presetId, s.customStarSystem);
      const focusId =
        target.framePresets.earth.bodyId ??
        target.planets[0]?.id ??
        target.stars[0]?.id ??
        "earth";
      return {
        activeStarSystemId: target.id,
        selectedSolarBody: focusId,
        solarFramePreset: "full",
        solarFrameCounter: s.solarFrameCounter + 1,
        directorPresetId: null,
      };
    }),
  resetCanonicalConfig: () =>
    set((s) => ({
      customOrbitals: [],
      customTripleSystem: null,
      customMissions: [],
      customSceneProfiles: {},
      cosmicMemory: { ...DEFAULT_COSMIC_MEMORY },
      activeStarSystemId: DEFAULT_STAR_SYSTEM_ID,
      customStarSystem: null,
      selectedSolarBody: "earth",
      solarFramePreset: null,
      directorPresetId: null,
      configRevision: s.configRevision + 1,
      importProvenance: null,
      landmarks: s.canonicalLandmarks.length ? s.canonicalLandmarks : s.landmarks,
      ...COSMOLOGY_PRESETS["desi-2026"],
      cosmologyPreset: "desi-2026",
    })),
  applyDeepLinkQuery: (queryStr) => {
    const clean = queryStr.startsWith("?") ? queryStr : `?${queryStr}`;
    const parsed = parseObservatoryQuery(clean);
    set((s) => ({
      ...parsed,
      activeModal: "none",
      solarYearsRev: parsed.solarYears !== undefined ? s.solarYearsRev + 1 : s.solarYearsRev,
    }));
  },
  setActiveModal: (activeModal) => set({ activeModal }),
  toggleSagaMap: () =>
    set((s) => ({
      activeModal: s.activeModal === "saga-map" ? "none" : "saga-map",
    })),
  toggleHelp: () =>
    set((s) => ({
      activeModal: s.activeModal === "help" ? "none" : "help",
    })),
  closeModal: () => set({ activeModal: "none" }),
  toggleAudio: () => set((s) => ({ audioEnabled: !s.audioEnabled })),
  setAudioVolume: (v) => {
    const clamped = Math.max(0, Math.min(1, v));
    writeStringStorage(AUDIO_VOL_KEY, clamped.toFixed(2));
    set({ audioVolume: clamped });
  },
  setAudioTheme: (audioTheme) => {
    writeStringStorage(AUDIO_THEME_KEY, audioTheme);
    set({ audioTheme });
  },
  setStereoMode: (stereoMode) =>
    set((s) => ({
      stereoMode,
      hudCollapsed: stereoMode === "sbs" ? true : s.hudCollapsed,
      tomokoOpen: stereoMode === "sbs" ? false : s.tomokoOpen,
    })),
  setStereoIpdMm: (mm) => {
    const clamped = Math.max(56, Math.min(74, Math.round(mm)));
    writeStringStorage(STEREO_IPD_KEY, String(clamped));
    set({ stereoIpdMm: clamped });
  },
  setStereoDepthScale: (scale) => {
    const clamped = Math.max(0.5, Math.min(2.0, Number(scale.toFixed(2))));
    writeStringStorage(STEREO_DEPTH_KEY, clamped.toFixed(2));
    set({ stereoDepthScale: clamped });
  },
  setPerformanceMode: (performanceMode) => {
    writeStringStorage(PERF_MODE_KEY, performanceMode);
    set({ performanceMode });
  },
  toggleFpsMeter: () => set((s) => ({ showFpsMeter: !s.showFpsMeter })),
  setGyroEnabled: (gyroEnabled) => set({ gyroEnabled }),
  setXrRuntime: (partial) => set(partial),
  toggleHudCollapsed: () =>
    set((s) => {
      const nextCollapsed = !s.hudCollapsed;
      return {
        hudCollapsed: nextCollapsed,
        // Mutually exclusive right drawers (Tomoko <-> Console) keep >= 75% free 3D on all viewports
        tomokoOpen: !nextCollapsed ? false : s.tomokoOpen,
      };
    }),
  toggleTomoko: () => {
    const cur = get().tomokoOpen;
    get().setTomokoOpen(!cur);
  },
  setTomokoOpen: (open) =>
    set((s) => ({
      tomokoOpen: open,
      hudCollapsed: open ? true : s.hudCollapsed,
    })),
  markActActionDone: (act) =>
    set((s) => ({
      actActionDone: { ...s.actActionDone, [act]: true },
    })),
  recordCosmicMemory: (partial) =>
    set((s) => {
      if (s.testMode) return s;
      const cur = s.cosmicMemory;
      let changed = false;
      for (const k of Object.keys(partial) as Array<keyof CosmicMemory>) {
        if (partial[k] !== undefined && cur[k] !== partial[k]) {
          changed = true;
          break;
        }
      }
      if (!changed) return s;
      const next: CosmicMemory = { ...cur, ...partial };
      writeCosmicMemoryStorage(next, s.testMode);
      return { cosmicMemory: next };
    }),
  resetCosmicMemory: () => {
    clearCosmicMemoryStorage(get().testMode);
    set({ cosmicMemory: { ...DEFAULT_COSMIC_MEMORY } });
  },
  requestDirectorPreset: (presetId) =>
    set((s) => ({
      directorPresetId: presetId,
      directorPresetCounter: s.directorPresetCounter + 1,
    })),
  triggerEraCard: () =>
    set((s) => ({
      eraCardCounter: s.eraCardCounter + 1,
    })),
  startTour: () =>
    set((s) => ({
      tourOpen: true,
      tourStep: 0,
      hudCollapsed:
        typeof globalThis.innerWidth === "number" && globalThis.innerWidth < 768
          ? true
          : s.hudCollapsed,
      tomokoOpen:
        typeof globalThis.innerWidth === "number" && globalThis.innerWidth < 768
          ? false
          : s.tomokoOpen,
    })),
  closeTour: (markDone = true) => {
    if (markDone) writeStringStorage(TOUR_STORAGE_KEY, "1");
    set({ tourOpen: false });
  },
  setTourStep: (step) => set({ tourStep: Math.max(0, Math.min(3, step)) }),
  requestCameraReset: () =>
    set((s) => ({
      cameraResetCounter: s.cameraResetCounter + 1,
      solarFramePreset: null,
    })),
  requestCameraZoom: (delta) =>
    set((s) => ({
      cameraZoomDelta: delta,
      cameraZoomCounter: s.cameraZoomCounter + 1,
    })),
  requestFlyToSelected: () =>
    set((s) => ({ flyToCounter: s.flyToCounter + 1 })),
  requestSolarFrame: (preset) =>
    set((s) => ({
      solarFramePreset: preset,
      solarFrameCounter: s.solarFrameCounter + 1,
    })),
  requestSurfaceAim: (target) =>
    set((s) => ({
      surfaceAimTarget: target,
      surfaceAimCounter: s.surfaceAimCounter + 1,
    })),
  requestPhotoidFocus: (focus) =>
    set((s) => ({
      photoidFocus: focus,
      photoidFocusCounter: s.photoidFocusCounter + 1,
    })),
  requestPhotoidReplay: () =>
    set((s) => ({ photoidReplayCounter: s.photoidReplayCounter + 1 })),
  setCatalogData: (catalogMeta, landmarks, spacecraft) =>
    set({ catalogMeta, landmarks, canonicalLandmarks: landmarks, spacecraft }),
  setOrbitals: (orbitals) => set({ orbitals }),
  setHrStars: (hrStars) => set({ hrStars }),
  setSolarTimeline: (years, nextEra, fallbackBody) =>
    set((s) => {
      const clamped = Math.max(-43, Math.min(420, years));
      const era = nextEra ?? s.solarEra;
      return {
        solarYears: clamped,
        solarYearsRev: s.solarYearsRev + 1,
        solarEra: era,
        ...(fallbackBody ? { selectedSolarBody: fallbackBody, solarFramePreset: null } : {}),
      };
    }),
  patch: (partial) =>
    set((s) =>
      partial.solarYears !== undefined
        ? { ...partial, solarYearsRev: s.solarYearsRev + 1 }
        : partial,
    ),
  pushSimState: (next, poincare, shapePoint, resetHistory = false) =>
    set((s) => {
      const logDrift = Math.log10(Math.max(1e-12, Math.abs(next.energyDrift)));
      const energyHistory = resetHistory
        ? [{ t: next.time, logDrift }]
        : [...s.sim.energyHistory.slice(-160), { t: next.time, logDrift }];
      const poincarePoints = resetHistory
        ? poincare
          ? [poincare]
          : []
        : poincare
          ? [...s.sim.poincarePoints.slice(-180), poincare]
          : s.sim.poincarePoints;
      const shapeTrace = resetHistory
        ? shapePoint
          ? [shapePoint]
          : []
        : shapePoint
          ? [...s.sim.shapeTrace.slice(-139), shapePoint]
          : s.sim.shapeTrace;
      return {
        sim: {
          ...next,
          energyHistory,
          poincarePoints,
          shapeTrace,
        },
      };
    }),
  setCosmologyPreset: (cosmologyPreset) =>
    set({
      cosmologyPreset,
      ...COSMOLOGY_PRESETS[cosmologyPreset],
    }),
}));
