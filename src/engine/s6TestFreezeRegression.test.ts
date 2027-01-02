import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useObservatoryStore } from "../state/observatoryStore";
import { parseObservatoryQuery } from "../state/observatoryUrlCodec";
import { NativeThreeRunner } from "./runner/NativeThreeRunner";

function frozenRunner(): NativeThreeRunner {
  const cameraRig = {
    controls: { target: new THREE.Vector3() },
    pushCinemaMicroPose: vi.fn(),
    popCinemaMicroPose: vi.fn(),
    isTransitioning: () => false,
    getTransitionTargetId: () => null,
  };
  let frame: ((nowMs: number) => void) | undefined;
  const domElement = {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    classList: { add: vi.fn(), remove: vi.fn() },
  };
  vi.stubGlobal("window", {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.stubGlobal("document", {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    querySelectorAll: vi.fn(() => []),
    querySelector: vi.fn(() => null),
    hidden: false,
  });
  vi.stubGlobal("navigator", {});
  vi.spyOn(performance, "now").mockReturnValue(0);
  const renderer = {
    xr: { isPresenting: false },
    domElement,
    info: { render: { calls: 0, triangles: 0, points: 0 }, memory: { geometries: 0, textures: 0 } },
    shadowMap: { enabled: false },
    setAnimationLoop: (callback: ((nowMs: number) => void) | null) => { frame = callback ?? undefined; },
  };
  const camera = new THREE.PerspectiveCamera();
  const options = {
    container: {},
    renderer,
    scene: new THREE.Scene(),
    post: {
      capturingWallpaper: false,
      applyPendingResize: vi.fn(),
      updateFrame: vi.fn(),
      render: vi.fn(),
      updateViewportMetrics: vi.fn(),
      buildPerfSnapshot: vi.fn(() => ({ frameMsAvg: 0, frameMsP95: 0, dpr: 1, adaptiveDprScale: 1 })),
      viewportW: 1,
      viewportH: 1,
      lastSceneDrawCalls: 0,
      lastSceneTriangles: 0,
    },
    camera,
    cameraRig,
    ctx: { uGlobalTime: { value: 7 } },
    assets: { getAssetTelemetry: vi.fn(() => ({})) },
    glRendererName: "test",
    initialState: useObservatoryStore.getState(),
    sceneLoader: { controllers: new Map(), onActiveFrameRendered: vi.fn() },
    milkyWayDome: {
      position: { copy: vi.fn() },
      material: { uniforms: { uRelBeta: { value: 0 } } },
    },
    ambientStars: null,
    getActiveController: () => undefined,
    syncState: vi.fn(),
    onLabels: vi.fn(),
    getProfileSource: () => "bundled",
    getRenderedState: () => useObservatoryStore.getState(),
    setRenderedState: vi.fn(),
    flushPendingFlyTo: vi.fn(),
    onContextRestored: vi.fn(),
    isDisposed: () => false,
    getClarityBeat: () => null,
    version: "test",
    contextState: { value: false },
  };
  const runner = new NativeThreeRunner(options as never);
  (runner as unknown as { __testFrame: () => void }).__testFrame = () => frame?.(50);
  return runner;
}

afterEach(() => {
  useObservatoryStore.setState({ testMode: false, testFreeze: false, testTime: null, stereoMode: "off" });
});

describe("testFreeze regression", () => {
  it("accepts both freeze query spellings", () => {
    expect(parseObservatoryQuery("?testMode=1&testFreeze=1").testFreeze).toBe(true);
    expect(parseObservatoryQuery("?testMode=1&freeze=1").testFreeze).toBe(true);
  });

  it("holds elapsed time and the global clock across frozen ticks", () => {
    useObservatoryStore.setState({ testMode: true, testFreeze: true, testTime: 7, stereoMode: "sbs" });
    const runner = frozenRunner();
    const tick = (runner as unknown as { __testFrame: () => void }).__testFrame;
    tick();
    tick();
    expect((runner as unknown as { elapsedSec: number }).elapsedSec).toBe(7);
    expect((runner as unknown as { options: { ctx: { uGlobalTime: { value: number } } } }).options.ctx.uGlobalTime.value).toBe(7);
    runner.dispose();
  });
});
