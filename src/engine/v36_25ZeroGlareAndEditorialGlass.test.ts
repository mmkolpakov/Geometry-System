import { describe, expect, it } from "vitest";
import { SCENE_PROFILES_V1 } from "../data/sceneProfiles";
import satSrc from "./scenes/solar/SolarSatellitesController.ts?raw";
import solarSrc from "./scenes/SolarSystemScene.ts?raw";

describe("v36.25 Zero-Glare Spacecraft Bloom, Pure-Cinema DeepSpace Gate & Frosted Obsidian Chrome", () => {
  it("keeps Act 01 bloomThreshold >= 1.40 so distant spacecraft solar panels never blow out into rectangular HDR glare", () => {
    const env = SCENE_PROFILES_V1.acts["red-coast"].environment;
    expect(env.bloomThreshold ?? 0).toBeGreaterThanOrEqual(1.4);
    expect(env.bloomStrength ?? 1).toBeLessThanOrEqual(0.24);
  });

  it("wires setDeepSpaceVisible across SolarSatellitesController and SolarSystemScene to keep Quiet 0s entry clutter-free", () => {
    expect(satSrc).toContain("setDeepSpaceVisible");
    expect(satSrc).toContain("this.deepSpaceGroup.visible = isReal && this.deepSpaceVisible;");
    expect(solarSrc).toContain("setDeepSpaceVisible(showDeepSpace)");
  });
});
