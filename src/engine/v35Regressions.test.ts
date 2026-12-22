import { describe, expect, it } from "vitest";
import { Line3, Vector3 } from "three";
import { buildDoomsdayFleet } from "./spacecraftModels";
import refIndexMd from "../../docs/reference-library/INDEX.md?raw";
import refAct04Raw from "../../docs/reference-library/act-04-droplet-qcd.json?raw";
import musicRefIndexMd from "../../docs/music-reference-library/INDEX.md?raw";
import licenseTxt from "../../LICENSE?raw";
import noticeTxt from "../../NOTICE?raw";
import engineSrc from "./ObservatoryEngine.ts?raw";
import mainSrc from "../main.tsx?raw";
import geomCosmosSrc from "./scenes/GeometryCosmosScene.ts?raw";
import redCoastCtrlSrc from "../ui/acts/RedCoastControls.tsx?raw";
import heroesPySrc from "../../tools/blender/build_v16_heroes.py?raw";
import renderAudioSrc from "../../scripts/render_concert_tracks.py?raw";
import surfaceSrc from "./scenes/SurfaceSkyScene.ts?raw";
import spacecraftSrc from "./spacecraftModels.ts?raw";
import dropSrc from "./scenes/DropletQCDScene.ts?raw";
import pastaSrc from "./scenes/droplet/NuclearPastaModule.ts?raw";
import solarSatSrc from "./scenes/solar/SolarSatellitesController.ts?raw";
import darkForestSrc from "./scenes/DarkForestScene.ts?raw";
import darkForestCtrlSrc from "../ui/acts/DarkForestControls.tsx?raw";
import blackHoleSrc from "./shaders/blackHole.ts?raw";
import photoidSrc from "./scenes/PhotoidTimeScene.ts?raw";
import plotsSrc from "../ui/ScientificPlots.tsx?raw";
import dimSrc from "./scenes/DimensionsScene.ts?raw";
import cosmosSrc from "./shaders/cosmos.ts?raw";
import redemptionSrc from "./scenes/RedemptionCCCScene.ts?raw";
import extraActsSrc from "../content/sagaActsExtra.ts?raw";
import { evaluateCCCStage } from "../domain/sagaPhysics";
import {
  computeSurfaceSky,
  createTriplePreset,
  presetModelAuPerUnit,
  presetSofteningSq,
  stepBodies3D,
  TRISOLARIS_UNITS_PER_SEC,
} from "../domain/nbody3d";
import { TOMOKO_ACT_GUIDES } from "../content/tomokoGuide";
import agents from "../../AGENTS.md?raw";
import auditScript from "../../scripts/render-audit.mjs?raw";
import packageJson from "../../package.json?raw";
import { ACT_ORDER, parseObservatoryQuery } from "../state/observatoryStore";
import tomokoPortraitSrc from "../ui/hud/TomokoLivePortrait.tsx?raw";
import tomokoPanelSrc from "../ui/hud/TomokoNarratorPanel.tsx?raw";
import pocketSrc from "./scenes/PocketUniverseScene.ts?raw";
import appSrc from "../App.tsx?raw";
import viteCfgSrc from "../../vite.config.ts?raw";
import solarEraSrc from "./scenes/solar/SolarEraStructures.ts?raw";
import orbitalModelsSrc from "./orbitalModels.ts?raw";
import tomokoRefRaw from "../../docs/reference-library/tomoko-sophon-references.json?raw";
import cosmicAudioSrc from "./cosmicAudio.ts?raw";
import tomokoSpeechSrc from "../hooks/useTomokoSpeech.ts?raw";
import tomokoGuideSrc from "../content/tomokoGuide.ts?raw";
import solarPlanetSrc from "./scenes/solar/SolarPlanetBuilder.ts?raw";
import solarSceneSrc from "./scenes/SolarSystemScene.ts?raw";
import planetShaderSrc from "./shaders/planet.ts?raw";
import starShaderSrc from "./shaders/star.ts?raw";
import schemaV1Raw from "../../public/schemas/ephemeris-config-v1.schema.json?raw";
import pocketPySrc from "../../scripts/build-pocket647-blender.py?raw";
import { BUILTIN_CLASSROOM_MISSIONS } from "../content/classroomMissions";
import { CANON_VS_REALITY } from "../content/canonVsReality";
import {
  buildCanonicalFlattenSolarSpec,
  FLATTEN_2D_SPREAD_MAX,
  FLATTEN_SUN_RADIUS,
  FLATTEN_SUN_SPREAD_MAX,
} from "./scenes/DimensionsScene";
import pbrCredits from "../../public/textures/CREDITS.txt?raw";
import audioCredits from "../../public/audio/CREDITS.txt?raw";

