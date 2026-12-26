import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";
import { DISPLAY_GRADE_SHADER } from "./shaders/post";
import { syncRadialPsfViewport } from "./shaders/materialRegistry";
import type { StereoXRManager } from "./xr/StereoXRManager";
import { useObservatoryStore, type ObservatoryState, type PerformanceMode } from "../state/observatoryStore";
import type { ActEnvironmentConfig } from "./types";
import type { ObservatoryCameraRig } from "./cameraRig";
import { runtimeTrace } from "./tracing/traceRing";

const MAX_DPR = 1.5;
const MAX_RENDER_PIXELS_HW = 2_600_000;
const MAX_RENDER_PIXELS_SW = 1_200_000;
const FRAME_RING_LEN = 60;
/** Adaptive resolution (DRS) notches, best quality first. */
const ADAPTIVE_DPR_STEPS = [1.0, 0.88, 0.78, 0.72] as const;
const ADAPTIVE_EVAL_INTERVAL_MS = 1200;
const ADAPTIVE_STEP_DOWN_MIN_MS = 1200;
const ADAPTIVE_STEP_UP_MIN_MS = 3200;
const ADAPTIVE_MIN_SAMPLES = 30;

export function configureRenderer(renderer: THREE.WebGLRenderer): number {
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  renderer.setPixelRatio(dpr);
  syncRadialPsfViewport(720, dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Manual reset: `info.render` must reflect the real 3D scene pass only, not post-processing quads.
  renderer.info.autoReset = false;
  return dpr;
}

export interface DrawerViewOffsetState {
  presentationMode: boolean;
  hudCollapsed: boolean;
  tomokoOpen: boolean;
  stereoMode: string;
}

export function computeDrawerViewOffsetX(
  w: number,
  state: Pick<DrawerViewOffsetState, "presentationMode" | "hudCollapsed" | "tomokoOpen" | "stereoMode">,
): number {
  const drawerOpen = !state.hudCollapsed || state.tomokoOpen;
  if (state.presentationMode || !drawerOpen || state.stereoMode !== "off" || w < 768) {
    return 0;
  }
  if (w < 1024) return Math.min(156, w * 0.19);
  if (w < 1280) return Math.min(176, w * 0.165);
  return Math.min(190, w * 0.135);
}

export function applyDrawerViewOffset(
  camera: THREE.PerspectiveCamera,
  w: number,
  h: number,
  offsetX: number,
  offsetY: number,
  epsilon = 0.4,
): void {
  if (Math.abs(offsetX) < epsilon && Math.abs(offsetY) < epsilon) {
    camera.clearViewOffset();
  } else {
    camera.setViewOffset(w, h, offsetX, offsetY, w, h);
  }
}

/** Renderer output, stereo presentation and adaptive viewport sizing. */
export class EnginePost {
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private fxaaPass: ShaderPass | null = null;
  private finishPass: ShaderPass | null = null;
  private composerTarget: THREE.WebGLRenderTarget | null = null;
  private sceneMsaaTarget: THREE.WebGLRenderTarget | null = null;
  capturingWallpaper = false;

  viewportW = 1280;
  viewportH = 720;
  private lastRenderW = 0;
  private lastRenderH = 0;
  private lastRenderDpr = 0;
  private lastBloomScale = -1;
  private resizeDirty = true;
  canvasLeft = 0;
  canvasTop = 0;
  private viewOffsetX = 0;
  private viewOffsetY = 0;
  private cachedMobileInspectorH = 0;
  private lastMobileInspectorPollMs = 0;
  private readonly frameTimesMs = new Float32Array(FRAME_RING_LEN);
  /** Pre-allocated sort scratch for the DRS governor / telemetry getter (no per-frame arrays). */
  private readonly scratchFrameTimes = new Float32Array(FRAME_RING_LEN);
  private frameTimeCursor = 0;
  private frameTimeCount = 0;
  private adaptiveDprScale = 1.0;
  private lastAdaptiveEvalMs = 0;
  private lastAdaptiveStepMs = 0;
  private lastPerfMode: PerformanceMode = useObservatoryStore.getState().performanceMode;
  private lastStereoMode = "off";
  lastSceneDrawCalls = 0;
  lastSceneTriangles = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly cameraRig: ObservatoryCameraRig,
    private readonly stereoXR: StereoXRManager,
    private readonly isSoftwareRenderer: boolean,
    private readonly resizeScenes: (dpr: number) => void,
    private readonly disposed: () => boolean,
    private readonly contextLost: () => boolean,
    dpr: number,
  ) {
    try {
      const w = Math.max(1, this.container.clientWidth || window.innerWidth);
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      const msaaSamples = isSoftwareRenderer ? 0 : Math.min(4, this.renderer.capabilities.maxSamples || 0);
      // Keep EffectComposer ping-pong targets non-MSAA (samples: 0) so Bloom/Output/Grade skip redundant 4x resolves;
      // render only the 3D scene pass into a dedicated MSAA target and resolve once before post-processing.
      this.composerTarget = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        samples: 0,
      });
      if (msaaSamples > 0) {
        this.sceneMsaaTarget = new THREE.WebGLRenderTarget(
          Math.max(1, Math.floor(w * dpr)),
          Math.max(1, Math.floor(h * dpr)),
          {
            type: THREE.HalfFloatType,
            samples: msaaSamples,
          },
        );
      }
      this.composer = new EffectComposer(this.renderer, this.composerTarget);
      this.composer.setPixelRatio(dpr);
      const renderPass = new RenderPass(this.scene, this.camera);
      const renderScenePass = renderPass.render.bind(renderPass);
      renderPass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
        // Measure the real 3D scene pass alone: reset right before, capture right after.
        renderer.info.reset();
        if (this.sceneMsaaTarget && this.composer) {
          renderScenePass(renderer, writeBuffer, this.sceneMsaaTarget, deltaTime, maskActive);
          this.lastSceneDrawCalls = renderer.info.render.calls;
          this.lastSceneTriangles = renderer.info.render.triangles;
          this.composer.copyPass.renderToScreen = false;
          this.composer.copyPass.render(renderer, readBuffer, this.sceneMsaaTarget, deltaTime, false);
        } else {
          renderScenePass(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
          this.lastSceneDrawCalls = renderer.info.render.calls;
          this.lastSceneTriangles = renderer.info.render.triangles;
        }
      };
      this.composer.addPass(renderPass);
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.34, 0.68, 1.18);
      this.syncBloomResolution(w, h, dpr);
      this.composer.addPass(this.bloomPass);
      this.outputPass = new OutputPass();
      this.composer.addPass(this.outputPass);
      if (!isSoftwareRenderer && msaaSamples === 0) {
        this.fxaaPass = new ShaderPass(FXAAShader);
        this.fxaaPass.material.uniforms.resolution.value.set(
          1 / (w * dpr),
          1 / (h * dpr),
        );
        this.composer.addPass(this.fxaaPass);
      }
      this.finishPass = new ShaderPass(DISPLAY_GRADE_SHADER);
      this.composer.addPass(this.finishPass);
    } catch (err) {
      console.warn("[Ephemeris] Falling back from HDR EffectComposer:", err);
      this.dispose();
    }
  }

  applyEnvironment(env: ActEnvironmentConfig, state: ObservatoryState): void {
    this.renderer.toneMappingExposure = env.toneMappingExposure ?? 0.94;
    if (this.bloomPass) {
      this.bloomPass.strength = state.truthOverlay ? 0 : (env.bloomStrength ?? 0.34);
      this.bloomPass.threshold = env.bloomThreshold ?? 1.18;
      // Skip the 5 full-screen blur passes entirely when bloom is effectively off (e.g. truthOverlay).
      this.bloomPass.enabled = this.bloomPass.strength > 0.005;
    }
  }

  invalidateSize(): void {
    this.lastRenderW = this.lastRenderH = 0;
    this.resizeDirty = true;
  }

  updateFrame(frameMs: number, nowMs: number, state: ObservatoryState, xrPresenting: boolean): void {
    this.frameTimesMs[this.frameTimeCursor] = frameMs;
    this.frameTimeCursor = (this.frameTimeCursor + 1) % FRAME_RING_LEN;
    if (this.frameTimeCount < FRAME_RING_LEN) this.frameTimeCount++;
    if (state.performanceMode !== this.lastPerfMode) {
      this.lastPerfMode = state.performanceMode;
      this.adaptiveDprScale = 1.0;
      this.resizeDirty = true;
    }

    this.updateAdaptiveDpr(nowMs, state, xrPresenting);

    if (state.stereoMode !== this.lastStereoMode) {
      if (this.lastStereoMode === "anaglyph" && state.stereoMode !== "anaglyph") {
        this.stereoXR.disposeAnaglyphTargets();
      }
      this.lastStereoMode = state.stereoMode;
      if (state.stereoMode !== "off" && !xrPresenting) {
        this.viewOffsetX = 0;
        this.viewOffsetY = 0;
        this.camera.clearViewOffset();
        this.camera.updateProjectionMatrix();
      }
    }
  }

  /**
   * Copies the frame-time ring into the pre-allocated scratch buffer and sorts it in place
   * (insertion sort on <= 60 floats: no allocation, no GC churn).
   */
  private sortFrameTimesIntoScratch(): number {
    const count = this.frameTimeCount;
    const scratch = this.scratchFrameTimes;
    for (let i = 0; i < count; i++) scratch[i] = this.frameTimesMs[i];
    for (let i = 1; i < count; i++) {
      const value = scratch[i];
      let j = i - 1;
      while (j >= 0 && scratch[j] > value) {
        scratch[j + 1] = scratch[j];
        j--;
      }
      scratch[j + 1] = value;
    }
    return count;
  }

  /** P90 frame time (ms) across the ring buffer, zero allocations. */
  private computeFrameTimeP90(): number {
    const count = this.sortFrameTimesIntoScratch();
    if (count === 0) return 0;
    return this.scratchFrameTimes[Math.min(count - 1, Math.floor(count * 0.9))];
  }

  /**
   * Hysteresis DRS governor: nudges the adaptive resolution scale one notch at a time,
   * never below 0.72 and never in deterministic / software / XR paths.
   */
  private updateAdaptiveDpr(
    nowMs: number,
    state: ObservatoryState,
    xrPresenting: boolean,
  ): void {
    if (
      state.performanceMode !== "auto" ||
      state.testMode ||
      this.isSoftwareRenderer ||
      xrPresenting ||
      this.frameTimeCount < ADAPTIVE_MIN_SAMPLES
    ) {
      return;
    }
    if (nowMs - this.lastAdaptiveEvalMs < ADAPTIVE_EVAL_INTERVAL_MS) return;
    this.lastAdaptiveEvalMs = nowMs;

    const p90 = this.computeFrameTimeP90();
    let index = 0;
    for (let i = 0; i < ADAPTIVE_DPR_STEPS.length; i++) {
      if (Math.abs(ADAPTIVE_DPR_STEPS[i] - this.adaptiveDprScale) < 1e-6) {
        index = i;
        break;
      }
    }

    if (
      p90 > 24.5 &&
      this.adaptiveDprScale > 0.72 &&
      index < ADAPTIVE_DPR_STEPS.length - 1 &&
      nowMs - this.lastAdaptiveStepMs >= ADAPTIVE_STEP_DOWN_MIN_MS
    ) {
      this.adaptiveDprScale = ADAPTIVE_DPR_STEPS[index + 1];
      this.lastAdaptiveStepMs = nowMs;
      this.resizeDirty = true;
      runtimeTrace.recordDrsStep(this.adaptiveDprScale, p90);
    } else if (
      p90 < 17.5 &&
      this.adaptiveDprScale < 1.0 &&
      index > 0 &&
      nowMs - this.lastAdaptiveStepMs >= ADAPTIVE_STEP_UP_MIN_MS
    ) {
      this.adaptiveDprScale = ADAPTIVE_DPR_STEPS[index - 1];
      this.lastAdaptiveStepMs = nowMs;
      this.resizeDirty = true;
      runtimeTrace.recordDrsStep(this.adaptiveDprScale, p90);
    }
  }

  /** Lazy render telemetry for the optional FPS badge and QA scripts. */
  buildPerfSnapshot() {
    const info = this.renderer.info;
    const count = this.sortFrameTimesIntoScratch();
    let sum = 0;
    for (let i = 0; i < count; i++) sum += this.scratchFrameTimes[i];
    const avg = count > 0 ? sum / count : 0;
    const p95 =
      count > 0
        ? this.scratchFrameTimes[Math.min(count - 1, Math.floor(count * 0.95))]
        : 0;
    return {
      fps: avg > 0 ? Math.round(1000 / avg) : 0,
      frameMsAvg: Number(avg.toFixed(2)),
      frameMsP95: Number(p95.toFixed(2)),
      dpr: this.lastRenderDpr || Math.min(window.devicePixelRatio || 1, MAX_DPR),
      drawCalls: this.lastSceneDrawCalls || info.render.calls,
      triangles: this.lastSceneTriangles || info.render.triangles,
      performanceMode: useObservatoryStore.getState().performanceMode,
      adaptiveDprScale: this.adaptiveDprScale,
    };
  }

  updateViewportMetrics = (): void => {
    const w = Math.max(1, Math.round(this.container.clientWidth || window.innerWidth));
    const h = Math.max(1, Math.round(this.container.clientHeight || window.innerHeight));
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.viewportW = w;
    this.viewportH = h;
    this.canvasLeft = rect.left;
    this.canvasTop = rect.top;
    this.resizeDirty = true;
  };

  private computeEffectiveDpr(w: number, h: number): number {
    const state = useObservatoryStore.getState();
    const rawDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const budget = this.isSoftwareRenderer ? MAX_RENDER_PIXELS_SW : MAX_RENDER_PIXELS_HW;
    const capDpr = Math.sqrt(budget / Math.max(1, w * h));
    let dpr = state.performanceMode === "eco" ? Math.min(rawDpr, 1.0) : rawDpr;
    if (
      state.performanceMode === "auto" &&
      !state.testMode &&
      !this.capturingWallpaper &&
      !this.renderer.xr.isPresenting
    ) {
      dpr *= this.adaptiveDprScale;
    }
    return Math.max(0.75, Math.min(dpr, MAX_DPR, capDpr));
  }

  private targetViewOffsetX(
    w: number,
    state = useObservatoryStore.getState(),
  ): number {
    if (
      this.renderer.xr.isPresenting
    ) {
      return 0;
    }
    return computeDrawerViewOffsetX(w, state);
  }

  private targetViewOffsetY(
    w: number,
    h: number,
    state = useObservatoryStore.getState(),
  ): number {
    if (
      state.presentationMode ||
      state.stereoMode !== "off" ||
      this.renderer.xr.isPresenting ||
      w >= 768 ||
      h <= 0
    ) {
      return 0;
    }
    const mobileDrawerOpen = !state.hudCollapsed || state.tomokoOpen;
    if (!mobileDrawerOpen) return 0;
    const now = performance.now();
    if (now - this.lastMobileInspectorPollMs > 300 || this.cachedMobileInspectorH <= 0) {
      this.lastMobileInspectorPollMs = now;
      const selector = state.tomokoOpen
        ? '[data-hud-role="tomoko"]'
        : '[data-hud-role="inspector"]';
      const drawer = document.querySelector(selector) as HTMLElement | null;
      this.cachedMobileInspectorH = drawer
        ? Math.min(h * 0.48, drawer.getBoundingClientRect().height)
        : h * 0.36;
    }
    return Math.max(0, this.cachedMobileInspectorH * 0.42);
  }

  private applyCameraViewOffset(w: number, h: number, snap: boolean): void {
    if (this.renderer.xr.isPresenting) return;
    const targetX = this.targetViewOffsetX(w);
    const targetY = this.targetViewOffsetY(w, h);
    if (snap) {
      this.viewOffsetX = targetX;
      this.viewOffsetY = targetY;
    }
    applyDrawerViewOffset(this.camera, w, h, this.viewOffsetX, this.viewOffsetY, 0.5);
  }

  updateDynamicViewOffset(
    dt: number,
    state: ReturnType<typeof useObservatoryStore.getState>,
  ): void {
    if (this.renderer.xr.isPresenting) return;
    const w = this.viewportW;
    const h = this.viewportH;
    if (w <= 0 || h <= 0) return;
    const targetX = this.targetViewOffsetX(w, state);
    const targetY = this.targetViewOffsetY(w, h, state);
    if (
      Math.abs(this.viewOffsetX - targetX) <= 0.4 &&
      Math.abs(this.viewOffsetY - targetY) <= 0.4
    ) {
      if (this.viewOffsetX !== targetX || this.viewOffsetY !== targetY) {
        this.viewOffsetX = targetX;
        this.viewOffsetY = targetY;
        applyDrawerViewOffset(this.camera, w, h, targetX, targetY, 0.001);
        this.camera.updateProjectionMatrix();
      }
      return;
    }
    const alpha = 1 - Math.exp(-dt * 11);
    this.viewOffsetX = THREE.MathUtils.lerp(this.viewOffsetX, targetX, alpha);
    this.viewOffsetY = THREE.MathUtils.lerp(this.viewOffsetY, targetY, alpha);
    applyDrawerViewOffset(this.camera, w, h, this.viewOffsetX, this.viewOffsetY, 0.4);
    this.camera.updateProjectionMatrix();
  }

  applyPendingResize(): void {
    if (this.renderer.xr.isPresenting) return;
    if (!this.resizeDirty) return;
    this.resizeDirty = false;
    const w = this.viewportW;
    const h = this.viewportH;
    const dpr = this.computeEffectiveDpr(w, h);
    const bloomScale =
      this.isSoftwareRenderer ||
      useObservatoryStore.getState().performanceMode === "eco"
        ? 0.5
        : 1.0;
    const bloomScaleChanged = bloomScale !== this.lastBloomScale;
    if (
      w === this.lastRenderW &&
      h === this.lastRenderH &&
      Math.abs(dpr - this.lastRenderDpr) < 1e-4 &&
      !bloomScaleChanged
    ) {
      return;
    }
    const firstResize = this.lastRenderW === 0;
    const sizeChanged = w !== this.lastRenderW || h !== this.lastRenderH;
    const dprChanged = Math.abs(dpr - this.lastRenderDpr) > 1e-4;
    this.lastRenderW = w;
    this.lastRenderH = h;
    this.lastRenderDpr = dpr;
    this.lastBloomScale = bloomScale;

    if (sizeChanged || dprChanged) {
      this.camera.aspect = w / h;
      this.applyCameraViewOffset(w, h, firstResize);
      this.camera.updateProjectionMatrix();
      if (Math.abs(this.renderer.getPixelRatio() - dpr) > 1e-4) {
        this.renderer.setPixelRatio(dpr);
      }
      this.renderer.setSize(w, h, false);
      syncRadialPsfViewport(h, dpr);
      if (this.composer) {
        if (dprChanged && !sizeChanged) {
          // EffectComposer.setPixelRatio internally invokes setSize once; avoid double FBO reallocation on DRS steps
          this.composer.setPixelRatio(dpr);
        } else if (sizeChanged) {
          if (dprChanged) this.composer.setPixelRatio(dpr);
          this.composer.setSize(w, h);
        }
      }
      this.sceneMsaaTarget?.setSize(
        Math.max(1, Math.floor(w * dpr)),
        Math.max(1, Math.floor(h * dpr)),
      );
      this.fxaaPass?.material.uniforms.resolution.value.set(
        1 / Math.max(1, w * dpr),
        1 / Math.max(1, h * dpr),
      );
      this.resizeScenes(dpr);
    }
    if (bloomScaleChanged || (bloomScale !== 1.0 && (sizeChanged || dprChanged))) {
      this.syncBloomResolution(w, h, dpr);
    }
  }

  /** UnrealBloomPass.setSize internally halves dimensions once; pass 0.5x (SW) / 1.0x (HW). */
  private syncBloomResolution(w: number, h: number, dpr: number): void {
    if (!this.bloomPass) return;
    const bloomScale =
      this.isSoftwareRenderer ||
      useObservatoryStore.getState().performanceMode === "eco"
        ? 0.5
        : 1.0;
    const bloomDpr = Math.min(dpr, 1.5);
    this.bloomPass.setSize(
      Math.max(1, Math.floor(w * bloomDpr * bloomScale)),
      Math.max(1, Math.floor(h * bloomDpr * bloomScale)),
    );
  }

  render(state: ObservatoryState, xrPresenting: boolean): void {
    if (!xrPresenting && state.stereoMode === "off" && this.composer) {
      this.composer.render();
      return;
    }
    this.renderer.info.reset();
    if (!xrPresenting && state.stereoMode === "sbs") {
      this.stereoXR.renderSBS(
        this.scene,
        this.camera,
        this.viewportW,
        this.viewportH,
        state,
        this.cameraRig.controls.target,
      );
    } else if (!xrPresenting && state.stereoMode === "anaglyph") {
      this.stereoXR.renderAnaglyph(
        this.scene,
        this.camera,
        this.viewportW,
        this.viewportH,
        this.lastRenderDpr || 1,
        this.isSoftwareRenderer,
        state,
        this.cameraRig.controls.target,
      );
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    this.lastSceneDrawCalls = this.renderer.info.render.calls;
    this.lastSceneTriangles = this.renderer.info.render.triangles;
  }

  async captureWallpaperPng(maxWidth = 3840, maxHeight = 2160): Promise<Blob | null> {
    if (
      this.capturingWallpaper ||
      this.disposed() ||
      this.contextLost() ||
      this.renderer.xr.isPresenting
    ) {
      return null;
    }
    this.capturingWallpaper = true;
    const w = Math.max(1, this.viewportW);
    const h = Math.max(1, this.viewportH);
    const hwCap = this.isSoftwareRenderer ? 1920 : maxWidth;
    const hwCapH = this.isSoftwareRenderer ? 1080 : maxHeight;
    const maxRb = Math.min(this.renderer.capabilities.maxTextureSize || 4096, 4096);
    const capW = Math.min(hwCap, maxRb);
    const capH = Math.min(hwCapH, maxRb);
    const aspect = Math.max(0.25, w / h);
    let outW = capW;
    let outH = Math.round(outW / aspect);
    if (outH > capH) {
      outH = capH;
      outW = Math.round(outH * aspect);
    }

    const exportDpr = Math.max(1, outW / w);
    try {
      this.camera.clearViewOffset();
      this.camera.aspect = outW / outH;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(outW, outH, false);
      syncRadialPsfViewport(outH, 1);
      if (this.composer) {
        this.composer.setPixelRatio(1);
        this.composer.setSize(outW, outH);
      }
      this.sceneMsaaTarget?.setSize(outW, outH);
      this.bloomPass?.setSize(
        Math.max(1, Math.floor(outW * 0.5)),
        Math.max(1, Math.floor(outH * 0.5)),
      );
      this.fxaaPass?.material.uniforms.resolution.value.set(1 / outW, 1 / outH);
      this.resizeScenes(exportDpr);

      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      return await new Promise<Blob | null>((resolve) => {
        this.renderer.domElement.toBlob((result) => resolve(result), "image/png");
      });
    } finally {
      this.capturingWallpaper = false;
      if (!this.disposed()) {
        const rw = Math.max(1, this.viewportW);
        const rh = Math.max(1, this.viewportH);
        const restoreDpr = this.computeEffectiveDpr(rw, rh);
        this.lastRenderW = rw;
        this.lastRenderH = rh;
        this.lastRenderDpr = restoreDpr;
        this.resizeDirty = false;
        this.camera.aspect = rw / rh;
        this.applyCameraViewOffset(rw, rh, true);
        this.camera.updateProjectionMatrix();
        this.renderer.setPixelRatio(restoreDpr);
        this.renderer.setSize(rw, rh, false);
        syncRadialPsfViewport(rh, restoreDpr);
        if (this.composer) {
          this.composer.setPixelRatio(restoreDpr);
          this.composer.setSize(rw, rh);
        }
        this.sceneMsaaTarget?.setSize(
          Math.max(1, Math.floor(rw * restoreDpr)),
          Math.max(1, Math.floor(rh * restoreDpr)),
        );
        this.syncBloomResolution(rw, rh, restoreDpr);
        this.fxaaPass?.material.uniforms.resolution.value.set(
          1 / Math.max(1, rw * restoreDpr),
          1 / Math.max(1, rh * restoreDpr),
        );
        this.resizeScenes(restoreDpr);
        if (!this.contextLost()) {
          if (this.composer) {
            this.composer.render();
          } else {
            this.renderer.render(this.scene, this.camera);
          }
        }
      }
    }
  }

  dispose(): void {
      this.finishPass?.dispose();
      this.fxaaPass?.dispose();
      this.outputPass?.dispose();
      this.bloomPass?.dispose();
      this.composer?.dispose();
      this.composerTarget?.dispose();
      this.sceneMsaaTarget?.dispose();
      this.composerTarget = null;
      this.sceneMsaaTarget = null;
      this.composer = null;
      this.bloomPass = null;
      this.outputPass = null;
      this.fxaaPass = null;
      this.finishPass = null;
  }
}
