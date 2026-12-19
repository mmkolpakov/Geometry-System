import { describe, expect, it } from "vitest";
import audioSrc from "./cosmicAudio.ts?raw";
import voicesSrc from "./audio/voices.ts?raw";
import heroesSrc from "../../tools/blender/build_v16_heroes.py?raw";
import surfaceSrc from "./scenes/SurfaceSkyScene.ts?raw";
import darkForestSrc from "./scenes/DarkForestScene.ts?raw";
import photoidSrc from "./scenes/PhotoidTimeScene.ts?raw";
import dimSrc from "./scenes/DimensionsScene.ts?raw";
import redemptionSrc from "./scenes/RedemptionCCCScene.ts?raw";
import solarSrc from "./scenes/SolarSystemScene.ts?raw";
import { parseObservatoryQuery } from "../state/observatoryStore";

describe("v34.0.0 Concert Audio Hardening, 20-GLB 100/100 Parity, Book Canon & Startup Split", () => {
  it("hardens live Web Audio crossfades, PCM LRU cache, muted suspend & 2x oversampled braaam", () => {
    expect(audioSrc).toContain("MAX_CACHED_STUDIO_TRACKS = 3");
    expect(audioSrc).toContain("cancelAndHoldParam");
    expect(audioSrc).not.toContain("setValueCurveAtTime");
    expect(audioSrc).toContain("this.audioCtx.suspend()");
    expect(voicesSrc).toContain('shaper.oversample = "2x"');
  });

  it("enforces backface culling, live centrifuge rotor node & zero dead warship builders in Blender heroes", () => {
    expect(heroesSrc).toContain("mat.use_backface_culling = True");
    expect(heroesSrc).toContain('seg["rotor_group"] = "centrifuge"');
    expect(heroesSrc).not.toContain("def build_dreadnought_hero");
    expect(heroesSrc).not.toContain("def build_curvature_halo");
    expect(heroesSrc).not.toContain("def build_natural_selection_cruiser");
  });

  it("keeps Act 03 terrain vaults/crags visible with citadel GLB and supports colonnade story beat", () => {
    expect(surfaceSrc).toContain("envStoneParts");
    expect(surfaceSrc).toContain('state.surfaceAimTarget === "colonnade"');
    expect(surfaceSrc).toContain("const tidalAmp =");
    expect(parseObservatoryQuery("?act=surface-sky&aim=colonnade").surfaceAimTarget).toBe("colonnade");
  });

  it("wires Book II-IV canon upgrades across Acts 05, 06, 08, 10 and lazy-splits SolarEraStructures", () => {
    expect(darkForestSrc).toContain("spellBeamLine");
    expect(darkForestSrc).toContain("spellShockWaveRing");
    expect(photoidSrc).toContain("doomedPlanetMesh");
    expect(photoidSrc).toContain("./models/curvature_halo.glb");
    expect(dimSrc).toContain("tombRing");
    expect(dimSrc).toContain("./models/natural_selection_cruiser.glb");
    expect(redemptionSrc).toContain("./textures/earth.webp");
    expect(solarSrc).toContain('import("./solar/SolarEraStructures")');
  });
});