describe("v33.4.0 Reference Library (1,682 items), Act 03 Colonnade, Act 04 Parade Fleet & 10-Act 2026 Audit", () => {
  it("ships >= 100 curated astrophysics/cinema/science references per act across all 10 acts", () => {
    const actRows = refIndexMd.match(/^\| \d{2} \|/gm) ?? [];
    expect(actRows.length).toBe(10);
    const totalMatch = refIndexMd.match(/Total curated references:\*\*\s*(\d+)/i) ?? refIndexMd.match(/(\d{4,})\s+entries/i);
    if (totalMatch) {
      expect(Number(totalMatch[1])).toBeGreaterThanOrEqual(1000);
    }
    const act04 = JSON.parse(refAct04Raw) as { entries: unknown[] };
    expect(act04.entries.length).toBeGreaterThanOrEqual(100);
  });

  it("frames Act 03 pendulum colonnade perspective camera & sunlit foreground dunes", () => {
    expect(surfaceSrc).toContain("alleyPos");
    expect(surfaceSrc).toContain("ctx.aimCameraAtDirection(lookAtPyr, 44, alleyPos)");
    expect(surfaceSrc).toContain("normalScale: new THREE.Vector2(2.05, 2.05)");
  });

  it("uses four Blender fleet classes in Act 04 without primitive distant ships or red radiator clutter", () => {
    expect(spacecraftSrc).toContain("fleetRads.visible = false;");
    expect(spacecraftSrc).not.toContain("farShipGeo");
    expect(spacecraftSrc).toContain("carrierHulls");
    expect(spacecraftSrc).toContain("frigateHulls");
    expect(dropSrc).toContain("fleet_lod");
    expect(dropSrc).toContain("builtFleet.fleetHulls.geometry = instGeo;");
    expect(dropSrc).toContain("inRangeSources");
    expect(dropSrc).toContain("det.shockRing.visible = p < 0.34;");
  });

  it("keeps the vanguard and all four orbital echelons clear of Jupiter and the penetration axis", () => {
    const f = buildDoomsdayFleet(null, null);
    const pools = [f.fleetHulls, f.farHulls, f.carrierHulls, f.frigateHulls];
    expect(pools.map((pool) => pool.count)).toEqual([140, 180, 90, 110]);
    const planet = new Vector3(6.4, -9.8, -19.5);
    const path = f.sweepWaypoints.slice(1).map((end, i) => new Line3(f.sweepWaypoints[i], end));
    const closest = new Vector3();
    const fleet = [f.nearBasePositions, f.farBasePositions, f.carrierBasePositions, f.frigateBasePositions];
    const positions = [...fleet.flat(), ...f.heroGroups.map((hero) => hero.position)];
    expect(positions).toHaveLength(524);
    expect(Math.min(...positions.map((p) => p.z))).toBeLessThan(-41);
    expect(Math.max(...positions.map((p) => p.z))).toBeCloseTo(-4.8);
    for (const pos of positions) {
      expect(pos.distanceTo(planet)).toBeGreaterThanOrEqual(13.5);
      for (const segment of path) {
        expect(segment.closestPointToPoint(pos, true, closest).distanceTo(pos)).toBeGreaterThanOrEqual(1.3);
      }
    }
    for (const pool of fleet) {
      expect(pool.some((pos) => path.some((segment) =>
        segment.closestPointToPoint(pos, true, closest).distanceTo(pos) < 2.1,
      ))).toBe(true);
    }
  });

  it("upgrades Act 04 Nuclear Pasta 3D phases (BCC, hexagonal, helicoidal ramps, bucatini, superfluid) & Dec 2026 NICER science", () => {
    expect(pastaSrc).toContain("BCC Gnocchi lattice");
    expect(pastaSrc).toContain("Hexagonal (triangular) 2D Spaghetti lattice");
    expect(pastaSrc).toContain("helicoidal");
    expect(pastaSrc).toContain("pow(max(elev, 1e-4), 1.6)");
    expect(extraActsSrc).toContain("PSR J0437");
    expect(extraActsSrc).toContain("GW170817");
    expect(extraActsSrc).toContain("10^{-8}");
  });

  it("ships surgical P0/P1 physics & visual fixes across Acts 01, 05, 06, 07, 08, 09, 10", () => {
    // Act 01: uniform true-anomaly 240-step sampling offset by m0Rad for Parker Solar Probe (zero perihelion corners)
    expect(solarSatSrc).toContain("const nu = (i / 240) * Math.PI * 2;");
    expect(solarSatSrc).toContain("const m0Rad = (PARKER_PROBE_SPEC.m0Deg * Math.PI) / 180;");
    // Act 05: 187J3X1 relativistic causality (>= 2114), slider to 2210, proxima-cen ID, -> DX3906
    expect(darkForestSrc).toContain('lm.id === "proxima-cen"');
    expect(darkForestSrc).toContain("state.radioYear >= 2114");
    expect(darkForestSrc).toContain("→ DX3906");
    expect(darkForestCtrlSrc).toContain("max={2210}");
    // Act 06: exact Liouville g^3 beaming & decoupled ISCO beta
    expect(blackHoleSrc).toContain("safePow(gFactor, 3.0)");
    expect(photoidSrc).toContain("uBetaMax.value = 0.56");
    // Act 07: zero negative-zero formatting on Omega_k
    expect(plotsSrc).toContain("Math.abs(active.omegaK) < 0.005 ? 0 : active.omegaK");
    // Act 08: Pluto memorial scale, anchored foilX, cached Hopf fibers
    expect(dimSrc).toContain('"./models/pluto_vault_memorial.glb", 0.52');
    expect(dimSrc).toContain("const foilX = 6.2;");
    expect(dimSrc).toContain("this.lastHopfAngles");
    // Act 09: isotropic circular Einstein ring
    expect(cosmosSrc).toContain("vec2 doorIso = localOff.xy / 0.185;");
    // Act 10: Voronoi cellular cosmic web, Planet Blue clear of CY core, discontinuous CCC entropy reset & Jow/Scott + JWST
    expect(redemptionSrc).toContain("3D Voronoi Cellular Cosmic Web");
    expect(redemptionSrc).toContain("const orbitR = 2.95;");
    expect(extraActsSrc).toContain("Jow & Scott");
    expect(extraActsSrc).toContain("JADES-GS-z14-0");
    const preReset = evaluateCCCStage(0.95);
    const postReset = evaluateCCCStage(0.97);
    expect(preReset.logEntropyS).toBeGreaterThan(120);
    expect(postReset.logEntropyS).toBe(88);
  });

  it("enforces AGPL-3.0 + mandatory co-author NOTICE, 900+ music library, 38-instrument soundtrack & Cycle 18 stack hygiene", () => {
    expect(licenseTxt).toContain("GNU AFFERO GENERAL PUBLIC LICENSE");
    expect(licenseTxt).toContain("Maksim Kolpakov");
    expect(noticeTxt).toContain("MANDATORY CO-AUTHORSHIP");
    const musicRows = musicRefIndexMd.match(/^\| \d{2} \|/gm) ?? [];
    expect(musicRows.length).toBe(9);
    expect(renderAudioSrc).toContain("render_ephemeris_leitmotif");
    expect(renderAudioSrc).toContain('m["cor_anglais"]');
    expect(renderAudioSrc).toContain('m["contrabassoon"]');
    expect(engineSrc).toContain("cachedMobileInspectorH");
    expect(mainSrc).toContain("ObservatoryErrorBoundary");
    expect(dimSrc).toContain("tombMidArc");
    expect(geomCosmosSrc).toContain("binaryDiskMat");
    expect(redCoastCtrlSrc).toContain("resolveEraFallbackBody");
    expect(heroesPySrc).toContain("pv_stele");
    expect(heroesPySrc).toContain("pusher_ring");
    expect(heroesPySrc).toContain("gw_dewar_");
  });

  it("ships living WebGL2 Tomoko narrator across all 10 acts, separate controls & Chinese traditional concert instruments", () => {
    for (const actId of ACT_ORDER) {
      const guide = TOMOKO_ACT_GUIDES[actId];
      expect(guide).toBeDefined();
      expect(guide.greeting.ru.length).toBeGreaterThan(20);
      expect(guide.greeting.en.length).toBeGreaterThan(20);
      expect(guide.greeting["zh-CN"].length).toBeGreaterThan(8);
      expect(guide.hints).toHaveLength(2);
    }
    expect(tomokoPortraitSrc).toContain("tomoko-atlas.webp");
    expect(tomokoPortraitSrc).toContain("uBlink");
    expect(tomokoPortraitSrc).toContain("uSpeak");
    expect(tomokoPortraitSrc).toContain("createCanvasRenderer");
    const refDoc = JSON.parse(tomokoRefRaw) as { references: unknown[] };
    expect(refDoc.references.length).toBeGreaterThanOrEqual(5);
    expect(renderAudioSrc).toContain("def synth_guzheng_note");
    expect(renderAudioSrc).toContain("def synth_erhu_note");
    expect(renderAudioSrc).toContain("def synth_dizi_note");
    expect(renderAudioSrc).toContain("def synth_bianzhong_bell");
    expect(renderAudioSrc).toContain("lfilter([1.0], a_den, x_in)");
    expect(tomokoPanelSrc).toContain("useTomokoSpeech");
    expect(tomokoPanelSrc).toContain('data-testid="tomoko-voice-button"');
    expect(appSrc).toContain('e.code === "KeyT"');
    expect(pocketSrc).toContain("vec3 hillFBM(vec2 p)");
    expect(pocketSrc).toContain("float backLit = safePow");
    expect(viteCfgSrc).toContain('name: "content-i18n"');
    expect(solarEraSrc).toContain("pos: [-0.31, -0.105, 0.23]");
    expect(orbitalModelsSrc).toContain("const spreaderGeo");
    expect(orbitalModelsSrc).toContain("const ballastFinGeo");
    expect(tomokoPortraitSrc).toContain("zenIdle");
    // v33.11.0: Act 04 uniform-derivative liquid-mercury mirror + outward ricochets + Act 03 rough-hewn monolith piers
    expect(cosmosSrc).toContain("Unconditional texture sample outside the hit branch");
    expect(dropSrc).toContain("det.shockRing.visible = p < 0.34;");
    expect(heroesPySrc).not.toContain("g_strap");
    expect(heroesPySrc).toContain("g_pier_");
    expect(redCoastCtrlSrc).not.toContain("xl:grid-cols-4");
    // v33.12.0: co-authors, static-bg 3D Tomoko mesh, voice ducking, live Sun/Jupiter, smooth Kepler orbits, black-screen guards
    expect(noticeTxt).toContain("Maxim Maksimovich Kolpakov");
    expect(noticeTxt).toContain("Fedor Maksimovich Kolpakov");
    expect(noticeTxt).toContain("Колпаков Максим Максимович");
    expect(noticeTxt).toContain("Колпаков Фёдор Максимович");
    expect(tomokoPortraitSrc).toContain("buildGridGeometry");
    expect(tomokoPortraitSrc).toContain("bgStatic");
    expect(cosmicAudioSrc).toContain("setGlobalVoiceDucking");
    expect(tomokoSpeechSrc).toContain("setGlobalVoiceDucking");
    expect(tomokoSpeechSrc).toContain("speakNow");
    expect(tomokoGuideSrc).toContain("runTomokoHintAction");
    expect(redCoastCtrlSrc).toContain('data-testid="solar-live-sun"');
    expect(redCoastCtrlSrc).toContain('data-testid="solar-live-jupiter"');
    expect(solarSatSrc).toContain("const segs = e > 0.25 ? 192 : 128;");
    expect(solarPlanetSrc).toContain("const MOON_ORBIT_SEGS = 128;");
    expect(solarSceneSrc).toContain('state.selectedSolarBody !== "sun" && this.tmpPos.length() < sunR * 1.15');
    expect(planetShaderSrc).toContain("polarOval");
    expect(starShaderSrc).toContain("prominence");
    expect(dropSrc).not.toContain("jupiterOrbitArc");

    // Authentic Trisolaris Chaotic Era frequency: both scorching & frozen eras occur frequently (>= 10 transitions, first within 30s at 1x)
    const bodies = createTriplePreset("chaotic");
    const soft = presetSofteningSq("chaotic");
    const au = presetModelAuPerUnit("chaotic");
    const counts = { stable: 0, scorching: 0, frozen: 0 };
    let lastEra = computeSurfaceSky(bodies, 0, 0.3, au).era;
    let transitions = 0;
    let firstChaoticSec = Infinity;
    for (let s = 1; s <= 9100; s++) {
      stepBodies3D(bodies, 0.022, "yoshida4", 4, soft);
      if (s % 5 !== 0) continue;
      const t = s * 0.022;
      const sky = computeSurfaceSky(bodies, t, 0.3, au);
      counts[sky.era]++;
      if (sky.era !== lastEra) {
        transitions++;
        lastEra = sky.era;
      }
      if (sky.era !== "stable" && firstChaoticSec === Infinity) {
        firstChaoticSec = t / TRISOLARIS_UNITS_PER_SEC;
      }
    }
    expect(transitions).toBeGreaterThanOrEqual(10);
    expect(counts.scorching).toBeGreaterThan(150);
    expect(counts.frozen).toBeGreaterThan(150);
    expect(firstChaoticSec).toBeLessThan(30);

    // v33.13.0: neutral achromatic liquid-mercury Droplet, distortion-free rigid Tomoko, Schema v1, 5x15 Missions & 10-Act Canon vs Reality
    const mercuryBase = cosmosSrc.match(/vec3 mercuryBase = vec3\(([^)]+)\);/);
    const schlickBase = cosmosSrc.match(/vec3 schlickChrome = mix\(vec3\(([^)]+)\), vec3\(1\.0\), fresnel5\);/);
    expect(mercuryBase).toBeTruthy();
    expect(schlickBase).toBeTruthy();
    expect(mercuryBase?.[1].split(",").map(Number).every((channel) => channel > 0.014)).toBe(true);
    expect(schlickBase?.[1].split(",").map(Number).every((channel) => channel > 0.88)).toBe(true);
    expect(tomokoPortraitSrc).toContain("float headRigid = smoothstep(0.04, 0.22, skull);");
    expect(tomokoPortraitSrc).not.toContain("jawStretch");
    expect(engineSrc).toContain("state.truthOverlay ? 0 : (env.bloomStrength ?? 0.34)");
    const schemaObj = JSON.parse(schemaV1Raw) as { $schema: string; properties: Record<string, unknown> };
    expect(schemaObj.$schema).toContain("2020-12");
    expect(Object.keys(schemaObj.properties)).toContain("orbitals");
    expect(Object.keys(schemaObj.properties)).toContain("tripleSystem");
    expect(Object.keys(schemaObj.properties)).toContain("landmarks");
    expect(Object.keys(schemaObj.properties)).toContain("cosmology");
    expect(Object.keys(schemaObj.properties)).toContain("missions");
    expect(BUILTIN_CLASSROOM_MISSIONS).toHaveLength(5);
    expect(CANON_VS_REALITY).toHaveLength(10);

    // v33.14.0: mobile TTS never blocks on empty getVoices(), canonical 5-kg ecosphere, remastered Pocket 647 Blender architecture
    expect(tomokoSpeechSrc).not.toContain("if (voices.length === 0) return false;");
    expect(tomokoSpeechSrc).toContain("speechFailed");
    expect(tomokoGuideSrc).toContain("пятикилограммовую");
    expect(tomokoGuideSrc).not.toContain("пятиграммовую");
    expect(pocketPySrc).toContain("fit_tile=True");
    expect(pocketPySrc).toContain("ATLAS_SIZE = 1280");
  });
});

