/**
 * Centralized GPU resource, texture, shared geometry pool, IBL environment, and NASA GLB registry.
 * Fixes shared GLB material disposal, shares RedFormat bump maps & unit spheres, and lazy-builds
 * heavy procedural textures for Act 03 / Act 04 so startup has minimal main-thread latency.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { generateHillaireAtmosphereLuts } from "../domain/atmosphereLut";
import { mulberry32 } from "../domain/random";
import { disposeObjectTree } from "./gpuDispose";
import { runtimeTrace } from "./tracing/traceRing";
import {
  createMercuryTexture,
  createMetalNormalTexture,
  createPlanetBumpTexture,
  createSciFiHullTrimTextures,
  createSolarPanelTextures,
  createTerrainPBRTextures,
  createUranusTexture,
  type HullTrimPBRTextures,
  type TerrainPBRTextures,
} from "./proceduralTextures";

function ensureBoxUVs(geo: THREE.BufferGeometry): boolean {
  if (geo.attributes.uv) return true;
  const pos = geo.attributes.position;
  if (!pos || pos.count === 0) return false;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const norm = geo.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = norm ? Math.abs(norm.getX(i)) : 0;
    const ny = norm ? Math.abs(norm.getY(i)) : 1;
    const nz = norm ? Math.abs(norm.getZ(i)) : 0;
    if (ny >= nx && ny >= nz) {
      uvs[2 * i] = px * 0.5;
      uvs[2 * i + 1] = pz * 0.5;
    } else if (nx >= ny && nx >= nz) {
      uvs[2 * i] = pz * 0.5;
      uvs[2 * i + 1] = py * 0.5;
    } else {
      uvs[2 * i] = px * 0.5;
      uvs[2 * i + 1] = py * 0.5;
    }
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  return true;
}

function buildCoronaTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  // Per-pixel smooth quintic falloff + triangular ±0.5 LSB dither breaks 8-bit Mach-ring
  // banding that the coarse 12-stop CanvasGradient used to quantize into visible halos.
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const rand = mulberry32(0x0c012a);
  const half = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - half) / half;
      const dy = (y + 0.5 - half) / half;
      const t = Math.min(1, Math.hypot(dx, dy));
      const edge = 1 - t;
      // Smooth power falloff with a soft quintic toe so the outer rim fades continuously to zero
      const toe = edge * edge * (3 - 2 * edge);
      const alpha = Math.pow(edge, 2.5) * (0.35 + 0.65 * toe);
      const dither = (rand() + rand() - 1) / 255;
      const a8 = Math.round(Math.max(0, Math.min(1, alpha + dither)) * 255);
      const o = (y * size + x) * 4;
      data[o] = 255;
      data[o + 1] = 255;
      data[o + 2] = 255;
      data[o + 3] = a8;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 1024x4 Saturn radial ring optical depth profile (D, C, multi-ringlet B, Cassini Division, A, Encke Gap, F). */
function buildSaturnRingTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 4;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  for (let x = 0; x < w; x++) {
    const u = x / (w - 1);
    let alpha = 0;
    let luma = 180;
    let warm = 1.0;
    if (u < 0.04) {
      alpha = 0.03 * (u / 0.04); // D ring
      luma = 105;
    } else if (u < 0.19) {
      // C (Crepe) ring
      alpha = 0.09 + 0.05 * Math.sin(u * 210);
      luma = 128;
    } else if (u < 0.56) {
      // Dense B ring ringlets
      const fine = 0.5 + 0.5 * Math.sin(u * 340) * Math.sin(u * 67);
      alpha = 0.62 + 0.34 * fine;
      luma = 212 + 32 * fine;
      warm = 0.96;
    } else if (u < 0.618) {
      // Crisp Cassini Division
      alpha = 0.02;
      luma = 65;
    } else if (u < 0.915) {
      // A ring + Encke & Keeler gaps
      const encke = Math.abs(u - 0.855) < 0.007 ? 0.08 : 1.0;
      const keeler = Math.abs(u - 0.908) < 0.0025 ? 0.12 : 1.0;
      const ripple = 0.5 + 0.5 * Math.sin(u * 220);
      alpha = (0.46 + 0.24 * ripple) * encke * keeler;
      luma = 186 + 18 * ripple;
    } else if (u < 0.945) {
      // Roche Division gap
      alpha = 0.025;
      luma = 85;
    } else {
      // Narrow bright braided F ring
      const fPeak = Math.exp(-Math.pow((u - 0.968) / 0.014, 2));
      alpha = 0.42 * fPeak;
      luma = 205;
    }
    ctx.fillStyle = `rgba(${Math.round(luma)}, ${Math.round(luma * 0.92 * warm)}, ${Math.round(luma * 0.78 * warm)}, ${alpha.toFixed(3)})`;
    ctx.fillRect(x, 0, 1, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCosmicEnvMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget | null {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color("#020203");

  const bandMesh = new THREE.Mesh(
    new THREE.TorusGeometry(22, 3.6, 12, 48),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.62, 0.60, 0.56),
      transparent: true,
      opacity: 0.44,
      side: THREE.BackSide,
    }),
  );
  bandMesh.rotation.set(0.55, 0.35, 0.2);
  envScene.add(bandMesh);

  const starGeo = new THREE.BufferGeometry();
  const sPos: number[] = [];
  const sCol: number[] = [];
  const rand = mulberry32(20261215);
  for (let i = 0; i < 420; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const r = 18;
    sPos.push(
      r * Math.sin(phi) * Math.cos(theta),
      r * Math.cos(phi),
      r * Math.sin(phi) * Math.sin(theta),
    );
    const k = rand();
    if (k < 0.25) sCol.push(1.8, 1.35, 0.85);
    else if (k < 0.55) sCol.push(0.85, 1.4, 1.9);
    else sCol.push(1.3, 1.35, 1.45);
  }
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(sPos, 3));
  starGeo.setAttribute("color", new THREE.Float32BufferAttribute(sCol, 3));
  envScene.add(
    new THREE.Points(
      starGeo,
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          attribute vec3 color;
          varying vec3 vColor;
          uniform float uPixelRatio;
          uniform float uSize;
          void main() {
            vColor = color;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            float perspective = 42.0 / max(1.0, -mvPosition.z);
            gl_PointSize = max(1.0, uSize * uPixelRatio * perspective);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vColor;
          void main() {
            vec2 p = gl_PointCoord - 0.5;
            float d = length(p);
            if (d > 0.5) discard;
            float core = exp(-d * d * 22.0);
            float halo = exp(-d * d * 6.5) * 0.32;
            gl_FragColor = vec4(vColor * (core + halo), clamp(core + halo, 0.0, 1.0));
          }
        `,
        uniforms: {
          uPixelRatio: { value: renderer.getPixelRatio() },
          uSize: { value: 0.42 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ),
  );

  try {
    return pmrem.fromScene(envScene, 0.03);
  } catch (err) {
    console.warn("[Ephemeris] Failed to generate cosmic PMREM environment map:", err);
    return null;
  } finally {
    envScene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points) {
        o.geometry.dispose();
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
    });
    pmrem.dispose();
  }
}

export interface LoadedModelProvenance {
  url: string;
  primitives: number;
  remastered: boolean;
  fallbackUsed: boolean;
  loadMs: number;
}

interface GltfLoaderLike {
  loadAsync(url: string): Promise<{
    scene: THREE.Group;
    asset?: { extras?: { remastered?: boolean } };
  }>;
}

/** Backoff (ms) applied before each GLB load attempt; 3 attempts in total. */
const GLB_RETRY_BACKOFF_MS = [0, 400, 1200] as const;

export interface AssetTelemetrySnapshot {
  loadedModels: LoadedModelProvenance[];
  failedModels: string[];
  fallbackCount: number;
}

export class EngineAssetRegistry {
  readonly maxAnisotropy: number;
  readonly coronaTex: THREE.CanvasTexture;
  readonly saturnRingTex: THREE.CanvasTexture;
  readonly metalNormalTex: THREE.DataTexture;
  readonly rockyBumpTex: THREE.DataTexture;
  readonly gasBandBumpTex: THREE.DataTexture;
  readonly earthCloudsTex: THREE.Texture;
  readonly earthCityLightsTex: THREE.Texture;
  readonly milkyWayTex: THREE.Texture;
  readonly sunHmiTex: THREE.Texture;
  envMap: THREE.Texture | null;

  // Shared unit sphere geometries (scaled on meshes to avoid 25+ duplicate sphere VBOs)
  readonly sphereHigh: THREE.SphereGeometry;
  readonly sphereMed: THREE.SphereGeometry;
  readonly sphereLow: THREE.SphereGeometry;

  readonly protectedTextures = new Set<THREE.Texture>();
  readonly protectedGeometries: Set<THREE.BufferGeometry>;
  readonly protectedMaterials = new Set<THREE.Material>();
  readonly loadedGlbUrls = new Set<string>();

  private _mercuryTex: THREE.DataTexture | null = null;
  private _uranusTex: THREE.DataTexture | null = null;
  private _terrainPBR: TerrainPBRTextures | null = null;
  private _hullPBR: HullTrimPBRTextures | null = null;
  private _solarPanelPBR: { map: THREE.DataTexture; normalMap: THREE.DataTexture; dispose: () => void } | null = null;
  private _atmoLuts: { transmittanceTex: THREE.DataTexture; multiScatterTex: THREE.DataTexture } | null = null;

  private readonly isSoftware: boolean;
  private envRenderTarget: THREE.WebGLRenderTarget | null;
  private pastoralEnvRenderTarget: THREE.WebGLRenderTarget | null = null;
  private pastoralEnvMap: THREE.Texture | null = null;
  private readonly staleEnvTargets: THREE.WebGLRenderTarget[] = [];
  private readonly milkyWayReadyQueue: (() => void)[] = [];
  private readonly sunHmiReadyQueue: (() => void)[] = [];
  private disposed = false;
  private readonly texLoader = new THREE.TextureLoader();
  private dracoLoader: { dispose(): void } | null = null;
  private gltfLoaderPromise: Promise<GltfLoaderLike | null> | null = null;
  private highPriorityInFlight = 0;
  private readonly normalPriorityQueue: (() => void)[] = [];
  private readonly loadedImageTextures = new Map<string, THREE.Texture>();
  private readonly glbTemplatePromises = new Map<string, Promise<THREE.Group | null>>();
  private readonly glbTemplates: THREE.Group[] = [];
  private readonly loadedModels = new Map<string, LoadedModelProvenance>();
  private readonly failedModels = new Set<string>();

  constructor(renderer: THREE.WebGLRenderer, isSoftware = false) {
    this.isSoftware = isSoftware;
    this.maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.coronaTex = buildCoronaTexture();
    this.saturnRingTex = buildSaturnRingTexture();
    this.metalNormalTex = createMetalNormalTexture(this.maxAnisotropy);
    this.rockyBumpTex = createPlanetBumpTexture(137, false, this.maxAnisotropy);
    this.gasBandBumpTex = createPlanetBumpTexture(251, true, this.maxAnisotropy);
    this.earthCloudsTex = this.loadImageTexture("./textures/earth-clouds.webp", false, (loaded) => {
      if (typeof document === "undefined") return;
      const img = loaded.image as HTMLImageElement | undefined;
      const w = img?.naturalWidth || img?.width || 0;
      const h = img?.naturalHeight || img?.height || 0;
      if (!w || !h) return;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
      const id = ctx.getImageData(0, 0, w, h);
      const px = id.data;
      for (let i = 0; i < px.length; i += 4) {
        const a = px[i];
        px[i] = 255;
        px[i + 1] = 255;
        px[i + 2] = 255;
        px[i + 3] = a;
      }
      ctx.putImageData(id, 0, 0);
      loaded.image = canvas;
      loaded.needsUpdate = true;
    });
    this.earthCityLightsTex = this.loadImageTexture("./textures/earth-city-lights.webp", false);
    this.milkyWayTex = this.loadImageTexture("./textures/milkyway-2020.webp", true, () => {
      for (const cb of this.milkyWayReadyQueue.splice(0)) cb();
    });
    this.milkyWayTex.mapping = THREE.EquirectangularReflectionMapping;
    this.sunHmiTex = this.loadImageTexture("./textures/sun-hmi.webp", false, () => {
      for (const cb of this.sunHmiReadyQueue.splice(0)) cb();
    });
    this.sunHmiTex.wrapS = THREE.RepeatWrapping;
    this.sunHmiTex.wrapT = THREE.ClampToEdgeWrapping;
    this.envRenderTarget = buildCosmicEnvMap(renderer);
    this.envMap = this.envRenderTarget?.texture ?? null;

    this.sphereHigh = new THREE.SphereGeometry(1, 72, 48);
    this.sphereMed = new THREE.SphereGeometry(1, 48, 32);
    this.sphereLow = new THREE.SphereGeometry(1, 16, 12);

    for (const tex of [
      this.coronaTex,
      this.saturnRingTex,
      this.metalNormalTex,
      this.rockyBumpTex,
      this.gasBandBumpTex,
      this.earthCloudsTex,
      this.earthCityLightsTex,
      this.milkyWayTex,
      this.sunHmiTex,
    ]) {
      this.protectedTextures.add(tex);
    }
    if (this.envMap) this.protectedTextures.add(this.envMap);

    this.protectedGeometries = new Set<THREE.BufferGeometry>([
      this.sphereHigh,
      this.sphereMed,
      this.sphereLow,
    ]);
  }

  get mercuryTex(): THREE.DataTexture {
    if (!this._mercuryTex) {
      this._mercuryTex = createMercuryTexture(this.maxAnisotropy);
      this.protectedTextures.add(this._mercuryTex);
    }
    return this._mercuryTex;
  }

  get uranusTex(): THREE.DataTexture {
    if (!this._uranusTex) {
      this._uranusTex = createUranusTexture(this.maxAnisotropy);
      this.protectedTextures.add(this._uranusTex);
    }
    return this._uranusTex;
  }

  get terrainPBR(): TerrainPBRTextures {
    if (!this._terrainPBR) {
      this._terrainPBR = createTerrainPBRTextures(this.maxAnisotropy);
      this.protectedTextures.add(this._terrainPBR.map);
      this.protectedTextures.add(this._terrainPBR.normalMap);
      this.protectedTextures.add(this._terrainPBR.roughnessMap);
    }
    return this._terrainPBR;
  }

  get hullPBR(): HullTrimPBRTextures {
    if (!this._hullPBR) {
      this._hullPBR = createSciFiHullTrimTextures(this.maxAnisotropy, this.isSoftware);
      this.protectedTextures.add(this._hullPBR.map);
      this.protectedTextures.add(this._hullPBR.normalMap);
      this.protectedTextures.add(this._hullPBR.roughnessMap);
      this.protectedTextures.add(this._hullPBR.emissiveMap);
    }
    return this._hullPBR;
  }

  get solarPanelPBR(): { map: THREE.DataTexture; normalMap: THREE.DataTexture } {
    if (!this._solarPanelPBR) {
      this._solarPanelPBR = createSolarPanelTextures(this.maxAnisotropy);
      this.protectedTextures.add(this._solarPanelPBR.map);
      this.protectedTextures.add(this._solarPanelPBR.normalMap);
    }
    return this._solarPanelPBR;
  }

  /** Lazy offline Hillaire (2020) spherical-shell Transmittance + Multi-Scattering atmosphere LUTs (< 2 ms, 12 KiB VRAM). */
  get atmoLuts(): { transmittanceTex: THREE.DataTexture; multiScatterTex: THREE.DataTexture } {
    if (!this._atmoLuts) {
      const luts = generateHillaireAtmosphereLuts();
      const transmittanceTex = new THREE.DataTexture(
        luts.transmittanceRgba,
        luts.transWidth,
        luts.transHeight,
        THREE.RGBAFormat,
      );
      transmittanceTex.colorSpace = THREE.NoColorSpace;
      transmittanceTex.magFilter = THREE.LinearFilter;
      transmittanceTex.minFilter = THREE.LinearFilter;
      transmittanceTex.wrapS = THREE.ClampToEdgeWrapping;
      transmittanceTex.wrapT = THREE.ClampToEdgeWrapping;
      transmittanceTex.generateMipmaps = false;
      transmittanceTex.needsUpdate = true;

      const multiScatterTex = new THREE.DataTexture(
        luts.multiScatterRgba,
        luts.msSize,
        luts.msSize,
        THREE.RGBAFormat,
      );
      multiScatterTex.colorSpace = THREE.NoColorSpace;
      multiScatterTex.magFilter = THREE.LinearFilter;
      multiScatterTex.minFilter = THREE.LinearFilter;
      multiScatterTex.wrapS = THREE.ClampToEdgeWrapping;
      multiScatterTex.wrapT = THREE.ClampToEdgeWrapping;
      multiScatterTex.generateMipmaps = false;
      multiScatterTex.needsUpdate = true;

      this.protectedTextures.add(transmittanceTex);
      this.protectedTextures.add(multiScatterTex);
      this._atmoLuts = { transmittanceTex, multiScatterTex };
    }
    return this._atmoLuts;
  }

  regenerateEnvMap(renderer: THREE.WebGLRenderer, onReady?: (envMap: THREE.Texture) => void): void {
    if (this.disposed) return;
    if (this.milkyWayTex.image) {
      this.upgradeCosmicEnvMap(renderer, (tex) => onReady?.(tex));
    } else {
      const next = buildCosmicEnvMap(renderer);
      if (next) {
        if (this.envRenderTarget) this.staleEnvTargets.push(this.envRenderTarget);
        this.envRenderTarget = next;
        this.envMap = next.texture;
        this.protectedTextures.add(next.texture);
        onReady?.(next.texture);
      }
    }
  }

  /**
   * Loads an sRGB planet/moon albedo texture once and shares it across all scenes cleanly.
   */
  loadImageTexture(
    url: string,
    srgb = true,
    onLoad?: (tex: THREE.Texture) => void,
  ): THREE.Texture {
    const existing = this.loadedImageTextures.get(url);
    if (existing) {
      if (onLoad) {
        if (existing.image) onLoad(existing);
        else {
          const prev = existing.onUpdate;
          existing.onUpdate = (t) => {
            prev?.(t);
            if (existing.image) {
              existing.onUpdate = prev;
              onLoad(existing);
            }
          };
        }
      }
      return existing;
    }
    const tex = this.texLoader.load(url, (loaded) => {
      onLoad?.(loaded);
    });
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = this.maxAnisotropy;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.loadedImageTextures.set(url, tex);
    this.protectedTextures.add(tex);
    return tex;
  }

  /**
   * Upgrades the synchronous placeholder IBL cubemap to a real NASA SVS Gaia DR2 PMREM once loaded.
   */
  upgradeCosmicEnvMap(
    renderer: THREE.WebGLRenderer,
    onReady: (envMap: THREE.Texture) => void,
  ): void {
    const buildFromLoaded = () => {
      if (this.disposed) return;
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color("#020203");

      const domeMesh = new THREE.Mesh(
        new THREE.SphereGeometry(24, 32, 16),
        new THREE.MeshBasicMaterial({
          map: this.milkyWayTex,
          color: new THREE.Color(1.24, 1.21, 1.16),
          side: THREE.BackSide,
        }),
      );
      envScene.add(domeMesh);

      try {
        const nextTarget = pmrem.fromScene(envScene, 0.03);
        if (this.envRenderTarget) {
          this.staleEnvTargets.push(this.envRenderTarget);
        }
        this.envRenderTarget = nextTarget;
        this.envMap = nextTarget.texture;
        this.protectedTextures.add(nextTarget.texture);
        onReady(nextTarget.texture);
      } catch (err) {
        console.warn("[Ephemeris] Failed to upgrade Gaia PMREM environment map:", err);
      } finally {
        envScene.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry.dispose();
            if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
            else o.material.dispose();
          }
        });
        pmrem.dispose();
      }
    };

    if (this.milkyWayTex.image) {
      buildFromLoaded();
      return;
    }
    this.milkyWayReadyQueue.push(buildFromLoaded);
  }

  /**
   * Lazily builds a luminous HDR daylight-pastoral PMREM (blue zenith, warm horizon,
   * golden-hour HDR sun disc, sunlit olive-meadow ground bounce) for Act 09 Universe 647.
   * Saves & restores WebGLRenderer state so calling mid-loop never corrupts EffectComposer.
   */
  getPastoralEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture | null {
    if (this.pastoralEnvMap) return this.pastoralEnvMap;
    if (this.disposed) return null;
    const prevTarget = renderer.getRenderTarget();
    const prevShadowEnabled = renderer.shadowMap.enabled;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevToneMapping = renderer.toneMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        float spow(float b, float e) {
          return b > 1e-5 ? pow(b, e) : 0.0;
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 zenith = vec3(0.22, 0.50, 0.88);
          vec3 horizon = vec3(0.94, 0.84, 0.66);
          vec3 ground = vec3(0.14, 0.24, 0.09);
          vec3 col = h >= 0.0
            ? mix(horizon, zenith, spow(clamp(h, 0.0, 1.0), 0.55))
            : mix(horizon * 0.68, ground, spow(clamp(-h, 0.0, 1.0), 0.42));
          vec3 sunDir = normalize(vec3(0.68, 0.48, 0.34));
          float sd = max(0.0, dot(d, sunDir));
          col += vec3(1.25, 0.90, 0.50) * spow(sd, 10.0) * 0.65;
          col += vec3(6.4, 5.1, 3.2) * smoothstep(0.992, 0.999, sd);
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(12.0)), 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), skyMat);
    envScene.add(dome);
    try {
      renderer.shadowMap.enabled = false;
      renderer.shadowMap.autoUpdate = false;
      const rt = pmrem.fromScene(envScene, 0.025);
      this.pastoralEnvRenderTarget = rt;
      this.pastoralEnvMap = rt.texture;
      this.protectedTextures.add(rt.texture);
      return rt.texture;
    } catch (err) {
      console.warn("[Ephemeris] Failed to build pastoral PMREM:", err);
      return this.envMap;
    } finally {
      renderer.setRenderTarget(prevTarget);
      renderer.shadowMap.enabled = prevShadowEnabled;
      renderer.shadowMap.autoUpdate = prevShadowAuto;
      renderer.toneMapping = prevToneMapping;
      dome.geometry.dispose();
      skyMat.dispose();
      pmrem.dispose();
    }
  }

  onMilkyWayReady(cb: (tex: THREE.Texture) => void): void {
    if (this.milkyWayTex.image) {
      cb(this.milkyWayTex);
      return;
    }
    this.milkyWayReadyQueue.push(() => cb(this.milkyWayTex));
  }

  onSunHmiReady(cb: () => void): void {
    if (this.sunHmiTex.image) {
      cb();
      return;
    }
    this.sunHmiReadyQueue.push(cb);
  }

  getAssetTelemetry(): AssetTelemetrySnapshot {
    const loadedModels = Array.from(this.loadedModels.values());
    const fallbackCount =
      this.failedModels.size + loadedModels.filter((m) => m.fallbackUsed).length;
    return {
      loadedModels,
      failedModels: Array.from(this.failedModels),
      fallbackCount,
    };
  }

  /**
   * Lazily builds the shared GLTFLoader + self-hosted DRACOLoader pair (absolute decoder path,
   * hardware-aware worker limit). Any failure is swallowed so callers can retry with a fresh loader.
   */
  private ensureGltfLoader(): Promise<GltfLoaderLike | null> {
    if (!this.gltfLoaderPromise) {
      const dracoPath = new URL(
        `${import.meta.env.BASE_URL}draco/`,
        typeof document !== "undefined" ? document.baseURI : window.location.href,
      ).href;
      const workerLimit = this.isSoftware
        ? 2
        : Math.min(
            4,
            Math.max(
              2,
              Math.ceil(
                (typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4) / 2,
              ),
            ),
          );
      this.gltfLoaderPromise = Promise.all([
        import("three/addons/loaders/GLTFLoader.js"),
        import("three/addons/loaders/DRACOLoader.js"),
      ])
        .then(([{ GLTFLoader }, { DRACOLoader }]) => {
          if (this.disposed) return null;
          const draco = new DRACOLoader()
            .setDecoderPath(dracoPath)
            .setWorkerLimit(workerLimit);
          this.dracoLoader = draco;
          return new GLTFLoader().setDRACOLoader(draco);
        })
        .catch((err) => {
          this.gltfLoaderPromise = null;
          console.warn("[Ephemeris] GLTFLoader chunk error:", err);
          return null;
        });
    }
    return this.gltfLoaderPromise;
  }

  /**
   * Drops the cached loader pair so the next attempt rebuilds a fresh DRACOLoader. This keeps a
   * transient `draco_decoder.wasm` / network blip from permanently poisoning DRACOLoader's
   * internal `decoderPending` promise for every later load.
   */
  private resetGltfLoader(): void {
    try {
      this.dracoLoader?.dispose();
    } catch {
      // Best-effort: a dead worker pool must never break the retry itself.
    }
    this.dracoLoader = null;
    this.gltfLoaderPromise = null;
  }

  /** Normal-priority loads wait until in-flight high-priority (hero) loads finish. */
  private waitForHighPriority(): Promise<void> {
    if (this.highPriorityInFlight <= 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        const idx = this.normalPriorityQueue.indexOf(done);
        if (idx >= 0) this.normalPriorityQueue.splice(idx, 1);
        resolve();
      };
      // Safety valve: never hold a normal-priority load longer than 4s behind hero assets.
      setTimeout(done, 4000);
      this.normalPriorityQueue.push(done);
    });
  }

  private releaseHighPriority(): void {
    this.highPriorityInFlight = Math.max(0, this.highPriorityInFlight - 1);
    if (this.highPriorityInFlight === 0) {
      for (const done of this.normalPriorityQueue.splice(0)) done();
    }
  }

  /**
   * Loads an official public-domain `.glb` spacecraft model with self-hosted Draco WASM + Meshopt decoding,
   * prunes detached far-outlier stray sub-meshes, applies PBR material upgrades when un-remastered,
   * normalizes its bounding box to `targetExtent`, registers shared assets as protected, and returns clones.
   */
  async loadNormalizedGLB(
    url: string,
    targetExtent: number,
    options?: {
      castShadow?: boolean;
      receiveShadow?: boolean;
      preserveScale?: boolean;
      priority?: "high" | "normal";
    },
  ): Promise<THREE.Group | null> {
    if (this.disposed) return null;
    const preserveScale = Boolean(options?.preserveScale);
    const isHighPriority = options?.priority === "high";
    const cacheKey = `${url}::${preserveScale ? "raw" : "norm"}`;
    let promise = this.glbTemplatePromises.get(cacheKey);
    if (!promise) {
      const startMs = performance.now();
      // Resolve against the document base so nested routes / <base href> never break fetches,
      // while telemetry keeps recording the original caller-facing `url` string.
      const loadUrl =
        typeof document !== "undefined" ? new URL(url, document.baseURI).href : url;
      promise = (async () => {
        if (isHighPriority) this.highPriorityInFlight++;
        else await this.waitForHighPriority();
        try {
          for (let attempt = 0; attempt < GLB_RETRY_BACKOFF_MS.length; attempt++) {
            const backoffMs = GLB_RETRY_BACKOFF_MS[attempt];
            if (backoffMs > 0) {
              await new Promise<void>((resolve) => setTimeout(resolve, backoffMs));
            }
            if (this.disposed) return null;
            try {
              const loader = await this.ensureGltfLoader();
              if (!loader || this.disposed) return null;
              const gltf = await loader.loadAsync(loadUrl);
              if (!gltf || this.disposed) {
                if (gltf?.scene) disposeObjectTree(gltf.scene);
                return null;
              }
            const raw = gltf.scene;
            raw.updateMatrixWorld(true);

            // Prune detached far-outlier stray sub-meshes unless marked remastered
            const isRemasteredAsset = Boolean(
              raw.userData?.remastered ||
                raw.children.some((c) => c.userData?.remastered) ||
                gltf.asset?.extras?.remastered,
            );
            const meshInfos: { mesh: THREE.Mesh; center: THREE.Vector3 }[] = [];
            const tmpBox = new THREE.Box3();
            raw.traverse((obj) => {
              if (obj instanceof THREE.Mesh) {
                tmpBox.setFromObject(obj);
                meshInfos.push({ mesh: obj, center: tmpBox.getCenter(new THREE.Vector3()) });
              }
            });
            if (!isRemasteredAsset && meshInfos.length > 4) {
              const xs = meshInfos.map((m) => m.center.x).sort((a, b) => a - b);
              const ys = meshInfos.map((m) => m.center.y).sort((a, b) => a - b);
              const zs = meshInfos.map((m) => m.center.z).sort((a, b) => a - b);
              const mid = Math.floor(meshInfos.length / 2);
              const median = new THREE.Vector3(xs[mid], ys[mid], zs[mid]);
              const dists = meshInfos.map((m) => m.center.distanceTo(median)).sort((a, b) => a - b);
              const medRadius = Math.max(2.0, dists[Math.floor(dists.length * 0.75)]);
              for (const info of meshInfos) {
                if (info.center.distanceTo(median) > medRadius * 2.2) {
                  info.mesh.visible = false;
                  info.mesh.parent?.remove(info.mesh);
                  disposeObjectTree(info.mesh);
                }
              }
            }

            const wrapper = new THREE.Group();
            if (!preserveScale) {
              const box = new THREE.Box3().setFromObject(raw);
              const center = box.getCenter(new THREE.Vector3());
              const size = box.getSize(new THREE.Vector3());
              const maxDim = Math.max(0.001, size.x, size.y, size.z);
              const scale = 1 / maxDim;

              raw.position.sub(center).multiplyScalar(scale);
              raw.scale.multiplyScalar(scale);
              raw.updateMatrixWorld(true);
            }

            const batchBuckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
            const canBatchMeshes = !isRemasteredAsset && meshInfos.length > 48;

            raw.traverse((obj) => {
              if (obj instanceof THREE.Mesh && obj.visible) {
                obj.frustumCulled = true;
                obj.castShadow = false;
                obj.receiveShadow = false;
                const hasUv = ensureBoxUVs(obj.geometry);
                const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                for (const m of mats) {
                  if (m instanceof THREE.Material) {
                    this.protectedMaterials.add(m);
                  }
                  if (m instanceof THREE.MeshStandardMaterial) {
                    const isRemasteredMat = Boolean(m.userData?.remastered) || isRemasteredAsset;
                    const tag = `${obj.name} ${m.name}`.toLowerCase();
                    if (!isRemasteredMat && !m.map) {
                      const lum = m.color.r * 0.2126 + m.color.g * 0.7152 + m.color.b * 0.0722;
                      const warmYellow = m.color.r > 0.35 && m.color.g > 0.24 && m.color.b < m.color.g * 0.7;
                      const coolBlue = m.color.b > m.color.r * 1.35 && m.color.b > 0.18;

                      if (/mirror|gold|kapton|foil|mylar|mlI|blanket/.test(tag) || warmYellow) {
                        m.metalness = 0.90;
                        m.roughness = 0.20;
                        if (/mirror|gold/.test(tag) || lum < 0.05) m.color.set("#e2b34f");
                      } else if (/solar|array|cell|panel/.test(tag) || coolBlue) {
                        m.map = this.solarPanelPBR.map;
                        m.normalMap = this.solarPanelPBR.normalMap;
                        m.normalScale.set(0.45, 0.45);
                        m.color.set("#ffffff");
                        m.metalness = 0.52;
                        m.roughness = 0.22;
                      } else if (/black|carbon|dark|thermal/.test(tag) || lum < 0.12) {
                        // Preserve dark thermal blankets & carbon composites cleanly
                        m.metalness = 0.24;
                        m.roughness = 0.64;
                      } else if (lum > 0.72) {
                        // Matte white thermal paint
                        m.metalness = 0.14;
                        m.roughness = 0.46;
                      } else {
                        m.metalness = 0.80;
                        m.roughness = 0.30;
                      }
                    }
                    if (!m.normalMap && hasUv) {
                      m.normalMap = this.metalNormalTex;
                      m.normalScale.set(0.28, 0.28);
                    }
                    if (m.envMapIntensity === undefined || m.envMapIntensity === 1) {
                      m.envMapIntensity = isRemasteredMat ? 0.72 : 1.05;
                    }
                    for (const tex of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.emissiveMap, m.aoMap]) {
                      if (tex) this.protectedTextures.add(tex);
                    }
                  }
                }

                if (canBatchMeshes && !Array.isArray(obj.material) && obj.material instanceof THREE.Material) {
                  const baked = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
                  if (!baked.attributes.normal) baked.computeVertexNormals();
                  ensureBoxUVs(baked);
                  // Drop extra attributes (like color/tangent) cleanly before merge
                  for (const key of Object.keys(baked.attributes)) {
                    if (key !== "position" && key !== "normal" && key !== "uv") {
                      baked.deleteAttribute(key);
                    }
                  }
                  baked.applyMatrix4(obj.matrixWorld);
                  const list = batchBuckets.get(obj.material);
                  if (list) list.push(baked);
                  else batchBuckets.set(obj.material, [baked]);
                  obj.geometry.dispose();
                } else {
                  this.protectedGeometries.add(obj.geometry);
                }
              }
            });

            if (canBatchMeshes && batchBuckets.size > 0) {
              const batchedGroup = new THREE.Group();
              for (const [mat, parts] of batchBuckets) {
                const merged = mergeGeometries(parts, false);
                for (const p of parts) p.dispose();
                if (merged) {
                  this.protectedGeometries.add(merged);
                  const m = new THREE.Mesh(merged, mat);
                  m.frustumCulled = true;
                  batchedGroup.add(m);
                }
              }
              wrapper.add(batchedGroup);
            } else {
              wrapper.add(raw);
            }
            this.glbTemplates.push(wrapper);
            this.loadedGlbUrls.add(url);
            const loadMs = Math.round(performance.now() - startMs);
            this.loadedModels.set(url, {
              url,
              primitives: meshInfos.length,
              remastered: isRemasteredAsset,
              fallbackUsed: false,
              loadMs,
            });
            runtimeTrace.emit({
              kind: "asset:glb",
              act: "",
              label: url,
              durationMs: loadMs,
              ok: true,
              detail: `primitives=${meshInfos.length},remastered=${isRemasteredAsset}`,
            });
            (globalThis as { __EPHEMERIS_GLBS__?: string[] }).__EPHEMERIS_GLBS__ = Array.from(
              this.loadedGlbUrls,
            );
            this.failedModels.delete(url);
            return wrapper;
            } catch (err) {
              this.resetGltfLoader();
              if (attempt === GLB_RETRY_BACKOFF_MS.length - 1) throw err;
            }
          }
          return null;
        } finally {
          if (isHighPriority) this.releaseHighPriority();
        }
      })().catch((err) => {
        this.glbTemplatePromises.delete(cacheKey);
        this.failedModels.add(url);
        runtimeTrace.emit({
          kind: "asset:fallback",
          act: "",
          label: url,
          durationMs: Math.round(performance.now() - startMs),
          ok: false,
          detail: err instanceof Error ? err.message : String(err),
        });
        console.warn(`[Ephemeris] Failed to load GLB "${url}":`, err);
        return null;
      });
      this.glbTemplatePromises.set(cacheKey, promise);
    }

    const template = await promise;
    if (!template || this.disposed) return null;
    const instance = template.clone(true);
    instance.scale.setScalar(preserveScale ? 1 : targetExtent);
    if (options?.castShadow || options?.receiveShadow) {
      instance.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (options.castShadow) obj.castShadow = true;
          if (options.receiveShadow) obj.receiveShadow = true;
        }
      });
    }
    return instance;
  }

  dispose(): void {
    this.disposed = true;
    this.envRenderTarget?.dispose();
    this.pastoralEnvRenderTarget?.dispose();
    this.pastoralEnvRenderTarget = null;
    this.pastoralEnvMap = null;
    this._atmoLuts = null;
    for (const stale of this.staleEnvTargets) {
      stale.dispose();
    }
    this.staleEnvTargets.length = 0;
    this.dracoLoader?.dispose();
    this.dracoLoader = null;
    for (const tex of this.protectedTextures) {
      tex.dispose();
    }
    for (const geo of this.protectedGeometries) {
      geo.dispose();
    }
    for (const mat of this.protectedMaterials) {
      mat.dispose();
    }
    this.protectedTextures.clear();
    this.protectedGeometries.clear();
    this.protectedMaterials.clear();
    this.loadedImageTextures.clear();
    this.glbTemplatePromises.clear();
    this.glbTemplates.length = 0;
  }
}
