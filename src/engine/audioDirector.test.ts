import { afterEach, describe, expect, it, vi } from "vitest";
import { ACT_MOTIFS, THEME_MOTIFS } from "./audio/motifs";
import { CosmicAudioEngine, setGlobalVoiceDucking } from "./cosmicAudio";
import { createTomokoVisibilityController } from "../hooks/useTomokoSpeech";

describe("Audio director", () => {
  const engine = new CosmicAudioEngine();
  afterEach(() => {
    engine.dispose();
    setGlobalVoiceDucking(false);
    vi.unstubAllGlobals();
  });

  it("reports the selected soundtrack tempo, including automatic act overrides", () => {
    expect(engine.getDiagnostics()).toMatchObject({ enabled: false, rms: 0, stepCount: 0 });
    for (const profile of Object.values(ACT_MOTIFS)) {
      expect(profile.bpm).toBe(THEME_MOTIFS[profile.flavor].bpm);
    }
    engine.setTheme("auto");
    engine.update("red-coast");
    expect(engine.getDiagnostics()).toMatchObject({ activeTrack: "red-coast", bpm: 66 });
    engine.update("photoid-time");
    expect(engine.getDiagnostics()).toMatchObject({ activeTrack: "photoid-time", bpm: 92 });
    engine.update("photoid-time", 0, 1, { act: "photoid-time", era: "black-domain" });
    expect(engine.getDiagnostics().activeTrack).toBe("black-domain");
    for (const [theme, bpm] of [["kino-pulse", 124], ["interstellar", 92]] as const) {
      engine.setTheme(theme);
      expect(engine.getDiagnostics()).toMatchObject({ theme, bpm, activeTrack: theme });
    }
  });

  it("ducks music independently of user volume and detaches on dispose", () => {
    const target = vi.fn();
    const param = () => ({ value: 1, cancelAndHoldAtTime: vi.fn(), setTargetAtTime: target });
    class Context extends EventTarget {
      currentTime = 0;
      state = "running";
      destination = {};
      createGain() { return { gain: param(), connect: vi.fn(), disconnect: vi.fn() }; }
      createBiquadFilter() { return { ...this.createGain(), frequency: param(), Q: param() }; }
      createAnalyser() { return { ...this.createGain(), getFloatTimeDomainData: vi.fn() }; }
      async close() {}
      async resume() {}
    }
    vi.stubGlobal("window", Object.assign(new EventTarget(), { AudioContext: Context }));
    vi.stubGlobal("document", new EventTarget());
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    engine.toggleFromUserGesture(true, "red-coast", 0.7);
    setGlobalVoiceDucking(true);
    expect(target).toHaveBeenLastCalledWith(0.22, 0, 0.09);
    expect(engine.getDiagnostics().volume).toBe(0.7);
    engine.dispose();
    target.mockClear();
    setGlobalVoiceDucking(false);
    expect(target).not.toHaveBeenCalled();
    expect(engine.getDiagnostics()).toMatchObject({ enabled: false, state: "uninitialized" });
  });
});

import { AUDIO_THEME_IDS } from "../state/observatoryStore";

describe("audio director contracts", () => {
  it("wires every canonical soundtrack cue", () => {
    expect(AUDIO_THEME_IDS).toHaveLength(10);
    expect(AUDIO_THEME_IDS).toContain("red-coast-elegy");
    expect(AUDIO_THEME_IDS).toContain("droplet-menace");
    expect(AUDIO_THEME_IDS).toContain("bunker-requiem");
    expect(AUDIO_THEME_IDS).toContain("arrival-eternity");
  });

  it("pauses and restores Tomoko at the same position, while rejecting a changed act", async () => {
    let hidden = false;
    let actKey = "en:red-coast";
    let ducked = true;
    const audio = {
      paused: false,
      currentTime: 12.5,
      pause: vi.fn(() => { audio.paused = true; }),
      play: vi.fn(async () => { audio.paused = false; }),
    };
    const controller = createTomokoVisibilityController(
      () => audio,
      () => actKey,
      () => !hidden,
      (value) => { ducked = value; },
    );
    hidden = true;
    controller.onVisibilityChange("hidden");
    expect(audio.pause).toHaveBeenCalledOnce();
    expect(ducked).toBe(false);
    audio.currentTime = 99;
    hidden = false;
    controller.onVisibilityChange("visible");
    await Promise.resolve();
    expect(audio.currentTime).toBe(12.5);
    expect(audio.play).toHaveBeenCalledOnce();
    expect(ducked).toBe(true);

    hidden = true;
    audio.paused = false;
    audio.currentTime = 21;
    controller.onVisibilityChange("hidden");
    actKey = "en:droplet";
    hidden = false;
    controller.onVisibilityChange("visible");
    expect(audio.play).toHaveBeenCalledOnce();
  });
});
