import { describe, expect, it } from "vitest";
import {
  ALPHA_CEN_AB_PRESET,
  BUILTIN_STAR_SYSTEM_PRESETS,
  computeStarSystemHash,
  computePresetOrbitalSpeedScale,
  DEFAULT_STAR_SYSTEM_ID,
  getPlanetCanonicalPhases,
  getPlanetInclinationsDeg,
  getPlanetSpinRates,
  getStarSystemPreset,
  listStarSystemPresets,
  sanitizeStarSystemPreset,
  SOLAR_SYSTEM_PRESET,
  SOLAR_SYSTEM_PRESET_HASH,
  TRAPPIST_1_PRESET,
} from "./starSystems";
import {
  COMET_SPECS,
  evaluateStarSystemSnapshot,
  evaluateStarSystemTrails,
  JUPITER_KIRKWOOD_GAPS_AU,
  MAJOR_KEPLER_MOONS,
  MINOR_BODY_SPECS,
  PLANET_MOON_COUNTS_2026,
  SYSTEM_BODIES,
} from "../domain/systems";
import {
  buildPresetVisualMap,
  MAJOR_MOONS,
  PLANET_VISUALS,
  SOLAR_FRAME_CONFIG,
  solarScaleRadius,
} from "../engine/scenes/solar/solarConfig";
import { ephemerisBundleImporter, exportObservatoryConfigV1 } from "../domain/importers/parsers";
import {
  parseObservatoryQuery,
  serializeObservatoryQuery,
  useObservatoryStore,
} from "../state/observatoryStore";
import systemsSrc from "../domain/systems.ts?raw";
import solarBuilderSrc from "../engine/scenes/solar/SolarPlanetBuilder.ts?raw";
import solarSceneSrc from "../engine/scenes/SolarSystemScene.ts?raw";
import presetRendererSrc from "../engine/scenes/solar/PresetStarSystemRenderer.ts?raw";
import dimSrc from "../engine/scenes/DimensionsScene.ts?raw";
import starSystemSchemaRaw from "../../public/schemas/ephemeris-star-system-v1.schema.json?raw";

