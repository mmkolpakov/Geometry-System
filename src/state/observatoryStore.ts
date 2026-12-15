import { create } from "zustand";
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
  computeSurfaceSky,
  createTriplePreset,
  diagnostics3D,
  presetModelAuPerUnit,
  presetSofteningSq,
} from "../domain/nbody3d";
import { COSMOLOGY_PRESETS } from "../domain/frontier";

export type Locale = "ru" | "en" | "zh-CN";
export type DepthLevel = "L1" | "L2" | "L3";
export type SpoilerTier = "cosmos" | "book1" | "trilogy" | "redemption";
export type SolarEra = "real-2026" | "crisis-deterrence" | "bunker-era";
export type AudioThemeId = "auto" | "interstellar" | "kino-pulse" | "solaris-80s";

const TOUR_STORAGE_KEY = "kontur:tour:v1:done";
const AUDIO_VOL_KEY = "kontur:audio:vol";

function safeGetStorage(key: string): string | null {
  try {
    return typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, val: string): void {
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(key, val);
  } catch {
    // Ignore storage quota or private-browsing restrictions
  }
}
export type ActId =
  | "red-coast"
  | "three-suns"
  | "surface-sky"
  | "droplet-qcd"
  | "dark-forest"
  | "photoid-time"
  | "geometry-cosmos"
  | "dimensions"
  | "pocket-universe"
  | "redemption-time";

export const ACT_ORDER: readonly ActId[] = [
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
];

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

export interface OrbitalElement {
  id: string;
  name: string;
  noradId: number;
  epoch: string;
  meanMotion: number;
  eccentricity: number;
  inclinationDeg: number;
  raanDeg: number;
  argPericenterDeg: number;
  meanAnomalyDeg: number;
}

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
}

export interface ObservatoryState {
  locale: Locale;
  depth: DepthLevel;
  spoilerTier: SpoilerTier;
  act: ActId;
  presentationMode: boolean;
  sagaMapOpen: boolean;
  audioEnabled: boolean;
  audioVolume: number;
  audioTheme: AudioThemeId;
  hudCollapsed: boolean;
  tourOpen: boolean;
  tourStep: number;
  cameraResetCounter: number;
  flyToCounter: number;

  catalogMeta: CatalogMeta | null;
  landmarks: LandmarkStar[];
  spacecraft: SpacecraftEntry[];
  orbitals: OrbitalCatalog | null;
  hrStars: HRStarSample[];

  // Act 01: Solar System, Real 2026 Orbitals & Three-Body Solar Epochs
  solarEra: SolarEra;
  solarYears: number;
  solarPhysicalScale: boolean;
  solarPlaying: boolean;
  solarSpeed: number;
  selectedSolarBody: string;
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
  sim: SimTelemetry;
  ensembleResult: StoneLeighEnsembleResult | null;
  ensembleRunning: boolean;

  // Act 04: Strong Force, The Droplet & Nuclear Pasta
  dropletView: "exterior" | "pasta";
  dropletBattleActive: boolean;
  pastaLogDensity: number;

  // Act 05: Dark Forest & Gaia Neighborhood
  radioYear: number;
  selectedLandmarkId: string;
  techDoublingYears: number;
  aliceAngleDeg: number;

  // Act 06: Relativistic Photoid & Time Dilation
  photoidMassExp: number;
  photoidSpeedNines: number;
  dilationRsRatio: number;

  // Act 07: Curvature, Warp Drive, GW & Cosmology 2026
  curvatureK: number;
  triangleScale: number;
  gwRipples: boolean;
  warpMode: boolean;
  warpBeta: number;
  cosmologyPreset: "lcdm" | "desi-2026" | "closed-recollapse";
  w0: number;
  wa: number;
  omegaM: number;
  omegaL: number;

  // Act 08: 4D Hyperslice & 2D Projection
  dimMode: "slice4d" | "flatten2d";
  sliceW: number;
  rotXW: number;
  rotYW: number;
  flattenProgress: number;

  // Act 09: Pocket Universes & Cosmic Mass Ledger
  pocketMassWithdrawnPct: number;
  wormholeThroat: number;

