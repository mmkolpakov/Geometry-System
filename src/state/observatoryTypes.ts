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
import type {
  ClassroomMission,
  CustomNBodySystem,
  ImportProvenance,
  NormalizedObservatoryImport,
} from "../domain/importers/types";
import type { CustomSceneProfileMap } from "../data/sceneProfiles";
import type { StarSystemPresetV1 } from "../data/starSystems";
import { ACT_IDS } from "../content/acts.manifest";
import type { ActId } from "../content/actTypes";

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

const DROPLET_SCENARIOS = ["battle", "swordholder", "inspect"] as const;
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

const STEREO_MODES = ["off", "sbs", "anaglyph", "xr"] as const;
export type StereoMode = (typeof STEREO_MODES)[number];

export const PERFORMANCE_MODES = ["auto", "quality", "eco"] as const;
export type PerformanceMode = (typeof PERFORMANCE_MODES)[number];

export const GEOMETRY_PROBE_IDS = ["triangle", "circle", "parallels"] as const;
export type GeometryProbeId = (typeof GEOMETRY_PROBE_IDS)[number];

type XrRuntimeStatus =
  | "idle"
  | "requesting"
  | "presenting"
  | "unsupported"
  | "error";

export type LabTabId = "import" | "missions" | "stars" | "compare" | "record";
type ActiveModal = "none" | "saga-map" | "help" | "lab";

export const ACT_ORDER = ACT_IDS;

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

export type SolarFramePreset = "inner" | "earth" | "outer" | "full";
export type SurfaceAimTarget = "ziggurat" | "colonnade" | "sun-0" | "sun-1" | "sun-2";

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
  dimMode: "flatten2d" as const,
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

interface DeepSpaceProbe {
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

interface SimTelemetry {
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
  clarityTimeSec: number | null;
  clarityReplayCounter: number;
  presentationCaptions: boolean;
  characterShortcutsEnabled: boolean;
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
  sceneLoading: boolean;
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
  toggleCharacterShortcuts: () => void;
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
  replayClarityCycle: () => void;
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
