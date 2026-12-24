import { describe, expect, it } from "vitest";
import { EARTH_CLOUDS_FRAGMENT } from "./shaders/planet";

describe("v36.21 4K Earth Cloud Filaments, Micro-Asteroid Scale & Spiral Galaxy Atlas", () => {
  it("injects multi-octave turbulent cumulus/cyclone filament detail into EARTH_CLOUDS_FRAGMENT", () => {
    expect(EARTH_CLOUDS_FRAGMENT).toContain("noise2(vUv * vec2(72.0, 36.0))");
    expect(EARTH_CLOUDS_FRAGMENT).toContain("noise2(vUv * vec2(340.0, 170.0)");
    const gate = EARTH_CLOUDS_FRAGMENT.match(/smoothstep\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*cRaw/);
    expect(gate).not.toBeNull();
    expect(Number(gate?.[1])).toBeLessThan(Number(gate?.[2]));
  });
});