  // Act 10: Redemption of Time — 10D Calabi-Yau & Penrose CCC
  cccProgress: number;
  calabiYauAlpha: number;

  // Actions
  setLocale: (locale: Locale) => void;
  setDepth: (depth: DepthLevel) => void;
  setSpoilerTier: (tier: SpoilerTier) => void;
  setAct: (act: ActId) => void;
  stepAct: (delta: -1 | 1) => void;
  togglePresentationMode: () => void;
  toggleSagaMap: () => void;
  toggleAudio: () => void;
  setAudioVolume: (v: number) => void;
  setAudioTheme: (theme: AudioThemeId) => void;
  toggleHudCollapsed: () => void;
  startTour: () => void;
  closeTour: (markDone?: boolean) => void;
  setTourStep: (step: number) => void;
  requestCameraReset: () => void;
  requestFlyToSelected: () => void;
  setCatalogData: (
    meta: CatalogMeta,
    landmarks: LandmarkStar[],
    spacecraft: SpacecraftEntry[],
  ) => void;
  setOrbitals: (orbitals: OrbitalCatalog) => void;
  setHrStars: (hrStars: HRStarSample[]) => void;
  patch: (partial: Partial<ObservatoryState>) => void;
  pushSimState: (
    next: Omit<SimTelemetry, "energyHistory" | "poincarePoints">,
    poincare: PoincarePoint | null,
    resetHistory?: boolean,
  ) => void;
  setCosmologyPreset: (
    preset: "lcdm" | "desi-2026" | "closed-recollapse",
  ) => void;
}

function parseUrlDefaults(): Partial<ObservatoryState> {
  if (typeof window === "undefined") return {};
  const q = new URLSearchParams(window.location.search);
  const out: Partial<ObservatoryState> = {};
  const lang = q.get("lang");
  if (lang === "ru" || lang === "en" || lang === "zh-CN") out.locale = lang;
  const depth = q.get("depth");
  if (depth === "L1" || depth === "L2" || depth === "L3") out.depth = depth;
  const tier = q.get("story");
  if (
    tier === "cosmos" ||
    tier === "book1" ||
    tier === "trilogy" ||
    tier === "redemption"
  ) {
    out.spoilerTier = tier;
  }
  const act = q.get("act") as ActId | null;
  if (act && (ACT_ORDER as readonly string[]).includes(act)) out.act = act;
  const era = q.get("era");
  if (era === "real-2026" || era === "crisis-deterrence" || era === "bunker-era") {
    out.solarEra = era;
  }
  const preset = q.get("preset") as TriplePresetId | null;
  if (
    preset &&
    ["chaotic", "alpha-centauri", "figure-eight", "lagrange", "butterfly"].includes(
      preset,
    )
  ) {
    out.triplePreset = preset;
  }
  const intg = q.get("int");
  if (intg === "yoshida4" || intg === "rk4") out.integrator = intg;

  if (q.has("dv")) {
    const dv = Number(q.get("dv"));
    if (Number.isFinite(dv) && dv >= 0 && dv <= 0.2) out.perturbationVx = dv;
  }
  if (q.has("radio")) {
    const radio = Number(q.get("radio"));
    if (Number.isFinite(radio) && radio >= 1936 && radio <= 2100) {
      out.radioYear = Math.round(radio);
    }
  }
  if (q.get("pasta") === "1") out.dropletView = "pasta";
  if (q.get("warp") === "1") out.warpMode = true;
  if (q.get("dim") === "flatten2d") out.dimMode = "flatten2d";
  const cosmo = q.get("cosmo");
  if (cosmo === "lcdm" || cosmo === "desi-2026" || cosmo === "closed-recollapse") {
    out.cosmologyPreset = cosmo;
  }
  if (q.has("k")) {
    const k = Number(q.get("k"));
    if (Number.isFinite(k) && k >= -1 && k <= 1) out.curvatureK = k;
  }
  if (q.has("wd")) {
    const wd = Number(q.get("wd"));
    if (Number.isFinite(wd) && wd >= 0 && wd <= 44)
      out.pocketMassWithdrawnPct = Math.round(wd);
  }
  if (q.has("ccc")) {
    const ccc = Number(q.get("ccc"));
    if (Number.isFinite(ccc) && ccc >= 0 && ccc <= 1) out.cccProgress = ccc;
  }
  return out;
}

