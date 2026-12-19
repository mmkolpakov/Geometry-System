import { describe, expect, it } from "vitest";
import { solarEraForYears } from "../domain/constants";
import { AUDIO_THEME_IDS } from "../state/observatoryStore";
import planetShaderSrc from "./shaders/planet.ts?raw";
import photoidSceneSrc from "./scenes/PhotoidTimeScene.ts?raw";
import warshipsScriptSrc from "../../scripts/build-warships-blender.py?raw";
import heroesScriptSrc from "../../tools/blender/build_v16_heroes.py?raw";

describe("v30.0.0 Dynamic Eclipses, Epoch Sync, Act 06 Canon, Blender Smooth Normals & 9-Track Score", () => {
  it("maps J2000-relative solarYears cleanly to canonical Solar System eras", () => {
    expect(solarEraForYears(26.952)).toBe("real-2026");
    expect(solarEraForYears(69.9)).toBe("real-2026");
    expect(solarEraForYears(70)).toBe("crisis-deterrence");
    expect(solarEraForYears(208.5)).toBe("crisis-deterrence");
    expect(solarEraForYears(270)).toBe("bunker-era");
    expect(solarEraForYears(368.5)).toBe("bunker-era");
  });

  it("removes redundant miniature Solar System planets from Act 06 Photoid strike", () => {
    expect(photoidSceneSrc).not.toContain("systemPlanets");
    expect(photoidSceneSrc).not.toContain("mars.webp");
    expect(photoidSceneSrc).not.toContain("earth.webp");
    expect(photoidSceneSrc).not.toContain("saturn.jpg");
    expect(photoidSceneSrc).toContain("companionStars");
  });

  it("implements analytical ray-sphere eclipses, Blood Moon Rayleigh refraction & planetshine", () => {
    expect(planetShaderSrc).toContain("computeSphereEclipse");
    expect(planetShaderSrc).toContain("MOON_SURFACE_FRAGMENT");
    expect(planetShaderSrc).toContain("uIsEarthMoon");
    expect(planetShaderSrc).toContain("uPlanetshineColor");
    expect(planetShaderSrc).toContain("uMoonWorldPos");
    expect(planetShaderSrc).toContain("uShadowMoonPos");
  });

  it("enforces smooth angle-based normals on warships and single canonical Blender ownership", () => {
    expect(warshipsScriptSrc).toContain("poly.use_smooth = True");
    expect(warshipsScriptSrc).toContain("set_sharp_from_angle");
    expect(warshipsScriptSrc).toContain("WEIGHTED_NORMAL");
    const tasksBlock = heroesScriptSrc.slice(heroesScriptSrc.indexOf("def main()"));
    expect(tasksBlock).not.toContain('"dreadnought_hero"');
    expect(tasksBlock).not.toContain('"natural_selection_cruiser"');
    expect(tasksBlock).not.toContain('"curvature_halo"');
  });

  it("wires all 9 concert soundtrack cues + auto in AUDIO_THEME_IDS", () => {
    expect(AUDIO_THEME_IDS).toHaveLength(10);
    expect(AUDIO_THEME_IDS).toContain("red-coast-elegy");
    expect(AUDIO_THEME_IDS).toContain("droplet-menace");
    expect(AUDIO_THEME_IDS).toContain("bunker-requiem");
    expect(AUDIO_THEME_IDS).toContain("arrival-eternity");
  });
});
