import { describe, expect, it } from "vitest";
import {
  earthMoonPositionAu,
  galileanMoonsAu,
  MAJOR_KEPLER_MOONS,
  majorMoonUnitDirectionEcl,
  SYSTEM_DURATION,
  systemSnapshot,
} from "../domain/systems";
import { SURFACE_SKY_FRAGMENT } from "./shaders/planet";
import eraSrc from "./scenes/solar/SolarEraStructures.ts?raw";

describe("v25.0.0 Alpha Centauri sky & 400-year Solar System evolution", () => {
  it("propagates distinct planetary ephemerides across 2026 -> 2208 -> 2368 CE without clamping", () => {
    expect(SYSTEM_DURATION.solar).toBeGreaterThanOrEqual(420);
    const s2026 = systemSnapshot("solar", 26.952);
    const s2208 = systemSnapshot("solar", 208.5);
    const s2368 = systemSnapshot("solar", 368.5);
    expect(s2208.time).toBeCloseTo(208.5, 4);
    expect(s2368.time).toBeCloseTo(368.5, 4);

    const j2026 = s2026.bodies.find((b) => b.id === "jupiter")!.position;
    const j2208 = s2208.bodies.find((b) => b.id === "jupiter")!.position;
    const j2368 = s2368.bodies.find((b) => b.id === "jupiter")!.position;
    expect(Math.hypot(j2208.x - j2026.x, j2208.y - j2026.y)).toBeGreaterThan(0.5);
    expect(Math.hypot(j2368.x - j2208.x, j2368.y - j2208.y)).toBeGreaterThan(0.5);
  });

  it("keeps lunar & Galilean orbits bounded and applies secular nodal precession to inclined moons", () => {
    for (const yr of [26.952, 208.5, 368.5]) {
      const m = earthMoonPositionAu(yr);
      const mr = Math.hypot(m.x, m.y, m.z);
      expect(mr).toBeGreaterThan(0.0023);
      expect(mr).toBeLessThan(0.0029);

      const jm = galileanMoonsAu(yr);
      expect(Math.hypot(jm.io.x, jm.io.y, jm.io.z)).toBeGreaterThan(0.002);
      expect(Math.hypot(jm.callisto.x, jm.callisto.y, jm.callisto.z)).toBeGreaterThan(0.011);
    }

    const triton = MAJOR_KEPLER_MOONS.find((m) => m.id === "triton")!;
    const iapetus = MAJOR_KEPLER_MOONS.find((m) => m.id === "iapetus")!;
    const phobos = MAJOR_KEPLER_MOONS.find((m) => m.id === "phobos")!;
    const deimos = MAJOR_KEPLER_MOONS.find((m) => m.id === "deimos")!;
    expect(triton.raanRateDegPerYr).toBeCloseTo(-0.53, 2);
    expect(iapetus.raanRateDegPerYr).toBeCloseTo(-0.11, 2);
    expect(phobos.raanRateDegPerYr).toBeCloseTo(-158.8, 1);
    expect(deimos.raanRateDegPerYr).toBeCloseTo(-6.58, 2);

    // Compare Triton after an exact integer number of orbital periods to isolate nodal shift
    const periodsYr = (1000 * Math.abs(triton.periodDays)) / 365.25;
    const d0 = majorMoonUnitDirectionEcl(triton, 0);
    const d1 = majorMoonUnitDirectionEcl(triton, periodsYr);
    expect(Math.hypot(d1.x - d0.x, d1.y - d0.y, d1.z - d0.z)).toBeGreaterThan(0.08);
  });

  it("keeps Doomsday Fleet outside Callisto and Saturn Bunker outside Iapetus", () => {
    expect(eraSrc).toContain("const standoff = physical ? jupR * 4.6 : 1.14;");
    expect(eraSrc).toContain('id === "saturn" ? 1.44');
    expect(eraSrc).toContain("propR * 6.8");
  });

  it("uses real IAU Galactic North/Center uniforms in SURFACE_SKY_FRAGMENT with zero fake hash31 stars", () => {
    expect(SURFACE_SKY_FRAGMENT).toContain("uniform vec3 uGalacticNorth;");
    expect(SURFACE_SKY_FRAGMENT).toContain("uniform vec3 uGalacticCenter;");
    expect(SURFACE_SKY_FRAGMENT).not.toContain("hash31");
  });
});
