import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  resetLiveConsequenceForTests,
  syncDimensionsConsequence,
  syncDropletConsequence,
  syncPhotoidConsequence,
  syncPocketConsequence,
  syncRedCoastConsequence,
} from "../state/liveConsequence";
import {
  DEFAULT_COSMIC_MEMORY,
  useObservatoryStore,
  type LandmarkStar,
} from "../state/observatoryStore";
import { resetAudioSyncCache } from "./audioSync";
import { cosmicAudio } from "./cosmicAudio";
import { DarkForestScene } from "./scenes/DarkForestScene";
import { RedemptionCCCScene } from "./scenes/RedemptionCCCScene";
import { makeTestContext } from "./sceneTestContext";

const TEST_LANDMARKS: LandmarkStar[] = [
  {
    id: "proxima-cen",
    name: { ru: "Проксима Центавра", en: "Proxima Centauri", "zh-CN": "比邻星" },
    ra: 217.4,
    dec: -62.7,
    distLy: 4.2465,
    tempK: 3042,
    spectral: "M5.5Ve",
    absMag: 15.6,
    position: [4.2, 0.3, -1.1],
    highlight: true,
    note: { ru: "Ближайшая звезда", en: "Nearest star", "zh-CN": "最近恒星" },
  },
  {
    id: "187j3x1-ref",
    name: { ru: "187J3X1", en: "187J3X1", "zh-CN": "187J3X1" },
    ra: 120.0,
    dec: 15.0,
    distLy: 49.5,
    tempK: 5778,
    spectral: "G2V",
    absMag: 4.8,
    position: [32, 4, -24],
    highlight: true,
    note: { ru: "Заклятие Ло Цзи", en: "Luo Ji's spell", "zh-CN": "罗辑的咒语" },
  },
];

