import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EngineSceneLoader } from "./engineSceneLoader";
import type { EngineContext, ISceneController } from "./types";
import type { ActId } from "../state/observatoryStore";

function makeLoader(loadChunk: (act: ActId) => Promise<unknown>, getActiveAct = () => "red-coast" as ActId) {
  const scene = new THREE.Scene();
  const renderer = { info: { memory: { geometries: 0, textures: 0 } } } as THREE.WebGLRenderer;
  const loader = new EngineSceneLoader({
    ctx: {} as EngineContext,
    scene,
    renderer,
    getActiveAct,
    isDisposed: () => false,
    getPendingGaiaPoints: () => null,
    setPendingGaiaPoints: () => undefined,
    loadChunk,
  });
  const ctrl = {
    actId: "red-coast",
    group: new THREE.Group(),
    camera: { pos: [0, 0, 1], target: [0, 0, 0] },
    update: () => undefined,
    dispose: () => undefined,
  } as unknown as ISceneController;
  loader.controllers.set("red-coast", ctrl);
  return loader;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("EngineSceneLoader idle prefetch", () => {
  it("imports only the adjacent chunk once, after the first rendered frame", () => {
    let runIdle: (() => void) | undefined;
    vi.stubGlobal("window", {
      requestIdleCallback: (callback: () => void) => { runIdle = callback; return 7; },
      cancelIdleCallback: vi.fn(),
      clearTimeout: vi.fn(),
      setTimeout: vi.fn(),
    });
    const loadChunk = vi.fn(async () => undefined);
    const loader = makeLoader(loadChunk);

    expect(loadChunk).not.toHaveBeenCalled();
    loader.onActiveFrameRendered("red-coast");
    loader.onActiveFrameRendered("red-coast");
    expect(loadChunk).not.toHaveBeenCalled();
    expect(runIdle).toBeTypeOf("function");
    runIdle?.();

    expect(loadChunk).toHaveBeenCalledTimes(1);
    expect(loadChunk).toHaveBeenCalledWith("three-suns");
    expect(loader.controllers.size).toBe(1);
  });

  it("cancels an idle import when the active act switches", () => {
    let runIdle: (() => void) | undefined;
    const cancelIdleCallback = vi.fn();
    vi.stubGlobal("window", {
      requestIdleCallback: (callback: () => void) => { runIdle = callback; return 19; },
      cancelIdleCallback,
      clearTimeout: vi.fn(),
      setTimeout: vi.fn(),
    });
    const loadChunk = vi.fn(async () => undefined);
    const loader = makeLoader(loadChunk);

    loader.onActiveFrameRendered("red-coast");
    loader.onActSwitch();
    runIdle?.();

    expect(cancelIdleCallback).toHaveBeenCalledWith(19);
    expect(loadChunk).not.toHaveBeenCalled();
  });

  it("uses the timeout scheduler when requestIdleCallback is unavailable", () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {
      clearTimeout: globalThis.clearTimeout,
      setTimeout: globalThis.setTimeout,
    });
    const loadChunk = vi.fn(async () => undefined);
    const loader = makeLoader(loadChunk);

    loader.onActiveFrameRendered("red-coast");
    expect(loadChunk).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1099);
    expect(loadChunk).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(loadChunk).toHaveBeenCalledWith("three-suns");
  });
});
