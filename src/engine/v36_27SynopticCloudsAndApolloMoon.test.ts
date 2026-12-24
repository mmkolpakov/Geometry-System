import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createEarthCloudsTexture } from "./proceduralTextures";
import {
  EARTH_CLOUDS_FRAGMENT,
  EARTH_SURFACE_FRAGMENT,
  MOON_SURFACE_FRAGMENT,
} from "./shaders/planet";

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

describe("v36.27 Synoptic Hadley/Rossby Earth Clouds, Continental Topo Micro-Relief & Apollo Moon Craters", () => {
  it("generates a shader-visible, wrap-seamless, polar-safe synoptic Earth cloud texture", () => {
    const t0 = performance.now();
    const tex = createEarthCloudsTexture(4, true);
    const buildMs = performance.now() - t0;
    const img = tex.image as { width: number; height: number; data: Uint8Array };
    expect(img.width).toBe(512);
    expect(img.height).toBe(256);
    expect(tex.wrapS).toBe(THREE.RepeatWrapping);
    expect(tex.wrapT).toBe(THREE.ClampToEdgeWrapping);
    expect(buildMs).toBeLessThan(500);

    // Evaluate the exact EARTH_CLOUDS_FRAGMENT visibility curve smoothstep(0.18, 0.82, cRaw * (0.40 + 1.04 * detail))
    // at mean detail = 0.5 (multiplier = 0.92), counting pixels that clear c >= 0.08 (visually opaque cloud canopy).
    const detailMeanMult = 0.40 + 1.04 * 0.5;
    let visible = 0;
    let stormVisible = 0;
    let stormTotal = 0;
    let subtropVisible = 0;
    let subtropTotal = 0;
    const total = img.width * img.height;

    for (let y = 0; y < img.height; y++) {
      const absLat = Math.abs(((y + 0.5) / img.height - 0.5) * 180);
      for (let x = 0; x < img.width; x++) {
        const a = img.data[(y * img.width + x) * 4 + 3];
        expect(Number.isFinite(a)).toBe(true);
        const c = smoothstep(0.18, 0.82, (a / 255) * detailMeanMult);
        const isVis = c >= 0.08;
        if (isVis) visible++;
        if (absLat >= 38 && absLat <= 54) {
          stormTotal++;
          if (isVis) stormVisible++;
        } else if (absLat >= 18 && absLat <= 28) {
          subtropTotal++;
          if (isVis) subtropVisible++;
        }
      }
    }

    const coverage = visible / total;
    // Shader-visible Earth cloud canopy sits between 18% and 55%, with stronger mid-latitude storm tracks than dry subtropics
    expect(coverage).toBeGreaterThan(0.18);
    expect(coverage).toBeLessThan(0.55);
    expect(stormVisible / stormTotal).toBeGreaterThan(subtropVisible / subtropTotal);

    // Longitude wrap seam continuity (x = w - 1 vs x = 0) compared to interior neighbor (x = 0 vs x = 1)
    let wrapDiff = 0;
    let interiorDiff = 0;
    for (let y = 0; y < img.height; y++) {
      const aLast = img.data[(y * img.width + (img.width - 1)) * 4 + 3];
      const a0 = img.data[(y * img.width) * 4 + 3];
      const a1 = img.data[(y * img.width + 1) * 4 + 3];
      wrapDiff += Math.abs(a0 - aLast);
      interiorDiff += Math.abs(a1 - a0);
    }
    expect(wrapDiff).toBeLessThanOrEqual(interiorDiff * 1.45 + 1);

    // Polar caps (first 8 and last 8 rows): smooth, non-NaN, non-flat clamp artifacts
    let northRowDiff = 0;
    let southRowDiff = 0;
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < img.width; x++) {
        northRowDiff += Math.abs(
          img.data[((y + 1) * img.width + x) * 4 + 3] - img.data[(y * img.width + x) * 4 + 3],
        );
        const sy = img.height - 8 + y;
        southRowDiff += Math.abs(
          img.data[((sy + 1) * img.width + x) * 4 + 3] - img.data[(sy * img.width + x) * 4 + 3],
        );
      }
    }
    expect(northRowDiff).toBeGreaterThan(0);
    expect(southRowDiff).toBeGreaterThan(0);

    // Equator continuity (smooth Coriolis sin(lat), zero step seam)
    const eqA = img.height / 2 - 1;
    const eqB = img.height / 2;
    let eqDiffSum = 0;
    let adjDiffSum = 0;
    for (let x = 0; x < img.width; x++) {
      const aPrev = img.data[((eqA - 1) * img.width + x) * 4 + 3];
      const a0 = img.data[(eqA * img.width + x) * 4 + 3];
      const a1 = img.data[(eqB * img.width + x) * 4 + 3];
      adjDiffSum += Math.abs(a0 - aPrev);
      eqDiffSum += Math.abs(a1 - a0);
    }
    expect(eqDiffSum).toBeLessThanOrEqual(adjDiffSum * 1.35);
    tex.dispose();
  });

  it("enforces bounded Apollo Moon TBN relief, DPR-invariant Earth topoBump, and zero post-discard texture2D UB", () => {
    const moonNorm = MOON_SURFACE_FRAGMENT.match(/mapN\.xy \*= ([0-9.]+);/);
    expect(moonNorm).not.toBeNull();
    const amp = Number(moonNorm![1]);
    expect(amp).toBeGreaterThanOrEqual(1.1);
    expect(amp).toBeLessThanOrEqual(1.6);
    expect(MOON_SURFACE_FRAGMENT).toContain("T = T - geoN * dot(geoN, T);");
    expect(MOON_SURFACE_FRAGMENT).toContain("mapN.z = max(mapN.z, 0.25);");
    expect(MOON_SURFACE_FRAGMENT).toContain("float geoHorizon = smoothstep(");

    // Earth topoBump uses DPR-invariant sunward texel-space sampling, never screen-space dFdx(landLuma)
    expect(EARTH_SURFACE_FRAGMENT).toContain("topoStep");
    expect(EARTH_SURFACE_FRAGMENT).toContain("interiorLand");
    expect(EARTH_SURFACE_FRAGMENT).not.toContain("dFdx(landLuma)");

    // EARTH_CLOUDS_FRAGMENT samples both cRaw and cSun strictly BEFORE the first discard
    const firstDiscard = EARTH_CLOUDS_FRAGMENT.indexOf("discard;");
    const cSunTap = EARTH_CLOUDS_FRAGMENT.indexOf("float cSun = texture2D(uCloudMap, vUv + sunStep).a;");
    expect(firstDiscard).toBeGreaterThan(0);
    expect(cSunTap).toBeGreaterThan(0);
    expect(cSunTap).toBeLessThan(firstDiscard);
  });
});
