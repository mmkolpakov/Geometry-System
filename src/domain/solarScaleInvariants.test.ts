import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ASTRO } from "./constants";
import { systemSnapshot } from "./systems";
import { shiftToCameraOrigin } from "./floatingOrigin";
import { makeTestContext } from "../engine/sceneTestContext";
import { SolarPlanetBuilder } from "../engine/scenes/solar/SolarPlanetBuilder";
import {
  clampPlanetCollisionDistance,
  planetCollisionFloorMultiplier,
} from "../engine/scenes/solar/SolarCameraAndFocusController";

function makeBuilder(): SolarPlanetBuilder {
  const ctx = makeTestContext();
  const tex = new THREE.Texture();
  Object.assign(ctx.assets, {
    earthCloudsTex: tex, earthCityLightsTex: tex, saturnRingTex: tex,
    mercuryTex: tex, uranusTex: tex, gasBandBumpTex: tex,
  });
  return new SolarPlanetBuilder(new THREE.Group(), ctx, new Map());
}

describe("rigid solar scale invariants", () => {
  it("keeps real SolarPlanetBuilder geometry rigid while camera and selection change", () => {
    const builder = makeBuilder();
    const snap = systemSnapshot("solar", ASTRO.SOLAR_DEFAULT_YEARS);
    builder.updatePositions(snap.bodies, ASTRO.SOLAR_DEFAULT_YEARS, false, 12);
    const initial = new Map([...builder.planetRoots].map(([id, root]) => [id, root.position.clone()]));
    for (const selected of ["earth", "mars", "iss", "pluto"]) {
      builder.updateOpticalScaling(new THREE.Vector3(12, 3, -8), selected, null, false);
      for (const [id, root] of builder.planetRoots) {
        expect(root.scale.toArray()).toEqual([1, 1, 1]);
        expect(root.position.toArray()).toEqual(initial.get(id)!.toArray());
      }
    }
  });

  it("preserves ten metre relative precision at the real Pluto scene position", () => {
    const builder = makeBuilder();
    const snap = systemSnapshot("solar", ASTRO.SOLAR_DEFAULT_YEARS);
    builder.applyScaleAndRebuildOrbits(true);
    builder.updatePositions(snap.bodies, ASTRO.SOLAR_DEFAULT_YEARS, true, 12);
    const pluto = builder.plutoRoot.position;
    const tenMetres = 0.01 / ASTRO.AU_KM * 0.42;
    const camera: [number, number, number] = [pluto.x, pluto.y, pluto.z];
    const body: [number, number, number] = [pluto.x + tenMetres, pluto.y - tenMetres, pluto.z + tenMetres];
    const local = shiftToCameraOrigin(body, camera);
    expect(Math.abs(local[0] - tenMetres)).toBeLessThan(1e-15);
    expect(Math.abs(local[1] + tenMetres)).toBeLessThan(1e-15);
    expect(Math.abs(local[2] - tenMetres)).toBeLessThan(1e-15);
  });

  it("enforces the ISS collision floor", () => {
    const builder = makeBuilder();
    builder.applyScaleAndRebuildOrbits(true);
    const earthRadius = builder.planetSurfaces.get("earth")!.scale.x;
    const multiplier = planetCollisionFloorMultiplier(true, "iss", "earth");
    const floor = clampPlanetCollisionDistance(0, earthRadius, multiplier);
    expect(multiplier).toBeGreaterThanOrEqual(1.04);
    expect(floor).toBeGreaterThan(earthRadius);
    expect(floor / earthRadius).toBeCloseTo(1.04, 12);
  });
});
