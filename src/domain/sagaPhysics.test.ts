import { describe, expect, it } from "vitest";
import {
  SUN_BINDING_ENERGY_J,
  calabiYauQuinticPoint,
  calabiYauQuinticPoint4D,
  classifyWarpDrive,
  computePhotoidImpact,
  computeTimeDilation,
  evaluateCCCStage,
  evaluateNuclearPasta,
  evaluatePocketMassLedger,
  morrisThorneEmbeddingZ,
  warpExpansionField,
} from "./sagaPhysics";

describe("Complete 4-Book Saga Physics Models (v3.1)", () => {
  it("maps neutron-star crust densities across relativistic nuclear pasta phases", () => {
    const gnocchi = evaluateNuclearPasta(13.0);
    const spaghetti = evaluateNuclearPasta(13.75);
    const lasagna = evaluateNuclearPasta(13.92);
    const antiLasagna = evaluateNuclearPasta(14.06);
    const core = evaluateNuclearPasta(14.43);

    expect(gnocchi.phase).toBe("gnocchi");
    expect(spaghetti.phase).toBe("spaghetti");
    expect(lasagna.phase).toBe("lasagna");
    expect(antiLasagna.phase).toBe("anti-lasagna");
    expect(core.phase).toBe("uniform-core");
    expect(core.fermiPressurePa).toBeGreaterThan(1e32);
    expect(core.baryonNumberDensityFm3).toBeCloseTo(0.16, 1);
  });

  it("computes ultra-relativistic photoid kinetic energy without float cancellation", () => {
    expect(SUN_BINDING_ENERGY_J).toBeGreaterThan(2e41);
    expect(SUN_BINDING_ENERGY_J).toBeLessThan(3e41);

    const low = computePhotoidImpact(1000, 3);
    expect(low.gamma).toBeCloseTo(22.366, 2);
    expect(low.energyExceedsBindingLowerBound).toBe(false);

    const strike = computePhotoidImpact(1e19, 12);
    expect(strike.gamma).toBeGreaterThan(5e5);
    expect(strike.energyExceedsBindingLowerBound).toBe(true);
  });

  it("computes combined SR + Schwarzschild GR time dilation without premature speed clamping", () => {
    const td = computeTimeDilation(17.5, 0);
    expect(td.properTimeRate).toBeLessThan(1e-8);
    expect(td.externalYearsFor12ShipDays).toBeGreaterThan(1e6);

    const grav = computeTimeDilation(10, 0.75); // r = 4 r_s
    const flat = computeTimeDilation(10, 0);
    expect(grav.properTimeRate).toBeCloseTo(flat.properTimeRate * 0.5, 10);
  });

  it("classifies warp speed symmetrically across negative/positive beta", () => {
    const sub = classifyWarpDrive(0.4);
    const ftl = classifyWarpDrive(1.5);
    const revFtl = classifyWarpDrive(-2.0);
    expect(sub.satisfiesClassicalEnergyConditions).toBe(true);
    expect(ftl.requiresExoticNegativeEnergy).toBe(true);
    expect(revFtl.requiresExoticNegativeEnergy).toBe(true);

    const ahead = warpExpansionField(1.15, 0);
    const behind = warpExpansionField(-1.15, 0);
    expect(ahead).toBeLessThan(0);
    expect(behind).toBeGreaterThan(0);
  });

  it("couples Pocket Universe 647 mass withdrawal directly to Friedmann recollapse vs expansion", () => {
    expect(morrisThorneEmbeddingZ(0.55, 0.55)).toBe(0);
    expect(morrisThorneEmbeddingZ(2.0, 0.55)).toBeGreaterThan(1.5);

    const intact = evaluatePocketMassLedger(0);
    const drained = evaluatePocketMassLedger(42);
    expect(intact.recollapsePreserved).toBe(true);
    expect(drained.effectiveOmegaM).toBeLessThan(intact.effectiveOmegaM);
    expect(drained.recollapsePreserved).toBe(false);
  });

  it("generates finite Calabi-Yau quintic 3D coordinates and 3D conformal CCC stage", () => {
    const pt = calabiYauQuinticPoint(0.4, 0.7, 1, 2, 0.45, 5);
    expect(pt.every(Number.isFinite)).toBe(true);

    // All 25 Fermat quintic patches across u in [-0.8, 0.8], v in [0, pi/2] must remain finite & bounded
    for (let k1 = 0; k1 < 5; k1++) {
      for (let k2 = 0; k2 < 5; k2++) {
        for (const v of [0.001, Math.PI * 0.25, Math.PI * 0.5 - 0.001]) {
          const p4 = calabiYauQuinticPoint4D(0.35, v, k1, k2, 0.55, 0.2, 5);
          expect(p4.every(Number.isFinite)).toBe(true);
          expect(Math.hypot(p4[0], p4[1], p4[2])).toBeGreaterThan(0.1);
        }
      }
    }

    const early = evaluateCCCStage(0.1);
    const late = evaluateCCCStage(0.8);
    const crossover = evaluateCCCStage(0.99);
    expect(early.effectiveDimensions).toBeGreaterThan(6);
    expect(late.logEntropyS).toBeGreaterThan(early.logEntropyS);
    expect(crossover.effectiveDimensions).toBe(3);
    expect(crossover.eraKey).toBe("conformal-crossover");
    expect(crossover.logEntropyS).toBeLessThan(late.logEntropyS);
  });
});
