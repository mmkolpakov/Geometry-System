/**
 * Core WebGL2 Three.js Observatory Orchestrator for Kontur (v4.0).
 * Owns renderer, EffectComposer HDR bloom, OrbitControls, ResizeObserver, EngineAssetRegistry,
 * raycast picking, smooth camera transitions, and the lazy ISceneController registry.
 */

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { kelvinToLinearRgb } from "../domain/blackbody";
import { hashIndex } from "../domain/random";
import { useObservatoryStore, type ActId } from "../state/observatoryStore";
import { EngineAssetRegistry } from "./assetRegistry";
import { disposeObjectTree } from "./modelUtils";
import { PALETTE } from "./palette";
import {
  GAIA_STAR_FRAGMENT,
  GAIA_STAR_VERTEX,
  MILKY_WAY_FRAGMENT,
  MILKY_WAY_VERTEX,
  STAR_CORONA_SHELL_FRAGMENT,
  STAR_CORONA_SHELL_VERTEX,
  STAR_SURFACE_FRAGMENT,
  STAR_SURFACE_VERTEX,
} from "./shaders";
import { DarkForestScene } from "./scenes/DarkForestScene";
import { DimensionsScene } from "./scenes/DimensionsScene";
import { DropletQCDScene } from "./scenes/DropletQCDScene";
import { GeometryCosmosScene } from "./scenes/GeometryCosmosScene";
import { PhotoidTimeScene } from "./scenes/PhotoidTimeScene";
import { PocketUniverseScene } from "./scenes/PocketUniverseScene";
import { RedemptionCCCScene } from "./scenes/RedemptionCCCScene";
import { SolarSystemScene } from "./scenes/SolarSystemScene";
import { SurfaceSkyScene } from "./scenes/SurfaceSkyScene";
import { TripleSunsScene } from "./scenes/TripleSunsScene";
import type {
  EngineContext,
  ISceneController,
  ProjectedPoint,
  ScreenLabel,
} from "./types";

export type { ScreenLabel };

const MAX_DPR = 1.75;

