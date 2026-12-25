import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { filterSagaActs, SAGA_SPATIAL_NODES } from "../ui/SagaMapOverlay";
import { OBSERVATORY_ACTS } from "../content/acts";
import { buildSmoothSpiralPath } from "../content/sagaAtlasData";
import { COMET_SPECS, earthMoonPositionAu, galileanMoonsAu, heliocentricKeplerPositionAu, MAJOR_KEPLER_MOONS, majorMoonUnitDirectionEcl, SYSTEM_DURATION, systemSnapshot } from "../domain/systems";
import { getActCameraPreset, SCENE_PROFILES_V1 } from "../data/sceneProfiles";
import { calabiYauQuinticPoint4D } from "../domain/sagaPhysics";
import { disposeObjectTree } from "./modelUtils";
import { writeHopfFibrationSegments } from "../domain/geometry4d";
import { PLANET_VISUALS } from "./scenes/solar/solarConfig";
import { DISPLAY_GRADE_SHADER } from "./shaders/post";

function ccw(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }): boolean {
  return (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
}

function segmentsIntersect(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }, d: { x: number; y: number }): boolean {
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

function heliocentricDistanceAu(id: string, epochYearsSinceJ2000: number): number {
  const spec = COMET_SPECS.find((c) => c.id === id)!;
  const p = heliocentricKeplerPositionAu(spec, epochYearsSinceJ2000);
  return Math.hypot(p.x, p.y, p.z);
}

describe("scene contracts", () => {
  it("disposes shared geometry and material exactly once", () => {
    const group = new THREE.Group();
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshBasicMaterial({ color: "#fff" });
    const geometryDispose = vi.spyOn(geometry, "dispose");
    const materialDispose = vi.spyOn(material, "dispose");
    group.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, material));
    disposeObjectTree(group);
    expect(geometryDispose).toHaveBeenCalledTimes(1);
    expect(materialDispose).toHaveBeenCalledTimes(1);
  });

  it("writes an optional Calabi-Yau scratch tuple identically to the returned point", () => {
    const fresh = calabiYauQuinticPoint4D(0.32, 0.74, 2, 4, 0.55, 0.22, 5);
    const out: [number, number, number, number] = [0, 0, 0, 0];
    expect(calabiYauQuinticPoint4D(0.32, 0.74, 2, 4, 0.55, 0.22, 5, out)).toBe(out);
    expect(out).toEqual(fresh);
  });

  it("propagates distinct solar ephemerides through the full 400-year span", () => {
    expect(SYSTEM_DURATION.solar).toBeGreaterThanOrEqual(420);
    const s2026 = systemSnapshot("solar", 26.952);
    const s2208 = systemSnapshot("solar", 208.5);
    const s2368 = systemSnapshot("solar", 368.5);
    const j2026 = s2026.bodies.find((b) => b.id === "jupiter")!.position;
    const j2208 = s2208.bodies.find((b) => b.id === "jupiter")!.position;
    const j2368 = s2368.bodies.find((b) => b.id === "jupiter")!.position;
    expect(Math.hypot(j2208.x - j2026.x, j2208.y - j2026.y)).toBeGreaterThan(0.5);
    expect(Math.hypot(j2368.x - j2208.x, j2368.y - j2208.y)).toBeGreaterThan(0.5);
  });

  it("keeps lunar and Galilean orbits bounded and applies nodal precession", () => {
    for (const year of [26.952, 208.5, 368.5]) {
      const moon = earthMoonPositionAu(year);
      expect(Math.hypot(moon.x, moon.y, moon.z)).toBeGreaterThan(0.0023);
      expect(Math.hypot(moon.x, moon.y, moon.z)).toBeLessThan(0.0029);
      const galilean = galileanMoonsAu(year);
      expect(Math.hypot(galilean.io.x, galilean.io.y, galilean.io.z)).toBeGreaterThan(0.002);
      expect(Math.hypot(galilean.callisto.x, galilean.callisto.y, galilean.callisto.z)).toBeGreaterThan(0.011);
    }
    const triton = MAJOR_KEPLER_MOONS.find((m) => m.id === "triton")!;
    expect(triton.raanRateDegPerYr).toBeCloseTo(-0.53, 2);
    expect(MAJOR_KEPLER_MOONS.find((m) => m.id === "iapetus")!.raanRateDegPerYr).toBeCloseTo(-0.11, 2);
    expect(MAJOR_KEPLER_MOONS.find((m) => m.id === "phobos")!.raanRateDegPerYr).toBeCloseTo(-158.8, 1);
    expect(MAJOR_KEPLER_MOONS.find((m) => m.id === "deimos")!.raanRateDegPerYr).toBeCloseTo(-6.58, 2);
    const periodsYr = (1000 * Math.abs(triton.periodDays)) / 365.25;
    const d0 = majorMoonUnitDirectionEcl(triton, 0);
    const d1 = majorMoonUnitDirectionEcl(triton, periodsYr);
    expect(Math.hypot(d1.x - d0.x, d1.y - d0.y, d1.z - d0.z)).toBeGreaterThan(0.08);
  });

  it("calibrates the three tracked comet perihelia", () => {
    expect(heliocentricDistanceAu("halley", 2026.95 - 2000)).toBeGreaterThan(30);
    expect(heliocentricDistanceAu("halley", 2061.43 - 2000)).toBeLessThan(0.7);
    expect(heliocentricDistanceAu("tsuchinshan", 2024.74 - 2000)).toBeLessThan(0.6);
    expect(heliocentricDistanceAu("tsuchinshan", 2026.95 - 2000)).toBeGreaterThan(5);
    expect(heliocentricDistanceAu("encke", 2027.11 - 2000)).toBeLessThan(0.6);
  });

  it("keeps canonical asset, camera, display-grade, saga atlas, and bloom contracts", () => {
    expect(PLANET_VISUALS.earth.texFile).toBe("earth.webp");
    expect(getActCameraPreset("droplet-qcd").near ?? 0).toBeGreaterThanOrEqual(0.12);
    expect(DISPLAY_GRADE_SHADER.fragmentShader).toContain("vibGain");
    expect(DISPLAY_GRADE_SHADER.fragmentShader).toContain("uVignette * r2");
    expect(SAGA_SPATIAL_NODES).toHaveLength(OBSERVATORY_ACTS.length);
    expect(filterSagaActs("R06", "en").map((a) => a.id)).toEqual(["photoid-time"]);
    let crossings = 0;
    for (let i = 0; i < SAGA_SPATIAL_NODES.length - 1; i++) {
      for (let j = i + 2; j < SAGA_SPATIAL_NODES.length - 1; j++) {
        if (segmentsIntersect(SAGA_SPATIAL_NODES[i], SAGA_SPATIAL_NODES[i + 1], SAGA_SPATIAL_NODES[j], SAGA_SPATIAL_NODES[j + 1])) crossings++;
      }
    }
    expect(crossings).toBe(0);
    for (let i = 0; i < SAGA_SPATIAL_NODES.length; i++) for (let j = i + 1; j < SAGA_SPATIAL_NODES.length; j++) {
      expect(Math.hypot(SAGA_SPATIAL_NODES[i].x - SAGA_SPATIAL_NODES[j].x, SAGA_SPATIAL_NODES[i].y - SAGA_SPATIAL_NODES[j].y)).toBeGreaterThanOrEqual(55);
    }
    expect(buildSmoothSpiralPath(SAGA_SPATIAL_NODES)).toMatch(/^M 280 176/);
    const env = SCENE_PROFILES_V1.acts["red-coast"].environment;
    expect(env.bloomThreshold ?? 0).toBeGreaterThanOrEqual(1.4);
    expect(env.bloomStrength ?? 1).toBeLessThanOrEqual(0.24);
  });

  it("keeps Hopf fibration segments bounded and smooth under arbitrary rotations", () => {
    const lat = 4, per = 8, steps = 96;
    const out = new Float32Array(lat * per * steps * 2 * 3);
    for (let k = 0; k < 6; k++) {
      const written = writeHopfFibrationSegments({ xw: 0.4 + k * 0.5, yw: 0.3 + k * 0.4, zw: 0.25 + k * 0.3, xy: 0.2, yz: 0.35 }, out, lat, per, steps, 0.92, 1.45);
      expect(written).toBe(out.length);
      let maxR = 0, maxSegLen = 0, maxTurn = 0;
      for (let f = 0; f < lat * per; f++) for (let s = 0; s < steps; s++) {
        const i = f * steps * 6 + s * 6;
        const ax = out[i + 3] - out[i], ay = out[i + 4] - out[i + 1], az = out[i + 5] - out[i + 2];
        const length = Math.hypot(ax, ay, az);
        maxR = Math.max(maxR, Math.hypot(out[i], out[i + 1], out[i + 2]));
        maxSegLen = Math.max(maxSegLen, length);
        if (s + 1 < steps) {
          const j = i + 6;
          const bx = out[j + 3] - out[j], by = out[j + 4] - out[j + 1], bz = out[j + 5] - out[j + 2];
          const nextLength = Math.hypot(bx, by, bz);
          if (length > 0.04 && nextLength > 0.04) maxTurn = Math.max(maxTurn, Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by + az * bz) / (length * nextLength)))) * 180 / Math.PI);
        }
      }
      expect(maxR).toBeGreaterThan(0.8);
      expect(maxR).toBeLessThan(2);
      expect(maxSegLen).toBeLessThan(0.24);
      expect(maxTurn).toBeLessThan(30);
    }
  });
});
