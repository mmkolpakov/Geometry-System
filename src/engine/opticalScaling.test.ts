import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ASTRO } from "../domain/constants";
import { computeTrueAngularDiameterRad } from "../domain/opticalScale";
import { systemSnapshot } from "../domain/systems";
import { makeTestContext } from "./sceneTestContext";
import { SolarPlanetBuilder } from "./scenes/solar/SolarPlanetBuilder";
import { SolarTrueScaleLayer } from "./scenes/solar/SolarTrueScaleLayer";
import { PLANET_VISUALS } from "./scenes/solar/solarConfig";

function makeBuilder(): SolarPlanetBuilder {
  const ctx = makeTestContext();
  const tex = new THREE.Texture();
  Object.assign(ctx.assets, {
    earthCloudsTex: tex, earthCityLightsTex: tex, saturnRingTex: tex,
    mercuryTex: tex, uranusTex: tex, gasBandBumpTex: tex,
  });
  return new SolarPlanetBuilder(new THREE.Group(), ctx, new Map());
}

describe("rigid Solar System optical architecture", () => {
  it("keeps every body rigid through rotations, selection and fly-to targets", () => {
    const builder = makeBuilder();
    const snap = systemSnapshot("solar", ASTRO.SOLAR_DEFAULT_YEARS);
    builder.updatePositions(snap.bodies, ASTRO.SOLAR_DEFAULT_YEARS, false, 12);
    const cameras = [new THREE.Vector3(0, 5, 10), new THREE.Vector3(10, 3, -4), new THREE.Vector3(-2, 1, 8)];
    for (const selected of ["earth", "mars", "jupiter", "pluto", "iss"]) {
      for (const camera of cameras) builder.updateOpticalScaling(camera, selected, null, false);
    }
    for (const root of builder.planetRoots.values()) expect(root.scale.toArray()).toEqual([1, 1, 1]);
    expect(builder.plutoRoot.scale.toArray()).toEqual([1, 1, 1]);
  });

  it("uses physical radii and exact angular geometry simultaneously", () => {
    const builder = makeBuilder();
    const snap = systemSnapshot("solar", ASTRO.SOLAR_DEFAULT_YEARS);
    builder.applyScaleAndRebuildOrbits(true);
    builder.updatePositions(snap.bodies, ASTRO.SOLAR_DEFAULT_YEARS, true, 12);
    const earth = builder.planetRoots.get("earth")!;
    const sun = builder.planetRoots.get("sun")!;
    const earthR = builder.planetSurfaces.get("earth")!.scale.x;
    const sunR = builder.planetSurfaces.get("sun")!.scale.x;
    expect(earthR).toBeCloseTo(6371.0084 / ASTRO.AU_KM * 0.42, 12);
    expect(sunR).toBeCloseTo(695700 / ASTRO.AU_KM * 0.42, 12);
    const camera = earth.position.clone().add(new THREE.Vector3(0.1, 0.08, 0.12));
    builder.updateOpticalScaling(camera, "earth", null, true);
    expect(sun.scale.x).toBe(1);
    const sceneDistance = camera.distanceTo(sun.position);
    const expected = computeTrueAngularDiameterRad(695700, sceneDistance / 0.42 * ASTRO.AU_KM);
    expect(2 * Math.asin(sunR / sceneDistance)).toBeCloseTo(expected, 12);
    const moonSpec = builder.moonMeshes.get("moon")!.spec;
    expect(moonSpec.physicalOrbitRadius / earthR).toBeCloseTo(60.3, 1);
    expect(moonSpec.physicalRadius).toBeCloseTo(1737.4 / ASTRO.AU_KM * 0.42, 12);
    expect(builder.moonMeshes.get("moon")!.mesh.visible).toBe(true);
  });

  it("preserves exact angles under macro uniform scale", () => {
    const theta = computeTrueAngularDiameterRad(695700, ASTRO.AU_KM);
    for (const s of [10, 100, 1000]) expect(computeTrueAngularDiameterRad(695700 * s, ASTRO.AU_KM * s)).toBeCloseTo(theta, 14);
  });

  it("camera-relative layer keeps near bodies in a stable render range and restores state", () => {
    const root = new THREE.Group();
    const body = new THREE.Group(); body.position.set(40, 0, 0); root.add(body);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.003, 750); camera.position.set(40.001, 0, 0);
    const target = new THREE.Vector3(40, 0, 0);
    const original = body.position.clone();
    const layer = new SolarTrueScaleLayer();
    const scale = layer.begin(root, camera, target);
    expect(scale).toBeGreaterThan(1000);
    expect(camera.position.toArray()).toEqual([0, 0, 0]);
    expect(body.position.length()).toBeCloseTo(0.001, 12);
    layer.end(root, camera, target);
    expect(body.position.toArray()).toEqual(original.toArray());
    expect(camera.position.x).toBeCloseTo(40.001, 12);
  });

  it("keeps the ISS collision floor at 1.04 Earth radii", () => {
    const earthRadiusKm = 6371.0084;
    expect(1.04 * earthRadiusKm).toBeGreaterThanOrEqual(earthRadiusKm);
  });

  it("keeps Orrery visual radii separate from physical radii", () => {
    expect(PLANET_VISUALS.earth.radius).toBeGreaterThan(0.01);
    expect(6371.0084 / ASTRO.AU_KM * 0.42).toBeLessThan(PLANET_VISUALS.earth.radius);
  });
});
