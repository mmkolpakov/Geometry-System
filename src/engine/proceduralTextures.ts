/**
 * Deterministic procedural PBR texture synthesis for Ephemeris Observatory.
 * Zero external image dependencies — generates tileable normal, roughness,
 * bump, cloud-canopy, and geological regolith textures once per engine instance.
 */

import * as THREE from "three";
import { hashIndex } from "../domain/random";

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
  tex.unpackAlignment = 1;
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
      const shade = 0.78 + 0.26 * h + 0.07 * strata;
      albedoData[idx] = Math.min(255, Math.round(202 * shade));
      albedoData[idx + 1] = Math.min(255, Math.round(206 * shade));
      albedoData[idx + 2] = Math.min(255, Math.round(212 * shade));
      albedoData[idx + 3] = 255;

      // Strictly matte dry basalt regolith & dust (228..252 => roughness ~0.89..0.99)
      const rVal = Math.max(226, Math.min(252, Math.round(248 - strata * 12 - grit * 10)));
      roughData[idx] = rVal;
      roughData[idx + 1] = rVal;
      roughData[idx + 2] = rVal;
      roughData[idx + 3] = 255;
    }
  }

  const normalBytes = heightToNormalData(height, size, 1.65);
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
 * Four-channel RGBA cloud texture (grayscale alpha + white RGB) so both GLSL `.r` and Three.js `map + transparent`
 * render crisp white atmospheric cloud bands instead of single-channel red shaders.
 */
