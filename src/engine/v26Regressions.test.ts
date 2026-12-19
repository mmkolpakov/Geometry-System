import { describe, expect, it } from "vitest";
import { COMET_SPECS, heliocentricKeplerPositionAu } from "../domain/systems";
import { COMET_TAIL_FRAGMENT } from "./shaders";
import solarSrc from "./scenes/SolarSystemScene.ts?raw";
import eraSrc from "./scenes/solar/SolarEraStructures.ts?raw";
import dropSrc from "./scenes/DropletQCDScene.ts?raw";
import photoidSrc from "./scenes/PhotoidTimeScene.ts?raw";
import cccSrc from "./scenes/RedemptionCCCScene.ts?raw";

function heliocentricDistanceAu(id: string, epochYearsSinceJ2000: number): number {
  const spec = COMET_SPECS.find((c) => c.id === id);
  expect(spec).toBeDefined();
  const p = heliocentricKeplerPositionAu(spec!, epochYearsSinceJ2000);
  return Math.hypot(p.x, p.y, p.z);
}

describe("v26.0.0 Lighting, Battle Fleet, Act 04 Fix, JPL Comets & Cosmic Rebirth", () => {
  it("calibrates 1P/Halley to JPL aphelion in Dec 2026 and perihelion in 2061", () => {
    const r2026 = heliocentricDistanceAu("halley", 2026.95 - 2000);
    const r2061 = heliocentricDistanceAu("halley", 2061.43 - 2000);
    expect(r2026).toBeGreaterThan(30);
    expect(r2061).toBeLessThan(0.7);
  });

  it("calibrates C/2023 A3 (Tsuchinshan-ATLAS) to Sept 2024 perihelion", () => {
    const r2024 = heliocentricDistanceAu("tsuchinshan", 2024.74 - 2000);
    const r2026 = heliocentricDistanceAu("tsuchinshan", 2026.95 - 2000);
    expect(r2024).toBeLessThan(0.6);
    expect(r2026).toBeGreaterThan(5.0);
  });

  it("includes 2P/Encke reaching inner-system perihelion near Feb 2027", () => {
    const r2027 = heliocentricDistanceAu("encke", 2027.11 - 2000);
    expect(r2027).toBeLessThan(0.6);
  });

  it("exports volumetric COMET_TAIL_FRAGMENT shader", () => {
    expect(COMET_TAIL_FRAGMENT).toContain("uStreakFreq");
    expect(COMET_TAIL_FRAGMENT).toContain("radialSoft");
  });

  it("calibrates Act 01 Sun PointLight and hides all orbits in presentationMode", () => {
    const lightMatch = solarSrc.match(/PointLight\("#(?:fff6ea|ffeed4)",\s*([\d.]+)/);
    expect(lightMatch).toBeTruthy();
    expect(Number(lightMatch![1])).toBeLessThanOrEqual(3.0);
    expect(solarSrc).toContain("state.showSolarOrbits && !state.presentationMode");
  });

  it("rebuilds Act 01 Jupiter fleet with Blender hero GLBs and embeds Pluto Vault via surface normal", () => {
    expect(eraSrc).toContain("./models/natural_selection_cruiser.glb");
    expect(eraSrc).toContain("./models/dreadnought_hero.glb");
    expect(eraSrc).toContain("./models/droplet_strongforce.glb");
    expect(eraSrc).toContain("plutoVaultNormal");
    expect(eraSrc).not.toContain("position.set(0, 0.08, 0)");
    expect(eraSrc).not.toContain("position.set(0, physical ? 0.003 : 0.082, 0)");
  });

  it("fixes Act 04 Droplet camera-angle artifacts (no duplicate rim shell, tail clearance, analytical mirror)", () => {
    const nearMatch = dropSrc.match(/near:\s*([\d.]+)/);
    expect(nearMatch).toBeTruthy();
    expect(Number(nearMatch![1])).toBeGreaterThanOrEqual(0.12);
    expect(dropSrc).not.toContain("dropletRimHeroRoot");
    expect(dropSrc).not.toContain("dropletRimMesh");
    const tailXMatch = dropSrc.match(/this\.dropletTail\.position\.x\s*=\s*(-[\d.]+)/);
    expect(tailXMatch).toBeTruthy();
    expect(Number(tailXMatch![1])).toBeLessThanOrEqual(-1.20);
    expect(dropSrc).toContain("DROPLET_MIRROR_FRAGMENT");
  });

  it("enhances Act 06 shockwave and Act 10 cosmic web + Planet Blue (DX3906)", () => {
    expect(photoidSrc).toContain("equatorialShockRing");
    expect(photoidSrc).toContain("companionStars");
    expect(cccSrc).toContain("cosmicWebPoints");
    expect(cccSrc).toContain("planetBlueDx3906");
  });
});
