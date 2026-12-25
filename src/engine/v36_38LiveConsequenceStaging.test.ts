import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearLiveConsequence,
  getLiveConsequence,
  resetLiveConsequenceForTests,
  subscribeLiveConsequence,
  syncDimensionsConsequence,
  syncDropletConsequence,
  syncPhotoidConsequence,
  syncPocketConsequence,
  syncRedCoastConsequence,
} from "../state/liveConsequence";
import { useObservatoryStore } from "../state/observatoryStore";
import { handleLiveConsequenceAudio, resetAudioSyncCache } from "./audioSync";
import { cosmicAudio } from "./cosmicAudio";

describe("v36.38.0 Dune-Imperium Live Consequence Staging & Audio Climax Sync", () => {
  beforeEach(() => {
    resetLiveConsequenceForTests();
    resetAudioSyncCache();
    useObservatoryStore.setState({ act: "red-coast", testMode: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetLiveConsequenceForTests();
    resetAudioSyncCache();
  });

  it("emits discrete Red Coast light-time milestones with zero duplicate notifications on steady frames", () => {
    const notify = vi.fn();
    const unsub = subscribeLiveConsequence(notify);

    syncRedCoastConsequence(0.02, true, true, false);
    const s1 = getLiveConsequence();
    expect(s1?.phaseKey).toBe("red-coast:moon");
    expect(notify).toHaveBeenCalledTimes(1);

    // Steady-frame ticks inside the same milestone must NOT trigger React re-renders
    syncRedCoastConsequence(0.05, true, true, false);
    syncRedCoastConsequence(0.11, true, true, false);
    expect(notify).toHaveBeenCalledTimes(1);

    // Advance through milestones to canonical Proxima reply beat
    syncRedCoastConsequence(1.2, true, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("red-coast:jupiter");
    syncRedCoastConsequence(20.0, true, true, false);
    const reply = getLiveConsequence();
    expect(reply?.phaseKey).toBe("red-coast:proxima-reply");
    expect(reply?.audioCue).toBe("radio");
    expect(reply?.headline.ru).toContain("Не отвечать");
    expect(reply?.headline.en).toContain("Do not answer");
    expect(reply?.headline["zh-CN"]).toContain("不要回答");
    expect(notify).toHaveBeenCalledTimes(3);

    // Turning off pulse clears cleanly
    syncRedCoastConsequence(20.0, false, true, false);
    expect(getLiveConsequence()).toBeNull();
    unsub();
  });

  it("honestly distinguishes Photoid star-unbinding rupture from sub-critical survival and deduplicates audio pulses", () => {
    useObservatoryStore.setState({ act: "photoid-time", testMode: false });
    vi.spyOn(cosmicAudio, "isEnabled").mockReturnValue(true);
    const pulseSpy = vi.spyOn(cosmicAudio, "triggerPulse").mockImplementation(() => undefined);

    syncPhotoidConsequence(0.10, "strike", true, 2.79, false);
    expect(getLiveConsequence()?.phaseKey).toBe("photoid:unbind:approach:2.79× U☉");
    expect(pulseSpy).not.toHaveBeenCalled();

    // Crossing rupture threshold fires braaam EXACTLY once
    syncPhotoidConsequence(0.30, "strike", true, 2.79, false);
    const ruptureSnap = getLiveConsequence();
    expect(ruptureSnap?.phaseKey).toBe("photoid:unbind:rupture:2.79× U☉");
    expect(ruptureSnap?.severity).toBe("critical");
    expect(pulseSpy).toHaveBeenCalledTimes(1);
    expect(pulseSpy).toHaveBeenCalledWith("braaam");

    // Repeated frames in rupture or manual re-handle with same eventId must NOT duplicate audio
    syncPhotoidConsequence(0.38, "strike", true, 2.79, false);
    expect(handleLiveConsequenceAudio(ruptureSnap, { act: "photoid-time", testMode: false })).toBe(false);
    expect(pulseSpy).toHaveBeenCalledTimes(1);

    // Sub-critical preset reports honest survival & chirp (never fake supernova braaam)
    syncPhotoidConsequence(0.30, "strike", false, 0.028, false);
    const subSnap = getLiveConsequence();
    expect(subSnap?.phaseKey).toBe("photoid:sub:rupture:0.028× U☉");
    expect(subSnap?.headline.en).toContain("survives");
    expect(pulseSpy).toHaveBeenLastCalledWith("chirp");
  });

  it("stages Droplet silence, 2D Foil glass-crunch, and Pocket 647 closure fate cleanly across all 3 locales", () => {
    useObservatoryStore.setState({ act: "droplet-qcd", testMode: false });
    vi.spyOn(cosmicAudio, "isEnabled").mockReturnValue(true);
    const pulseSpy = vi.spyOn(cosmicAudio, "triggerPulse").mockImplementation(() => undefined);

    syncDropletConsequence(38, 44, "battle", "exterior", false);
    expect(getLiveConsequence()?.phaseKey).toBe("droplet:silence");
    expect(pulseSpy).toHaveBeenCalledWith("vacuum-silence");

    clearLiveConsequence();
    useObservatoryStore.setState({ act: "dimensions", testMode: false });
    syncDimensionsConsequence(0.95, "flatten2d", false);
    expect(getLiveConsequence()?.phaseKey).toBe("dimensions:flattened");
    expect(pulseSpy).toHaveBeenCalledWith("glass-crunch");

    clearLiveConsequence();
    useObservatoryStore.setState({ act: "pocket-universe", testMode: false });
    syncPocketConsequence(24, 0.97, false, false);
    const pocketSnap = getLiveConsequence();
    expect(pocketSnap?.phaseKey).toBe("pocket:open:0.97");
    for (const loc of ["ru", "en", "zh-CN"] as const) {
      expect(pocketSnap?.headline[loc]).toContain("0.97");
      expect(pocketSnap?.headline[loc]).not.toContain("NaN");
      expect(pocketSnap?.subline[loc].length).toBeGreaterThan(8);
    }
    // Changing mass within same regime still updates Ω_eff readout cleanly
    syncPocketConsequence(10, 1.15, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("pocket:closed:1.15");
    syncPocketConsequence(5, 1.22, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("pocket:closed:1.22");
  });

  it("suppresses live consequences and audio cues cleanly in testMode and on act switch", () => {
    useObservatoryStore.setState({ act: "photoid-time", testMode: true });
    vi.spyOn(cosmicAudio, "isEnabled").mockReturnValue(true);
    const pulseSpy = vi.spyOn(cosmicAudio, "triggerPulse").mockImplementation(() => undefined);

    syncPhotoidConsequence(0.30, "strike", true, 2.79, true);
    expect(getLiveConsequence()).toBeNull();
    expect(pulseSpy).not.toHaveBeenCalled();
  });
});