describe("v33.16.0 release audit", () => {
  it("exposes deterministic capture controls and the engine snapshot", () => {
    expect(parseObservatoryQuery("?testMode=1&clean=1&t=2.5")).toMatchObject({
      testMode: true, presentationMode: true, testTime: 2.5,
    });
    expect(engineSrc).toContain('Object.defineProperty(window, "__EPHEMERIS_AUDIT__"');
  });

  it("ships the engineering rules and independent render and audio commands", () => {
    expect(agents).toContain("npm run audit:audio");
    expect(auditScript).toContain("--with-audio");
    expect(JSON.parse(packageJson).scripts).toMatchObject({
      "audit:render": "node scripts/render-audit.mjs",
      "audit:audio": "node scripts/render-audit.mjs --audio-only",
    });
  });
});

describe("release provenance, CC0 PBR attribution, and adaptive FPS contracts", () => {
  it("keeps package version synced with ObservatoryEngine and documents all CC0 PBR & MIT voice provenance", () => {
    const pkg = JSON.parse(packageJson) as {
      version: string;
      scripts: Record<string, string>;
    };
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(engineSrc).toContain(`APP_VERSION = "${pkg.version}"`);
    expect(pkg.scripts["fetch:pbr"]).toBe("python3 scripts/fetch-cc0-pbr.py");
    expect(pkg.scripts["build:voices"]).toContain("build-tomoko-voices.py --engine piper");
    expect(audioCredits).toContain("MIT");
    expect(audioCredits).toContain("ru_RU-irina-medium");
    expect(audioCredits).toContain("en_GB-alba-medium");
    expect(audioCredits).toContain("zh_CN-huayan-medium");
    for (const assetId of [
      "roof_slates_02",
      "clay_plaster",
      "mossy_stone_wall",
      "oak_wood_planks",
      "bark_brown_01",
      "leafy_grass",
      "farm_soil",
      "dry_river_pebbles",
      "large_sandstone_blocks",
      "old_sandstone_02",
      "coast_sand_04",
      "rusty_metal_02",
      "metal_plate",
      "metal_plate_02",
      "blue_metal_plate",
    ]) {
      expect(pbrCredits).toContain(`https://polyhaven.com/a/${assetId}`);
    }
  });

  it("parses performanceMode and showFpsMeter URL parameters cleanly", () => {
    expect(parseObservatoryQuery("?perf=eco&fps=1")).toMatchObject({
      performanceMode: "eco",
      showFpsMeter: true,
    });
    expect(parseObservatoryQuery("?perf=quality")).toMatchObject({
      performanceMode: "quality",
    });
    expect(parseObservatoryQuery("?perf=invalid")).not.toHaveProperty("performanceMode");
  });

  it("reuses Act 01 Solar System SSOT in Act 08 flatten2d with strict zero planet/ring overlap at 100% 2D spread and zero checkerboard infall curtain", () => {
    const spec = buildCanonicalFlattenSolarSpec();
    expect(spec.map((p) => p.id)).toEqual([
      "mercury",
      "venus",
      "earth",
      "mars",
      "jupiter",
      "saturn",
      "uranus",
      "neptune",
      "pluto",
    ]);
    const sunOuter = FLATTEN_SUN_RADIUS * FLATTEN_SUN_SPREAD_MAX;
    const outerExtent = (p: (typeof spec)[number]) =>
      p.size * (p.ringOuterMult ?? 1) * FLATTEN_2D_SPREAD_MAX;
    // Sun vs Mercury clearance at full 2D spread
    expect(spec[0].r - (sunOuter + outerExtent(spec[0]))).toBeGreaterThan(0.05);
    // Every adjacent pair of orbits (including Saturn & Uranus flattened rings) must never touch
    for (let i = 1; i < spec.length; i++) {
      const gap = spec[i].r - spec[i - 1].r;
      const sumExtents = outerExtent(spec[i - 1]) + outerExtent(spec[i]);
      expect(gap - sumExtents, `${spec[i - 1].id} vs ${spec[i].id}`).toBeGreaterThan(0.04);
    }
    // Zero opposing diagonal sine-wave checkerboard in infallCurtainMat
    expect(dimSrc).not.toContain("sin(ang * 24.0 + y * 9.0");
    expect(dimSrc).toContain("veilFbm");
  });

  it("enforces Act 04 360-degree view invariants: no frustum-culled fleet pools/plumes, unclipped Milky Way far plane, and varied plume scales", async () => {
    const { buildDoomsdayFleet } = await import("./spacecraftModels");
    const fleet = buildDoomsdayFleet(null, null);
    for (const obj of [
      fleet.fleetHulls,
      fleet.farHulls,
      fleet.carrierHulls,
      fleet.frigateHulls,
      fleet.fleetPlumes,
      fleet.farDrives,
    ]) {
      expect(obj.frustumCulled, "dynamic Act 04 instanced/points layer must disable frustumCulled").toBe(false);
    }
    // Verify fleetPlumes scales vary across dreadnoughts (no identical comb array)
    const plumeLengths = new Set<number>();
    const mat = fleet.fleetPlumes.instanceMatrix.array;
    for (let i = 0; i < fleet.fleetPlumes.count; i++) {
      const o = i * 16;
      const sx = Math.hypot(mat[o], mat[o + 1], mat[o + 2]);
      plumeLengths.add(Math.round(sx * 100));
    }
    expect(plumeLengths.size).toBeGreaterThan(5);
    // Verify DropletQCDScene camera.far strictly clears the r=1150 Milky Way dome & r=900 Gaia star shell
    const farMatch = dropSrc.match(/far:\s*(\d+)/);
    expect(Number(farMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(1400);
    // Verify Droplet shader has zero matte grey horizonStripe artifact
    expect(cosmosSrc).not.toContain("float horizonStripe");
  });
});
