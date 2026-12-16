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
import { kelvinToLinearRgb } from "../domain/blackbody";
import { useObservatoryStore, type ActId } from "../state/observatoryStore";
import { EngineAssetRegistry } from "./assetRegistry";
import { ObservatoryCameraRig } from "./cameraRig";
import { PALETTE } from "./palette";
import { disposeObjectTree } from "./modelUtils";
import { disposeSceneGroup } from "./sceneHelpers";
import {
  MILKY_WAY_FRAGMENT,
  MILKY_WAY_VERTEX,
  STAR_CORONA_SHELL_FRAGMENT,
  STAR_CORONA_SHELL_VERTEX,
  STAR_SURFACE_FRAGMENT,
  STAR_SURFACE_VERTEX,
  VIGNETTE_DITHER_SHADER,
} from "./shaders";
import { SCENE_FACTORIES } from "./scenes/registry";
import {
  buildAmbientFallbackStars,
  loadRealGaiaStarfield,
} from "./starfieldLoader";
import type {
  EngineContext,
  ISceneController,
  ProjectedPoint,
  ScreenLabel,
} from "./types";

export type { ScreenLabel };

const MAX_DPR = 1.75;

export class ObservatoryEngine {
  private readonly container: HTMLElement;
  private readonly onLabels: (labels: ScreenLabel[]) => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cameraRig: ObservatoryCameraRig;
  private readonly assets: EngineAssetRegistry;
  private readonly ctx: EngineContext;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private finishPass: ShaderPass | null = null;
  private composerTarget: THREE.WebGLRenderTarget | null = null;
  private resizeObserver: ResizeObserver | null = null;

  private ambientLight: THREE.AmbientLight;
  private keyLight: THREE.DirectionalLight;
  private milkyWayDome: THREE.Mesh;
  private ambientStars: THREE.Points | null = null;
  private readonly uGlobalTime = { value: 0 };
  private readonly tmpNdc = new THREE.Vector2();
  private readonly tmpVec = new THREE.Vector3();

  private controllers = new Map<ActId, ISceneController>();
  private pendingGaiaPoints: THREE.Points | null = null;
  private disposed = false;
  private contextLost = false;

  private viewportW = 1280;
  private viewportH = 720;
  private lastRenderW = 0;
  private lastRenderH = 0;
  private lastRenderDpr = 0;
  private resizeDirty = true;
  private canvasLeft = 0;
  private canvasTop = 0;
  private prevFrameMs = performance.now();
  private elapsedSec = 0;
  private lastLabelsEmpty = false;

