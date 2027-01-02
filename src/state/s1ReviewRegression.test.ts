import { describe, expect, it, vi } from "vitest";
import { safeParse } from "valibot";
import type { NormalizedObservatoryImport } from "../domain/importers/types";
import { PARAM_DEFINITIONS, PARAM_SCHEMA } from "../data/param-schema.v1";
import { loadLocaleStrings, UI_STRINGS } from "../content/uiStrings";
import { syncRedemptionConsequence } from "./consequences/redemption";
import { syncPhotoidConsequence } from "./consequences/photoid";
import { syncDarkForestConsequence } from "./consequences/darkForest";
import { syncRedCoastConsequence } from "./consequences/redCoast";
import { syncGeometryCosmosConsequence } from "./consequences/geometryCosmos";
import { syncSurfaceSkyConsequence } from "./consequences/surfaceSky";
import { syncThreeSunsConsequence } from "./consequences/threeSuns";
import { getLiveConsequence, resetLiveConsequenceForTests } from "./liveConsequence";
import { parseObservatoryQuery, useObservatoryStore, type OrbitalCatalog, type OrbitalElement } from "./observatoryStore";

describe("S1 review regressions", () => {
  it("uses schema metadata and rejects non-finite numeric URL parameters", () => {
    expect(PARAM_DEFINITIONS.radioYear?.url).toBe("radio");
    expect(safeParse(PARAM_SCHEMA, { radioYear: Number.NaN }).success).toBe(false);
  });
  it("keeps consequence translations distinct by locale", () => {
    resetLiveConsequenceForTests();
    syncRedemptionConsequence("ccc-aeons", 0.68, "closed-rebirth", false);
    const snapshot = getLiveConsequence();
    expect(snapshot?.headline.ru).toContain("Рубеж эонов");
    expect(snapshot?.headline.en).toContain("Aeon boundary");
    expect(snapshot?.headline["zh-CN"]).toContain("纪元边界");
  });
  it("loads JSON locale data asynchronously", async () => {
    const ru = await loadLocaleStrings("ru");
    expect(ru.brand).toBe(UI_STRINGS.ru.brand);
  });

  it("rejects invalid values for every URL enum field", () => {
    expect(parseObservatoryQuery("?act=surface-sky&aim=invalid").surfaceAimTarget).toBeUndefined();
    expect(parseObservatoryQuery("?act=bad").act).toBeUndefined();
    expect(parseObservatoryQuery("?preset=invalid").triplePreset).toBeUndefined();
    expect(parseObservatoryQuery("?int=invalid").integrator).toBeUndefined();
    expect(parseObservatoryQuery("?probe=invalid").geometryProbe).toBeUndefined();
    expect(parseObservatoryQuery("?cosmo=invalid").cosmologyPreset).toBeUndefined();
    expect(parseObservatoryQuery("?dimObj=invalid").dimObject).toBeUndefined();
    expect(parseObservatoryQuery("?act10=invalid").act10View).toBeUndefined();
    expect(parseObservatoryQuery("?audioTheme=invalid").audioTheme).toBeUndefined();
  });

  it("keeps legacy droplet ordering and photoid alias behavior", () => {
    expect(parseObservatoryQuery("?act=droplet-qcd&droplet=pasta&scenario=swordholder").dropletView).toBe("pasta");
    expect(parseObservatoryQuery("?act=droplet-qcd&scenario=swordholder").dropletView).toBe("exterior");
    expect(parseObservatoryQuery("?act=photoid-time&photoid=dilation").photoidMode).toBe("dilation");
  });

  it("limits clean presentation mode to deterministic test links", () => {
    expect(parseObservatoryQuery("?clean=1").presentationMode).toBeUndefined();
    expect(parseObservatoryQuery("?testMode=1&clean=1").presentationMode).toBe(true);
  });

  it("renders Photoid templates without a stray dollar sign", () => {
    resetLiveConsequenceForTests();
    syncPhotoidConsequence(0.3, "strike", true, 2, false);
    expect(getLiveConsequence()?.headline.en).not.toContain("$");
    syncPhotoidConsequence(0.7, "strike", true, 2, false);
    expect(getLiveConsequence()?.headline.en).not.toContain("$");
  });

  it("keeps CCC rebirth translations and emits the crossover chime for each fate", () => {
    resetLiveConsequenceForTests();
    syncRedemptionConsequence("ccc-aeons", 0.9, "closed-rebirth", false);
    expect(getLiveConsequence()?.headline.en).toBe("New aeon · conformal time begins anew");
    resetLiveConsequenceForTests();
    syncRedemptionConsequence("ccc-aeons", 0.6, "open-heatdeath", false);
    expect(getLiveConsequence()?.audioCue).toBe("chime");
  });

  it("restores canonical stations after repeated imports and ID collisions", () => {
    const station = (id: string): OrbitalElement => ({ id, name: id, noradId: 1, epoch: "2027-01-02T00:00:00Z", meanMotion: 15, eccentricity: 0.001, inclinationDeg: 51.6, raanDeg: 0, argPericenterDeg: 0, meanAnomalyDeg: 0 });
    const catalog: OrbitalCatalog = { generatedAt: "2027-01-02", epoch: "2027-01-02", sources: { gp: "test", ephemeris: "test" }, stations: [station("builtin")], glonass: [], starlinkTotalCount: 0, starlinkSample: [], pluto: { id: "pluto", command: "test", epoch: "2027-01-02", name: { ru: "Плутон", en: "Pluto", "zh-CN": "冥王星" }, positionAu: { x: 0, y: 0, z: 0 }, velocityAuDay: { x: 0, y: 0, z: 0 }, distanceAu: 39 }, deepSpace: [] };
    const importConfig = (id: string): NormalizedObservatoryImport => ({ orbitals: [station(id)], provenance: { importerId: "norad-tle", sourceFormat: "test", importedAt: "2027-01-02" } });
    useObservatoryStore.setState({ orbitals: catalog, customOrbitals: [], canonicalOrbitalStations: [] });
    useObservatoryStore.getState().applyImportedConfig(importConfig("first"));
    useObservatoryStore.getState().applyImportedConfig(importConfig("second"));
    useObservatoryStore.getState().resetCanonicalConfig();
    expect(useObservatoryStore.getState().orbitals?.stations.map((item) => item.id)).toEqual(["builtin"]);
    useObservatoryStore.setState({ orbitals: catalog, customOrbitals: [], canonicalOrbitalStations: [] });
    useObservatoryStore.getState().applyImportedConfig(importConfig("builtin"));
    useObservatoryStore.getState().resetCanonicalConfig();
    expect(useObservatoryStore.getState().orbitals?.stations.map((item) => item.id)).toEqual(["builtin"]);
  });

  it("rounds integer URL parameters", () => {
    expect(parseObservatoryQuery("?act=dark-forest&radio=2026.5").radioYear).toBe(2027);
    expect(parseObservatoryQuery("?act=photoid-time&nines=1.5").photoidSpeedNines).toBe(2);
  });

  it("matches Photoid severity for penetration and both remnant tiers", () => {
    resetLiveConsequenceForTests();
    syncPhotoidConsequence(0.22, "strike", true, 2, false);
    expect(getLiveConsequence()?.severity).toBe("critical");
    resetLiveConsequenceForTests();
    syncPhotoidConsequence(0.7, "strike", false, 0.5, false);
    expect(getLiveConsequence()?.severity).toBe("calm");
  });

  it("keeps open CCC rebirth memorial severity", () => {
    resetLiveConsequenceForTests();
    syncRedemptionConsequence("ccc-aeons", 0.9, "open-heatdeath", false);
    expect(getLiveConsequence()?.severity).toBe("memorial");
  });

  it("preserves Dark Forest numeric distance formatting", () => {
    resetLiveConsequenceForTests();
    syncDarkForestConsequence(1940, 1, 1, false);
    expect(getLiveConsequence()?.headline.en).toContain("4.0 ly");
    resetLiveConsequenceForTests();
    syncDarkForestConsequence(2026, 1, 1, false);
    expect(getLiveConsequence()?.headline.en).toContain("90 ly");
  });

  it("re-fires Geometry and Photoid cues after an A to B to A transition", () => {
    resetLiveConsequenceForTests();
    syncGeometryCosmosConsequence(true, 0.5, false, 1, false);
    expect(getLiveConsequence()?.audioCue).toBe("chirp");
    syncGeometryCosmosConsequence(false, 0.5, true, 1, false);
    expect(getLiveConsequence()?.audioCue).toBe("chirp");
    syncGeometryCosmosConsequence(true, 0.5, false, 1, false);
    expect(getLiveConsequence()?.audioCue).toBe("chirp");

    resetLiveConsequenceForTests();
    syncPhotoidConsequence(0.3, "strike", true, 2, false);
    expect(getLiveConsequence()?.audioCue).toBe("braaam");
    syncPhotoidConsequence(0.3, "strike", false, 0.5, false);
    expect(getLiveConsequence()?.audioCue).toBe("chirp");
    syncPhotoidConsequence(0.3, "strike", true, 2, false);
    expect(getLiveConsequence()?.audioCue).toBe("braaam");
  });

  it("re-fires other stage cues after leaving and returning", () => {
    resetLiveConsequenceForTests();
    syncSurfaceSkyConsequence(360, 3, true, false);
    expect(getLiveConsequence()?.audioCue).toBe("braaam");
    syncSurfaceSkyConsequence(260, 1, true, false);
    syncSurfaceSkyConsequence(360, 3, true, false);
    expect(getLiveConsequence()?.audioCue).toBe("braaam");

    resetLiveConsequenceForTests();
    syncThreeSunsConsequence(0.5, 0.01, true, false);
    expect(getLiveConsequence()?.audioCue).toBe("chirp");
    syncThreeSunsConsequence(0.01, 0.01, true, false);
    syncThreeSunsConsequence(0.5, 0.01, true, false);
    expect(getLiveConsequence()?.audioCue).toBe("chirp");
  });

  it("resets Red Coast cueStage when returning to the moon phase", () => {
    vi.useFakeTimers();
    try {
      syncRedCoastConsequence(20, true, true, false);
      expect(getLiveConsequence()?.audioCue).toBe("radio");
      vi.advanceTimersByTime(3601);
      syncRedCoastConsequence(0, true, true, false);
      vi.advanceTimersByTime(3601);
      syncRedCoastConsequence(20, true, true, false);
      expect(getLiveConsequence()?.audioCue).toBe("radio");
    } finally {
      vi.useRealTimers();
    }
  });
});
