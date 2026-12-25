import builder from "./scenes/solar/SolarPlanetBuilder.ts?raw";
import belts from "./scenes/solar/SolarBeltBuilder.ts?raw";
import satellites from "./scenes/solar/SolarSatellitesController.ts?raw";
import atlas from "../ui/SagaMapOverlay.tsx?raw";
import { expect, it } from "vitest";

it("propagates both inclined belts from a shared frame clock without CPU relayout", () => {
  expect(builder).toContain("uDeltaYr.value = deltaYr");
  expect(belts).toContain("aOrb2.y + uDeltaYr * aOrb2.z");
  expect(belts).toContain("sin(2.0 * M)");
  expect(belts).toContain("export function createBelt");
  expect(builder).toContain("buildCeresAndBeltsInModule");
  expect(builder).not.toMatch(/lastBeltLayoutMs|layoutBeltInstances/);
});

it("does not throttle satellite matrices by wall time", () => {
  expect(satellites).not.toMatch(/lastOrbitalsUpdateMs|updateRateMs\s*=.*45/);
});

it("uses chapter WebPs and separate mobile atlas views", () => {
  expect(atlas).toMatch(/\.\/images\/chapters\/\$\{item.id\}\.webp/);
  expect(atlas).not.toContain("ACT_ORB_STYLES");
  expect(atlas).toContain('setMobileTab("list")');
  expect(atlas).toContain('mobileTab === "map"');
});
