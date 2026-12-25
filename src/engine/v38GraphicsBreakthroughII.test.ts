import { describe, expect, it } from "vitest";
import {
  ATMO_MS_MAX_RADIANCE,
  ATMO_MS_SIZE,
  ATMO_TRANS_HEIGHT,
  ATMO_TRANS_WIDTH,
  computeTransmittanceRgb,
  EARTH_ATMO_PARAMS,
  generateHillaireAtmosphereLuts,
  rayHitsPlanet,
  raySphereExitDistanceKm,
  sampleAtmoLutRgba,
} from "../domain/atmosphereLut";
import {
  EARTH_SURFACE_FRAGMENT,
  GLSL_HILLAIRE_ATMO_LUT,
  SURFACE_SKY_FRAGMENT,
} from "./shaders/planet";
import { DROPLET_MIRROR_FRAGMENT } from "./shaders/cosmos";
import surfaceSkySrc from "./scenes/SurfaceSkyScene.ts?raw";
import pocketSrc from "./scenes/PocketUniverseScene.ts?raw";
import pocketShaderSrc from "./shaders/pocketUniverse.ts?raw";
import dropletSrc from "./scenes/DropletQCDScene.ts?raw";
import solarBuilderSrc from "./scenes/solar/SolarPlanetBuilder.ts?raw";

