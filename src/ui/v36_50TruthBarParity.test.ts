import { describe, expect, it } from "vitest";
import { CANON_MANIFEST } from "../content/canonManifest";
import { evaluateCCCStage, evaluatePocketMassLedger } from "../domain/sagaPhysics";
import truthBarSrc from "./hud/PhysicsTruthBar.tsx?raw";

describe("v36.50.0 10/10 Science Truth Bar Telemetry Parity & Act 05 Radiosphere Accuracy", () => {
  it("reports both 1936 terrestrial radiosphere and 1971 Red Coast shell radii in Act 05 Truth Bar", () => {
    expect(truthBarSrc).toContain("radioYear - 1936");
    expect(truthBarSrc).toContain("radioYear - 1971");
    expect(truthBarSrc).toContain("R₁₉₃₆=${r1936} ly · R₁₉₇₁=${rRedCoast} ly");
    expect(truthBarSrc).toContain("Gaia DR3 + Hipparcos (≤130 ly)");
  });

  it("provides dedicated non-fallthrough live solver branches for Acts 08, 09, and 10 in PhysicsTruthBar", () => {
    expect(truthBarSrc).toContain('act === "dimensions"');
    expect(truthBarSrc).toContain('else if (act === "pocket-universe")');
    expect(truthBarSrc).toContain('act === "redemption-time"');

    // Verify underlying pure solvers remain consistent with displayed telemetry
    const openLedger = evaluatePocketMassLedger(24);
    expect(openLedger.effectiveOmegaM).toBeCloseTo(0.9728, 3);
    expect(openLedger.recollapsePreserved).toBe(false);

    const ccc = evaluateCCCStage(0.68);
    expect(ccc.effectiveDimensions).toBe(3);
    expect(ccc.logEntropyS).toBeGreaterThan(100);
  });

  it("explicitly distinguishes the 90 ly radiosphere from the 130 ly star field across all locales in Act 05 hero copy", () => {
    expect(CANON_MANIFEST["dark-forest"].heroSuffix.ru).toContain("130");
    expect(CANON_MANIFEST["dark-forest"].heroSuffix.en).toContain("130");
    expect(CANON_MANIFEST["dark-forest"].heroSuffix["zh-CN"]).toContain("130");
    expect(CANON_MANIFEST["dark-forest"].heroSuffix.ru).not.toContain("18 657");
    expect(CANON_MANIFEST["dark-forest"].heroSuffix.en).not.toContain("18,657");
    expect(CANON_MANIFEST["dark-forest"].heroSuffix["zh-CN"]).not.toContain("18,657");
  });
});
