import { describe, expect, it } from "vitest";
import { ASTRO } from "./constants";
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

describe("Frontier 2026 domain models (v3.1 RK4 & exact QIT/GW)", () => {
  it("distinguishes LCDM / high-OmegaL acceleration from closed recollapse in 2nd-order Friedmann RK4", () => {
    const lcdm = integrateCosmology(COSMOLOGY_PRESETS.lcdm);
    const highLambda = integrateCosmology({
      omegaM: 0.14,
      omegaL: 0.86,
      w0: -1.0,
      wa: 0.0,
      h0KmSMpc: 67.4,
    });
    const desi = integrateCosmology(COSMOLOGY_PRESETS["desi-2026"]);
    const closed = integrateCosmology(COSMOLOGY_PRESETS["closed-recollapse"]);
    const pureMatterClosed = integrateCosmology({
      omegaM: 2.0,
      omegaL: 0.0,
      w0: -1.0,
      wa: 0.0,
      h0KmSMpc: 67.4,
    });

    expect(Math.abs(lcdm.omegaK)).toBeLessThan(1e-6);
    expect(lcdm.fate).toBe("accelerating");
    expect(highLambda.fate).toBe("accelerating"); // Previously mislabeled 'coasting'
    expect(desi.points.length).toBeGreaterThan(40);
    expect(closed.omegaK).toBeLessThan(0);
    expect(closed.fate).toBe("recollapsing");
    expect(pureMatterClosed.fate).toBe("recollapsing");

    // Analytical pure-matter closed turnaround time for OmegaM=2, H0=67.4 is +37.295 Gyr
    const peak = pureMatterClosed.points.reduce((best, p) =>
      p.a > best.a ? p : best,
    );
    expect(peak.tGyr).toBeGreaterThan(36.0);
    expect(peak.tGyr).toBeLessThan(38.6);
  });

  it("computes Sun-Jupiter ~5.2 kW GW luminosity and LVK BBH outside ISCO accurately", () => {
    const ship = GW_BENCHMARKS.find((b) => b.id === "starship-gravity")!;
    const jup = GW_BENCHMARKS.find((b) => b.id === "jupiter-orbit")!;
    const bbh = GW_BENCHMARKS.find((b) => b.id === "lvk-bbh")!;
    expect(ship.detectableBy).toBe("undetectable");
    expect(ship.strainH).toBeLessThan(1e-50);
    expect(jup.luminosityWatts).toBeGreaterThan(4000);
    expect(jup.luminosityWatts).toBeLessThan(6500);
    expect(bbh.detectableBy).toBe("lvk");
    expect(bbh.strainH).toBeGreaterThan(1e-22);
    expect(bbh.strainH).toBeLessThan(1e-19);
  });

  it("proves exact Quantum No-Communication invariance & CHSH violation across arbitrary Alice rotations", () => {
    for (const theta of [0, 0.4, Math.PI / 4, Math.PI / 2, 2.3, Math.PI]) {
      const res = verifyNoCommunication(theta, 0.3);
      expect(res.bobProbUp).toBeCloseTo(0.5, 12);
      expect(res.bobProbDown).toBeCloseTo(0.5, 12);
      expect(res.traceDistanceFromMaximallyMixed).toBeLessThan(1e-14);
      expect(res.chshMax).toBeCloseTo(2 * Math.SQRT2, 12);
      expect(res.correlationAtAngle).toBeCloseTo(-Math.cos(theta - 0.3), 12);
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
    const alphaCen = darkForestLatency(ASTRO.ALPHA_CEN_DISTANCE_LY, 25);
    const farStar = darkForestLatency(50, 25);
    expect(alphaCen.roundTripYears).toBeCloseTo(2 * ASTRO.ALPHA_CEN_DISTANCE_LY, 3);
    expect(farStar.roundTripYears).toBeCloseTo(100, 2);
    expect(farStar.cooperationCollapseIndex).toBeGreaterThan(
      alphaCen.cooperationCollapseIndex,
    );
  });
});
