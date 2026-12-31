/**
 * Core WebGL2 Three.js Observatory Orchestrator for Ephemeris (v6.0).
 * Coordinates scene activation, camera motion, input, telemetry and frame rendering.
 */

import * as THREE from "three";
import { getEffectiveDirectorCameraPresets } from "../content/directorPresets";
import {
  applyEnvironmentOverride,
  getActCameraPreset,
} from "../data/sceneProfiles";
import { warpOpticalBeta } from "../domain/relativisticOptics";
import { runtimeTrace } from "./tracing/traceRing";
import { clearLiveConsequence } from "../state/liveConsequence";
import {
  useObservatoryStore,
  type ActId,
  type ObservatoryState,
} from "../state/observatoryStore";
import { EngineAssetRegistry } from "./assetRegistry";
import { ObservatoryCameraRig } from "./cameraRig";
import { PALETTE } from "./palette";
import { disposeObjectTree } from "./gpuDispose";
import {
  collectDomClarityMetrics,
  installObservabilityHook,
  type EphemerisObsSnapshot,
} from "./observability";
import { disposeSceneGroup } from "./sceneHelpers";
import { EnginePost, configureRenderer } from "./enginePost";
import { MILKY_WAY_FRAGMENT, MILKY_WAY_VERTEX } from "./shaders/sky";
import { createStellarMaterials } from "./stellarMaterials";
import { LabelProjection } from "./sceneLabels";
import { EngineSceneLoader, createStartupController } from "./engineSceneLoader";
import { buildHeroAnchorTelemetry } from "./observatoryHeroAnchor"; import { activateObservatoryLabel } from "./observatoryLabelActivation";

export { MAX_RESIDENT_SCENES, selectEvictableSceneAct } from "./engineSceneLoader";
import {
  buildAmbientFallbackStars,
  loadRealGaiaStarfield,
} from "./starfieldLoader";
import type { StereoXRManager } from "./xr/StereoXRManager";
import type {
  EngineContext,
  ISceneController,
  ScreenLabel,
} from "./types";

/** Non-blocking listener registration for resize / pointer streams (no preventDefault in these handlers). */
const PASSIVE_LISTENER: AddEventListenerOptions = { passive: true };
/** removeEventListener only honours `capture`; this matches the passive registrations above. */
const PASSIVE_REMOVE: EventListenerOptions = { capture: false };
const APP_VERSION = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.0.0-dev";
export { computeDrawerViewOffsetX, applyDrawerViewOffset } from "./enginePost";

/** Immediately isolates scene visibility on act switch so stale scenes never flash during async chunk loads. */
export function hideNonActiveScenes(
  controllers: ReadonlyMap<ActId, Pick<ISceneController, "group">>,
  activeAct: ActId,
): void {
  for (const [id, ctrl] of controllers.entries()) {
    ctrl.group.visible = id === activeAct;
  }
}

export function shouldPauseWebglForModal(
  activeModal: ObservatoryState["activeModal"],
): boolean {
  return activeModal === "saga-map" || activeModal === "help";
}

export class ObservatoryEngine {
  private readonly container: HTMLElement;
  private readonly onLabels: (labels: ScreenLabel[]) => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cameraRig: ObservatoryCameraRig;
  private stereoXR: StereoXRManager | null = null;
  private stereoXRPromise: Promise<StereoXRManager | null> | null = null;
  private readonly tmpPointerNdc = new THREE.Vector2();
  private readonly assets: EngineAssetRegistry;
  private readonly ctx: EngineContext;

  private readonly post: EnginePost;
  private resizeObserver: ResizeObserver | null = null;

  private ambientLight: THREE.AmbientLight;
  private keyLight: THREE.DirectionalLight;
  private milkyWayDome: THREE.Mesh;
  private ambientStars: THREE.Points | null = null;
  private readonly uGlobalTime = { value: 0 };
  private readonly tmpCamWorld = new THREE.Vector3();
  private readonly tmpTrackedTarget = new THREE.Vector3();
  private readonly tmpTrackedFallback = new THREE.Vector3();
  private readonly tmpTrackedOffset = new THREE.Vector3();
  private readonly frameLabels: ScreenLabel[] = [];

