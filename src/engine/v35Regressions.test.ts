import { describe, expect, it } from "vitest";
import workerHookSrc from "../hooks/usePhysicsWorker.ts?raw";
import registrySrc from "./assetRegistry.ts?raw";
import engineSrc from "./ObservatoryEngine.ts?raw";
import audioSrc from "./cosmicAudio.ts?raw";
import pocketSrc from "./scenes/PocketUniverseScene.ts?raw";
import dimSrc from "./scenes/DimensionsScene.ts?raw";
import cosmosSrc from "./shaders/cosmos.ts?raw";
import blenderHeroSrc from "../../tools/blender/build_v16_heroes.py?raw";
import pocketBlenderSrc from "../../scripts/build-pocket647-blender.py?raw";
import concertBuildSrc from "../../scripts/build-concert-tracks.mjs?raw";
import concertRenderSrc from "../../scripts/render_concert_tracks.py?raw";
import dockSrc from "../ui/hud/HudCanvasDock.tsx?raw";
import hudSrc from "../ui/ObservatoryHUD.tsx?raw";
import appSrc from "../App.tsx?raw";
import geoSceneSrc from "./scenes/GeometryCosmosScene.ts?raw";
import sliderSrc from "../ui/components/SliderControl.tsx?raw";
import tourSrc from "../ui/OnboardingTour.tsx?raw";

describe("v35.0.0 Cycle 14 — Universe 647 3D Sanctuary, Starry Night 2D Collapse, Bevel Bakes & Concert VBR", () => {
  it("syncs Trisolaris worker simulation pace with nbody3d.ts & trims unused meshopt decoder", () => {
    expect(workerHookSrc).toContain("const TRISOLARIS_STEP_DT = 0.009;");
    expect(workerHookSrc).toContain("const TRISOLARIS_STEP_INTERVAL_MS = 24;");
    expect(registrySrc).toContain("getPastoralEnvMap(");
    expect(registrySrc).not.toContain("meshopt_decoder");
    expect(engineSrc).toContain("private currentEnvPreset");
    expect(engineSrc).toContain("refreshEnvironment:");
    expect(audioSrc).toContain("if (this.studioActive && !playRelClock)");
  });

  it("encloses Mini-Universe 647 in an enterable 3D daylight pastoral sanctuary without stale envMap or wobble", () => {
    expect(pocketSrc).toContain('environmentPreset: "pastoral"');
    expect(pocketSrc).toContain("PASTORAL_SKY_FRAGMENT");
    expect(pocketSrc).toContain("HILLS_SKIRT_FRAGMENT");
    expect(pocketSrc).toContain("BROOK_WATER_FRAGMENT");
    expect(pocketSrc).toContain("WIND_FLORA_VERTEX");
    expect(pocketSrc).toContain("this.sanctuaryGroup.rotation.y = 0;");
    expect(pocketSrc).not.toContain("envMap: ctx.assets.envMap");
    expect(cosmosSrc).toContain("gl_FrontFacing");
    expect(pocketBlenderSrc).toContain("def add_bm_gable_prism(");
    expect(pocketBlenderSrc).toContain("def add_leaf_clump(");
    expect(pocketBlenderSrc).toContain("AO_BAKE_SIZE = 512");
  });

  it("adds 3D->2D infall curtain, Pluto memorial vault & reduced-c wake to Act 08 and fixes Citadel bevel bake order", () => {
    expect(dimSrc).toContain("this.infallCurtain");
    expect(dimSrc).toContain("./models/pluto_vault_memorial.glb");
    expect(dimSrc).toContain("this.haloWakeMat");
    expect(cosmosSrc).toContain("uniform vec3 uSunWorldPos;");
    const bakeIdx = blenderHeroSrc.indexOf('bpy.ops.object.bake(type="NORMAL"');
    const splitIdx = blenderHeroSrc.indexOf("ensure_sharp_edges(joined, angle_deg=35.0)");
    expect(bakeIdx).toBeGreaterThan(0);
    expect(splitIdx).toBeGreaterThan(bakeIdx);
  });

  it("renders concert tracks with expressive bow vibrato, brass cuivre, ITD staging & LAME VBR Q5", () => {
    expect(concertRenderSrc).toContain("expressive_bow: bool = False");
    expect(concertRenderSrc).toContain("cuivre: bool = False");
    expect(concertRenderSrc).toContain("itd_samp =");
    expect(concertBuildSrc).toContain('"-q:a"');
    expect(concertBuildSrc).toContain('"5"');
  });

  it("exposes browser fullscreen toggle in canvas dock, presentation toolbar & KeyF shortcut", () => {
    expect(dockSrc).toContain('data-testid="fullscreen-button"');
    expect(dockSrc).toContain("useBrowserFullscreen");
    expect(hudSrc).toContain('data-testid="presentation-fullscreen-button"');
    expect(appSrc).toContain('e.code === "KeyF"');
  });

  it("wires Cycle 15 Act 07 geodesic circle/5th-postulate probes, smooth displayK, mobile viewOffsetY & slider drag transparency", () => {
    expect(geoSceneSrc).toContain("rebuildCircleProbe(");
    expect(geoSceneSrc).toContain("rebuildParallelsProbe(");
    expect(geoSceneSrc).toContain("snapDisplayState(");
    expect(engineSrc).toContain("private viewOffsetY = 0;");
    expect(engineSrc).toContain("cursor-grabbing");
    expect(sliderSrc).toContain("sliderDragging");
    expect(sliderSrc).toContain("zeroSnapTolerance");
    expect(tourSrc).toContain('e.key === "ArrowRight"');
  });
});
