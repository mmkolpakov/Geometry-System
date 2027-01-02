import * as THREE from "three";
import { getEffectiveDirectorCameraPresets } from "../../content/directorPresets";
import { warpOpticalBeta } from "../../domain/relativisticOptics";
import { useObservatoryStore, type ObservatoryState } from "../../state/observatoryStore";
import { runtimeTrace } from "../tracing/traceRing";
import { activateObservatoryLabel } from "../observatoryLabelActivation";
import { ClarityTelemetryController } from "../observatoryClarityTelemetry";
import { installObservabilityHook } from "../observability";
import type { EngineAssetRegistry } from "../assetRegistry";
import type { ObservatoryCameraRig } from "../cameraRig";
import type { EnginePost } from "../enginePost";
import type { EngineSceneLoader } from "../engineSceneLoader";
import type { EngineContext, ISceneController, ScreenLabel } from "../types";
import { LabelProjection } from "../sceneLabels";
import { NativeInputController } from "./nativeInput";
import { createStereoBridge, NativeXRController } from "./nativeXR";
import {
  buildAuditSnapshot,
  buildObsSnapshot,
  type ObservatoryTelemetryDeps,
} from "./observatoryTelemetry";
import type { StereoXRManager } from "../xr/StereoXRManager";
export function shouldPauseWebglForModal(
  activeModal: ObservatoryState["activeModal"],
): boolean {
  return activeModal === "saga-map" || activeModal === "help";
}
export function observeContainerResize(
  container: HTMLElement,
  callback: () => void,
): ResizeObserver | null {
  if (typeof ResizeObserver === "undefined") return null;
  const observer = new ResizeObserver(callback);
  observer.observe(container);
  return observer;
}
export function settleCameraWithPendingFlyTo(
  state: ObservatoryState,
  active: ISceneController | undefined,
  cameraRig: Pick<ObservatoryCameraRig, "snapPendingTransition">,
  flushPendingFlyTo: (state: ObservatoryState, active: ISceneController | undefined) => void,
): void {
  flushPendingFlyTo(state, active);
  cameraRig.snapPendingTransition(active, state);
  (active as { snapDisplayState?: (value: ObservatoryState) => void } | undefined)
    ?.snapDisplayState?.(state);
}
export interface NativeThreeRunnerOptions {
  container: HTMLElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  cameraRig: ObservatoryCameraRig;
  ctx: EngineContext;
  post: EnginePost;
  assets: EngineAssetRegistry;
  sceneLoader: EngineSceneLoader;
  ambientStars: THREE.Points | null;
  milkyWayDome: THREE.Mesh;
  glRendererName: string;
  initialState: ObservatoryState;
  onLabels: (labels: ScreenLabel[]) => void;
  getProfileSource: () => "bundled" | "imported";
  getRenderedState: () => ObservatoryState;
  setRenderedState: (state: ObservatoryState) => void;
  getActiveController: (requestedAct: ObservatoryState["act"]) => ISceneController | undefined;
  syncState: (state: ObservatoryState, xrPresenting: boolean, elapsedSec: number) => void;
  flushPendingFlyTo: (state: ObservatoryState, active: ISceneController | undefined) => void;
  onContextRestored: () => void;
  isDisposed: () => boolean;
  getClarityBeat: () => unknown;
  version: string;
  contextState: { value: boolean };
}
export class NativeThreeRunner {
  private readonly clarityTelemetry = new ClarityTelemetryController();
  private readonly labels: ScreenLabel[] = [];
  private readonly projection = new LabelProjection();
  private readonly tmpCameraWorld = new THREE.Vector3();
  private readonly tmpTrackedTarget = new THREE.Vector3();
  private readonly tmpTrackedFallback = new THREE.Vector3();
  private readonly tmpTrackedOffset = new THREE.Vector3();
  private readonly xr: NativeXRController;
  private readonly input: NativeInputController;
  private readonly uninstallObsHook: () => void;
  private readonly resizeObserver: ResizeObserver | null;
  private disposed = false;
  private contextLost = false;
  private prevFrameMs = performance.now();
  private elapsedSec = 0;
  private cameraDt = 0;
  private deterministicStepPending = false;
  private renderFrame = 0;
  private lastLabelsEmpty = false;
  private lastDirectorPresetCounter = 0;
  private lastClarityAct: ObservatoryState["act"];
  constructor(private readonly options: NativeThreeRunnerOptions) {
    this.elapsedSec = options.initialState.testMode && options.initialState.testTime !== null
      ? options.initialState.testTime
      : 0;
    this.deterministicStepPending = options.initialState.testMode && options.initialState.testFreeze;
    this.lastClarityAct = options.initialState.act;
    this.resizeObserver = observeContainerResize(
      options.container,
      () => options.post.updateViewportMetrics(),
    );
    this.xr = new NativeXRController({
      renderer: options.renderer,
      scene: options.scene,
      camera: options.camera,
      cameraRig: options.cameraRig,
      sceneLoader: options.sceneLoader,
      post: options.post,
      ctx: options.ctx,
      isDisposed: () => this.disposed || options.isDisposed(),
    });
    this.input = new NativeInputController({
      domElement: options.renderer.domElement,
      camera: options.camera,
      post: options.post,
      ctx: options.ctx,
      sceneLoader: options.sceneLoader,
      getStereoXR: () => this.xr.getManager(),
    });
    this.installNativeListeners();
    const telemetry: ObservatoryTelemetryDeps = {
      version: options.version,
      renderer: options.renderer,
      camera: options.camera,
      cameraRig: options.cameraRig,
      ctx: options.ctx,
      post: options.post,
      assets: options.assets,
      sceneLoader: options.sceneLoader,
      labels: this.labels,
      getRenderedState: options.getRenderedState,
      getRenderFrame: () => this.renderFrame,
      getProfileSource: options.getProfileSource,
      getClarityBeat: options.getClarityBeat,
      glRendererName: options.glRendererName,
    };
    this.uninstallObsHook = installObservabilityHook(() => buildObsSnapshot(telemetry));
    if (typeof window !== "undefined") {
      window.__EPHEMERIS_TRACE__ = (options) => runtimeTrace.snapshot(options);
      Object.defineProperty(window, "__EPHEMERIS_AUDIT__", {
        configurable: true,
        get: () => buildAuditSnapshot(telemetry),
      });
      Object.defineProperty(window, "__EPHEMERIS_PERF__", {
        configurable: true,
        get: () => options.post.buildPerfSnapshot(),
      });
    }
    if (options.initialState.stereoMode !== "off") void this.xr.ensure();
    this.prevFrameMs = performance.now();
    options.renderer.setAnimationLoop(this.tick);
  }
  getStereoManager(): StereoXRManager | null {
    return this.xr.getManager();
  }
  projectToScreen(position: THREE.Vector3) {
    return this.projection.project(position, this.options.camera, this.options.ctx);
  }
  getClarityBeat(): unknown {
    return this.clarityTelemetry.beat;
  }
  ensureXR(): void {
    void this.xr.ensure();
  }
  enterXR(): Promise<boolean> {
    return this.xr.enter();
  }
  exitXR(): Promise<void> {
    return this.xr.exit();
  }
  toggleGyro(enable: boolean): Promise<boolean> {
    return this.xr.toggleGyro(enable);
  }
  activateLabel(id: string): string | null {
    const state = useObservatoryStore.getState();
    return activateObservatoryLabel(
      id,
      this.labels,
      state,
      this.options.getActiveController(state.act),
      this.options.ctx,
      this.input.raycaster,
      this.options.post.viewportW,
      this.options.post.viewportH,
      this.options.cameraRig.tryScreenPick.bind(this.options.cameraRig),
      useObservatoryStore.getState,
    );
  }
  dispose(): void {
    this.disposed = true;
    this.uninstallObsHook();
    this.input.dispose();
    this.removeNativeListeners();
    this.resizeObserver?.disconnect();
    this.options.renderer.setAnimationLoop(null);
    this.xr.dispose();
    if (typeof window !== "undefined") {
      delete window.__EPHEMERIS_CAMERA_ORBIT__;
      delete window.__EPHEMERIS_SETTLE_CAMERA__;
      delete window.__EPHEMERIS_TRACE__;
      Reflect.deleteProperty(window, "__EPHEMERIS_PERF__");
    }
  }
  private installNativeListeners(): void {
    const { renderer, post } = this.options;
    window.addEventListener("resize", post.updateViewportMetrics, { passive: true });
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    renderer.domElement.addEventListener("webglcontextlost", this.onContextLost);
    renderer.domElement.addEventListener("webglcontextrestored", this.onContextRestored);
    post.updateViewportMetrics();
    post.applyPendingResize();
    if (typeof window !== "undefined") {
      window.__EPHEMERIS_CAMERA_ORBIT__ = (dThetaRad, dPhiRad = 0) => {
        this.options.cameraRig.nudgeOrbit(dThetaRad, dPhiRad);
      };
       window.__EPHEMERIS_SETTLE_CAMERA__ = () => {
         const state = useObservatoryStore.getState();
         const active = this.options.getActiveController(state.act);
         settleCameraWithPendingFlyTo(
           state,
           active,
           this.options.cameraRig,
           this.options.flushPendingFlyTo,
         );
      };
    }
  }
  private removeNativeListeners(): void {
    const { renderer, post } = this.options;
    window.removeEventListener("resize", post.updateViewportMetrics, { capture: false });
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    renderer.domElement.removeEventListener("webglcontextlost", this.onContextLost);
    renderer.domElement.removeEventListener("webglcontextrestored", this.onContextRestored);
  }
  private onVisibilityChange = (): void => {
    if (!document.hidden) this.prevFrameMs = performance.now();
  };
  private onContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    this.options.contextState.value = true;
    runtimeTrace.emit({
      kind: "error",
      act: this.options.getRenderedState().act,
      label: "webglcontextlost",
      ok: false,
      detail: "WebGL context lost",
    });
  };
  private onContextRestored = (): void => {
    this.contextLost = false;
    this.options.contextState.value = false;
    this.prevFrameMs = performance.now();
    this.options.post.invalidateSize();
    this.options.onContextRestored();
  };
  private tick = (nowMs: number): void => {
    const xrPresenting = this.options.renderer.xr.isPresenting;
    const state = useObservatoryStore.getState();
    if (this.disposed || (!xrPresenting && document.hidden) || this.contextLost || this.options.post.capturingWallpaper || shouldPauseWebglForModal(state.activeModal)) {
      this.prevFrameMs = nowMs;
      return;
    }
    this.renderFrame++;
    if (!xrPresenting) this.options.post.applyPendingResize();
    const rawDt = Math.max(0, (nowMs - this.prevFrameMs) / 1000);
    this.prevFrameMs = nowMs;
    const frameMs = Math.min(rawDt * 1000, 250);
    const dt = state.testMode && state.testFreeze ? 0 : this.deterministicStepPending ? 0 : Math.min(rawDt, 0.05);
    this.cameraDt = this.deterministicStepPending ? 0 : Math.min(rawDt, 0.05);
    this.deterministicStepPending = false;
    this.elapsedSec += dt;
    this.options.ctx.uGlobalTime.value = this.elapsedSec;
    this.options.post.updateFrame(frameMs, nowMs, state, xrPresenting);
    if (state.act !== this.lastClarityAct) {
      this.lastClarityAct = state.act;
      this.clarityTelemetry.onActSwitch(this.elapsedSec);
    }
    this.clarityTelemetry.syncReplay(state.clarityReplayCounter, this.elapsedSec);
    this.options.syncState(state, xrPresenting, this.elapsedSec);
    const active = this.options.getActiveController(state.act);
    this.renderScene(active, state, dt, xrPresenting);
  };
  private renderScene(
    active: ISceneController | undefined,
    state: ObservatoryState,
    dt: number,
    xrPresenting: boolean,
  ): void {
    const labels = this.labels;
    labels.length = 0;
    this.projection.beginFrame();
    if (active) {
      this.updateActiveScene(active, state, dt, xrPresenting, labels);
      this.updateCamera(active, state, xrPresenting);
    }
    if (state.stereoMode !== "off" && !this.xr.getManager()) this.ensureXR();
    this.xr.update(dt, state);
    this.renderPass(active, state, dt, xrPresenting, labels);
  }
  private updateActiveScene(
    active: ISceneController,
    state: ObservatoryState,
    dt: number,
    xrPresenting: boolean,
    labels: ScreenLabel[],
  ): void {
    const clarityOverride = state.testMode && state.clarityTimeSec !== null;
    const clarityElapsed = clarityOverride
      ? state.clarityTimeSec!
      : state.testMode && state.clarityTimeSec === null
        ? 0
        : this.clarityTelemetry.cycleElapsed(this.elapsedSec);
    try {
      active.update(clarityOverride ? 0 : dt, clarityOverride ? state.clarityTimeSec! : this.elapsedSec, state, this.options.ctx, labels);
      this.clarityTelemetry.update(active, state, clarityElapsed);
    } catch (error) {
      runtimeTrace.emit({ kind: "error", act: state.act, label: "scene:update", ok: false, detail: error instanceof Error ? error.message : String(error) });
      console.warn(`[Ephemeris] Scene update error in "${state.act}":`, error);
    }
    this.applyDirectorPreset(active, state, xrPresenting);
  }
  private applyDirectorPreset(active: ISceneController, state: ObservatoryState, xrPresenting: boolean): void {
    if (state.directorPresetCounter === this.lastDirectorPresetCounter) return;
    this.lastDirectorPresetCounter = state.directorPresetCounter;
    if (xrPresenting) return;
    const presets = getEffectiveDirectorCameraPresets(state.act, state.activeStarSystemId, state.customStarSystem);
    const preset = presets.find((item) => item.id === state.directorPresetId);
    if (!preset) return;
    if (preset.trackSubject && active.getTrackedTargetPosition?.(preset.trackSubject, state, this.tmpTrackedTarget)) {
      this.tmpTrackedFallback.set(...(preset.trackOffset ?? [
        preset.position[0] - preset.target[0],
        preset.position[1] - preset.target[1],
        preset.position[2] - preset.target[2],
      ]));
      if (!active.getTrackedTargetOffset?.(preset.trackSubject, state, this.tmpTrackedFallback, this.tmpTrackedOffset)) {
        this.tmpTrackedOffset.copy(this.tmpTrackedFallback);
      }
      this.options.cameraRig.trackSubject(preset.trackSubject, this.tmpTrackedTarget, this.tmpTrackedOffset, preset.fov ?? 46, false);
      return;
    }
    this.options.cameraRig.applyPreset({ pos: [...preset.position], target: [...preset.target], fov: preset.fov ?? 46 }, false);
  }
  private updateCamera(active: ISceneController, state: ObservatoryState, xrPresenting: boolean): void {
    if (xrPresenting) return;
    this.options.cameraRig.update(this.cameraDt, active, state);
    const clamp = active as ISceneController & { clampCameraPose?: (camera: THREE.PerspectiveCamera, target: THREE.Vector3, state: ObservatoryState) => void };
    clamp.clampCameraPose?.(this.options.camera, this.options.cameraRig.controls.target, state);
    const invalidCamera = !Number.isFinite(this.options.camera.position.x)
      || !Number.isFinite(this.options.camera.position.y)
      || !Number.isFinite(this.options.camera.position.z)
      || !Number.isFinite(this.options.cameraRig.controls.target.x);
    if (invalidCamera) {
      this.options.cameraRig.applyPreset(active.camera, true);
    }
  }
  private renderPass(active: ISceneController | undefined, state: ObservatoryState, dt: number, xrPresenting: boolean, labels: ScreenLabel[]): void {
    const solar = state.act === "red-coast" ? this.options.sceneLoader.controllers.get("red-coast") : null;
    const solarRender = solar as ISceneController & {
      prepareTrueScaleRender?: (camera: THREE.PerspectiveCamera, target: THREE.Vector3) => number | null;
      finishTrueScaleRender?: (camera: THREE.PerspectiveCamera, target: THREE.Vector3) => void;
      rebaseTrueScaleLabels?: (projection: LabelProjection) => void;
    } | null;
    const target = this.options.cameraRig.controls.target;
    const prepared = solarRender?.prepareTrueScaleRender?.(this.options.camera, target) ?? 1;
    if (prepared !== null) solarRender?.rebaseTrueScaleLabels?.(this.projection);
    if (active && !xrPresenting) this.options.post.updateDynamicViewOffset(state, active);
    try {
      this.options.camera.getWorldPosition(this.tmpCameraWorld);
      this.options.milkyWayDome.position.copy(this.tmpCameraWorld);
      if (this.options.ambientStars) this.options.ambientStars.position.copy(this.tmpCameraWorld);
      const relBeta = state.act === "geometry-cosmos" ? warpOpticalBeta(state.warpMode, state.warpBeta) : 0;
      const milkyWay = this.options.milkyWayDome.material as THREE.ShaderMaterial;
      milkyWay.uniforms.uRelBeta.value = relBeta;
      if (this.options.ambientStars) (this.options.ambientStars.material as THREE.ShaderMaterial).uniforms.uRelBeta.value = relBeta;
      if (xrPresenting) this.options.post.render(state, true);
      else {
        this.options.cameraRig.pushCinemaMicroPose(dt, state);
        try {
          if (state.stereoMode !== "sbs") this.projection.sync(labels, this.options.camera, this.options.ctx);
          this.options.post.render(state, false);
        } finally {
          this.options.cameraRig.popCinemaMicroPose();
        }
      }
    } finally {
      if (prepared !== null) solarRender?.finishTrueScaleRender?.(this.options.camera, target);
    }
    if (active && this.options.sceneLoader.controllers.get(state.act) === active) {
      this.options.setRenderedState(state);
      this.options.sceneLoader.onActiveFrameRendered(state.act);
    }
    if (labels.length > 0 || !this.lastLabelsEmpty) {
      this.lastLabelsEmpty = labels.length === 0;
      this.options.onLabels(labels);
    }
  }
}
export function createNativeStereoBridge(
  renderer: THREE.WebGLRenderer,
  getRunner: () => NativeThreeRunner | null,
): StereoXRManager {
  return createStereoBridge(renderer, () => getRunner()?.getStereoManager() ?? null, () => getRunner()?.ensureXR());
}
