import { describe, expect, it } from "vitest";
import {
  computeSurfaceSky,
  createTriplePreset,
  diagnostics3D,
  rmsSeparation3D,
  runStoneLeighEnsemble,
  stepBodies3D,
} from "./nbody3d";
import { kelvinToHex, kelvinToRgb } from "./blackbody";

describe("3D N-body symplectic physics & Stone-Leigh statistics", () => {
  it("conserves energy and angular momentum tightly with Yoshida-4 on Figure-Eight", () => {
    const bodies = createTriplePreset("figure-eight");
    const init = diagnostics3D(bodies);
    for (let i = 0; i < 400; i++) {
      stepBodies3D(bodies, 0.015, "yoshida4", 4);
    }
    const end = diagnostics3D(bodies);
    const relE = Math.abs((end.energy - init.energy) / init.energy);
    const relL = Math.abs(end.angularMomentum - init.angularMomentum);
    expect(relE).toBeLessThan(1e-5);
    expect(relL).toBeLessThan(1e-7);
    expect(end.linearMomentum).toBeLessThan(1e-10);
  });

  it("shows Yoshida-4 outperforms coarse RK4 in long-term energy conservation", () => {
    const yBodies = createTriplePreset("chaotic");
    const rBodies = createTriplePreset("chaotic");
    const e0 = diagnostics3D(yBodies).energy;
    for (let i = 0; i < 500; i++) {
      stepBodies3D(yBodies, 0.04, "yoshida4", 2);
      stepBodies3D(rBodies, 0.04, "rk4", 1);
    }
    const driftY = Math.abs((diagnostics3D(yBodies).energy - e0) / e0);
    const driftR = Math.abs((diagnostics3D(rBodies).energy - e0) / e0);
    expect(driftY).toBeLessThan(driftR);
  });

  it("demonstrates rapid chaotic divergence from tiny velocity perturbation", () => {
    const a = createTriplePreset("chaotic", 0);
    const b = createTriplePreset("chaotic", 1e-4);
    const d0 = rmsSeparation3D(a, b);
    expect(d0).toBeLessThan(1e-10);
    for (let i = 0; i < 500; i++) {
      stepBodies3D(a, 0.03, "yoshida4", 4);
      stepBodies3D(b, 0.03, "yoshida4", 4);
    }
    const d1 = rmsSeparation3D(a, b);
    expect(d1).toBeGreaterThan(2e-3);
  });

  it("computes physically reasonable surface sky & Stefan-Boltzmann temperature", () => {
    const bodies = createTriplePreset("lagrange");
    const sky = computeSurfaceSky(bodies, 1.2);
    expect(sky.stars).toHaveLength(3);
    expect(sky.totalFluxSolar).toBeGreaterThan(0);
    expect(sky.equilibriumTempK).toBeGreaterThan(80);
    expect(sky.equilibriumTempK).toBeLessThan(1500);
    expect(["frozen", "stable", "scorching"]).toContain(sky.era);
  });

  it("reproduces broad high-eccentricity tendency in Stone-Leigh 3-body decay ensemble", () => {
    const res = runStoneLeighEnsemble(60, 42);
    expect(res.escapedRuns).toBeGreaterThan(15);
    expect(res.meanEccentricity).toBeGreaterThan(0.42);
    expect(res.meanEccentricity).toBeLessThan(0.88);
    expect(res.bins).toHaveLength(10);
  });

  it("maps Planckian blackbody temperatures monotonically from red M-dwarf to blue O-star", () => {
    const red = kelvinToRgb(3000);
    const sun = kelvinToRgb(5780);
    const blue = kelvinToRgb(18000);
    expect(red[0]).toBeGreaterThan(red[2]);
    expect(blue[2]).toBeGreaterThan(blue[0]);
    expect(kelvinToHex(5780)).toMatch(/^#[0-9a-f]{6}$/);
    expect(sun[0]).toBeGreaterThan(0.9);
  });
});