export function createEarthCloudsTexture(
  maxAnisotropy: number,
  isSoftware = false,
): THREE.DataTexture {
  const w = isSoftware ? 512 : 1024;
  const h = isSoftware ? 256 : 512;
  const data = new Uint8Array(w * h * 4);
  // 4 seeded mid-latitude extratropical cyclones stored in a flat typed buffer (zero per-pixel iterator allocation):
  // stride 6 = [cu, cv, rad, dir, invRadSq, cutoffSq]
  const cycloneBuf = new Float64Array([
    0.14, 0.26, 0.11, 1, 1 / (0.11 * 0.11), 0.11 * 0.11 * 4.5,
    0.62, 0.24, 0.10, 1, 1 / (0.10 * 0.10), 0.10 * 0.10 * 4.5,
    0.36, 0.74, 0.12, -1, 1 / (0.12 * 0.12), 0.12 * 0.12 * 4.5,
    0.84, 0.72, 0.11, -1, 1 / (0.11 * 0.11), 0.11 * 0.11 * 4.5,
  ]);
  const cycloneLen = cycloneBuf.length;

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    const latDeg = (v - 0.5) * 180;
    const absLat = Math.abs(latDeg);
    const latMask = Math.sin(v * Math.PI);
    // Meteorological Hadley circulation bands: ITCZ equatorial belt + mid-latitude Rossby storm tracks (~46 deg) + drier subtropics (~23 deg)
    const itcz = Math.exp(-Math.pow(absLat / 9.5, 2));
    const stormTrack = Math.exp(-Math.pow((absLat - 46) / 15.5, 2));
    const polarFront = Math.exp(-Math.pow((absLat - 68) / 13, 2));
    const subtropDry = Math.exp(-Math.pow((absLat - 23) / 9.5, 2));
    const bandWeight = Math.max(0.22, 0.44 + 0.56 * itcz + 0.72 * stormTrack + 0.34 * polarFront - 0.28 * subtropDry);
    // Smooth Coriolis parameter f ∝ sin(φ) — zero discontinuity across the equator (lat = 0°)
    const coriolisSmooth = Math.sin((latDeg * Math.PI) / 180);

    for (let x = 0; x < w; x++) {
      const u = x / w;
      // Local polar swirl around extratropical cyclone centers with C1-smooth radial window (zero branch jump)
      let swirlU = 0;
      let swirlV = 0;
      let cycloneBoost = 0;
      for (let c = 0; c < cycloneLen; c += 6) {
        const cu = cycloneBuf[c];
        const cv = cycloneBuf[c + 1];
        const rad = cycloneBuf[c + 2];
        const dir = cycloneBuf[c + 3];
        const invR = cycloneBuf[c + 4];
        const cutoffSq = cycloneBuf[c + 5];
        let du = u - cu;
        if (du > 0.5) du -= 1;
        else if (du < -0.5) du += 1;
        const dv = (v - cv) * 0.55;
        const distSq = du * du + dv * dv;
        if (distSq < cutoffSq) {
          const wWin = 1 - distSq / cutoffSq;
          const smoothWin = wWin * wWin;
          const falloff = Math.exp(-distSq * invR * 1.15) * smoothWin;
          const ang = falloff * 2.35 * dir;
          const s = Math.sin(ang);
          const cs = Math.cos(ang) - 1;
          swirlU += (du * cs - dv * s) * 0.85;
          swirlV += (du * s + dv * cs) * 0.65;
          const rNorm = Math.sqrt(distSq) / rad;
          cycloneBoost = Math.max(cycloneBoost, falloff * Math.min(1, rNorm * 2.4) * 0.24);
        }
      }

      // Multi-scale domain-warped turbulent curl + trade-wind zonal shear.
      // tileFbm/tileNoise are periodic across all real (u, v); damping vertical warp by latMask avoids polar flattening/clamping.
      const warpA = tileFbm(u, v, 5, 3, 211) - 0.5;
      const warpB = tileFbm(u + 0.37, v + 0.19, 8, 3, 307) - 0.5;
      const uWarped = u + swirlU + warpA * (0.09 + 0.14 * coriolisSmooth);
      const vWarped = v + (swirlV + warpB * 0.10) * latMask;

      const fronts = tileFbm(uWarped, vWarped, 7, 4, 353);
      const cumulus = tileFbm(uWarped, vWarped, 19, 3, 409);
      const cells = tileNoise(uWarped + warpB * 0.06, vWarped, 38, 613);
      // Feathered ridged filaments break solid blobs into realistic marine stratocumulus & cirrus wisps
      const wisps = 1.0 - Math.abs(tileNoise(u + warpA * 0.22, v + warpB * 0.08 * latMask, 28, 739) * 2 - 1);

      const synoptic =
        0.5 +
        (fronts - 0.5) * 1.68 +
        (cumulus - 0.5) * 1.08 +
        (cells - 0.5) * 0.42 +
        (wisps - 0.5) * 0.26 +
        cycloneBoost;
      const density =
        Math.max(0, (synoptic - 0.47) * 2.05) *
        bandWeight *
        (0.38 + 0.62 * latMask);
      // Soft feathering curve keeps thin translucent wisps while capping dense storm cores cleanly
      const val = Math.min(248, Math.round(Math.pow(Math.min(1.0, density), 0.94) * 248));
      const idx = (y * w + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = val;
    }
  }
  const tex = configureRepeatTexture(
    new THREE.DataTexture(data, w, h, THREE.RGBAFormat),
    1,
    1,
    Math.min(4, maxAnisotropy),
  );
  // Equirectangular latitude wraps horizontally (RepeatWrapping) but clamps vertically at poles (never blends N-pole into S-pole)
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Single-channel (R8 RedFormat) planetary urban night-lights network seeded along temperate corridors.
 */
export function createEarthCityLightsTexture(maxAnisotropy: number): THREE.DataTexture {
  const w = 512;
  const h = 256;
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const latDeg = Math.abs((v - 0.5) * 180);
    // Concentrate population belts in 10..56 deg latitude bands
    const latBand = Math.exp(-Math.pow((latDeg - 34) / 22, 2));
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const cluster = tileFbm(u, v, 8, 3, 991);
      const arterial = 1.0 - Math.abs(tileNoise(u, v, 24, 1213) * 2 - 1);
      const core = Math.pow(Math.max(0, (cluster - 0.56) * 2.4), 1.6);
      const road = arterial * Math.max(0, cluster - 0.48) * 1.4;
      const val = Math.min(255, Math.round((core * 0.85 + road * 0.55) * latBand * 255));
      data[y * w + x] = val;
    }
  }
  return configureRepeatTexture(
    new THREE.DataTexture(data, w, h, THREE.RedFormat),
    1,
    1,
    Math.min(4, maxAnisotropy),
  );
}

export interface HullTrimPBRTextures {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  emissiveMap: THREE.DataTexture;
  dispose: () => void;
}

/**
 * 512x512 aerospace hull armor trim-sheet (panel seams, equipment hatches, rivets,
 * specular wear mask, and micro bridge/habitat viewport light strips) for capital dreadnoughts.
 */
