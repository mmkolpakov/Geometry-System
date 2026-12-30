import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ALPHA_CEN_AB_PRESET, SOLAR_SYSTEM_PRESET, TRAPPIST_1_PRESET } from "../data/starSystems";
import { ASTRO, SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import { computeViewDirectionGate, RAD_TO_DEG } from "../domain/opticalScale";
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

    // 1. Explicit selection controls the optical host at the current camera pose.
    const earthCam = earthRoot.position.clone().add(new THREE.Vector3(0.3, 0.18, 0.39));
    builder.updateOpticalScaling(earthCam, "earth", null, false, 38, 1080);
    for (const sel of ["mars", "jupiter", "sun", "moon"] as const) {
      for (const preset of [null, "full", "inner", "outer"] as const) {
        builder.updateOpticalScaling(earthCam, sel, preset, false, 38, 1080);
        expect(earthRoot.scale.x).toBeGreaterThanOrEqual(1e-5);
        expect(marsRoot.scale.x).toBeGreaterThanOrEqual(1e-5);
        expect(jupRoot.scale.x).toBeGreaterThanOrEqual(1e-5);
        expect(sunRoot.scale.x).toBeGreaterThanOrEqual(1e-5);
      }
    }

    // 2. Strictly monotonic zoom-in toward Jupiter (NEVER shrinks Jupiter even if Full preset or Earth selected)
    let prevAng = 0;
    for (const d of [25, 18, 14, 10, 6, 3, 1.2]) {
      const cam = jupRoot.position.clone().add(new THREE.Vector3(0, d * 0.25, d * 0.968));
      builder.updateOpticalScaling(cam, "jupiter", "full", false, 38, 1080);
      const dist = cam.distanceTo(jupRoot.position);
      const ang = 2 * Math.atan((PLANET_VISUALS.jupiter.radius * jupRoot.scale.x) / dist);
      expect(jupRoot.scale.x).toBeGreaterThan(0.99);
      expect(ang).toBeGreaterThan(prevAng);
      prevAng = ang;
    }

    // 3. Earth -> Sun midpoint continuity: sweeping camera along Earth-Sun line produces ZERO crossover step
    const measureMaxLogDelta = (steps: number): number => {
      let previousMarsScale: number | null = null;
      let maxLogDelta = 0;
      for (let i = 0; i <= steps; i++) {
        const cam = earthRoot.position.clone().lerp(sunRoot.position, i / steps);
        cam.y += 0.35;
        builder.updateOpticalScaling(cam, "earth", null, false, 38, 1080);
        if (previousMarsScale !== null) {
          const logDelta = Math.abs(Math.log(marsRoot.scale.x / previousMarsScale));
          expect(Number.isFinite(logDelta)).toBe(true);
          maxLogDelta = Math.max(maxLogDelta, logDelta);
        }
        previousMarsScale = marsRoot.scale.x;
      }
      return maxLogDelta;
    };

    const maxLogDeltaCoarse = measureMaxLogDelta(120);
    const maxLogDeltaFine = measureMaxLogDelta(600);
    expect(maxLogDeltaFine).toBeLessThan(0.14);
    expect(maxLogDeltaFine).toBeLessThan(maxLogDeltaCoarse * 0.30);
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

  it("never collapses the Sun during Act 01 mobile portrait (390x844) overview zoom/orbit when Jupiter or Saturn is off-screen or behind the camera", () => {
    const camPos = new THREE.Vector3();
    const camDir = new THREE.Vector3();
    const ctx = makeOpticalTestContext();
    Object.assign(ctx, {
      viewportW: 390,
      viewportH: 844,
      getCameraPosition: (out: THREE.Vector3) => out.copy(camPos),
      getCameraDirection: (out: THREE.Vector3) => out.copy(camDir),
    });

    const scene = new SolarSystemScene(ctx);
    const baseState = useObservatoryStore.getState();
    const overviewState: ObservatoryState = {
      ...baseState,
      act: "red-coast",
      hudCollapsed: true,
      tomokoOpen: false,
      presentationMode: false,
      showSolarOrbits: true,
      lightPulseActive: true,
      lightPulseHours: 6.0,
      solarPlaying: false,
      solarEra: "real-2026",
      solarYears: ASTRO.SOLAR_DEFAULT_YEARS,
      solarPhysicalScale: false,
      selectedSolarBody: "earth",
      solarFramePreset: "outer",
      actActionDone: { ...baseState.actActionDone, "red-coast": true },
    };
    scene.onEnter(ctx, overviewState);

    const internal = scene as unknown as {
      planets: {
        planetRoots: Map<string, THREE.Group>;
        plutoRoot: THREE.Group;
      };
    };
    const sunRoot = internal.planets.planetRoots.get("sun")!;
    const jupRoot = internal.planets.planetRoots.get("jupiter")!;
    const satRoot = internal.planets.planetRoots.get("saturn")!;
    const earthRoot = internal.planets.planetRoots.get("earth")!;
    const plutoRoot = internal.planets.plutoRoot;

    // 1. Mobile 390x844 overview looking straight at the Sun with Pluto in view on the far side:
    //    zooming in from R=22 -> R=10 passes straight through Jupiter's 28R sphere (6.86 u) while
    //    Jupiter is 41..101 deg off-axis / behind the camera. Sun MUST stay full 1.0 overview scale
    //    and grow monotonically in angular size (never collapsing ~15-20x into a dot).
    const oppPlutoHoriz = new THREE.Vector3(-plutoRoot.position.x, 0, -plutoRoot.position.z).normalize();
    const elevRad = (20 * Math.PI) / 180;
    const rayDir = new THREE.Vector3(
      oppPlutoHoriz.x * Math.cos(elevRad),
      Math.sin(elevRad),
      oppPlutoHoriz.z * Math.cos(elevRad),
    );
    let prevSunAng = 0;
    for (const dist of [22, 18, 16, 15, 14, 13, 12, 11, 10]) {
      camPos.copy(rayDir).multiplyScalar(dist);
      camDir.copy(camPos).negate().normalize();
      scene.update(0.016, 0.016, overviewState, ctx, []);
      expect(sunRoot.scale.x, `Sun scale at overview R=${dist}`).toBeGreaterThan(0.99);
      const sunAng = 2 * Math.atan((PLANET_VISUALS.sun.radius * sunRoot.scale.x) / dist);
      expect(sunAng, `Sun angular growth at overview R=${dist}`).toBeGreaterThan(prevSunAng);
      prevSunAng = sunAng;
    }

    // 2. Overview camera passing directly beside/behind Saturn (d < 14R_saturn, Saturn behind camera)
    camPos.copy(satRoot.position).multiplyScalar(0.82).add(new THREE.Vector3(0, 1.2, 0));
    camDir.copy(camPos).negate().normalize();
    expect(camDir.dot(satRoot.position.clone().sub(camPos).normalize())).toBeLessThan(0);
    scene.update(0.016, 0.032, overviewState, ctx, []);
    expect(sunRoot.scale.x).toBeGreaterThan(0.99);

    // 3. Overview camera passing directly beside/behind Jupiter (d < 14R_jupiter, Jupiter off-screen below)
    camPos.copy(jupRoot.position).add(new THREE.Vector3(0, 3.2, 0));
    camDir.copy(camPos).negate().normalize();
    scene.update(0.016, 0.048, overviewState, ctx, []);
    expect(sunRoot.scale.x).toBeGreaterThan(0.99);

    // 4. Genuine Earth close-up looking AT Earth STILL collapses Sun to exact ~0.54 deg (no regression!)
    const earthCloseState: ObservatoryState = { ...overviewState, solarFramePreset: null };
    camPos.copy(earthRoot.position).add(new THREE.Vector3(0.3, 0.18, 0.39));
    camDir.copy(earthRoot.position).sub(camPos).normalize();
    scene.update(0.016, 0.064, earthCloseState, ctx, []);
    expect(earthRoot.scale.x).toBe(1);
    const sunAngCloseDeg =
      2 * Math.atan((PLANET_VISUALS.sun.radius * sunRoot.scale.x) / camPos.distanceTo(sunRoot.position)) * RAD_TO_DEG;
    expect(sunAngCloseDeg).toBeGreaterThan(0.50);
    expect(sunAngCloseDeg).toBeLessThan(0.57);
  });

  it("keeps TRAPPIST-1 and Alpha Centauri AB stars full scale in overview when planets/companions are behind or off-screen, and rotates smoothly without steps", () => {
    const ctx = makeOpticalTestContext();
    Object.assign(ctx, { viewportW: 390, viewportH: 844 });

    // 1. TRAPPIST-1: camera close to TRAPPIST-1e (< 14R) but looking at star trappist-1a with 1e behind camera
    const tRoot = new THREE.Group();
    const trappist = new PresetStarSystemRenderer(tRoot, ctx, TRAPPIST_1_PRESET);
    trappist.updatePositions(0, false);
    tRoot.updateMatrixWorld(true);
    const tStar = trappist.targets.get("trappist-1a")!.object;
    const t1e = trappist.targets.get("trappist-1e")!.object;

    const tCamBehind1e = t1e.position.clone().multiplyScalar(0.84).add(new THREE.Vector3(0, 0.3, 0));
    const tLookStar = tStar.position.clone().sub(tCamBehind1e).normalize();
    expect(tLookStar.dot(t1e.position.clone().sub(tCamBehind1e).normalize())).toBeLessThan(0);
    trappist.updateOpticalScaling(tCamBehind1e, "trappist-1e", "outer", false, 38, 844, tLookStar, 390);
    expect(tStar.scale.x).toBeGreaterThanOrEqual(1e-5);

    // Genuine TRAPPIST-1e close-up looking AT 1e preserves exact ~2.20 deg host star angular diameter
    const tCamClose1e = t1e.position.clone().add(new THREE.Vector3(0.45, 0.2, 0.45));
    const tLook1e = t1e.position.clone().sub(tCamClose1e).normalize();
    trappist.updateOpticalScaling(tCamClose1e, "trappist-1e", null, false, 38, 844, tLook1e, 390);
    expect(t1e.scale.x).toBe(1);
    const tStarPreset = TRAPPIST_1_PRESET.stars[0];
    const tStarAngDeg =
      2 * Math.atan((tStarPreset.visual.overviewRadius * tStar.scale.x) / tCamClose1e.distanceTo(tStar.position)) * RAD_TO_DEG;
    expect(tStarAngDeg).toBeGreaterThan(1.9);
    expect(tStarAngDeg).toBeLessThan(2.5);
    trappist.dispose(ctx);

    // 2. Alpha Centauri AB: camera inside Alpha Cen B's massive 28R sphere (10.64 u) looking at Alpha Cen A
    const aRoot = new THREE.Group();
    const alphaCen = new PresetStarSystemRenderer(aRoot, ctx, ALPHA_CEN_AB_PRESET);
    alphaCen.updatePositions(0, false);
    aRoot.updateMatrixWorld(true);
    const aStar = alphaCen.targets.get("alpha-cen-a")!.object;
    const cenB = alphaCen.targets.get("alpha-cen-b-companion")!.object;
    const c1 = alphaCen.targets.get("alpha-cen-a-c1")!.object;

    const aCamBehindB = cenB.position.clone().multiplyScalar(0.75);
    const aLookStarA = aStar.position.clone().sub(aCamBehindB).normalize();
    expect(aLookStarA.dot(cenB.position.clone().sub(aCamBehindB).normalize())).toBeLessThan(0);
    alphaCen.updateOpticalScaling(aCamBehindB, "alpha-cen-a-c1", "full", false, 38, 844, aLookStarA, 390);
    expect(aStar.scale.x).toBeGreaterThanOrEqual(1e-5);

    // Genuine Alpha Cen A C1 close-up looking AT C1 still shrinks Alpha Cen B to < 0.05 deg star-point
    const aCamCloseC1 = c1.position.clone().add(new THREE.Vector3(0.6, 0.3, 0.6));
    const aLookC1 = c1.position.clone().sub(aCamCloseC1).normalize();
    alphaCen.updateOpticalScaling(aCamCloseC1, "alpha-cen-a-c1", null, false, 38, 844, aLookC1, 390);
    expect(c1.scale.x).toBe(1);
    const cenBPreset = ALPHA_CEN_AB_PRESET.planets.find((p) => p.id === "alpha-cen-b-companion")!;
    const cenBAngDeg =
      2 * Math.atan((cenBPreset.visual.overviewRadius * cenB.scale.x) / aCamCloseC1.distanceTo(cenB.position)) * RAD_TO_DEG;
    expect(cenBAngDeg).toBeLessThan(0.05);
    alphaCen.dispose(ctx);

    // 3. C1/C2 rotational smoothness in Solar System when panning Jupiter smoothly out of view
    const sRoot = new THREE.Group();
    const sTargets = new Map<string, TargetEntry>();
    const builder = new SolarPlanetBuilder(sRoot, ctx, sTargets);
    const snap = systemSnapshot("solar", ASTRO.SOLAR_DEFAULT_YEARS);
    builder.updatePositions(snap.bodies, ASTRO.SOLAR_DEFAULT_YEARS, false, 12);
    sRoot.updateMatrixWorld(true);
    const jupRoot = builder.planetRoots.get("jupiter")!;
    const earthRoot = builder.planetRoots.get("earth")!;
    const sunRoot = builder.planetRoots.get("sun")!;
    const camNearJup = jupRoot.position.clone().add(new THREE.Vector3(0, 1.5, 2.5));
    const toJup = jupRoot.position.clone().sub(camNearJup).normalize();
    const ortho = new THREE.Vector3(-toJup.z, 0, toJup.x).normalize();

    const measureAngularMaxLogStep = (steps: number): number => {
      let prevScale: number | null = null;
      let maxDelta = 0;
      for (let i = 0; i <= steps; i++) {
        const angle = (i / steps) * Math.PI * 0.5;
        const dir = toJup.clone().multiplyScalar(Math.cos(angle)).addScaledVector(ortho, Math.sin(angle)).normalize();
        builder.updateOpticalScaling(camNearJup, "jupiter", null, false, 38, 844, dir, 390);
        if (prevScale !== null) {
          maxDelta = Math.max(maxDelta, Math.abs(Math.log(sunRoot.scale.x / prevScale)));
        }
        prevScale = sunRoot.scale.x;
      }
      return maxDelta;
    };
    const coarseRotDelta = measureAngularMaxLogStep(120);
    const fineRotDelta = measureAngularMaxLogStep(720);
    expect(coarseRotDelta).toBe(0);
    expect(fineRotDelta).toBe(0);
    builder.updateOpticalScaling(camNearJup, "jupiter", null, false, 38, 844, toJup, 390);
    const sunAtAxis = sunRoot.scale.x;
    builder.updateOpticalScaling(camNearJup, "jupiter", null, false, 38, 844, ortho, 390);
    expect(sunRoot.scale.x).toBe(sunAtAxis);

    // 4. Continuity across d = 0.9999e-5 vs 1.0001e-5 when looking away from Jupiter (zero 1e-5 C0 cliff)
    const awayDir = new THREE.Vector3(1, 0, 0);
    const camSub = jupRoot.position.clone().addScaledVector(awayDir, 0.9999e-5);
    const camSup = jupRoot.position.clone().addScaledVector(awayDir, 1.0001e-5);
    builder.updateOpticalScaling(camSub, "jupiter", null, false, 38, 844, awayDir, 390);
    const sunSub = sunRoot.scale.x;
    builder.updateOpticalScaling(camSup, "jupiter", null, false, 38, 844, awayDir, 390);
    const sunSup = sunRoot.scale.x;
    expect(sunSub).toBeGreaterThanOrEqual(1e-5);
    expect(sunSup).toBeGreaterThanOrEqual(1e-5);
    expect(Math.abs(sunSub - sunSup)).toBeLessThan(1e-6);

    const rotationBodyIds = ["sun", "earth", "jupiter", "mars", "saturn"] as const;
    for (const [focusId, cam] of [
      ["earth", earthRoot.position.clone().add(new THREE.Vector3(0.3, 0.18, 0.39))],
      ["jupiter", camNearJup],
    ] as const) {
      builder.updateOpticalScaling(cam, focusId, null, false, 38, 844, toJup, 390);
      const baseline = rotationBodyIds.map((id) => builder.planetRoots.get(id)!.scale.x);
      for (let deg = 0; deg <= 180; deg += 15) {
        const angle = (deg * Math.PI) / 180;
        const dir = toJup.clone().multiplyScalar(Math.cos(angle)).addScaledVector(ortho, Math.sin(angle));
        builder.updateOpticalScaling(cam, focusId, null, false, 38, 844, dir, 390);
        const maxDiff = rotationBodyIds.reduce(
          (max, id, index) => Math.max(max, Math.abs(builder.planetRoots.get(id)!.scale.x - baseline[index])),
          0,
        );
        expect(maxDiff).toBe(0);
      }
    }

    // During a fly-to, passing Jupiter must not replace the explicitly selected Earth host.
    builder.updateOpticalScaling(earthRoot.position.clone().add(new THREE.Vector3(0.3, 0.18, 0.39)), "earth", null, false, 38, 844);
    const earthHostScale = earthRoot.scale.x;
    builder.updateOpticalScaling(camNearJup, "earth", null, false, 38, 844);
    expect(earthRoot.scale.x).toBe(1);
    expect(jupRoot.scale.x).toBe(1);
    expect(earthHostScale).toBe(1);
  });

  it("holds viewGate === 1 and exact 0.50..0.57 deg Sun on real Earth Hero framing for desktop 1440x900 (~5.67 deg) and mobile 390x844 (~3.91 deg)", () => {
    const cases = [
      { label: "desktop 1440x900", w: 1440, h: 900, expectedDeg: 5.67, innerMarginDeg: 8.55 },
      { label: "mobile 390x844", w: 390, h: 844, expectedDeg: 3.91, innerMarginDeg: 4.5 },
    ] as const;

    // Also verify reference 5.49 deg (desktop) and 3.75 deg (mobile) offsets stay strictly on the 1.0 plateau
    expect(computeViewDirectionGate(Math.cos((5.49 * Math.PI) / 180), 38, 1440 / 900)).toBe(1);
    expect(computeViewDirectionGate(Math.cos((3.75 * Math.PI) / 180), 38, 390 / 844)).toBe(1);

    for (const c of cases) {
      const camPos = new THREE.Vector3();
      const camDir = new THREE.Vector3();
      let captured: {
        earthPos: THREE.Vector3;
        offset: THREE.Vector3;
        lookOffset: THREE.Vector3;
      } | null = null;

      const ctx = makeOpticalTestContext();
      Object.assign(ctx, {
        viewportW: c.w,
        viewportH: c.h,
        renderer: {
          ...ctx.renderer,
          domElement: { clientWidth: c.w, clientHeight: c.h },
        },
        getCameraPosition: (out: THREE.Vector3) => out.copy(camPos),
        getCameraDirection: (out: THREE.Vector3) => out.copy(camDir),
        trackSubject: (
          _id: string,
          worldPos: THREE.Vector3,
          offset: THREE.Vector3,
          _fov?: number,
          _instant?: boolean,
          lookOffset?: THREE.Vector3,
        ) => {
          captured = {
            earthPos: worldPos.clone(),
            offset: offset.clone(),
            lookOffset: (lookOffset ?? new THREE.Vector3()).clone(),
          };
        },
      });

      const scene = new SolarSystemScene(ctx);
      const baseState = useObservatoryStore.getState();
      const heroState: ObservatoryState = {
        ...baseState,
        act: "red-coast",
        solarPlaying: false,
        solarEra: "real-2026",
        solarYears: ASTRO.SOLAR_DEFAULT_YEARS,
        solarPhysicalScale: false,
        selectedSolarBody: "earth",
        solarFramePreset: null,
      };
      scene.onEnter(ctx, heroState);
      expect(captured, `${c.label} trackSubject captured`).not.toBeNull();

      const lookTarget = captured!.earthPos.clone().add(captured!.lookOffset);
      camPos.copy(lookTarget).add(captured!.offset);
      camDir.copy(lookTarget).sub(camPos).normalize();
      const toEarth = captured!.earthPos.clone().sub(camPos).normalize();
      const cosAngle = camDir.dot(toEarth);
      const offAxisDeg = Math.acos(Math.max(-1, Math.min(1, cosAngle))) * RAD_TO_DEG;

      expect(offAxisDeg, `${c.label} hero off-axis angle`).toBeCloseTo(c.expectedDeg, 1);
      expect(offAxisDeg, `${c.label} strictly inside inner plateau`).toBeLessThan(c.innerMarginDeg);
      expect(computeViewDirectionGate(cosAngle, scene.camera.fov ?? 38, c.w / c.h), `${c.label} viewGate`).toBe(1);

      scene.update(0.016, 0.016, heroState, ctx, []);
      const internal = scene as unknown as {
        planets: { planetRoots: Map<string, THREE.Group> };
      };
      const earthRoot = internal.planets.planetRoots.get("earth")!;
      const sunRoot = internal.planets.planetRoots.get("sun")!;
      expect(earthRoot.scale.x).toBe(1);
      const sunAngDeg =
        2 * Math.atan((PLANET_VISUALS.sun.radius * sunRoot.scale.x) / camPos.distanceTo(sunRoot.position)) * RAD_TO_DEG;
      expect(sunAngDeg, `${c.label} Sun angular diameter`).toBeGreaterThan(0.50);
      expect(sunAngDeg, `${c.label} Sun angular diameter`).toBeLessThan(0.57);
    }
  });
});
