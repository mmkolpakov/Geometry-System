import { describe, expect, it } from "vitest";
import {
  SUN_BINDING_ENERGY_J,
  calabiYauQuinticPoint,
  classifyWarpDrive,
  computePhotoidImpact,
  computeTimeDilation,
  evaluateCCCStage,
  evaluateNuclearPasta,
  evaluatePocketMassLedger,
  morrisThorneEmbeddingZ,
  warpExpansionField,
} from "./sagaPhysics";

describe("Complete 4-Book Saga Physics Models (v3.0)", () => {
  it("maps neutron-star inner-crust densities across nuclear pasta phases with ~10^33 Pa Fermi pressure", () => {
    const gnocchi = evaluateNuclearPasta(13.0);
    const spaghetti = evaluateNuclearPasta(13.65);
    const lasagna = evaluateNuclearPasta(14.0);
    const core = evaluateNuclearPasta(14.43);

    expect(gnocchi.phase).toBe("gnocchi");
    expect(spaghetti.phase).toBe("spaghetti");
    expect(lasagna.phase).toBe("lasagna");
    expect(core.phase).toBe("uniform-core");
    expect(core.fermiPressurePa).toBeGreaterThan(1e32);
    expect(core.baryonNumberDensityFm3).toBeCloseTo(0.16, 1);
  });

  it("computes ultra-relativistic photoid kinetic energy without float cancellation", () => {
    expect(SUN_BINDING_ENERGY_J).toBeGreaterThan(2e41);
    expect(SUN_BINDING_ENERGY_J).toBeLessThan(3e41);

    const low = computePhotoidImpact(1000, 3); // 1 ton at 0.999c
    expect(low.gamma).toBeCloseTo(22.366, 2);
    expect(low.canUnbindSun).toBe(false);

    // 1e14 kg asteroid-class mass at 0.999999999999c (12 nines -> gamma ~ 7e5) unbinds the Sun!
    const strike = computePhotoidImpact(1e19, 12);
    expect(strike.gamma).toBeGreaterThan(5e5);
    expect(strike.canUnbindSun).toBe(true);
  });

  it("reproduces multi-million-year external dilation for 12 shipboard days at high gamma", () => {
    const td = computeTimeDilation(17.5, 0);
    expect(td.properTimeRate).toBeLessThan(1e-7);
    expect(td.externalYearsFor12ShipDays).toBeGreaterThan(1e6);
  });

  it("distinguishes Bobrick-Martire-Fuchs (2024) subluminal positive-energy warp from FTL NEC violation", () => {
    const sub = classifyWarpDrive(0.4);
    const ftl = classifyWarpDrive(1.5);
    expect(sub.satisfiesClassicalEnergyConditions).toBe(true);
    expect(ftl.requiresExoticNegativeEnergy).toBe(true);

    // Contraction ahead (x > 0 -> theta < 0), expansion behind (x < 0 -> theta > 0)
    const ahead = warpExpansionField(1.15, 0);
    const behind = warpExpansionField(-1.15, 0);
    expect(ahead).toBeLessThan(0);
    expect(behind).toBeGreaterThan(0);
  });

  it("couples Pocket Universe 647 mass withdrawal directly to Friedmann recollapse vs heat death", () => {
    expect(morrisThorneEmbeddingZ(0.55, 0.55)).toBe(0);
    expect(morrisThorneEmbeddingZ(2.0, 0.55)).toBeGreaterThan(1.5);

    const intact = evaluatePocketMassLedger(0);
    const drained = evaluatePocketMassLedger(42);
    expect(intact.recollapsePreserved).toBe(true);
    expect(drained.effectiveOmegaM).toBeLessThan(intact.effectiveOmegaM);
    expect(drained.recollapsePreserved).toBe(false);
  });

  it("generates finite Calabi-Yau quintic 3D coordinates and CCC aeon entropy reset", () => {
    const pt = calabiYauQuinticPoint(0.4, 0.7, 1, 2, 0.45, 5);
    expect(pt.every(Number.isFinite)).toBe(true);

    const early = evaluateCCCStage(0.1);
    const late = evaluateCCCStage(0.8);
    const crossover = evaluateCCCStage(0.99);
    expect(early.effectiveDimensions).toBeGreaterThan(6);
    expect(late.logEntropyS).toBeGreaterThan(early.logEntropyS);
    expect(crossover.eraKey).toBe("conformal-crossover");
    expect(crossover.logEntropyS).toBeLessThan(late.logEntropyS);
  });
});
