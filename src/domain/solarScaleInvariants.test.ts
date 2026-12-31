import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ASTRO } from "./constants";
import { systemSnapshot } from "./systems";
import { shiftToCameraOrigin } from "./floatingOrigin";
import { makeTestContext } from "../engine/sceneTestContext";
import { SolarPlanetBuilder } from "../engine/scenes/solar/SolarPlanetBuilder";
import {
  SolarCameraAndFocusController,
  type SolarCameraHost,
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
    expect(Math.fround(body[0]) - Math.fround(camera[0])).toBe(0);
    const local = shiftToCameraOrigin(body, camera);
    const tolerance = (coordinate: number) => Math.max(3 * Number.EPSILON * Math.abs(coordinate), 3e-12);
    expect(Math.abs(local[0] - tenMetres)).toBeLessThan(tolerance(camera[0]));
    expect(Math.abs(local[1] + tenMetres)).toBeLessThan(tolerance(camera[1]));
    expect(Math.abs(local[2] - tenMetres)).toBeLessThan(tolerance(camera[2]));
  });

  it("enforces the ISS collision floor through SolarCameraAndFocusController", () => {
    const builder = makeBuilder();
    builder.applyScaleAndRebuildOrbits(true);
    const snap = systemSnapshot("solar", ASTRO.SOLAR_DEFAULT_YEARS);
    builder.updatePositions(snap.bodies, ASTRO.SOLAR_DEFAULT_YEARS, true, 12);
    const earthRadius = builder.planetSurfaces.get("earth")!.scale.x;
    const controller = new SolarCameraAndFocusController({
      planets: builder,
      isCanonicalSolar: () => true,
    } as unknown as SolarCameraHost);
    const camera = new THREE.PerspectiveCamera(38, 1, earthRadius * 0.12, 750);
    const earthPosition = builder.planetRoots.get("earth")!.getWorldPosition(new THREE.Vector3());
    camera.position.copy(earthPosition).add(new THREE.Vector3(earthRadius * 0.5, 0, 0));
    controller.clampCameraPose(camera, new THREE.Vector3(), { solarPhysicalScale: true, selectedSolarBody: "iss" } as never);
    const earthDistance = camera.position.distanceTo(earthPosition);
    expect(earthDistance / earthRadius).toBeCloseTo(1.04, 12);
    expect(camera.near).toBeLessThan(earthDistance - earthRadius);
  });

  it("keeps near-plane clearances positive at 1.24 Earth radii and lunar surface", () => {
    const builder = makeBuilder();
    builder.applyScaleAndRebuildOrbits(true);
    const snap = systemSnapshot("solar", ASTRO.SOLAR_DEFAULT_YEARS);
    builder.updatePositions(snap.bodies, ASTRO.SOLAR_DEFAULT_YEARS, true, 12);
    const controller = new SolarCameraAndFocusController({
      planets: builder,
      isCanonicalSolar: () => true,
    } as unknown as SolarCameraHost);
    const earthRadius = builder.planetSurfaces.get("earth")!.scale.x;
    const earthCamera = new THREE.PerspectiveCamera(38, 1, earthRadius * 0.12, 750);
    const earthPosition = builder.planetRoots.get("earth")!.getWorldPosition(new THREE.Vector3());
    earthCamera.position.copy(earthPosition).add(new THREE.Vector3(earthRadius * 1.24, 0, 0));
    controller.clampCameraPose(earthCamera, new THREE.Vector3(), { solarPhysicalScale: true, selectedSolarBody: "earth" } as never);
    expect(earthCamera.near).toBeLessThan(earthCamera.position.distanceTo(earthPosition) - earthRadius);

    const moon = builder.moonMeshes.get("moon")!.mesh;
    moon.updateWorldMatrix(true, false);
    const moonPosition = moon.getWorldPosition(new THREE.Vector3());
    const moonRadius = moon.getWorldScale(new THREE.Vector3()).x;
    const moonCamera = new THREE.PerspectiveCamera(38, 1, moonRadius * 0.12, 750);
    moonCamera.position.copy(moonPosition).add(new THREE.Vector3(moonRadius * 1.24, 0, 0));
    controller.clampCameraPose(moonCamera, moonPosition.clone(), { solarPhysicalScale: true, selectedSolarBody: "moon" } as never);
    expect(moonCamera.position.distanceTo(moonPosition)).toBeGreaterThan(moonRadius);
    expect(moonCamera.near).toBeLessThan(moonCamera.position.distanceTo(moonPosition) - moonRadius);
  });
});
