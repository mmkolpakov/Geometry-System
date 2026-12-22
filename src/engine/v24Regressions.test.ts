import { describe, expect, it } from "vitest";
import actRegistrySrc from "../ui/acts/actRegistry.tsx?raw";
import solarConfigSrc from "./scenes/solar/solarConfig.ts?raw";
import { PLANET_VISUALS } from "./scenes/solar/solarConfig";
import dropletSrc from "./scenes/DropletQCDScene.ts?raw";
import spacecraftSrc from "./spacecraftModels.ts?raw";
import hudTopBarSrc from "../ui/hud/HudTopBar.tsx?raw";
import threeSunsControlsSrc from "../ui/acts/ThreeSunsControls.tsx?raw";
import audioControlsSrc from "../ui/components/AudioControls.tsx?raw";

describe("v24.0.0 stack modernization & visual regressions", () => {
  it("imports DropletControls statically in actRegistry to eliminate Suspense HUD races", () => {
    expect(actRegistrySrc).toContain('import { DropletControls } from "./DropletControls";');
    expect(actRegistrySrc).not.toContain("lazy(");
  });

  it("uses earth.webp instead of legacy earth.png in solarConfig and DropletQCDScene", () => {
    expect(PLANET_VISUALS.earth.texFile).toBe("earth.webp");
    expect(solarConfigSrc).not.toContain("earth.png");
    expect(dropletSrc).toContain("./textures/earth.webp");
    expect(dropletSrc).not.toContain("earth.png");
  });

  it("renders atmospheric Jupiter shader and analytical liquid-chrome mirror (zero CubeCamera stalls)", () => {
    expect(dropletSrc).toContain("PLANET_BESPOKE_FRAGMENT");
    expect(dropletSrc).toContain("uPlanetKind: { value: 2 }");
    expect(dropletSrc).toContain("DROPLET_MIRROR_FRAGMENT");
    expect(dropletSrc).not.toContain("CubeCamera");
  });

  it("applies seeded per-instance alloy variation on fleetHulls and farHulls", () => {
    expect(spacecraftSrc).toContain("fleetHulls.setColorAt(nearIdx, tmpCol)");
    expect(spacecraftSrc).toContain("farHulls.setColorAt(farIdx, tmpCol)");
    expect(spacecraftSrc).toContain("fleetHulls.instanceColor.needsUpdate = true");
    expect(spacecraftSrc).toContain("farHulls.instanceColor.needsUpdate = true");
  });

  it("uses canonical lucide-react v1.94 icons instead of removed v0.x names", () => {
    expect(hudTopBarSrc).toContain("CircleQuestionMark");
    expect(hudTopBarSrc).not.toContain("HelpCircle");
    expect(threeSunsControlsSrc).toContain("ChartColumn");
    expect(threeSunsControlsSrc).not.toContain("BarChart3");
    expect(audioControlsSrc).toContain("AudioLines");
    expect(audioControlsSrc).not.toMatch(/import\s*\{[^}]*\bMusic\b[^}]*\}\s*from\s*"lucide-react"/);
  });
});
