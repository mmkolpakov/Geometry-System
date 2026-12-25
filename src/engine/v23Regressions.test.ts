import { describe, expect, it } from "vitest";
import {
  GAIA_STAR_VERTEX,
  STAR_SURFACE_FRAGMENT,
} from "./shaders/star";
import { DISPLAY_GRADE_SHADER } from "./shaders/post";
import {
  CALABI_YAU_FRAGMENT,
  DROPLET_MIRROR_FRAGMENT,
  MILKY_WAY_FRAGMENT,
  WARP_METRIC_FRAGMENT,
  WORMHOLE_PORTAL_FRAGMENT,
} from "./shaders/cosmos";

describe("v23.0.0 cinema look-dev regressions", () => {
  it("keeps 5778 K Sun natural golden sunlight with zero-loop analytical granulation in STAR_SURFACE_FRAGMENT", () => {
    expect(STAR_SURFACE_FRAGMENT).toContain(
      "solarWarmth = 1.0 - smoothstep(0.93, 0.995, spec.b)",
    );
    expect(STAR_SURFACE_FRAGMENT).not.toContain("dkistGranulation");
    const warmMidMatch = STAR_SURFACE_FRAGMENT.match(
      /vec3 warmMid = vec3\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)\s*\)/,
    );
    expect(warmMidMatch).not.toBeNull();
    const [r, g, b] = [Number(warmMidMatch?.[1]), Number(warmMidMatch?.[2]), Number(warmMidMatch?.[3])];
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(b).toBeGreaterThan(0);
  });

  it("keeps deep space ink-black and droplet reflections free of 180-deg seam artifacts", () => {
    expect(MILKY_WAY_FRAGMENT).toContain("vec3(0.00022, 0.00024, 0.00030)");
    expect(DROPLET_MIRROR_FRAGMENT).toContain("atan(-xz.y, -xz.x)");
    expect(DROPLET_MIRROR_FRAGMENT).not.toContain("vec2 uvB = vec2(fract(phi), v)");
    expect(DROPLET_MIRROR_FRAGMENT).toContain("dmStarfield(R, px)");
    expect(DROPLET_MIRROR_FRAGMENT).not.toContain("vec3(0.048, 0.052, 0.058)");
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

  it("uses seamless volumetric warp envelope (no hard eggshell contour) in WARP_METRIC_FRAGMENT", () => {
    expect(WARP_METRIC_FRAGMENT).toContain("outerSoft");
    expect(WARP_METRIC_FRAGMENT).toContain("volumeTerm");
  });

  it("renders crisp bounded Calabi-Yau grid lines and adds iridescence + subsurface sheen", () => {
    expect(CALABI_YAU_FRAGMENT).toMatch(/gridLine \* 0\.(1[2-9]|2[0-6])/);
    expect(CALABI_YAU_FRAGMENT).toContain("iridescence");
    expect(CALABI_YAU_FRAGMENT).toContain("backLit");
  });

  it("renders Wormhole Portal 647 doorway with front/back polarity and clean frame edge mask", () => {
    expect(WORMHOLE_PORTAL_FRAGMENT).toContain("gl_FrontFacing");
    expect(WORMHOLE_PORTAL_FRAGMENT).toContain("edgeMask");
  });
});
