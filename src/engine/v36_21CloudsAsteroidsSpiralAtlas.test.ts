import { describe, expect, it } from "vitest";
import { EARTH_CLOUDS_FRAGMENT } from "./shaders/planet";

describe("v36.21 4K Earth Cloud Filaments, Micro-Asteroid Scale & Spiral Galaxy Atlas", () => {
  it("injects multi-octave turbulent cumulus/cyclone filament detail into EARTH_CLOUDS_FRAGMENT", () => {
    const octaves = EARTH_CLOUDS_FRAGMENT.match(/noise2\(vUv \* vec2\(/g) ?? [];
    expect(octaves.length).toBeGreaterThanOrEqual(3);
    const gate = EARTH_CLOUDS_FRAGMENT.match(/smoothstep\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*cRaw/);
    expect(gate).not.toBeNull();
    expect(Number(gate?.[1])).toBeGreaterThanOrEqual(0.14);
    expect(Number(gate?.[1])).toBeLessThan(Number(gate?.[2]));
  });
});
