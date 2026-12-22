import { describe, expect, it } from "vitest";
import {
  aberrateDirection,
  blackDomainOptics,
  EARTH_THIRD_COSMIC_VELOCITY_KM_S,
  hapkeOppositionSurge,
  relativisticDopplerFactor,
  SPEED_OF_LIGHT_KM_S,
  warpOpticalBeta,
} from "../domain/relativisticOptics";
import { EARTH_CLOUDS_FRAGMENT, MOON_SURFACE_FRAGMENT, PLANET_BESPOKE_FRAGMENT } from "./shaders/planet";
import { GAIA_STAR_FRAGMENT, GAIA_STAR_VERTEX } from "./shaders/star";
import { MILKY_WAY_FRAGMENT } from "./shaders/sky";
import { WARP_METRIC_FRAGMENT } from "./shaders/cosmos";
import engineSrc from "./ObservatoryEngine.ts?raw";
import geoSrc from "./scenes/GeometryCosmosScene.ts?raw";
import planetBuilderSrc from "./scenes/solar/SolarPlanetBuilder.ts?raw";

describe("v33.33.0 AgX Filmic, Hapke Regolith BRDF, JWST PSF & Relativistic Optics", () => {
  it("preserves unit norm and forward headlight bunching under Lorentz starlight aberration", () => {
    const vel: [number, number, number] = [1, 0, 0];
    const beta = 0.75;

    // 90 deg transverse star shifts forward to cos(theta') = +beta
    const perpOut = aberrateDirection([0, 1, 0], vel, beta);
    expect(Math.hypot(perpOut[0], perpOut[1], perpOut[2])).toBeCloseTo(1, 10);
    expect(perpOut[0]).toBeCloseTo(beta, 10);
    expect(perpOut[1]).toBeCloseTo(Math.sqrt(1 - beta * beta), 10);

    // Forward and aft poles are fixed points
    expect(aberrateDirection([1, 0, 0], vel, beta)[0]).toBeCloseTo(1, 10);
    expect(aberrateDirection([-1, 0, 0], vel, beta)[0]).toBeCloseTo(-1, 10);

    // Exact inverse Lorentz transform (-beta) recovers original rest direction
    const oblique: [number, number, number] = [-0.35, 0.72, 0.599];
    const norm = Math.hypot(...oblique);
    const unitIn: [number, number, number] = [oblique[0] / norm, oblique[1] / norm, oblique[2] / norm];
    const boosted = aberrateDirection(unitIn, vel, beta);
    const recovered = aberrateDirection(boosted, vel, -beta);
    expect(recovered[0]).toBeCloseTo(unitIn[0], 9);
    expect(recovered[1]).toBeCloseTo(unitIn[1], 9);
    expect(recovered[2]).toBeCloseTo(unitIn[2], 9);
  });

  it("satisfies exact forward/inverse relativistic Doppler invariance", () => {
    const beta = 0.6;
    const gamma = 1 / Math.sqrt(1 - beta * beta);
    expect(relativisticDopplerFactor(1, beta)).toBeCloseTo(Math.sqrt((1 + beta) / (1 - beta)), 10);
    expect(relativisticDopplerFactor(-1, beta)).toBeCloseTo(Math.sqrt((1 - beta) / (1 + beta)), 10);
    expect(relativisticDopplerFactor(0, beta)).toBeCloseTo(gamma, 10);
    // Signed-beta symmetry: -beta inverts ahead/astern boost cleanly
    expect(relativisticDopplerFactor(1, -beta)).toBeCloseTo(relativisticDopplerFactor(-1, beta), 10);

    // Verify D_rest(cosTheta) == 1 / (gamma * (1 - beta * cosThetaPrime))
    const cosTheta = -0.4;
    const sinTheta = Math.sqrt(1 - cosTheta * cosTheta);
    const boosted = aberrateDirection([cosTheta, sinTheta, 0], [1, 0, 0], beta);
    const cosPrime = boosted[0];
    const dForward = relativisticDopplerFactor(cosTheta, beta);
    const dInverse = 1 / (gamma * (1 - beta * cosPrime));
    expect(dForward).toBeCloseTo(dInverse, 9);

    expect(warpOpticalBeta(false, 1.4)).toBe(0);
    expect(warpOpticalBeta(true, 1.5)).toBeLessThanOrEqual(0.92);
    expect(warpOpticalBeta(true, 0.5)).toBeCloseTo(0.44, 6);
  });

  it("computes Book III Black Domain refractive index and TIR escape cone at c_local = 16.7 km/s", () => {
    const bd = blackDomainOptics(EARTH_THIRD_COSMIC_VELOCITY_KM_S);
    expect(bd.refractiveIndexN).toBeCloseTo(SPEED_OF_LIGHT_KM_S / 16.7, 3);
    expect(bd.refractiveIndexN).toBeGreaterThan(17_900);
    expect(bd.criticalAngleDeg).toBeGreaterThan(0.003);
    expect(bd.criticalAngleDeg).toBeLessThan(0.0035);
    expect(bd.hemisphereEscapeFraction).toBeLessThan(2e-9);
    expect(bd.fullSphereEscapeFraction).toBeCloseTo(bd.hemisphereEscapeFraction * 0.5, 15);
  });

  it("models Hapke shadow-hiding opposition surge peaking at zero phase and decaying over 5-15 deg", () => {
    const zeroPhase = hapkeOppositionSurge(1.0);
    const deg5 = hapkeOppositionSurge(Math.cos((5 * Math.PI) / 180));
    const deg15 = hapkeOppositionSurge(Math.cos((15 * Math.PI) / 180));
    const deg90 = hapkeOppositionSurge(0.0);

    expect(zeroPhase).toBeCloseTo(0.62, 6);
    expect(deg5).toBeLessThan(zeroPhase);
    expect(deg15).toBeLessThan(zeroPhase * 0.5);
    expect(deg90).toBeLessThan(deg15);
    expect(hapkeOppositionSurge(-1.0)).toBeGreaterThanOrEqual(0);
  });

  it("wires AgX tone mapping, Hapke regolith shaders, JWST 6-spike PSF, and forward/inverse relativistic sky parity", () => {
    expect(engineSrc).toContain("THREE.AgXToneMapping");
    expect(engineSrc).toContain("warpOpticalBeta(");
    expect(MOON_SURFACE_FRAGMENT).toContain("hapkeOppositionSurge(");
    expect(PLANET_BESPOKE_FRAGMENT).toContain("hapkeOppositionSurge(");
    expect(PLANET_BESPOKE_FRAGMENT).toContain("uPlanetKind < 5.5");
    expect(EARTH_CLOUDS_FRAGMENT).not.toContain("hapkeOppositionSurge(");
    expect(planetBuilderSrc).toContain('body.id === "mercury"');
    expect(planetBuilderSrc).toContain("uPlanetKind: { value: 6.0 }");
    expect(planetBuilderSrc).toContain("this.sunSyncedMats.length");
    // Forward starfield aberration (+beta toward apex) vs inverse sky-dome sampling (-beta)
    expect(GAIA_STAR_VERTEX).toContain("uniform float uRelBeta;");
    expect(GAIA_STAR_VERTEX).toContain("((cosT + beta) * vHat + invGamma * dPerp) / denom");
    expect(GAIA_STAR_VERTEX).toContain("1.0 + beta * cosT");
    expect(GAIA_STAR_FRAGMENT).toContain("0.8660254");
    expect(MILKY_WAY_FRAGMENT).toContain("uniform float uRelBeta;");
    expect(MILKY_WAY_FRAGMENT).toContain("((cosPrime - beta) * vHat + invGamma * dPerp) / invDenom");
    expect(MILKY_WAY_FRAGMENT).toContain("1.0 - beta * cosPrime");
    // Act 07 warp ship bow axis locked strictly along +X (matching uRelDir = (1, 0, 0))
    expect(WARP_METRIC_FRAGMENT).toContain("float bow = dir.x;");
    expect(geoSrc).toContain("this.deathLineGroup.position.set(-1.16, 0, 0)");
  });
});
