import { describe, expect, it } from "vitest";
import { getActCameraPreset, SCENE_PROFILES_V1 } from "../data/sceneProfiles";
import { MILKY_WAY_FRAGMENT } from "./shaders/sky";
import { STAR_SURFACE_FRAGMENT } from "./shaders/star";

describe("v36.19 Zero-Haze Granulated Sun, Earth-Limb Orbital Hero Shot & Spatial Mini-Radar", () => {
  it("frames Earth in close foreground orbital perspective (~0.9 units) with controlled HDR bloom", () => {
    const cam = getActCameraPreset("red-coast");
    const env = SCENE_PROFILES_V1.acts["red-coast"].environment;
    // Earth at epoch 2026-12-14 is at (0.614, 0, -4.168)
    const dEarth = Math.hypot(cam.pos[0] - 0.614, cam.pos[1], cam.pos[2] + 4.168);
    expect(dEarth).toBeGreaterThan(0.5);
    expect(dEarth).toBeLessThan(1.4);
    expect(env.bloomThreshold ?? 0).toBeGreaterThanOrEqual(1.1);
  });

  it("preserves solar photosphere granulation without clipping RGB to flat white and keeps cool sapphire space void", () => {
    // Controlled core boost (R <= 0.45) prevents washing out convection cells
    const coreBoost = STAR_SURFACE_FRAGMENT.match(/col \+= vec3\(\s*([0-9.]+)\s*,/);
    expect(coreBoost).not.toBeNull();
    expect(Number(coreBoost?.[1])).toBeLessThanOrEqual(0.45);
    // Milky Way tint favors cool sapphire-indigo (b > r) to eliminate brown fog
    const tint = MILKY_WAY_FRAGMENT.match(/skyClean \* [0-9.]+ \* vec3\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)\s*\)/);
    expect(tint).not.toBeNull();
    expect(Number(tint?.[3])).toBeGreaterThan(Number(tint?.[1]));
  });
});