export function createSciFiHullTrimTextures(
  maxAnisotropy: number,
  isSoftware = false,
): HullTrimPBRTextures {
  const size = isSoftware ? 128 : 512;
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const emissive = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Macro armor grid + sub-panel hatches + riveted seam trenches + longitudinal micro-streaks
      const gx = (u * 8) % 1;
      const gy = (v * 6) % 1;
      const sx = (u * 32) % 1;
      const sy = (v * 24) % 1;
      const majorSeam = gx < 0.032 || gy < 0.036;
      const minorSeam = sx < 0.028 || sy < 0.032;
      const isRivet =
        !majorSeam &&
        !minorSeam &&
        (gx < 0.085 || gx > 0.915) &&
        Math.abs(((v * 96) % 1) - 0.5) < 0.16 &&
        Math.abs(((u * 128) % 1) - 0.5) < 0.18;
      const panelHash = hashIndex(
        Math.floor(u * 8) + Math.floor(v * 6) * 19,
        77,
      );
      const subHash = hashIndex(
        Math.floor(u * 32) + Math.floor(v * 24) * 37,
        131,
      );
      const microWear = tileFbm(u, v, 14, 3, 401);
      const streak = tileFbm(u * 0.35, v * 2.5, 16, 2, 509);

      const hVal = majorSeam
        ? 0.10
        : minorSeam
          ? 0.30
          : isRivet
            ? 0.78
            : 0.62 + (panelHash - 0.5) * 0.14 + (subHash - 0.5) * 0.06 + (microWear - 0.5) * 0.08;
      height[y * size + x] = hVal;

      const shade = majorSeam
        ? 0.28
        : minorSeam
          ? 0.52
          : isRivet
            ? 0.92
            : 0.78 + (panelHash - 0.5) * 0.22 + (subHash - 0.5) * 0.08 + (streak - 0.5) * 0.10;
      const idx = (y * size + x) * 4;
      albedo[idx] = Math.min(255, Math.round(162 * shade));
      albedo[idx + 1] = Math.min(255, Math.round(178 * shade));
      albedo[idx + 2] = Math.min(255, Math.round(202 * shade));
      albedo[idx + 3] = 255;

      const rVal = majorSeam
        ? 222
        : minorSeam
          ? 188
          : Math.min(240, Math.round((0.20 + (1 - panelHash) * 0.26 + microWear * 0.16) * 255));
      rough[idx] = rVal;
      rough[idx + 1] = rVal;
      rough[idx + 2] = rVal;
      rough[idx + 3] = 255;

      // Crisp warm habitation/bridge viewport slit clusters inside selected bays only
      const isLitRow = Math.abs(gy - 0.52) < 0.024 && gx > 0.14 && gx < 0.86;
      const cellLit = panelHash > 0.86 && isLitRow && ((Math.floor(u * 96) % 3) !== 0);
      if (cellLit) {
        emissive[idx] = 248;
        emissive[idx + 1] = 202;
        emissive[idx + 2] = 122;
      } else {
        emissive[idx] = 0;
        emissive[idx + 1] = 0;
        emissive[idx + 2] = 0;
      }
      emissive[idx + 3] = 255;
    }
  }

  const normalBytes = heightToNormalData(height, size, 2.8);
  const aniso = Math.min(8, maxAnisotropy);
  const map = configureRepeatTexture(
    new THREE.DataTexture(albedo, size, size, THREE.RGBAFormat),
    2,
    2,
    aniso,
    true,
  );
  const normalMap = configureRepeatTexture(
    new THREE.DataTexture(normalBytes, size, size, THREE.RGBAFormat),
    2,
    2,
    aniso,
  );
  const roughnessMap = configureRepeatTexture(
    new THREE.DataTexture(rough, size, size, THREE.RGBAFormat),
    2,
    2,
    aniso,
  );
  const emissiveMap = configureRepeatTexture(
    new THREE.DataTexture(emissive, size, size, THREE.RGBAFormat),
    2,
    2,
    aniso,
    true,
  );

  return {
    map,
    normalMap,
    roughnessMap,
    emissiveMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      emissiveMap.dispose();
    },
  };
}

/**
 * 256x256 Gallium-Arsenide spacecraft solar cell array grid (albedo + micro-bevel normal).
 */
export function createSolarPanelTextures(
  maxAnisotropy: number,
): { map: THREE.DataTexture; normalMap: THREE.DataTexture; dispose: () => void } {
  const size = 256;
  const height = new Float32Array(size * size);
  const albedo = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const cx = (u * 8) % 1;
      const cy = (v * 16) % 1;
      const busLine = Math.abs(cx - 0.5) < 0.025;
      const frame = cx < 0.05 || cx > 0.95 || cy < 0.06 || cy > 0.94;
      const microTrace = Math.abs(((v * 64) % 1) - 0.5) < 0.04;
      height[y * size + x] = frame ? 0.25 : busLine ? 0.65 : 0.78;

      const idx = (y * size + x) * 4;
      if (frame) {
        albedo[idx] = 18;
        albedo[idx + 1] = 28;
        albedo[idx + 2] = 44;
      } else if (busLine) {
        albedo[idx] = 152;
        albedo[idx + 1] = 166;
        albedo[idx + 2] = 188;
      } else if (microTrace) {
        albedo[idx] = 34;
        albedo[idx + 1] = 74;
        albedo[idx + 2] = 128;
      } else {
        const cellVar = 0.92 + 0.14 * hashIndex(Math.floor(u * 8) + Math.floor(v * 16) * 13, 303);
        albedo[idx] = Math.round(22 * cellVar);
        albedo[idx + 1] = Math.round(52 * cellVar);
        albedo[idx + 2] = Math.round(112 * cellVar);
      }
      albedo[idx + 3] = 255;
    }
  }

  const normalBytes = heightToNormalData(height, size, 1.9);
  const aniso = Math.min(8, maxAnisotropy);
  const map = configureRepeatTexture(
    new THREE.DataTexture(albedo, size, size, THREE.RGBAFormat),
    3,
    4,
    aniso,
    true,
  );
  const normalMap = configureRepeatTexture(
    new THREE.DataTexture(normalBytes, size, size, THREE.RGBAFormat),
    3,
    4,
    aniso,
  );
  return {
    map,
    normalMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
    },
  };
}

