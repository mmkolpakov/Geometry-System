import { describe, expect, it } from "vitest";
import { EARTH_SURFACE_FRAGMENT } from "./shaders/planet";
import { WARP_METRIC_FRAGMENT, WORMHOLE_PORTAL_FRAGMENT } from "./shaders/cosmos";
import solarSrc from "./scenes/SolarSystemScene.ts?raw";
import eraSrc from "./scenes/solar/SolarEraStructures.ts?raw";
import surfaceSrc from "./scenes/SurfaceSkyScene.ts?raw";
import dropletSrc from "./scenes/DropletQCDScene.ts?raw";
import dimSrc from "./scenes/DimensionsScene.ts?raw";
import pocketSrc from "./scenes/PocketUniverseScene.ts?raw";

describe("v28.0.0 Deep Cinematography & All-10-Acts Bug Purge", () => {
  it("narrows Earth aurora oval to ISS photography scale (no hemispheric neon smudge)", () => {
    expect(EARTH_SURFACE_FRAGMENT).toContain("(absLat - 0.77) * 32.0");
    expect(EARTH_SURFACE_FRAGMENT).toContain("* 0.14;");
  });

  it("softens zodiacal ring and hides it on close-ups / presentation mode", () => {
    const match = solarSrc.match(/radialFade\s*\*\s*([0-9.]+)/);
    expect(match).not.toBeNull();
    const alpha = Number(match?.[1]);
    expect(alpha).toBeGreaterThan(0);
    expect(alpha).toBeLessThanOrEqual(0.08);
    expect(solarSrc).toContain("elevFade");
    expect(solarSrc).toContain("THREE.MathUtils.smoothstep(camDistToSel");
    expect(solarSrc).toContain("state.presentationMode");
  });

  it("mounts Blender gravity_gw_frigate.glb & natural_selection_cruiser.glb for Gravity/Blue Space", () => {
    expect(eraSrc).toContain("./models/gravity_gw_frigate.glb");
    expect(eraSrc).toContain("./models/natural_selection_cruiser.glb");
  });

  it("fixes Act 03 shadow frustum/bias and keeps narrow colonnade plaza clear", () => {
    expect(surfaceSrc).toContain("shadow.bias = 0.00035");
    expect(surfaceSrc).toContain("sk.shadow.camera.updateProjectionMatrix()");
    expect(surfaceSrc).toContain("Math.abs(x), 27.5, 31.0");
  });

  it("caches Act 04 PMREM per scenario and keeps Droplet wake subtle", () => {
    expect(dropletSrc).not.toContain("refreshStride = 8");
    expect(dropletSrc).toContain("uOpacity: { value: 0.14 }");
  });

  it("removes warp eggshell contour, fixes Saturn ring depthWrite & 2D foil rim", () => {
    expect(WARP_METRIC_FRAGMENT).not.toContain("0.01 + 0.72 * rim");
    expect(dimSrc).toContain("alphaTest: 0.04");
    expect(dimSrc).not.toContain("rim * vec3(2.1, 2.4, 2.5)");
  });

  it("eliminates Portal 647 pixel snow with fwidth damping and enlarges Ecosphere 647", () => {
    expect(WORMHOLE_PORTAL_FRAGMENT).not.toContain("noise(dir * 34.0)");
    expect(WORMHOLE_PORTAL_FRAGMENT).toContain("fwidth(dir.x)");
    expect(pocketSrc).toContain("SphereGeometry(0.26, 28, 18)");
  });
});
