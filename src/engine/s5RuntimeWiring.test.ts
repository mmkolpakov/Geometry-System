import { afterEach, describe, expect, it, vi } from "vitest";
import { getLookProfile } from "../data/lookProfiles";
import { getActEnvironmentBase } from "../data/sceneProfiles";
import { computePhysicsAudioModulation } from "./audioSync";
import { CosmicAudioEngine } from "./cosmicAudio";
import {
  buildAuditSnapshot,
  type ObservatoryTelemetryDeps,
} from "./runner/observatoryTelemetry";
import { useObservatoryStore } from "../state/observatoryStore";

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
  connect = vi.fn();
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
  loop = false;
  buffer: AudioBuffer | undefined;
}

class FakeContext extends EventTarget {
  currentTime = 0;
  state = "running";
  destination = {};
  sampleRate = 48000;
  gains: ReturnType<typeof parameter>[] = [];
  filters: ReturnType<typeof parameter>[] = [];
  async decodeAudioData() { return {} as AudioBuffer; }
  async resume() {}
  async suspend() {}
  async close() {}
  createGain() {
    const gain = parameter();
    this.gains.push(gain);
    return { gain, connect: vi.fn(), disconnect: vi.fn() };
  }
  createBiquadFilter() {
    const frequency = parameter(15100);
    this.filters.push(frequency);
    return {
      ...this.createGain(),
      frequency,
      Q: parameter(),
      type: "lowpass",
    };
  }
  createAnalyser() {
    return {
      ...this.createGain(),
      fftSize: 0,
      getFloatTimeDomainData: vi.fn(),
    };
  }
  createBufferSource() { return new FakeSource(); }
}

type EngineInternals = {
  active: { studio: boolean; gain: { gain: ReturnType<typeof parameter> } } | null;
  vacuum: { gain: ReturnType<typeof parameter> } | null;
  physicsGain: { gain: ReturnType<typeof parameter> } | null;
  filter: { frequency: ReturnType<typeof parameter> } | null;
};

