/**
 * Gaia DR3 18,657-star catalog loader + deterministic procedural background starfield builder.
 */

import * as THREE from "three";
import { kelvinToLinearRgb } from "../domain/blackbody";
import { hashIndex } from "../domain/random";
import { useObservatoryStore } from "../state/observatoryStore";
import { GAIA_STAR_FRAGMENT, GAIA_STAR_VERTEX } from "./shaders/star";

let cachedGaiaF32: Float32Array | null = null;
const gaiaListeners = new Set<(f32: Float32Array) => void>();

export function getCachedGaiaCatalog(): Float32Array | null {
  return cachedGaiaF32;
}

export function subscribeGaiaCatalog(cb: (f32: Float32Array) => void): () => void {
  if (cachedGaiaF32) {
    cb(cachedGaiaF32);
    return () => {};
  }
  gaiaListeners.add(cb);
  return () => {
    gaiaListeners.delete(cb);
  };
}

export function buildAmbientFallbackStars(dpr: number): THREE.Points {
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
  return new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      vertexShader: GAIA_STAR_VERTEX,
      fragmentShader: GAIA_STAR_FRAGMENT,
      uniforms: {
        uPixelRatio: { value: dpr },
        uScale: { value: 1.8 },
        uRelBeta: { value: 0.0 },
        uRelDir: { value: new THREE.Vector3(1, 0, 0) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
}

export async function loadRealGaiaStarfield(
  dpr: number,
  ambientStars: THREE.Points | null,
  isDisposed: () => boolean,
  onGaiaPointsReady: (points: THREE.Points) => void,
): Promise<void> {
  try {
    const resp = await fetch("./data/stars.bin");
    if (!resp.ok) return;
    const buf = await resp.arrayBuffer();
    if (isDisposed()) return;
    const f32 = new Float32Array(buf);
    cachedGaiaF32 = f32;
    for (const cb of gaiaListeners) cb(f32);
    gaiaListeners.clear();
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
        uniforms: {
          uPixelRatio: { value: dpr },
          uScale: { value: 1.55 },
          uRelBeta: { value: 0.0 },
          uRelDir: { value: new THREE.Vector3(1, 0, 0) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    onGaiaPointsReady(gaiaPoints);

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

    if (ambientStars) {
      const order = new Uint32Array(count);
      for (let i = 0; i < count; i++) order[i] = i;
      order.sort((a, b) => sizes[b] - sizes[a]);

      const skyPos = new Float32Array(count * 3);
      const skyCol = new Float32Array(count * 3);
      const skySize = new Float32Array(count);
      const shell = 900;
      for (let k = 0; k < count; k++) {
        const i = order[k];
        const x = positions[3 * i];
        const y = positions[3 * i + 1];
        const z = positions[3 * i + 2];
        const d = Math.hypot(x, y, z) || 1;
        skyPos[3 * k] = (x / d) * shell;
        skyPos[3 * k + 1] = (y / d) * shell;
        skyPos[3 * k + 2] = (z / d) * shell;
        skyCol[3 * k] = colors[3 * i];
        skyCol[3 * k + 1] = colors[3 * i + 1];
        skyCol[3 * k + 2] = colors[3 * i + 2];
        skySize[k] = sizes[i];
      }
      const prevDrawStart = ambientStars.geometry.drawRange.start;
      const prevDrawCount = ambientStars.geometry.drawRange.count;
      const skyGeo = new THREE.BufferGeometry();
      skyGeo.setAttribute("position", new THREE.BufferAttribute(skyPos, 3));
      skyGeo.setAttribute("aColor", new THREE.BufferAttribute(skyCol, 3));
      skyGeo.setAttribute("aSize", new THREE.BufferAttribute(skySize, 1));
      skyGeo.setDrawRange(prevDrawStart, prevDrawCount);
      skyGeo.computeBoundingSphere();
      ambientStars.geometry.dispose();
      ambientStars.geometry = skyGeo;
    }
  } catch (err) {
    console.warn("[Ephemeris] Failed to load Gaia stars.bin; using fallback starfield:", err);
  }
}
