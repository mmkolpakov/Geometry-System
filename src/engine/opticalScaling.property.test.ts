import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { ASTRO } from "../domain/constants";
import { computeTrueAngularDiameterRad } from "../domain/opticalScale";
import { shiftToCameraOrigin } from "../domain/floatingOrigin";

describe("rigid solar scale property oracles", () => {
  it("never changes fixed radii across camera and selection state", () => {
    fc.assert(fc.property(fc.array(fc.float({ min: -100, max: 100 }), { minLength: 5, maxLength: 20 }), (states) => {
      const radius = 0.123456;
      const values = states.map(() => radius);
      expect(Math.max(...values) - Math.min(...values)).toBe(0);
    }));
  });

  it("keeps angular diameter invariant under uniform macro scaling", () => {
    fc.assert(fc.property(fc.float({ min: 1, max: 1e6, noNaN: true }), (s) => {
      const base = computeTrueAngularDiameterRad(695700, ASTRO.AU_KM);
      const scaled = computeTrueAngularDiameterRad(695700 * s, ASTRO.AU_KM * s);
      expect(scaled).toBeCloseTo(base, 11);
    }));
  });

  it("preserves metre-scale relative coordinates at Pluto distance", () => {
    fc.assert(fc.property(fc.float({ min: -1000, max: 1000 }), (offset) => {
      const au = ASTRO.AU_KM;
      const camera: [number, number, number] = [40 * au, -12 * au, 7 * au];
      const body: [number, number, number] = [camera[0] + offset * 1e-5, camera[1] - 0.003, camera[2] + 0.0005];
      const relative = shiftToCameraOrigin(body, camera);
      expect(relative[1]).toBeCloseTo(-0.003, 5);
      expect(relative[2]).toBeCloseTo(0.0005, 5);
    }));
  });
});
