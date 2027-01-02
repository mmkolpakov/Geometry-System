import * as fc from "fast-check";
import { beforeEach, describe, expect, it } from "vitest";
import {
  ACT10_VIEW_IDS,
  COSMOLOGY_PRESET_IDS,
  DEPTH_LEVELS,
  GEOMETRY_PROBE_IDS,
  LOCALES,
  SPOILER_TIERS,
  SOLAR_ERA_IDS,
  useObservatoryStore,
  parseObservatoryQuery,
  serializeObservatoryQuery,
  type OrbitalCatalog,
} from "./observatoryStore";
import { INTEGRATOR_IDS, TRIPLE_PRESET_IDS } from "../domain/nbody3d";
import { UI_STRINGS } from "../content/uiStrings";
import type { ObservatoryState } from "./observatoryTypes";
import {
  getLiveConsequence,
  resetLiveConsequenceForTests,
} from "./liveConsequence";
import { syncRedCoastConsequence } from "./consequences/redCoast";
import { syncThreeSunsConsequence } from "./consequences/threeSuns";
import { syncSurfaceSkyConsequence } from "./consequences/surfaceSky";
import { syncDropletConsequence } from "./consequences/droplet";
import { syncDarkForestConsequence } from "./consequences/darkForest";
import { syncPhotoidConsequence } from "./consequences/photoid";
import { syncGeometryCosmosConsequence } from "./consequences/geometryCosmos";
import { syncDimensionsConsequence } from "./consequences/dimensions";
import { syncPocketConsequence } from "./consequences/pocket";
import { syncRedemptionConsequence } from "./consequences/redemption";

const stateSources: Record<string, string> = import.meta.glob("./**/*.ts", {
  eager: true,
  query: "?raw",
  import: "default",
});
const consequenceSources: Record<string, string> = import.meta.glob("./consequences/*.ts", {
  eager: true,
  query: "?raw",
  import: "default",
});
const localeJsonSources: Record<string, string> = import.meta.glob("../content/locales/*.json", {
  eager: true,
  query: "?raw",
  import: "default",
});
const localeTsSources: Record<string, string> = import.meta.glob("../content/locales/*.ts", {
  eager: true,
  query: "?raw",
  import: "default",
});
const paramSchemaSources: Record<string, string> = import.meta.glob("../data/param-schema.v1.ts", {
  eager: true,
  query: "?raw",
  import: "default",
});
const visualManifestSources: Record<string, string> = import.meta.glob("../../scripts/visual-matrix.manifest.mjs", {
  eager: true,
  query: "?raw",
  import: "default",
});
const initialState = useObservatoryStore.getState();

function productionTsLines(sources: Record<string, string>): number {
  return Object.entries(sources)
    .filter(([path]) => path.endsWith(".ts") && !path.endsWith(".test.ts"))
    .reduce((total, [, source]) => total + source.split(/\r?\n/).length, 0);
}

function leafKeys(value: unknown, prefix = ""): string[] {
  if (typeof value === "string") return [prefix];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => leafKeys(item, `${prefix}.${index}`));
  }
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, item]) =>
      leafKeys(item, prefix ? `${prefix}.${key}` : key),
    );
  }
  return [prefix];
}

function expectNonEmptyStringLeaves(value: unknown, path = "root"): void {
  if (typeof value === "string") {
    expect(value.trim().length, path).toBeGreaterThan(0);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => expectNonEmptyStringLeaves(item, `${path}.${index}`));
    return;
  }
  if (value && typeof value === "object") {
    Object.entries(value).forEach(([key, item]) =>
      expectNonEmptyStringLeaves(item, `${path}.${key}`),
    );
    return;
  }
  expect(typeof value, path).toBe("string");
}

function stateWith(slice: Partial<ObservatoryState>): ObservatoryState {
  return { ...initialState, ...slice };
}

