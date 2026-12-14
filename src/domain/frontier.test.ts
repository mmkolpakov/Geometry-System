import { describe, expect, it } from "vitest";
import {
  COSMOLOGY_PRESETS,
  GW_BENCHMARKS,
  darkForestLatency,
  hypersphereSliceRadius,
  integrateCosmology,
  project4Dto3D,
  rotate4D,
  verifyNoCommunication,
} from "./frontier";

describe("Frontier 2026 domain models", () => {
  it("distinguishes LCDM acceleration from closed recollapse in Friedmann integration", () => {
    const lcdm = integrateCosmology(COSMOLOGY_PRESETS.lcdm);
    const desi = integrateCosmology(COSMOLOGY_PRESETS["desi-2026"]);
    const closed = integrateCosmology(COSMOLOGY_PRESETS["closed-recollapse"]);

    expect(Math.abs(lcdm.omegaK)).toBeLessThan(1e-6);
    expect(lcdm.fate).toBe("accelerating");
    expect(desi.points.length).toBeGreaterThan(40);
    expect(closed.omegaK).toBeLessThan(0);
    expect(closed.fate).toBe("recollapsing");
  });

  it("ranks gravitational-wave strain orders of magnitude accurately between ship and LVK BBH", () => {
    const ship = GW_BENCHMARKS.find((b) => b.id === "starship-gravity")!;
    const bbh = GW_BENCHMARKS.find((b) => b.id === "lvk-bbh")!;
    expect(ship.detectableBy).toBe("undetectable");
    expect(ship.strainH).toBeLessThan(1e-50);
    expect(bbh.detectableBy).toBe("lvk");
    expect(bbh.strainH).toBeGreaterThan(1e-22);
    expect(bbh.strainH).toBeLessThan(1e-19);
  });

  it("proves exact Quantum No-Communication invariance across arbitrary Alice rotations", () => {
    for (const theta of [0, 0.4, Math.PI / 4, Math.PI / 2, 2.3, Math.PI]) {
      const res = verifyNoCommunication(theta, 0.3);
      expect(res.bobProbUp).toBeCloseTo(0.5, 12);
      expect(res.bobProbDown).toBeCloseTo(0.5, 12);
      expect(res.traceDistanceFromMaximallyMixed).toBeLessThan(1e-14);
      expect(res.chshMax).toBeCloseTo(2 * Math.SQRT2, 12);
    }
  });

  it("preserves 4D Euclidean norm under 4D rotations and slices 4-spheres accurately", () => {
    const v: [number, number, number, number] = [1, -0.5, 0.7, 0.3];
    const r = rotate4D(v, 0.7, -1.1, 0.4);
    const norm0 = Math.hypot(...v);
    const norm1 = Math.hypot(...r);
    expect(norm1).toBeCloseTo(norm0, 12);
    const p = project4Dto3D(r);
    expect(p.every(Number.isFinite)).toBe(true);
    expect(hypersphereSliceRadius(1, 0)).toBeCloseTo(1, 12);
    expect(hypersphereSliceRadius(1, 0.6)).toBeCloseTo(0.8, 12);
    expect(hypersphereSliceRadius(1, 1.2)).toBe(0);
  });

  it("computes relativistic round-trip latency and cooperation collapse index", () => {
    const alphaCen = darkForestLatency(4.37, 25);
    const farStar = darkForestLatency(50, 25);
    expect(alphaCen.roundTripYears).toBeCloseTo(8.74, 2);
    expect(farStar.roundTripYears).toBeCloseTo(100, 2);
    expect(farStar.cooperationCollapseIndex).toBeGreaterThan(
      alphaCen.cooperationCollapseIndex,
    );
  });
});
