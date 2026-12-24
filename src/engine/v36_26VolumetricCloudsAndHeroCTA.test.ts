import { describe, expect, it } from "vitest";
import { getActCameraPreset } from "../data/sceneProfiles";
import { EARTH_CLOUDS_FRAGMENT } from "./shaders/planet";

describe("v36.26 Asymmetric 3/4 Orbital Camera & 2-Scale Volumetric Cloud Relief", () => {
  it("stages Act 01 at an elevated 3/4 orbital angle (pos.y >= 0.30) within low-oblique cinema bounds", () => {
    const cam = getActCameraPreset("red-coast");
    expect(cam.pos[1]).toBeGreaterThanOrEqual(0.30);
    expect(cam.fov).toBeLessThanOrEqual(40);
    const dx = cam.pos[0] - cam.target[0];
    const dy = cam.pos[1] - cam.target[1];
    const dz = cam.pos[2] - cam.target[2];
    const elevDeg = (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;
    expect(elevDeg).toBeGreaterThanOrEqual(16);
    expect(elevDeg).toBeLessThanOrEqual(24);
  });

  it("computes two-scale sunward cloud self-shadowing (detail - detailSun) and atmospheric skyBounce in EARTH_CLOUDS_FRAGMENT", () => {
    expect(EARTH_CLOUDS_FRAGMENT).toContain("detailSun");
    expect(EARTH_CLOUDS_FRAGMENT).toContain("detail - detailSun");
    expect(EARTH_CLOUDS_FRAGMENT).toContain("skyBounce");
    const reliefClamp = EARTH_CLOUDS_FRAGMENT.match(/relief\s*=\s*clamp\([^,]+,\s*([0-9.]+)\s*,\s*([0-9.]+)\)/);
    expect(reliefClamp).not.toBeNull();
    expect(Number(reliefClamp![1])).toBeGreaterThan(0);
    expect(Number(reliefClamp![1])).toBeLessThan(Number(reliefClamp![2]));
  });
});