export function serializeObservatoryQuery(state: ObservatoryState): string {
  const q = new URLSearchParams();
  q.set("lang", state.locale);
  q.set("act", state.act);
  q.set("depth", state.depth);
  if (state.spoilerTier !== "redemption") q.set("story", state.spoilerTier);
  if (state.act === "red-coast" && state.solarEra !== "real-2026") {
    q.set("era", state.solarEra);
  }
  if (state.act === "three-suns" || state.act === "surface-sky") {
    q.set("preset", state.triplePreset);
    if (state.integrator !== "yoshida4") q.set("int", state.integrator);
    if (state.perturbationVx > 0) q.set("dv", String(state.perturbationVx));
  }
  if (state.act === "dark-forest" && state.radioYear !== 2026) {
    q.set("radio", String(state.radioYear));
  }
  if (state.act === "droplet-qcd" && state.dropletView === "pasta") {
    q.set("pasta", "1");
  }
  if (state.act === "geometry-cosmos") {
    if (state.warpMode) q.set("warp", "1");
    if (Math.abs(state.curvatureK - 1) > 0.01) q.set("k", state.curvatureK.toFixed(2));
    if (state.cosmologyPreset !== "desi-2026") q.set("cosmo", state.cosmologyPreset);
  }
  if (state.act === "dimensions" && state.dimMode === "flatten2d") {
    q.set("dim", "flatten2d");
  }
  if (state.act === "pocket-universe" && state.pocketMassWithdrawnPct !== 14) {
    q.set("wd", String(state.pocketMassWithdrawnPct));
  }
  if (state.act === "redemption-time" && Math.abs(state.cccProgress - 0.32) > 0.01) {
    q.set("ccc", state.cccProgress.toFixed(2));
  }
  return q.toString();
}

const urlInit = parseUrlDefaults();
const initPreset: TriplePresetId = urlInit.triplePreset ?? "chaotic";
const initDv = urlInit.perturbationVx ?? 0;
const initialBodies = createTriplePreset(initPreset, 0);
const initialGhostBodies = initDv > 0 ? createTriplePreset(initPreset, initDv) : null;
const initialSoftSq = presetSofteningSq(initPreset);
const initialDiag = diagnostics3D(initialBodies, initialSoftSq);
const initCosmoPreset = urlInit.cosmologyPreset ?? "desi-2026";
const isMobileInitial =
  typeof window !== "undefined" ? window.innerWidth < 768 : false;
const storedVol = Number(safeGetStorage(AUDIO_VOL_KEY));
const initialAudioVol =
  Number.isFinite(storedVol) && storedVol >= 0 && storedVol <= 1 ? storedVol : 0.72;
const shouldAutoOpenTour =
  typeof window !== "undefined" &&
  window.location.search === "" &&
  safeGetStorage(TOUR_STORAGE_KEY) !== "1";

