import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  ALPHA_CEN_AB_PRESET,
  SOLAR_SYSTEM_PRESET,
  TRAPPIST_1_PRESET,
} from "../data/starSystems";
import { defaultImporterRegistry } from "../domain/importers/registry";
import { computeSolarFlyDirection } from "../engine/cameraRig";
import { parseObservatoryQuery } from "../state/observatoryStore";
import { formatStarSystemSpanAu } from "./hud/CompactScaleReadout";

describe("v36.56.0 Bunker Era Inward Framing, Dynamic Star-System AU Span & Importer Diagnostics", () => {
  it("frames Bunker Era shadow cities from outside/side looking inward toward Jupiter rather than away into empty space", () => {
    const jupiterPos = new THREE.Vector3(5.2, 0, 0);
    const bunkerPos = new THREE.Vector3(6.42, 0, 0); // Anti-solar shadow side of Jupiter
    const dir = computeSolarFlyDirection(bunkerPos, "bunker", new THREE.Vector3());
    const camPos = bunkerPos.clone().addScaledVector(dir, 0.95);

    // Camera sits outward from bunker (+X) so the view ray looks inward across the cylinders toward Jupiter,
    // and Jupiter projects onto the open left/center canvas (clear of the right-hand Inspector panel).
    const viewRay = bunkerPos.clone().sub(camPos).normalize();
    const toJupiter = jupiterPos.clone().sub(bunkerPos).normalize();
    const camRight = new THREE.Vector3().crossVectors(viewRay, new THREE.Vector3(0, 1, 0)).normalize();
    expect(viewRay.dot(toJupiter)).toBeGreaterThan(0.5);
    expect(camRight.dot(toJupiter)).toBeLessThan(-0.4);
    expect(dir.length()).toBeCloseTo(1.0, 5);
  });

  it("computes dynamic orbital AU spans for TRAPPIST-1, Alpha Centauri, and canonical Solar System presets", () => {
    expect(formatStarSystemSpanAu(SOLAR_SYSTEM_PRESET, false, "en", "AU")).toBe("0.4–170 AU");
    expect(formatStarSystemSpanAu(SOLAR_SYSTEM_PRESET, true, "ru", "а.е.")).toBe("0,4–30 а.е.");
    expect(formatStarSystemSpanAu(TRAPPIST_1_PRESET, false, "en", "AU")).toBe("0.01–0.06 AU");
    expect(formatStarSystemSpanAu(TRAPPIST_1_PRESET, false, "ru", "а.е.")).toBe("0,01–0,06 а.е.");
    const acSpan = formatStarSystemSpanAu(ALPHA_CEN_AB_PRESET, false, "en", "AU");
    expect(acSpan).not.toContain("170");
    expect(acSpan).toContain("AU");
  });

  it("distinguishes empty importer input from unrecognized payloads and lists StarSystemV1 + MissionPackV1", () => {
    const empty = defaultImporterRegistry.parseAuto("   ");
    expect(empty.ok).toBe(false);
    expect(empty.errors[0]?.message).toContain("Input is empty");

    const bad = defaultImporterRegistry.parseAuto("not-a-valid-format");
    expect(bad.ok).toBe(false);
    expect(bad.errors[0]?.message).toContain("StarSystemV1 JSON");
    expect(bad.errors[0]?.message).toContain("MissionPackV1 JSON");
  });

  it("binds era story-beat deep links to their canonical hero target body", () => {
    expect(parseObservatoryQuery("?act=red-coast&era=bunker-era").selectedSolarBody).toBe(
      "bunker-jupiter",
    );
    expect(parseObservatoryQuery("?act=red-coast&era=crisis-deterrence").selectedSolarBody).toBe(
      "space-elevator",
    );
    expect(parseObservatoryQuery("?act=red-coast&era=real-2026").selectedSolarBody).toBe("earth");
  });
});
