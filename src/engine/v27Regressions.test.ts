import { describe, expect, it } from "vitest";
import { STAR_CORONA_SHELL_FRAGMENT, STAR_SURFACE_FRAGMENT } from "./shaders/star";
import { DISPLAY_GRADE_SHADER } from "./shaders/post";
import { COMET_TAIL_FRAGMENT } from "./shaders/planet";
import engineSrc from "./ObservatoryEngine.ts?raw";
import planetBuilderSrc from "./scenes/solar/SolarPlanetBuilder.ts?raw";
import cccSrc from "./scenes/RedemptionCCCScene.ts?raw";
import postSrc from "./shaders/post.ts?raw";

describe("v27.0.0 Fable 5.2 + Astra 6.3 Council Breakthrough", () => {
  it("replaces 54-iter Worley loops with zero-loop granulation and golden-orange Sun palette", () => {
    expect(STAR_SURFACE_FRAGMENT).not.toContain("for (int x = -1");
    expect(STAR_SURFACE_FRAGMENT).not.toContain("dkistGranulation");
    expect(STAR_SURFACE_FRAGMENT).toContain("solarWarmth");
    expect(STAR_SURFACE_FRAGMENT).toContain("warmGran");
    expect(STAR_CORONA_SHELL_FRAGMENT).toContain("solarWarmth");
  });

  it("deletes 24-tap LINEAR_VIGNETTE_SHADER & VIGNETTE_DITHER_SHADER legacy alias in favor of DISPLAY_GRADE_SHADER", () => {
    expect(postSrc).not.toContain("LINEAR_VIGNETTE_SHADER");
    expect(postSrc).not.toContain("VIGNETTE_DITHER_SHADER");
    expect(postSrc).not.toContain("streakTap");
    expect(DISPLAY_GRADE_SHADER.fragmentShader).toContain("vibGain");
    expect(DISPLAY_GRADE_SHADER.fragmentShader).toContain("uVignette * r2");
  });

  it("caps MAX_DPR <= 1.5 and switches renderer to NeutralToneMapping", () => {
    const dprMatch = engineSrc.match(/const MAX_DPR\s*=\s*([\d.]+);/);
    expect(dprMatch).toBeTruthy();
    expect(Number(dprMatch![1])).toBeLessThanOrEqual(1.5);
    expect(engineSrc).toContain("THREE.NeutralToneMapping");
    expect(engineSrc).not.toContain("AgXToneMapping");
  });

  it("clamps comet tails to realistic gossamer proportions", () => {
    expect(COMET_TAIL_FRAGMENT).toContain("clamp(alpha, 0.0, 0.24)");
    expect(planetBuilderSrc).toContain("THREE.MathUtils.clamp(0.08 + outgas * 0.36, 0.07, 0.46)");
    expect(planetBuilderSrc).toContain("0.04 + outgas * 0.16");
  });

  it("moves Act 10 cosmic web animation fully to GPU ShaderMaterial", () => {
    expect(cccSrc).not.toContain("webPosAttr.needsUpdate = true");
    expect(cccSrc).not.toContain("webColAttr.needsUpdate = true");
    expect(cccSrc).toContain("aSeed");
  });
});