describe("v33.35.0 Generalized Star-System Preset Architecture (ephemeris.star-system.v1)", () => {
  it("normalizes preset orbital cadence while preserving the canonical Solar System speed", () => {
    const scale = computePresetOrbitalSpeedScale(TRAPPIST_1_PRESET);
    const minPeriodDays =
      Math.min(...TRAPPIST_1_PRESET.planets.map((planet) => planet.periodYears * 365.256));
    const effectiveDaysPerSecond = 12 * scale;
    const innerOrbitSeconds = minPeriodDays / effectiveDaysPerSecond;

    expect(scale).toBeCloseTo(0.00899, 5);
    expect(innerOrbitSeconds).toBeGreaterThan(10);
    expect(innerOrbitSeconds).toBeLessThan(20);
    expect(1 / innerOrbitSeconds).toBeLessThan(0.2);
    expect(computePresetOrbitalSpeedScale(SOLAR_SYSTEM_PRESET)).toBe(1);
    const trappist1e = TRAPPIST_1_PRESET.planets.find((planet) => planet.id === "trappist-1e");
    expect(trappist1e?.visual.texFile).toBeUndefined();
    expect(trappist1e?.color).toBe("#5ea2dc");
    expect(trappist1e?.visual.atmo?.intensity).toBeCloseTo(1.1, 4);
  });

  it("treats the Solar System (solar-j2000) as a first-class preset alongside exoplanet presets", () => {
    const presets = listStarSystemPresets();
    expect(presets.length).toBeGreaterThanOrEqual(3);
    expect(DEFAULT_STAR_SYSTEM_ID).toBe("solar-j2000");
    expect(getStarSystemPreset("solar-j2000")).toBe(SOLAR_SYSTEM_PRESET);
    expect(getStarSystemPreset("trappist-1")).toBe(TRAPPIST_1_PRESET);
    expect(getStarSystemPreset("alpha-cen-ab")).toBe(ALPHA_CEN_AB_PRESET);
    expect(getStarSystemPreset("nonexistent-id")).toBe(SOLAR_SYSTEM_PRESET);
    expect(Object.keys(BUILTIN_STAR_SYSTEM_PRESETS)).toContain("solar-j2000");
    expect(SOLAR_SYSTEM_PRESET_HASH).toMatch(/^[0-9a-f]{8}$/);
    expect(computeStarSystemHash(TRAPPIST_1_PRESET)).not.toBe(SOLAR_SYSTEM_PRESET_HASH);
  });

  it("preserves exact Solar System domain & visual contracts from solar-j2000.v1.json", () => {
    expect(SYSTEM_BODIES.solar).toHaveLength(9);
    expect(Object.keys(PLANET_VISUALS)).toHaveLength(9);
    expect(MAJOR_MOONS).toHaveLength(15);
    expect(MAJOR_KEPLER_MOONS).toHaveLength(10);
    expect(MINOR_BODY_SPECS).toHaveLength(2);
    expect(COMET_SPECS).toHaveLength(4);
    expect(JUPITER_KIRKWOOD_GAPS_AU).toHaveLength(5);
    expect(PLANET_MOON_COUNTS_2026.saturn).toBe(285);
    expect(PLANET_MOON_COUNTS_2026.jupiter).toBe(101);
    expect(SOLAR_FRAME_CONFIG.earth.bodyId).toBe("earth");

    const unsignedSpins = getPlanetSpinRates(SOLAR_SYSTEM_PRESET, false);
    const signedSpins = getPlanetSpinRates(SOLAR_SYSTEM_PRESET, true);
    expect(unsignedSpins.venus).toBeCloseTo(0.004, 6);
    expect(signedSpins.venus).toBeCloseTo(-0.004, 6);
    expect(signedSpins.uranus).toBeCloseTo(-1.39, 6);
    expect(getPlanetInclinationsDeg(SOLAR_SYSTEM_PRESET).pluto).toBeCloseTo(17.16, 4);
    expect(getPlanetCanonicalPhases(SOLAR_SYSTEM_PRESET).earth).toBeCloseTo(1.32, 4);
  });

  it("propagates Solar System, TRAPPIST-1, and Alpha Centauri A through one universal evaluator", () => {
    for (const preset of [SOLAR_SYSTEM_PRESET, TRAPPIST_1_PRESET, ALPHA_CEN_AB_PRESET]) {
      const snap = evaluateStarSystemSnapshot(preset, 1.25);
      const majorCount = preset.planets.filter((p) => p.category === "major").length;
      expect(snap.bodies).toHaveLength(preset.stars.length + majorCount);
      for (const b of snap.bodies) {
        expect(Number.isFinite(b.position.x)).toBe(true);
        expect(Number.isFinite(b.position.y)).toBe(true);
        expect(Number.isFinite(b.position.z)).toBe(true);
      }

      const trails = evaluateStarSystemTrails(preset, 48);
      expect(trails).toHaveLength(majorCount);
      for (const tr of trails) {
        expect(tr.points).toHaveLength(49);
        const first = tr.points[0];
        const last = tr.points[tr.points.length - 1];
        expect(Math.hypot(first.x - last.x, first.y - last.y, first.z - last.z)).toBeLessThan(0.15);
      }

      const visuals = buildPresetVisualMap(preset);
      expect(Object.keys(visuals).length).toBe(preset.stars.length + majorCount);
      expect(solarScaleRadius(preset.planets[0].semimajorAu, false, preset)).toBeGreaterThan(0);
    }

    // Verify TRAPPIST-1 e orbits at ~0.02925 AU (Agol et al. 2021)
    const tSnap = evaluateStarSystemSnapshot(TRAPPIST_1_PRESET, 0.01);
    const t1e = tSnap.bodies.find((b) => b.id === "trappist-1e");
    expect(t1e).toBeDefined();
    const rAu = Math.hypot(t1e!.position.x, t1e!.position.y, t1e!.position.z);
    expect(rAu).toBeGreaterThan(0.028);
    expect(rAu).toBeLessThan(0.031);
  });

  it("validates, sanitizes, and round-trips custom starSystem presets via ephemeris.config.v1 & store", () => {
    const errs: { path: string; message: string }[] = [];
    const warns: { path: string; message: string }[] = [];
    const bad = sanitizeStarSystemPreset(
      {
        schemaVersion: "ephemeris.star-system.v1",
        id: "bad-sys",
        name: "Bad",
        stars: [],
        planets: [],
      },
      errs,
      warns,
    );
    expect(bad).toBeNull();
    expect(errs.length).toBeGreaterThan(0);

    // Strips path-traversal texture names safely while keeping valid orbital math
    const w2: { path: string; message: string }[] = [];
    const e2: { path: string; message: string }[] = [];
    const sanitized = sanitizeStarSystemPreset(
      {
        ...TRAPPIST_1_PRESET,
        id: "custom-trappist",
        planets: TRAPPIST_1_PRESET.planets.map((p, idx) =>
          idx === 0 ? { ...p, visual: { ...p.visual, texFile: "../../etc/passwd.png" } } : p,
        ),
      },
      e2,
      w2,
    );
    expect(e2).toHaveLength(0);
    expect(sanitized).not.toBeNull();
    expect(sanitized!.planets[0].visual.texFile).toBeUndefined();
    expect(w2.length).toBeGreaterThan(0);

    // Lossless round-trip of the ENTIRE Solar System preset (solar-j2000.v1.json)
    const solarRaw = JSON.stringify(SOLAR_SYSTEM_PRESET);
    const solarParsed = ephemerisBundleImporter.parse(solarRaw);
    expect(solarParsed.ok).toBe(true);
    const solarRt = solarParsed.data!.starSystem!;
    expect(solarRt.stars).toHaveLength(1);
    expect(solarRt.planets).toHaveLength(9);
    expect(solarRt.moons).toHaveLength(15);
    expect(solarRt.minorBodies).toHaveLength(3);
    expect(solarRt.comets).toHaveLength(4);
    expect(solarRt.probes).toHaveLength(1);
    expect(solarRt.belts?.kirkwoodResonances).toHaveLength(5);
    expect(solarRt.planets.find((p) => p.id === "earth")?.visual.atmo?.intensity).toBeCloseTo(1.25, 4);
    expect(solarRt.planets.find((p) => p.id === "earth")?.visual.poleDirectionOverride).toHaveLength(3);
    expect(solarRt.planets.find((p) => p.id === "mars")?.visual.poleInclinationDeg).toBeCloseTo(26.0, 4);
    expect(solarRt.moons.find((m) => m.id === "titan")?.visual.hazeColor).toEqual([0.95, 0.68, 0.28]);
    expect(solarRt.framePresets).not.toBe(SOLAR_SYSTEM_PRESET.framePresets);
    expect(solarRt.framePresets).toEqual(SOLAR_SYSTEM_PRESET.framePresets);
    expect(computeStarSystemHash(solarRt)).toBe(SOLAR_SYSTEM_PRESET_HASH);

    // Hash sensitivity: perturbing eccentricity or scaleLaw changes provenance hash
    const eccMutated = {
      ...SOLAR_SYSTEM_PRESET,
      planets: SOLAR_SYSTEM_PRESET.planets.map((p, i) =>
        i === 0 ? { ...p, eccentricity: p.eccentricity + 0.05 } : p,
      ),
    };
    expect(computeStarSystemHash(eccMutated)).not.toBe(SOLAR_SYSTEM_PRESET_HASH);

    // Standalone ephemeris.star-system.v1 import of TRAPPIST-1 preserves its own frames (NOT Solar frames!)
    const standaloneJson = JSON.stringify(TRAPPIST_1_PRESET);
    expect(ephemerisBundleImporter.canImport(standaloneJson)).toBe(true);
    const standaloneRes = ephemerisBundleImporter.parse(standaloneJson);
    expect(standaloneRes.ok).toBe(true);
    const trappistRt = standaloneRes.data!.starSystem!;
    expect(trappistRt.id).toBe("trappist-1");
    expect(trappistRt.framePresets).not.toBe(SOLAR_SYSTEM_PRESET.framePresets);
    expect(trappistRt.framePresets.earth.bodyId).toBe("trappist-1e");
    expect(trappistRt.planets.find((p) => p.id === "trappist-1e")?.visual.atmo?.intensity).toBeCloseTo(1.1, 4);

    // Rejects duplicate planet IDs and dangling moon parentIds strictly
    const dupErrs: { path: string; message: string }[] = [];
    const dupRes = sanitizeStarSystemPreset(
      {
        ...TRAPPIST_1_PRESET,
        planets: [TRAPPIST_1_PRESET.planets[0], TRAPPIST_1_PRESET.planets[0]],
      },
      dupErrs,
      [],
    );
    expect(dupRes).toBeNull();
    expect(dupErrs.some((e) => e.message.includes("Duplicate body id"))).toBe(true);

    const dangErrs: { path: string; message: string }[] = [];
    const dangRes = sanitizeStarSystemPreset(
      {
        ...TRAPPIST_1_PRESET,
        moons: [
          {
            id: "ghost-moon",
            parentId: "nonexistent-planet",
            ephemerisSource: "kepler",
            visual: { texFile: "moon.webp", radius: 0.02, physicalRadius: 0.001, orbitRadius: 0.3, physicalOrbitRadius: 0.03, physicalAu: 0.001 },
          },
        ],
      },
      dangErrs,
      [],
    );
    expect(dangRes).toBeNull();
    expect(dangErrs.some((e) => e.message.includes("Unknown moon parentId"))).toBe(true);

    // Hash sensitivity: perturbing framePresets or visual changes full provenance hash
    const frameMutated = {
      ...SOLAR_SYSTEM_PRESET,
      framePresets: {
        ...SOLAR_SYSTEM_PRESET.framePresets,
        full: { ...SOLAR_SYSTEM_PRESET.framePresets.full, overviewOffset: 99 },
      },
    };
    expect(computeStarSystemHash(frameMutated)).not.toBe(SOLAR_SYSTEM_PRESET_HASH);

    // Published JSON Schema covers EVERY top-level property of all 3 built-in presets with additionalProperties: false
    const schemaObj = JSON.parse(starSystemSchemaRaw) as {
      additionalProperties: boolean;
      properties: Record<string, unknown>;
      $defs: Record<string, unknown>;
    };
    expect(schemaObj.additionalProperties).toBe(false);
    for (const key of ["moons", "minorBodies", "comets", "probes", "belts", "framePresets", "scaleLaw"]) {
      expect(schemaObj.properties).toHaveProperty(key);
    }
    expect(schemaObj.$defs).toHaveProperty("bodyVisual");
    for (const preset of [SOLAR_SYSTEM_PRESET, TRAPPIST_1_PRESET, ALPHA_CEN_AB_PRESET]) {
      for (const k of Object.keys(preset)) {
        expect(schemaObj.properties, `Missing schema property "${k}" for ${preset.id}`).toHaveProperty(k);
      }
    }

    // Embedded ephemeris.config.v1 export -> import -> store round-trip
    const exported = exportObservatoryConfigV1({
      name: "TRAPPIST-1 Bundle",
      starSystem: TRAPPIST_1_PRESET,
    });
    const reimported = ephemerisBundleImporter.parse(exported);
    expect(reimported.ok).toBe(true);
    expect(reimported.data?.starSystem?.id).toBe("trappist-1");

    useObservatoryStore.getState().applyImportedConfig(reimported.data!);
    expect(useObservatoryStore.getState().activeStarSystemId).toBe("trappist-1");
    expect(useObservatoryStore.getState().customStarSystem?.id).toBe("trappist-1");
    useObservatoryStore.getState().resetCanonicalConfig();
    expect(useObservatoryStore.getState().activeStarSystemId).toBe("solar-j2000");
    expect(useObservatoryStore.getState().customStarSystem).toBeNull();
  });

  it("eliminates duplicated hardcoded Solar System planet and spin tables across engine modules", () => {
    expect(systemsSrc).toContain("SOLAR_SYSTEM_PRESET");
    expect(systemsSrc).not.toContain('["mercury", "Mercury"');
    expect(solarBuilderSrc).toContain("getPlanetSpinRates(");
    expect(dimSrc).toContain("getPlanetSpinRates(");
    expect(dimSrc).toContain("getPlanetInclinationsDeg(");
    expect(dimSrc).toContain("getPlanetCanonicalPhases(");
  });

  it("supports live Act 01 preset hot-swap, URL deep-link round-trip, and minor-body angle hash sensitivity", () => {
    // Minor-body/comet/probe orbital angle sensitivity in provenance hash
    const cometAngleMutated = {
      ...SOLAR_SYSTEM_PRESET,
      comets: SOLAR_SYSTEM_PRESET.comets.map((c, idx) =>
        idx === 0 ? { ...c, iDeg: c.iDeg + 1.5 } : c,
      ),
    };
    expect(computeStarSystemHash(cometAngleMutated)).not.toBe(SOLAR_SYSTEM_PRESET_HASH);

    // Store action switches preset + focuses its primary planet + requests full framing
    useObservatoryStore.getState().setActiveStarSystem("trappist-1");
    let st = useObservatoryStore.getState();
    expect(st.activeStarSystemId).toBe("trappist-1");
    expect(st.selectedSolarBody).toBe("trappist-1e");
    expect(st.solarFramePreset).toBe("full");

    // URL query round-trip for non-default builtin star system + prototype-chain safety
    const qs = serializeObservatoryQuery({ ...st, act: "red-coast" });
    expect(qs).toContain("starSystem=trappist-1");
    const parsed = parseObservatoryQuery(`?${qs}`);
    expect(parsed.activeStarSystemId).toBe("trappist-1");
    expect(parsed.selectedSolarBody).toBe("trappist-1e");

    // Prototype keys must never crash boot URL parsing or preset lookup
    for (const protoKey of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      const badParsed = parseObservatoryQuery(`?act=red-coast&starSystem=${protoKey}`);
      expect(badParsed.activeStarSystemId).toBeUndefined();
      expect(getStarSystemPreset(protoKey)).toBe(SOLAR_SYSTEM_PRESET);
    }

    // Switch to Alpha Centauri A & back to Solar System
    useObservatoryStore.getState().setActiveStarSystem("alpha-cen-ab");
    st = useObservatoryStore.getState();
    expect(st.activeStarSystemId).toBe("alpha-cen-ab");
    expect(st.selectedSolarBody).toBe("alpha-cen-a-c1");

    useObservatoryStore.getState().setActiveStarSystem("solar-j2000");
    st = useObservatoryStore.getState();
    expect(st.activeStarSystemId).toBe("solar-j2000");
    expect(st.selectedSolarBody).toBe("earth");

    // Verify live hot-swap wiring & GPU cleanup in SolarSystemScene + PresetStarSystemRenderer
    expect(solarSceneSrc).toContain("new PresetStarSystemRenderer(");
    expect(solarSceneSrc).toContain("this.exoRenderer.dispose(this.ctx)");
    expect(solarSceneSrc).toContain("solar.star_system_synced");
    expect(presetRendererSrc).toContain("evaluateStarSystemSnapshot(");
    expect(presetRendererSrc).toContain("evaluateStarSystemTrails(");
    expect(presetRendererSrc).toContain("STELLAR_COMPANION_MIN_RADIUS_KM");
  });
});