function parseState(query: string): Partial<ObservatoryState> {
  return parseObservatoryQuery(query ? `?${query}` : "");
}

describe("S1 frozen ParamSchema and data-assets oracle", () => {
  beforeEach(() => {
    useObservatoryStore.setState(initialState);
  });

  it("requires one declarative PARAM_SCHEMA source", () => {
    const schemaSources = Object.values(paramSchemaSources);
    expect(schemaSources.length).toBe(1);
    expect(schemaSources[0]).toMatch(/PARAM_SCHEMA/);
  });

  it("round-trips every supported URL slice by property-based generation", () => {
    const number01 = fc.constantFrom(0, 0.25, 0.5, 0.75, 1);
    const slices = fc.oneof(
      fc.record({
        locale: fc.constantFrom(...LOCALES),
        depth: fc.constantFrom(...DEPTH_LEVELS),
        spoilerTier: fc.constantFrom(...SPOILER_TIERS),
        act: fc.constant("red-coast" as const),
        solarEra: fc.constantFrom(...SOLAR_ERA_IDS),
        activeStarSystemId: fc.constantFrom("solar-j2000", "trappist-1", "alpha-cen-ab"),
        solarPhysicalScale: fc.boolean(),
      }),
      fc.record({
        locale: fc.constantFrom(...LOCALES),
        depth: fc.constantFrom(...DEPTH_LEVELS),
        spoilerTier: fc.constantFrom(...SPOILER_TIERS),
        act: fc.constantFrom("three-suns" as const, "surface-sky" as const),
        triplePreset: fc.constantFrom(...TRIPLE_PRESET_IDS),
        integrator: fc.constantFrom(...INTEGRATOR_IDS),
        perturbationVx: fc.constantFrom(0, 0.01, 0.05, 0.2),
        surfaceAimTarget: fc.constantFrom("ziggurat" as const, "sun-0" as const, "sun-2" as const),
      }),
      fc.record({
        locale: fc.constantFrom(...LOCALES),
        depth: fc.constantFrom(...DEPTH_LEVELS),
        spoilerTier: fc.constantFrom(...SPOILER_TIERS),
        act: fc.constant("droplet-qcd" as const),
        dropletView: fc.constantFrom("exterior" as const, "pasta" as const),
        dropletScenario: fc.constantFrom("battle" as const, "swordholder" as const, "inspect" as const),
      }),
      fc.record({
        locale: fc.constantFrom(...LOCALES),
        depth: fc.constantFrom(...DEPTH_LEVELS),
        spoilerTier: fc.constantFrom(...SPOILER_TIERS),
        act: fc.constant("photoid-time" as const),
        photoidMode: fc.constantFrom("strike" as const, "dilation" as const),
      }),
      fc.record({
        locale: fc.constantFrom(...LOCALES),
        depth: fc.constantFrom(...DEPTH_LEVELS),
        spoilerTier: fc.constantFrom(...SPOILER_TIERS),
        act: fc.constant("geometry-cosmos" as const),
        curvatureK: fc.constantFrom(-0.75, 0, 0.5),
        geometryProbe: fc.constantFrom(...GEOMETRY_PROBE_IDS),
        gwRipples: fc.boolean(),
        warpMode: fc.boolean(),
        cosmologyPreset: fc.constantFrom(...COSMOLOGY_PRESET_IDS),
      }),
      fc.record({
        locale: fc.constantFrom(...LOCALES),
        depth: fc.constantFrom(...DEPTH_LEVELS),
        spoilerTier: fc.constantFrom(...SPOILER_TIERS),
        act: fc.constant("dimensions" as const),
        dimMode: fc.constantFrom("flatten2d" as const, "slice4d" as const),
        dimObject: fc.constantFrom("tesseract" as const, "cell24" as const, "hopf" as const),
        flattenProgress: number01,
      }),
      fc.record({
        locale: fc.constantFrom(...LOCALES),
        depth: fc.constantFrom(...DEPTH_LEVELS),
        spoilerTier: fc.constantFrom(...SPOILER_TIERS),
        act: fc.constant("pocket-universe" as const),
        pocketMassWithdrawnPct: fc.constantFrom(0, 14, 22, 44),
        wormholeView: fc.constantFrom("embedding" as const, "portal3d" as const),
      }),
      fc.record({
        locale: fc.constantFrom(...LOCALES),
        depth: fc.constantFrom(...DEPTH_LEVELS),
        spoilerTier: fc.constantFrom(...SPOILER_TIERS),
        act: fc.constant("redemption-time" as const),
        cccProgress: number01,
        act10View: fc.constantFrom(...ACT10_VIEW_IDS),
      }),
    );

    fc.assert(
      fc.property(slices, (slice) => {
        const state = stateWith(slice);
        const reparsed = { ...initialState, ...parseState(serializeObservatoryQuery(state)) };
        const fields = Object.keys(slice) as Array<keyof ObservatoryState>;
        for (const field of fields) expect(reparsed[field]).toEqual(state[field]);
      }),
      { numRuns: 80, seed: 20270102 },
    );
  });

  it("keeps testMode deep links read-only for user storage", () => {
    const saved = new Map<string, string>([
      ["ephemeris:audio:vol", "0.41"],
      ["ephemeris:cosmic-memory:v1", JSON.stringify({ version: 1, redCoastTransmitted: true })],
    ]);
    const fakeStorage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
      removeItem: (key: string) => saved.delete(key),
    };
    const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: fakeStorage });
    const before = [...saved.entries()];
    useObservatoryStore.getState().applyDeepLinkQuery("?testMode=1&clean=1&freeze=1");
    useObservatoryStore.getState().recordCosmicMemory({ redCoastTransmitted: false });
    expect([...saved.entries()]).toEqual(before);
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });

  it("maps every visual-matrix mode and overlay to observable state", () => {
    const requiredModes = [
      ["red-coast", "TRAPPIST-1"],
      ["red-coast", "zoom"],
      ["three-suns", "syzygy-chaos"],
      ["surface-sky", "aim-sun"],
      ["droplet-qcd", "battle"],
      ["droplet-qcd", "pasta"],
      ["dark-forest", "radio-2080"],
      ["photoid-time", "photoid-strike"],
      ["geometry-cosmos", "saddle"],
      ["geometry-cosmos", "gwRipples"],
      ["dimensions", "flatten2d"],
      ["pocket-universe", "portal3d"],
      ["pocket-universe", "flamm"],
      ["redemption-time", "ccc-aeons"],
    ] as const;
    const manifestSource = Object.values(visualManifestSources)[0] ?? "";
    const modeStateKeys = new Set<keyof ObservatoryState>([
      "activeStarSystemId",
      "solarFramePreset",
      "triplePreset",
      "surfaceAimTarget",
      "dropletScenario",
      "dropletView",
      "radioYear",
      "photoidMode",
      "geometryProbe",
      "gwRipples",
      "dimMode",
      "wormholeView",
      "act10View",
    ]);
    for (const [act, mode] of requiredModes) {
      expect(manifestSource).toContain(`"${mode}"`);
      const overview = parseObservatoryQuery(`?testMode=1&act=${act}&mode=overview`);
      const parsed = parseObservatoryQuery(`?testMode=1&act=${act}&mode=${encodeURIComponent(mode)}`);
      expect(parsed).not.toEqual(overview);
      expect(Object.keys(parsed).some((key) => modeStateKeys.has(key as keyof ObservatoryState))).toBe(true);
    }
    const hud = parseObservatoryQuery("?testMode=1&act=red-coast&overlay=hud");
    const labels = parseObservatoryQuery("?testMode=1&act=red-coast&overlay=labels&labels=1");
    expect(hud.hudCollapsed).toBe(false);
    expect(labels.presentationCaptions).toBe(true);
  });

  it("rejects non-finite numeric input and fully resets imported catalog state", () => {
    const numericPatch: Partial<ObservatoryState> = {
      solarYears: Number.NaN,
      solarSpeed: Number.POSITIVE_INFINITY,
      tripleSpeed: Number.NEGATIVE_INFINITY,
      perturbationVx: Number.NaN,
      surfaceFov: Number.POSITIVE_INFINITY,
      surfaceSkyAltOffsetDeg: Number.NaN,
      pastaLogDensity: Number.NEGATIVE_INFINITY,
      radioYear: Number.NaN,
      techDoublingYears: Number.POSITIVE_INFINITY,
      aliceAngleDeg: Number.NaN,
      photoidMassExp: Number.NEGATIVE_INFINITY,
      photoidSpeedNines: Number.NaN,
      dilationSpeedNines: Number.POSITIVE_INFINITY,
      dilationRsRatio: Number.NaN,
      curvatureK: Number.NEGATIVE_INFINITY,
      triangleScale: Number.NaN,
      warpBeta: Number.POSITIVE_INFINITY,
      w0: Number.NaN,
      wa: Number.NEGATIVE_INFINITY,
      omegaM: Number.POSITIVE_INFINITY,
      omegaL: Number.NaN,
      sliceW: Number.NEGATIVE_INFINITY,
      rotXW: Number.NaN,
      rotYW: Number.POSITIVE_INFINITY,
      rotZW: Number.NaN,
      flattenProgress: Number.NEGATIVE_INFINITY,
      pocketMassWithdrawnPct: Number.NaN,
      wormholeThroat: Number.POSITIVE_INFINITY,
      cccProgress: Number.NaN,
      calabiYauAlpha: Number.NEGATIVE_INFINITY,
    };
    expect(() => {
      const store = useObservatoryStore.getState();
      store.patch(numericPatch);
      store.setSolarTimeline(Number.NaN);
      store.setAudioVolume(Number.NaN);
      store.setStereoIpdMm(Number.POSITIVE_INFINITY);
      store.setStereoDepthScale(Number.NEGATIVE_INFINITY);
      store.setTourStep(Number.NaN);
      store.requestCameraZoom(Number.NaN);
    }).not.toThrow(RangeError);
    for (const [key, value] of Object.entries(useObservatoryStore.getState())) {
      if (typeof value === "number") expect(Number.isFinite(value), key).toBe(true);
    }
  });

  it("fully resets imported orbital stations while preserving built-in catalogs", () => {
    const canonicalStation = {
      id: "iss-canonical",
      name: "Canonical station",
      noradId: 0,
      epoch: "2027-01-02T00:00:00Z",
      meanMotion: 15,
      eccentricity: 0.001,
      inclinationDeg: 51.6,
      raanDeg: 0,
      argPericenterDeg: 0,
      meanAnomalyDeg: 0,
    };
    const importedOrbital = {
      id: "imported-station",
      name: "Imported station",
      noradId: 1,
      epoch: "2027-01-02T00:00:00Z",
      meanMotion: 15,
      eccentricity: 0.001,
      inclinationDeg: 51.6,
      raanDeg: 0,
      argPericenterDeg: 0,
      meanAnomalyDeg: 0,
    };
    const catalog: OrbitalCatalog = {
      generatedAt: "2027-01-02",
      epoch: "2027-01-02",
      sources: { gp: "test", ephemeris: "test" },
      stations: [canonicalStation],
      glonass: [],
      starlinkTotalCount: 1,
      starlinkSample: [],
      pluto: {
        id: "pluto",
        command: "test",
        epoch: "2027-01-02",
        name: { ru: "Плутон", en: "Pluto", "zh-CN": "冥王星" },
        positionAu: { x: 0, y: 0, z: 0 },
        velocityAuDay: { x: 0, y: 0, z: 0 },
        distanceAu: 39,
      },
      deepSpace: [],
    };
    const catalogMeta = {
      generatedAt: "2027-01-02",
      starCatalogSource: "test",
      starCount: 1,
      nearbyStarsUnder130Ly: 1,
      exoplanetSource: "test",
      exoplanetSystemCount: 1,
      exoplanetCount: 1,
      spacecraftSource: "test",
    };
    const spacecraft = [{
      id: "test-craft",
      name: { ru: "Тест", en: "Test", "zh-CN": "测试" },
      launchYear: 2027,
      epoch: "2027-01-02",
      positionAu: { x: 0, y: 0, z: 0 },
      velocityAuDay: { x: 0, y: 0, z: 0 },
      distanceAu: 1,
      speedKmS: 1,
      oneWayLightHours: 1,
    }];
    const hrStars = [{ tempK: 5000, lumScale: 1, distLy: 1 }];
    useObservatoryStore.setState({
      orbitals: catalog,
      catalogMeta,
      spacecraft,
      hrStars,
    });
    useObservatoryStore.getState().applyImportedConfig({
      orbitals: [importedOrbital],
      provenance: { importerId: "norad-tle", sourceFormat: "test", importedAt: "2027-01-02" },
    });
    useObservatoryStore.getState().resetCanonicalConfig();
    const reset = useObservatoryStore.getState();
    expect(reset.customOrbitals).toEqual([]);
    expect(reset.importProvenance).toBeNull();
    expect(reset.orbitals).not.toBeNull();
    expect(reset.orbitals?.stations.map((station) => station.id)).toEqual(["iss-canonical"]);
    expect(reset.catalogMeta).toEqual(catalogMeta);
    expect(reset.spacecraft).toEqual(spacecraft);
    expect(reset.hrStars).toEqual(hrStars);
  });

  it("runs all ten consequence entry points through publish, cleanup and memory paths", () => {
    const cases = [
      {
        act: "red-coast",
        valid: () => syncRedCoastConsequence(1, true, true, false),
        testMode: () => syncRedCoastConsequence(1, true, true, true),
        nan: () => syncRedCoastConsequence(Number.NaN, true, true, false),
      },
      {
        act: "three-suns",
        valid: () => syncThreeSunsConsequence(0.1, 0.01, true, false),
        testMode: () => syncThreeSunsConsequence(0.1, 0.01, true, true),
        nan: () => syncThreeSunsConsequence(Number.NaN, 0.01, true, false),
      },
      {
        act: "surface-sky",
        valid: () => syncSurfaceSkyConsequence(260, 1, true, false),
        testMode: () => syncSurfaceSkyConsequence(260, 1, true, true),
        nan: () => syncSurfaceSkyConsequence(Number.NaN, 1, true, false),
      },
      {
        act: "droplet-qcd",
        valid: () => syncDropletConsequence(0.1, 1, "battle", "exterior", false),
        testMode: () => syncDropletConsequence(0.1, 1, "battle", "exterior", true),
        nan: () => syncDropletConsequence(Number.NaN, 1, "battle", "exterior", false),
      },
      {
        act: "dark-forest",
        valid: () => syncDarkForestConsequence(1940, 1, 1, false),
        testMode: () => syncDarkForestConsequence(1940, 1, 1, true),
        nan: () => syncDarkForestConsequence(Number.NaN, 1, 1, false),
      },
      {
        act: "photoid-time",
        valid: () => syncPhotoidConsequence(0.3, "strike", true, 2, false),
        testMode: () => syncPhotoidConsequence(0.3, "strike", true, 2, true),
        nan: () => syncPhotoidConsequence(Number.NaN, "strike", true, 2, false),
      },
      {
        act: "geometry-cosmos",
        valid: () => syncGeometryCosmosConsequence(true, 0.2, false, 0.5, false),
        testMode: () => syncGeometryCosmosConsequence(true, 0.2, false, 0.5, true),
        nan: () => syncGeometryCosmosConsequence(true, Number.NaN, false, 0.5, false),
      },
      {
        act: "dimensions",
        valid: () => syncDimensionsConsequence(0.5, "flatten2d", false),
        testMode: () => syncDimensionsConsequence(0.5, "flatten2d", true),
        nan: () => syncDimensionsConsequence(Number.NaN, "flatten2d", false),
      },
      {
        act: "pocket-universe",
        valid: () => syncPocketConsequence(14, 1.2, true, false),
        testMode: () => syncPocketConsequence(14, 1.2, true, true),
        nan: () => syncPocketConsequence(Number.NaN, 1.2, true, false),
      },
      {
        act: "redemption-time",
        valid: () => syncRedemptionConsequence("ccc-aeons", 0.6, "pending", false),
        testMode: () => syncRedemptionConsequence("ccc-aeons", 0.6, "pending", true),
        nan: () => syncRedemptionConsequence("ccc-aeons", Number.NaN, "pending", false),
      },
    ];
    for (const entry of cases) {
      resetLiveConsequenceForTests();
      entry.valid();
      expect(getLiveConsequence()?.act).toBe(entry.act);
      resetLiveConsequenceForTests();
      entry.testMode();
      expect(getLiveConsequence()).toBeNull();
      resetLiveConsequenceForTests();
      entry.nan();
      expect(getLiveConsequence()).toBeNull();
    }

    resetLiveConsequenceForTests();
    useObservatoryStore.getState().setAct("red-coast");
    syncRedCoastConsequence(1, true, true, false);
    expect(useObservatoryStore.getState().cosmicMemory.redCoastTransmitted).toBe(true);
    resetLiveConsequenceForTests();
    syncDropletConsequence(0.9, 1, "battle", "exterior", false);
    expect(useObservatoryStore.getState().cosmicMemory.dropletFleetSilenced).toBe(true);
    resetLiveConsequenceForTests();
    syncPhotoidConsequence(0.6, "strike", true, 2, false);
    expect(useObservatoryStore.getState().cosmicMemory.photoidStarShattered).toBe(true);
    resetLiveConsequenceForTests();
    syncDimensionsConsequence(0.95, "flatten2d", false);
    expect(useObservatoryStore.getState().cosmicMemory.foilCollapseWitnessed).toBe(true);
    resetLiveConsequenceForTests();
    syncPocketConsequence(14, 1.2, true, false);
    expect(useObservatoryStore.getState().cosmicMemory.pocketMassFate).toBe("closed-rebirth");

    const liveSource = stateSources["./liveConsequence.ts"];
    expect(liveSource).toBeDefined();
    expect(Object.keys(consequenceSources)).toHaveLength(10);
    expect(productionTsLines(consequenceSources) + productionTsLines({ "./liveConsequence.ts": liveSource })).toBeLessThanOrEqual(420);
  });

  it("requires locale dictionaries as matching non-empty JSON assets", () => {
    const locales = ["ru", "en", "zh-CN"] as const;
    for (const locale of locales) {
      const jsonSource = localeJsonSources[`../content/locales/${locale}.json`];
      const tsSource = localeTsSources[`../content/locales/${locale === "zh-CN" ? "zhCN" : locale}.ts`];
      expect(jsonSource).toBeDefined();
      expect(tsSource).toBeUndefined();
      const json = JSON.parse(jsonSource) as unknown;
      const dictionary = UI_STRINGS[locale];
      expect(leafKeys(json).sort()).toEqual(leafKeys(dictionary).sort());
      expectNonEmptyStringLeaves(json, locale);
      expectNonEmptyStringLeaves(dictionary, `UI_STRINGS.${locale}`);
    }
  });

  it("keeps Sprint 1 production TypeScript within the surgical glue budget", () => {
    expect(productionTsLines(stateSources) + productionTsLines(localeTsSources)).toBeLessThanOrEqual(1650);
  });
});
