import { describe, expect, it } from "vitest";
import { angularDiameterToPixels, AU_KM, computeTrueAngularDiameterRad, RAD_TO_ARCSEC, RAD_TO_DEG } from "./opticalScale";

describe("exact rigid sphere optics", () => {
  it("computes the canonical Solar System angular diameters", () => {
    const earth = computeTrueAngularDiameterRad(6371.0084, 30000) * RAD_TO_DEG;
    const moon = computeTrueAngularDiameterRad(1737.4, 384400) * RAD_TO_DEG;
    const sun = computeTrueAngularDiameterRad(695700, AU_KM) * RAD_TO_DEG;
    const jupiter = computeTrueAngularDiameterRad(69911, 4.203 * AU_KM);
    expect(earth).toBeCloseTo(24.5222, 3);
    expect(moon).toBeCloseTo(0.518, 2);
    expect(sun).toBeCloseTo(0.533, 2);
    expect(jupiter * RAD_TO_DEG).toBeCloseTo(0.01274, 4);
    expect(jupiter * RAD_TO_ARCSEC).toBeCloseTo(45.87, 0);
    expect(angularDiameterToPixels(jupiter, 45, 1080)).toBeCloseTo(0.306, 1);
  });

  it("is scale-invariant and rejects invalid inputs", () => {
    const base = computeTrueAngularDiameterRad(695700, AU_KM);
    for (const s of [10, 100, 1000]) expect(computeTrueAngularDiameterRad(695700 * s, AU_KM * s)).toBeCloseTo(base, 14);
    expect(computeTrueAngularDiameterRad(0, 1000)).toBe(0);
    expect(computeTrueAngularDiameterRad(1000, 0)).toBe(0);
    expect(computeTrueAngularDiameterRad(Number.NaN, 1000)).toBe(0);
  });
});
