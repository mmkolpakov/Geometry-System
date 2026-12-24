import { describe, expect, it } from "vitest";
import solarSrc from "./scenes/SolarSystemScene.ts?raw";
import spacecraftSrc from "./spacecraftModels.ts?raw";
import dropletSrc from "./scenes/DropletQCDScene.ts?raw";
import cosmosSrc from "./shaders/cosmos.ts?raw";
import inspectorSrc from "../ui/hud/HudInspector.tsx?raw";
import quietStorySrc from "../ui/hud/QuietStoryOverlay.tsx?raw";
import pocketSrc from "./scenes/PocketUniverseScene.ts?raw";
import engineSrc from "./ObservatoryEngine.ts?raw";
import packageJson from "../../package.json";
import testMatrix from "../../docs/TEST_MATRIX.md?raw";
import uxMatrix from "../../docs/UX_UI_MATRIX.md?raw";

describe("v36.1.0 visual and UX regressions", () => {
  it("scopes secondary Solar System orbits to close inspection", () => {
    expect(solarSrc).toContain("lastNearPlanetOrbits");
    expect(solarSrc).toContain("state.solarFramePreset === \"earth\"");
    expect(solarSrc).toContain("prevCamDist < 5.5");
    expect(solarSrc).toContain("state.selectedSolarBody.startsWith(\"comet-\")");
  });

  it("uses a sculpted deterministic fleet echelon and far-rank fade", () => {
    expect(spacecraftSrc).toContain("hashIndex(slot, 71)");
    expect(spacecraftSrc).toContain("Math.sin(tier * Math.PI)");
    expect(dropletSrc).toContain("new THREE.Vector3(-72, 20, -58)");
    expect(dropletSrc).toContain("THREE.MathUtils.clamp(1.0 - rankBend * 0.017, 0.50, 1.0)");
  });

  it("keeps the droplet glint safe and sunlit-only", () => {
    expect(cosmosSrc).toContain(
      "safePow(max(0.0, dot(N, H)), 320.0) * 1.70",
    );
    expect(cosmosSrc).toContain(
      "vec3(1.0, 0.95, 0.86) * safePow(1.0 - ndv, 5.0) * sunWrap * sunWrap * 0.34",
    );
  });

  it("tightens mobile controls, fades story beats, and unclamps desktop Tomoko", () => {
    expect(inspectorSrc).toContain("flex-initial md:flex-1");
    expect(inspectorSrc).toContain("max-sm:pr-6");
    expect(inspectorSrc).toContain("mask-image:linear-gradient(to_right,black_calc(100%_-_24px),transparent)");
    expect(inspectorSrc).toContain("mt-1.5 pt-1.5");
    expect(quietStorySrc).toContain("sm:line-clamp-2 lg:line-clamp-none");
  });

  it("clears the portal3d pocket ecosphere label", () => {
    expect(pocketSrc).toContain("this.ecoWorldPos.x += 0.32");
  });

  it("synchronizes the release version", () => {
    const v = packageJson.version;
    expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    expect(engineSrc).toContain(`const APP_VERSION = "${v}"`);
    expect(testMatrix).toContain(`# Ephemeris v${v}`);
    expect(uxMatrix).toContain(`# Ephemeris v${v}`);
  });
});