  private lastAct: ActId;
  private lastCamReset = 0;
  private lastFlyTo = 0;
  private lastCamZoomCounter = 0;
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };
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
    this.renderer.setClearColor(PALETTE.obsidianBg, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.className = "block w-full h-full";
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(44, 1, 0.1, 1600);
    this.cameraRig = new ObservatoryCameraRig(this.camera, this.renderer.domElement);
    this.assets = new EngineAssetRegistry(this.renderer);

    this.ambientLight = new THREE.AmbientLight("#8ca4c8", 0.34);
    this.keyLight = new THREE.DirectionalLight("#fff5e6", 1.35);
    this.keyLight.position.set(12, 16, 10);
    this.scene.add(this.ambientLight, this.keyLight);

    this.milkyWayDome = new THREE.Mesh(
      new THREE.SphereGeometry(1150, 36, 24),
      new THREE.ShaderMaterial({
        vertexShader: MILKY_WAY_VERTEX,
        fragmentShader: MILKY_WAY_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    this.scene.add(this.milkyWayDome);

    this.ambientStars = buildAmbientFallbackStars(dpr);
    this.scene.add(this.ambientStars);

    const glCtx = this.renderer.getContext();
    let glRendererName = "";
    try {
      glRendererName = String(glCtx.getParameter(glCtx.RENDERER) ?? "");
    } catch {
      glRendererName = "";
    }
    const isSw =
      /SwiftShader|llvmpipe|software/i.test(navigator.userAgent) ||
      /SwiftShader|llvmpipe|software/i.test(glRendererName) ||
      Boolean((globalThis as { navigator?: { webdriver?: boolean } }).navigator?.webdriver);

    this.ctx = {
      renderer: this.renderer,
      scene: this.scene,
      assets: this.assets,
      isSoftwareRenderer: isSw,
      uGlobalTime: this.uGlobalTime,
      projectToScreen: (pos) => this.projectToScreen(pos),
      flyToPoint: (worldPos, offsetDist) => this.cameraRig.flyToPoint(worldPos, offsetDist),
      flyToSolarTarget: (worldPos, bodyId, offsetDist, bias) =>
        this.cameraRig.flyToSolarTarget(worldPos, bodyId, offsetDist, bias),
      createStarMaterial: (tempK) => this.createStarMaterial(tempK),
      createCoronaShell: (tempK, scale) => this.createCoronaShell(tempK, scale),
      createCoronaSprite: (tempK, scale, opacity) =>
        this.createCoronaSprite(tempK, scale, opacity),
      createAnamorphicFlare: (tempK, scaleX, scaleY, opacity) =>
        this.createAnamorphicFlare(tempK, scaleX, scaleY, opacity),
      setCameraLimits: (minDist, maxDist, near) =>
        this.cameraRig.setLimits(minDist, maxDist, near),
      getCameraPosition: (out) => out.copy(this.camera.position),
      aimCameraAtDirection: (dir, fov) => this.cameraRig.aimAtDirection(dir, fov),
      disposeTree: (root) => disposeSceneGroup(root, this.assets),
    };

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
      const maxSamples = Math.min(4, this.renderer.capabilities.maxSamples || 4);
      this.composerTarget = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        samples: isSw ? 0 : maxSamples,
      });
      this.composer = new EffectComposer(this.renderer, this.composerTarget);
      this.composer.setPixelRatio(dpr);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
        0.26,
        0.54,
        0.98,
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
      this.finishPass = new ShaderPass(VIGNETTE_DITHER_SHADER);
      this.composer.addPass(this.finishPass);
    } catch (err) {
      console.warn("[Ephemeris] Falling back from HDR EffectComposer:", err);
      this.composerTarget?.dispose();
      this.composerTarget = null;
      this.composer = null;
      this.bloomPass = null;
      this.finishPass = null;
    }

    const initialState = useObservatoryStore.getState();
    this.lastAct = initialState.act;
    this.lastCamZoomCounter = initialState.cameraZoomCounter;
    this.activateAct(initialState.act, true);

    this.updateViewportMetrics();
    this.applyPendingResize();
    this.resizeObserver = new ResizeObserver(() => this.updateViewportMetrics());
    this.resizeObserver.observe(this.container);
    window.addEventListener("resize", this.updateViewportMetrics);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    this.renderer.domElement.addEventListener("webglcontextlost", this.onContextLost);
    this.renderer.domElement.addEventListener("webglcontextrestored", this.onContextRestored);
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);
    this.renderer.domElement.addEventListener("pointercancel", this.onPointerCancel);

    this.prevFrameMs = performance.now();
    this.renderer.setAnimationLoop(this.tick);
  }

  private createStarMaterial(tempK: number): THREE.ShaderMaterial {
    const [r, g, b] = kelvinToLinearRgb(tempK);
    return new THREE.ShaderMaterial({
      vertexShader: STAR_SURFACE_VERTEX,
      fragmentShader: STAR_SURFACE_FRAGMENT,
      uniforms: {
        uColor: { value: new THREE.Color(r, g, b) },
        uTime: this.uGlobalTime,
      },
    });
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
    opacity = 0.58,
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

  private createAnamorphicFlare(
    tempK: number,
    scaleX = 3.6,
    scaleY = 0.9,
    opacity = 0.34,
  ): THREE.Sprite {
    const [r, g, b] = kelvinToLinearRgb(tempK);
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.assets.anamorphicFlareTex,
        color: new THREE.Color(r, g, b),
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      }),
    );
    sp.scale.set(scaleX, scaleY, 1);
    return sp;
  }

  private getOrCreateController(act: ActId): ISceneController {
    let ctrl = this.controllers.get(act);
    if (!ctrl) {
      ctrl = SCENE_FACTORIES[act](this.ctx);
      if (this.pendingGaiaPoints && ctrl.onGaiaLoaded) {
        ctrl.onGaiaLoaded(this.pendingGaiaPoints);
        this.pendingGaiaPoints = null;
      }
      this.scene.add(ctrl.group);
      this.controllers.set(act, ctrl);
    }
    return ctrl;
  }

  private activateAct(act: ActId, instantCamera: boolean): void {
    const active = this.getOrCreateController(act);
    for (const [id, ctrl] of this.controllers.entries()) {
      ctrl.group.visible = id === act;
    }

    const state = useObservatoryStore.getState();
    const env = active.getEnvironment?.(state) ?? {};
    if (this.ambientStars) this.ambientStars.visible = env.showAmbientStars ?? true;
    this.milkyWayDome.visible = env.showMilkyWay ?? true;
    this.renderer.toneMappingExposure = env.toneMappingExposure ?? 1.08;
    if (this.bloomPass) {
      this.bloomPass.strength = env.bloomStrength ?? 0.30;
      this.bloomPass.threshold = env.bloomThreshold ?? 0.96;
    }
    this.keyLight.intensity = env.keyIntensity ?? (env.selfLit ? 0 : 1.35);
    this.ambientLight.intensity = env.ambientIntensity ?? (env.selfLit ? 0.24 : 0.48);
    this.renderer.shadowMap.enabled = env.shadowMapEnabled ?? false;
    this.scene.fog = env.fog ?? null;

    this.cameraRig.applyPreset(active.camera, instantCamera);
    active.onEnter?.(this.ctx, state);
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

  private applyPendingResize(): void {
    if (!this.resizeDirty) return;
    this.resizeDirty = false;
    const w = this.viewportW;
    const h = this.viewportH;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (
      w === this.lastRenderW &&
      h === this.lastRenderH &&
      Math.abs(dpr - this.lastRenderDpr) < 1e-4
    ) {
      return;
    }
    this.lastRenderW = w;
    this.lastRenderH = h;
    this.lastRenderDpr = dpr;

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (Math.abs(this.renderer.getPixelRatio() - dpr) > 1e-4) {
      this.renderer.setPixelRatio(dpr);
    }
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      (this.composer as unknown as { _pixelRatio: number })._pixelRatio = dpr;
      this.composer.setSize(w, h);
    }
    this.bloomPass?.resolution.set(
      Math.max(1, Math.floor(w * dpr * 0.5)),
      Math.max(1, Math.floor(h * dpr * 0.5)),
    );

    if (this.ambientStars) {
      (this.ambientStars.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value = dpr;
    }
    for (const ctrl of this.controllers.values()) {
      ctrl.onResize?.(dpr);
    }
  }

  private projectToScreen(pos: THREE.Vector3): ProjectedPoint {
    this.tmpVec.copy(pos).project(this.camera);
    const pt: ProjectedPoint = {
      x: (this.tmpVec.x * 0.5 + 0.5) * this.viewportW,
      y: (-this.tmpVec.y * 0.5 + 0.5) * this.viewportH,
      visible:
        this.tmpVec.z > -1 &&
        this.tmpVec.z < 1 &&
        this.tmpVec.x > -0.98 &&
        this.tmpVec.x < 0.98 &&
        this.tmpVec.y > -0.98 &&
        this.tmpVec.y < 0.98,
    };
    this.frameProjectedAnchors.push({
      x: pt.x,
      y: pt.y,
      wx: pos.x,
      wy: pos.y,
      wz: pos.z,
    });
    return pt;
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.activePointers.add(e.pointerId);
    if (this.activePointers.size > 1) {
      this.hadMultiTouch = true;
    }
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
    this.pointerDownTime = performance.now();
    this.pointerDownButton = e.button;
  };

  private onPointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size === 0) {
      this.hadMultiTouch = false;
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    const wasMulti = this.hadMultiTouch || this.activePointers.size > 1;
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size === 0) {
      this.hadMultiTouch = false;
    }
    if (wasMulti || this.pointerDownButton !== 0) return;
    const moved = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );
    if (moved > 6 || performance.now() - this.pointerDownTime > 340) return;

    this.tmpNdc.set(
      ((e.clientX - this.canvasLeft) / this.viewportW) * 2 - 1,
      -((e.clientY - this.canvasTop) / this.viewportH) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.tmpNdc, this.camera);
    const state = useObservatoryStore.getState();
    const active = this.controllers.get(state.act);
    const hit3DTarget = active?.onPick?.(this.raycaster, state, this.ctx) ?? false;

    if (
      !hit3DTarget &&
      !state.hudCollapsed &&
      !state.presentationMode &&
      state.activeModal === "none"
    ) {
      state.patch({ hudCollapsed: true });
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
  };

  private onContextRestored = (): void => {
    this.contextLost = false;
    this.prevFrameMs = performance.now();
  };

  private tick = (nowMs: number): void => {
    if (this.disposed || document.hidden || this.contextLost) {
      this.prevFrameMs = nowMs;
      return;
    }

    this.applyPendingResize();

    const rawDt = Math.max(0, (nowMs - this.prevFrameMs) / 1000);
    this.prevFrameMs = nowMs;
    const dt = Math.min(rawDt, 0.05);
    const camDt = dt;
    this.elapsedSec += dt;

    const state = useObservatoryStore.getState();
    this.uGlobalTime.value = this.elapsedSec;

    if (state.act !== this.lastAct) {
      this.controllers.get(this.lastAct)?.onExit?.(this.ctx);
      this.lastAct = state.act;
      this.activateAct(state.act, false);
    }
    if (state.cameraResetCounter !== this.lastCamReset) {
      this.lastCamReset = state.cameraResetCounter;
      this.activateAct(state.act, false);
    }
    if (state.cameraZoomCounter !== this.lastCamZoomCounter) {
      this.lastCamZoomCounter = state.cameraZoomCounter;
      this.cameraRig.zoomBy(state.cameraZoomDelta);
    }

    const active = this.getOrCreateController(state.act);
    if (state.flyToCounter !== this.lastFlyTo) {
      this.lastFlyTo = state.flyToCounter;
      active.onFlyToSelected?.(state, this.ctx);
    }

    const labels: ScreenLabel[] = [];
    this.frameProjectedAnchors.length = 0;
    active.update(dt, this.elapsedSec, state, this.ctx, labels);

    this.cameraRig.update(camDt, active, state);
    this.milkyWayDome.position.copy(this.camera.position);

    // Sync projected label screen coordinates with the exact current-frame camera matrix
    if (labels.length > 0 && this.frameProjectedAnchors.length > 0) {
      this.camera.updateMatrixWorld();
      for (let i = 0; i < labels.length; i++) {
        const lbl = labels[i];
        const anchor = this.frameProjectedAnchors.find(
          (a) => a.x === lbl.x && a.y === lbl.y,
        );
        if (!anchor) continue;
        this.tmpVec.set(anchor.wx, anchor.wy, anchor.wz).project(this.camera);
        lbl.x = (this.tmpVec.x * 0.5 + 0.5) * this.viewportW;
        lbl.y = (-this.tmpVec.y * 0.5 + 0.5) * this.viewportH;
        lbl.visible =
          this.tmpVec.z > -1 &&
          this.tmpVec.z < 1 &&
          this.tmpVec.x > -0.98 &&
          this.tmpVec.x < 0.98 &&
          this.tmpVec.y > -0.98 &&
          this.tmpVec.y < 0.98;
      }
    }

    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (labels.length > 0 || !this.lastLabelsEmpty) {
      this.lastLabelsEmpty = labels.length === 0;
      this.onLabels(labels);
    }
  };

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver?.disconnect();
    window.removeEventListener("resize", this.updateViewportMetrics);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.renderer.domElement.removeEventListener("webglcontextlost", this.onContextLost);
    this.renderer.domElement.removeEventListener("webglcontextrestored", this.onContextRestored);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    this.renderer.domElement.removeEventListener("pointercancel", this.onPointerCancel);
    this.cameraRig.dispose();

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
    this.bloomPass?.dispose();
    this.composer?.dispose();
    this.composerTarget?.dispose();
    this.assets.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
