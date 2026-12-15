/**
 * Centralized GPU resource, texture, IBL environment, and NASA GLB model registry.
 * Eliminates duplicate TextureLoaders, triple-regenerated procedural maps, and premature disposal.
 */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mulberry32 } from "../domain/random";
import {
  createEarthCloudsTexture,
  createMercuryTexture,
  createMetalNormalTexture,
  createSciFiHullTrimTextures,
  createTerrainPBRTextures,
  createUranusTexture,
  createWaterNormalTexture,
  type HullTrimPBRTextures,
  type TerrainPBRTextures,
} from "./proceduralTextures";

function buildCoronaTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    2,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
  grad.addColorStop(0.22, "rgba(255, 240, 200, 0.72)");
  grad.addColorStop(0.55, "rgba(255, 190, 110, 0.22)");
  grad.addColorStop(1.0, "rgba(0, 0, 0, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSaturnRingTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 16;
  const ctx = c.getContext("2d")!;
  for (let x = 0; x < 512; x++) {
    const u = x / 511;
    let alpha = 0;
    let luma = 180;
    if (u < 0.16) {
      alpha = 0.08 + u * 0.4;
      luma = 115;
    } else if (u < 0.56) {
      alpha = 0.65 + 0.28 * Math.sin(u * 95) * Math.sin(u * 23);
      luma = 215 + 25 * Math.sin(u * 60);
    } else if (u < 0.62) {
      alpha = 0.03; // Cassini Division
      luma = 70;
    } else if (u < 0.94) {
      alpha = 0.48 + 0.2 * Math.sin(u * 70);
      luma = 185;
    } else {
      alpha = 0.12 * (1 - (u - 0.94) / 0.06);
      luma = 155;
    }
    if (Math.abs(u - 0.855) < 0.008) alpha *= 0.15;
    ctx.fillStyle = `rgba(${Math.round(luma)}, ${Math.round(luma * 0.92)}, ${Math.round(luma * 0.78)}, ${alpha.toFixed(3)})`;
    ctx.fillRect(x, 0, 1, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildCosmicEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color("#070b14");

  const keyGlow = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 16, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.0, 1.45) }),
  );
  keyGlow.position.set(14, 9, 10);
  envScene.add(keyGlow);

  const rimGlow = new THREE.Mesh(
    new THREE.SphereGeometry(3.4, 16, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 1.35, 2.05) }),
  );
  rimGlow.position.set(-15, -5, -12);
  envScene.add(rimGlow);

  const bandMesh = new THREE.Mesh(
    new THREE.TorusGeometry(22, 2.8, 12, 48),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.32, 0.48, 0.75),
      transparent: true,
      opacity: 0.45,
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
      new THREE.PointsMaterial({ size: 0.42, vertexColors: true }),
    ),
  );

  try {
    const rt = pmrem.fromScene(envScene, 0.03);
    return rt.texture;
  } catch (err) {
    console.warn("[Kontur] Failed to generate cosmic PMREM environment map:", err);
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

export class EngineAssetRegistry {
  readonly maxAnisotropy: number;
  readonly coronaTex: THREE.CanvasTexture;
  readonly saturnRingTex: THREE.CanvasTexture;
  readonly metalNormalTex: THREE.DataTexture;
  readonly waterNormalTex: THREE.DataTexture;
  readonly terrainPBR: TerrainPBRTextures;
  readonly hullPBR: HullTrimPBRTextures;
  readonly earthCloudsTex: THREE.DataTexture;
  readonly mercuryTex: THREE.DataTexture;
  readonly uranusTex: THREE.DataTexture;
  readonly envMap: THREE.Texture | null;
  readonly protectedTextures: Set<THREE.Texture>;
  readonly protectedGeometries = new Set<THREE.BufferGeometry>();

  private readonly texLoader = new THREE.TextureLoader();
  private readonly gltfLoader = new GLTFLoader();
  private readonly loadedImageTextures = new Map<string, THREE.Texture>();
  private readonly glbTemplatePromises = new Map<string, Promise<THREE.Group | null>>();
  private readonly glbTemplates: THREE.Group[] = [];

  constructor(renderer: THREE.WebGLRenderer) {
    this.maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.coronaTex = buildCoronaTexture();
    this.saturnRingTex = buildSaturnRingTexture();
    this.metalNormalTex = createMetalNormalTexture(this.maxAnisotropy);
    this.waterNormalTex = createWaterNormalTexture(this.maxAnisotropy);
    this.terrainPBR = createTerrainPBRTextures(this.maxAnisotropy);
    this.hullPBR = createSciFiHullTrimTextures(this.maxAnisotropy);
    this.earthCloudsTex = createEarthCloudsTexture(this.maxAnisotropy);
    this.mercuryTex = createMercuryTexture(this.maxAnisotropy);
    this.uranusTex = createUranusTexture(this.maxAnisotropy);
    this.envMap = buildCosmicEnvMap(renderer);

    this.protectedTextures = new Set<THREE.Texture>([
      this.coronaTex,
      this.saturnRingTex,
      this.metalNormalTex,
      this.waterNormalTex,
      this.terrainPBR.map,
      this.terrainPBR.normalMap,
      this.terrainPBR.roughnessMap,
      this.hullPBR.map,
      this.hullPBR.normalMap,
      this.hullPBR.roughnessMap,
      this.hullPBR.emissiveMap,
      this.earthCloudsTex,
      this.mercuryTex,
      this.uranusTex,
    ]);
    if (this.envMap) this.protectedTextures.add(this.envMap);
  }

  /**
   * Loads an sRGB planet/moon albedo texture once and shares it across all scenes cleanly.
   */
  loadImageTexture(url: string, srgb = true): THREE.Texture {
    const existing = this.loadedImageTextures.get(url);
    if (existing) return existing;
    const tex = this.texLoader.load(url);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.loadedImageTextures.set(url, tex);
    this.protectedTextures.add(tex);
    return tex;
  }

  /**
   * Loads an official public-domain `.glb` spacecraft model, normalizes its bounding box
   * to `targetExtent`, registers shared geometries/textures as protected, and returns clones.
   */
  async loadNormalizedGLB(url: string, targetExtent: number): Promise<THREE.Group | null> {
    let promise = this.glbTemplatePromises.get(url);
    if (!promise) {
      promise = this.gltfLoader
        .loadAsync(url)
        .then((gltf) => {
          const raw = gltf.scene;
          const wrapper = new THREE.Group();
          const box = new THREE.Box3().setFromObject(raw);
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3());
          const maxDim = Math.max(0.001, size.x, size.y, size.z);
          const scale = 1 / maxDim;

          raw.position.sub(center).multiplyScalar(scale);
          raw.scale.multiplyScalar(scale);
          raw.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              this.protectedGeometries.add(obj.geometry);
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (m instanceof THREE.MeshStandardMaterial) {
                  m.envMap = this.envMap;
                  m.envMapIntensity = 1.25;
                  for (const tex of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.emissiveMap, m.aoMap]) {
                    if (tex) this.protectedTextures.add(tex);
                  }
                }
              }
            }
          });
          wrapper.add(raw);
          this.glbTemplates.push(wrapper);
          return wrapper;
        })
        .catch((err) => {
          console.warn(`[Kontur] Failed to load GLB "${url}":`, err);
          return null;
        });
      this.glbTemplatePromises.set(url, promise);
    }

    const template = await promise;
    if (!template) return null;
    const instance = template.clone(true);
    instance.scale.setScalar(targetExtent);
    return instance;
  }

  dispose(): void {
    for (const tex of this.protectedTextures) {
      tex.dispose();
    }
    for (const geo of this.protectedGeometries) {
      geo.dispose();
    }
    for (const tpl of this.glbTemplates) {
      tpl.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (m instanceof THREE.Material) m.dispose();
          });
        }
      });
    }
    this.loadedImageTextures.clear();
    this.glbTemplatePromises.clear();
    this.glbTemplates.length = 0;
  }
}
