import { describe, expect, it } from "vitest";
import { computeSafeNearFar, shiftToCameraOrigin } from "./floatingOrigin";

describe("64-bit floating origin & frustum safety (v17.0)", () => {
  it("preserves meter-scale precision at Voyager-1 173.1 AU (~2.59e13 m) without Float32 km jitter", () => {
    const auMeters = 149_597_870_700;
    const voyagerWorld: [number, number, number] = [173.1 * auMeters, 12.4 * auMeters, -8.2 * auMeters];
    const cameraWorld: [number, number, number] = [
      voyagerWorld[0] - 0.5,
      voyagerWorld[1] + 0.25,
      voyagerWorld[2] - 0.125,
    ];
    const local = shiftToCameraOrigin(voyagerWorld, cameraWorld);
    expect(local[0]).toBeCloseTo(0.5, 2);
    expect(local[1]).toBeCloseTo(-0.25, 2);
    expect(local[2]).toBeCloseTo(0.125, 2);
  });

  it("applies uniform scaling after 64-bit subtraction without Float32 catastrophic cancellation", () => {
    const rel = shiftToCameraOrigin([1e14 + 3.5, 1e14 - 1.25, 1e14 + 0.5], [1e14, 1e14, 1e14], 2);
    expect(rel[0]).toBeCloseTo(7.0, 9);
    expect(rel[1]).toBeCloseTo(-2.5, 9);
    expect(rel[2]).toBeCloseTo(1.0, 9);
  });

  it("keeps foreground near-plane safe without clipping close spacecraft or nuclear pasta", () => {
    for (const d of [0.25, 1.5, 5.4, 24, 160, 300]) {
      const { near, far } = computeSafeNearFar(d, 0.05, 1800);
      expect(near).toBeGreaterThan(0);
      expect(near).toBeLessThanOrEqual(0.8);
      expect(near).toBeLessThan(d * 0.09);
      expect(far).toBeGreaterThanOrEqual(d * 4);
    }
  });

  it("respects ultra-close femtometer base near planes", () => {
    const { near } = computeSafeNearFar(0.4, 0.008, 200);
    expect(near).toBeGreaterThanOrEqual(0.0024);
    expect(near).toBeLessThanOrEqual(0.02);
  });
});
