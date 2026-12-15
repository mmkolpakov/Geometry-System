/**
 * Deterministic procedural PBR texture synthesis for Kontur Observatory (v3.2).
 * Zero external image dependencies — generates tileable normal, roughness,
 * bump, cloud-canopy, and geological regolith textures once per engine instance.
 */

import * as THREE from "three";

function hash2D(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function tileNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const n00 = hash2D(ix, iy, freq, seed);
  const n10 = hash2D(ix + 1, iy, freq, seed);
  const n01 = hash2D(ix, iy + 1, freq, seed);
  const n11 = hash2D(ix + 1, iy + 1, freq, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function tileFbm(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let f = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += amp * tileNoise(u, v, f, seed + o * 31);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

function heightToNormalData(
  height: Float32Array,
  size: number,
  strength: number,
): Uint8Array {
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      rgba[i] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      rgba[i + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      rgba[i + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

function configureRepeatTexture(
  tex: THREE.DataTexture,
  repX: number,
  repY: number,
  anisotropy: number,
  isSrgb = false,
): THREE.DataTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX, repY);
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface TerrainPBRTextures {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  dispose: () => void;
}

/**
 * Generates tileable basalt strata albedo, Sobel tangent normal, and mineral-vein roughness maps
 * for the Trisolaris terrain surface (Act 03).
 */
export function createTerrainPBRTextures(maxAnisotropy: number): TerrainPBRTextures {
  const size = 256;
  const height = new Float32Array(size * size);
  const albedoData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const base = tileFbm(u, v, 6, 4, 17);
      const ridge = 1 - Math.abs(tileNoise(u, v, 12, 71) * 2 - 1);
      const grit = tileNoise(u, v, 32, 103);
      // Sedimentary/basalt fracture strata
      const strata = 0.5 + 0.5 * Math.sin((u * 4 + v * 2 + base * 1.8) * Math.PI * 2);
      const h = base * 0.52 + ridge * 0.32 + grit * 0.16;
      height[y * size + x] = h;

      const idx = (y * size + x) * 4;
      const shade = 0.72 + 0.34 * h + 0.08 * strata;
      albedoData[idx] = Math.min(255, Math.round(168 * shade));
      albedoData[idx + 1] = Math.min(255, Math.round(174 * shade));
      albedoData[idx + 2] = Math.min(255, Math.round(184 * shade));
      albedoData[idx + 3] = 255;

      // Basalt regolith rough (205..238), crystalline fracture veins smoother (165)
      const rVal = Math.round(230 - strata * 34 - grit * 18);
      roughData[idx] = rVal;
      roughData[idx + 1] = rVal;
      roughData[idx + 2] = rVal;
      roughData[idx + 3] = 255;
    }
  }

  const normalBytes = heightToNormalData(height, size, 3.8);
  const aniso = Math.min(8, maxAnisotropy);
  const map = configureRepeatTexture(
    new THREE.DataTexture(albedoData, size, size, THREE.RGBAFormat),
    18,
    18,
    aniso,
    true,
  );
  const normalMap = configureRepeatTexture(
    new THREE.DataTexture(normalBytes, size, size, THREE.RGBAFormat),
    18,
    18,
    aniso,
  );
  const roughnessMap = configureRepeatTexture(
    new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat),
    18,
    18,
    aniso,
  );

  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Tileable wind-rippled water normal map for the glacial basin lake in Act 03.
 */
export function createWaterNormalTexture(maxAnisotropy: number): THREE.DataTexture {
  const size = 256;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const w1 = Math.sin((u * 4 + v * 2) * Math.PI * 2) * 0.28;
      const w2 = Math.cos((u * 3 - v * 6) * Math.PI * 2) * 0.22;
      const n = tileFbm(u, v, 8, 3, 211) * 0.5;
      height[y * size + x] = 0.5 + w1 + w2 + n;
    }
  }
  const bytes = heightToNormalData(height, size, 1.85);
  return configureRepeatTexture(
    new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat),
    7,
    7,
    Math.min(8, maxAnisotropy),
  );
}

/**
 * Swirling translucent atmospheric cloud layer for Earth (Act 01).
 */
export function createEarthCloudsTexture(maxAnisotropy: number): THREE.DataTexture {
  const w = 256;
  const h = 128;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    // Polar taper so UV pole pinching isn't glaring
    const latMask = Math.sin(v * Math.PI);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const swirl = tileFbm(u + Math.sin(v * Math.PI * 3) * 0.08, v, 5, 4, 307);
      const wisps = tileNoise(u, v, 14, 409);
      const density = Math.max(0, (swirl * 0.72 + wisps * 0.28 - 0.44) * 2.35) * (0.45 + 0.55 * latMask);
      const alpha = Math.min(235, Math.round(density * 230));
      const idx = (y * w + x) * 4;
      data[idx] = 244;
      data[idx + 1] = 248;
      data[idx + 2] = 255;
      data[idx + 3] = alpha;
    }
  }
  return configureRepeatTexture(
    new THREE.DataTexture(data, w, h, THREE.RGBAFormat),
    1,
    1,
    Math.min(4, maxAnisotropy),
    true,
  );
}

/**
 * Subtle cratered or zonal-banded grayscale bump map for rocky planets / gas giants.
 */
export function createPlanetBumpTexture(
  seed: number,
  banded: boolean,
  maxAnisotropy: number,
): THREE.DataTexture {
  const w = 256;
  const h = 128;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const fbm = tileFbm(u, v, 6, 4, seed);
      const bands = banded
        ? 0.5 + 0.5 * Math.sin((v * 9 + fbm * 0.75) * Math.PI * 2)
        : 1 - Math.abs(tileNoise(u, v, 12, seed + 19) * 2 - 1);
      const val = Math.max(0, Math.min(255, Math.round((fbm * 0.55 + bands * 0.45) * 255)));
      const idx = (y * w + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  return configureRepeatTexture(
    new THREE.DataTexture(data, w, h, THREE.RGBAFormat),
    1,
    1,
    Math.min(4, maxAnisotropy),
  );
}

/**
 * Brushed obsidian/titanium architectural micro-grain normal map for monuments & spacecraft.
 */
export function createMetalNormalTexture(maxAnisotropy: number): THREE.DataTexture {
  const size = 128;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const brush = tileNoise(u, v * 0.15, 24, 521) * 0.65 + tileNoise(u, v, 16, 613) * 0.35;
      height[y * size + x] = brush;
    }
  }
  const bytes = heightToNormalData(height, size, 1.4);
  return configureRepeatTexture(
    new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat),
    3,
    3,
    Math.min(4, maxAnisotropy),
  );
}
