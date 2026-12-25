/**
 * Core WebGL2 Three.js Observatory Orchestrator for Ephemeris (v6.0).
 * Owns renderer, EffectComposer HDR bloom, ObservatoryCameraRig, ResizeObserver,
 * EngineAssetRegistry, Gaia starfield loader, raycast picking, and lazy ISceneController registry.
 */

import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";
import { getEffectiveDirectorCameraPresets } from "../content/directorPresets";
import { kelvinToLinearRgb } from "../domain/blackbody";
import {
  applyEnvironmentOverride,
  getActCameraPreset,
} from "../data/sceneProfiles";
import { warpOpticalBeta } from "../domain/relativisticOptics";
import { runtimeTrace } from "./tracing/traceRing";
import { clearLiveConsequence } from "../state/liveConsequence";
import {
  ACT_ORDER,
  useObservatoryStore,
  type ActId,
  type ObservatoryState,
  type PerformanceMode,
} from "../state/observatoryStore";
import { EngineAssetRegistry } from "./assetRegistry";
import { ObservatoryCameraRig } from "./cameraRig";
import {
  createInitialWebGpuSnapshot,
  probeWebGpuCapability,
  type WebGpuDeviceLike,
  type WebGpuGateSnapshot,
} from "./gpu/webgpuGate";
import { PALETTE } from "./palette";
import { disposeObjectTree } from "./gpuDispose";
import {
  collectDomClarityMetrics,
  installObservabilityHook,
  type EphemerisObsSnapshot,
} from "./observability";
import { disposeSceneGroup } from "./sceneHelpers";
import { DISPLAY_GRADE_SHADER } from "./shaders/post";
import { MILKY_WAY_FRAGMENT, MILKY_WAY_VERTEX } from "./shaders/sky";
import { syncRadialPsfViewport } from "./shaders/materialRegistry";
import {
  STAR_CORONA_SHELL_FRAGMENT,
  STAR_CORONA_SHELL_VERTEX,
  STAR_SURFACE_FRAGMENT,
  STAR_SURFACE_VERTEX,
} from "./shaders/star";
import { SCENE_LOADERS, createStartupController } from "./scenes/registry";
import {
  buildAmbientFallbackStars,
  loadRealGaiaStarfield,
} from "./starfieldLoader";
import { StereoXRManager } from "./xr/StereoXRManager";
import type {
  EngineContext,
  ISceneController,
  ProjectedPoint,
  ScreenLabel,
} from "./types";

const MAX_DPR = 1.5;
/** Non-blocking listener registration for resize / pointer streams (no preventDefault in these handlers). */
const PASSIVE_LISTENER: AddEventListenerOptions = { passive: true };
/** removeEventListener only honours `capture`; this matches the passive registrations above. */
const PASSIVE_REMOVE: EventListenerOptions = { capture: false };
const APP_VERSION = "36.70.0";
const MAX_RENDER_PIXELS_HW = 2_600_000;
const MAX_RENDER_PIXELS_SW = 1_200_000;
const FRAME_RING_LEN = 60;
/** Adaptive resolution (DRS) notches, best quality first. */
const ADAPTIVE_DPR_STEPS = [1.0, 0.88, 0.78, 0.72] as const;
const ADAPTIVE_EVAL_INTERVAL_MS = 1200;
const ADAPTIVE_STEP_DOWN_MIN_MS = 1200;
const ADAPTIVE_STEP_UP_MIN_MS = 3200;
const ADAPTIVE_MIN_SAMPLES = 30;
/** Bounded GPU VRAM residency: keep startup + Gaia + active + neighbor + 1 recent scene warm. */
export const MAX_RESIDENT_SCENES = 5;

const PINNED_SCENE_ACTS: ReadonlySet<ActId> = new Set<ActId>(["red-coast", "dark-forest"]);

/**
 * Pure LRU scene-eviction selector: returns the oldest unpinned resident act when resident
 * count exceeds `maxResident`, never evicting startup (`red-coast`), Gaia (`dark-forest`),
 * `activeAct`, or the immediate next preloaded neighbor.
 */
