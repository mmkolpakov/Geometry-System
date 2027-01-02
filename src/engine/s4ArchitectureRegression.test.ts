import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { EngineSceneLoader } from "./engineSceneLoader";
import type { ActId } from "../state/observatoryStore";
import type { EngineContext, ISceneController } from "./types";
import type { ObservatoryState } from "../state/observatoryStore";
import { ClarityTelemetryController } from "./observatoryClarityTelemetry";
import { observeContainerResize, settleCameraWithPendingFlyTo } from "./runner/NativeThreeRunner";

const sources = import.meta.glob("./**/*.ts", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>;

function source(path: string): string {
  return sources[`./${path}`] ?? "";
}

function lineCount(path: string): number {
  return source(path).split(/\r?\n/).length;
}

class RegressionProbe implements ISceneController {
  readonly group = new THREE.Group();
  readonly camera = { pos: [0, 0, 4] as [number, number, number], target: [0, 0, 0] as [number, number, number] };
  onFlyToSelected?: (state: ObservatoryState, ctx: EngineContext) => void;
  constructor(readonly actId: ActId) {}
  update(): void {}
  dispose(): void { this.group.clear(); }
}

function loaderForRace(loadChunk: (act: ActId) => Promise<unknown>): EngineSceneLoader {
  const scene = new THREE.Scene();
  const renderer = { info: { memory: { geometries: 0, textures: 0 } } } as unknown as THREE.WebGLRenderer;
  const options = {
    ctx: {} as unknown as EngineContext,
    scene,
    renderer,
    getActiveAct: () => "red-coast" as ActId,
    isDisposed: () => false,
    getPendingGaiaPoints: () => null,
    setPendingGaiaPoints: () => {},
    loadChunk,
  };
  const loader = new EngineSceneLoader(options);
  loader.registerController("red-coast", new RegressionProbe("red-coast"));
  return loader;
}

function constructorFor(act: ActId): new (ctx: EngineContext) => ISceneController {
  return class extends RegressionProbe {
    constructor(_ctx: EngineContext) { super(act); }
  };
}

describe("S4 architecture boundaries", () => {
  it("keeps the engine coordinator and native runner within their budgets", () => {
    expect(lineCount("ObservatoryEngine.ts")).toBeGreaterThanOrEqual(200);
    expect(lineCount("ObservatoryEngine.ts")).toBeLessThanOrEqual(500);
    const runnerFiles = Object.keys(sources).filter((path) => path.startsWith("./runner/") && path.endsWith(".ts"));
    expect(runnerFiles.length).toBeGreaterThan(0);
    for (const path of runnerFiles) {
      expect(sources[path].split(/\r?\n/).length, path).toBeLessThanOrEqual(480);
    }
  });

  it("routes lazy act activation through the scene loader", () => {
    expect(source("ObservatoryEngine.ts")).toMatch(/this\.sceneLoader\.activateAct\s*\(/);
  });

  it("ignores stale slow activations after a faster newer act wins", async () => {
    const pending = new Map<ActId, { resolve: (value: unknown) => void; reject: (error: unknown) => void }>();
    const loader = loaderForRace((act) => new Promise((resolve, reject) => pending.set(act, { resolve, reject })));
    await loader.activateAct("red-coast");
    const slowB = loader.activateAct("three-suns");
    const fastC = loader.activateAct("surface-sky");
    pending.get("surface-sky")?.resolve(constructorFor("surface-sky"));
    await fastC;
    pending.get("three-suns")?.resolve(constructorFor("three-suns"));
    await slowB;
    expect(loader.getState().activeAct).toBe("surface-sky");
    expect(loader.controllers.get("surface-sky")?.group.visible).toBe(true);
    expect(loader.controllers.get("three-suns")?.group.visible ?? false).toBe(false);
  });

  it("does not roll back a newer act after a stale activation rejects", async () => {
    const pending = new Map<ActId, { resolve: (value: unknown) => void; reject: (error: unknown) => void }>();
    const loader = loaderForRace((act) => new Promise((resolve, reject) => pending.set(act, { resolve, reject })));
    await loader.activateAct("red-coast");
    const slowB = loader.activateAct("three-suns");
    const fastC = loader.activateAct("surface-sky");
    pending.get("surface-sky")?.resolve(constructorFor("surface-sky"));
    await fastC;
    pending.get("three-suns")?.reject(new Error("stale B failure"));
    await slowB;
    expect(loader.getState().activeAct).toBe("surface-sky");
    expect(loader.getState().chunkError).toBeNull();
  });

  it("retains native resize, clarity replay and settle-camera hooks", () => {
    const runner = source("runner/NativeThreeRunner.ts");
    const engine = source("ObservatoryEngine.ts");
    expect(runner).toContain("ResizeObserver");
    expect(runner).toContain("resizeObserver?.disconnect");
    expect(runner).toContain("clarityTelemetry.onActSwitch");
    expect(runner).toContain("clarityTelemetry.syncReplay");
    expect(runner).toContain("clarityReplayCounter");
    expect(runner).toContain("flushPendingFlyTo");
    expect(runner).not.toContain("lastFlyTo");
    expect(runner).toContain("directorPresetId");
    expect(engine).toContain("onFlyToSelected");
    expect(engine).toContain("useObservatoryStore.setState({ act: previousAct");
    expect(engine).toContain("cameraResetCounter");
    expect(engine).toContain("cameraZoomCounter");
    expect(engine).toContain("lastFlyTo");
    expect(engine).toContain("flyToCounter");
  });

  it("exercises resize disconnect, clarity replay reset and pending fly-to", () => {
    const previousResizeObserver = globalThis.ResizeObserver;
    let disconnected = false;
    class FakeResizeObserver {
      constructor(_callback: ResizeObserverCallback) {}
      observe(): void {}
      disconnect(): void { disconnected = true; }
      unobserve(): void {}
    }
    Object.defineProperty(globalThis, "ResizeObserver", {
      configurable: true,
      value: FakeResizeObserver,
    });
    try {
      const observer = observeContainerResize({} as HTMLElement, () => {});
      observer?.disconnect();
      expect(disconnected).toBe(true);
    } finally {
      Object.defineProperty(globalThis, "ResizeObserver", {
        configurable: true,
        value: previousResizeObserver,
      });
    }
    const clarity = new ClarityTelemetryController();
    clarity.onActSwitch(4);
    expect(clarity.cycleElapsed(5)).toBe(1);
    clarity.syncReplay(1, 10);
    expect(clarity.cycleElapsed(10)).toBe(0);
    clarity.update(new RegressionProbe("three-suns"), { act: "three-suns" } as ObservatoryState, 10);
    expect(clarity.beat?.phase).toBe("object");
    let flyToCalls = 0;
    const active = new RegressionProbe("three-suns");
    active.onFlyToSelected = () => { flyToCalls++; };
    let lastFlyTo = 0;
    const state = { act: "three-suns", flyToCounter: 1 } as ObservatoryState;
    const cameraRig = { snapPendingTransition: () => {} };
    const flushPendingFlyTo = (nextState: ObservatoryState, nextActive: ISceneController | undefined): void => {
      if (nextActive && nextState.flyToCounter !== lastFlyTo) {
        lastFlyTo = nextState.flyToCounter;
        nextActive.onFlyToSelected?.(nextState, {} as EngineContext);
      }
    };
    flushPendingFlyTo(state, active);
    settleCameraWithPendingFlyTo(
      state,
      active,
      cameraRig,
      flushPendingFlyTo,
    );
    expect(flyToCalls).toBe(1);
    const nextState = { act: "three-suns", flyToCounter: 2 } as ObservatoryState;
    settleCameraWithPendingFlyTo(nextState, active, cameraRig, flushPendingFlyTo);
    expect(flyToCalls).toBe(2);
    flushPendingFlyTo(nextState, active);
    expect(flyToCalls).toBe(2);
  });

  it("keeps shader modules named, bounded and free of numbered buckets", () => {
    expect(source("shaders/sceneSources.ts")).toBe("");
    for (const name of [
      "geometryShaders.ts",
      "surfaceShaders.ts",
      "dimensionsShaders.ts",
      "actEffectsShaders.ts",
    ]) {
      const path = `shaders/${name}`;
      expect(source(path), name).not.toBe("");
      expect(lineCount(path), name).toBeLessThanOrEqual(480);
    }
    for (const path of Object.keys(sources).filter((item) => item.startsWith("./shaders/") && item.endsWith(".ts"))) {
      expect(sources[path], path).not.toMatch(
        /\b(?:SCENE_)?SHADER_\d+\b/,
      );
    }
  });
});
