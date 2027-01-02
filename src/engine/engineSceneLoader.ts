import * as THREE from "three";
import { ACT_ORDER, type ActId } from "../state/observatoryStore";
import { runtimeTrace } from "./tracing/traceRing";
import { SolarSystemScene } from "./scenes/SolarSystemScene";
import type { EngineContext, ISceneController } from "./types";
export function hideNonActiveScenes(
  controllers: ReadonlyMap<ActId, Pick<ISceneController, "group">>,
  activeAct: ActId,
): void {
  for (const [id, ctrl] of controllers.entries()) ctrl.group.visible = id === activeAct;
}
export function createStartupController(
  act: ActId,
  ctx: EngineContext,
): ISceneController | null {
  return act === "red-coast" ? new SolarSystemScene(ctx) : null;
}
// Both activation and idle work resolve the same constructor. Only activation calls new.
type SceneConstructor = new (ctx: EngineContext) => ISceneController;
const chunks: Record<Exclude<ActId, "red-coast">, () => Promise<SceneConstructor>> = {
  "three-suns": () => import("./scenes/TripleSunsScene").then(m => m.TripleSunsScene),
  "surface-sky": () => import("./scenes/SurfaceSkyScene").then(m => m.SurfaceSkyScene),
  "droplet-qcd": () => import("./scenes/DropletQCDScene").then(m => m.DropletQCDScene),
  "dark-forest": () => import("./scenes/DarkForestScene").then(m => m.DarkForestScene),
  "photoid-time": () => import("./scenes/PhotoidTimeScene").then(m => m.PhotoidTimeScene),
  "geometry-cosmos": () => import("./scenes/GeometryCosmosScene").then(m => m.GeometryCosmosScene),
  dimensions: () => import("./scenes/DimensionsScene").then(m => m.DimensionsScene),
  "pocket-universe": () => import("./scenes/PocketUniverseScene").then(m => m.PocketUniverseScene),
  "redemption-time": () => import("./scenes/RedemptionCCCScene").then(m => m.RedemptionCCCScene),
};
/** Bounded GPU VRAM residency: keep startup + Gaia + active + neighbor + 1 recent scene warm. */
export const MAX_RESIDENT_SCENES = 5;
const PINNED_SCENE_ACTS: ReadonlySet<ActId> = new Set(["red-coast", "dark-forest"]);
/** Pure LRU selector shared by the engine and its lifecycle tests. */
export function selectEvictableSceneAct(
  residentActs: readonly ActId[],
  lastUsedTick: ReadonlyMap<ActId, number>,
  activeAct: ActId,
  maxResident = MAX_RESIDENT_SCENES,
): ActId | null {
  if (residentActs.length <= maxResident) return null;
  const activeIdx = ACT_ORDER.indexOf(activeAct);
  const neighborAct = activeIdx >= 0 ? ACT_ORDER[(activeIdx + 1) % ACT_ORDER.length] : null;
  let oldestAct: ActId | null = null;
  let oldestTick = Infinity;
  for (const id of residentActs) {
    if (id === activeAct || id === neighborAct || PINNED_SCENE_ACTS.has(id)) continue;
    const tick = lastUsedTick.get(id) ?? -1;
    if (tick < oldestTick) {
      oldestTick = tick;
      oldestAct = id;
    }
  }
  return oldestAct;
}
interface SceneLoaderOptions {
  ctx: EngineContext;
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  getActiveAct: () => ActId;
  isDisposed: () => boolean;
  getPendingGaiaPoints: () => THREE.Points | null;
  setPendingGaiaPoints: (points: THREE.Points | null) => void;
  loadChunk?: (act: ActId) => Promise<unknown>;
}
export interface EngineSceneLoaderState {
  status: "idle" | "loading" | "ready" | "error";
  loading: boolean;
  chunkError: unknown | null;
  activeAct: ActId | null;
}
/** Owns scene construction, bounded residency, and import-only idle prefetch. */
export class EngineSceneLoader {
  readonly controllers = new Map<ActId, ISceneController>();
  private readonly actLastUsedTick = new Map<ActId, number>();
  private actUseCounter = 0;
  private readonly loadingActs = new Map<ActId, Promise<ISceneController | null>>();
  private cancelIdle: (() => void) | null = null;
  private frameSettled = false;
  private activationSeq = 0;
  private lifecycle: EngineSceneLoaderState = {
    status: "idle",
    loading: false,
    chunkError: null,
    activeAct: null,
  };
  constructor(private readonly options: SceneLoaderOptions) {}
  getState(): EngineSceneLoaderState {
    return { ...this.lifecycle };
  }
  get state(): EngineSceneLoaderState {
    return this.getState();
  }
  registerController(act: ActId, ctrl: ISceneController): ISceneController {
    const existing = this.controllers.get(act);
    if (existing) {
      if (existing !== ctrl) ctrl.dispose(this.options.ctx);
      return existing;
    }
    const pendingGaia = this.options.getPendingGaiaPoints();
    if (pendingGaia && ctrl.onGaiaLoaded) {
      ctrl.onGaiaLoaded(pendingGaia);
      this.options.setPendingGaiaPoints(null);
    }
    ctrl.group.visible = false;
    this.options.scene.add(ctrl.group);
    this.controllers.set(act, ctrl);
    this.actLastUsedTick.set(act, ++this.actUseCounter);
    this.evictStaleScenes(this.options.getActiveAct());
    return ctrl;
  }
  evictStaleScenes(activeAct: ActId): void {
    const maxSteps = this.controllers.size;
    for (let step = 0; step < maxSteps && this.controllers.size > MAX_RESIDENT_SCENES; step++) {
      const victim = selectEvictableSceneAct(
        Array.from(this.controllers.keys()), this.actLastUsedTick, activeAct,
      );
      if (!victim) break;
      const ctrl = this.controllers.get(victim);
      if (!ctrl) break;
      const geoBefore = this.options.renderer.info.memory.geometries;
      const texBefore = this.options.renderer.info.memory.textures;
      this.options.scene.remove(ctrl.group);
      ctrl.dispose(this.options.ctx);
      this.controllers.delete(victim);
      this.actLastUsedTick.delete(victim);
      const memAfter = this.options.renderer.info.memory;
      runtimeTrace.emit({
        kind: "act:exit", act: victim, label: "lru-evict", ok: true,
        geometriesDelta: memAfter.geometries - geoBefore,
        texturesDelta: memAfter.textures - texBefore,
        detail: `resident=${this.controllers.size},geo=${memAfter.geometries},tex=${memAfter.textures}`,
      });
    }
  }
  markUsed(act: ActId): void {
    this.actLastUsedTick.set(act, ++this.actUseCounter);
  }
  preloadAct(act: ActId): Promise<ISceneController | null> {
    if (this.options.isDisposed()) return Promise.resolve(null);
    const existing = this.controllers.get(act);
    if (existing) return Promise.resolve(existing);
    const pending = this.loadingActs.get(act);
    if (pending) return pending;
    if (act === "red-coast") return Promise.resolve(this.registerController(act, new SolarSystemScene(this.options.ctx)));
    const loadStart = performance.now();
    const load = this.options.loadChunk
      ? () => this.options.loadChunk!(act)
      : chunks[act];
    const promise: Promise<ISceneController | null> = load().then((loaded) => {
      if (this.options.isDisposed()) return null;
      const Scene = loaded as SceneConstructor;
      const ctrl = new Scene(this.options.ctx);
      if (this.options.isDisposed()) {
        ctrl.dispose(this.options.ctx);
        return null;
      }
      runtimeTrace.emit({ kind: "act:load", act, label: "lazy-chunk", durationMs: performance.now() - loadStart, ok: true });
      return this.registerController(act, ctrl);
    }).finally(() => this.loadingActs.delete(act));
    this.loadingActs.set(act, promise);
    return promise;
  }
  async activateAct(act: ActId): Promise<ISceneController | null> {
    if (this.options.isDisposed()) return null;
    const seq = ++this.activationSeq;
    const previousAct = this.lifecycle.activeAct ?? this.options.getActiveAct();
    const existing = this.controllers.get(act);
    this.lifecycle = {
      status: "loading",
      loading: !existing,
      chunkError: null,
      activeAct: previousAct,
    };
    try {
      const active = existing ?? await this.preloadAct(act);
      if (seq !== this.activationSeq) return null;
      if (!active) throw new Error(`Unable to activate act ${act}`);
      hideNonActiveScenes(this.controllers, act);
      active.group.visible = true;
      this.markUsed(act);
      this.lifecycle = {
        status: "ready",
        loading: false,
        chunkError: null,
        activeAct: act,
      };
      return active;
    } catch (error) {
      if (seq !== this.activationSeq) return null;
      const fallback = previousAct ? this.controllers.get(previousAct) : undefined;
      if (fallback) fallback.group.visible = true;
      this.lifecycle = {
        status: "error",
        loading: false,
        chunkError: error,
        activeAct: previousAct ?? null,
      };
      throw error;
    }
  }
  /** Call only after the active act has rendered a frame; imports its next chunk, never its controller. */
  onActiveFrameRendered(act: ActId): void {
    if (this.options.isDisposed() || this.frameSettled || !this.controllers.has(act)) return;
    this.frameSettled = true;
    const idx = ACT_ORDER.indexOf(act);
    const nextAct = idx >= 0 ? ACT_ORDER[(idx + 1) % ACT_ORDER.length] : null;
    if (!nextAct || nextAct === "red-coast" || this.controllers.has(nextAct) || this.loadingActs.has(nextAct)) return;
    this.scheduleImportPrefetch(act, nextAct);
  }
  onActSwitch(): void {
    this.cancelIdle?.();
    this.cancelIdle = null;
    this.frameSettled = false;
  }
  dispose(): void {
    this.activationSeq++;
    this.onActSwitch();
    this.loadingActs.clear();
  }
  private scheduleImportPrefetch(activeAct: ActId, nextAct: Exclude<ActId, "red-coast">): void {
    const start = () => {
      if (this.cancelIdle !== cancel) return;
      this.cancelIdle = null;
      if (this.options.isDisposed() || this.options.getActiveAct() !== activeAct) return;
      // Failure is non-fatal; explicit activation owns chunk error recovery.
      void (this.options.loadChunk?.(nextAct) ?? chunks[nextAct]()).catch(() => {});
    };
    const idle = typeof window.requestIdleCallback === "function";
    const cancel = () => {
      if (idle) window.cancelIdleCallback?.(handle);
      else window.clearTimeout(handle);
    };
    this.cancelIdle = cancel;
    const handle = idle
      ? window.requestIdleCallback(start, { timeout: 1600 })
      : window.setTimeout(start, 1100);
  }
}
