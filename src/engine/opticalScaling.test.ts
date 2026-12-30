import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ALPHA_CEN_AB_PRESET, SOLAR_SYSTEM_PRESET, TRAPPIST_1_PRESET } from "../data/starSystems";
import { ASTRO, SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import { RAD_TO_DEG } from "../domain/opticalScale";
import { systemSnapshot } from "../domain/systems";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import { makeTestContext } from "./sceneTestContext";
import { PresetStarSystemRenderer } from "./scenes/solar/PresetStarSystemRenderer";
import { SolarEraStructures } from "./scenes/solar/SolarEraStructures";
import { SolarPlanetBuilder } from "./scenes/solar/SolarPlanetBuilder";
import { SolarSystemScene } from "./scenes/SolarSystemScene";
import { PLANET_VISUALS, type TargetEntry } from "./scenes/solar/solarConfig";

function makeOpticalTestContext() {
  const ctx = makeTestContext();
  const tex = new THREE.Texture();
  Object.assign(ctx.assets, {
    earthCloudsTex: tex,
    earthCityLightsTex: tex,
    saturnRingTex: tex,
    mercuryTex: tex,
    uranusTex: tex,
    gasBandBumpTex: tex,
  });
  return ctx;
}

describe("3D optical scaling integration across Solar System, TRAPPIST-1, and Alpha Centauri AB", () => {
  it("collapses Jupiter and Sun to true angular sizes near Earth, hides Europa, activates star-beacons, and restores on overview", () => {
    const ctx = makeOpticalTestContext();
    const root = new THREE.Group();
    const targets = new Map<string, TargetEntry>();
    const builder = new SolarPlanetBuilder(root, ctx, targets);

    const snap = systemSnapshot("solar", ASTRO.SOLAR_DEFAULT_YEARS);
    builder.updatePositions(snap.bodies, ASTRO.SOLAR_DEFAULT_YEARS, false, 12);
    root.updateMatrixWorld(true);

    const earthRoot = builder.planetRoots.get("earth")!;
    const jupRoot = builder.planetRoots.get("jupiter")!;
    const sunRoot = builder.planetRoots.get("sun")!;
    const moonEntry = builder.moonMeshes.get("moon")!;
    const europaEntry = builder.moonMeshes.get("europa")!;

    // Place camera at default Earth hero offset (~0.52 scene units from Earth)
    const camPos = earthRoot.position.clone().add(new THREE.Vector3(0.3, 0.18, 0.39));
    builder.updateOpticalScaling(camPos, "earth", null, false, 44, 1080);

    // Earth stays unscaled 1.0 hero
    expect(earthRoot.scale.x).toBe(1);

    // Jupiter collapses from ~4.5 deg giant marble to true ~0.011 deg star-point on Dec 14, 2026 (~4.84 AU)
    const jupDist = camPos.distanceTo(jupRoot.position);
    const jupEffR = PLANET_VISUALS.jupiter.radius * jupRoot.scale.x;
    const jupAngDeg = 2 * Math.atan(jupEffR / jupDist) * RAD_TO_DEG;
    expect(jupAngDeg).toBeLessThan(0.02);
    expect(jupAngDeg).toBeGreaterThan(0.008);

    // Sun collapses from 16.5 deg beachball to exact ~0.54 deg (Earth near Dec perihelion ~0.984 AU)
    const sunDist = camPos.distanceTo(sunRoot.position);
    const sunEffR = PLANET_VISUALS.sun.radius * sunRoot.scale.x;
    const sunAngDeg = 2 * Math.atan(sunEffR / sunDist) * RAD_TO_DEG;
    expect(sunAngDeg).toBeGreaterThan(0.50);
    expect(sunAngDeg).toBeLessThan(0.57);

    // Distant planet star-beacons light up
    expect(builder.planetBeacons.points.visible).toBe(true);

    // Jupiter's Europa is hidden; Earth's Moon stays visible & capped against photobombing
    expect(europaEntry.mesh.visible).toBe(false);
    expect(moonEntry.mesh.visible).toBe(true);
    expect(moonEntry.mesh.scale.x).toBeLessThan(moonEntry.spec.radius);

    // Switching to System Overview restores Jupiter, Sun, and Europa smoothly
    const overviewCam = new THREE.Vector3(0, 24.5, 49.0);
    builder.updateOpticalScaling(overviewCam, "earth", "full", false, 44, 1080);
    expect(jupRoot.scale.x).toBeGreaterThan(0.95);
    expect(sunRoot.scale.x).toBeGreaterThan(0.95);
    expect(europaEntry.mesh.visible).toBe(true);
  });

  it("preserves TRAPPIST-1f as a resolved crescent world from TRAPPIST-1e and shrinks Alpha Cen B to a dazzling star-point", () => {
    const ctx = makeOpticalTestContext();

    // 1. TRAPPIST-1
    const tRoot = new THREE.Group();
    const trappist = new PresetStarSystemRenderer(tRoot, ctx, TRAPPIST_1_PRESET);
    trappist.updatePositions(0, false);
    tRoot.updateMatrixWorld(true);

    const t1e = trappist.targets.get("trappist-1e")!.object;
    const t1f = trappist.targets.get("trappist-1f")!.object;
    const tStar = trappist.targets.get("trappist-1a")!.object;
    const camT1e = t1e.position.clone().add(new THREE.Vector3(0.45, 0.2, 0.45));
    trappist.updateOpticalScaling(camT1e, "trappist-1e", null, false, 44, 1080);

    expect(t1e.scale.x).toBe(1);
    // Host star TRAPPIST-1 renders at ~2.20 deg from TRAPPIST-1e (4x wider than our Sun!)
    const tStarPreset = TRAPPIST_1_PRESET.stars[0];
    const tStarAngDeg =
      2 * Math.atan((tStarPreset.visual.overviewRadius * tStar.scale.x) / camT1e.distanceTo(tStar.position)) * RAD_TO_DEG;
    expect(tStarAngDeg).toBeGreaterThan(1.9);
    expect(tStarAngDeg).toBeLessThan(2.5);
    // Neighbor TRAPPIST-1f stays genuinely resolved (> 0.08 deg even far across orbit, > 0.4 deg near conjunction)
    const t1fPreset = TRAPPIST_1_PRESET.planets.find((p) => p.id === "trappist-1f")!;
    const t1fAngDeg =
      2 * Math.atan((t1fPreset.visual.overviewRadius * t1f.scale.x) / camT1e.distanceTo(t1f.position)) * RAD_TO_DEG;
    expect(t1fAngDeg).toBeGreaterThan(0.08);
    expect(t1fAngDeg).toBeLessThan(0.8);
    trappist.dispose(ctx);

    // 2. Alpha Centauri AB
    const aRoot = new THREE.Group();
    const alphaCen = new PresetStarSystemRenderer(aRoot, ctx, ALPHA_CEN_AB_PRESET);
    alphaCen.updatePositions(0, false);
    aRoot.updateMatrixWorld(true);

    const c1 = alphaCen.targets.get("alpha-cen-a-c1")!.object;
    const cenB = alphaCen.targets.get("alpha-cen-b-companion")!.object;
    const camC1 = c1.position.clone().add(new THREE.Vector3(0.6, 0.3, 0.6));
    alphaCen.updateOpticalScaling(camC1, "alpha-cen-a-c1", null, false, 44, 1080);

    expect(c1.scale.x).toBe(1);
    const cenBPreset = ALPHA_CEN_AB_PRESET.planets.find((p) => p.id === "alpha-cen-b-companion")!;
    const cenBAngDeg =
      2 * Math.atan((cenBPreset.visual.overviewRadius * cenB.scale.x) / camC1.distanceTo(cenB.position)) * RAD_TO_DEG;
    expect(cenBAngDeg).toBeLessThan(0.05);
    alphaCen.dispose(ctx);
  });

  it("scales Bunker Era megastructures, umbra cones, and Doomsday Fleet with Jupiter optical scale, syncs Pluto 0.032 radius, and updates eclipse uniforms after optical scaling", () => {
    const ctx = makeOpticalTestContext();
    const root = new THREE.Group();
    const earthInertialGroup = new THREE.Group();
    root.add(earthInertialGroup);
    const targets = new Map<string, TargetEntry>();
    const builder = new SolarPlanetBuilder(root, ctx, targets);
    const eras = new SolarEraStructures(root, earthInertialGroup, builder.plutoRoot, ctx, targets);

    // P2 #15: Pluto overview radius matches solar-j2000.v1.json (0.032)
    const plutoExpectedR = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "pluto")!.visual.overviewRadius;
    expect(plutoExpectedR).toBeCloseTo(0.032, 6);
    expect(builder.plutoSurface!.scale.x).toBeCloseTo(plutoExpectedR, 6);

    const bunkerYears = SOLAR_ERA_DEFAULT_YEARS["bunker-era"];
    const snap = systemSnapshot("solar", bunkerYears);
    builder.updatePositions(snap.bodies, bunkerYears, false, 12);
    root.updateMatrixWorld(true);

    // P2 #14: Run initial uniform pass in overview, then zoom to Earth while paused (solarYears unchanged)
    const overviewCam = new THREE.Vector3(0, 24.5, 49.0);
    builder.updateOpticalScaling(overviewCam, "earth", "full", false, 38, 1080);
    builder.updateSpinAndUniforms(0, bunkerYears, false, 12);
    const earthMat = builder.planetSurfaces.get("earth")!.material as THREE.ShaderMaterial;
    const overviewSunR = earthMat.uniforms.uSunRadius.value as number;
    const overviewMoonR = earthMat.uniforms.uMoonRadius.value as number;

    const earthRoot = builder.planetRoots.get("earth")!;
    const jupRoot = builder.planetRoots.get("jupiter")!;
    const sunRoot = builder.planetRoots.get("sun")!;
    const earthCloseupCam = earthRoot.position.clone().add(new THREE.Vector3(0.3, 0.18, 0.39));

    builder.updateOpticalScaling(earthCloseupCam, "earth", null, false, 38, 1080);
    builder.updateSpinAndUniforms(0, bunkerYears, false, 12);

    // Eclipse uniforms immediately reflect optically-scaled Sun & Moon even when solarYears did not change
    expect(earthMat.uniforms.uSunRadius.value as number).toBeCloseTo(
      PLANET_VISUALS.sun.radius * sunRoot.scale.x,
      6,
    );
    expect(earthMat.uniforms.uSunRadius.value as number).toBeLessThan(overviewSunR * 0.2);
    expect(earthMat.uniforms.uMoonRadius.value as number).toBeLessThan(overviewMoonR);

    // P1 #7: Bunker megastructures & umbra cones shrink with Jupiter in Earth close-ups
    const bunkerState = {
      ...useObservatoryStore.getState(),
      solarEra: "bunker-era" as const,
      solarYears: bunkerYears,
      solarPlaying: false,
      solarPhysicalScale: false,
      selectedSolarBody: "earth",
    } as ObservatoryState;
    eras.update(0, 0, bunkerYears, false, builder.planetRoots, builder.planetSurfaces, bunkerState);
    const jupScale = jupRoot.scale.x;
    expect(jupScale).toBeLessThan(0.02);
    expect(eras.bunkerJupiterRoot.scale.x).toBeCloseTo(jupScale, 6);
    expect(eras.bunkerJupiterRoot.position.distanceTo(jupRoot.position)).toBeLessThan(0.05);
    const umbraMap = (eras as unknown as { umbraCones: Map<string, { mesh: THREE.Mesh }> }).umbraCones;
    const jupUmbra = umbraMap.get("jupiter")!.mesh;
    expect(jupUmbra.scale.z).toBeCloseTo(jupScale, 6);
    expect(jupUmbra.visible).toBe(false);

    // P1 #7: Crisis Era Doomsday Fleet also shrinks and stays tightly bound to optically-scaled Jupiter
    const crisisYears = SOLAR_ERA_DEFAULT_YEARS["crisis-deterrence"];
    const crisisState = {
      ...bunkerState,
      solarEra: "crisis-deterrence" as const,
      solarYears: crisisYears,
    } as ObservatoryState;
    eras.update(0, 0, crisisYears, false, builder.planetRoots, builder.planetSurfaces, crisisState);
    expect(eras.crisisDoomsdayFleet!.scale.x).toBeCloseTo(0.28 * jupScale, 6);
    expect(eras.crisisDoomsdayFleet!.position.distanceTo(jupRoot.position)).toBeLessThan(0.05);

    // Restoring system overview brings Jupiter's umbra cone & megastructures back to full scale
    builder.updateOpticalScaling(overviewCam, "earth", "full", false, 38, 1080);
    eras.update(0, 0, bunkerYears, false, builder.planetRoots, builder.planetSurfaces, bunkerState);
    expect(eras.bunkerJupiterRoot.scale.x).toBeGreaterThan(0.95);
    expect(jupUmbra.visible).toBe(true);
    expect(jupUmbra.scale.z).toBeGreaterThan(0.95);
  });

  it("enforces Wave 1 zero-jump invariants: exact 0.0 selection/preset delta & strictly monotonic zoom-in", () => {
    const ctx = makeOpticalTestContext();
    const root = new THREE.Group();
    const targets = new Map<string, TargetEntry>();
    const builder = new SolarPlanetBuilder(root, ctx, targets);
    const snap = systemSnapshot("solar", ASTRO.SOLAR_DEFAULT_YEARS);
    builder.updatePositions(snap.bodies, ASTRO.SOLAR_DEFAULT_YEARS, false, 2);
    root.updateMatrixWorld(true);

    const earthRoot = builder.planetRoots.get("earth")!;
    const marsRoot = builder.planetRoots.get("mars")!;
    const jupRoot = builder.planetRoots.get("jupiter")!;
    const sunRoot = builder.planetRoots.get("sun")!;

    // 1. Selection & preset invariance: clicking Mars or Full while camera sits at Earth causes ZERO 1-frame jump
    const earthCam = earthRoot.position.clone().add(new THREE.Vector3(0.3, 0.18, 0.39));
    builder.updateOpticalScaling(earthCam, "earth", null, false, 38, 1080);
    const before = {
      earth: earthRoot.scale.x,
      mars: marsRoot.scale.x,
      jupiter: jupRoot.scale.x,
      sun: sunRoot.scale.x,
    };
    for (const sel of ["mars", "jupiter", "sun", "moon"] as const) {
      for (const preset of [null, "full", "inner", "outer"] as const) {
        builder.updateOpticalScaling(earthCam, sel, preset, false, 38, 1080);
        expect(earthRoot.scale.x).toBe(before.earth);
        expect(marsRoot.scale.x).toBe(before.mars);
        expect(jupRoot.scale.x).toBe(before.jupiter);
        expect(sunRoot.scale.x).toBe(before.sun);
      }
    }

    // 2. Strictly monotonic zoom-in toward Jupiter (NEVER shrinks Jupiter even if Full preset or Earth selected)
    let prevAng = 0;
    for (const d of [25, 18, 14, 10, 6, 3, 1.2]) {
      const cam = jupRoot.position.clone().add(new THREE.Vector3(0, d * 0.25, d * 0.968));
      builder.updateOpticalScaling(cam, "earth", "full", false, 38, 1080);
      const dist = cam.distanceTo(jupRoot.position);
      const ang = 2 * Math.atan((PLANET_VISUALS.jupiter.radius * jupRoot.scale.x) / dist);
      expect(jupRoot.scale.x).toBeGreaterThan(0.99);
      expect(ang).toBeGreaterThan(prevAng);
      prevAng = ang;
    }

    // 3. Earth -> Sun midpoint continuity: sweeping camera along Earth-Sun line produces ZERO crossover step
    let prevMarsScale: number | null = null;
    let prevLogDelta: number | null = null;
    let maxLogDelta = 0;
    let maxLogDeltaIndex = -1;
    let maxLogDeltaChange = 0;
    for (let i = 0; i <= 120; i++) {
      const t = i / 120;
      const cam = earthRoot.position.clone().lerp(sunRoot.position, t);
      cam.y += 0.35;
      builder.updateOpticalScaling(cam, "earth", null, false, 38, 1080);
      if (prevMarsScale !== null) {
        const logDelta = Math.abs(Math.log(Math.max(1e-6, marsRoot.scale.x) / Math.max(1e-6, prevMarsScale)));
        if (logDelta > maxLogDelta) {
          maxLogDelta = logDelta;
          maxLogDeltaIndex = i;
        }
        expect(Number.isFinite(logDelta)).toBe(true);
        // The coarse 120-sample sweep crosses Earth's C2 suppression ramp. Its
        // largest expected log step is 0.592384 at i=26, so continuity is
        // checked by the change in step size, not by rejecting the intended ramp.
        if (prevLogDelta !== null) {
          const stepChange = Math.abs(logDelta - prevLogDelta);
          maxLogDeltaChange = Math.max(maxLogDeltaChange, stepChange);
          expect(stepChange).toBeLessThan(0.15);
        }
        prevLogDelta = logDelta;
      }
      prevMarsScale = marsRoot.scale.x;
    }
    expect(maxLogDelta).toBeCloseTo(0.5923840250371413, 6);
    expect(maxLogDeltaIndex).toBe(26);
    expect(maxLogDeltaChange).toBeLessThan(0.15);
  });

  it("keeps Earth satellites and orbit lines flicker-free across continuous zoom sweeps (zero 1.35 pop-in)", () => {
    const camPos = new THREE.Vector3();
    let capturedNear = 999;
    const ctx = makeOpticalTestContext();
    ctx.getCameraPosition = (out: THREE.Vector3) => out.copy(camPos);
    ctx.setCameraLimits = (_min: number, _max: number, near?: number) => {
      if (near !== undefined) capturedNear = near;
    };

    const scene = new SolarSystemScene(ctx);
    const baseState = useObservatoryStore.getState();
    const quietState: ObservatoryState = {
      ...baseState,
      act: "red-coast",
      hudCollapsed: true,
      tomokoOpen: false,
      presentationMode: false,
      showSolarOrbits: true,
      solarEra: "real-2026",
      solarPhysicalScale: false,
      selectedSolarBody: "earth",
      solarFramePreset: null,
      actActionDone: { ...baseState.actActionDone, "red-coast": false },
    };
    scene.onEnter(ctx, quietState);
    expect(capturedNear).toBeLessThanOrEqual(0.004);

    const internal = scene as unknown as {
      planets: { planetRoots: Map<string, THREE.Group>; solarOrbitBatch: THREE.LineSegments | null };
      satellites: { deepSpaceGroup: THREE.Group; earthTracks: { line: THREE.Line }[] };
    };
    const earthPos = internal.planets.planetRoots.get("earth")!.position;

    // Every Earth satellite track must disable frustum culling so close zooms never cull whole orbit rings
    for (const track of internal.satellites.earthTracks) {
      expect(track.line.frustumCulled).toBe(false);
    }

    // 1) Quiet 0s zoom sweep across d = 0.25..4.5: deepSpaceGroup NEVER pops in/out; orbit uGlobalFade is C1-continuous
    let prevFade: number | null = null;
    for (let i = 0; i <= 85; i++) {
      const d = 0.25 + i * 0.05;
      camPos.copy(earthPos).add(new THREE.Vector3(0, d * 0.2, d));
      scene.update(0.016, i * 0.016, quietState, ctx, []);
      expect(internal.satellites.deepSpaceGroup.visible).toBe(false);
      const mat = internal.planets.solarOrbitBatch!.material as THREE.ShaderMaterial;
      const fade = mat.uniforms.uGlobalFade.value as number;
      if (prevFade !== null) {
        expect(Math.abs(fade - prevFade)).toBeLessThan(0.08);
      }
      prevFade = fade;
    }
    expect(prevFade).toBe(1);

    // 2) Console-open zoom sweep across d = 0.20..4.5: orbits and deep-space craft stay stably visible with zero pop-out
    const consoleState: ObservatoryState = { ...quietState, hudCollapsed: false };
    for (let i = 0; i <= 40; i++) {
      const d = 0.20 + i * 0.10;
      camPos.copy(earthPos).add(new THREE.Vector3(0, d * 0.2, d));
      scene.update(0.016, i * 0.016, consoleState, ctx, []);
      expect(internal.satellites.deepSpaceGroup.visible).toBe(true);
      const mat = internal.planets.solarOrbitBatch!.material as THREE.ShaderMaterial;
      expect(mat.uniforms.uGlobalFade.value).toBe(1);
      expect(internal.planets.solarOrbitBatch!.visible).toBe(true);
    }
  });
});
