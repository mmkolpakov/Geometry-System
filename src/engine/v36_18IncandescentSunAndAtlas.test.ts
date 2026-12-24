import { describe, expect, it } from "vitest";
import { getActCameraPreset, SCENE_PROFILES_V1 } from "../data/sceneProfiles";
import { STAR_SURFACE_FRAGMENT } from "./shaders/star";
import { SAGA_ATLAS_STARS } from "../ui/SagaMapOverlay";

describe("v36.18 Incandescent HDR Sun, Earth-Foreground Hero Hemisphere & Deep-Space Atlas", () => {
  it("positions Act 01 entry camera in the planet-rich -Z hemisphere at 2026-12-14 with HDR bloom", () => {
    const cam = getActCameraPreset("red-coast");
    const env = SCENE_PROFILES_V1.acts["red-coast"].environment;
    // At epoch 2026-12-14 Earth, Venus, Mars, Jupiter, Saturn & Uranus all sit in the -Z hemisphere
    expect(cam.pos[2]).toBeLessThan(-5.0);
    expect(env.bloomStrength ?? 0).toBeGreaterThanOrEqual(0.36);
  });

  it("drives true HDR incandescent solar core radiance (>2.4) above bloom threshold", () => {
    const peakMatch = STAR_SURFACE_FRAGMENT.match(/vec3 warmPeak = vec3\(\s*([0-9.]+)\s*,/);
    expect(peakMatch).not.toBeNull();
    expect(Number(peakMatch?.[1])).toBeGreaterThanOrEqual(2.4);
    expect(STAR_SURFACE_FRAGMENT).toContain("pow(mu, 2.2) * solarWarmth");
  });

  it("populates the Spatial Saga Atlas with an in-bounds deep-space starfield", () => {
    expect(SAGA_ATLAS_STARS.length).toBeGreaterThanOrEqual(20);
    for (const s of SAGA_ATLAS_STARS) {
      expect(s.x).toBeGreaterThan(0);
      expect(s.x).toBeLessThan(560);
      expect(s.y).toBeGreaterThan(0);
      expect(s.y).toBeLessThan(340);
      expect(s.o).toBeGreaterThan(0);
      expect(s.o).toBeLessThanOrEqual(1);
    }
  });
});