describe("v33.37.0 Graphics Breakthrough II — Hillaire Atmosphere LUT, Local Specular & God Rays", () => {
  it("integrates physically monotonic Hillaire (2020) spherical-shell transmittance & multi-scattering LUTs", () => {
    const luts = generateHillaireAtmosphereLuts(EARTH_ATMO_PARAMS, 64, 32, 32);
    expect(luts.transmittanceRgba).toHaveLength(64 * 32 * 4);
    expect(luts.multiScatterRgba).toHaveLength(32 * 32 * 4);

    // Ray-sphere geometry sanity checks
    expect(raySphereExitDistanceKm(6360.01, 1.0, 6460.0)).toBeCloseTo(99.99, 1);
    expect(raySphereExitDistanceKm(6360.01, 0.0, 6460.0)).toBeGreaterThan(1100);
    expect(rayHitsPlanet(6370, -0.5, 6360)).toBe(true);
    expect(rayHitsPlanet(6370, 0.2, 6360)).toBe(false);

    // Zenith vs Horizon Rayleigh spectral extinction (blue attenuates far stronger than red)
    const zenithT = computeTransmittanceRgb(6360.1, 1.0);
    const horizonT = computeTransmittanceRgb(6360.1, 0.02);
    expect(zenithT[0]).toBeGreaterThan(zenithT[2]); // T_R > T_B at zenith
    expect(zenithT[2]).toBeGreaterThan(horizonT[2]); // Zenith clearer than horizon
    expect(horizonT[0]).toBeGreaterThan(horizonT[2] * 3.0); // Sunset reddens strongly near horizon

    // LUT sampling matches analytical integration closely and stays strictly bounded in [0, 1]
    const lutZen = sampleAtmoLutRgba(luts.transmittanceRgba, 64, 32, 1.0, 0.0);
    const lutHor = sampleAtmoLutRgba(luts.transmittanceRgba, 64, 32, 0.02, 0.0);
    expect(Math.abs(lutZen[0] - zenithT[0])).toBeLessThan(0.02);
    expect(Math.abs(lutZen[2] - zenithT[2])).toBeLessThan(0.02);
    expect(lutZen[2]).toBeGreaterThan(lutHor[2]);

    // Multi-scattering LUT (sqrt-companded RGBA8): strictly finite, rich per-channel precision (>= 32 codes), non-zero R/G/B in twilight
    const msNoon = sampleAtmoLutRgba(luts.multiScatterRgba, 32, 32, 0.9, 0.02, ATMO_MS_MAX_RADIANCE, true);
    const msTwil = sampleAtmoLutRgba(luts.multiScatterRgba, 32, 32, 0.02, 0.02, ATMO_MS_MAX_RADIANCE, true);
    for (const c of [...msNoon, ...msTwil]) {
      expect(Number.isFinite(c)).toBe(true);
      expect(c).toBeGreaterThan(0);
      expect(c).toBeLessThanOrEqual(ATMO_MS_MAX_RADIANCE);
    }
    expect(msNoon[2]).toBeGreaterThan(msTwil[2]);
    expect(msNoon[2]).toBeGreaterThan(0.015);
    expect(msTwil[0]).toBeGreaterThan(0); // red channel survives twilight with sqrt companding!

    // Ground-albedo multi-scattering bounce (Hillaire 2020 §5.5.2) strictly raises near-surface MS radiance
    const zeroAlbedoLuts = generateHillaireAtmosphereLuts(
      { ...EARTH_ATMO_PARAMS, groundAlbedo: 0.0 },
      ATMO_TRANS_WIDTH,
      ATMO_TRANS_HEIGHT,
      ATMO_MS_SIZE,
    );
    const msNoonZeroAlbedo = sampleAtmoLutRgba(
      zeroAlbedoLuts.multiScatterRgba,
      ATMO_MS_SIZE,
      ATMO_MS_SIZE,
      0.9,
      0.02,
      ATMO_MS_MAX_RADIANCE,
      true,
    );
    expect(msNoon[0]).toBeGreaterThan(msNoonZeroAlbedo[0]);
    expect(msNoon[2]).toBeGreaterThan(msNoonZeroAlbedo[2]);

    // Verify full 8-bit dynamic range utilization (>= 32 distinct codes per R/G/B channel across 32x32 MS LUT)
    for (let ch = 0; ch < 3; ch++) {
      const codes = new Set<number>();
      for (let i = 0; i < 32 * 32; i++) codes.add(luts.multiScatterRgba[i * 4 + ch]);
      expect(codes.size, `MS LUT channel ${ch} distinct codes`).toBeGreaterThanOrEqual(32);
    }
  });

  it("wires shared Hillaire LUT SSOT into Acts 01, 03, 04 (Earth), and 09, plus local Droplet fireball reflections & spec-valid God Rays", () => {
    expect(GLSL_HILLAIRE_ATMO_LUT).toContain("atmoLutUv");
    expect(GLSL_HILLAIRE_ATMO_LUT).toContain(ATMO_MS_MAX_RADIANCE.toFixed(4));
    expect(SURFACE_SKY_FRAGMENT).toContain("uAtmoTransLut");
    expect(SURFACE_SKY_FRAGMENT).toContain("uAtmoMsLut");
    expect(EARTH_SURFACE_FRAGMENT).toContain("uAtmoTransLut");
    expect(EARTH_SURFACE_FRAGMENT).toContain("uAtmoMsLut");

    expect(solarBuilderSrc).toContain("uAtmoTransLut");
    expect(dropletSrc).toContain("uAtmoTransLut");
    expect(surfaceSkySrc).toContain("uAtmoTransLut");
    expect(pocketSrc).toContain("uAtmoTransLut");
    expect(pocketShaderSrc).toContain("GLSL_HILLAIRE_ATMO_LUT");
    expect(pocketShaderSrc).not.toContain("samplePastoralMs");
    // GLSL ES spec guard: never pass inverted edge0 > edge1 into smoothstep()
    expect(pocketShaderSrc).not.toContain("smoothstep(1.0, 0.25");
    expect(pocketShaderSrc).not.toContain("smoothstep(1.0, 0.58");

    // Act 04 localized 3D fireball specular projection across Droplet liquid-mercury hull
    expect(DROPLET_MIRROR_FRAGMENT).toContain("uniform vec3 uBreachWorldPos;");
    expect(DROPLET_MIRROR_FRAGMENT).toContain("uniform vec3 uBreachWorldPos2;");
    expect(dropletSrc).toContain("uBreachWorldPos");

    // Act 09 local Wormhole Portal water reflection + eco/SwiftShader-gated crepuscular God Rays
    expect(pocketShaderSrc).toContain("uniform vec3 uPortalPos;");
    expect(pocketSrc).toContain("sanctuaryGodRaysGroup");
    expect(pocketSrc).toContain("!ctx.isSoftwareRenderer && state.performanceMode !== \"eco\"");

    // Act 03 Mie forward-scattered crepuscular dust shafts gated off in eco mode
    expect(surfaceSkySrc).toContain('this.dustVeilGroup.visible = state.performanceMode !== "eco"');
    expect(surfaceSkySrc).toContain("uSunDir");
  });

  it("enforces GLSL ES spec compliance: zero inverted smoothstep(a, b, x) with a >= b across all engine shaders", () => {
    const engineSources = import.meta.glob<string>("./**/*.ts", {
      query: "?raw",
      import: "default",
      eager: true,
    });
    const violations: string[] = [];
    const pat = /smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g;
    let scannedFiles = 0;
    for (const [relPath, text] of Object.entries(engineSources)) {
      if (relPath.endsWith(".test.ts")) continue;
      scannedFiles++;
      pat.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = pat.exec(text)) !== null) {
        if (Number(m[1]) >= Number(m[2])) {
          violations.push(`${relPath}: ${m[0]}`);
        }
      }
    }
    expect(scannedFiles).toBeGreaterThan(20);
    expect(violations).toEqual([]);
  });
});