describe("S5 runtime look and audio wiring", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses lookProfiles in scene resolution and audit telemetry", () => {
    const look = getLookProfile("pocket-universe");
    const environment = getActEnvironmentBase("pocket-universe");
    expect(environment.bloomStrength).toBe(look.lighting.bloomStrength);
    expect(environment.toneMappingExposure).toBe(look.lighting.exposure);
    expect(environment.environmentPreset).toBe(look.background.environmentPreset);

    let renderedAct = "red-coast";
    let renderFrame = 10;
    let clear = [0.01, 0.02, 0.03];
    const renderer = {
      info: { render: { calls: 1, triangles: 2 }, memory: { geometries: 3, textures: 4 } },
      toneMappingExposure: 0.7,
      getClearColor: (color: { setRGB: (r: number, g: number, b: number) => void }) =>
        color.setRGB(clear[0], clear[1], clear[2]),
    };
    const deps = {
      version: "test",
      renderer,
      camera: {
        position: { x: 1, y: 2, z: 3 },
        fov: 40,
        near: 0.1,
        far: 100,
        view: null,
      },
      cameraRig: {
        controls: { target: { x: 0, y: 0, z: 0 } },
      },
      ctx: {},
      post: { lastSceneDrawCalls: 0, lastSceneTriangles: 0 },
      assets: { getAssetTelemetry: () => ({}) },
      sceneLoader: { controllers: new Map() },
      labels: [],
      getRenderedState: () => ({ act: renderedAct }),
      getRenderFrame: () => renderFrame,
      getProfileSource: () => "bundled",
      getClarityBeat: () => null,
      glRendererName: "test",
    } as unknown as ObservatoryTelemetryDeps;

    const first = buildAuditSnapshot(deps);
    expect(first.temporalStability.stable).toBe(true);
    renderedAct = "pocket-universe";
    renderFrame = 11;
    renderer.toneMappingExposure = 1.45;
    clear = [0.4, 0.35, 0.3];
    const switched = buildAuditSnapshot(deps);
    expect(switched.lookProfile).toBe(look);
    expect(switched.temporalStability).toMatchObject({ stable: true, flickerSpikes: 0 });

    let spikeFrame = 12;
    renderer.toneMappingExposure = 0.7;
    const spikeDeps = { ...deps, getRenderFrame: () => spikeFrame };
    const spikeStart = buildAuditSnapshot(spikeDeps);
    expect(spikeStart.temporalStability).toMatchObject({ stable: true, flickerSpikes: 0 });
    spikeFrame = 13;
    renderer.toneMappingExposure = 1.45;
    const spike = buildAuditSnapshot(spikeDeps);
    expect(spike.temporalStability).toMatchObject({ stable: false, flickerSpikes: 1 });
  });

  it("isolates physics gain and keeps studio filters open", async () => {
    const context = new FakeContext();
    vi.stubGlobal("window", Object.assign(new EventTarget(), { AudioContext: class { constructor() { return context; } } }));
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }));
    const engine = new CosmicAudioEngine();
    engine.toggleFromUserGesture(true, "red-coast", 0.7);
    await new Promise((resolve) => setTimeout(resolve, 0));

    const internals = engine as unknown as EngineInternals;
    expect(internals.active?.studio).toBe(true);
    expect(internals.physicsGain).not.toBeNull();
    const activeGainCalls = internals.active!.gain.gain.setTargetAtTime.mock.calls.length;
    const vacuumCalls = internals.vacuum!.gain.setTargetAtTime.mock.calls.length;
    engine.update("red-coast", 0.25, 1, {
      act: "red-coast",
      physicsModulation: { cutoffHz: 2300, tensionLayerGain: 0.3, headroomGain: 0.9 },
    });
    expect(internals.active!.gain.gain.setTargetAtTime).toHaveBeenCalledTimes(activeGainCalls);
    expect(internals.vacuum!.gain.setTargetAtTime).toHaveBeenCalledTimes(vacuumCalls);
    expect(internals.physicsGain!.gain.setTargetAtTime).toHaveBeenCalled();
    expect(internals.filter!.frequency.setTargetAtTime.mock.lastCall?.[0]).toBeGreaterThan(9000);

    engine.triggerPulse("vacuum-silence");
    const vacuumAfterPulse = internals.vacuum!.gain.setTargetAtTime.mock.calls.length;
    engine.update("red-coast", 0.25, 1, {
      act: "red-coast",
      physicsModulation: { cutoffHz: 2300, tensionLayerGain: 0.3, headroomGain: 0.9 },
    });
    expect(internals.vacuum!.gain.setTargetAtTime).toHaveBeenCalledTimes(vacuumAfterPulse);

    const state = useObservatoryStore.getState();
    const flatten = computePhysicsAudioModulation(
      { ...state, act: "dimensions", flattenProgress: 1 },
      0.25,
    );
    engine.update("dimensions", 0.25, 1, { act: "dimensions", physicsModulation: flatten });
    const flattenedHz = internals.filter!.frequency.setTargetAtTime.mock.lastCall?.[0] as number;
    expect(flattenedHz).toBeLessThan(10_000);

    const blackDomain = computePhysicsAudioModulation(
      {
        ...state,
        act: "photoid-time",
        photoidMode: "dilation",
        dilationSpeedNines: 14,
        dilationRsRatio: 0.9,
      },
      0.25,
    );
    engine.update("photoid-time", 0.25, 1, {
      act: "photoid-time",
      era: "black-domain",
      physicsModulation: blackDomain,
    });
    const blackDomainHz = internals.filter!.frequency.setTargetAtTime.mock.lastCall?.[0] as number;
    expect(blackDomainHz).toBeLessThan(10_000);
    engine.dispose();
  });
});
