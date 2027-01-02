import { create } from "zustand";
import { SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import type { OrbitalElement } from "../domain/kepler";
import {
  computeMontgomeryShapePoint,
  computeSurfaceSky,
  createTriplePreset,
  diagnostics3D,
  presetModelAuPerUnit,
  presetSofteningSq,
  type TriplePresetId,
} from "../domain/nbody3d";
import { COSMOLOGY_PRESETS } from "../domain/frontier";
import { PHOTOID_CANONICAL_STRIKE } from "../domain/sagaPhysics";
import {
  DEFAULT_STAR_SYSTEM_ID,
  getStarSystemPreset,
} from "../data/starSystems";
import type { ActId } from "../content/actTypes";
import {
  ACT_ORDER,
  DEFAULT_COSMIC_MEMORY,
  DEFAULT_OBSERVATORY_PARAMS,
  type CosmicMemory,
  type DropletScenario,
  type LandmarkStar,
  type ObservatoryState,
} from "./observatoryTypes";
import {
  clearCosmicMemoryStorage,
  readCosmicMemoryStorage,
  readInitialObservatoryStorage,
  writeAudioThemeStorage,
  writeAudioVolumeStorage,
  writeCosmicMemoryStorage,
  writePerformanceModeStorage,
  writeStereoDepthScaleStorage,
  writeStereoIpdStorage,
  writeTourDoneStorage,
} from "./observatoryStorage";
import { parseObservatoryQuery } from "./observatoryUrlCodec";
import { clampParam } from "../data/param-schema.v1";

export {
  ACT10_VIEW_IDS,
  ACT_ORDER,
  AUDIO_THEME_IDS,
  COSMOLOGY_PRESET_IDS,
  DEFAULT_COSMIC_MEMORY,
  DEFAULT_OBSERVATORY_PARAMS,
  DEPTH_LEVELS,
  DIM_OBJECT_IDS,
  GEOMETRY_PROBE_IDS,
  LOCALES,
  PERFORMANCE_MODES,
  SOLAR_ERA_IDS,
  SPOILER_TIERS,
  WORMHOLE_VIEW_IDS,
  type Act10ViewId,
  type AudioThemeId,
  type CatalogMeta,
  type CosmicMemory,
  type CosmologyPresetId,
  type DepthLevel,
  type DimObjectId,
  type GeometryProbeId,
  type HRStarSample,
  type LabTabId,
  type LandmarkStar,
  type Locale,
  type ObservatoryState,
  type OrbitalCatalog,
  type PerformanceMode,
  type SolarEra,
  type SolarFramePreset,
  type SpacecraftEntry,
  type SpoilerTier,
  type StereoMode,
  type SurfaceAimTarget,
  type WormholeViewId,
} from "./observatoryTypes";
export type { ActId, OrbitalElement };
export {
  COSMIC_MEMORY_STORAGE_KEY,
  clearCosmicMemoryStorage,
  readCosmicMemoryStorage,
  writeCosmicMemoryStorage,
} from "./observatoryStorage";
export {
  parseObservatoryQuery,
  serializeObservatoryQuery,
} from "./observatoryUrlCodec";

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
const initialStorage = readInitialObservatoryStorage();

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
  clarityTimeSec: urlInit.clarityTimeSec ?? null,
  clarityReplayCounter: 0,
  presentationCaptions: false,
  characterShortcutsEnabled: true,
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
  audioVolume: initialStorage.audioVolume,
  audioTheme: initialStorage.audioTheme,
  stereoMode: urlInit.stereoMode ?? DEFAULT_OBSERVATORY_PARAMS.stereoMode,
  stereoIpdMm: initialStorage.stereoIpdMm,
  stereoDepthScale: initialStorage.stereoDepthScale,
  performanceMode: urlInit.performanceMode ?? initialStorage.performanceMode,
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
  sceneLoading: false,
  cameraResetCounter: 0,
  cameraZoomDelta: 0,
  cameraZoomCounter: 0,
  flyToCounter: 0,

  catalogMeta: null,
  landmarks: [],
  spacecraft: [],
  orbitals: null,
  canonicalOrbitalStations: [],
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
  showPotentialGrid: true,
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

  dimMode: urlInit.dimMode ?? "flatten2d",
  dimObject: urlInit.dimObject ?? "vault4d",
  dimPlaying: true,
  dimIsoclinic: urlInit.dimObject === "hopf",
  sliceW: 0.0,
  rotXW: 0.55,
  rotYW: 0.35,
  rotZW: 0.35,
  dimSliceStats: null,
  flattenProgress: urlInit.flattenProgress ?? 0.44,
  flattenAnimating: false,

  pocketMassWithdrawnPct:
    urlInit.pocketMassWithdrawnPct ??
    DEFAULT_OBSERVATORY_PARAMS.pocketMassWithdrawnPct,
  wormholeThroat: 0.55,
  wormholeView: urlInit.wormholeView ?? "portal3d",

  cccProgress: urlInit.cccProgress ?? DEFAULT_OBSERVATORY_PARAMS.cccProgress,
  calabiYauAlpha: 0.55,
  act10View: urlInit.act10View ?? "ccc-aeons",

  setLocale: (locale) => set({ locale }),
  setDepth: (depth) => set({ depth }),
  setSpoilerTier: (spoilerTier) => set({ spoilerTier }),
  setAct: (act) =>
    set((s) => ({
      act,
      clarityTimeSec: null,
      clarityReplayCounter: 0,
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
      clarityTimeSec: null,
      clarityReplayCounter: 0,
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
  toggleCharacterShortcuts: () =>
    set((s) => ({ characterShortcutsEnabled: !s.characterShortcutsEnabled })),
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
        const canonicalStations = s.canonicalOrbitalStations.length
          ? s.canonicalOrbitalStations
          : s.orbitals?.stations ?? [];
        if (s.customOrbitals.length === 0) next.canonicalOrbitalStations = canonicalStations;
        next.customOrbitals = imp.orbitals;
        if (s.orbitals) {
          const importedIds = new Set(imp.orbitals.map((o) => o.id));
          next.orbitals = {
            ...s.orbitals,
            stations: [...canonicalStations.filter((station) => !importedIds.has(station.id)), ...imp.orbitals],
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
      orbitals: s.orbitals
        ? { ...s.orbitals, stations: s.canonicalOrbitalStations.length ? s.canonicalOrbitalStations : s.orbitals.stations.filter((station) => !s.customOrbitals.some((custom) => custom.id === station.id)) }
        : s.orbitals,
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
    const clamped = clampParam("audioVolume", v);
    if (get().testMode) return;
    writeAudioVolumeStorage(clamped);
    set({ audioVolume: clamped });
  },
  setAudioTheme: (audioTheme) => {
    if (get().testMode) return;
    writeAudioThemeStorage(audioTheme);
    set({ audioTheme });
  },
  setStereoMode: (stereoMode) =>
    set((s) => ({
      stereoMode,
      hudCollapsed: stereoMode === "sbs" ? true : s.hudCollapsed,
      tomokoOpen: stereoMode === "sbs" ? false : s.tomokoOpen,
    })),
  setStereoIpdMm: (mm) => {
    const clamped = Math.round(clampParam("stereoIpdMm", mm));
    if (get().testMode) return;
    writeStereoIpdStorage(clamped);
    set({ stereoIpdMm: clamped });
  },
  setStereoDepthScale: (scale) => {
    const clamped = Number(clampParam("stereoDepthScale", scale).toFixed(2));
    if (get().testMode) return;
    writeStereoDepthScaleStorage(clamped);
    set({ stereoDepthScale: clamped });
  },
  setPerformanceMode: (performanceMode) => {
    if (get().testMode) return;
    writePerformanceModeStorage(performanceMode);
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
    if (markDone && !get().testMode) writeTourDoneStorage();
    set({ tourOpen: false });
  },
  setTourStep: (step) => set({ tourStep: Math.round(clampParam("tourStep", step)) }),
  requestCameraReset: () =>
    set((s) => ({
      cameraResetCounter: s.cameraResetCounter + 1,
      solarFramePreset: null,
    })),
  requestCameraZoom: (delta) =>
    set((s) => ({
      cameraZoomDelta: clampParam("cameraZoomDelta", delta),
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
  replayClarityCycle: () =>
    set((s) => ({ clarityTimeSec: null, clarityReplayCounter: s.clarityReplayCounter + 1 })),
  setCatalogData: (catalogMeta, landmarks, spacecraft) =>
    set({ catalogMeta, landmarks, canonicalLandmarks: landmarks, spacecraft }),
  setOrbitals: (orbitals) => set((s) => ({ orbitals, canonicalOrbitalStations: s.customOrbitals.length === 0 ? orbitals.stations : s.canonicalOrbitalStations })),
  setHrStars: (hrStars) => set({ hrStars }),
  setSolarTimeline: (years, nextEra, fallbackBody) =>
    set((s) => {
      const clamped = clampParam("solarYears", years);
      const era = nextEra ?? s.solarEra;
      return {
        solarYears: clamped,
        solarYearsRev: s.solarYearsRev + 1,
        solarEra: era,
        ...(fallbackBody ? { selectedSolarBody: fallbackBody, solarFramePreset: null } : {}),
      };
    }),
  patch: (partial) => set((s) => {
    const safe: Partial<ObservatoryState> = { ...partial };
    const mutable = safe as Record<keyof ObservatoryState, unknown>;
    for (const key of Object.keys(safe) as Array<keyof ObservatoryState>) {
      const value = safe[key];
      if (typeof value === "number") mutable[key] = clampParam(key, value as never);
    }
    return safe.solarYears !== undefined ? { ...safe, solarYearsRev: s.solarYearsRev + 1 } : safe;
  }),
  selectTriplePreset: (presetId) => set({ triplePreset: presetId as ObservatoryState["triplePreset"], perturbationVx: 0 }),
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