  private readonly sceneLoader: EngineSceneLoader;
  private actActivationSeq = 0;
  private pendingGaiaPoints: THREE.Points | null = null;
  private disposed = false;
  private contextLost = false;
  private prevFrameMs = performance.now();
  private elapsedSec = 0;
  private deterministicStepPending = false; private renderFrame = 0;
  private lastLabelsEmpty = false;
  private readonly glRendererName: string;
  private uninstallObsHook: (() => void) | null = null;
  private lastAct: ActId;
  private renderedState = useObservatoryStore.getState();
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
  private readonly projection = new LabelProjection();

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
    const dpr = configureRenderer(this.renderer);
    this.renderer.setClearColor(PALETTE.obsidianBg, 1);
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

    const stereoBridge = {
      disposeAnaglyphTargets: () => this.stereoXR?.disposeAnaglyphTargets(),
      renderSBS: (...args: Parameters<StereoXRManager["renderSBS"]>) => {
        if (this.stereoXR) this.stereoXR.renderSBS(...args);
        else {
          void this.ensureStereoXR();
          this.renderer.render(args[0], args[1]);
        }
      },
      renderAnaglyph: (...args: Parameters<StereoXRManager["renderAnaglyph"]>) => {
        if (this.stereoXR) this.stereoXR.renderAnaglyph(...args);
        else {
          void this.ensureStereoXR();
          this.renderer.render(args[0], args[1]);
        }
      },
    } as unknown as StereoXRManager;
    this.probeXRSupport();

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
        return self.post.viewportW;
      },
      get viewportH() {
        return self.post.viewportH;
      },
      projectToScreen: (pos) => this.projection.project(pos, this.camera, this.ctx),
      flyToPoint: (worldPos, offsetDist, preferredDir) =>
        this.cameraRig.flyToPoint(worldPos, offsetDist, preferredDir),
      trackSubject: (targetId, worldPos, offset, fov, instant, lookOffset) =>
        this.cameraRig.trackSubject(targetId, worldPos, offset, fov, instant, lookOffset),
      flyToSolarTarget: (worldPos, bodyId, offsetDist, bias) =>
        this.cameraRig.flyToSolarTarget(worldPos, bodyId, offsetDist, bias),
      ...createStellarMaterials(this.assets, this.uGlobalTime, () => this.disposed),
      setCameraLimits: (minDist, maxDist, near) =>
        this.cameraRig.setLimits(minDist, maxDist, near),
      getCameraPosition: (out) => this.camera.getWorldPosition(out),
      getCameraDirection: (out) => this.camera.getWorldDirection(out),
      isCameraTransitioning: () => this.cameraRig.isTransitioning(),
      getCameraTransitionTargetId: () => this.cameraRig.getTransitionTargetId(),
      aimCameraAtDirection: (dir, fov, observerPos) =>
        this.cameraRig.aimAtDirection(dir, fov, observerPos),
      refreshEnvironment: () => {
        const st = useObservatoryStore.getState();
        const active = this.sceneLoader.controllers.get(st.act);
        if (active) this.applyEnvironmentOnly(st.act, active, st);
      },
      disposeTree: (root) => disposeSceneGroup(root, this.assets),
    };

    this.sceneLoader = new EngineSceneLoader({
      ctx: this.ctx,
      scene: this.scene,
      renderer: this.renderer,
      getActiveAct: () => this.lastAct,
      isDisposed: () => this.disposed,
      getPendingGaiaPoints: () => this.pendingGaiaPoints,
      setPendingGaiaPoints: (points) => { this.pendingGaiaPoints = points; },
    });

    void loadRealGaiaStarfield(
      dpr,
      this.ambientStars,
      () => this.disposed,
      (gaiaPoints) => {
        const darkForest = this.sceneLoader.controllers.get("dark-forest");
        if (darkForest?.onGaiaLoaded) {
          darkForest.onGaiaLoaded(gaiaPoints);
        } else {
          this.pendingGaiaPoints = gaiaPoints;
        }
      },
    );

    this.post = new EnginePost(
      container, this.renderer, this.scene, this.camera, this.cameraRig, stereoBridge, isSw,
      (ratio) => {
        if (this.ambientStars) {
          (this.ambientStars.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value = ratio;
        }
        for (const ctrl of this.sceneLoader.controllers.values()) ctrl.onResize?.(ratio);
      },
      () => this.disposed, () => this.contextLost, dpr,
    );

    const initialState = useObservatoryStore.getState();
    this.elapsedSec = initialState.testMode && initialState.testTime !== null ? initialState.testTime : 0;
    this.deterministicStepPending = initialState.testMode && initialState.testFreeze;
    this.lastAct = initialState.act;
    this.lastCamZoomCounter = initialState.cameraZoomCounter;
    if (initialState.stereoMode !== "off") {
      void this.ensureStereoXR();
    }
    this.activateAct(initialState.act, true);

    this.post.updateViewportMetrics();
    this.post.applyPendingResize();
    this.resizeObserver = new ResizeObserver(() => this.post.updateViewportMetrics());
    this.resizeObserver.observe(this.container);
    window.addEventListener("resize", this.post.updateViewportMetrics, PASSIVE_LISTENER);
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
        get: () => this.post.buildPerfSnapshot(),
      });
      window.__EPHEMERIS_TRACE__ = (opts) => runtimeTrace.snapshot(opts);
    }
    if (typeof window !== "undefined") {
      window.__EPHEMERIS_CAMERA_ORBIT__ = (dThetaRad: number, dPhiRad = 0) => {
        this.cameraRig.nudgeOrbit(dThetaRad, dPhiRad);
      };
      window.__EPHEMERIS_SETTLE_CAMERA__ = () => {
        const st = useObservatoryStore.getState();
        const act = this.sceneLoader.controllers.get(st.act);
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

  private probeXRSupport(): void {
    const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
    const set = (xrSupported: boolean) => {
      if (!this.disposed) {
        useObservatoryStore.getState().setXrRuntime({ xrSupported, xrStatus: "idle", xrError: null });
      }
    };
    if (!xr || typeof xr.isSessionSupported !== "function") {
      set(false);
      return;
    }
    void xr.isSessionSupported("immersive-vr").then((ok) => set(Boolean(ok)), () => set(false));
  }

  private ensureStereoXR(): Promise<StereoXRManager | null> {
    if (this.disposed) return Promise.resolve(null);
    if (this.stereoXR) return Promise.resolve(this.stereoXR);
    if (!this.stereoXRPromise) {
      this.stereoXRPromise = import("./xr/StereoXRManager")
        .then(({ StereoXRManager }) => {
          if (this.disposed) return null;
          const mgr = new StereoXRManager(this.renderer, this.scene, this.camera, {
            getControlsTarget: (out) => out.copy(this.cameraRig.controls.target),
            setControlsEnabled: (enabled) => {
              this.cameraRig.controls.enabled = enabled;
            },
            restoreAfterXR: (savedPos, savedTarget) => {
              this.camera.position.copy(savedPos);
              this.camera.fov = this.sceneLoader.controllers.get(this.lastAct)?.camera.fov ?? 44;
              this.cameraRig.controls.target.copy(savedTarget);
              this.cameraRig.controls.update();
              this.post.invalidateSize();
              this.post.applyPendingResize();
            },
            getActCameraPreset: (act) => {
              const ctrl = this.sceneLoader.controllers.get(act);
              return ctrl ? { pos: ctrl.camera.pos, target: ctrl.camera.target } : null;
            },
            isSoftwareRenderer: this.ctx.isSoftwareRenderer,
          });
          this.stereoXR = mgr;
          return mgr;
        })
        .catch((err) => {
          this.stereoXRPromise = null;
          console.warn("[Ephemeris] Failed to load StereoXRManager:", err);
          return null;
        });
    }
    return this.stereoXRPromise;
  }

  async enterXR(): Promise<boolean> {
    const xr = await this.ensureStereoXR();
    return xr ? xr.enterXR() : false;
  }

  exitXR(): Promise<void> {
    return this.stereoXR ? this.stereoXR.exitXR() : Promise.resolve();
  }

  async toggleGyro(enable: boolean): Promise<boolean> {
    if (!enable && !this.stereoXR) {
      useObservatoryStore.getState().setGyroEnabled(false);
      return true;
    }
    const xr = await this.ensureStereoXR();
    return xr ? xr.requestGyro(enable) : false;
  }

  private buildAuditSnapshot() {
    const info = this.renderer.info;
    const target = this.cameraRig.controls.target;
    const state = useObservatoryStore.getState();
    const ctrl = this.sceneLoader.controllers.get(state.act);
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
      drawCalls: this.post.lastSceneDrawCalls || info.render.calls,
      triangles: this.post.lastSceneTriangles || info.render.triangles,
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
    // During a lazy import the requested act has no rendered geometry yet.
    const state = this.renderedState;
    const info = this.renderer.info;
    const perf = this.post.buildPerfSnapshot();
    const avg = perf.frameMsAvg;
    const p95 = perf.frameMsP95;
    const heroTelemetry = buildHeroAnchorTelemetry(this.sceneLoader.controllers.get(state.act), state, this.camera, this.post.viewportW, this.post.viewportH);
    return {
      version: APP_VERSION,
      timestamp: new Date().toISOString(), renderFrame: this.renderFrame,
      act: state.act,
      depth: state.depth,
      locale: state.locale,
      presentationMode: state.presentationMode,
      stereoMode: state.stereoMode,
      xrPresenting: this.renderer.xr.isPresenting,
      render: {
        backend: "webgl2",
        glRenderer: this.glRendererName,
        isSoftwareRenderer: this.ctx.isSoftwareRenderer,
        width: this.post.viewportW,
        height: this.post.viewportH,
        dpr: perf.dpr,
        drawCalls: this.post.lastSceneDrawCalls || info.render.calls,
        triangles: this.post.lastSceneTriangles || info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        shadowMapEnabled: this.renderer.shadowMap.enabled,
        frameTimeMsAvg: avg,
        frameTimeMsP95: p95,
        fps: avg > 0 ? Math.round(1000 / avg) : 0,
        performanceMode: state.performanceMode,
        adaptiveDprScale: perf.adaptiveDprScale,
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
        far: Number(this.camera.far.toFixed(1)), transitioning: this.cameraRig.isTransitioning(), transitionTargetId: this.cameraRig.getTransitionTargetId(), viewOffsetY: this.camera.view?.enabled ? this.camera.view.offsetY : 0, viewOffsetEnabled: this.camera.view?.enabled ?? false,
      },
      ...heroTelemetry,
      assets: this.assets.getAssetTelemetry(),
      hud: collectDomClarityMetrics(),
    };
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
    this.post.applyEnvironment(env, state);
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
    const base = state.customSceneProfiles?.[act]?.camera
      ? getActCameraPreset(act, state.customSceneProfiles)
      : active.camera;
    // Universal portrait FOV distance compensation for Acts 02–10 (Act 01 uses solarPortraitFraming).
    // Prevents horizontal clipping of wide 3D geometry (e.g. Act 08 4D golden rings) on 390x844 mobile.
    if (act === "red-coast" || base.zoomMode === "fov") return base;
    const w = this.renderer.domElement.clientWidth || this.ctx.viewportW;
    const h = this.renderer.domElement.clientHeight || this.ctx.viewportH;
    const aspect = w / Math.max(1, h);
    if (!Number.isFinite(aspect) || aspect >= 0.85) return base;
    const maxPortraitScale = act === "droplet-qcd" ? 1.24 : 1.82;
    const scale = Math.min(maxPortraitScale, 0.88 / Math.max(0.42, aspect));
    // Move the optical origin down in portrait mode so the subject occupies the
    // upper frame band while the mobile bottom sheet remains clear.
    const baseDist = Math.hypot(
      base.pos[0] - base.target[0],
      base.pos[1] - base.target[1],
      base.pos[2] - base.target[2],
    );
    const targetShiftY = -Math.min(baseDist * 0.085, 1.65);
    const portraitTarget: [number, number, number] = [
      base.target[0],
      base.target[1] + targetShiftY,
      base.target[2],
    ];
    const dx = base.pos[0] - portraitTarget[0];
    const dy = base.pos[1] - portraitTarget[1];
    const dz = base.pos[2] - portraitTarget[2];
    const maxDist = base.maxDistance ?? 85;
    const shiftedDist = Math.hypot(dx, dy, dz);
    const clampedScale = shiftedDist > 1e-4 ? Math.max(1, Math.min(scale, (maxDist * 0.96) / shiftedDist)) : 1;
    return {
      ...base,
      target: portraitTarget,
      pos: [
        portraitTarget[0] + dx * clampedScale,
        portraitTarget[1] + dy * clampedScale,
        portraitTarget[2] + dz * clampedScale,
      ] as [number, number, number],
    };
  }

  private applyActiveEnvironment(
    act: ActId,
    active: ISceneController,
    isInitial: boolean,
  ): void {
    this.sceneLoader.markUsed(act);
    hideNonActiveScenes(this.sceneLoader.controllers, act);

    const state = useObservatoryStore.getState();
    this.applyEnvironmentOnly(act, active, state);

    // Gate P5 (Transition Isolation): always hard-snap camera between unrelated acts
    // under the screen-space cross-dissolve curtain instead of lerping through foreign geometry,
    // including any scenario-specific framing requested inside onEnter().
    clearLiveConsequence();
    this.cameraRig.applyPreset(this.resolveActiveCameraPreset(act, active, state), true);
    active.onEnter?.(this.ctx, state);
    this.cameraRig.snapPendingTransition(active, state);
    if (state.sceneLoading) {
      useObservatoryStore.setState({ sceneLoading: false });
    }
    this.sceneLoader.evictStaleScenes(act);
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
  }

  private activateAct(act: ActId, isInitial: boolean): void {
    const seq = ++this.actActivationSeq;
    const cached = this.sceneLoader.controllers.get(act) ?? createStartupController(act, this.ctx);
    if (cached) {
      const active = this.sceneLoader.registerController(act, cached);
      this.applyActiveEnvironment(act, active, isInitial);
      return;
    }

    // Hide all non-matching resident scenes immediately so stale acts never flash while an async chunk loads.
    hideNonActiveScenes(this.sceneLoader.controllers, act);
    useObservatoryStore.setState({ sceneLoading: true });
    void this.sceneLoader.preloadAct(act)
      .then((loaded) => {
        if (loaded && !this.disposed && this.lastAct === act && this.actActivationSeq === seq) {
          this.applyActiveEnvironment(act, loaded, isInitial);
        } else if (!this.disposed && this.actActivationSeq === seq) {
          useObservatoryStore.setState({ sceneLoading: false });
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
        const fallback = this.sceneLoader.controllers.get(this.lastAct) ?? this.sceneLoader.controllers.values().next().value;
        if (fallback && !this.disposed) {
          fallback.group.visible = true;
        }
        useObservatoryStore.setState({ sceneLoading: false });
      });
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
    if (this.stereoXR) {
      this.stereoXR.setRaycasterForPointer(
        this.raycaster,
        e.clientX,
        e.clientY,
        this.post.canvasLeft,
        this.post.canvasTop,
        this.post.viewportW,
        this.post.viewportH,
        this.camera,
        state.stereoMode,
      );
    } else {
      const localX = e.clientX - this.post.canvasLeft;
      const localY = e.clientY - this.post.canvasTop;
      this.tmpPointerNdc.set(
        (localX / this.post.viewportW) * 2 - 1,
        -(localY / this.post.viewportH) * 2 + 1,
      );
      this.raycaster.setFromCamera(this.tmpPointerNdc, this.camera);
    }
    const active = this.sceneLoader.controllers.get(state.act);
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
  }; handleKeyboardKey(code: string): boolean { return this.cameraRig.handleKeyboardKey(code); }
  activateLabel(id: string): string | null { const state = useObservatoryStore.getState(); return activateObservatoryLabel(id, this.frameLabels, state, this.sceneLoader.controllers.get(state.act), this.ctx, this.raycaster, this.post.viewportW, this.post.viewportH, this.cameraRig.tryScreenPick.bind(this.cameraRig), useObservatoryStore.getState); }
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
    this.post.invalidateSize();
    this.assets.regenerateEnvMap(this.renderer, (envMap) => {
      if (!this.disposed) this.scene.environment = envMap;
    });
  };

  private tick = (nowMs: number): void => {
    const xrPresenting = this.renderer.xr.isPresenting;
    const state = useObservatoryStore.getState();
    if (
      this.disposed ||
      (!xrPresenting && document.hidden) ||
      this.contextLost ||
      this.post.capturingWallpaper ||
      shouldPauseWebglForModal(state.activeModal)
    ) {
      this.prevFrameMs = nowMs;
      return;
    }
    this.renderFrame += 1; if (!xrPresenting) {
      this.post.applyPendingResize();
    }
    const rawDt = Math.max(0, (nowMs - this.prevFrameMs) / 1000);
    this.prevFrameMs = nowMs;
    const frameMs = Math.min(rawDt * 1000, 250);
    const dt = this.deterministicStepPending ? 0 : Math.min(rawDt, 0.05);
    this.deterministicStepPending = false;
    const camDt = dt;
    this.elapsedSec += dt;

    this.uGlobalTime.value = this.elapsedSec;

    this.post.updateFrame(frameMs, nowMs, state, xrPresenting);

    if (state.act !== this.lastAct) {
      const prevAct = this.lastAct;
      const memBefore = this.renderer.info.memory;
      this.sceneLoader.controllers.get(prevAct)?.onExit?.(this.ctx);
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
      this.sceneLoader.onActSwitch();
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
      const activeCtrl = this.sceneLoader.controllers.get(state.act);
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
      const activeCtrl = this.sceneLoader.controllers.get(state.act);
      if (activeCtrl) this.applyEnvironmentOnly(state.act, activeCtrl, state);
    }
    if (state.cameraResetCounter !== this.lastCamReset) {
      const resetTarget = this.sceneLoader.controllers.get(state.act);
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
    const active = this.sceneLoader.controllers.get(state.act);
    if (state.flyToCounter !== this.lastFlyTo && active) {
      this.lastFlyTo = state.flyToCounter;
      if (!xrPresenting) {
        active.onFlyToSelected?.(state, this.ctx);
      }
    }
    const labels = this.frameLabels;
    labels.length = 0;
    this.projection.beginFrame();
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
        (
          active as {
            clampCameraPose?: (
              camera: THREE.PerspectiveCamera,
              target: THREE.Vector3,
              st: ObservatoryState,
            ) => void;
          }
        ).clampCameraPose?.(this.camera, this.cameraRig.controls.target, state);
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
    if (state.stereoMode !== "off" && !this.stereoXR) {
      void this.ensureStereoXR();
    }
    if (xrPresenting) {
      this.stereoXR?.updateXR(dt, state);
    } else {
      this.stereoXR?.applyGyro(dt);
    }
    const solarRenderController = state.act === "red-coast"
      ? this.sceneLoader.controllers.get("red-coast")
      : null;
    const solarRender = solarRenderController as {
      prepareTrueScaleRender?: (camera: THREE.PerspectiveCamera, target: THREE.Vector3) => number | null;
      finishTrueScaleRender?: (camera: THREE.PerspectiveCamera, target: THREE.Vector3) => void;
      rebaseTrueScaleLabels?: (projection: LabelProjection) => void;
    } | null;
    const trueScalePrepared = solarRender?.prepareTrueScaleRender?.(this.camera, this.cameraRig.controls.target) ?? 1;
    if (trueScalePrepared !== null) solarRender?.rebaseTrueScaleLabels?.(this.projection);
    if (active && !xrPresenting) this.post.updateDynamicViewOffset(state, active);
    try {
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
        this.post.render(state, true);
      } else {
        // Gate P6: apply reversible cinema breathing & pointer micro-parallax before label projection & render,
        // restoring exact base pose in finally so OrbitControls never accumulates drift.
        try {
          this.cameraRig.pushCinemaMicroPose(camDt, state);
          if (state.stereoMode !== "sbs") {
            this.projection.sync(labels, this.camera, this.ctx);
          }

          this.post.render(state, false);
        } finally {
          this.cameraRig.popCinemaMicroPose();
        }
      }
    } finally {
      if (trueScalePrepared !== null) {
        solarRender?.finishTrueScaleRender?.(this.camera, this.cameraRig.controls.target);
      }
    }
    if (active) {
      this.renderedState = state;
      this.sceneLoader.onActiveFrameRendered(state.act);
    }
    if (labels.length > 0 || !this.lastLabelsEmpty) {
      this.lastLabelsEmpty = labels.length === 0;
      this.onLabels(labels);
    }
  };

  captureWallpaperPng(maxWidth?: number, maxHeight?: number): Promise<Blob | null> {
    return this.post.captureWallpaperPng(maxWidth, maxHeight);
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
    this.sceneLoader.dispose();
    this.renderer.setAnimationLoop(null);
    this.resizeObserver?.disconnect();
    window.removeEventListener("resize", this.post.updateViewportMetrics, PASSIVE_REMOVE);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.renderer.domElement.removeEventListener("webglcontextlost", this.onContextLost);
    this.renderer.domElement.removeEventListener("webglcontextrestored", this.onContextRestored);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown, PASSIVE_REMOVE);
    this.renderer.domElement.removeEventListener("pointermove", this.onPointerMove, PASSIVE_REMOVE);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp, PASSIVE_REMOVE);
    this.renderer.domElement.removeEventListener("pointercancel", this.onPointerCancel, PASSIVE_REMOVE);
    this.cameraRig.dispose();
    this.stereoXR?.dispose();
    this.stereoXR = null;
    this.stereoXRPromise = null;

    for (const ctrl of this.sceneLoader.controllers.values()) {
      ctrl.dispose(this.ctx);
    }
    this.sceneLoader.controllers.clear();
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

    this.post.dispose();
    this.assets.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
