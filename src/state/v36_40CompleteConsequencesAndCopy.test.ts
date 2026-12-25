import { beforeEach, describe, expect, it, vi } from "vitest";
import { CANON_MANIFEST } from "../content/canonManifest";
import { resetAudioSyncCache, syncAudioFromState } from "../engine/audioSync";
import { cosmicAudio } from "../engine/cosmicAudio";
import { triggerActPhenomenon } from "../ui/hud/actPhenomenon";
import {
  clearLiveConsequence,
  getLiveConsequence,
  resetLiveConsequenceForTests,
  syncDarkForestConsequence,
  syncGeometryCosmosConsequence,
  syncRedemptionConsequence,
  syncSurfaceSkyConsequence,
  syncThreeSunsConsequence,
} from "./liveConsequence";
import { useObservatoryStore } from "./observatoryStore";

describe("v36.40.0 complete 10/10 live consequence staging & indivisible physics typography", () => {
  beforeEach(() => {
    resetLiveConsequenceForTests();
  });

  it("Act 02 (three-suns) applies Schmitt-trigger hysteresis and fires chirp once on chaotic bifurcation", () => {
    syncThreeSunsConsequence(0.01, 0.001, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("three-suns:coherent");

    syncThreeSunsConsequence(0.12, 0.001, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("three-suns:diverging");
    // Hysteresis holds diverging until dropping below 0.04
    syncThreeSunsConsequence(0.05, 0.001, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("three-suns:diverging");

    syncThreeSunsConsequence(0.52, 0.001, true, false);
    const chaotic = getLiveConsequence();
    expect(chaotic?.phaseKey).toBe("three-suns:chaotic");
    expect(chaotic?.audioCue).toBe("chirp");

    // Hysteresis holds chaotic down to 0.30; dipping below 0.30 and returning does NOT refire chirp
    syncThreeSunsConsequence(0.34, 0.001, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("three-suns:chaotic");
    syncThreeSunsConsequence(0.20, 0.001, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("three-suns:diverging");
    syncThreeSunsConsequence(0.60, 0.001, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("three-suns:chaotic");
    expect(getLiveConsequence()?.audioCue).toBeUndefined();

    // Test mode and NaN clear cleanly
    syncThreeSunsConsequence(Number.NaN, 0.001, true, false);
    expect(getLiveConsequence()).toBeNull();
  });

  it("Act 03 (surface-sky) applies thermal hysteresis and fires braaam once on triple-sun syzygy", () => {
    syncSurfaceSkyConsequence(260, 1, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("surface:temperate");

    syncSurfaceSkyConsequence(340, 2, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("surface:hot");
    // Hysteresis holds hot down to 300 K
    syncSurfaceSkyConsequence(308, 2, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("surface:hot");

    syncSurfaceSkyConsequence(360, 3, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("surface:syzygy");
    expect(getLiveConsequence()?.audioCue).toBe("braaam");

    // Leaving and re-entering syzygy does not spam braaam
    syncSurfaceSkyConsequence(260, 1, true, false);
    syncSurfaceSkyConsequence(355, 3, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("surface:syzygy");
    expect(getLiveConsequence()?.audioCue).toBeUndefined();

    // Cold hysteresis (<230 enter, >250 exit) and invalid <=0 clears
    clearLiveConsequence("surface-sky");
    syncSurfaceSkyConsequence(215, 0, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("surface:cold");
    syncSurfaceSkyConsequence(242, 0, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("surface:cold");
    syncSurfaceSkyConsequence(0, 0, true, false);
    expect(getLiveConsequence()).toBeNull();
  });

  it("Act 05 (dark-forest) uses dynamic catalog counts and light-travel phrasing, firing radio once at >=2114", () => {
    syncDarkForestConsequence(1939, 18657, 207, false);
    expect(getLiveConsequence()?.phaseKey).toBe("dark-forest:near-sol");
    expect(getLiveConsequence()?.headline.en).toContain("Light-travel distance");

    syncDarkForestConsequence(2026, 18657, 207, false);
    expect(getLiveConsequence()?.phaseKey).toBe("dark-forest:radiosphere-90ly");
    expect(getLiveConsequence()?.headline.en).toContain("18,657");

    syncDarkForestConsequence(2115, 18657, 207, false);
    expect(getLiveConsequence()?.phaseKey).toBe("dark-forest:spell-return");
    expect(getLiveConsequence()?.audioCue).toBe("radio");

    // Dragging slider back and forth does not spam radio cue
    syncDarkForestConsequence(2026, 18657, 207, false);
    syncDarkForestConsequence(2120, 18657, 207, false);
    expect(getLiveConsequence()?.audioCue).toBeUndefined();
  });

  it("Act 07 (geometry-cosmos) distinguishes Fuchs et al. (2024) subluminal warp from novel Death Line", () => {
    // Default idle curvature (K=1, no warp, no GW) stays quiet
    syncGeometryCosmosConsequence(false, 0, false, 1.0, false);
    expect(getLiveConsequence()).toBeNull();

    syncGeometryCosmosConsequence(true, 0.35, false, 1.0, false);
    const warp = getLiveConsequence();
    expect(warp?.phaseKey).toBe("geometry:warp-deathline");
    expect(warp?.audioCue).toBe("chirp");
    expect(warp?.subline.en).toContain("Fuchs et al. (2024)");
    expect(warp?.subline.en).toContain("novel premise");

    syncGeometryCosmosConsequence(false, 0, true, 1.0, false);
    expect(getLiveConsequence()?.phaseKey).toBe("geometry:gw");
    expect(getLiveConsequence()?.audioCue).toBe("chirp");

    syncGeometryCosmosConsequence(false, 0, false, 0.0, false);
    expect(getLiveConsequence()?.phaseKey).toBe("geometry:flat");
    expect(getLiveConsequence()?.subline.en).toContain("Planck");
  });

  it("Act 10 (redemption-time) reflects pocketMassFate across CCC boundary without cue spam", () => {
    // Initial Calabi-Yau 0s stays quiet
    syncRedemptionConsequence("calabi-yau", 0.32, "pending", false);
    expect(getLiveConsequence()).toBeNull();

    syncRedemptionConsequence("ccc-aeons", 0.68, "closed-rebirth", false);
    const cross = getLiveConsequence();
    expect(cross?.phaseKey).toBe("redemption:ccc-crossover:closed-rebirth");
    expect(cross?.audioCue).toBe("chime");
    expect(cross?.subline.en).toContain("mass returned");

    syncRedemptionConsequence("ccc-aeons", 0.68, "open-heatdeath", false);
    const coldCross = getLiveConsequence();
    expect(coldCross?.phaseKey).toBe("redemption:ccc-crossover:open-heatdeath");
    expect(coldCross?.audioCue).toBeUndefined();
    expect(coldCross?.severity).toBe("memorial");
  });

  it("keeps physical unit highlights indivisible with non-breaking spaces across locales", () => {
    const unitActs = [
      "droplet-qcd",
      "dark-forest",
      "photoid-time",
      "geometry-cosmos",
      "pocket-universe",
    ] as const;
    for (const actId of unitActs) {
      const hl = CANON_MANIFEST[actId].heroHighlight;
      for (const locale of ["ru", "en", "zh-CN"] as const) {
        expect(hl[locale]).not.toContain(" ");
      }
    }
  });

  it("v36.43.0: prevents duplicate tension-edge braaam in audioSync and syncs Act 10 CTA to aeon-horizon preset", () => {
    resetAudioSyncCache();
    const enabledSpy = vi.spyOn(cosmicAudio, "isEnabled").mockReturnValue(true);
    const pulseSpy = vi.spyOn(cosmicAudio, "triggerPulse").mockImplementation(() => {});
    const updateSpy = vi.spyOn(cosmicAudio, "update").mockImplementation(() => {});
    try {
      const base = useObservatoryStore.getState();
      syncAudioFromState({ ...base, act: "photoid-time", photoidMode: "strike", photoidMassExp: 14, photoidSpeedNines: 8 });
      syncAudioFromState({ ...base, act: "photoid-time", photoidMode: "strike", photoidMassExp: 18, photoidSpeedNines: 14 });
      syncAudioFromState({ ...base, act: "dimensions", dimMode: "flatten2d", flattenProgress: 0.2 });
      syncAudioFromState({ ...base, act: "dimensions", dimMode: "flatten2d", flattenProgress: 0.9 });
      expect(pulseSpy).not.toHaveBeenCalled();
    } finally {
      enabledSpy.mockRestore();
      pulseSpy.mockRestore();
      updateSpy.mockRestore();
    }

    useObservatoryStore.getState().patch({ act: "redemption-time", act10View: "calabi-yau", directorPresetId: "calabi-yau" });
    triggerActPhenomenon("redemption-time", {
      physics: { reset: vi.fn(), step: vi.fn(), pause: vi.fn(), resume: vi.fn(), runEnsemble: vi.fn() } as never,
      allowCameraMove: true,
    });
    expect(useObservatoryStore.getState().act10View).toBe("ccc-aeons");
    expect(useObservatoryStore.getState().directorPresetId).toBe("aeon-horizon");
  });
});