export function selectEvictableSceneAct(
  residentActs: readonly ActId[],
  lastUsedTick: ReadonlyMap<ActId, number>,
  activeAct: ActId,
  maxResident = MAX_RESIDENT_SCENES,
): ActId | null {
  if (residentActs.length <= maxResident) return null;
  const activeIdx = ACT_ORDER.indexOf(activeAct);
  const neighborAct =
    activeIdx >= 0 ? ACT_ORDER[(activeIdx + 1) % ACT_ORDER.length] : null;

  let oldestAct: ActId | null = null;
  let oldestTick = Infinity;
  for (let i = 0; i < residentActs.length; i++) {
    const id = residentActs[i];
    if (id === activeAct || id === neighborAct || PINNED_SCENE_ACTS.has(id)) continue;
    const tick = lastUsedTick.get(id) ?? -1;
    if (tick < oldestTick) {
      oldestTick = tick;
      oldestAct = id;
    }
  }
  return oldestAct;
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

export class ObservatoryEngine {
  private readonly container: HTMLElement;
  private readonly onLabels: (labels: ScreenLabel[]) => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cameraRig: ObservatoryCameraRig;
  private readonly stereoXR: StereoXRManager;
  private readonly assets: EngineAssetRegistry;
  private readonly ctx: EngineContext;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private fxaaPass: ShaderPass | null = null;
  private finishPass: ShaderPass | null = null;
  private composerTarget: THREE.WebGLRenderTarget | null = null;
  private sceneMsaaTarget: THREE.WebGLRenderTarget | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private ambientLight: THREE.AmbientLight;
  private keyLight: THREE.DirectionalLight;
  private milkyWayDome: THREE.Mesh;
  private ambientStars: THREE.Points | null = null;
  private readonly uGlobalTime = { value: 0 };
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpViewPos = new THREE.Vector3();
  private readonly tmpCamWorld = new THREE.Vector3();
  private readonly tmpTrackedTarget = new THREE.Vector3();
  private readonly tmpTrackedFallback = new THREE.Vector3();
  private readonly tmpTrackedOffset = new THREE.Vector3();
  private readonly frameLabels: ScreenLabel[] = [];

  private controllers = new Map<ActId, ISceneController>();
  private actLastUsedTick = new Map<ActId, number>();
  private actActivationSeq = 0;
  private actUseCounter = 0;
  private loadingActs = new Map<ActId, Promise<ISceneController>>();
  private preloadTimer: number | null = null;
  private preloadUsesIdleCallback = false;
  private pendingGaiaPoints: THREE.Points | null = null;
  private disposed = false;
  private contextLost = false;
  private capturingWallpaper = false;

  private viewportW = 1280;
  private viewportH = 720;
  private lastRenderW = 0;
  private lastRenderH = 0;
  private lastRenderDpr = 0;
  private lastBloomScale = -1;
  private resizeDirty = true;
  private canvasLeft = 0;
  private canvasTop = 0;
  private prevFrameMs = performance.now();
  private elapsedSec = 0;
  private deterministicStepPending = false;
  private lastLabelsEmpty = false;
  private viewOffsetX = 0;
  private viewOffsetY = 0;
  private cachedMobileInspectorH = 0;
  private lastMobileInspectorPollMs = 0;
  private readonly glRendererName: string;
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
  private uninstallObsHook: (() => void) | null = null;
  private lastSceneDrawCalls = 0;
  private lastSceneTriangles = 0;

  private lastAct: ActId;
  private lastTruthOverlay = false;
  private lastConfigRevision = useObservatoryStore.getState().configRevision;
  private lastAudioTheme = useObservatoryStore.getState().audioTheme;
  private activeProfileSource: "bundled" | "imported" = "bundled";
  private actEnterGeometries = 0;
  private actEnterTextures = 0;
  private currentEnvPreset: "cosmic" | "pastoral" = "cosmic";
  private lastCamReset = 0;
  private lastDirectorPresetCounter = 0;
  private lastFlyTo = 0;
  private lastCamZoomCounter = 0;
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };
  private maxPointerDrift = 0;
  private popoverOpenOnDown = false;
  private pointerDownTime = 0;
  private pointerDownButton = 0;
  private activePointers = new Set<number>();
  private hadMultiTouch = false;
  private frameProjectedAnchors: {
    x: number;
    y: number;
    wx: number;
    wy: number;
    wz: number;
  }[] = [];
  private frameProjectedAnchorCount = 0;
  private readonly tmpProjectedPoint: ProjectedPoint = { x: 0, y: 0, visible: false };
  private webgpuGateSnapshot: WebGpuGateSnapshot = createInitialWebGpuSnapshot(
    useObservatoryStore.getState().gpuBackendPreference,
  );
  private webgpuDevice: WebGpuDeviceLike | null = null;

  constructor(
    container: HTMLElement,
    onLabels: (labels: ScreenLabel[]) => void,
    onUnavailable: () => void,
  ) {
    this.container = container;
    this.onLabels = onLabels;

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: false,
        alpha: false,
        powerPreference: "high-performance",
        reversedDepthBuffer: true,
      });
    } catch {
      onUnavailable();
      throw new Error("WebGL unavailable");
    }

    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    this.renderer.setPixelRatio(dpr);
    syncRadialPsfViewport(this.viewportH, dpr);
    this.renderer.setClearColor(PALETTE.obsidianBg, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Manual reset: `info.render` must reflect the real 3D scene pass only, not post-processing quads.
    this.renderer.info.autoReset = false;
    this.renderer.domElement.className = "block w-full h-full cursor-grab";
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(44, 1, 0.1, 1600);
    this.cameraRig = new ObservatoryCameraRig(this.camera, this.renderer.domElement);

    const glCtx = this.renderer.getContext();
    let glRendererName = "";
    try {
      const dbg = glCtx.getExtension("WEBGL_debug_renderer_info");
      glRendererName = dbg
        ? String(glCtx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? "")
        : String(glCtx.getParameter(glCtx.RENDERER) ?? "");
    } catch {
      try {
        glRendererName = String(glCtx.getParameter(glCtx.RENDERER) ?? "");
      } catch {
        glRendererName = "";
      }
    }
    const isSw =
      /SwiftShader|llvmpipe|software/i.test(navigator.userAgent) ||
      /SwiftShader|llvmpipe|software/i.test(glRendererName) ||
      Boolean((globalThis as { navigator?: { webdriver?: boolean } }).navigator?.webdriver);

    this.stereoXR = new StereoXRManager(this.renderer, this.scene, this.camera, {
      getControlsTarget: (out) => out.copy(this.cameraRig.controls.target),
      setControlsEnabled: (enabled) => {
        this.cameraRig.controls.enabled = enabled;
      },
      restoreAfterXR: (savedPos, savedTarget) => {
        this.camera.position.copy(savedPos);
        this.camera.fov = this.controllers.get(this.lastAct)?.camera.fov ?? 44;
        this.cameraRig.controls.target.copy(savedTarget);
        this.cameraRig.controls.update();
        this.lastRenderW = 0;
        this.lastRenderH = 0;
        this.resizeDirty = true;
        this.applyPendingResize();
      },
      getActCameraPreset: (act) => {
        const ctrl = this.controllers.get(act);
        return ctrl ? { pos: ctrl.camera.pos, target: ctrl.camera.target } : null;
      },
      isSoftwareRenderer: isSw,
    });

    this.assets = new EngineAssetRegistry(this.renderer, isSw);
    this.glRendererName = glRendererName || "unknown";
    if (this.assets.envMap) {
      this.scene.environment = this.assets.envMap;
    }
    this.assets.upgradeCosmicEnvMap(this.renderer, (envMap) => {
      if (!this.disposed && this.currentEnvPreset === "cosmic") {
        this.scene.environment = envMap;
      }
    });

    this.ambientLight = new THREE.AmbientLight("#edeff2", 0.14);
    this.keyLight = new THREE.DirectionalLight("#fff5e6", 1.05);
    this.keyLight.position.set(12, 16, 10);
    this.scene.add(this.ambientLight, this.keyLight);

    const mwMat = new THREE.ShaderMaterial({
      vertexShader: MILKY_WAY_VERTEX,
      fragmentShader: MILKY_WAY_FRAGMENT,
      uniforms: {
        uMilkyWayMap: { value: this.assets.milkyWayTex },
        uHasMilkyWayMap: { value: this.assets.milkyWayTex.image ? 1 : 0 },
        uRelBeta: { value: 0.0 },
        uRelDir: { value: new THREE.Vector3(1, 0, 0) },
      },
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.milkyWayDome = new THREE.Mesh(
      new THREE.SphereGeometry(1150, 36, 24),
      mwMat,
    );
    if (!this.assets.milkyWayTex.image) {
      this.assets.onMilkyWayReady((tex) => {
        if (!this.disposed) {
          mwMat.uniforms.uMilkyWayMap.value = tex;
          mwMat.uniforms.uHasMilkyWayMap.value = 1;
        }
      });
    }
    this.scene.add(this.milkyWayDome);

    this.ambientStars = buildAmbientFallbackStars(dpr);
    this.scene.add(this.ambientStars);

    const self = this;
    this.ctx = {
      renderer: this.renderer,
      scene: this.scene,
      assets: this.assets,
      isSoftwareRenderer: isSw,
      uGlobalTime: this.uGlobalTime,
      get viewportW() {
        return self.viewportW;
      },
      get viewportH() {
        return self.viewportH;
      },
      projectToScreen: (pos) => this.projectToScreen(pos),
      flyToPoint: (worldPos, offsetDist, preferredDir) =>
        this.cameraRig.flyToPoint(worldPos, offsetDist, preferredDir),
      trackSubject: (targetId, worldPos, offset, fov, instant, lookOffset) =>
        this.cameraRig.trackSubject(targetId, worldPos, offset, fov, instant, lookOffset),
      flyToSolarTarget: (worldPos, bodyId, offsetDist, bias) =>
        this.cameraRig.flyToSolarTarget(worldPos, bodyId, offsetDist, bias),
      createStarMaterial: (tempK) => this.createStarMaterial(tempK),
      createCoronaShell: (tempK, scale) => this.createCoronaShell(tempK, scale),
      createCoronaSprite: (tempK, scale, opacity) =>
        this.createCoronaSprite(tempK, scale, opacity),
      setCameraLimits: (minDist, maxDist, near) =>
        this.cameraRig.setLimits(minDist, maxDist, near),
      getCameraPosition: (out) => this.camera.getWorldPosition(out),
      aimCameraAtDirection: (dir, fov, observerPos) =>
        this.cameraRig.aimAtDirection(dir, fov, observerPos),
      refreshEnvironment: () => {
        const st = useObservatoryStore.getState();
        const active = this.controllers.get(st.act);
        if (active) this.applyEnvironmentOnly(st.act, active, st);
      },
      disposeTree: (root) => disposeSceneGroup(root, this.assets),
    };

    const bootState = useObservatoryStore.getState();
    this.webgpuGateSnapshot = {
      ...createInitialWebGpuSnapshot(bootState.gpuBackendPreference),
      status: bootState.gpuBackendPreference === "webgl2" ? "fallback" : "probing",
    };
    let probeDeviceLost = false;
    void probeWebGpuCapability({
      preference: bootState.gpuBackendPreference,
      testMode: bootState.testMode,
      isSoftwareRenderer: this.ctx.isSoftwareRenderer,
      onDeviceLost: (reason) => {
        probeDeviceLost = true;
        if (this.disposed) return;
        this.webgpuDevice = null;
        this.webgpuGateSnapshot = {
          ...this.webgpuGateSnapshot,
          status: "fallback",
          computeReady: false,
          reason: `device-lost:${reason}`,
          failedStep: 6,
        };
      },
    })
      .then((res) => {
        if (this.disposed || probeDeviceLost) {
          res.device?.destroy();
          return;
        }
        this.webgpuGateSnapshot = res.snapshot;
        this.webgpuDevice = res.device;
      })
      .catch(() => {});

    void loadRealGaiaStarfield(
      dpr,
      this.ambientStars,
      () => this.disposed,
      (gaiaPoints) => {
        const darkForest = this.controllers.get("dark-forest");
        if (darkForest?.onGaiaLoaded) {
          darkForest.onGaiaLoaded(gaiaPoints);
        } else {
          this.pendingGaiaPoints = gaiaPoints;
        }
      },
    );

    try {
      const w = Math.max(1, this.container.clientWidth || window.innerWidth);
      const h = Math.max(1, this.container.clientHeight || window.innerHeight);
      const maxSamples = isSw ? 0 : Math.min(4, this.renderer.capabilities.maxSamples || 0);
      const msaaSamples = maxSamples;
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
      if (!isSw && msaaSamples === 0) {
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

    const initialState = useObservatoryStore.getState();
    this.elapsedSec = initialState.testMode && initialState.testTime !== null ? initialState.testTime : 0;
    this.deterministicStepPending = initialState.testMode && initialState.testFreeze;
    this.lastAct = initialState.act;
    this.lastCamZoomCounter = initialState.cameraZoomCounter;
    this.activateAct(initialState.act, true);

    this.updateViewportMetrics();
    this.applyPendingResize();
    this.resizeObserver = new ResizeObserver(() => this.updateViewportMetrics());
    this.resizeObserver.observe(this.container);
    window.addEventListener("resize", this.updateViewportMetrics, PASSIVE_LISTENER);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    this.renderer.domElement.addEventListener("webglcontextlost", this.onContextLost);
    this.renderer.domElement.addEventListener("webglcontextrestored", this.onContextRestored);
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown, PASSIVE_LISTENER);
    this.renderer.domElement.addEventListener("pointermove", this.onPointerMove, PASSIVE_LISTENER);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp, PASSIVE_LISTENER);
    this.renderer.domElement.addEventListener("pointercancel", this.onPointerCancel, PASSIVE_LISTENER);

    this.prevFrameMs = performance.now();
    this.uninstallObsHook = installObservabilityHook(() => this.buildObsSnapshot());
    if (typeof window !== "undefined") {
      // Pure lazy getter: zero per-frame allocation / GC churn, always fresh on read.
      Object.defineProperty(window, "__EPHEMERIS_AUDIT__", {
        configurable: true,
        get: () => this.buildAuditSnapshot(),
      });
      Object.defineProperty(window, "__EPHEMERIS_PERF__", {
        configurable: true,
        get: () => this.buildPerfSnapshot(),
      });
      window.__EPHEMERIS_TRACE__ = (opts) => runtimeTrace.snapshot(opts);
    }
    if (typeof window !== "undefined") {
      window.__EPHEMERIS_CAMERA_ORBIT__ = (dThetaRad: number, dPhiRad = 0) => {
        this.cameraRig.nudgeOrbit(dThetaRad, dPhiRad);
      };
      window.__EPHEMERIS_SETTLE_CAMERA__ = () => {
        const st = useObservatoryStore.getState();
        const act = this.controllers.get(st.act);
        if (act && st.flyToCounter !== this.lastFlyTo) {
          this.lastFlyTo = st.flyToCounter;
          act.onFlyToSelected?.(st, this.ctx);
        }
        this.cameraRig.snapPendingTransition(act, st);
        (act as { snapDisplayState?: (s: ObservatoryState) => void } | undefined)?.snapDisplayState?.(st);
      };
    }
    this.renderer.setAnimationLoop(this.tick);
  }

  enterXR(): Promise<boolean> {
    return this.stereoXR.enterXR();
  }

  exitXR(): Promise<void> {
    return this.stereoXR.exitXR();
  }

  toggleGyro(enable: boolean): Promise<boolean> {
    return this.stereoXR.requestGyro(enable);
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
      this.ctx.isSoftwareRenderer ||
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
  private buildPerfSnapshot() {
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

  private buildAuditSnapshot() {
    const info = this.renderer.info;
    const target = this.cameraRig.controls.target;
    const state = useObservatoryStore.getState();
    const ctrl = this.controllers.get(state.act);
    let diagnostics = null;
    let invariantsFailed = 0;
    let ready = Boolean(ctrl);
    if (ctrl?.getDiagnostics) {
      try {
        diagnostics = ctrl.getDiagnostics(state);
        ready = diagnostics.ready;
        invariantsFailed = diagnostics.invariants.filter(
          (inv) => !inv.ok && inv.severity === "error",
        ).length;
      } catch (err) {
        runtimeTrace.emit({
          kind: "error",
          act: state.act,
          label: "scene:getDiagnostics",
          ok: false,
          detail: err instanceof Error ? err.message : String(err),
        });
        ready = false;
        invariantsFailed = 1;
      }
    }
    return {
      version: APP_VERSION,
      act: state.act,
      drawCalls: this.lastSceneDrawCalls || info.render.calls,
      triangles: this.lastSceneTriangles || info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      cameraPos: [Number(this.camera.position.x.toFixed(3)), Number(this.camera.position.y.toFixed(3)), Number(this.camera.position.z.toFixed(3))] as [number, number, number],
      cameraTarget: [Number(target.x.toFixed(3)), Number(target.y.toFixed(3)), Number(target.z.toFixed(3))] as [number, number, number],
      visibleLabelCount: this.frameLabels.filter((label) => label.visible !== false).length,
      ready,
      diagnostics,
      invariantsFailed,
      traceCounters: runtimeTrace.getCounters(),
      profileSource: this.activeProfileSource,
    };
  }

  private buildObsSnapshot(): EphemerisObsSnapshot {
    const state = useObservatoryStore.getState();
    const info = this.renderer.info;
    const count = this.frameTimeCount;
    const sorted = Array.from(this.frameTimesMs.subarray(0, count)).sort((a, b) => a - b);
    const avg =
      sorted.length > 0
        ? Number((sorted.reduce((acc, v) => acc + v, 0) / sorted.length).toFixed(2))
        : 0;
    const p95 =
      sorted.length > 0
        ? Number((sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0).toFixed(2))
        : 0;
    return {
      version: APP_VERSION,
      timestamp: new Date().toISOString(),
      act: state.act,
      depth: state.depth,
      locale: state.locale,
      presentationMode: state.presentationMode,
      stereoMode: state.stereoMode,
      xrPresenting: this.renderer.xr.isPresenting,
      render: {
        backend: "webgl2",
        webgpuAvailable: typeof navigator !== "undefined" && "gpu" in navigator,
        glRenderer: this.glRendererName,
        isSoftwareRenderer: this.ctx.isSoftwareRenderer,
        width: this.viewportW,
        height: this.viewportH,
        dpr: this.lastRenderDpr || Math.min(window.devicePixelRatio || 1, MAX_DPR),
        drawCalls: this.lastSceneDrawCalls || info.render.calls,
        triangles: this.lastSceneTriangles || info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        shadowMapEnabled: this.renderer.shadowMap.enabled,
        frameTimeMsAvg: avg,
        frameTimeMsP95: p95,
        fps: avg > 0 ? Math.round(1000 / avg) : 0,
        performanceMode: state.performanceMode,
        adaptiveDprScale: this.adaptiveDprScale,
        webgpuGate: this.webgpuGateSnapshot,
      },
      camera: {
        position: [
          Number(this.camera.position.x.toFixed(3)),
          Number(this.camera.position.y.toFixed(3)),
          Number(this.camera.position.z.toFixed(3)),
        ],
        target: [
          Number(this.cameraRig.controls.target.x.toFixed(3)),
          Number(this.cameraRig.controls.target.y.toFixed(3)),
          Number(this.cameraRig.controls.target.z.toFixed(3)),
        ],
        fov: Number(this.camera.fov.toFixed(2)),
        near: Number(this.camera.near.toFixed(4)),
        far: Number(this.camera.far.toFixed(1)),
      },
      assets: this.assets.getAssetTelemetry(),
      hud: collectDomClarityMetrics(),
    };
  }

  private createStarMaterial(tempK: number): THREE.ShaderMaterial {
    const [r, g, b] = kelvinToLinearRgb(tempK);
    const mat = new THREE.ShaderMaterial({
      vertexShader: STAR_SURFACE_VERTEX,
      fragmentShader: STAR_SURFACE_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(r, g, b) },
        uTime: { value: 0 },
        uSunMap: { value: this.assets.sunHmiTex },
        uHasSunMap: { value: this.assets.sunHmiTex.image ? 1 : 0 },
        uRupture: { value: 0 },
        uCoreHeat: { value: 0 },
      },
    });
    // Share live global clock by default; scenes with pauseable time override uniforms.uTime cleanly
    mat.uniforms.uTime = this.uGlobalTime;
    if (!this.assets.sunHmiTex.image) {
      this.assets.onSunHmiReady(() => {
        if (!this.disposed) {
          mat.uniforms.uHasSunMap.value = 1;
        }
      });
    }
    return mat;
  }

  private createCoronaShell(tempK: number, scale = 1.42): THREE.Mesh {
    const [r, g, b] = kelvinToLinearRgb(tempK);
    const mesh = new THREE.Mesh(
      this.assets.sphereMed,
      new THREE.ShaderMaterial({
        vertexShader: STAR_CORONA_SHELL_VERTEX,
        fragmentShader: STAR_CORONA_SHELL_FRAGMENT,
        uniforms: {
          uColor: { value: new THREE.Color(r, g, b) },
          uTime: this.uGlobalTime,
          uOpacity: { value: 1.0 },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    mesh.scale.setScalar(scale);
    return mesh;
  }

  private createCoronaSprite(
    tempK: number,
    scale: number,
    opacity = 0.16,
  ): THREE.Sprite {
    const [r, g, b] = kelvinToLinearRgb(tempK);
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.assets.coronaTex,
        color: new THREE.Color(r, g, b),
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    sp.scale.setScalar(scale);
    return sp;
  }

  private registerController(act: ActId, ctrl: ISceneController): ISceneController {
    const existing = this.controllers.get(act);
    if (existing) {
      if (existing !== ctrl) {
        ctrl.dispose(this.ctx);
      }
      return existing;
    }
    if (this.pendingGaiaPoints && ctrl.onGaiaLoaded) {
      ctrl.onGaiaLoaded(this.pendingGaiaPoints);
      this.pendingGaiaPoints = null;
    }
    ctrl.group.visible = false;
    this.scene.add(ctrl.group);
    this.controllers.set(act, ctrl);
    this.actLastUsedTick.set(act, ++this.actUseCounter);
    // Enforce MAX_RESIDENT_SCENES immediately on async preload completion as well as act switches
    this.evictStaleScenes(this.lastAct);
    return ctrl;
  }

  private evictStaleScenes(activeAct: ActId): void {
    // Cap loop iterations to current resident size to guarantee termination even if all acts are pinned
    const maxSteps = this.controllers.size;
    for (let step = 0; step < maxSteps && this.controllers.size > MAX_RESIDENT_SCENES; step++) {
      const residentIds = Array.from(this.controllers.keys());
      const victim = selectEvictableSceneAct(
        residentIds,
        this.actLastUsedTick,
        activeAct,
        MAX_RESIDENT_SCENES,
      );
      if (!victim) break;
      const ctrl = this.controllers.get(victim);
      if (!ctrl) break;
      const geoBefore = this.renderer.info.memory.geometries;
      const texBefore = this.renderer.info.memory.textures;
      this.scene.remove(ctrl.group);
      ctrl.dispose(this.ctx);
      this.controllers.delete(victim);
      this.actLastUsedTick.delete(victim);
      const memAfter = this.renderer.info.memory;
      runtimeTrace.emit({
        kind: "act:exit",
        act: victim,
        label: "lru-evict",
        ok: true,
        geometriesDelta: memAfter.geometries - geoBefore,
        texturesDelta: memAfter.textures - texBefore,
        detail: `resident=${this.controllers.size},geo=${memAfter.geometries},tex=${memAfter.textures}`,
      });
    }
  }

  private preloadAct(act: ActId): Promise<ISceneController> {
    const existing = this.controllers.get(act);
    if (existing) return Promise.resolve(existing);
    const pending = this.loadingActs.get(act);
    if (pending) return pending;

    const syncCtrl = createStartupController(act, this.ctx);
    if (syncCtrl) {
      return Promise.resolve(this.registerController(act, syncCtrl));
    }

    const loadStart = performance.now();
    const promise = SCENE_LOADERS[act](this.ctx)
      .then((ctrl) => {
        if (this.disposed) {
          ctrl.dispose(this.ctx);
          return ctrl;
        }
        runtimeTrace.emit({
          kind: "act:load",
          act,
          label: "lazy-chunk",
          durationMs: performance.now() - loadStart,
          ok: true,
        });
        return this.registerController(act, ctrl);
      })
      .finally(() => {
        this.loadingActs.delete(act);
      });
    this.loadingActs.set(act, promise);
    return promise;
  }

  private scheduleNeighborPreload(act: ActId): void {
    const idx = ACT_ORDER.indexOf(act);
    const nextAct = idx >= 0 ? ACT_ORDER[(idx + 1) % ACT_ORDER.length] : null;
    if (!nextAct || this.controllers.has(nextAct) || this.loadingActs.has(nextAct)) return;
    this.cancelPendingPreload();
    const start = () => {
      this.preloadTimer = null;
      this.preloadUsesIdleCallback = false;
      if (!this.disposed) {
        if (nextAct === "pocket-universe") {
          // Pre-warm pastoral PMREM cubemap during idle time to eliminate first-switch hitch into Act 09
          this.assets.getPastoralEnvMap(this.renderer);
        }
        void this.preloadAct(nextAct).catch(() => {});
      }
    };
    // Defer to an idle period so background scene imports never interrupt camera drags or UI clicks.
    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
    };
    if (typeof idleWindow.requestIdleCallback === "function") {
      this.preloadUsesIdleCallback = true;
      this.preloadTimer = idleWindow.requestIdleCallback(start, { timeout: 1600 });
    } else {
      this.preloadUsesIdleCallback = false;
      this.preloadTimer = window.setTimeout(start, 1100);
    }
  }

  private cancelPendingPreload(): void {
    if (this.preloadTimer === null) return;
    if (this.preloadUsesIdleCallback) {
      const idleWindow = window as Window & { cancelIdleCallback?: (handle: number) => void };
      idleWindow.cancelIdleCallback?.(this.preloadTimer);
    } else {
      window.clearTimeout(this.preloadTimer);
    }
    this.preloadTimer = null;
    this.preloadUsesIdleCallback = false;
  }

  private applyEnvironmentOnly(
    act: ActId,
    active: ISceneController,
    state: ObservatoryState,
  ): void {
    const baseEnv = active.getEnvironment?.(state) ?? {};
    const { env, source } = applyEnvironmentOverride(act, baseEnv, state.customSceneProfiles);
    this.activeProfileSource = source;
    if (this.ambientStars) {
      this.ambientStars.visible = env.showAmbientStars ?? true;
      this.ambientStars.geometry.setDrawRange(0, act === "dark-forest" ? Infinity : 2800);
    }
    this.milkyWayDome.visible = env.showMilkyWay ?? true;
    this.renderer.toneMappingExposure = env.toneMappingExposure ?? 0.94;
    if (this.bloomPass) {
      this.bloomPass.strength = state.truthOverlay ? 0 : (env.bloomStrength ?? 0.34);
      this.bloomPass.threshold = env.bloomThreshold ?? 1.18;
      // Skip the 5 full-screen blur passes entirely when bloom is effectively off (e.g. truthOverlay).
      this.bloomPass.enabled = this.bloomPass.strength > 0.005;
    }
    this.keyLight.intensity = env.keyIntensity ?? (env.selfLit ? 0 : 1.05);
    this.ambientLight.intensity = env.ambientIntensity ?? (env.selfLit ? 0.12 : 0.16);
    this.scene.environmentIntensity = env.environmentIntensity ?? (env.selfLit ? 0.24 : 0.32);
    const envPreset = env.environmentPreset ?? "cosmic";
    this.currentEnvPreset = envPreset;
    this.scene.environment =
      envPreset === "pastoral"
        ? this.assets.getPastoralEnvMap(this.renderer)
        : this.assets.envMap;
    this.renderer.shadowMap.enabled = env.shadowMapEnabled ?? false;
    this.scene.fog = env.fog ?? null;
  }

  private resolveActiveCameraPreset(
    act: ActId,
    active: ISceneController,
    state: ObservatoryState,
  ) {
    return state.customSceneProfiles?.[act]?.camera
      ? getActCameraPreset(act, state.customSceneProfiles)
      : active.camera;
  }

  private applyActiveEnvironment(
    act: ActId,
    active: ISceneController,
    isInitial: boolean,
  ): void {
    this.actLastUsedTick.set(act, ++this.actUseCounter);
    for (const [id, ctrl] of this.controllers.entries()) {
      ctrl.group.visible = id === act;
    }

    const state = useObservatoryStore.getState();
    this.applyEnvironmentOnly(act, active, state);

    // Gate P5 (Transition Isolation): always hard-snap camera between unrelated acts
    // under the screen-space cross-dissolve curtain instead of lerping through foreign geometry,
    // including any scenario-specific framing requested inside onEnter().
    clearLiveConsequence();
    this.cameraRig.applyPreset(this.resolveActiveCameraPreset(act, active, state), true);
    active.onEnter?.(this.ctx, state);
    this.cameraRig.snapPendingTransition(active, state);
    this.evictStaleScenes(act);
    const mem = this.renderer.info.memory;
    this.actEnterGeometries = mem.geometries;
    this.actEnterTextures = mem.textures;
    runtimeTrace.emit({
      kind: "act:enter",
      act,
      label: isInitial ? "initial" : "switch",
      ok: true,
      detail: `profile=${this.activeProfileSource},geo=${mem.geometries},tex=${mem.textures}`,
    });
    this.scheduleNeighborPreload(act);
  }

  private activateAct(act: ActId, isInitial: boolean): void {
    const seq = ++this.actActivationSeq;
    const cached = this.controllers.get(act) ?? createStartupController(act, this.ctx);
    if (cached) {
      const active = this.registerController(act, cached);
      this.applyActiveEnvironment(act, active, isInitial);
      return;
    }

    // Keep currently visible act rendered until incoming lazy scene resolves (prevents black-screen flashes on switch)
    void this.preloadAct(act)
      .then((loaded) => {
        if (!this.disposed && this.lastAct === act && this.actActivationSeq === seq) {
          this.applyActiveEnvironment(act, loaded, isInitial);
        }
      })
      .catch((err) => {
        if (this.disposed || this.actActivationSeq !== seq) return;
        console.warn(`[Ephemeris] Failed to load act "${act}":`, err);
        // Recover from stale hashed JS chunks after a live deploy instead of leaving a black screen
        const msg = err instanceof Error ? err.message : String(err);
        const isChunkError =
          /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError|404/i.test(
            msg,
          );
        if (isChunkError && typeof window !== "undefined") {
          try {
            const key = "ephemeris:chunk-reload-ts";
            const lastTs = Number(window.sessionStorage.getItem(key) ?? "0");
            if (!Number.isFinite(lastTs) || Date.now() - lastTs > 15_000) {
              window.sessionStorage.setItem(key, String(Date.now()));
              const url = new URL(window.location.href);
              url.searchParams.set("act", act);
              window.location.replace(url.toString());
              return;
            }
          } catch {
            // sessionStorage unavailable; fall through to fallback recovery
          }
        }
        // Fallback: keep current loaded controller visible instead of leaving all scenes hidden
        const fallback = this.controllers.get(this.lastAct) ?? this.controllers.values().next().value;
        if (fallback && !this.disposed) {
          fallback.group.visible = true;
        }
      });
  }

  private updateViewportMetrics = (): void => {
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
    const budget = this.ctx.isSoftwareRenderer ? MAX_RENDER_PIXELS_SW : MAX_RENDER_PIXELS_HW;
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

  private updateDynamicViewOffset(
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

  private applyPendingResize(): void {
    if (this.renderer.xr.isPresenting) return;
    if (!this.resizeDirty) return;
    this.resizeDirty = false;
    const w = this.viewportW;
    const h = this.viewportH;
    const dpr = this.computeEffectiveDpr(w, h);
    const bloomScale =
      this.ctx.isSoftwareRenderer ||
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
      if (this.ambientStars) {
        (this.ambientStars.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value = dpr;
      }
      for (const ctrl of this.controllers.values()) {
        ctrl.onResize?.(dpr);
      }
    }
    if (bloomScaleChanged || (bloomScale !== 1.0 && (sizeChanged || dprChanged))) {
      this.syncBloomResolution(w, h, dpr);
    }
  }

  /** UnrealBloomPass.setSize internally halves dimensions once; pass 0.5x (SW) / 1.0x (HW). */
  private syncBloomResolution(w: number, h: number, dpr: number): void {
    if (!this.bloomPass) return;
    const bloomScale =
      this.ctx.isSoftwareRenderer ||
      useObservatoryStore.getState().performanceMode === "eco"
        ? 0.5
        : 1.0;
    const bloomDpr = Math.min(dpr, 1.5);
    this.bloomPass.setSize(
      Math.max(1, Math.floor(w * bloomDpr * bloomScale)),
      Math.max(1, Math.floor(h * bloomDpr * bloomScale)),
    );
  }

  private projectToScreen(pos: THREE.Vector3): ProjectedPoint {
    this.tmpViewPos.copy(pos).applyMatrix4(this.camera.matrixWorldInverse);
    const inFront = this.tmpViewPos.z < -this.camera.near;
    this.tmpVec.copy(pos).project(this.camera);
    const px = (this.tmpVec.x * 0.5 + 0.5) * this.viewportW;
    const py = (-this.tmpVec.y * 0.5 + 0.5) * this.viewportH;
    const visible =
      inFront &&
      this.tmpVec.x > -0.98 &&
      this.tmpVec.x < 0.98 &&
      this.tmpVec.y > -0.98 &&
      this.tmpVec.y < 0.98;
    const idx = this.frameProjectedAnchorCount++;
    let slot = this.frameProjectedAnchors[idx];
    if (!slot) {
      slot = { x: px, y: py, wx: pos.x, wy: pos.y, wz: pos.z };
      this.frameProjectedAnchors.push(slot);
    } else {
      slot.x = px;
      slot.y = py;
      slot.wx = pos.x;
      slot.wy = pos.y;
      slot.wz = pos.z;
    }
    this.tmpProjectedPoint.x = px;
    this.tmpProjectedPoint.y = py;
    this.tmpProjectedPoint.visible = visible;
    return this.tmpProjectedPoint;
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.activePointers.add(e.pointerId);
    if (e.button === 0) {
      this.renderer.domElement.classList.remove("cursor-grab");
      this.renderer.domElement.classList.add("cursor-grabbing");
    }
    if (this.activePointers.size > 1) {
      this.hadMultiTouch = true;
    }
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
    this.maxPointerDrift = 0;
    this.popoverOpenOnDown =
      document.querySelector(
        '[data-testid="settings-popover"], [data-testid="music-deck-popover"], [data-testid="stereo-xr-popover"]',
      ) !== null;
    this.pointerDownTime = performance.now();
    this.pointerDownButton = e.button;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.activePointers.has(e.pointerId)) {
      const d = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y,
      );
      if (d > this.maxPointerDrift) this.maxPointerDrift = d;
    }
  };

  private onPointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size === 0) {
      this.hadMultiTouch = false;
      this.renderer.domElement.classList.remove("cursor-grabbing");
      this.renderer.domElement.classList.add("cursor-grab");
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    const wasMulti = this.hadMultiTouch || this.activePointers.size > 1;
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size === 0) {
      this.hadMultiTouch = false;
      this.renderer.domElement.classList.remove("cursor-grabbing");
      this.renderer.domElement.classList.add("cursor-grab");
    }
    if (wasMulti || this.pointerDownButton !== 0) return;
    const moved = Math.max(
      this.maxPointerDrift,
      Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y,
      ),
    );
    if (moved > 12 || performance.now() - this.pointerDownTime > 380) return;

    const state = useObservatoryStore.getState();
    this.stereoXR.setRaycasterForPointer(
      this.raycaster,
      e.clientX,
      e.clientY,
      this.canvasLeft,
      this.canvasTop,
      this.viewportW,
      this.viewportH,
      this.camera,
      state.stereoMode,
    );
    const active = this.controllers.get(state.act);
    const hit3DTarget = active?.onPick?.(this.raycaster, state, this.ctx) ?? false;

    if (
      !hit3DTarget &&
      !this.popoverOpenOnDown &&
      (!state.hudCollapsed || state.tomokoOpen) &&
      !state.presentationMode &&
      state.activeModal === "none"
    ) {
      state.patch({ hudCollapsed: true, tomokoOpen: false });
    }
  };

  private onVisibilityChange = (): void => {
    if (!document.hidden) {
      this.prevFrameMs = performance.now();
    }
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    runtimeTrace.emit({
      kind: "error",
      act: this.lastAct,
      label: "webglcontextlost",
      ok: false,
      detail: "WebGL context lost",
    });
  };

  private onContextRestored = (): void => {
    this.contextLost = false;
    this.prevFrameMs = performance.now();
    this.lastRenderW = 0;
    this.lastRenderH = 0;
    this.resizeDirty = true;
    this.assets.regenerateEnvMap(this.renderer, (envMap) => {
      if (!this.disposed) this.scene.environment = envMap;
    });
  };

  private tick = (nowMs: number): void => {
    const xrPresenting = this.renderer.xr.isPresenting;
    if (
      this.disposed ||
      (!xrPresenting && document.hidden) ||
      this.contextLost ||
      this.capturingWallpaper
    ) {
      this.prevFrameMs = nowMs;
      return;
    }

    if (!xrPresenting) {
      this.applyPendingResize();
    }

    const rawDt = Math.max(0, (nowMs - this.prevFrameMs) / 1000);
    this.prevFrameMs = nowMs;
    const frameMs = Math.min(rawDt * 1000, 250);
    this.frameTimesMs[this.frameTimeCursor] = frameMs;
    this.frameTimeCursor = (this.frameTimeCursor + 1) % FRAME_RING_LEN;
    if (this.frameTimeCount < FRAME_RING_LEN) this.frameTimeCount++;
    const dt = this.deterministicStepPending ? 0 : Math.min(rawDt, 0.05);
    this.deterministicStepPending = false;
    const camDt = dt;
    this.elapsedSec += dt;

    const state = useObservatoryStore.getState();
    this.uGlobalTime.value = this.elapsedSec;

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

    if (state.act !== this.lastAct) {
      const prevAct = this.lastAct;
      const memBefore = this.renderer.info.memory;
      this.controllers.get(prevAct)?.onExit?.(this.ctx);
      const memAfter = this.renderer.info.memory;
      runtimeTrace.emit({
        kind: "act:exit",
        act: prevAct,
        label: `to:${state.act}`,
        ok: true,
        geometriesDelta: memAfter.geometries - this.actEnterGeometries,
        texturesDelta: memAfter.textures - this.actEnterTextures,
        detail: `geo=${memBefore.geometries}->${memAfter.geometries},tex=${memBefore.textures}->${memAfter.textures}`,
      });
      this.lastAct = state.act;
      this.activateAct(state.act, false);
    }
    if (state.audioTheme !== this.lastAudioTheme) {
      const prevTheme = this.lastAudioTheme;
      this.lastAudioTheme = state.audioTheme;
      runtimeTrace.emit({
        kind: "audio:switch",
        act: state.act,
        label: state.audioTheme,
        ok: true,
        detail: `from=${prevTheme}`,
      });
    }
    if (state.configRevision !== this.lastConfigRevision) {
      this.lastConfigRevision = state.configRevision;
      const activeCtrl = this.controllers.get(state.act);
      if (activeCtrl) {
        this.applyEnvironmentOnly(state.act, activeCtrl, state);
        if (state.customSceneProfiles?.[state.act]?.camera && !xrPresenting) {
          this.cameraRig.applyPreset(
            this.resolveActiveCameraPreset(state.act, activeCtrl, state),
            false,
          );
        }
      }
      runtimeTrace.emit({
        kind: "config:apply",
        act: state.act,
        label: state.importProvenance?.importerId ?? "canonical-reset",
        ok: true,
        detail: `rev=${state.configRevision},profile=${this.activeProfileSource}`,
      });
    }
    if (state.truthOverlay !== this.lastTruthOverlay) {
      this.lastTruthOverlay = state.truthOverlay;
      const activeCtrl = this.controllers.get(state.act);
      if (activeCtrl) this.applyEnvironmentOnly(state.act, activeCtrl, state);
    }
    if (state.cameraResetCounter !== this.lastCamReset) {
      const resetTarget = this.controllers.get(state.act);
      if (resetTarget) {
        this.lastCamReset = state.cameraResetCounter;
        if (!xrPresenting) {
          const handled = resetTarget.onCameraReset?.(this.ctx, state) ?? false;
          if (!handled) {
            this.cameraRig.applyPreset(
              this.resolveActiveCameraPreset(state.act, resetTarget, state),
              false,
            );
          }
        }
      }
    }
    if (state.cameraZoomCounter !== this.lastCamZoomCounter) {
      this.lastCamZoomCounter = state.cameraZoomCounter;
      if (!xrPresenting) {
        this.cameraRig.zoomBy(state.cameraZoomDelta);
      }
    }
    const active = this.controllers.get(state.act);
    if (state.flyToCounter !== this.lastFlyTo && active) {
      this.lastFlyTo = state.flyToCounter;
      if (!xrPresenting) {
        active.onFlyToSelected?.(state, this.ctx);
      }
    }

    const labels = this.frameLabels;
    labels.length = 0;
    this.frameProjectedAnchorCount = 0;
    if (active) {
      try {
        active.update(dt, this.elapsedSec, state, this.ctx, labels);
      } catch (err) {
        runtimeTrace.emit({
          kind: "error",
          act: state.act,
          label: "scene:update",
          ok: false,
          detail: err instanceof Error ? err.message : String(err),
        });
        console.warn(`[Ephemeris] Scene update error in "${state.act}":`, err);
      }
      if (state.directorPresetCounter !== this.lastDirectorPresetCounter) {
        this.lastDirectorPresetCounter = state.directorPresetCounter;
        const presets = getEffectiveDirectorCameraPresets(
          state.act,
          state.activeStarSystemId,
          state.customStarSystem,
        );
        const preset = presets.find((p) => p.id === state.directorPresetId);
        if (preset && !xrPresenting) {
          if (
            preset.trackSubject &&
            active.getTrackedTargetPosition?.(
              preset.trackSubject,
              state,
              this.tmpTrackedTarget,
            )
          ) {
            if (preset.trackOffset) {
              this.tmpTrackedFallback.set(
                preset.trackOffset[0],
                preset.trackOffset[1],
                preset.trackOffset[2],
              );
            } else {
              this.tmpTrackedFallback.set(
                preset.position[0] - preset.target[0],
                preset.position[1] - preset.target[1],
                preset.position[2] - preset.target[2],
              );
            }
            const hasCustomOffset = active.getTrackedTargetOffset?.(
              preset.trackSubject,
              state,
              this.tmpTrackedFallback,
              this.tmpTrackedOffset,
            );
            if (!hasCustomOffset) {
              this.tmpTrackedOffset.copy(this.tmpTrackedFallback);
            }
            this.cameraRig.trackSubject(
              preset.trackSubject,
              this.tmpTrackedTarget,
              this.tmpTrackedOffset,
              preset.fov ?? 46,
              false,
            );
          } else {
            this.cameraRig.applyPreset(
              {
                pos: [preset.position[0], preset.position[1], preset.position[2]],
                target: [preset.target[0], preset.target[1], preset.target[2]],
                fov: preset.fov ?? 46,
              },
              false,
            );
          }
        }
      }
      if (!xrPresenting) {
        this.cameraRig.update(camDt, active, state);
        if (
          !Number.isFinite(this.camera.position.x) ||
          !Number.isFinite(this.camera.position.y) ||
          !Number.isFinite(this.camera.position.z) ||
          !Number.isFinite(this.cameraRig.controls.target.x)
        ) {
          this.cameraRig.applyPreset(active.camera, true);
        }
      }
    }
    if (xrPresenting) {
      this.stereoXR.updateXR(dt, state);
    } else {
      this.stereoXR.applyGyro(dt);
      this.updateDynamicViewOffset(dt, state);
    }
    this.camera.getWorldPosition(this.tmpCamWorld);
    this.milkyWayDome.position.copy(this.tmpCamWorld);
    if (this.ambientStars) this.ambientStars.position.copy(this.tmpCamWorld);
    // Act 07 WarpMetricOverlay locks the curvature vessel bow strictly along world +X (matching uRelDir = (1, 0, 0))
    const relBeta =
      state.act === "geometry-cosmos"
        ? warpOpticalBeta(state.warpMode, state.warpBeta)
        : 0.0;
    const mwMat = this.milkyWayDome.material as THREE.ShaderMaterial;
    if (mwMat.uniforms.uRelBeta.value !== relBeta) {
      mwMat.uniforms.uRelBeta.value = relBeta;
    }
    if (this.ambientStars) {
      const stMat = this.ambientStars.material as THREE.ShaderMaterial;
      if (stMat.uniforms.uRelBeta.value !== relBeta) {
        stMat.uniforms.uRelBeta.value = relBeta;
      }
    }

    if (xrPresenting) {
      // NEVER render through EffectComposer while WebXR is presenting
      this.renderer.info.reset();
      this.renderer.render(this.scene, this.camera);
      this.lastSceneDrawCalls = this.renderer.info.render.calls;
      this.lastSceneTriangles = this.renderer.info.render.triangles;
    } else {
      // Gate P6: apply reversible cinema breathing & pointer micro-parallax before label projection & render,
      // restoring exact base pose in finally so OrbitControls never accumulates drift.
      try {
        this.cameraRig.pushCinemaMicroPose(camDt, state);

        // Sync projected label screen coordinates with the exact current-frame camera matrix & positive view depth
        const anchorCount = this.frameProjectedAnchorCount;
        if (state.stereoMode !== "sbs" && labels.length > 0 && anchorCount > 0) {
          this.camera.updateMatrixWorld();
          const anchors = this.frameProjectedAnchors;
          let aCursor = 0;
          for (let i = 0; i < labels.length; i++) {
            const lbl = labels[i];
            let anchor: (typeof anchors)[number] | undefined;
            for (let step = 0; step < anchorCount; step++) {
              const idx = (aCursor + step) % anchorCount;
              const cand = anchors[idx];
              if (cand.x === lbl.x && cand.y === lbl.y) {
                anchor = cand;
                aCursor = (idx + 1) % anchorCount;
                break;
              }
            }
            if (!anchor) continue;
            this.tmpVec.set(anchor.wx, anchor.wy, anchor.wz);
            this.tmpViewPos.copy(this.tmpVec).applyMatrix4(this.camera.matrixWorldInverse);
            const inFront = this.tmpViewPos.z < -this.camera.near;
            this.tmpVec.project(this.camera);
            lbl.x = (this.tmpVec.x * 0.5 + 0.5) * this.viewportW;
            lbl.y = (-this.tmpVec.y * 0.5 + 0.5) * this.viewportH;
            lbl.visible =
              inFront &&
              this.tmpVec.x > -0.98 &&
              this.tmpVec.x < 0.98 &&
              this.tmpVec.y > -0.98 &&
              this.tmpVec.y < 0.98;
          }
        }

        if (state.stereoMode === "sbs") {
          this.renderer.info.reset();
          this.stereoXR.renderSBS(
            this.scene,
            this.camera,
            this.viewportW,
            this.viewportH,
            state,
            this.cameraRig.controls.target,
          );
          this.lastSceneDrawCalls = this.renderer.info.render.calls;
          this.lastSceneTriangles = this.renderer.info.render.triangles;
        } else if (state.stereoMode === "anaglyph") {
          this.renderer.info.reset();
          this.stereoXR.renderAnaglyph(
            this.scene,
            this.camera,
            this.viewportW,
            this.viewportH,
            this.lastRenderDpr || 1,
            this.ctx.isSoftwareRenderer,
            state,
            this.cameraRig.controls.target,
          );
          this.lastSceneDrawCalls = this.renderer.info.render.calls;
          this.lastSceneTriangles = this.renderer.info.render.triangles;
        } else if (this.composer) {
          this.composer.render();
        } else {
          this.renderer.info.reset();
          this.renderer.render(this.scene, this.camera);
          this.lastSceneDrawCalls = this.renderer.info.render.calls;
          this.lastSceneTriangles = this.renderer.info.render.triangles;
        }
      } finally {
        this.cameraRig.popCinemaMicroPose();
      }
    }

    if (labels.length > 0 || !this.lastLabelsEmpty) {
      this.lastLabelsEmpty = labels.length === 0;
      this.onLabels(labels);
    }
  };

  async captureWallpaperPng(maxWidth = 3840, maxHeight = 2160): Promise<Blob | null> {
    if (
      this.capturingWallpaper ||
      this.disposed ||
      this.contextLost ||
      this.renderer.xr.isPresenting
    ) {
      return null;
    }
    this.capturingWallpaper = true;
    const w = Math.max(1, this.viewportW);
    const h = Math.max(1, this.viewportH);
    const hwCap = this.ctx.isSoftwareRenderer ? 1920 : maxWidth;
    const hwCapH = this.ctx.isSoftwareRenderer ? 1080 : maxHeight;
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
      if (this.ambientStars) {
        (this.ambientStars.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value =
          exportDpr;
      }
      for (const ctrl of this.controllers.values()) {
        ctrl.onResize?.(exportDpr);
      }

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
      if (!this.disposed) {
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
        if (this.ambientStars) {
          (this.ambientStars.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value =
            restoreDpr;
        }
        for (const ctrl of this.controllers.values()) {
          ctrl.onResize?.(restoreDpr);
        }
        if (!this.contextLost) {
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
    this.disposed = true;
    this.uninstallObsHook?.();
    this.uninstallObsHook = null;
    if (typeof window !== "undefined") {
      delete window.__EPHEMERIS_CAMERA_ORBIT__;
      delete window.__EPHEMERIS_SETTLE_CAMERA__;
      delete window.__EPHEMERIS_TRACE__;
      Reflect.deleteProperty(window, "__EPHEMERIS_PERF__");
    }
    this.cancelPendingPreload();
    this.renderer.setAnimationLoop(null);
    this.resizeObserver?.disconnect();
    window.removeEventListener("resize", this.updateViewportMetrics, PASSIVE_REMOVE);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.renderer.domElement.removeEventListener("webglcontextlost", this.onContextLost);
    this.renderer.domElement.removeEventListener("webglcontextrestored", this.onContextRestored);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown, PASSIVE_REMOVE);
    this.renderer.domElement.removeEventListener("pointermove", this.onPointerMove, PASSIVE_REMOVE);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp, PASSIVE_REMOVE);
    this.renderer.domElement.removeEventListener("pointercancel", this.onPointerCancel, PASSIVE_REMOVE);
    this.cameraRig.dispose();
    this.stereoXR.dispose();

    for (const ctrl of this.controllers.values()) {
      ctrl.dispose(this.ctx);
    }
    this.controllers.clear();
    if (this.pendingGaiaPoints) {
      disposeObjectTree(
        this.pendingGaiaPoints,
        this.assets.protectedTextures,
        this.assets.protectedGeometries,
        this.assets.protectedMaterials,
      );
    }
    disposeObjectTree(
      this.scene,
      this.assets.protectedTextures,
      this.assets.protectedGeometries,
      this.assets.protectedMaterials,
    );

    this.finishPass?.dispose();
    this.fxaaPass?.dispose();
    this.outputPass?.dispose();
    this.bloomPass?.dispose();
    this.composer?.dispose();
    this.composerTarget?.dispose();
    this.sceneMsaaTarget?.dispose();
    this.assets.dispose();
    if (this.webgpuDevice) {
      this.webgpuDevice.destroy();
      this.webgpuDevice = null;
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
