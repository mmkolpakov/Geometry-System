import { describe, expect, it } from "vitest";
import { OBSERVATORY_ACTS } from "../content/acts";
import { filterSagaActs, SAGA_SPATIAL_NODES } from "../ui/SagaMapOverlay";
import assetRegistrySrc from "./assetRegistry.ts?raw";
import planetBuilderSrc from "./scenes/solar/SolarPlanetBuilder.ts?raw";
import modalSrc from "../ui/components/ModalDialog.tsx?raw";

describe("v36.22 Full-Bleed Milky Way Galaxy Atlas, High-Poly Moon & Warm Obsidian Chrome", () => {
  it("upgrades sphere geometry resolution and assigns sphereHigh to Earth's Moon to eliminate lunar faceting", () => {
    const highMatch = assetRegistrySrc.match(/new THREE\.SphereGeometry\(1,\s*(\d+),\s*(\d+)\)/);
    expect(highMatch).not.toBeNull();
    expect(Number(highMatch![1])).toBeGreaterThanOrEqual(64);
    expect(Number(highMatch![2])).toBeGreaterThanOrEqual(40);
    expect(planetBuilderSrc).toContain('ms.id === "moon" ? assets.sphereHigh : assets.sphereMed');
  });

  it("supports full-bleed modal layout for the Spatial Galaxy Atlas and keeps all 10 chapters indexed", () => {
    expect(modalSrc).toContain("fullBleed");
    expect(modalSrc).toContain("obs-modal-fullbleed");
    expect(SAGA_SPATIAL_NODES).toHaveLength(OBSERVATORY_ACTS.length);
    expect(filterSagaActs("R06", "en").map((a) => a.id)).toEqual(["photoid-time"]);
  });
});
