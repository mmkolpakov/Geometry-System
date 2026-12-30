import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CANON_MANIFEST } from "../content/canonManifest";
import { resetAudioSyncCache, syncAudioFromState } from "../engine/audioSync";
import { cosmicAudio } from "../engine/cosmicAudio";
import { triggerActPhenomenon } from "../ui/hud/actPhenomenon";
import { syncDarkForestConsequence } from "./consequences/darkForest";
import { syncDropletConsequence } from "./consequences/droplet";
import { syncGeometryCosmosConsequence } from "./consequences/geometryCosmos";
import { syncPhotoidConsequence } from "./consequences/photoid";
import {
  advanceRedCoastLightPulseHours,
  RED_COAST_MAX_PULSE_HOURS,
  syncRedCoastConsequence,
} from "./consequences/redCoast";
import { syncRedemptionConsequence } from "./consequences/redemption";
import { syncSurfaceSkyConsequence } from "./consequences/surfaceSky";
import { syncThreeSunsConsequence } from "./consequences/threeSuns";
import {
  clearLiveConsequence,
  DEFAULT_CONSEQUENCE_MIN_DWELL_MS,
  getLiveConsequence,
  isCurrentConsequencePhase,
  publishLiveConsequence,
  resetLiveConsequenceForTests,
  subscribeLiveConsequence,
} from "./liveConsequence";
import { useObservatoryStore } from "./observatoryStore";
import { hasActCosmicScar } from "../ui/SagaMapOverlay";
import {
  clearCosmicMemoryStorage,
  COSMIC_MEMORY_STORAGE_KEY,
  DEFAULT_COSMIC_MEMORY,
  readCosmicMemoryStorage,
  writeCosmicMemoryStorage,
} from "./observatoryStore";

