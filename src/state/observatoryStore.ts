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
} from "../domain/nbody3d";
import { COSMOLOGY_PRESETS } from "../domain/frontier";

export type Locale = "ru" | "en" | "zh-CN";
export type DepthLevel = "L1" | "L2" | "L3";
export type SpoilerTier = "cosmos" | "book1" | "trilogy";
export type ActId =
  | "red-coast"
  | "three-suns"
  | "surface-sky"
  | "dark-forest"
  | "geometry-cosmos"
  | "dimensions";

export const ACT_ORDER: readonly ActId[] = [
  "red-coast",
  "three-suns",
  "surface-sky",
  "dark-forest",
  "geometry-cosmos",
  "dimensions",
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
  // Global observatory controls
  locale: Locale;
  depth: DepthLevel;
  spoilerTier: SpoilerTier;
  act: ActId;
  presentationMode: boolean;
  audioEnabled: boolean;
  hudCollapsed: boolean;
  cameraResetCounter: number;

  // Real astronomical catalog data (loaded once from public/data/)
  catalogMeta: CatalogMeta | null;
  landmarks: LandmarkStar[];
  spacecraft: SpacecraftEntry[];

  // Act 1: Solar System & Red Coast
  solarYears: number; // Julian years since J2000 (26.952 ≈ 2026-12-14)
  solarPhysicalScale: boolean;
  solarPlaying: boolean;
  solarSpeed: number; // years per second
  selectedSolarBody: string;
  lightPulseActive: boolean;
  lightPulseHours: number; // 0 .. 26 light-hours

  // Act 2 & 3: Three Suns & Planetary Surface Sky
  triplePreset: TriplePresetId;
  integrator: IntegratorId;
  triplePlaying: boolean;
  tripleSpeed: number;
  perturbationVx: number; // 0 = off, >0 = twin ghost trajectory
  showPotentialGrid: boolean;
  showVectors: boolean;
  sim: SimTelemetry;
  ensembleResult: StoneLeighEnsembleResult | null;
  ensembleRunning: boolean;

  // Act 4: Dark Forest & Gaia Neighborhood
  radioYear: number; // 1936 .. 2120
  selectedLandmarkId: string;
  techDoublingYears: number;
  aliceAngleDeg: number;

  // Act 5: Curvature, Gravitational Waves & Cosmology 2026
  curvatureK: number; // -1 .. +1
  triangleScale: number; // 0.2 .. 1.0
  gwRipples: boolean;
  cosmologyPreset: "lcdm" | "desi-2026" | "closed-recollapse";
  w0: number;
  wa: number;
  omegaM: number;
  omegaL: number;

  // Act 6: 4D Hyperslice & 2D Projection
  dimMode: "slice4d" | "flatten2d";
  sliceW: number; // -1.1 .. +1.1
  rotXW: number;
  rotYW: number;
  flattenProgress: number; // 0 .. 1

  // Actions
  setLocale: (locale: Locale) => void;
  setDepth: (depth: DepthLevel) => void;
  setSpoilerTier: (tier: SpoilerTier) => void;
  setAct: (act: ActId) => void;
  stepAct: (delta: -1 | 1) => void;
  togglePresentationMode: () => void;
  toggleAudio: () => void;
  toggleHudCollapsed: () => void;
  requestCameraReset: () => void;
  setCatalogData: (
    meta: CatalogMeta,
    landmarks: LandmarkStar[],
    spacecraft: SpacecraftEntry[],
  ) => void;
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

const initialBodies = createTriplePreset("chaotic", 0);
const initialDiag = diagnostics3D(initialBodies);

function parseUrlDefaults(): Partial<ObservatoryState> {
  if (typeof window === "undefined") return {};
  const q = new URLSearchParams(window.location.search);
  const out: Partial<ObservatoryState> = {};
  const lang = q.get("lang");
  if (lang === "ru" || lang === "en" || lang === "zh-CN") out.locale = lang;
  const depth = q.get("depth");
  if (depth === "L1" || depth === "L2" || depth === "L3") out.depth = depth;
  const tier = q.get("story");
  if (tier === "cosmos" || tier === "book1" || tier === "trilogy")
    out.spoilerTier = tier;
  const act = q.get("act") as ActId | null;
  if (act && (ACT_ORDER as readonly string[]).includes(act)) out.act = act;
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
  const dv = Number(q.get("dv"));
  if (Number.isFinite(dv) && dv >= 0 && dv <= 0.2) out.perturbationVx = dv;
  const radio = Number(q.get("radio"));
  if (Number.isFinite(radio) && radio >= 1936 && radio <= 2120)
    out.radioYear = Math.round(radio);
  return out;
}

export function serializeObservatoryQuery(state: ObservatoryState): string {
  const q = new URLSearchParams();
  q.set("lang", state.locale);
  q.set("act", state.act);
  q.set("depth", state.depth);
  if (state.spoilerTier !== "trilogy") q.set("story", state.spoilerTier);
  if (state.act === "three-suns" || state.act === "surface-sky") {
    q.set("preset", state.triplePreset);
    if (state.integrator !== "yoshida4") q.set("int", state.integrator);
    if (state.perturbationVx > 0) q.set("dv", String(state.perturbationVx));
  }
  if (state.act === "dark-forest" && state.radioYear !== 2026) {
    q.set("radio", String(state.radioYear));
  }
  return q.toString();
}

const urlInit = parseUrlDefaults();

export const useObservatoryStore = create<ObservatoryState>((set, get) => ({
  locale: urlInit.locale ?? "ru",
  depth: urlInit.depth ?? "L1",
  spoilerTier: urlInit.spoilerTier ?? "trilogy",
  act: urlInit.act ?? "red-coast",
  presentationMode: false,
  audioEnabled: false,
  hudCollapsed: false,
  cameraResetCounter: 0,

  catalogMeta: null,
  landmarks: [],
  spacecraft: [],

  solarYears: 26.952, // 2026-12-14
  solarPhysicalScale: false,
  solarPlaying: true,
  solarSpeed: 0.15,
  selectedSolarBody: "earth",
  lightPulseActive: true,
  lightPulseHours: 0.14,

  triplePreset: urlInit.triplePreset ?? "chaotic",
  integrator: urlInit.integrator ?? "yoshida4",
  triplePlaying: true,
  tripleSpeed: 1.0,
  perturbationVx: urlInit.perturbationVx ?? 0,
  showPotentialGrid: true,
  showVectors: false,
  sim: {
    time: 0,
    bodies: initialBodies,
    ghostBodies: null,
    diagnostics: initialDiag,
    initialEnergy: initialDiag.energy,
    energyDrift: 0,
    angularDrift: 0,
    twinRms: 0,
    lyapunovEst: 0,
    sky: computeSurfaceSky(initialBodies, 0),
    energyHistory: [{ t: 0, logDrift: -12 }],
    poincarePoints: [],
  },
  ensembleResult: null,
  ensembleRunning: false,

  radioYear: urlInit.radioYear ?? 2026,
  selectedLandmarkId: "alpha-cen-a",
  techDoublingYears: 25,
  aliceAngleDeg: 45,

  curvatureK: 1.0,
  triangleScale: 0.85,
  gwRipples: false,
  cosmologyPreset: "desi-2026",
  ...COSMOLOGY_PRESETS["desi-2026"],

  dimMode: "slice4d",
  sliceW: 0.0,
  rotXW: 0.55,
  rotYW: 0.35,
  flattenProgress: 0.0,

  setLocale: (locale) => set({ locale }),
  setDepth: (depth) => set({ depth }),
  setSpoilerTier: (spoilerTier) => set({ spoilerTier }),
  setAct: (act) => set({ act }),
  stepAct: (delta) => {
    const idx = ACT_ORDER.indexOf(get().act);
    const nextIdx = Math.max(0, Math.min(ACT_ORDER.length - 1, idx + delta));
    set({ act: ACT_ORDER[nextIdx] });
  },
  togglePresentationMode: () =>
    set((s) => ({ presentationMode: !s.presentationMode })),
  toggleAudio: () => set((s) => ({ audioEnabled: !s.audioEnabled })),
  toggleHudCollapsed: () => set((s) => ({ hudCollapsed: !s.hudCollapsed })),
  requestCameraReset: () =>
    set((s) => ({ cameraResetCounter: s.cameraResetCounter + 1 })),
  setCatalogData: (catalogMeta, landmarks, spacecraft) =>
    set({ catalogMeta, landmarks, spacecraft }),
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
