import { describe, expect, it } from "vitest";
import {
  GAIA_STAR_VERTEX,
  STAR_SURFACE_FRAGMENT,
} from "./shaders/star";
import { LINEAR_VIGNETTE_SHADER } from "./shaders/post";
import {
  CALABI_YAU_FRAGMENT,
  WARP_METRIC_FRAGMENT,
  WORMHOLE_PORTAL_FRAGMENT,
} from "./shaders/cosmos";

describe("v23.0.0 cinema look-dev regressions", () => {
  it("keeps 5778 K Sun warm and lowers granulation frequency in STAR_SURFACE_FRAGMENT", () => {
    expect(STAR_SURFACE_FRAGMENT).toContain(
      "coolStarWeight = 1.0 - smoothstep(0.84, 0.99, spec.b)",
    );
    expect(STAR_SURFACE_FRAGMENT).toContain("dkistGranulation(pRot * 18.0 + boil)");
    expect(STAR_SURFACE_FRAGMENT).toContain("dkistGranulation(pRot * 36.0 - boil * 1.7)");
  });

  it("clamps GAIA_STAR_VERTEX gl_PointSize to pinpoint stars (<= 9.5 * px)", () => {
    const match = GAIA_STAR_VERTEX.match(
      /gl_PointSize\s*=\s*clamp\([^,]+,\s*[^,]+,\s*([0-9.]+)\s*\*\s*px\)/,
    );
    expect(match).not.toBeNull();
    const maxPx = Number(match![1]);
    expect(maxPx).toBeLessThanOrEqual(9.5);
  });

  it("uses cinema vignette >= 0.30 and anamorphic streak threshold >= 2.0", () => {
    expect(LINEAR_VIGNETTE_SHADER.uniforms.uVignette.value).toBeGreaterThanOrEqual(0.30);
    const threshMatch = LINEAR_VIGNETTE_SHADER.fragmentShader.match(
      /max\(0\.0,\s*l\s*-\s*([0-9.]+)\)/,
    );
    expect(threshMatch).not.toBeNull();
    expect(Number(threshMatch![1])).toBeGreaterThanOrEqual(2.0);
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
