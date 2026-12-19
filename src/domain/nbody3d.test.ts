import { describe, expect, it } from "vitest";
import {
  computeMontgomeryShapePoint,
  computeSurfaceSky,
  createTriplePreset,
  diagnostics3D,
  presetDaysPerSimUnit,
  presetModelAuPerUnit,
  presetSofteningSq,
  rmsSeparation3D,
  runStoneLeighEnsemble,
  stepBodies3D,
  TRISOLARIS_BASE_DAY_SEC,
  TRISOLARIS_SPIN_RAD_PER_UNIT,
  type Body3D,
  type TriplePresetId,
} from "./nbody3d";
import { kelvinToHex, kelvinToLinearRgb, kelvinToRgb } from "./blackbody";

describe("3D N-body symplectic physics & Stone-Leigh statistics (v7.0)", () => {
  it("keeps ZERO star-star or planet-star clipping across all 9 presets over 9100 steps", () => {
    const presets: TriplePresetId[] = [
      "chaotic",
      "alpha-centauri",
      "figure-eight",
      "lagrange",
      "butterfly",
      "broucke-a2",
      "broucke-rosette",
      "kozai-lidov",
      "piano-trio-3d",
    ];
    for (const preset of presets) {
      const bodies = createTriplePreset(preset);
      const soft = presetSofteningSq(preset);
      const d0 = diagnostics3D(bodies, soft);

      for (let s = 0; s < 9100; s++) {
        stepBodies3D(bodies, 0.022, "yoshida4", 4, soft);
        const d = diagnostics3D(bodies, soft);
        expect(d.minStarClearance, `${preset} star clip at step ${s}`).toBeGreaterThan(0.05);

        const planet = bodies[3];
        for (let i = 0; i < 3; i++) {
          const star = bodies[i];
          const sep = Math.hypot(
            planet.pos[0] - star.pos[0],
            planet.pos[1] - star.pos[1],
            planet.pos[2] - star.pos[2],
          );
          expect(
            sep - (planet.visualRadius + star.visualRadius),
            `${preset} planet-star clip at step ${s}`,
          ).toBeGreaterThan(0.05);
          const starR = Math.hypot(star.pos[0], star.pos[1], star.pos[2]);
          expect(starR, `${preset} star escaped at step ${s}`).toBeLessThan(15.0);
        }
        const planetR = Math.hypot(planet.pos[0], planet.pos[1], planet.pos[2]);
        expect(planetR, `${preset} planet escaped at step ${s}`).toBeLessThan(16.0);
      }

      const dEnd = diagnostics3D(bodies, soft);
      const relE = Math.abs(dEnd.energy - d0.energy) / Math.max(1e-9, Math.abs(d0.energy));
      expect(relE, `${preset} energy drift`).toBeLessThan(1e-4);
    }
  }, 15_000);

  it("preserves exact Yoshida-4 time reversibility forward + backward", () => {
    const bodies = createTriplePreset("chaotic");
    const snap0 = bodies.map((b) => [...b.pos]);
    const soft = presetSofteningSq("chaotic");
    for (let i = 0; i < 200; i++) stepBodies3D(bodies, 0.022, "yoshida4", 4, soft);
    for (let i = 0; i < 200; i++) stepBodies3D(bodies, -0.022, "yoshida4", 4, soft);

    let maxErr = 0;
    for (let i = 0; i < bodies.length; i++) {
      maxErr = Math.max(
        maxErr,
        Math.hypot(
          bodies[i].pos[0] - snap0[i][0],
          bodies[i].pos[1] - snap0[i][1],
          bodies[i].pos[2] - snap0[i][2],
        ),
      );
    }
    expect(maxErr).toBeLessThan(1e-11);
  });

  it("shows equal-cost Yoshida-4 (4 substeps) outperforms RK4 (3 substeps) in long-term energy conservation", () => {
    const yBodies = createTriplePreset("chaotic");
    const rBodies = createTriplePreset("chaotic");
    const soft = presetSofteningSq("chaotic");
    const e0 = diagnostics3D(yBodies, soft).energy;
    for (let i = 0; i < 2400; i++) {
      stepBodies3D(yBodies, 0.05, "yoshida4", 4, soft);
      stepBodies3D(rBodies, 0.05, "rk4", 3, soft);
    }
    const driftY = Math.abs((diagnostics3D(yBodies, soft).energy - e0) / e0);
    const driftR = Math.abs((diagnostics3D(rBodies, soft).energy - e0) / e0);
    expect(driftY).toBeLessThan(driftR);
  });

  it("demonstrates rapid chaotic divergence from tiny velocity perturbation", () => {
    const a = createTriplePreset("chaotic", 0);
    const b = createTriplePreset("chaotic", 1e-4);
    const soft = presetSofteningSq("chaotic");
    const d0 = rmsSeparation3D(a, b);
    expect(d0).toBeLessThan(1e-10);
    for (let i = 0; i < 1000; i++) {
      stepBodies3D(a, 0.03, "yoshida4", 4, soft);
      stepBodies3D(b, 0.03, "yoshida4", 4, soft);
    }
    const d1 = rmsSeparation3D(a, b);
    expect(d1).toBeGreaterThan(2e-3);
  });

  it("computes exact Stefan-Boltzmann T_eq (254.58 K at A=0.3, F=1) and smooth continuous sky motion", () => {
    const singleSun = [
      {
        id: "s0",
        kind: "star" as const,
        mass: 1,
        luminosity: 1,
        tempK: 5778,
        visualRadius: 0.1,
        pos: [1, 0, 0] as [number, number, number],
        vel: [0, 0, 0] as [number, number, number],
      },
      {
        id: "planet",
        kind: "planet" as const,
        mass: 0,
        luminosity: 0,
        tempK: 255,
        visualRadius: 0.05,
        pos: [0, 0, 0] as [number, number, number],
        vel: [0, 0, 0] as [number, number, number],
      },
    ];
    const eqCheck = computeSurfaceSky(singleSun, 0, 0.3, 1.0);
    expect(eqCheck.totalFluxSolar).toBeCloseTo(1.0, 6);
    expect(eqCheck.equilibriumTempK).toBeCloseTo(254.58, 1);

    const bodies = createTriplePreset("chaotic");
    const soft = presetSofteningSq("chaotic");
    const au = presetModelAuPerUnit("chaotic");
    let prev = computeSurfaceSky(bodies, 0, 0.3, au);
    let t = 0;
    for (let s = 0; s < 300; s++) {
      stepBodies3D(bodies, 0.022, "yoshida4", 4, soft);
      t += 0.022;
      const cur = computeSurfaceSky(bodies, t, 0.3, au);
      for (let i = 0; i < 3; i++) {
        const dAlt = Math.abs(cur.stars[i].altitudeDeg - prev.stars[i].altitudeDeg);
        expect(dAlt).toBeLessThan(3.0);
      }
      prev = cur;
    }
  });

  it("reproduces broad high-eccentricity tendency in Stone-Leigh 3-body decay ensemble", () => {
    const res = runStoneLeighEnsemble(60, 42);
    expect(res.escapedRuns).toBeGreaterThan(15);
    expect(res.meanEccentricity).toBeGreaterThan(0.42);
    expect(res.meanEccentricity).toBeLessThan(0.92);
    expect(res.bins).toHaveLength(10);
  });

  it("maps Planckian blackbody temperatures smoothly (C^1 at 6600K) and safely on NaN", () => {
    const red = kelvinToRgb(3000);
    const sun = kelvinToRgb(5780);
    const blue = kelvinToRgb(18000);
    expect(red[0]).toBeGreaterThan(red[2]);
    expect(blue[2]).toBeGreaterThan(blue[0]);
    expect(kelvinToHex(5780)).toMatch(/^#[0-9a-f]{6}$/);
    expect(kelvinToHex(Number.NaN)).toMatch(/^#[0-9a-f]{6}$/);
    expect(sun[0]).toBeGreaterThan(0.9);
    const linSun = kelvinToLinearRgb(5780);
    expect(linSun[1]).toBeLessThan(sun[1]);
  });

  it("maps triple configurations accurately onto the unit Montgomery Shape Sphere S^2", () => {
    const eq = createTriplePreset("lagrange");
    const pEq = computeMontgomeryShapePoint(eq);
    expect(Math.hypot(...pEq)).toBeCloseTo(1, 5);
    expect(Math.abs(pEq[2])).toBeGreaterThan(0.5);

    const colStars: Body3D[] = [
      { id: "a", kind: "star", mass: 1, luminosity: 1, tempK: 5800, visualRadius: 0.1, pos: [-1, 0, 0], vel: [0, 0, 0] },
      { id: "b", kind: "star", mass: 1, luminosity: 1, tempK: 5800, visualRadius: 0.1, pos: [1, 0, 0], vel: [0, 0, 0] },
      { id: "c", kind: "star", mass: 1, luminosity: 1, tempK: 5800, visualRadius: 0.1, pos: [0, 0, 0], vel: [0, 0, 0] },
    ];
    const pCol = computeMontgomeryShapePoint(colStars);
    expect(Math.hypot(...pCol)).toBeCloseTo(1, 6);
    expect(Math.abs(pCol[2])).toBeLessThan(1e-9);
  });

  it("maintains exact 3D non-planar periodicity & energy conservation for Li-Liao piano-trio-3d", () => {
    const bodies = createTriplePreset("piano-trio-3d");
    const initStars = bodies.slice(0, 3).map((b) => ({
      pos: [...b.pos] as [number, number, number],
      vel: [...b.vel] as [number, number, number],
    }));
    const d0 = diagnostics3D(bodies, 0);
    let maxAbsY3 = 0;
    let minClear = Infinity;

    for (let s = 0; s < 9100; s++) {
      stepBodies3D(bodies, 0.008, "yoshida4", 4, 0);
      maxAbsY3 = Math.max(maxAbsY3, Math.abs(bodies[2].pos[1]));
      const d = diagnostics3D(bodies, 0);
      minClear = Math.min(minClear, d.minStarClearance);
    }

    const dEnd = diagnostics3D(bodies, 0);
    const relE = Math.abs(dEnd.energy - d0.energy) / Math.max(1e-9, Math.abs(d0.energy));
    expect(minClear).toBeGreaterThan(0.5);
    expect(maxAbsY3).toBeGreaterThan(2.0);
    expect(relE).toBeLessThan(1e-6);

    // Verify exact return to initial 3D phase-space point after period T = 24.059498131296692
    const closureBodies = createTriplePreset("piano-trio-3d");
    const periodT = 24.059498131296692;
    const nSteps = 2000;
    for (let s = 0; s < nSteps; s++) {
      stepBodies3D(closureBodies, periodT / nSteps, "yoshida4", 4, 0);
    }
    let closureErr = 0;
    for (let i = 0; i < 3; i++) {
      for (let k = 0; k < 3; k++) {
        closureErr = Math.max(
          closureErr,
          Math.abs(closureBodies[i].pos[k] - initStars[i].pos[k]),
          Math.abs(closureBodies[i].vel[k] - initStars[i].vel[k]),
        );
      }
    }
    expect(closureErr).toBeLessThan(1e-6);
  });

  it("calibrates Trisolaris Keplerian time scales and keeps elapsedRotations strictly monotonic", () => {
    const dChaotic = presetDaysPerSimUnit("chaotic");
    const dKozai = presetDaysPerSimUnit("kozai-lidov");
    const dAlpha = presetDaysPerSimUnit("alpha-centauri");
    expect(dChaotic).toBeCloseTo((Math.pow(0.45, 1.5) / (2 * Math.PI)) * 365.25, 3);
    expect(dAlpha).toBeGreaterThan(dKozai);
    expect(dKozai).toBeGreaterThan(dChaotic);
    expect(TRISOLARIS_BASE_DAY_SEC).toBeGreaterThanOrEqual(60);
    expect(TRISOLARIS_BASE_DAY_SEC).toBeLessThanOrEqual(95);

    const bodies = createTriplePreset("chaotic");
    const periodUnits = (Math.PI * 2) / TRISOLARIS_SPIN_RAD_PER_UNIT;
    const s0 = computeSurfaceSky(bodies, 0, 0.3, 0.45);
    const s1 = computeSurfaceSky(bodies, periodUnits * 1.15, 0.3, 0.45);
    const s2 = computeSurfaceSky(bodies, periodUnits * 2.4, 0.3, 0.45);
    expect(s0.elapsedRotations).toBeCloseTo(0, 6);
    expect(s1.elapsedRotations).toBeCloseTo(1.15, 5);
    expect(s2.elapsedRotations).toBeCloseTo(2.4, 5);
    expect(s1.planetSpinDeg).toBeGreaterThanOrEqual(0);
    expect(s1.planetSpinDeg).toBeLessThan(360);
  });
});