/**
 * Single-channel (RedFormat) cratered or zonal-banded bump map for rocky planets / gas giants.
 */
export function createPlanetBumpTexture(
  seed: number,
  banded: boolean,
  maxAnisotropy: number,
): THREE.DataTexture {
  const w = 256;
  const h = 128;
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const fbm = tileFbm(u, v, 6, 4, seed);
      const bands = banded
        ? 0.5 + 0.5 * Math.sin((v * 9 + fbm * 0.75) * Math.PI * 2)
        : 1 - Math.abs(tileNoise(u, v, 12, seed + 19) * 2 - 1);
      data[y * w + x] = Math.max(0, Math.min(255, Math.round((fbm * 0.55 + bands * 0.45) * 255)));
    }
  }
  return configureRepeatTexture(
    new THREE.DataTexture(data, w, h, THREE.RedFormat),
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

/**
 * High-detail 512x256 MESSENGER-inspired cratered regolith map with impact basins & bright ejecta rays for Mercury.
 */
export function createMercuryTexture(maxAnisotropy: number): THREE.DataTexture {
  const w = 512;
  const h = 256;
  const data = new Uint8Array(w * h * 4);
  // Deterministic catalog of major craters & bright ejecta-ray basins
  const craters: [number, number, number, boolean][] = [];
  for (let i = 0; i < 64; i++) {
    const cu = hashIndex(i, 1);
    const cv = 0.14 + hashIndex(i, 2) * 0.72;
    const rad = i < 6 ? 0.048 + (i % 3) * 0.015 : 0.012 + (i % 5) * 0.0055;
    craters.push([cu, cv, rad, i < 10]);
  }

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const latCos = Math.max(0.22, Math.sin(v * Math.PI));
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const mare = tileFbm(u, v, 5, 4, 809);
      const regolith = tileFbm(u, v, 14, 3, 911);
      let shade = 0.44 + mare * 0.34 + regolith * 0.16;

      for (const [cu, cv, cr, brightRays] of craters) {
        let du = Math.abs(u - cu);
        if (du > 0.5) du = 1 - du;
        du *= latCos;
        const dv = v - cv;
        const d = Math.hypot(du, dv) / cr;
        if (d < 1.35) {
          if (d < 0.78) {
            shade -= 0.13 * (1 - (d / 0.78) ** 2);
          } else {
            const rim = Math.sin(((d - 0.78) / 0.57) * Math.PI);
            shade += 0.16 * rim;
          }
        } else if (brightRays && d < 3.6) {
          const ang = Math.atan2(dv, du);
          const ray = Math.max(0, Math.sin(ang * 9 + cu * 24)) * Math.exp(-(d - 1.2) * 1.15);
          shade += 0.14 * ray;
        }
      }

      const t = Math.max(0.18, Math.min(1.0, shade));
      const idx = (y * w + x) * 4;
      data[idx] = Math.round(142 * t + 14);
      data[idx + 1] = Math.round(134 * t + 12);
      data[idx + 2] = Math.round(126 * t + 11);
      data[idx + 3] = 255;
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
 * Pale-cyan methane zonal cloud bands with bright north/south polar collar for Uranus.
 */
export function createUranusTexture(maxAnisotropy: number): THREE.DataTexture {
  const w = 512;
  const h = 256;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const polarHood = Math.exp(-Math.pow((v - 0.12) * 5.2, 2)) + 0.65 * Math.exp(-Math.pow((v - 0.88) * 5.2, 2));
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const wisp = tileFbm(u, v, 6, 3, 733);
      const band = Math.sin(v * Math.PI * 10 + wisp * 1.2) * 0.045;
      const collar = Math.exp(-Math.pow((v - 0.25) * 18, 2)) * 0.08;
      const luma = 0.84 + band + polarHood * 0.14 + collar + (wisp - 0.5) * 0.06;
      const idx = (y * w + x) * 4;
      data[idx] = Math.min(255, Math.round(138 * luma));
      data[idx + 1] = Math.min(255, Math.round(212 * luma));
      data[idx + 2] = Math.min(255, Math.round(224 * luma));
      data[idx + 3] = 255;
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
