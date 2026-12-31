import * as THREE from "three";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ASTRO } from "../domain/constants";
import {
  angularDiameterToPixels,
  computeTrueAngularDiameterRad,
} from "../domain/opticalScale";
import { systemSnapshot } from "../domain/systems";
import { makeTestContext } from "./sceneTestContext";
import { SolarPlanetBuilder } from "./scenes/solar/SolarPlanetBuilder";

const PBT_RUNS = 250;
const PBT_SEED = 31052026;

function makeBuilder(): SolarPlanetBuilder {
  const ctx = makeTestContext();
  const tex = new THREE.Texture();
  Object.assign(ctx.assets, {
    earthCloudsTex: tex, earthCityLightsTex: tex, saturnRingTex: tex,
    mercuryTex: tex, uranusTex: tex, gasBandBumpTex: tex,
  });
  return new SolarPlanetBuilder(new THREE.Group(), ctx, new Map());
}

const positiveRadius = fc.double({ min: 1, max: 1e6, noNaN: true, noDefaultInfinity: true });
const positiveDistance = fc.double({ min: 1e7, max: 1e12, noNaN: true, noDefaultInfinity: true });

describe("rigid solar scale property oracles", () => {
  it("keeps real SolarPlanetBuilder geometry rigid through camera and selection changes", () => {
    const builder = makeBuilder();
    const years = ASTRO.SOLAR_DEFAULT_YEARS;
    builder.updatePositions(systemSnapshot("solar", years).bodies, years, false, 12);
    const bodyIds = ["earth", "mars", "jupiter", "pluto", "iss"] as const;
    const cameraArb = fc.record({
      selected: fc.constantFrom(...bodyIds),
      x: fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
      y: fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
      z: fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
    });
    const originalPositions = new Map([...builder.planetRoots].map(([id, root]) => [id, root.position.clone()]));
    const originalRadii = new Map([...builder.planetSurfaces].map(([id, surface]) => [id, surface.scale.x]));

    fc.assert(fc.property(fc.array(cameraArb, { minLength: 1, maxLength: 20 }), (states) => {
      for (const state of states) {
        builder.updateOpticalScaling(new THREE.Vector3(state.x, state.y, state.z), state.selected, null, false);
        for (const [id, root] of builder.planetRoots) {
          expect(root.scale.toArray()).toEqual([1, 1, 1]);
          expect(root.position.toArray()).toEqual(originalPositions.get(id)!.toArray());
        }
        for (const [id, surface] of builder.planetSurfaces) {
          expect(surface.scale.x).toBe(originalRadii.get(id));
        }
      }
    }), { numRuns: PBT_RUNS, seed: PBT_SEED });
  });

  it("preserves angular diameter under homogeneous degree-zero scaling", () => {
    fc.assert(fc.property(positiveRadius, positiveDistance, fc.double({ min: 1, max: 1e6, noNaN: true }), (radius, distance, scale) => {
      expect(computeTrueAngularDiameterRad(radius * scale, distance * scale))
        .toBeCloseTo(computeTrueAngularDiameterRad(radius, distance), 11);
    }), { numRuns: PBT_RUNS, seed: PBT_SEED });
  });

  it("is monotone in radius and distance for exact sphere optics", () => {
    fc.assert(fc.property(positiveRadius, positiveDistance, fc.double({ min: 1e-6, max: 1e6, noNaN: true }), fc.double({ min: 1e-6, max: 1e6, noNaN: true }), (radius, distance, radiusDelta, distanceDelta) => {
      const base = computeTrueAngularDiameterRad(radius, distance);
      expect(computeTrueAngularDiameterRad(radius + radiusDelta, distance)).toBeGreaterThanOrEqual(base);
      expect(computeTrueAngularDiameterRad(radius, distance + distanceDelta)).toBeLessThanOrEqual(base);
    }), { numRuns: PBT_RUNS, seed: PBT_SEED });
  });

  it("satisfies the exact inverse sphere relation", () => {
    fc.assert(fc.property(positiveRadius, positiveDistance, (radius, distance) => {
      const ratio = Math.min(1, radius / distance);
      const theta = computeTrueAngularDiameterRad(radius, distance);
      expect(Math.sin(theta / 2)).toBeCloseTo(ratio, 12);
      if (ratio < 1) {
        expect(Math.tan(theta / 2)).toBeCloseTo(ratio / Math.sqrt(1 - ratio * ratio), 12);
      }
    }), { numRuns: PBT_RUNS, seed: PBT_SEED });
  });

  it("returns zero for invalid optics inputs", () => {
    const invalid = [Number.NaN, Number.POSITIVE_INFINITY, 0, -1];
    for (const value of invalid) {
      expect(computeTrueAngularDiameterRad(value, 1000)).toBe(0);
      expect(computeTrueAngularDiameterRad(1000, value)).toBe(0);
      expect(angularDiameterToPixels(value)).toBe(0);
      expect(angularDiameterToPixels(0, value, 1080)).toBe(0);
      expect(angularDiameterToPixels(0.1, 44, value)).toBe(0);
    }
  });

  it("scales projected pixels linearly with viewport height", () => {
    fc.assert(fc.property(fc.double({ min: 0.001, max: 1, noNaN: true }), fc.double({ min: 10, max: 120, noNaN: true }), fc.double({ min: 100, max: 4000, noNaN: true }), (angle, fov, height) => {
      expect(angularDiameterToPixels(angle, fov, height * 2)).toBeCloseTo(angularDiameterToPixels(angle, fov, height) * 2, 10);
    }), { numRuns: PBT_RUNS, seed: PBT_SEED });
  });

  it("calibrates a FOV-sized angular diameter to viewport height and decreases with FOV", () => {
    fc.assert(fc.property(fc.double({ min: 10, max: 120, noNaN: true }), fc.double({ min: 100, max: 4000, noNaN: true }), (fov, height) => {
      expect(angularDiameterToPixels(fov * Math.PI / 180, fov, height)).toBeCloseTo(height, 10);
      const narrow = angularDiameterToPixels(0.2, fov, height);
      const wide = angularDiameterToPixels(0.2, fov + 1, height);
      expect(wide).toBeLessThan(narrow);
    }), { numRuns: PBT_RUNS, seed: PBT_SEED });
  });
});
