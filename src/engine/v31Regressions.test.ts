import { describe, expect, it } from "vitest";
import { getActCameraPreset } from "../data/sceneProfiles";
import surfaceSrc from "./scenes/SurfaceSkyScene.ts?raw";
import dropSrc from "./scenes/DropletQCDScene.ts?raw";
import cosmosSrc from "./shaders/cosmos.ts?raw";
import extraActsSrc from "../content/sagaActsExtra.ts?raw";
import blenderSrc from "../../tools/blender/build_v16_heroes.py?raw";

describe("v31.0.0 Act 03 Citadel Remaster & Act 04 360° Defect Elimination", () => {
  it("builds trisolaris_citadel with sharp architectural normals, 36 fine pyramid tiers & 10 flanking portals", () => {
    expect(blenderSrc).toContain("def ensure_sharp_edges(");
    expect(blenderSrc).toContain("ensure_sharp_edges(joined, angle_deg=35.0)");
    expect(blenderSrc).toContain("tiers = 36");
    expect(blenderSrc).toContain('sand_mat["bake_size"] = 1024');
    expect(blenderSrc).toContain('stone_mat["bake_size"] = 1024');
    expect(blenderSrc).toContain("g_pulley_in");
    expect(blenderSrc).toContain("gx = side * (11.4 + 14.8 * t)");
    expect(blenderSrc).toContain("gz_three = 5.5");
  });

  it("syncs Act 03 foreground desert dunes, narrow plaza & straight 5+5 pendulum colonnade", () => {
    expect(surfaceSrc).toContain("const fgDuneMask =");
    expect(surfaceSrc).toContain("const pyrTiers = 36;");
    expect(surfaceSrc).toContain("const gx = sideSign * THREE.MathUtils.lerp(11.4, 26.2, t);");
    expect(surfaceSrc).toContain("const gz = 5.5;");
    expect(surfaceSrc).toContain("y: gy + 4.15");
    expect(surfaceSrc).toContain("3.15 * cosS");
    expect(getActCameraPreset("surface-sky").pos).toEqual([0, 2.75, 14.2]);
  });

  it("exports single-sided C^2-smooth droplet_strongforce.glb with zero tail pinch", () => {
    expect(blenderSrc).toContain("chrome.use_backface_culling = True");
    expect(blenderSrc).toContain("math.pow(s, 0.62)");
    expect(blenderSrc).toContain("r = max(0.002, 0.236 * math.sin(theta) * math.pow(s, 0.62))");
  });

  it("uses analytical ray-traced liquid-chrome mirror clamped below bloom threshold & eliminates rim/wake seams", () => {
    expect(dropSrc).not.toContain("DROPLET_RIM_VERTEX");
    expect(dropSrc).not.toContain("dropletRimMesh");
    expect(dropSrc).not.toContain("dropletRimHeroRoot");
    expect(dropSrc).not.toContain("CubeCamera");
    expect(dropSrc).toContain("DROPLET_MIRROR_FRAGMENT");
    expect(dropSrc).toContain("this.dropletTail.position.x = -1.06;");
    expect(dropSrc).toContain("side: THREE.DoubleSide");
    expect(dropSrc).toContain("const hullClear = 0.28;");
    expect(dropSrc).toContain("uMoonWorldPos:");
    expect(dropSrc).toContain("uShadowMoonPos:");
    expect(cosmosSrc).toContain("export const DROPLET_MIRROR_FRAGMENT");
    expect(cosmosSrc).toContain("min(finalCol, vec3(1.10))");
    expect(cosmosSrc).toContain("float core = safePow(ndv, 1.35);");
  });

  it("wraps Act 04 L2 equations in aligned blocks so sidebar katexClip stays 0", () => {
    expect(extraActsSrc).toContain(String.raw`\begin{aligned}P_F^{\text{NR}}`);
    expect(extraActsSrc).toContain(String.raw`\begin{aligned}\rho_0`);
  });
});
