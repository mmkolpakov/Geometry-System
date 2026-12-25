import { describe, expect, it } from "vitest";
import { FUSION_PLUME_VERTEX } from "./shaders/cosmos";
import engineSrc from "./ObservatoryEngine.ts?raw";
import darkForestSrc from "./scenes/DarkForestScene.ts?raw";
import surfaceSkySrc from "./scenes/SurfaceSkyScene.ts?raw";
import pocketSrc from "./scenes/PocketUniverseScene.ts?raw";
import geoCosmosSrc from "./scenes/GeometryCosmosScene.ts?raw";

describe("v21.0.0 regressions", () => {
  it("applies USE_INSTANCING transforms in FUSION_PLUME_VERTEX", () => {
    expect(FUSION_PLUME_VERTEX).toContain("#ifdef USE_INSTANCING");
    expect(FUSION_PLUME_VERTEX).toContain("instanceMatrix");
  });

  it("enforces ObservatoryEngine duplicate controller disposal and teardown guard", () => {
    expect(engineSrc).toMatch(/if\s*\(existing\)\s*\{\s*if\s*\(existing !== ctrl\)\s*\{\s*ctrl\.dispose\(this\.ctx\);/);
    expect(engineSrc).toMatch(/this\.capturingWallpaper = false;\s*if\s*\(!this\.disposed\)\s*\{/);
  });

  it("enforces DarkForestScene 1936 shell causality, dt-scaled remnant spin, and idempotent Gaia scaling", () => {
    expect(darkForestSrc).toContain("!points.userData.darkForestScaled");
    expect(darkForestSrc).toContain("const showRadio = state.radioYear > 1936;");
    expect(darkForestSrc).toContain("this.spellRemnantGroup.rotation.z += dt * 0.48;");
  });

  it("populates SurfaceSkyScene dustVeilGroup and swings batched pendulums around local X only", () => {
    expect(surfaceSkySrc).toContain("this.dustVeilGroup.add(veil);");
    expect(surfaceSkySrc).toContain("dummy.rotation.set(swing, 0, 0);");
    expect(surfaceSkySrc).toContain("pendulumWiresInstanced");
    expect(surfaceSkySrc).toContain("pendulumBobsInstanced");
  });

  it("sets depthWrite: false on PocketUniverseScene portal material", () => {
    expect(pocketSrc).toMatch(/createPocketShaderMaterial\("pocket\.portal"[\s\S]*?depthWrite:\s*false/);
  });

  it("replaces solid black Death Line cone with shader wake and uses Math.abs(beta)", () => {
    expect(geoCosmosSrc).toContain("this.deathLineGroup.visible = Math.abs(beta) > 0.12;");
    expect(geoCosmosSrc).not.toContain('MeshBasicMaterial({ color: "#010205" })');
  });
});