export const useObservatoryStore = create<ObservatoryState>((set, get) => ({
  locale: urlInit.locale ?? "ru",
  depth: urlInit.depth ?? "L1",
  spoilerTier: urlInit.spoilerTier ?? "redemption",
  act: urlInit.act ?? "red-coast",
  presentationMode: false,
  sagaMapOpen: false,
  audioEnabled: false,
  audioVolume: initialAudioVol,
  audioTheme: "auto",
  hudCollapsed: isMobileInitial,
  tourOpen: shouldAutoOpenTour,
  tourStep: 0,
  cameraResetCounter: 0,
  flyToCounter: 0,

  catalogMeta: null,
  landmarks: [],
  spacecraft: [],
  orbitals: null,
  hrStars: [],

  solarEra: urlInit.solarEra ?? "real-2026",
  solarYears: 26.952,
  solarPhysicalScale: false,
  solarPlaying: true,
  solarSpeed: 0.15,
  selectedSolarBody: "earth",
  lightPulseActive: false,
  lightPulseHours: 0.0,

  triplePreset: initPreset,
  integrator: urlInit.integrator ?? "yoshida4",
  triplePlaying: true,
  tripleSpeed: 1.0,
  perturbationVx: initDv,
  showPotentialGrid: true,
  showVectors: false,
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
  },
  ensembleResult: null,
  ensembleRunning: false,

  dropletView: urlInit.dropletView ?? "exterior",
  dropletBattleActive: true,
  pastaLogDensity: 13.75,

  radioYear: urlInit.radioYear ?? 2026,
  selectedLandmarkId: "alpha-cen-a",
  techDoublingYears: 25,
  aliceAngleDeg: 45,

  photoidMassExp: 18,
  photoidSpeedNines: 10,
  dilationRsRatio: 0.35,

  curvatureK: urlInit.curvatureK ?? 1.0,
  triangleScale: 0.85,
  gwRipples: false,
  warpMode: urlInit.warpMode ?? false,
  warpBeta: 0.65,
  cosmologyPreset: initCosmoPreset,
  ...COSMOLOGY_PRESETS[initCosmoPreset],

  dimMode: urlInit.dimMode ?? "slice4d",
  sliceW: 0.0,
  rotXW: 0.55,
  rotYW: 0.35,
  flattenProgress: 0.0,

  pocketMassWithdrawnPct: urlInit.pocketMassWithdrawnPct ?? 14,
  wormholeThroat: 0.55,

  cccProgress: urlInit.cccProgress ?? 0.32,
  calabiYauAlpha: 0.55,

  setLocale: (locale) => set({ locale }),
  setDepth: (depth) => set({ depth }),
  setSpoilerTier: (spoilerTier) => set({ spoilerTier }),
  setAct: (act) => set({ act, sagaMapOpen: false }),
  stepAct: (delta) => {
    const idx = ACT_ORDER.indexOf(get().act);
    const nextIdx = Math.max(0, Math.min(ACT_ORDER.length - 1, idx + delta));
    set({ act: ACT_ORDER[nextIdx], sagaMapOpen: false });
  },
  togglePresentationMode: () =>
    set((s) => ({ presentationMode: !s.presentationMode, sagaMapOpen: false })),
  toggleSagaMap: () => set((s) => ({ sagaMapOpen: !s.sagaMapOpen })),
  toggleAudio: () => set((s) => ({ audioEnabled: !s.audioEnabled })),
  setAudioVolume: (v) => {
    const clamped = Math.max(0, Math.min(1, v));
    safeSetStorage(AUDIO_VOL_KEY, clamped.toFixed(2));
    set({ audioVolume: clamped });
  },
  setAudioTheme: (audioTheme) => set({ audioTheme }),
  toggleHudCollapsed: () => set((s) => ({ hudCollapsed: !s.hudCollapsed })),
  startTour: () => set({ tourOpen: true, tourStep: 0 }),
  closeTour: (markDone = true) => {
    if (markDone) safeSetStorage(TOUR_STORAGE_KEY, "1");
    set({ tourOpen: false });
  },
  setTourStep: (step) => set({ tourStep: Math.max(0, Math.min(3, step)) }),
  requestCameraReset: () =>
    set((s) => ({ cameraResetCounter: s.cameraResetCounter + 1 })),
  requestFlyToSelected: () =>
    set((s) => ({ flyToCounter: s.flyToCounter + 1 })),
  setCatalogData: (catalogMeta, landmarks, spacecraft) =>
    set({ catalogMeta, landmarks, spacecraft }),
  setOrbitals: (orbitals) => set({ orbitals }),
  setHrStars: (hrStars) => set({ hrStars }),
  patch: (partial) => set(partial),
  pushSimState: (next, poincare, resetHistory = false) =>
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
      return {
        sim: {
          ...next,
          energyHistory,
          poincarePoints,
        },
      };
    }),
  setCosmologyPreset: (cosmologyPreset) =>
    set({
      cosmologyPreset,
      ...COSMOLOGY_PRESETS[cosmologyPreset],
    }),
}));
