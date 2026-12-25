import { describe, expect, it } from "vitest";
import { getActCameraPreset, SCENE_PROFILES_V1 } from "../data/sceneProfiles";
import { MILKY_WAY_FRAGMENT } from "./shaders/sky";
import { STAR_CORONA_SHELL_FRAGMENT } from "./shaders/star";
import { SAGA_SCALE_RINGS } from "../ui/SagaMapOverlay";

describe("v36.17 Cinema Hero Framing, Anamorphic Sun, Gaia Sky & Astrolabe Atlas", () => {
  it("frames Act 01 entry as a low-oblique 3/4 cinema hero shot with HDR bloom", () => {
    const cam = getActCameraPreset("red-coast");
    const env = SCENE_PROFILES_V1.acts["red-coast"].environment;

    const dx = cam.pos[0] - cam.target[0];
    const dy = cam.pos[1] - cam.target[1];
    const dz = cam.pos[2] - cam.target[2];
    const horiz = Math.hypot(dx, dz);
    const elevDeg = (Math.atan2(dy, horiz) * 180) / Math.PI;

    // Low-oblique cinema angle (6..24 deg), not a top-down 28+ deg schematic diagram
    expect(elevDeg).toBeGreaterThanOrEqual(6);
    expect(elevDeg).toBeLessThanOrEqual(24);
    // Asymmetric 3/4 establishing offset on X and golden-zone Y framing above headline
    expect(Math.abs(cam.pos[0])).toBeGreaterThanOrEqual(1.2);
    expect(cam.target[1]).toBeLessThan(0);
    expect(env.bloomStrength ?? 0).toBeGreaterThanOrEqual(0.2);
    expect(env.showMilkyWay).toBe(true);
  });

  it("exposes Gaia DR2 Milky Way galactic band with valid ordered smoothstep thresholds", () => {
    const gate = MILKY_WAY_FRAGMENT.match(/smoothstep\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*skyLum\s*\)/);
    expect(gate).not.toBeNull();
    expect(Number(gate?.[1])).toBeLessThan(Number(gate?.[2]));
    const skyGain = MILKY_WAY_FRAGMENT.match(/skyClean\s*\*\s*([0-9.]+)/);
    expect(skyGain).not.toBeNull();
    expect(Number(skyGain?.[1])).toBeGreaterThanOrEqual(0.85);
    expect(STAR_CORONA_SHELL_FRAGMENT).toContain("warmCrown * glow * 1.92;");
  });

  it("defines strictly increasing logarithmic scale rings for the Spatial Saga Astrolabe", () => {
    expect(SAGA_SCALE_RINGS.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < SAGA_SCALE_RINGS.length; i++) {
      expect(SAGA_SCALE_RINGS[i].r).toBeGreaterThan(SAGA_SCALE_RINGS[i - 1].r);
      expect(SAGA_SCALE_RINGS[i].label.trim().length).toBeGreaterThan(1);
    }
  });
});
