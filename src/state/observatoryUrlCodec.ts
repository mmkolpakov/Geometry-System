import { SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import { INTEGRATOR_IDS, TRIPLE_PRESET_IDS } from "../domain/nbody3d";
import {
  BUILTIN_STAR_SYSTEM_PRESETS,
  DEFAULT_STAR_SYSTEM_ID,
  hasBuiltinStarSystemPreset,
} from "../data/starSystems";
import {
  ACT_ORDER,
  COSMOLOGY_PRESET_IDS,
  DEFAULT_OBSERVATORY_PARAMS,
  DEPTH_LEVELS,
  GEOMETRY_PROBE_IDS,
  LOCALES,
  PERFORMANCE_MODES,
  SOLAR_ERA_IDS,
  SPOILER_TIERS,
  type ObservatoryState,
} from "./observatoryTypes";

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
    out.clarityTimeSec = parseFiniteParam(q, "clarityTimeSec", 0, 5);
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
    if (era !== "real-2026") {
      out.flyToCounter = 1;
    }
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
  else if (q.get("phys") === "0") out.solarPhysicalScale = false;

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

  const radio = parseFiniteParam(q, "radio", 1900, 2210);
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

  // Render governor override: `?perf=auto|quality|eco` and `?fps=1`
  const perf = q.get("perf");
  if (isOneOf(perf, PERFORMANCE_MODES)) out.performanceMode = perf;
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
  const nines = parseFiniteParam(q, "nines", 1, 16);
  if (nines !== null) out.photoidSpeedNines = Math.round(nines);
  const rs = parseFiniteParam(q, "rs", 0, 0.98);
  if (rs !== null) out.dilationRsRatio = rs;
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
  if (state.act === "droplet-qcd") {
    if (state.dropletView === "pasta") q.set("pasta", "1");
    if (state.dropletScenario !== "battle") {
      q.set("scenario", state.dropletScenario);
    }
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
  if (state.act === "surface-sky" && state.surfaceAimTarget) {
    q.set("aim", state.surfaceAimTarget);
  }
  if (state.act === "dimensions") {
    if (state.dimMode !== DEFAULT_OBSERVATORY_PARAMS.dimMode) {
      q.set("dim", state.dimMode);
    }
    if (state.dimObject !== "vault4d") {
      q.set("dimObj", state.dimObject);
    }
    if (state.dimMode === "flatten2d" && !state.flattenAnimating) {
      q.set("flatten", String(state.flattenProgress));
    }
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
