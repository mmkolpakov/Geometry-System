import * as THREE from "three";
import { getActCameraPreset, applyEnvironmentOverride } from "../data/sceneProfiles";
import { useObservatoryStore, type ActId, type ObservatoryState } from "../state/observatoryStore";
import { clearLiveConsequence } from "../state/liveConsequence";
import { runtimeTrace } from "./tracing/traceRing";
import { EngineAssetRegistry } from "./assetRegistry";
import { ObservatoryCameraRig } from "./cameraRig";
import { PALETTE } from "./palette";
import { disposeObjectTree } from "./gpuDispose";
import { disposeSceneGroup } from "./sceneHelpers";
import { EnginePost, configureRenderer } from "./enginePost";
import { MILKY_WAY_FRAGMENT, MILKY_WAY_VERTEX } from "./shaders/sky";
import { createStellarMaterials } from "./stellarMaterials";
import { EngineSceneLoader, hideNonActiveScenes } from "./engineSceneLoader";
import { loadRealGaiaStarfield, buildAmbientFallbackStars } from "./starfieldLoader";
import type { EngineContext, ISceneController, ScreenLabel } from "./types";
import { NativeThreeRunner, createNativeStereoBridge } from "./runner/NativeThreeRunner";
export { MAX_RESIDENT_SCENES, selectEvictableSceneAct, hideNonActiveScenes } from "./engineSceneLoader";
export { computeDrawerViewOffsetX, applyDrawerViewOffset } from "./enginePost";
export { shouldPauseWebglForModal } from "./runner/NativeThreeRunner";
const APP_VERSION = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "0.0.0-dev";
export class ObservatoryEngine {
  private readonly container: HTMLElement;
  private readonly onLabels: (labels: ScreenLabel[]) => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cameraRig: ObservatoryCameraRig;
  private readonly assets: EngineAssetRegistry;
  private readonly ctx: EngineContext;
  private readonly post: EnginePost;
  private readonly sceneLoader: EngineSceneLoader;
  private readonly ambientLight: THREE.AmbientLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly milkyWayDome: THREE.Mesh;
  private readonly ambientStars: THREE.Points | null;
  private readonly uGlobalTime = { value: 0 };
  private runner!: NativeThreeRunner;
  private pendingGaiaPoints: THREE.Points | null = null;
  private disposed = false;
  private readonly glRendererName: string;
  private lastAct: ActId;
  private requestedAct: ActId | null = null;
  private activeProfileSource: "bundled" | "imported" = "bundled";
  private currentEnvPreset: "cosmic" | "pastoral" = "cosmic";
  private lastTruthOverlay = false;
  private lastConfigRevision = useObservatoryStore.getState().configRevision;
  private lastAudioTheme = useObservatoryStore.getState().audioTheme;
  private lastCamReset = 0;
  private lastCamZoomCounter = 0;
  private lastFlyTo = 0;
  private renderedState = useObservatoryStore.getState();
  constructor(container: HTMLElement, onLabels: (labels: ScreenLabel[]) => void, onUnavailable: () => void) {
    this.container = container;
    this.onLabels = onLabels;
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "high-performance", reversedDepthBuffer: true });
    } catch {
      onUnavailable();
      throw new Error("WebGL unavailable");
    }
    const dpr = configureRenderer(this.renderer);
    this.renderer.setClearColor(PALETTE.obsidianBg, 1);
    this.renderer.domElement.className = "block w-full h-full cursor-grab";
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(44, 1, 0.1, 1600);
    this.cameraRig = new ObservatoryCameraRig(this.camera, this.renderer.domElement);
    this.glRendererName = this.readRendererName();
    const software = /SwiftShader|llvmpipe|software/i.test(navigator.userAgent)
      || /SwiftShader|llvmpipe|software/i.test(this.glRendererName)
      || Boolean((globalThis as { navigator?: { webdriver?: boolean } }).navigator?.webdriver);
    this.assets = new EngineAssetRegistry(this.renderer, software);
    if (this.assets.envMap) this.scene.environment = this.assets.envMap;
    this.assets.upgradeCosmicEnvMap(this.renderer, (envMap) => {
      if (!this.disposed && this.currentEnvPreset === "cosmic") this.scene.environment = envMap;
    });
    this.ambientLight = new THREE.AmbientLight("#edeff2", 0.14);
    this.keyLight = new THREE.DirectionalLight("#fff5e6", 1.05);
    this.keyLight.position.set(12, 16, 10);
    this.scene.add(this.ambientLight, this.keyLight);
    const milkyWayMaterial = new THREE.ShaderMaterial({
      vertexShader: MILKY_WAY_VERTEX,
      fragmentShader: MILKY_WAY_FRAGMENT,
      uniforms: {
        uMilkyWayMap: { value: this.assets.milkyWayTex },
        uHasMilkyWayMap: { value: this.assets.milkyWayTex.image ? 1 : 0 },
        uRelBeta: { value: 0 },
        uRelDir: { value: new THREE.Vector3(1, 0, 0) },
      },
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.milkyWayDome = new THREE.Mesh(new THREE.SphereGeometry(1150, 36, 24), milkyWayMaterial);
    this.scene.add(this.milkyWayDome);
    if (!this.assets.milkyWayTex.image) this.assets.onMilkyWayReady((texture) => {
      if (!this.disposed) {
        milkyWayMaterial.uniforms.uMilkyWayMap.value = texture;
        milkyWayMaterial.uniforms.uHasMilkyWayMap.value = 1;
      }
    });
    this.ambientStars = buildAmbientFallbackStars(dpr);
    this.scene.add(this.ambientStars);
    const self = this;
    this.ctx = {
      renderer: this.renderer,
      scene: this.scene,
      assets: this.assets,
      isSoftwareRenderer: software,
      uGlobalTime: this.uGlobalTime,
      get viewportW() { return self.post.viewportW; },
      get viewportH() { return self.post.viewportH; },
      projectToScreen: (position) => self.runnerProjection(position),
      flyToPoint: (position, distance, direction) => this.cameraRig.flyToPoint(position, distance, direction),
      trackSubject: (id, position, offset, fov, instant, lookOffset) => this.cameraRig.trackSubject(id, position, offset, fov, instant, lookOffset),
      flyToSolarTarget: (position, id, distance, bias) => this.cameraRig.flyToSolarTarget(position, id, distance, bias),
      ...createStellarMaterials(this.assets, this.uGlobalTime, () => this.disposed),
      setCameraLimits: (min, max, near) => this.cameraRig.setLimits(min, max, near),
      getCameraPosition: (out) => this.camera.getWorldPosition(out),
      getCameraDirection: (out) => this.camera.getWorldDirection(out),
      getCameraFov: () => this.camera.fov,
      isCameraTransitioning: () => this.cameraRig.isTransitioning(),
      getCameraTransitionTargetId: () => this.cameraRig.getTransitionTargetId(),
      aimCameraAtDirection: (direction, fov, observerPosition) => this.cameraRig.aimAtDirection(direction, fov, observerPosition),
      refreshEnvironment: () => {
        const state = useObservatoryStore.getState();
        const active = this.sceneLoader.controllers.get(state.act);
        if (active) this.applyEnvironmentOnly(state.act, active, state);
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
    void loadRealGaiaStarfield(dpr, this.ambientStars, () => this.disposed, (points) => {
      const darkForest = this.sceneLoader.controllers.get("dark-forest");
      if (darkForest?.onGaiaLoaded) darkForest.onGaiaLoaded(points);
      else this.pendingGaiaPoints = points;
    });
    let runner: NativeThreeRunner | null = null;
    const contextState = { value: false };
    const stereoBridge = createNativeStereoBridge(this.renderer, () => runner);
    this.post = new EnginePost(container, this.renderer, this.scene, this.camera, this.cameraRig, stereoBridge, software, (ratio) => {
      if (this.ambientStars) (this.ambientStars.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value = ratio;
      for (const controller of this.sceneLoader.controllers.values()) controller.onResize?.(ratio);
    }, () => this.disposed, () => contextState.value, dpr);
    const initialState = useObservatoryStore.getState();
    this.lastAct = initialState.act;
    this.lastCamZoomCounter = initialState.cameraZoomCounter;
    void this.activateAct(initialState.act, true, initialState.act);
    this.runner = new NativeThreeRunner({
      container,
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      cameraRig: this.cameraRig,
      ctx: this.ctx,
      post: this.post,
      assets: this.assets,
      sceneLoader: this.sceneLoader,
      ambientStars: this.ambientStars,
      milkyWayDome: this.milkyWayDome,
      glRendererName: this.glRendererName,
      initialState,
      onLabels: this.onLabels,
      getProfileSource: () => this.activeProfileSource,
      getRenderedState: () => this.renderedState,
      setRenderedState: (state) => { this.renderedState = state; },
       getActiveController: (act) => this.getRenderableController(act),
       syncState: (state, xrPresenting, elapsed) => this.syncState(state, xrPresenting, elapsed),
       flushPendingFlyTo: (state, active) => this.flushPendingFlyTo(state, active),
      onContextRestored: () => this.assets.regenerateEnvMap(this.renderer, (envMap) => {
        if (!this.disposed) this.scene.environment = envMap;
      }),
      isDisposed: () => this.disposed,
      getClarityBeat: () => this.runner?.getClarityBeat() ?? null,
      version: APP_VERSION,
      contextState,
    });
    runner = this.runner;
  }
  private readRendererName(): string {
    const gl = this.renderer.getContext();
    try {
      const debug = gl.getExtension("WEBGL_debug_renderer_info");
      return debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) ?? "") : String(gl.getParameter(gl.RENDERER) ?? "");
    } catch {
      return "unknown";
    }
  }
  private runnerProjection(position: THREE.Vector3) {
    return this.runner?.projectToScreen(position) ?? { x: 0, y: 0, visible: false };
  }
  private getRenderableController(requestedAct: ActId): ISceneController | undefined {
    const activeAct = this.sceneLoader.getState().activeAct ?? this.lastAct;
    return this.sceneLoader.controllers.get(activeAct) ?? this.sceneLoader.controllers.get(requestedAct);
  }
  private syncState(state: ObservatoryState, xrPresenting: boolean, elapsedSec: number): void {
    if (state.act !== this.lastAct && this.requestedAct !== state.act) {
      this.requestedAct = state.act;
      this.sceneLoader.onActSwitch();
      void this.activateAct(state.act, false, this.lastAct);
    }
    if (state.audioTheme !== this.lastAudioTheme) {
      runtimeTrace.emit({ kind: "audio:switch", act: state.act, label: state.audioTheme, ok: true, detail: `from=${this.lastAudioTheme}` });
      this.lastAudioTheme = state.audioTheme;
    }
    const active = this.sceneLoader.controllers.get(state.act);
    if (state.configRevision !== this.lastConfigRevision) {
      this.lastConfigRevision = state.configRevision;
      if (active) {
        this.applyEnvironmentOnly(state.act, active, state);
        if (state.customSceneProfiles?.[state.act]?.camera && !xrPresenting) this.cameraRig.applyPreset(this.resolveActiveCameraPreset(state.act, active, state), false);
      }
    }
    if (state.truthOverlay !== this.lastTruthOverlay) {
      this.lastTruthOverlay = state.truthOverlay;
      if (active) this.applyEnvironmentOnly(state.act, active, state);
    }
    if (state.cameraResetCounter !== this.lastCamReset && active) {
      this.lastCamReset = state.cameraResetCounter;
      if (!xrPresenting && !(active.onCameraReset?.(this.ctx, state) ?? false)) this.cameraRig.applyPreset(this.resolveActiveCameraPreset(state.act, active, state), false);
    }
    if (state.cameraZoomCounter !== this.lastCamZoomCounter) {
      this.lastCamZoomCounter = state.cameraZoomCounter;
      if (!xrPresenting) this.cameraRig.zoomBy(state.cameraZoomDelta);
    }
     if (!xrPresenting) this.flushPendingFlyTo(state, active);
    void elapsedSec;
  }
  private flushPendingFlyTo(state: ObservatoryState, active: ISceneController | undefined): void {
    if (active && state.flyToCounter !== this.lastFlyTo) {
      this.lastFlyTo = state.flyToCounter;
      active.onFlyToSelected?.(state, this.ctx);
    }
  }
  private async activateAct(act: ActId, isInitial: boolean, previousAct: ActId): Promise<void> {
    try {
      const active = await this.sceneLoader.activateAct(act);
      if (!active || this.disposed) return;
      if (previousAct !== act) {
        const previous = this.sceneLoader.controllers.get(previousAct);
        previous?.onExit?.(this.ctx);
        runtimeTrace.emit({ kind: "act:exit", act: previousAct, label: `to:${act}`, ok: true });
      }
      this.lastAct = act;
      this.requestedAct = null;
      this.applyActiveEnvironment(act, active, isInitial);
    } catch (error) {
      if (this.disposed) return;
      this.requestedAct = null;
      const fallback = this.sceneLoader.controllers.get(previousAct);
      if (fallback) fallback.group.visible = true;
      useObservatoryStore.setState({ act: previousAct, sceneLoading: false });
      runtimeTrace.emit({ kind: "error", act, label: "act:activate", ok: false, detail: error instanceof Error ? error.message : String(error) });
    }
  }
  private applyEnvironmentOnly(act: ActId, active: ISceneController, state: ObservatoryState): void {
    const base = active.getEnvironment?.(state) ?? {};
    const { env, source } = applyEnvironmentOverride(act, base, state.customSceneProfiles);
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
    this.currentEnvPreset = env.environmentPreset ?? "cosmic";
    this.scene.environment = this.currentEnvPreset === "pastoral" ? this.assets.getPastoralEnvMap(this.renderer) : this.assets.envMap;
    this.renderer.shadowMap.enabled = env.shadowMapEnabled ?? false;
    this.scene.fog = env.fog ?? null;
  }
  private resolveActiveCameraPreset(act: ActId, active: ISceneController, state: ObservatoryState) {
    const base = state.customSceneProfiles?.[act]?.camera ? getActCameraPreset(act, state.customSceneProfiles) : active.camera;
    if (act === "red-coast" || base.zoomMode === "fov") return base;
    const aspect = (this.renderer.domElement.clientWidth || this.ctx.viewportW) / Math.max(1, this.renderer.domElement.clientHeight || this.ctx.viewportH);
    if (!Number.isFinite(aspect) || aspect >= 0.85) return base;
    const scale = Math.min(act === "droplet-qcd" ? 1.24 : 1.82, 0.88 / Math.max(0.42, aspect));
    const distance = Math.hypot(base.pos[0] - base.target[0], base.pos[1] - base.target[1], base.pos[2] - base.target[2]);
    const target: [number, number, number] = [base.target[0], base.target[1] - Math.min(distance * 0.085, 1.65), base.target[2]];
    const delta = [base.pos[0] - target[0], base.pos[1] - target[1], base.pos[2] - target[2]] as const;
    const shifted = Math.hypot(...delta);
    const factor = shifted > 1e-4 ? Math.max(1, Math.min(scale, ((base.maxDistance ?? 85) * 0.96) / shifted)) : 1;
    return { ...base, target, pos: [target[0] + delta[0] * factor, target[1] + delta[1] * factor, target[2] + delta[2] * factor] as [number, number, number] };
  }
  private applyActiveEnvironment(act: ActId, active: ISceneController, isInitial: boolean): void {
    hideNonActiveScenes(this.sceneLoader.controllers, act);
    const state = useObservatoryStore.getState();
    clearLiveConsequence();
    this.applyEnvironmentOnly(act, active, state);
    this.cameraRig.applyPreset(this.resolveActiveCameraPreset(act, active, state), true);
    active.onEnter?.(this.ctx, state);
    this.cameraRig.snapPendingTransition(active, state);
    if (state.sceneLoading) useObservatoryStore.setState({ sceneLoading: false });
    this.sceneLoader.evictStaleScenes(act);
    const memory = this.renderer.info.memory;
    runtimeTrace.emit({
      kind: "act:enter", act, label: isInitial ? "initial" : "switch", ok: true,
      detail: `profile=${this.activeProfileSource},geo=${memory.geometries},tex=${memory.textures}`,
    });
  }
  handleKeyboardKey(code: string): boolean { return this.cameraRig.handleKeyboardKey(code); }
  activateLabel(id: string): string | null { return this.runner.activateLabel(id); }
  enterXR(): Promise<boolean> { return this.runner.enterXR(); }
  exitXR(): Promise<void> { return this.runner.exitXR(); }
  toggleGyro(enable: boolean): Promise<boolean> { return this.runner.toggleGyro(enable); }
  captureWallpaperPng(maxWidth?: number, maxHeight?: number): Promise<Blob | null> { return this.post.captureWallpaperPng(maxWidth, maxHeight); }
  dispose(): void {
    this.disposed = true;
    this.runner.dispose();
    this.sceneLoader.dispose();
    for (const controller of this.sceneLoader.controllers.values()) controller.dispose(this.ctx);
    this.sceneLoader.controllers.clear();
    if (this.pendingGaiaPoints) disposeObjectTree(this.pendingGaiaPoints, this.assets.protectedTextures, this.assets.protectedGeometries, this.assets.protectedMaterials);
    disposeObjectTree(this.scene, this.assets.protectedTextures, this.assets.protectedGeometries, this.assets.protectedMaterials);
    this.post.dispose();
    this.assets.dispose();
    this.cameraRig.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) this.container.removeChild(this.renderer.domElement);
  }
}
