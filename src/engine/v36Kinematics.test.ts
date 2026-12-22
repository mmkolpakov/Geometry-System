/**
 * Behavioral & geometric regression tests for v33.22.0–v33.24.0 kinematic,
 * 4D Hopf batching, planetary pole alignment, diurnal-sky continuity,
 * liveSimBridge decoupling, and prominence loop batching invariants.
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  buildHopfFibrationFibers,
  writeHopfFibrationSegments,
} from "../domain/geometry4d";
import { getLiveSimFrame, setLiveSimFrame } from "../state/liveSimBridge";
import { useObservatoryStore } from "../state/observatoryStore";
import { ACT_MOTIFS } from "./audio/motifs";
import { createBatchedProminenceLoops } from "./prominenceBatch";
import { getPlanetPoleDirectionScene } from "./scenes/solar/solarConfig";

describe("v33.23.0–v33.24.0 behavioral & kinematic invariants", () => {
  it("writes zero-allocation Hopf fibration LineSegments matching buildHopfFibrationFibers exactly", () => {
    const angles = { xw: 0.42, yw: -0.31, zw: 0.19, xy: 0.55, yz: -0.22 };
    const lat = 4;
    const per = 8;
    const steps = 36;
    const scale = 0.92;

    const fibers = buildHopfFibrationFibers(angles, lat, per, steps, scale);
    const out = new Float32Array(lat * per * steps * 2 * 3);
    const written = writeHopfFibrationSegments(angles, out, lat, per, steps, scale);
    expect(written).toBe(out.length);

    let maxErr = 0;
    let ptr = 0;
    for (const fiber of fibers) {
      for (let s = 1; s < fiber.points.length; s++) {
        const a = fiber.points[s - 1];
        const b = fiber.points[s];
        maxErr = Math.max(
          maxErr,
          Math.abs(out[ptr++] - a[0]),
          Math.abs(out[ptr++] - a[1]),
          Math.abs(out[ptr++] - a[2]),
          Math.abs(out[ptr++] - b[0]),
          Math.abs(out[ptr++] - b[1]),
          Math.abs(out[ptr++] - b[2]),
        );
      }
    }
    expect(maxErr).toBeLessThan(1e-5);
  });

  it("computes unit J2000 planetary pole vectors with true retrograde Venus & Uranus", () => {
    const up = new THREE.Vector3(0, 1, 0);
    const cases: { id: string; expectedTiltDeg: number; tolDeg: number; retrograde: boolean }[] = [
      { id: "mercury", expectedTiltDeg: 0.03, tolDeg: 0.2, retrograde: false },
      { id: "venus", expectedTiltDeg: 177.36, tolDeg: 1.0, retrograde: true },
      { id: "earth", expectedTiltDeg: 23.44, tolDeg: 0.5, retrograde: false },
      { id: "mars", expectedTiltDeg: 26.0, tolDeg: 1.5, retrograde: false },
      { id: "jupiter", expectedTiltDeg: 3.13, tolDeg: 0.5, retrograde: false },
      { id: "saturn", expectedTiltDeg: 26.73, tolDeg: 0.5, retrograde: false },
      { id: "uranus", expectedTiltDeg: 97.77, tolDeg: 0.5, retrograde: true },
      { id: "neptune", expectedTiltDeg: 28.32, tolDeg: 0.5, retrograde: false },
    ];

    for (const c of cases) {
      const pole = getPlanetPoleDirectionScene(c.id);
      expect(pole.length()).toBeCloseTo(1.0, 5);
      const tiltDeg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(pole.dot(up), -1, 1)));
      expect(Math.abs(tiltDeg - c.expectedTiltDeg)).toBeLessThan(c.tolDeg);
      if (c.retrograde) {
        expect(pole.y).toBeLessThan(0);
      } else {
        expect(pole.y).toBeGreaterThan(0);
      }
    }
  });

  it("detects only discrete sky rotation jumps (>0.05 rev/frame) and never triggers during smooth diurnal drift", () => {
    let lastSkyRotations = Number.NaN;
    let jumpCount = 0;
    const stepFrame = (elapsedRotations: number) => {
      const jumped =
        Number.isFinite(lastSkyRotations) &&
        Math.abs(elapsedRotations - lastSkyRotations) > 0.05;
      lastSkyRotations = elapsedRotations;
      if (jumped) jumpCount++;
      return jumped;
    };

    for (let i = 0; i <= 100; i++) {
      expect(stepFrame(i * 0.004)).toBe(false);
    }
    expect(jumpCount).toBe(0);

    expect(stepFrame(0.75)).toBe(true);
    expect(jumpCount).toBe(1);
    expect(stepFrame(0.754)).toBe(false);
  });

  it("batches multi-loop solar prominences into a single merged Mesh with per-vertex aSeed attribute", () => {
    const obj = createBatchedProminenceLoops(5778, { value: 0 }, 6);
    expect(obj).toBeInstanceOf(THREE.Mesh);
    const mesh = obj as THREE.Mesh;
    const aSeed = mesh.geometry.getAttribute("aSeed");
    expect(aSeed).toBeDefined();
    expect(aSeed.count).toBe(mesh.geometry.getAttribute("position").count);
    const mat = mesh.material as THREE.ShaderMaterial;
    expect(mat.vertexShader).toContain("vSeed = aSeed;");
    expect(mat.fragmentShader).toContain("varying float vSeed;");
    mesh.geometry.dispose();
    mat.dispose();
  });

  it("decouples high-rate liveSimBridge frames cleanly from store fallback", () => {
    const fallback = useObservatoryStore.getState().sim;
    setLiveSimFrame(null);
    expect(getLiveSimFrame(fallback)).toBe(fallback);

    const synthetic = { ...fallback, time: fallback.time + 1.25 };
    setLiveSimFrame(synthetic);
    expect(getLiveSimFrame(fallback).time).toBeCloseTo(fallback.time + 1.25, 6);

    setLiveSimFrame(null);
    expect(getLiveSimFrame(fallback)).toBe(fallback);
  });

  it("maps bundled red-coast-elegy and bunker-requiem concert tracks into Acts 03 & 05", () => {
    expect(ACT_MOTIFS["surface-sky"].flavor).toBe("red-coast-elegy");
    expect(ACT_MOTIFS["dark-forest"].flavor).toBe("bunker-requiem");
  });
});
