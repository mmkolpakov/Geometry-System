import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ASTRO } from "../domain/constants";
import { computeTrueAngularDiameterRad } from "../domain/opticalScale";
import { systemSnapshot } from "../domain/systems";
import { makeTestContext } from "./sceneTestContext";
import { SolarPlanetBuilder } from "./scenes/solar/SolarPlanetBuilder";
import { SolarTrueScaleLayer } from "./scenes/solar/SolarTrueScaleLayer";
import { PLANET_VISUALS } from "./scenes/solar/solarConfig";
import { LabelProjection } from "./sceneLabels";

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

  it("restores every render-only field for scale one and scaled passes", () => {
    const root = new THREE.Group();
    const body = new THREE.Group();
    body.position.set(5, -2, 1);
    body.frustumCulled = true;
    root.add(body);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
    camera.position.set(0, 0, 0);
    camera.quaternion.setFromEuler(new THREE.Euler(0.2, -0.3, 0.1));
    const target = new THREE.Vector3(0.5, 0.25, -0.75);
    const originalPosition = body.position.clone();
    const originalRootScale = root.scale.clone();
    const originalCameraPosition = camera.position.clone();
    const originalCameraQuaternion = camera.quaternion.clone();
    const originalTarget = target.clone();
    const originalNear = camera.near;
    const originalFar = camera.far;
    const layer = new SolarTrueScaleLayer();
    for (const cameraX of [0, 4.999]) {
      camera.position.set(cameraX, 0, 0);
      const savedPosition = camera.position.clone();
      const savedQuaternion = camera.quaternion.clone();
      const savedTarget = target.clone();
      const savedNear = camera.near;
      const savedFar = camera.far;
      const scale = layer.begin(root, camera, target);
      expect(scale).not.toBeNull();
      expect(cameraX === 4.999 ? scale! : 1).toBeGreaterThanOrEqual(1);
      if (cameraX === 4.999) expect(scale!).toBeGreaterThan(1);
      layer.end(root, camera, target);
      expect(body.position.toArray()).toEqual(originalPosition.toArray());
      expect(root.scale.toArray()).toEqual(originalRootScale.toArray());
      expect(camera.position.toArray()).toEqual(savedPosition.toArray());
      expect(camera.quaternion.toArray()).toEqual(savedQuaternion.toArray());
      expect(target.toArray()).toEqual(savedTarget.toArray());
      expect(camera.near).toBe(savedNear);
      expect(camera.far).toBe(savedFar);
      expect(body.frustumCulled).toBe(true);
    }
    camera.position.copy(originalCameraPosition);
    camera.quaternion.copy(originalCameraQuaternion);
    target.copy(originalTarget);
    expect(camera.near).toBe(originalNear);
    expect(camera.far).toBe(originalFar);
  });

  it("rebases Sun, Moon and Jupiter label anchors idempotently", () => {
    const projection = new LabelProjection();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
    camera.position.set(0, 0, 0);
    const view = { viewportW: 1000, viewportH: 1000 };
    const points = [new THREE.Vector3(-0.1, 0, -1), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0.1, 0, -1)];
    projection.beginFrame();
    const labels = points.map((point, i) => {
      const p = projection.project(point, camera, view);
      return { id: String(i), text: String(i), x: p.x, y: p.y, visible: p.visible };
    });
    projection.transformWorldAnchors((point) => point.multiplyScalar(2));
    projection.sync(labels, camera, view);
    const once = labels.map((label) => [label.x, label.y, label.visible]);
    projection.transformWorldAnchors((point) => point.multiplyScalar(2));
    projection.sync(labels, camera, view);
    expect(labels.map((label) => [label.x, label.y, label.visible])).toEqual(once);
  });

  it("preserves simultaneous Sun, Moon and Jupiter angular diameters through RTE", () => {
    const root = new THREE.Group();
    const entries = [
      ["sun", 1, 695700 / ASTRO.AU_KM * 0.42],
      ["moon", 2, 1737.4 / ASTRO.AU_KM * 0.42],
      ["jupiter", 3, 69911 / ASTRO.AU_KM * 0.42],
    ] as const;
    const meshes = entries.map(([, distance, radius]) => {
      const body = new THREE.Group();
      body.position.set(distance, 0, 0);
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial());
      sphere.scale.setScalar(radius);
      body.add(sphere);
      root.add(body);
      return { body, sphere, expected: 2 * Math.asin(radius / distance) };
    });
    const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
    const target = new THREE.Vector3();
    const layer = new SolarTrueScaleLayer();
    expect(layer.begin(root, camera, target)).toBeGreaterThan(1);
    for (const item of meshes) {
      item.body.updateWorldMatrix(true, true);
      const distance = item.body.getWorldPosition(new THREE.Vector3()).distanceTo(camera.position);
      const radius = item.sphere.getWorldScale(new THREE.Vector3()).x;
      expect(2 * Math.asin(radius / distance)).toBeCloseTo(item.expected, 12);
    }
    layer.end(root, camera, target);
  });

  it("keeps scaled near below a Deimos clearance at the 1.04R floor", () => {
    const radius = 6.2 / ASTRO.AU_KM * 0.42;
    const root = new THREE.Group();
    const deimos = new THREE.Group();
    deimos.position.x = radius * 1.04;
    deimos.add(new THREE.Mesh(new THREE.SphereGeometry(radius), new THREE.MeshBasicMaterial()));
    root.add(deimos);
    const camera = new THREE.PerspectiveCamera(40, 1, radius * 0.02, 100);
    const layer = new SolarTrueScaleLayer();
    const scale = layer.begin(root, camera, new THREE.Vector3());
    expect(scale).toBe(100_000);
    expect(camera.near).toBeLessThan((radius * 0.04) * scale!);
    layer.end(root, camera, new THREE.Vector3());
  });

  it("keeps Orrery visual radii separate from physical radii", () => {
    expect(PLANET_VISUALS.earth.radius).toBeGreaterThan(0.01);
    expect(6371.0084 / ASTRO.AU_KM * 0.42).toBeLessThan(PLANET_VISUALS.earth.radius);
  });
});
