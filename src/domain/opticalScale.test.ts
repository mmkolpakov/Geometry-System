import { describe, expect, it } from "vitest";
import {
  angularDiameterToPixels,
  AU_KM,
  computeCloseupBlend,
  computeOpticalBodyScale,
  computeOpticalMoonScale,
  computeTrueAngularDiameterRad,
  RAD_TO_ARCSEC,
  RAD_TO_DEG,
  resolveOpticalFocusHostId,
} from "./opticalScale";

describe("opticalScale first-principles planetary optics", () => {
  it("computes exact physical angular diameters across Solar System and TRAPPIST-1", () => {
    // Earth at 30,000 km -> exact sphere diameter 24.52 deg
    const earth30kDeg = computeTrueAngularDiameterRad(6371.0084, 30_000) * RAD_TO_DEG;
    expect(earth30kDeg).toBeCloseTo(24.5222, 3);

    // Moon from Earth (384,400 km, R = 1,737.4 km) -> 0.518 deg
    const moonDeg = computeTrueAngularDiameterRad(1737.4, 384_400) * RAD_TO_DEG;
    expect(moonDeg).toBeCloseTo(0.518, 2);

    // Sun from Earth (1 AU, R = 695,700 km) -> 0.533 deg
    const sunDeg = computeTrueAngularDiameterRad(695_700, 1.0 * AU_KM) * RAD_TO_DEG;
    expect(sunDeg).toBeCloseTo(0.533, 2);

    // Jupiter from Earth at opposition (4.203 AU, R = 69,911 km) -> 0.0127 deg (46", 0.3 px on 1080p 45 deg FOV)
    const jupRad = computeTrueAngularDiameterRad(69_911, 4.203 * AU_KM);
    expect(jupRad * RAD_TO_DEG).toBeCloseTo(0.01274, 4);
    expect(jupRad * RAD_TO_ARCSEC).toBeCloseTo(45.87, 0);
    expect(angularDiameterToPixels(jupRad, 45, 1080)).toBeCloseTo(0.306, 1);

    // TRAPPIST-1f from TRAPPIST-1e (0.00924 AU, R = 6,658 km) -> 0.55 deg (comparable to Earth's Moon!)
    const trappist1fRad = computeTrueAngularDiameterRad(6_658, 0.00924 * AU_KM);
    expect(trappist1fRad * RAD_TO_DEG).toBeCloseTo(0.552, 2);
    expect(angularDiameterToPixels(trappist1fRad, 45, 1080)).toBeGreaterThan(12);

    // Alpha Centauri B from Alpha Cen A C1 (23.3 AU, R = 600,800 km) -> 0.0198 deg (star-point)
    const alphaCenBRad = computeTrueAngularDiameterRad(600_800, 23.3 * AU_KM);
    expect(alphaCenBRad * RAD_TO_DEG).toBeCloseTo(0.01975, 4);
    expect(angularDiameterToPixels(alphaCenBRad, 45, 1080)).toBeLessThan(0.6);

    // Guard against non-positive / non-finite inputs
    expect(computeTrueAngularDiameterRad(0, 1000)).toBe(0);
    expect(computeTrueAngularDiameterRad(1000, 0)).toBe(0);
    expect(computeTrueAngularDiameterRad(Number.NaN, 1000)).toBe(0);
  });

  it("collapses Jupiter and Sun to true optical sizes from Earth close-up while preserving Earth at 1.0", () => {
    const closeup = computeCloseupBlend(0.518, 0.068, false, false);
    expect(closeup).toBe(1);

    // Earth stays hero 1.0 with zero artificial beacon
    const earth = computeOpticalBodyScale({
      bodyId: "earth",
      bodyKind: "planet",
      focusedHostId: "earth",
      closeupBlend: closeup,
      baseRadius: 0.068,
      camToBodyDist: 0.518,
      radiusKm: 6371.0084,
      realDistanceAu: 0,
      physicalScale: false,
      fovDeg: 44,
      viewportHeightPx: 1080,
      albedo: 0.37,
      bodyHelioAu: 1.0,
    });
    expect(earth.scaleFactor).toBe(1);
    expect(earth.beaconOpacity).toBe(0);

    // Jupiter at opposition (4.203 AU, scene dist 5.72) collapses from 4.91 deg to 0.0127 deg + bright star-beacon
    const jupiter = computeOpticalBodyScale({
      bodyId: "jupiter",
      bodyKind: "planet",
      focusedHostId: "earth",
      closeupBlend: closeup,
      baseRadius: 0.245,
      camToBodyDist: 5.72,
      radiusKm: 69_911,
      realDistanceAu: 4.203,
      physicalScale: false,
      fovDeg: 45,
      viewportHeightPx: 1080,
      albedo: 0.54,
      bodyHelioAu: 5.203,
    });
    expect(jupiter.renderedAngularDiameterRad * RAD_TO_DEG).toBeCloseTo(0.01274, 4);
    expect(jupiter.renderedDiameterPx).toBeCloseTo(0.306, 1);
    expect(jupiter.scaleFactor).toBeLessThan(0.004);
    expect(jupiter.beaconOpacity).toBeGreaterThan(0.8);
    expect(jupiter.beaconSizePx).toBeGreaterThan(5.5);

    // Sun from Earth in physical 1:1 mode collapses from 18.4 deg to exact 0.533 deg with compensating corona glare
    const sunPhys = computeOpticalBodyScale({
      bodyId: "sun",
      bodyKind: "star",
      focusedHostId: "earth",
      closeupBlend: 1,
      baseRadius: 0.068,
      camToBodyDist: 0.42,
      radiusKm: 695_700,
      realDistanceAu: 1.0,
      physicalScale: true,
      fovDeg: 44,
      viewportHeightPx: 1080,
    });
    expect(sunPhys.renderedAngularDiameterRad * RAD_TO_DEG).toBeCloseTo(0.533, 2);
    expect(sunPhys.coronaGlareScale).toBeGreaterThan(2.5);
    expect(sunPhys.beaconOpacity).toBe(0);
  });

  it("ranks distant planet beacons photometrically (Venus > Jupiter > Mars > Neptune)", () => {
    const evalPlanet = (id: string, radiusKm: number, realDistanceAu: number, helioAu: number, albedo: number) =>
      computeOpticalBodyScale({
        bodyId: id,
        bodyKind: "planet",
        focusedHostId: "earth",
        closeupBlend: 1,
        baseRadius: 0.1,
        camToBodyDist: 5.0,
        radiusKm,
        realDistanceAu,
        physicalScale: false,
        albedo,
        bodyHelioAu: helioAu,
      });

    const venus = evalPlanet("venus", 6051.8, 0.5, 0.723, 0.76);
    const jupiter = evalPlanet("jupiter", 69911, 4.203, 5.203, 0.54);
    const mars = evalPlanet("mars", 3389.5, 0.524, 1.524, 0.17);
    const neptune = evalPlanet("neptune", 24622, 29.07, 30.07, 0.44);

    expect(venus.beaconSizePx).toBeGreaterThan(jupiter.beaconSizePx);
    expect(jupiter.beaconSizePx).toBeGreaterThan(mars.beaconSizePx);
    expect(mars.beaconSizePx).toBeGreaterThan(neptune.beaconSizePx);
    expect(venus.beaconOpacity).toBeGreaterThan(neptune.beaconOpacity);
  });

  it("automatically preserves TRAPPIST-1f as a resolved 0.55 deg crescent world and Alpha Cen B as a dazzling star-point", () => {
    const trappist1f = computeOpticalBodyScale({
      bodyId: "trappist-1f",
      bodyKind: "planet",
      focusedHostId: "trappist-1e",
      closeupBlend: 1,
      baseRadius: 0.112,
      camToBodyDist: 0.85,
      radiusKm: 6_658,
      realDistanceAu: 0.00924,
      physicalScale: false,
      fovDeg: 44,
      viewportHeightPx: 1080,
      albedo: 0.35,
      bodyHelioAu: 0.03849,
    });
    expect(trappist1f.renderedAngularDiameterRad * RAD_TO_DEG).toBeCloseTo(0.552, 2);
    expect(trappist1f.renderedDiameterPx).toBeGreaterThan(12);
    expect(trappist1f.beaconOpacity).toBe(0);

    const alphaCenB = computeOpticalBodyScale({
      bodyId: "alpha-cen-b-companion",
      bodyKind: "stellar-companion",
      focusedHostId: "alpha-cen-a-c1",
      closeupBlend: 1,
      baseRadius: 0.38,
      camToBodyDist: 14.0,
      radiusKm: 600_800,
      realDistanceAu: 23.3,
      physicalScale: false,
      fovDeg: 44,
      viewportHeightPx: 1080,
    });
    expect(alphaCenB.renderedAngularDiameterRad * RAD_TO_DEG).toBeCloseTo(0.01975, 4);
    expect(alphaCenB.beaconOpacity).toBeGreaterThan(0.9);
    expect(alphaCenB.beaconSizePx).toBeGreaterThanOrEqual(10);
  });

  it("blends monotonically from close-up (<=14R) to overview (>=28R) and enforces overview sanity cap", () => {
    const ratios = [6, 14, 18, 22, 26, 28, 40];
    const blends = ratios.map((r) => computeCloseupBlend(r * 0.068, 0.068, false, false));
    expect(blends[0]).toBe(1);
    expect(blends[1]).toBe(1);
    expect(blends[5]).toBe(0);
    expect(blends[6]).toBe(0);
    for (let i = 1; i < blends.length; i++) {
      expect(blends[i]).toBeLessThanOrEqual(blends[i - 1]);
    }

    // Forced overview preset returns 0 regardless of camera proximity
    expect(computeCloseupBlend(0.5, 0.068, false, true)).toBe(0);
    // Star inner overview (~13.8 R_sun) stays pure overview (0)
    expect(computeCloseupBlend(11.9, 0.86, true, false)).toBe(0);
    expect(computeCloseupBlend(2.5, 0.86, true, false)).toBe(1);

    // Overview guarantees strictly monotonic zoom-in angular growth (NEVER shrinks planet on approach!)
    let prevAng = 0;
    for (const d of [25, 20, 16, 12, 8, 5, 2.2]) {
      const step = computeOpticalBodyScale({
        bodyId: "jupiter",
        bodyKind: "planet",
        focusedHostId: null,
        closeupBlend: 0,
        baseRadius: 0.245,
        camToBodyDist: d,
        radiusKm: 69_911,
        realDistanceAu: 4.203,
        physicalScale: false,
      });
      expect(step.scaleFactor).toBe(1);
      expect(step.renderedAngularDiameterRad).toBeGreaterThan(prevAng);
      prevAng = step.renderedAngularDiameterRad;
    }
  });

  it("hides other planets' moons smoothly in close-up, prevents Earth Moon photobombing, and grows Moon smoothly on proximity (no click snap)", () => {
    // Europa invisible during Earth close-up
    const europaFromEarth = computeOpticalMoonScale({
      moonId: "europa",
      parentId: "jupiter",
      selectedBodyId: "earth",
      focusedHostId: "earth",
      closeupBlend: 1,
      baseMoonRadius: 0.017,
      camToMoonDist: 5.7,
      moonRadiusKm: 1560.8,
      moonOrbitKm: 671_034,
    });
    expect(europaFromEarth.visible).toBe(false);

    // Earth's Moon stays visible during Earth close-up but capped from 4.08 deg down to ~1.09 deg
    const moonFromEarth = computeOpticalMoonScale({
      moonId: "moon",
      parentId: "earth",
      selectedBodyId: "earth",
      focusedHostId: "earth",
      closeupBlend: 1,
      baseMoonRadius: 0.0185,
      camToMoonDist: 0.52,
      moonRadiusKm: 1737.4,
      moonOrbitKm: 384_400,
    });
    expect(moonFromEarth.visible).toBe(true);
    const renderedMoonDeg = 2 * Math.atan((0.0185 * moonFromEarth.scaleFactor) / 0.52) * RAD_TO_DEG;
    expect(renderedMoonDeg).toBeLessThanOrEqual(1.15);
    expect(renderedMoonDeg).toBeGreaterThan(0.85);

    // Clicking Moon from afar (ratio ~18.4) does NOT cause a 1-frame 4.5x snap; approaching Moon (<10R) smoothly brings it to 1.0
    const moonSelectedFar = computeOpticalMoonScale({
      moonId: "moon",
      parentId: "earth",
      selectedBodyId: "moon",
      focusedHostId: "earth",
      closeupBlend: 1,
      baseMoonRadius: 0.0185,
      camToMoonDist: 0.52,
      moonRadiusKm: 1737.4,
      moonOrbitKm: 384_400,
    });
    expect(moonSelectedFar.scaleFactor).toBeCloseTo(moonFromEarth.scaleFactor, 6);

    const moonClose = computeOpticalMoonScale({
      moonId: "moon",
      parentId: "earth",
      selectedBodyId: "moon",
      focusedHostId: "earth",
      closeupBlend: 1,
      baseMoonRadius: 0.0185,
      camToMoonDist: 0.14,
      moonRadiusKm: 1737.4,
      moonOrbitKm: 384_400,
    });
    expect(moonClose.visible).toBe(true);
    expect(moonClose.scaleFactor).toBe(1);
  });

  it("resolves moons, LEO stations, and era structures to their optical host planet", () => {
    const hosts = new Set(["sun", "earth", "mars", "jupiter", "saturn", "pluto", "trappist-1e"]);
    const moons = new Map([
      ["moon", "earth"],
      ["europa", "jupiter"],
      ["charon", "pluto"],
    ]);
    expect(resolveOpticalFocusHostId("earth", hosts, moons)).toBe("earth");
    expect(resolveOpticalFocusHostId("moon", hosts, moons)).toBe("earth");
    expect(resolveOpticalFocusHostId("iss", hosts, moons)).toBe("earth");
    expect(resolveOpticalFocusHostId("space-elevator", hosts, moons)).toBe("earth");
    expect(resolveOpticalFocusHostId("europa", hosts, moons)).toBe("jupiter");
    expect(resolveOpticalFocusHostId("halo-city", hosts, moons)).toBe("jupiter");
    expect(resolveOpticalFocusHostId("pluto-vault", hosts, moons)).toBe("pluto");
    expect(resolveOpticalFocusHostId("trappist-1e", hosts, moons)).toBe("trappist-1e");
    expect(resolveOpticalFocusHostId("voyager-1", hosts, moons)).toBeNull();
  });
});