const VIGNETTE_DITHER_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec2 d = vUv - 0.5;
      float vignette = 1.0 - 0.14 * dot(d, d);
      float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      float dither = (n - 0.5) * (1.0 / 255.0);
      gl_FragColor = vec4(max(vec3(0.0), tex.rgb * vignette + dither), tex.a);
    }
  `,
};

const SCENE_FACTORIES: Record<ActId, (ctx: EngineContext) => ISceneController> = {
  "red-coast": (ctx) => new SolarSystemScene(ctx),
  "three-suns": (ctx) => new TripleSunsScene(ctx),
  "surface-sky": (ctx) => new SurfaceSkyScene(ctx),
  "droplet-qcd": (ctx) => new DropletQCDScene(ctx),
  "dark-forest": (ctx) => new DarkForestScene(ctx),
  "photoid-time": (ctx) => new PhotoidTimeScene(ctx),
  "geometry-cosmos": (ctx) => new GeometryCosmosScene(ctx),
  dimensions: (ctx) => new DimensionsScene(ctx),
  "pocket-universe": (ctx) => new PocketUniverseScene(ctx),
  "redemption-time": () => new RedemptionCCCScene(),
};

export class ObservatoryEngine {
  private readonly container: HTMLElement;
  private readonly onLabels: (labels: ScreenLabel[]) => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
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

  private controllers = new Map<ActId, ISceneController>();
  private pendingGaiaPoints: THREE.Points | null = null;
  private disposed = false;
  private contextLost = false;

  private viewportW = 1280;
  private viewportH = 720;
  private canvasLeft = 0;
  private canvasTop = 0;
  private prevFrameMs = performance.now();
  private elapsedSec = 0;
  private lastLabelsEmpty = false;

  private transitioningCamera = false;
  private flyToTrackedId: string | null = null;
  private flyToOffsetDir = new THREE.Vector3(0.45, 0.35, 0.82).normalize();
  private flyToOffsetDist = 1.0;
  private targetCamPos = new THREE.Vector3(0, 8.6, 15.8);
  private targetCamLook = new THREE.Vector3(0, 0, 0);

  private lastAct: ActId;
  private lastCamReset = 0;
  private lastFlyTo = 0;
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };
  private pointerDownTime = 0;
  private pointerDownButton = 0;
  private tmpVec = new THREE.Vector3();
  private tmpVec2 = new THREE.Vector3();
  private lastTrackedPos = new THREE.Vector3();
  private hasLastTrackedPos = false;
  private tmpDelta = new THREE.Vector3();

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
      });
    } catch {
      onUnavailable();
      throw new Error("WebGL unavailable");
    }

    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setClearColor(PALETTE.obsidianBg, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.className = "block w-full h-full";
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(44, 1, 0.1, 1600);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.addEventListener("start", () => {
      this.transitioningCamera = false;
    });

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

    this.buildAmbientFallbackStars(dpr);
    void this.loadRealGaiaStarfield(dpr);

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
      typeof (globalThis as { navigator?: { webdriver?: boolean } }).navigator?.webdriver === "boolean";

    this.ctx = {
      renderer: this.renderer,
      scene: this.scene,
      assets: this.assets,
      isSoftwareRenderer: isSw,
      uGlobalTime: this.uGlobalTime,
      projectToScreen: (pos) => this.projectToScreen(pos),
      flyToPoint: (worldPos, offsetDist) => this.flyToPoint(worldPos, offsetDist),
      flyToSolarTarget: (worldPos, bodyId, offsetDist, bias) =>
        this.flyToSolarTarget(worldPos, bodyId, offsetDist, bias),
      createStarMaterial: (tempK) => this.createStarMaterial(tempK),
      createCoronaShell: (tempK, scale) => this.createCoronaShell(tempK, scale),
      createCoronaSprite: (tempK, scale, opacity) =>
        this.createCoronaSprite(tempK, scale, opacity),
      registerStarShader: (mat) => {
        mat.uniforms.uTime = this.uGlobalTime;
      },
    };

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
      // Half-resolution bloom saves ~65% fragment fill-rate with smoother halo spread
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
        0.30,
        0.54,
        0.96,
      );
      this.composer.addPass(this.bloomPass);
      this.finishPass = new ShaderPass(VIGNETTE_DITHER_SHADER);
      this.composer.addPass(this.finishPass);
      this.composer.addPass(new OutputPass());
    } catch (err) {
      console.warn("[Kontur] Falling back from HDR EffectComposer:", err);
      this.composerTarget?.dispose();
      this.composerTarget = null;
      this.composer = null;
      this.bloomPass = null;
      this.finishPass = null;
    }

    const initialState = useObservatoryStore.getState();
    this.lastAct = initialState.act;
    this.activateAct(initialState.act, true);

    this.updateViewportMetrics();
    this.resizeObserver = new ResizeObserver(() => this.updateViewportMetrics());
    this.resizeObserver.observe(this.container);
    window.addEventListener("resize", this.updateViewportMetrics);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    this.renderer.domElement.addEventListener("webglcontextlost", this.onContextLost);
    this.renderer.domElement.addEventListener("webglcontextrestored", this.onContextRestored);
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);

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

  private buildAmbientFallbackStars(dpr: number): void {
    const count = 2400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const u = hashIndex(i, 1);
      const v = hashIndex(i, 2);
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const rad = 750 + (i % 7) * 60;
      positions[3 * i] = rad * Math.sin(phi) * Math.cos(theta);
      positions[3 * i + 1] = rad * Math.cos(phi);
      positions[3 * i + 2] = rad * Math.sin(phi) * Math.sin(theta);
      const [r, g, b] = kelvinToLinearRgb(3400 + ((i * 97) % 8500));
      colors[3 * i] = r;
      colors[3 * i + 1] = g;
      colors[3 * i + 2] = b;
      sizes[i] = 0.65 + (i % 5) * 0.25;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    this.ambientStars = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: GAIA_STAR_VERTEX,
        fragmentShader: GAIA_STAR_FRAGMENT,
        uniforms: { uPixelRatio: { value: dpr }, uScale: { value: 1.8 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.scene.add(this.ambientStars);
  }

  private async loadRealGaiaStarfield(dpr: number): Promise<void> {
    try {
      const resp = await fetch("./data/stars.bin");
      if (!resp.ok) return;
      const buf = await resp.arrayBuffer();
      if (this.disposed) return;
      const f32 = new Float32Array(buf);
      const stride = 6;
      const count = Math.floor(f32.length / stride);
      if (count < 100) return;

      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const base = i * stride;
        positions[3 * i] = f32[base];
        positions[3 * i + 1] = f32[base + 1];
        positions[3 * i + 2] = f32[base + 2];
        const [r, g, b] = kelvinToLinearRgb(f32[base + 3]);
        colors[3 * i] = r;
        colors[3 * i + 1] = g;
        colors[3 * i + 2] = b;
        sizes[i] = Math.max(0.45, Math.min(3.2, f32[base + 4]));
      }

      const colorAttr = new THREE.BufferAttribute(colors, 3);
      const sizeAttr = new THREE.BufferAttribute(sizes, 1);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("aColor", colorAttr);
      geo.setAttribute("aSize", sizeAttr);

      const gaiaPoints = new THREE.Points(
        geo,
        new THREE.ShaderMaterial({
          vertexShader: GAIA_STAR_VERTEX,
          fragmentShader: GAIA_STAR_FRAGMENT,
          uniforms: { uPixelRatio: { value: dpr }, uScale: { value: 1.55 } },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );

      const darkForest = this.controllers.get("dark-forest") as DarkForestScene | undefined;
      if (darkForest) {
        darkForest.attachGaiaPoints(gaiaPoints);
      } else {
        this.pendingGaiaPoints = gaiaPoints;
      }

      const hrSamples: { tempK: number; lumScale: number; distLy: number }[] = [];
      const step = Math.max(1, Math.floor(count / 1200));
      for (let i = 0; i < count; i += step) {
        const base = i * stride;
        hrSamples.push({
          tempK: f32[base + 3],
          lumScale: f32[base + 4],
          distLy: f32[base + 5],
        });
      }
      useObservatoryStore.getState().setHrStars(hrSamples);

      const skyPos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const x = positions[3 * i];
        const y = positions[3 * i + 1];
        const z = positions[3 * i + 2];
        const d = Math.hypot(x, y, z) || 1;
        const shell = 900;
        skyPos[3 * i] = (x / d) * shell;
        skyPos[3 * i + 1] = (y / d) * shell;
        skyPos[3 * i + 2] = (z / d) * shell;
      }
      if (this.ambientStars) {
        this.ambientStars.geometry.setAttribute("position", new THREE.BufferAttribute(skyPos, 3));
        this.ambientStars.geometry.setAttribute("aColor", colorAttr);
        this.ambientStars.geometry.setAttribute("aSize", sizeAttr);
        this.ambientStars.geometry.computeBoundingSphere();
      }
    } catch (err) {
      console.warn("[Kontur] Failed to load Gaia stars.bin; using fallback starfield:", err);
    }
  }

  private getOrCreateController(act: ActId): ISceneController {
    let ctrl = this.controllers.get(act);
    if (!ctrl) {
      ctrl = SCENE_FACTORIES[act](this.ctx);
      if (act === "dark-forest" && this.pendingGaiaPoints) {
        (ctrl as DarkForestScene).attachGaiaPoints(this.pendingGaiaPoints);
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

    const cam = active.camera;
    this.camera.fov = cam.fov ?? 44;
    this.camera.near = cam.near ?? 0.1;
    this.camera.far = cam.far ?? 1400;
    this.camera.updateProjectionMatrix();

    this.flyToTrackedId = null;
    this.hasLastTrackedPos = false;
    this.targetCamPos.set(...cam.pos);
    this.targetCamLook.set(...cam.target);
    if (instantCamera) {
      this.camera.position.copy(this.targetCamPos);
      this.controls.target.copy(this.targetCamLook);
      this.controls.update();
      this.transitioningCamera = false;
    } else {
      this.transitioningCamera = true;
    }

    this.controls.enablePan = cam.enablePan ?? true;
    this.controls.minPolarAngle = cam.minPolarAngle ?? 0.05;
    this.controls.maxPolarAngle = cam.maxPolarAngle ?? Math.PI * 0.96;
    this.controls.minDistance = cam.minDistance ?? 0.6;
    this.controls.maxDistance = cam.maxDistance ?? 85;

    active.onEnter?.(this.ctx, state);
  }

  private updateViewportMetrics = (): void => {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.viewportW = w;
    this.viewportH = h;
    this.canvasLeft = rect.left;
    this.canvasTop = rect.top;

    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    this.renderer.setPixelRatio(dpr);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(dpr);
    this.composer?.setSize(w, h);
    this.bloomPass?.resolution.set(
      Math.max(1, Math.floor(w * 0.5)),
      Math.max(1, Math.floor(h * 0.5)),
    );

    if (this.ambientStars) {
      (this.ambientStars.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value = dpr;
    }
    const darkForest = this.controllers.get("dark-forest") as DarkForestScene | undefined;
    darkForest?.setPixelRatio(dpr);
  };

  private projectToScreen(pos: THREE.Vector3): ProjectedPoint {
    this.tmpVec.copy(pos).project(this.camera);
    return {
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
  }

  private flyToPoint(worldPos: THREE.Vector3, offsetDist: number): void {
    this.flyToTrackedId = null;
    this.hasLastTrackedPos = false;
    this.targetCamLook.copy(worldPos);
    const dir = this.camera.position.clone().sub(worldPos);
    if (dir.lengthSq() < 0.01) dir.set(0.4, 0.35, 0.85);
    dir.normalize().multiplyScalar(offsetDist);
    this.targetCamPos.copy(worldPos).add(dir);
    this.transitioningCamera = true;
  }

  private flyToSolarTarget(
    worldPos: THREE.Vector3,
    bodyId: string,
    offsetDist: number,
    bias: "bunker" | "pluto" | "default" = "default",
  ): void {
    const sunDir = this.tmpVec2.copy(worldPos).negate();
    if (sunDir.lengthSq() < 0.01) sunDir.set(0.4, 0.35, 0.85);
    sunDir.normalize();

    const side = new THREE.Vector3(-sunDir.z, 0, sunDir.x);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    else side.normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();

    if (bias === "bunker") {
      dir.copy(side).multiplyScalar(0.82).addScaledVector(up, 0.34).addScaledVector(sunDir, -0.42);
    } else if (bias === "pluto") {
      dir.copy(sunDir).multiplyScalar(0.65).addScaledVector(side, 0.55).addScaledVector(up, 0.45);
    } else {
      dir.copy(sunDir).multiplyScalar(0.55).addScaledVector(side, 0.58).addScaledVector(up, 0.45);
    }
    dir.normalize();

    this.flyToTrackedId = bodyId;
    this.flyToOffsetDir.copy(dir);
    this.flyToOffsetDist = offsetDist;
    this.lastTrackedPos.copy(worldPos);
    this.hasLastTrackedPos = true;
    this.targetCamLook.copy(worldPos);
    this.targetCamPos.copy(worldPos).addScaledVector(dir, offsetDist);
    this.transitioningCamera = true;
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
    this.pointerDownTime = performance.now();
    this.pointerDownButton = e.button;
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.pointerDownButton !== 0) return;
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

    const rawDt = Math.max(0, (nowMs - this.prevFrameMs) / 1000);
    this.prevFrameMs = nowMs;
    const dt = Math.min(rawDt, 0.05);
    const camDt = Math.min(rawDt, 0.35);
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

    const active = this.getOrCreateController(state.act);
    if (state.flyToCounter !== this.lastFlyTo) {
      this.lastFlyTo = state.flyToCounter;
      active.onFlyToSelected?.(state, this.ctx);
    }

    if (this.transitioningCamera) {
      if (
        this.flyToTrackedId &&
        active.getTrackedTargetPosition?.(this.flyToTrackedId, state, this.tmpVec2)
      ) {
        this.lastTrackedPos.copy(this.tmpVec2);
        this.hasLastTrackedPos = true;
        this.targetCamLook.copy(this.tmpVec2);
        this.targetCamPos
          .copy(this.tmpVec2)
          .addScaledVector(this.flyToOffsetDir, this.flyToOffsetDist);
      }
      const alpha = 1 - Math.exp(-camDt * 6.5);
      this.camera.position.lerp(this.targetCamPos, alpha);
      this.controls.target.lerp(this.targetCamLook, alpha);
      if (
        this.camera.position.distanceTo(this.targetCamPos) < 0.04 &&
        this.controls.target.distanceTo(this.targetCamLook) < 0.04
      ) {
        this.transitioningCamera = false;
      }
    } else if (
      this.flyToTrackedId &&
      active.getTrackedTargetPosition?.(this.flyToTrackedId, state, this.tmpVec2)
    ) {
      if (this.hasLastTrackedPos) {
        this.tmpDelta.copy(this.tmpVec2).sub(this.lastTrackedPos);
        this.camera.position.add(this.tmpDelta);
        this.controls.target.add(this.tmpDelta);
      }
      this.lastTrackedPos.copy(this.tmpVec2);
      this.hasLastTrackedPos = true;
    }
    this.controls.update();

    const labels: ScreenLabel[] = [];
    active.update(dt, this.elapsedSec, state, this.ctx, labels);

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
    this.controls.dispose();

    for (const ctrl of this.controllers.values()) {
      ctrl.dispose(this.ctx);
    }
    this.controllers.clear();
    if (this.pendingGaiaPoints) {
      disposeObjectTree(
        this.pendingGaiaPoints,
        this.assets.protectedTextures,
        this.assets.protectedGeometries,
      );
    }
    disposeObjectTree(
      this.scene,
      this.assets.protectedTextures,
      this.assets.protectedGeometries,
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
