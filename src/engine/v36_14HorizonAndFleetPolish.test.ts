import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  POCKET647_HORIZON_HAZE_COOL,
  POCKET647_HORIZON_HAZE_WARM,
} from "./scenes/PocketUniverseScene";
import { shouldEmitSecondarySolarLabel } from "./scenes/solar/SolarLabels";
import { buildDoomsdayFleet } from "./spacecraftModels";

describe("v36.14 horizon continuity, clean console solar labels & fleet metallic specular", () => {
  it("shares finite golden-hour horizon haze tuples between sky dome and hills skirt", () => {
    expect(POCKET647_HORIZON_HAZE_WARM).toHaveLength(3);
    expect(POCKET647_HORIZON_HAZE_COOL).toHaveLength(3);
    for (const c of [...POCKET647_HORIZON_HAZE_WARM, ...POCKET647_HORIZON_HAZE_COOL]) {
      expect(Number.isFinite(c)).toBe(true);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(1);
    }
    // Warm sunset haze must stay warmer (red > blue) than cool twilight
    expect(POCKET647_HORIZON_HAZE_WARM[0]).toBeGreaterThan(
      POCKET647_HORIZON_HAZE_WARM[2],
    );
  });

  it("keeps Act 01 Console L1/L2 overview clean of unselected probe labels while emitting them when selected or in L3", () => {
    expect(
      shouldEmitSecondarySolarLabel(
        { hudCollapsed: false, depth: "L1", selectedSolarBody: "earth" },
        "jwst",
        false,
      ),
    ).toBe(false);
    expect(
      shouldEmitSecondarySolarLabel(
        { hudCollapsed: false, depth: "L2", selectedSolarBody: "earth" },
        "halley",
        false,
      ),
    ).toBe(false);
    expect(
      shouldEmitSecondarySolarLabel(
        { hudCollapsed: false, depth: "L1", selectedSolarBody: "jwst" },
        "jwst",
        false,
      ),
    ).toBe(true);
    expect(
      shouldEmitSecondarySolarLabel(
        { hudCollapsed: false, depth: "L3", selectedSolarBody: "earth" },
        "jwst",
        false,
      ),
    ).toBe(true);
    expect(
      shouldEmitSecondarySolarLabel(
        { hudCollapsed: false, depth: "L3", selectedSolarBody: "earth" },
        "jwst",
        true,
      ),
    ).toBe(false);
  });

  it("gives the Doomsday Fleet instanced warships crisp metallic specular and rim visibility", () => {
    const fleet = buildDoomsdayFleet(null, null);
    const mat = fleet.fleetHulls.material as THREE.MeshStandardMaterial;
    expect(mat.metalness).toBeGreaterThanOrEqual(0.7);
    expect(mat.roughness).toBeLessThanOrEqual(0.26);
    expect(mat.emissiveIntensity).toBeGreaterThan(0.2);
  });
});