describe("store consequence staging", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T00:00:00Z"));
    resetLiveConsequenceForTests();
  });

  afterEach(() => {
    resetLiveConsequenceForTests();
    vi.useRealTimers();
  });

  it("Act 02 (three-suns) applies Schmitt-trigger hysteresis and fires chirp once on chaotic bifurcation", () => {
    syncThreeSunsConsequence(0.01, 0.001, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("three-suns:coherent");

    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
    syncThreeSunsConsequence(0.12, 0.001, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("three-suns:diverging");
    // Hysteresis holds diverging until dropping below 0.04
    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
    syncThreeSunsConsequence(0.05, 0.001, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("three-suns:diverging");

    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
    syncThreeSunsConsequence(0.52, 0.001, true, false);
    const chaotic = getLiveConsequence();
    expect(chaotic?.phaseKey).toBe("three-suns:chaotic");
    expect(chaotic?.audioCue).toBe("chirp");

    // Hysteresis holds chaotic down to 0.30; dipping below 0.30 and returning does NOT refire chirp
    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
    syncThreeSunsConsequence(0.34, 0.001, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("three-suns:chaotic");
    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
    syncThreeSunsConsequence(0.20, 0.001, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("three-suns:diverging");
    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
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

    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
    syncSurfaceSkyConsequence(340, 2, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("surface:hot");
    // Hysteresis holds hot down to 300 K
    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
    syncSurfaceSkyConsequence(308, 2, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("surface:hot");

    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
    syncSurfaceSkyConsequence(360, 3, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("surface:syzygy");
    expect(getLiveConsequence()?.audioCue).toBe("braaam");

    // Leaving and re-entering syzygy does not spam braaam
    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
    syncSurfaceSkyConsequence(260, 1, true, false);
    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
    syncSurfaceSkyConsequence(355, 3, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("surface:syzygy");
    expect(getLiveConsequence()?.audioCue).toBeUndefined();

    // Cold hysteresis (<230 enter, >250 exit) and invalid <=0 clears
    clearLiveConsequence("surface-sky");
    syncSurfaceSkyConsequence(215, 0, true, false);
    expect(getLiveConsequence()?.phaseKey).toBe("surface:cold");
    vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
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

  it("enforces minimum dwell on rapid phase sequences (latest-wins queue) with zero sub-second flash", () => {
    const notify = vi.fn();
    const unsub = subscribeLiveConsequence(notify);
    try {
      syncRedCoastConsequence(0.02, true, true, false);
      expect(getLiveConsequence()?.phaseKey).toBe("red-coast:moon");
      expect(notify).toHaveBeenCalledTimes(1);

      // Rapid transitions inside dwell window stay held on moon without flashing sun-mars
      vi.advanceTimersByTime(63);
      syncRedCoastConsequence(0.25, true, true, false);
      expect(getLiveConsequence()?.phaseKey).toBe("red-coast:moon");
      expect(isCurrentConsequencePhase("red-coast", "red-coast:sun-mars")).toBe(true);
      expect(notify).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(186);
      syncRedCoastConsequence(1.2, true, true, false);
      expect(getLiveConsequence()?.phaseKey).toBe("red-coast:moon");
      expect(isCurrentConsequencePhase("red-coast", "red-coast:jupiter")).toBe(true);
      expect(notify).toHaveBeenCalledTimes(1);

      // Just before dwell completes, moon is still shown
      vi.advanceTimersByTime(DEFAULT_CONSEQUENCE_MIN_DWELL_MS - 63 - 186 - 1);
      expect(getLiveConsequence()?.phaseKey).toBe("red-coast:moon");
      expect(notify).toHaveBeenCalledTimes(1);

      // Exactly at dwell boundary, latest queued phase (jupiter) promotes cleanly
      vi.advanceTimersByTime(1);
      expect(getLiveConsequence()?.phaseKey).toBe("red-coast:jupiter");
      expect(notify).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      unsub();
    }
  });

  it("suppresses threshold chatter (A -> B -> A within dwell cancels pending B cleanly)", () => {
    const notify = vi.fn();
    const unsub = subscribeLiveConsequence(notify);
    try {
      syncSurfaceSkyConsequence(340, 2, true, false);
      expect(getLiveConsequence()?.phaseKey).toBe("surface:hot");
      expect(notify).toHaveBeenCalledTimes(1);

      // Brief grazing 3rd sun triggers syzygy for 300 ms, then drops back to 2 suns
      vi.advanceTimersByTime(400);
      syncSurfaceSkyConsequence(345, 3, true, false);
      expect(getLiveConsequence()?.phaseKey).toBe("surface:hot");
      expect(vi.getTimerCount()).toBe(1);

      vi.advanceTimersByTime(300);
      syncSurfaceSkyConsequence(342, 2, true, false);
      expect(vi.getTimerCount()).toBe(0);
      expect(getLiveConsequence()?.phaseKey).toBe("surface:hot");

      // Advancing past dwell must never promote the cancelled syzygy phase
      vi.advanceTimersByTime(10_000);
      expect(getLiveConsequence()?.phaseKey).toBe("surface:hot");
      expect(notify).toHaveBeenCalledTimes(1);
    } finally {
      unsub();
    }
  });

  it("switches immediately on act change, clearLiveConsequence, or immediate:true and leaves zero leaked timers", () => {
    const copy = { ru: "r", en: "e", "zh-CN": "z" };
    publishLiveConsequence({
      act: "red-coast",
      phaseKey: "red-coast:moon",
      severity: "calm",
      headline: copy,
      subline: copy,
    });
    vi.advanceTimersByTime(100);
    publishLiveConsequence({
      act: "red-coast",
      phaseKey: "red-coast:jupiter",
      severity: "escalating",
      headline: copy,
      subline: copy,
    });
    expect(vi.getTimerCount()).toBe(1);

    // Explicit immediate override publishes immediately and cancels pending timer
    publishLiveConsequence({
      act: "red-coast",
      phaseKey: "red-coast:proxima-reply",
      severity: "memorial",
      immediate: true,
      headline: copy,
      subline: copy,
    });
    expect(getLiveConsequence()?.phaseKey).toBe("red-coast:proxima-reply");
    expect(vi.getTimerCount()).toBe(0);

    // Queue another same-act transition, then switch act -> immediate publish, zero leaked timer
    publishLiveConsequence({
      act: "red-coast",
      phaseKey: "red-coast:pluto",
      severity: "escalating",
      headline: copy,
      subline: copy,
    });
    expect(vi.getTimerCount()).toBe(1);
    publishLiveConsequence({
      act: "three-suns",
      phaseKey: "three-suns:coherent",
      severity: "calm",
      headline: copy,
      subline: copy,
    });
    expect(getLiveConsequence()?.act).toBe("three-suns");
    expect(vi.getTimerCount()).toBe(0);

    // Queue transition and verify clearLiveConsequence + resetLiveConsequenceForTests leak 0 timers
    publishLiveConsequence({
      act: "three-suns",
      phaseKey: "three-suns:diverging",
      severity: "escalating",
      headline: copy,
      subline: copy,
    });
    expect(vi.getTimerCount()).toBe(1);
    clearLiveConsequence("three-suns");
    expect(getLiveConsequence()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);

    publishLiveConsequence({
      act: "droplet-qcd",
      phaseKey: "droplet:formation",
      severity: "calm",
      headline: copy,
      subline: copy,
    });
    publishLiveConsequence({
      act: "droplet-qcd",
      phaseKey: "droplet:breach",
      severity: "critical",
      headline: copy,
      subline: copy,
    });
    expect(vi.getTimerCount()).toBe(1);
    resetLiveConsequenceForTests();
    expect(getLiveConsequence()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("paces Act 01 Red Coast wavefront smoothly (>=3.8s per milestone) and holds terminal Proxima reply without looping", () => {
    let h = 0;
    const dt = 1 / 60;
    const phaseDurations = new Map<string, number>();

    for (let step = 0; step < 60 * 40; step++) {
      syncRedCoastConsequence(h, true, true, false);
      const currentKey = getLiveConsequence()?.phaseKey ?? "none";
      phaseDurations.set(currentKey, (phaseDurations.get(currentKey) ?? 0) + dt);
      h = advanceRedCoastLightPulseHours(h, dt);
      vi.advanceTimersByTime(1000 / 60);
    }

    // Reaches and clamps at terminal 26 h (never wraps back to 0)
    expect(h).toBe(RED_COAST_MAX_PULSE_HOURS);
    expect(advanceRedCoastLightPulseHours(h, 5)).toBe(RED_COAST_MAX_PULSE_HOURS);
    expect(getLiveConsequence()?.phaseKey).toBe("red-coast:proxima-reply");

    // Every single milestone remained readable for >= 3.8 s (no 63 ms or 186 ms flashes)
    expect(phaseDurations.get("red-coast:moon") ?? 0).toBeGreaterThanOrEqual(3.8);
    expect(phaseDurations.get("red-coast:sun-mars") ?? 0).toBeGreaterThanOrEqual(3.8);
    expect(phaseDurations.get("red-coast:jupiter") ?? 0).toBeGreaterThanOrEqual(3.8);
    expect(phaseDurations.get("red-coast:pluto") ?? 0).toBeGreaterThanOrEqual(3.8);
    expect(phaseDurations.get("red-coast:proxima-reply") ?? 0).toBeGreaterThanOrEqual(10);
  });

  it("suppresses Act 06 Photoid 367ms penetration flash and prevents loop-wrap audio spam in Acts 04 & 06", () => {
    // Act 06: 10.5 s strike cycle — penetration (0.205..0.240) lasts only 367 ms and must not flash
    const seenPhotoidPhases: string[] = [];
    const photoidCues: string[] = [];
    const unsub = subscribeLiveConsequence(() => {
      const snap = getLiveConsequence();
      if (!snap) return;
      seenPhotoidPhases.push(snap.phaseKey);
      if (snap.audioCue) photoidCues.push(snap.audioCue);
    });
    try {
      const dt = 0.05;
      for (let t = 0; t < 24; t += dt) {
        const cycle = (t / 10.5) % 1;
        syncPhotoidConsequence(cycle, "strike", true, 2.79, false);
        vi.advanceTimersByTime(dt * 1000);
      }
      expect(seenPhotoidPhases.some((k) => k.includes(":penetration:"))).toBe(false);
      // Across >2 full 10.5 s loops, braaam fires once instead of repeating every 10.5 s
      expect(photoidCues).toEqual(["braaam"]);
    } finally {
      unsub();
    }

    // Act 04: across >2 full 22 s Droplet battle loops, chirp & vacuum-silence each fire once
    clearLiveConsequence();
    const dropletCues: string[] = [];
    const unsubDroplet = subscribeLiveConsequence(() => {
      const snap = getLiveConsequence();
      if (snap?.audioCue) dropletCues.push(snap.audioCue);
    });
    try {
      const dt = 0.25;
      for (let t = 0; t < 50; t += dt) {
        syncDropletConsequence(t % 22, 22, "battle", "exterior", false);
        vi.advanceTimersByTime(dt * 1000);
      }
      expect(dropletCues).toEqual(["chirp", "vacuum-silence"]);
    } finally {
      unsubDroplet();
    }
  });

  it("describes Photoid energy as a binding lower-bound exceedance", () => {
    for (const cycle of [0.30, 0.70]) {
      clearLiveConsequence();
      syncPhotoidConsequence(cycle, "strike", true, 2.79, false);
      const headline = getLiveConsequence()?.headline;
      expect(headline?.en).toMatch(/binding-energy lower bound/i);
      expect(headline?.ru).toContain("нижняя оценка энергии связи");
      expect(headline?.["zh-CN"]).toContain("引力结合能下界");
      for (const text of Object.values(headline ?? {})) {
        expect(text).toContain("Eₖ ≥ U☉");
        expect(text).not.toMatch(/Core unbound|Star destroyed|Разрыв ядра|Звезда разрушена|核心瓦解|恒星已毁灭/);
      }
    }
  });
});

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

describe("persistent cosmic memory", () => {
  const originalStorageDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  let mockStorage: MemoryStorage;

  beforeEach(() => {
    mockStorage = new MemoryStorage();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: () => mockStorage,
    });
    useObservatoryStore.getState().patch({ testMode: false });
    useObservatoryStore.getState().resetCosmicMemory();
  });

  afterEach(() => {
    if (originalStorageDescriptor) {
      Object.defineProperty(globalThis, "localStorage", originalStorageDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, "localStorage");
    }
    useObservatoryStore.getState().patch({ testMode: false });
    useObservatoryStore.getState().resetCosmicMemory();
  });

  it("persists validated v1 cosmicMemory across reloads and clears cleanly on reset", () => {
    useObservatoryStore.getState().recordCosmicMemory({
      redCoastTransmitted: true,
      photoidStarShattered: true,
      pocketMassFate: "closed-rebirth",
    });

    const loaded = readCosmicMemoryStorage(false);
    expect(loaded).toEqual({
      redCoastTransmitted: true,
      dropletFleetSilenced: false,
      photoidStarShattered: true,
      foilCollapseWitnessed: false,
      pocketMassFate: "closed-rebirth",
    });

    useObservatoryStore.getState().resetCosmicMemory();
    expect(mockStorage.getItem(COSMIC_MEMORY_STORAGE_KEY)).toBeNull();
    expect(readCosmicMemoryStorage(false)).toEqual(DEFAULT_COSMIC_MEMORY);
  });

  it("discards malformed JSON, wrong schema versions, and invalid enum fields safely", () => {
    mockStorage.setItem(COSMIC_MEMORY_STORAGE_KEY, "{not valid json");
    expect(readCosmicMemoryStorage(false)).toEqual(DEFAULT_COSMIC_MEMORY);

    mockStorage.setItem(
      COSMIC_MEMORY_STORAGE_KEY,
      JSON.stringify({ version: 99, redCoastTransmitted: true }),
    );
    expect(readCosmicMemoryStorage(false)).toEqual(DEFAULT_COSMIC_MEMORY);

    mockStorage.setItem(
      COSMIC_MEMORY_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        redCoastTransmitted: "yes",
        dropletFleetSilenced: true,
        pocketMassFate: "corrupt-fate",
      }),
    );
    expect(readCosmicMemoryStorage(false)).toEqual({
      ...DEFAULT_COSMIC_MEMORY,
      dropletFleetSilenced: true,
      pocketMassFate: "pending",
    });
  });

  it("never reads, writes, or clears storage when testMode is active and survives throwing Safari getters", () => {
    writeCosmicMemoryStorage(
      { ...DEFAULT_COSMIC_MEMORY, redCoastTransmitted: true },
      false,
    );
    expect(readCosmicMemoryStorage(true)).toEqual(DEFAULT_COSMIC_MEMORY);

    writeCosmicMemoryStorage(
      { ...DEFAULT_COSMIC_MEMORY, foilCollapseWitnessed: true },
      true,
    );
    expect(readCosmicMemoryStorage(false).foilCollapseWitnessed).toBe(false);

    clearCosmicMemoryStorage(true);
    expect(mockStorage.getItem(COSMIC_MEMORY_STORAGE_KEY)).not.toBeNull();

    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: () => {
        throw new DOMException("SecurityError", "SecurityError");
      },
    });
    expect(() => readCosmicMemoryStorage(false)).not.toThrow();
    expect(readCosmicMemoryStorage(false)).toEqual(DEFAULT_COSMIC_MEMORY);
    expect(() =>
      writeCosmicMemoryStorage(DEFAULT_COSMIC_MEMORY, false),
    ).not.toThrow();
    expect(() => clearCosmicMemoryStorage(false)).not.toThrow();
  });

  it("maps only the 5 scarred acts to golden pips in SagaMap and hides them in testMode", () => {
    const mem = {
      redCoastTransmitted: true,
      dropletFleetSilenced: false,
      photoidStarShattered: true,
      foilCollapseWitnessed: false,
      pocketMassFate: "open-heatdeath" as const,
    };
    expect(hasActCosmicScar("red-coast", mem, false)).toBe(true);
    expect(hasActCosmicScar("droplet-qcd", mem, false)).toBe(false);
    expect(hasActCosmicScar("photoid-time", mem, false)).toBe(true);
    expect(hasActCosmicScar("pocket-universe", mem, false)).toBe(true);
    expect(hasActCosmicScar("three-suns", mem, false)).toBe(false);
    expect(hasActCosmicScar("red-coast", mem, true)).toBe(false);
  });
});
