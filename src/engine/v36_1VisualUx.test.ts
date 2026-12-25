import { describe, expect, it } from "vitest";
import solarSrc from "./scenes/SolarSystemScene.ts?raw";
import spacecraftSrc from "./spacecraftModels.ts?raw";
import dropletSrc from "./scenes/DropletQCDScene.ts?raw";
import { DROPLET_MIRROR_FRAGMENT } from "./shaders/cosmos";
import inspectorSrc from "../ui/hud/HudInspector.tsx?raw";
import quietStorySrc from "../ui/hud/QuietStoryOverlay.tsx?raw";
import engineSrc from "./ObservatoryEngine.ts?raw";
import packageJson from "../../package.json";
import testMatrix from "../../docs/TEST_MATRIX.md?raw";
import uxMatrix from "../../docs/UX_UI_MATRIX.md?raw";

describe("v36.1.0 visual and UX regressions", () => {
  it("scopes secondary Solar System orbits to explicit close inspection and hides constellations on clean entry", () => {
    expect(solarSrc).toContain("shouldShowSecondaryOrbits");
    expect(solarSrc).toContain("state.solarFramePreset === \"earth\"");
    expect(solarSrc).toContain("SECONDARY_ORBIT_TARGET_IDS.has(state.selectedSolarBody)");
    expect(solarSrc).toContain("setConstellationsVisible");
    expect(solarSrc).toContain("state.selectedSolarBody.startsWith(\"comet-\")");
  });

  it("uses a sculpted deterministic fleet echelon and far-rank fade", () => {
    expect(spacecraftSrc).toContain("hashIndex(slot, 71)");
    expect(spacecraftSrc).toContain("Math.sin(tier * Math.PI)");
    expect(dropletSrc).toContain("new THREE.Vector3(-72, 20, -58)");
    expect(dropletSrc).toContain("THREE.MathUtils.clamp(1.0 - rankBend * 0.017, 0.50, 1.0)");
  });

  it("keeps the droplet glint safe and sunlit-only", () => {
    const specular = DROPLET_MIRROR_FRAGMENT.match(
      /safePow\(max\(0\.0,\s*dot\(N, H\)\),\s*([\d.]+)\)\s*\*\s*([\d.]+)/,
    );
    expect(specular).toBeTruthy();
    const glint = (cosine: number) => Math.max(0, cosine) ** Number(specular![1]) * Number(specular![2]);
    expect(glint(-1)).toBe(0);
    expect(glint(1)).toBeCloseTo(2.4);
    expect(glint(Math.cos(Math.PI / 18))).toBeLessThan(0.005);
  });

  it("reserves mobile controls space, scrolls story beats horizontally, and unclamps Tomoko", () => {
    expect(inspectorSrc).toContain("min-h-[132px] flex-1 overflow-y-auto");
    expect(inspectorSrc).toContain("flex-nowrap gap-1.5 overflow-x-auto");
    expect(inspectorSrc).toContain("md:flex-wrap md:overflow-visible");
    expect(inspectorSrc).not.toContain("mask-image:");
    expect(inspectorSrc).toContain("data-testid=\"inspector-replay-button\"");
    expect(quietStorySrc).not.toContain("line-clamp-3");
    expect(quietStorySrc).toContain("grid-cols-[minmax(0,1fr)_auto_auto_auto]");
  });

  it("synchronizes the release version", () => {
    const v = packageJson.version;
    expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    expect(engineSrc).toContain(`const APP_VERSION = "${v}"`);
    expect(testMatrix).toContain(`# Ephemeris v${v}`);
    expect(uxMatrix).toContain(`# Ephemeris v${v}`);
  });
});
