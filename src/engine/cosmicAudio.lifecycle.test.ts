import { afterEach, describe, expect, it, vi } from "vitest";
import { CosmicAudioEngine } from "./cosmicAudio";

const parameter = (value = 1) => ({
  value,
  cancelAndHoldAtTime: vi.fn(),
  cancelScheduledValues: vi.fn(),
  setValueAtTime: vi.fn(),
  setTargetAtTime: vi.fn(),
  linearRampToValueAtTime: vi.fn(),
  exponentialRampToValueAtTime: vi.fn(),
});

class FakeSource {
  onended: (() => void) | null = null;
  starts = 0;
  stops = 0;
  disconnects = 0;
  connect = vi.fn();
  disconnect = vi.fn(() => { this.disconnects++; });
  start = vi.fn(() => { this.starts++; });
  stop = vi.fn(() => { this.stops++; });
}

class FakeContext extends EventTarget {
  currentTime = 0;
  state = "running";
  destination = {};
  sampleRate = 48000;
  sources: FakeSource[] = [];
  createGain() { return { gain: parameter(), connect: vi.fn(), disconnect: vi.fn() }; }
  createBiquadFilter() { return { ...this.createGain(), frequency: parameter(15100), Q: parameter() }; }
  createAnalyser() { return { ...this.createGain(), fftSize: 0, getFloatTimeDomainData: vi.fn() }; }
  createBufferSource() { const source = new FakeSource(); this.sources.push(source); return source; }
  async decodeAudioData() { return {} as AudioBuffer; }
  async resume() { this.state = "running"; }
  async suspend() { this.state = "suspended"; }
  async close() { this.state = "closed"; }
}

describe("cosmic audio lifecycle", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps disabled audio at zero live sources and invalidates pending track starts", async () => {
    const context = new FakeContext();
    vi.stubGlobal("window", Object.assign(new EventTarget(), { AudioContext: class { constructor() { return context; } } }));
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }));
    const engine = new CosmicAudioEngine();

    engine.toggleFromUserGesture(true, "red-coast", 0.7);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(context.sources.filter((source) => source.starts > source.stops)).toHaveLength(1);

    engine.update("droplet-qcd");
    engine.toggleFromUserGesture(false, "droplet-qcd", 0.7);
    expect(context.sources.every((source) => source.starts === source.stops)).toBe(true);
    engine.dispose();
    expect(context.sources.every((source) => source.disconnects > 0)).toBe(true);
  });

  it("settles A to B to A with exactly one live playback", async () => {
    const context = new FakeContext();
    vi.stubGlobal("window", Object.assign(new EventTarget(), { AudioContext: class { constructor() { return context; } } }));
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }));
    const engine = new CosmicAudioEngine();
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
    const live = () => context.sources.filter((source) => source.starts > source.stops);

    engine.toggleFromUserGesture(true, "red-coast", 0.7);
    await flush();
    engine.update("droplet-qcd");
    await flush();
    expect(live()).toHaveLength(1);
    engine.update("red-coast");
    await flush();
    expect(live()).toHaveLength(1);
    engine.dispose();
    expect(live()).toHaveLength(0);
  });
});
