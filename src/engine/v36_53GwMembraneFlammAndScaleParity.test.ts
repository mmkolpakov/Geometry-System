import { describe, expect, it } from "vitest";
import { CANON_VS_REALITY } from "../content/canonVsReality";
import cosmosShaderSrc from "./shaders/cosmos.ts?raw";
import pocketSceneSrc from "./scenes/PocketUniverseScene.ts?raw";
import scaleReadoutSrc from "../ui/hud/CompactScaleReadout.tsx?raw";
import truthBarSrc from "../ui/hud/PhysicsTruthBar.tsx?raw";
import geometryControlsSrc from "../ui/acts/GeometryControls.tsx?raw";

describe("v36.53.0 GW Membrane Contrast, Flamm Foliage Isolation, Scale/Truth Parity & Canon Typography", () => {
  it("uses dark obsidian-indigo GW membrane with radial edge fade and attenuated Fresnel instead of opaque gray washout", () => {
    expect(cosmosShaderSrc).toContain("vec3 gwBase = vec3(0.004, 0.008, 0.022);");
    expect(cosmosShaderSrc).toContain("float edgeFade = 1.0 - smoothstep(0.78, 1.0, vUv.y);");
    expect(cosmosShaderSrc).toContain("gl_FragColor = vec4(gwCol * edgeFade, 0.94);");
  });

  it("clips distant valley woodland groves out of oakFoliageInstanced in Flamm Embedding mode", () => {
    expect(pocketSceneSrc).toContain("this.oakFoliageSanctuaryCount = fIdx;");
    expect(pocketSceneSrc).toContain("this.oakFoliageTotalCount = fIdx;");
    expect(pocketSceneSrc).toContain("isPortal\n      ? this.oakFoliageTotalCount\n      : this.oakFoliageSanctuaryCount");
  });

  it("reports dedicated GW h+/hx and Hopf S^3->S^2 telemetry in CompactScaleReadout, PhysicsTruthBar, and GeometryControls", () => {
    expect(scaleReadoutSrc).toContain('"GW h₊ / hₓ"');
    expect(scaleReadoutSrc).toContain('"S³ → S²"');
    expect(truthBarSrc).toContain("GW Quadrupole · h₊ / hₓ · LIGO O4 / LISA 2035");
    expect(geometryControlsSrc).toContain('data-testid="geom-gw-summary"');
  });

  it("contains zero raw ASCII math underscores or caret-fractions in Canon vs Science prose", () => {
    for (const entry of CANON_VS_REALITY) {
      for (const locale of ["ru", "en", "zh-CN"] as const) {
        const text = `${entry.canon[locale]} ${entry.reality2026[locale]}`;
        expect(text).not.toMatch(/T_eq|F\^\(1\/4\)|m_V|r_s\/r|I_obs|I_emit|Ω_m|Ω_Λ/);
      }
    }
  });
});
