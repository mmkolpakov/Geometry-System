import { describe, expect, it } from "vitest";
import { getActCameraPreset } from "../data/sceneProfiles";
import { EARTH_SURFACE_FRAGMENT } from "./shaders/planet";

describe("v36.20 Blue Marble Quarter-Phase Earth Hero Shot & Clean Orbits", () => {
  it("frames Earth at epoch 2026-12-14 in dramatic 55–75% sunlit quarter-phase hero scale", () => {
    const cam = getActCameraPreset("red-coast");
    const ex = 0.614, ey = 0, ez = -4.168;
    // Unit vector from Earth toward Sun (0,0,0)
    const sunLen = Math.hypot(-ex, -ey, -ez);
    const sx = -ex / sunLen, sy = -ey / sunLen, sz = -ez / sunLen;
    // Unit vector from Earth toward camera
    const cx = cam.pos[0] - ex, cy = cam.pos[1] - ey, cz = cam.pos[2] - ez;
    const camLen = Math.hypot(cx, cy, cz);
    const dot = (sx * cx + sy * cy + sz * cz) / camLen;
    const sunlitPct = (1 + dot) * 50;

    expect(sunlitPct).toBeGreaterThanOrEqual(55);
    expect(sunlitPct).toBeLessThanOrEqual(75);
    expect(camLen).toBeGreaterThan(0.65);
    expect(camLen).toBeLessThan(1.25);
  });

  it("enhances Earth cobalt Rayleigh atmospheric limb and golden night-side city lights", () => {
    const rayleigh = EARTH_SURFACE_FRAGMENT.match(/vec3\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)\s*\)\s*\*\s*rim/);
    expect(rayleigh).not.toBeNull();
    // Rayleigh limb must be blue-dominant (B > G > R)
    expect(Number(rayleigh![3])).toBeGreaterThan(Number(rayleigh![2]));
    expect(Number(rayleigh![2])).toBeGreaterThan(Number(rayleigh![1]));
    expect(EARTH_SURFACE_FRAGMENT).toContain("vec3(2.85, 1.55, 0.42) * metroPoints");
    expect(EARTH_SURFACE_FRAGMENT).toContain("landMicro");
  });
});