describe("v36.39.0 Persistent Cosmic Memory (Nightfall Sky Record)", () => {
  beforeEach(() => {
    resetLiveConsequenceForTests();
    resetAudioSyncCache();
    useObservatoryStore.setState({
      act: "dark-forest",
      testMode: false,
      radioYear: 2026,
      landmarks: TEST_LANDMARKS,
      cosmicMemory: { ...DEFAULT_COSMIC_MEMORY },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetLiveConsequenceForTests();
    resetAudioSyncCache();
    useObservatoryStore.getState().resetCosmicMemory();
  });

  it("records cosmic scars strictly from real physical consequences and never scars on sub-critical Photoid or testMode", () => {
    // Sub-critical Photoid must NOT scar the sky
    syncPhotoidConsequence(0.32, "strike", false, 0.028, false);
    expect(useObservatoryStore.getState().cosmicMemory.photoidStarShattered).toBe(false);

    // Canonical unbinding Photoid DOES scar the sky
    syncPhotoidConsequence(0.32, "strike", true, 2.79, false);
    expect(useObservatoryStore.getState().cosmicMemory.photoidStarShattered).toBe(true);

    // Red Coast, Droplet silence, 2D Foil collapse, and Pocket 647 closure record cleanly
    syncRedCoastConsequence(1.2, true, true, false);
    syncDropletConsequence(40, 44, "battle", "exterior", false);
    syncDimensionsConsequence(0.95, "flatten2d", false);
    syncPocketConsequence(24, 0.97, false, false);

    expect(useObservatoryStore.getState().cosmicMemory).toEqual({
      redCoastTransmitted: true,
      dropletFleetSilenced: true,
      photoidStarShattered: true,
      foilCollapseWitnessed: true,
      pocketMassFate: "open-heatdeath",
    });

    // Reset clears all scars back to pristine
    useObservatoryStore.getState().resetCosmicMemory();
    expect(useObservatoryStore.getState().cosmicMemory).toEqual(DEFAULT_COSMIC_MEMORY);

    // testMode blocks recording completely
    useObservatoryStore.setState({ testMode: true });
    useObservatoryStore.getState().recordCosmicMemory({ redCoastTransmitted: true });
    expect(useObservatoryStore.getState().cosmicMemory.redCoastTransmitted).toBe(false);
  });

  it("prevents duplicate Photoid braaam audio when ratioLabel changes inside the same rupture window", () => {
    useObservatoryStore.setState({ act: "photoid-time", testMode: false });
    vi.spyOn(cosmicAudio, "isEnabled").mockReturnValue(true);
    const pulseSpy = vi.spyOn(cosmicAudio, "triggerPulse").mockImplementation(() => undefined);

    syncPhotoidConsequence(0.28, "strike", true, 2.79, false);
    expect(pulseSpy).toHaveBeenCalledTimes(1);
    expect(pulseSpy).toHaveBeenCalledWith("braaam");

    // User nudges mass slider inside the same rupture stage -> telemetry updates, audio does NOT spam braaam
    syncPhotoidConsequence(0.34, "strike", true, 27.9, false);
    expect(pulseSpy).toHaveBeenCalledTimes(1);
  });

  it("awakens Proxima Return Echo and persistent 187J3X1 supernova remnant in DarkForestScene (Act 05)", () => {
    const ctx = makeTestContext();
    const scene = new DarkForestScene(ctx);
    const labels: Parameters<DarkForestScene["update"]>[4] = [];

    // Pristine sky at year 2026: neither echo nor remnant visible
    scene.update(0.016, 1.0, useObservatoryStore.getState(), ctx, labels);
    const diagPristine = scene.getDiagnostics(useObservatoryStore.getState());
    expect(diagPristine.metrics.memoryRedCoastEcho).toBe(false);
    expect(diagPristine.metrics.memoryPhotoidScar).toBe(false);

    // After Red Coast transmit + Photoid strike: both appear silently in the 2026 Gaia sky
    useObservatoryStore.getState().recordCosmicMemory({
      redCoastTransmitted: true,
      photoidStarShattered: true,
    });
    scene.update(0.016, 2.0, useObservatoryStore.getState(), ctx, labels);
    const diagScarred = scene.getDiagnostics(useObservatoryStore.getState());
    expect(diagScarred.metrics.memoryRedCoastEcho).toBe(true);
    expect(diagScarred.metrics.memoryPhotoidScar).toBe(true);

    // testMode isolates visual determinism cleanly
    useObservatoryStore.setState({ testMode: true });
    scene.update(0.016, 3.0, useObservatoryStore.getState(), ctx, labels);
    expect(scene.getDiagnostics(useObservatoryStore.getState()).metrics.memoryRedCoastEcho).toBe(false);
    scene.dispose(ctx);
  });

  it("adapts Act 10 RedemptionCCCScene Hawking rings and cosmic-web luminance to Pocket 647 closure fate", () => {
    const ctx = makeTestContext();
    const scene = new RedemptionCCCScene(ctx);
    const labels: Parameters<RedemptionCCCScene["update"]>[4] = [];
    useObservatoryStore.setState({ act: "redemption-time", act10View: "ccc-aeons", testMode: false });

    useObservatoryStore.getState().recordCosmicMemory({ pocketMassFate: "closed-rebirth" });
    scene.update(0.016, 1.0, useObservatoryStore.getState(), ctx, labels);
    const diagGold = scene.getDiagnostics(useObservatoryStore.getState());
    expect(diagGold.metrics.memoryPocketFate).toBe("closed-rebirth");
    const rings = (scene as unknown as { cccHawkingRings: THREE.Mesh[] }).cccHawkingRings;
    const goldHex = (rings[0].material as THREE.MeshBasicMaterial).color.getHexString();

    useObservatoryStore.getState().recordCosmicMemory({ pocketMassFate: "open-heatdeath" });
    scene.update(0.016, 2.0, useObservatoryStore.getState(), ctx, labels);
    const diagCold = scene.getDiagnostics(useObservatoryStore.getState());
    expect(diagCold.metrics.memoryPocketFate).toBe("open-heatdeath");
    const coldHex = (rings[0].material as THREE.MeshBasicMaterial).color.getHexString();

    expect(goldHex).not.toBe(coldHex);
    expect(goldHex).toBe("f4cb7e");
    expect(coldHex).toBe("5d84a8");
    scene.dispose(ctx);
  });
});
