import { describe, expect, it } from "vitest";
import {
  GAIA_STAR_VERTEX,
  STAR_SURFACE_FRAGMENT,
} from "./shaders/star";
import { DISPLAY_GRADE_SHADER } from "./shaders/post";
import {
  CALABI_YAU_FRAGMENT,
  WARP_METRIC_FRAGMENT,
  WORMHOLE_PORTAL_FRAGMENT,
} from "./shaders/cosmos";

describe("v23.0.0 cinema look-dev regressions", () => {
  it("keeps 5778 K Sun warm golden-orange with zero-loop analytical granulation in STAR_SURFACE_FRAGMENT", () => {
    expect(STAR_SURFACE_FRAGMENT).toContain(
      "solarWarmth = 1.0 - smoothstep(0.93, 0.995, spec.b)",
    );
    expect(STAR_SURFACE_FRAGMENT).not.toContain("dkistGranulation");
    expect(STAR_SURFACE_FRAGMENT).toContain("vec3 warmMid = vec3(0.95, 0.28, 0.015)");
  });

  it("clamps GAIA_STAR_VERTEX gl_PointSize to pinpoint stars (<= 9.5 * px)", () => {
    const match = GAIA_STAR_VERTEX.match(
      /gl_PointSize\s*=\s*clamp\([^,]+,\s*[^,]+,\s*([0-9.]+)\s*\*\s*px\)/,
    );
    expect(match).not.toBeNull();
    const maxPx = Number(match![1]);
    expect(maxPx).toBeLessThanOrEqual(9.5);
  });

  it("uses cinema vignette >= 0.30 and analytical zero-fetch grade in DISPLAY_GRADE_SHADER", () => {
    expect(DISPLAY_GRADE_SHADER.uniforms.uVignette.value).toBeGreaterThanOrEqual(0.30);
    expect(DISPLAY_GRADE_SHADER.fragmentShader).toContain("uVignette * r2");
    expect(DISPLAY_GRADE_SHADER.fragmentShader).not.toContain("streakTap");
  });

  it("adds volumetric internal curvature shell term to WARP_METRIC_FRAGMENT", () => {
    expect(WARP_METRIC_FRAGMENT).toContain("float shell = exp(-pow((length(vLocalPos) - 0.94) / 0.075, 2.0));");
    expect(WARP_METRIC_FRAGMENT).toContain("shellTerm");
  });

  it("attenuates Calabi-Yau grid lines to 0.12 and adds iridescence + subsurface sheen", () => {
    expect(CALABI_YAU_FRAGMENT).toContain("gridLine * 0.12");
    expect(CALABI_YAU_FRAGMENT).toContain("iridescence");
    expect(CALABI_YAU_FRAGMENT).toContain("backLit");
  });

  it("fades Wormhole Portal 647 outer lens seamlessly and caps alpha at 0.86", () => {
    expect(WORMHOLE_PORTAL_FRAGMENT).toContain("outerLensFade");
    expect(WORMHOLE_PORTAL_FRAGMENT).toContain(
      "clamp(baseAlpha + 0.34 * einstein, 0.0, 0.86)",
    );
  });
});
