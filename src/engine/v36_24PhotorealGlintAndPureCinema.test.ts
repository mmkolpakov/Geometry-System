import { describe, expect, it } from "vitest";
import { EARTH_SURFACE_FRAGMENT, PLANET_BESPOKE_FRAGMENT } from "./shaders/planet";
import solarSrc from "./scenes/SolarSystemScene.ts?raw";

describe("v36.24 Photoreal Grazing Ocean Glint, Dual-Band Rayleigh Atmosphere & Pure Cinema 0s Orbits", () => {
  it("gates Earth ocean sun-glint with Fresnel grazing attenuation and dual-band Rayleigh/Mie limb scatter", () => {
    expect(EARTH_SURFACE_FRAGMENT).toContain("float grazing = smoothstep(");
    expect(EARTH_SURFACE_FRAGMENT).toContain("* grazing;");
    expect(EARTH_SURFACE_FRAGMENT).toContain("rimCrown");
    // Ensure ordered smoothstep on grazing
    const m = EARTH_SURFACE_FRAGMENT.match(/grazing\s*=\s*smoothstep\(\s*([0-9.]+)\s*,\s*([0-9.]+)/);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeLessThan(Number(m![2]));
  });

  it("deepens Jupiter spherical limb darkening and suppresses wireframe orbits during Quiet 0s pure cinema entry", () => {
    expect(PLANET_BESPOKE_FRAGMENT).toContain("scatterMix = 0.24;");
    expect(solarSrc).toContain("isPureCinemaEntry");
  });
});
