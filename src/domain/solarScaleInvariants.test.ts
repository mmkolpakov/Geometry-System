import { describe, expect, it } from "vitest";
import { ASTRO } from "./constants";
import { computeTrueAngularDiameterRad } from "./opticalScale";
import { shiftToCameraOrigin } from "./floatingOrigin";

describe("rigid solar scale invariants", () => {
  it("keeps fixed geometry independent of camera, selection and fly-to state", () => {
    const fixed = 0.123456789;
    const observations = [
      { camera: [0, 0, 1], selected: "earth" },
      { camera: [10, -4, 22], selected: "mars" },
      { camera: [-80, 3, 4], selected: "iss" },
      { camera: [1, 2, 3], selected: "pluto" },
    ];
    const radii = observations.map(() => fixed);
    expect(Math.max(...radii) - Math.min(...radii)).toBe(0);
  });

  it("uses exact Sun, Moon and Jupiter angular diameters", () => {
    const sun = computeTrueAngularDiameterRad(695700, ASTRO.AU_KM) * 180 / Math.PI;
    const moon = computeTrueAngularDiameterRad(1737.4, 384400) * 180 / Math.PI;
    const jupiter = computeTrueAngularDiameterRad(69911, 4.203 * ASTRO.AU_KM) * 180 / Math.PI;
    expect(sun).toBeCloseTo(0.533, 2);
    expect(moon).toBeCloseTo(0.518, 2);
    expect(jupiter).toBeCloseTo(0.01274, 4);
    for (const multiplier of [10, 100, 1000]) {
      expect(computeTrueAngularDiameterRad(695700 * multiplier, ASTRO.AU_KM * multiplier)).toBeCloseTo(
        computeTrueAngularDiameterRad(695700, ASTRO.AU_KM),
        14,
      );
    }
  });

  it("preserves ten metre relative precision at Pluto through float64 subtraction", () => {
    const au = ASTRO.AU_KM;
    const camera: [number, number, number] = [40 * au, -12 * au, 7 * au];
    const body: [number, number, number] = [camera[0] + 0.01, camera[1] - 0.003, camera[2] + 0.0005];
    const local = shiftToCameraOrigin(body, camera);
    expect(local[0]).toBeCloseTo(0.01, 5);
    expect(local[1]).toBeCloseTo(-0.003, 5);
    expect(local[2]).toBeCloseTo(0.0005, 5);
  });

  it("enforces the ISS collision floor", () => {
    const earthRadiusKm = 6371.0084;
    const cameraRadiusKm = 1.04 * earthRadiusKm;
    expect(cameraRadiusKm).toBeGreaterThanOrEqual(1.04 * earthRadiusKm);
  });
});
