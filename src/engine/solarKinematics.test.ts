import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildHopfFibrationFibers, writeHopfFibrationSegments } from "../domain/geometry4d";
import { getLiveSimFrame, setLiveSimFrame } from "../state/liveSimBridge";
import { useObservatoryStore } from "../state/observatoryStore";
import { ACT_MOTIFS } from "./audio/motifs";
import { SOLAR_SYSTEM_PRESET } from "../data/starSystems";
import { computeHistoricalOrbitVisRadius, getHistoricalOrbitalEntries } from "../domain/epochLifecycle";
import { createBatchedProminenceLoops } from "./prominenceBatch";
import { getPlanetPoleDirectionScene, MAJOR_MOONS, PLANET_VISUALS, solarScaleRadius, type TargetEntry } from "./scenes/solar/solarConfig";
import { SolarEraStructures } from "./scenes/solar/SolarEraStructures";
import { isDiscreteSkyRotationJump } from "./scenes/SurfaceSkyScene";
import type { EngineAssetRegistry } from "./assetRegistry";
import { PhotoidTimeScene } from "./scenes/PhotoidTimeScene";
import { TRIPLE_STAR_VISUAL_MULT, TRISOLARIS_VISUAL_MULT, TripleSunsScene, tripleBodyScale } from "./scenes/TripleSunsScene";
import type { EngineContext } from "./types";

describe("v33.23.0–v33.24.0 behavioral & kinematic invariants", () => {
  it("writes zero-allocation Hopf fibration LineSegments matching buildHopfFibrationFibers exactly", () => {
    const angles = { xw: 0.42, yw: -0.31, zw: 0.19, xy: 0.55, yz: -0.22 };
    const lat = 4;
    const per = 8;
    const steps = 36;
    const scale = 0.92;
    const fibers = buildHopfFibrationFibers(angles, lat, per, steps, scale);
    const out = new Float32Array(lat * per * steps * 2 * 3);
    const written = writeHopfFibrationSegments(angles, out, lat, per, steps, scale);
    expect(written).toBe(out.length);
    let maxErr = 0;
    let ptr = 0;
    for (const fiber of fibers) {
      for (let s = 1; s < fiber.points.length; s++) {
        const a = fiber.points[s - 1];
        const b = fiber.points[s];
        maxErr = Math.max(
          maxErr,
          Math.abs(out[ptr++] - a[0]),
          Math.abs(out[ptr++] - a[1]),
          Math.abs(out[ptr++] - a[2]),
          Math.abs(out[ptr++] - b[0]),
          Math.abs(out[ptr++] - b[1]),
          Math.abs(out[ptr++] - b[2]),
        );
      }
    }
    expect(maxErr).toBeLessThan(1e-5);
  });
  it("computes unit J2000 planetary pole vectors with true retrograde Venus & Uranus", () => {
    const up = new THREE.Vector3(0, 1, 0);
    const cases: { id: string; expectedTiltDeg: number; tolDeg: number; retrograde: boolean }[] = [
      { id: "mercury", expectedTiltDeg: 0.03, tolDeg: 0.2, retrograde: false },
      { id: "venus", expectedTiltDeg: 177.36, tolDeg: 1.0, retrograde: true },
      { id: "earth", expectedTiltDeg: 23.44, tolDeg: 0.5, retrograde: false },
      { id: "mars", expectedTiltDeg: 26.0, tolDeg: 1.5, retrograde: false },
      { id: "jupiter", expectedTiltDeg: 3.13, tolDeg: 0.5, retrograde: false },
      { id: "saturn", expectedTiltDeg: 26.73, tolDeg: 0.5, retrograde: false },
      { id: "uranus", expectedTiltDeg: 97.77, tolDeg: 0.5, retrograde: true },
      { id: "neptune", expectedTiltDeg: 28.32, tolDeg: 0.5, retrograde: false },
    ];
    for (const c of cases) {
      const pole = getPlanetPoleDirectionScene(c.id);
      expect(pole.length()).toBeCloseTo(1.0, 5);
      const tiltDeg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(pole.dot(up), -1, 1)));
      expect(Math.abs(tiltDeg - c.expectedTiltDeg)).toBeLessThan(c.tolDeg);
      if (c.retrograde) {
        expect(pole.y).toBeLessThan(0);
      } else {
        expect(pole.y).toBeGreaterThan(0);
      }
    }
  });
  it("detects only discrete sky rotation jumps (>0.05 rev/frame) and never triggers during smooth diurnal drift", () => {
    let lastSkyRotations = Number.NaN;
    let jumpCount = 0;
    for (let i = 0; i <= 100; i++) {
      const next = i * 0.004;
      const jumped = isDiscreteSkyRotationJump(lastSkyRotations, next);
      lastSkyRotations = next;
      expect(jumped).toBe(false);
    }
    expect(jumpCount).toBe(0);
    if (isDiscreteSkyRotationJump(lastSkyRotations, 0.75)) jumpCount++;
    lastSkyRotations = 0.75;
    expect(jumpCount).toBe(1);
    expect(isDiscreteSkyRotationJump(lastSkyRotations, 0.754)).toBe(false);
  });
  it("batches multi-loop solar prominences into a single merged Mesh with per-vertex aSeed attribute", () => {
    const obj = createBatchedProminenceLoops(5772, { value: 0 }, 6);
    expect(obj).toBeInstanceOf(THREE.Mesh);
    const mesh = obj as THREE.Mesh;
    const aSeed = mesh.geometry.getAttribute("aSeed");
    expect(aSeed).toBeDefined();
    expect(aSeed.count).toBe(mesh.geometry.getAttribute("position").count);
    const mat = mesh.material as THREE.ShaderMaterial;
    expect(mat.vertexShader).toContain("vSeed = aSeed;");
    expect(mat.fragmentShader).toContain("varying float vSeed;");
    mesh.geometry.dispose();
    mat.dispose();
  });
  it("decouples high-rate liveSimBridge frames cleanly from store fallback", () => {
    const fallback = useObservatoryStore.getState().sim;
    setLiveSimFrame(null);
    expect(getLiveSimFrame(fallback)).toBe(fallback);
    const synthetic = { ...fallback, time: fallback.time + 1.25 };
    setLiveSimFrame(synthetic);
    expect(getLiveSimFrame(fallback).time).toBeCloseTo(fallback.time + 1.25, 6);
    setLiveSimFrame(null);
    expect(getLiveSimFrame(fallback)).toBe(fallback);
  });
  it("maps bundled red-coast-elegy, solaris-80s, and bunker-requiem concert tracks into Acts 01, 03 & 05", () => {
    expect(ACT_MOTIFS["red-coast"].flavor).toBe("red-coast-elegy");
    expect(ACT_MOTIFS["surface-sky"].flavor).toBe("solaris-80s");
    expect(ACT_MOTIFS["dark-forest"].flavor).toBe("bunker-requiem");
  });
  it("enforces scientific logarithmic Solar System proportions, adjacent Gap/Diam >= 5.0, and Saturn ring / moon clearances", () => {
    const sun = SOLAR_SYSTEM_PRESET.stars.find((s) => s.id === "sun")!;
    const majors = SOLAR_SYSTEM_PRESET.planets.filter((p) => p.category === "major");
    const jupiter = majors.find((p) => p.id === "jupiter")!;
    const saturn = majors.find((p) => p.id === "saturn")!;

    // Sun clearly dominates; Jupiter <= 30% of Sun radius
    expect(jupiter.visual.overviewRadius / sun.visual.overviewRadius).toBeLessThanOrEqual(0.30);

    // Adjacent major planet orbital spacing: Gap/Diam >= 5.0 (orbit separation / max planet diameter)
    for (let i = 0; i < majors.length - 1; i++) {
      const inner = majors[i];
      const outer = majors[i + 1];
      const rInner = solarScaleRadius(inner.semimajorAu, false);
      const rOuter = solarScaleRadius(outer.semimajorAu, false);
      const maxDiam = 2 * Math.max(inner.visual.overviewRadius, outer.visual.overviewRadius);
      const meanDiam = inner.visual.overviewRadius + outer.visual.overviewRadius;
      const orbitGap = rOuter - rInner;
      expect(orbitGap / maxDiam, `${inner.id}-${outer.id} Gap/MaxDiam`).toBeGreaterThanOrEqual(5.0);
      expect(orbitGap / meanDiam, `${inner.id}-${outer.id} Gap/MeanDiam`).toBeGreaterThanOrEqual(5.5);
    }

    // Saturn outer ring (2.55R mesh outer edge, 2.34R A-ring edge) clears Jupiter's surface by > 1.8 scene units
    const rJup = solarScaleRadius(jupiter.semimajorAu, false);
    const rSat = solarScaleRadius(saturn.semimajorAu, false);
    const saturnRingOuterR = saturn.visual.overviewRadius * 2.55;
    expect(rSat - saturnRingOuterR - (rJup + jupiter.visual.overviewRadius)).toBeGreaterThan(1.8);

    // Every major moon stays strictly outside its parent's atmosphere/ring envelope and inside neighboring planet orbits
    const planetById = new Map(SOLAR_SYSTEM_PRESET.planets.map((p) => [p.id, p]));
    const orbitById = new Map(SOLAR_SYSTEM_PRESET.planets.map((p) => [p.id, solarScaleRadius(p.semimajorAu, false)]));
    for (const moon of MAJOR_MOONS) {
      const parent = planetById.get(moon.parentId)!;
      const parentR = parent.visual.overviewRadius;
      const minClear =
        moon.parentId === "saturn"
          ? parentR * 2.55
          : moon.parentId === "uranus"
            ? parentR * 1.64
            : parentR * (parent.visual.atmo?.radiusMult ?? 1.0);
      expect(moon.orbitRadius - moon.radius, `${moon.id} inner clearance`).toBeGreaterThan(minClear);
      const parentOrbit = orbitById.get(moon.parentId)!;
      for (const other of majors) {
        if (other.id === moon.parentId) continue;
        const distToNeighbor = Math.abs(orbitById.get(other.id)! - parentOrbit);
        expect(moon.orbitRadius + moon.radius, `${moon.id} vs ${other.id}`).toBeLessThan(distToNeighbor * 0.45);
      }
    }

    // Every Earth-centered historical orbital track sits strictly outside Earth's atmosphere envelope (guards against double-scaling)
    const earth = planetById.get("earth")!;
    const earthAtmoR = earth.visual.overviewRadius * (earth.visual.atmo?.radiusMult ?? 1.06);
    for (const entry of getHistoricalOrbitalEntries()) {
      const orb = entry.historicalOrbital!;
      if (orb.center) continue;
      const aVis = computeHistoricalOrbitVisRadius(orb.perigeeKm, orb.apogeeKm, orb.eccentricity);
      const perigeeVis = aVis * (1 - orb.eccentricity);
      expect(perigeeVis, `${entry.id} perigee outside Earth atmosphere`).toBeGreaterThan(earthAtmoR * 1.1);
    }
  });
});
function makeStubContext(): EngineContext {
  const texture = new THREE.Texture();
  const assets = {
    coronaTex: texture,
    milkyWayTex: texture,
    envMap: null,
    sphereHigh: new THREE.SphereGeometry(1, 8, 6),
    sphereMed: new THREE.SphereGeometry(1, 8, 6),
    sphereLow: new THREE.SphereGeometry(1, 8, 6),
    rockyBumpTex: texture,
    metalNormalTex: texture,
    terrainPBR: { map: texture, normalMap: texture, roughnessMap: texture },
    hullPBR: { map: texture, normalMap: texture, roughnessMap: texture },
    atmoLuts: { transmittanceTex: texture, multiScatterTex: texture },
    loadImageTexture: () => texture,
    loadNormalizedGLB: async () => new THREE.Group(),
  } as unknown as EngineAssetRegistry;
  return {
    renderer: {
      domElement: { clientWidth: 1280, clientHeight: 800 },
      shadowMap: { needsUpdate: false, autoUpdate: true },
    },
    scene: new THREE.Scene(),
    assets,
    isSoftwareRenderer: true,
    uGlobalTime: { value: 0 },
    viewportW: 1280,
    viewportH: 800,
    projectToScreen: () => ({ x: 640, y: 400, visible: true }),
    flyToPoint: () => undefined,
    aimCameraAtDirection: () => undefined,
    createStarMaterial: () =>
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(1, 1, 1) }, uTime: { value: 0 } },
      }),
    createCoronaShell: (_k: number, r: number) => new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6)),
    createCoronaSprite: (_k: number, size: number, opacity = 1) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ opacity }));
      s.scale.set(size, size, 1);
      return s;
    },
    setCameraLimits: () => undefined,
    getCameraPosition: (out: THREE.Vector3) => out.set(0, 0, 5),
    disposeTree: () => undefined,
  } as unknown as EngineContext;
}
describe("v36.29 Multi-Act Cinema Overhaul (Acts 02 & 06)", () => {
  it("elevates TripleSunsScene star & Trisolaris visual prominence with consistent scale multipliers", () => {
    expect(TRIPLE_STAR_VISUAL_MULT).toBeGreaterThanOrEqual(1.35);
    expect(TRISOLARIS_VISUAL_MULT).toBeGreaterThanOrEqual(1.45);
    expect(tripleBodyScale("star", 0.2)).toBeCloseTo(0.2 * TRIPLE_STAR_VISUAL_MULT, 6);
    expect(tripleBodyScale("planet", 0.08)).toBeCloseTo(0.08 * TRISOLARIS_VISUAL_MULT, 6);
    const ctx = makeStubContext();
    const scene = new TripleSunsScene(ctx);
    const atmoMat = (scene as unknown as { planetAtmoMat: THREE.ShaderMaterial | null }).planetAtmoMat;
    expect(atmoMat).not.toBeNull();
    expect(atmoMat!.uniforms.uIntensity.value).toBeGreaterThanOrEqual(1.6);
    scene.dispose(ctx);
  });
  it("tightens PhotoidTimeScene corona halo to prevent outer banding and attaches a dual-layer Mach bow-shock envelope", () => {
    const ctx = makeStubContext();
    const scene = new PhotoidTimeScene(ctx);
    const starCorona = (scene as unknown as { starCorona: THREE.Sprite }).starCorona;
    const wakeCone = (scene as unknown as { wakeCone: THREE.Mesh }).wakeCone;
    // Tightened corona sprite (<= 2.8) eliminates circular halo banding while keeping strong photosphere glow
    expect(starCorona.scale.x).toBeLessThanOrEqual(2.8);
    expect(starCorona.scale.x).toBeGreaterThanOrEqual(2.0);
    // Dual-layer Cherenkov bow shock attached as child of wakeCone (inherits beamWidth scaling & scene disposal)
    expect(wakeCone.children.length).toBeGreaterThanOrEqual(1);
    const envelope = wakeCone.children[0] as THREE.Mesh;
    expect(envelope).toBeInstanceOf(THREE.Mesh);
    expect(envelope.material).toBeInstanceOf(THREE.ShaderMaterial);
    scene.dispose(ctx);
  });
});

describe("Death's End Crisis & Bunker Era 3D zero-collision & canon placement invariants", () => {
  it("enforces anti-solar umbra alignment, 360-deg moon clearance, zero city-to-city overlap, flush Pluto vault, and canon lifecycles", () => {
    const ctx = makeStubContext();
    const root = new THREE.Group();
    const earthInertialGroup = new THREE.Group();
    const plutoRoot = new THREE.Group();
    root.add(earthInertialGroup, plutoRoot);
    const targets = new Map<string, TargetEntry>();
    const eras = new SolarEraStructures(root, earthInertialGroup, plutoRoot, ctx, targets);

    const planetRoots = new Map<string, THREE.Group>();
    const planetSurfaces = new Map<string, THREE.Mesh>();
    const orbitRadii = new Map<string, number>();
    for (const p of SOLAR_SYSTEM_PRESET.planets) {
      const pRoot = new THREE.Group();
      const surf = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 4));
      surf.scale.setScalar(p.visual.overviewRadius);
      pRoot.add(surf);
      root.add(pRoot);
      planetRoots.set(p.id, pRoot);
      planetSurfaces.set(p.id, surf);
      orbitRadii.set(p.id, solarScaleRadius(p.semimajorAu, false));
    }
    planetRoots.set("pluto", plutoRoot);
    const plutoPreset = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "pluto")!;
    const plutoSurf = planetSurfaces.get("pluto")!;
    plutoSurf.scale.setScalar(plutoPreset.visual.overviewRadius);

    const outerMoonExtent = (planetId: string) =>
      Math.max(
        0,
        ...MAJOR_MOONS.filter((m) => m.parentId === planetId).map((m) => m.orbitRadius + m.radius),
      );

    // --- 1. Crisis / Deterrence Era (2208 CE) ---
    const crisisState = {
      ...useObservatoryStore.getState(),
      solarEra: "crisis-deterrence" as const,
      solarYears: 208.5,
      solarPlaying: false,
      solarPhysicalScale: false,
    };
    const earthOrb = orbitRadii.get("earth")!;
    const jupOrb = orbitRadii.get("jupiter")!;
    planetRoots.get("earth")!.position.set(earthOrb, 0, 0);
    earthInertialGroup.position.copy(planetRoots.get("earth")!.position);
    planetRoots.get("jupiter")!.position.set(jupOrb, 0, 0);

    eras.update(0, 0, 208.5, false, planetRoots, planetSurfaces, crisisState);
    root.updateMatrixWorld(true);

    // GW Earth array is not yet built in 2208 CE (starts 2213, Deterrence Era Year 5)
    const gwObj = targets.get("gw-earth")!.object;
    expect(gwObj.visible).toBe(false);

    // Doomsday Fleet clears Jupiter's outermost moon (Callisto) across 360 deg on the sunward side
    const fleet = eras.crisisDoomsdayFleet!;
    expect(fleet.visible).toBe(true);
    const jupPosCrisis = planetRoots.get("jupiter")!.position;
    const fleetFromJup = fleet.position.clone().sub(jupPosCrisis);
    const fleetHalfDepth = 0.31 * fleet.scale.x;
    expect(fleetFromJup.length() - fleetHalfDepth).toBeGreaterThan(outerMoonExtent("jupiter") + 0.08);
    expect(fleetFromJup.clone().normalize().dot(jupPosCrisis.clone().normalize())).toBeLessThan(-0.95);

    // --- 1b. Deterrence Era (2225 CE, Year 17): GW Earth Array active & clear of Earth atmo/elevators/Moon ---
    const deterrenceState = { ...crisisState, solarYears: 225.5 };
    eras.update(0, 0, 225.5, false, planetRoots, planetSurfaces, deterrenceState);
    root.updateMatrixWorld(true);
    expect(gwObj.visible).toBe(true);
    const gwLocalDist = gwObj.position.length();
    const earthPreset = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")!;
    const earthAtmoR = earthPreset.visual.overviewRadius * (earthPreset.visual.atmo?.radiusMult ?? 1.06);
    const moonSpec = MAJOR_MOONS.find((m) => m.id === "moon")!;
    const gwApproxRadius = 0.85 * 0.044 * 0.5;
    expect(gwLocalDist - gwApproxRadius).toBeGreaterThan(earthAtmoR * 1.5);
    expect(gwLocalDist + gwApproxRadius).toBeLessThan(moonSpec.orbitRadius - moonSpec.radius);
    // Out-of-plane clearance from Earth's equatorial space elevator plane
    const earthPole = getPlanetPoleDirectionScene("earth");
    expect(Math.abs(gwObj.position.dot(earthPole))).toBeGreaterThan(0.10);

    // --- 2. Bunker Era Year 10 (2343 CE — all 4 gas-giant bunkers + Halo City active) across 360 deg ---
    const bunkerState = {
      ...useObservatoryStore.getState(),
      solarEra: "bunker-era" as const,
      solarYears: 343.5,
      solarPlaying: false,
      solarPhysicalScale: false,
    };

    const bunkerConfigs = [
      { id: "bunker-jupiter", planetId: "jupiter", root: eras.bunkerJupiterRoot, radius: 0.072 * 0.5 },
      { id: "halo-city", planetId: "jupiter", root: eras.haloCityRoot, radius: 0.084 * 0.5 },
      { id: "bunker-saturn", planetId: "saturn", root: eras.bunkerSaturnRoot, radius: 0.068 * 0.5 },
      { id: "bunker-uranus", planetId: "uranus", root: eras.bunkerUranusRoot, radius: 0.050 * 0.5 },
      { id: "bunker-neptune", planetId: "neptune", root: eras.bunkerNeptuneRoot, radius: 0.050 * 0.5 },
    ] as const;

    const satOrb = orbitRadii.get("saturn")!;
    const satOuterMoon = outerMoonExtent("saturn");

    for (let deg = 0; deg < 360; deg += 45) {
      const theta = THREE.MathUtils.degToRad(deg);
      for (const p of SOLAR_SYSTEM_PRESET.planets) {
        const r = orbitRadii.get(p.id)!;
        const pRoot = planetRoots.get(p.id)!;
        pRoot.position.set(Math.cos(theta) * r, 0, Math.sin(theta) * r);
      }
      eras.update(0, 0, 343.5, false, planetRoots, planetSurfaces, bunkerState);
      root.updateMatrixWorld(true);

      for (const cfg of bunkerConfigs) {
        expect(cfg.root.visible, `${cfg.id} visible at 2343`).toBe(true);
        const pPos = planetRoots.get(cfg.planetId)!.position;
        const sunToPlanet = pPos.clone().normalize();
        const planetToCity = cfg.root.position.clone().sub(pPos);
        const distFromPlanet = planetToCity.length();

        // Anti-solar leeward ray alignment
        expect(
          planetToCity.clone().normalize().dot(sunToPlanet),
          `${cfg.id} anti-solar alignment at ${deg} deg`,
        ).toBeGreaterThan(0.95);

        // Outermost moon clearance across 360 deg (accounting for sub-city axial spread on Jupiter)
        const axialSpread = cfg.id === "bunker-jupiter" ? 0.04 : 0;
        const maxMoon = outerMoonExtent(cfg.planetId);
        expect(
          distFromPlanet - axialSpread - cfg.radius,
          `${cfg.id} outer moon clearance at ${deg} deg`,
        ).toBeGreaterThan(maxMoon + 0.08);

        // Strictly inside host gas giant's tapered umbra shadow radius (0.72 * planetRadius)
        const axial = planetToCity.dot(sunToPlanet);
        const perp = planetToCity.clone().addScaledVector(sunToPlanet, -axial).length();
        const planetR = PLANET_VISUALS[cfg.planetId].radius;
        expect(
          perp + cfg.radius,
          `${cfg.id} inside umbra cone at ${deg} deg`,
        ).toBeLessThan(planetR * 0.72);
      }

      // Pairwise 3D zero-collision among all 3 Jupiter sub-cities AND Halo City
      const jupWorldCenters = eras.bunkerJupiterRoot.children
        .filter((c) => c.visible)
        .map((c) => c.getWorldPosition(new THREE.Vector3()));
      expect(jupWorldCenters.length).toBe(3);
      const jupSubR = 0.072 * 0.5;
      for (let i = 0; i < jupWorldCenters.length; i++) {
        for (let j = i + 1; j < jupWorldCenters.length; j++) {
          const d = jupWorldCenters[i].distanceTo(jupWorldCenters[j]);
          expect(d, `bunker-jupiter sub-city (${i},${j}) clearance at ${deg} deg`).toBeGreaterThan(
            jupSubR * 2 + 0.05,
          );
        }
        // Every Jupiter sub-city strictly inside Jupiter's umbra cylinder AND clear of Callisto
        const jPos = planetRoots.get("jupiter")!.position;
        const sunToJup = jPos.clone().normalize();
        const rel = jupWorldCenters[i].clone().sub(jPos);
        expect(rel.length() - jupSubR).toBeGreaterThan(outerMoonExtent("jupiter") + 0.12);
        const ax = rel.dot(sunToJup);
        const perp = rel.clone().addScaledVector(sunToJup, -ax).length();
        expect(perp + jupSubR).toBeLessThan(PLANET_VISUALS.jupiter.radius * 0.72);
      }

      // Halo City vs every Jupiter sub-city
      const haloWorld = eras.haloCityRoot.getWorldPosition(new THREE.Vector3());
      const haloR = 0.084 * 0.5;
      for (let i = 0; i < jupWorldCenters.length; i++) {
        const d = haloWorld.distanceTo(jupWorldCenters[i]);
        expect(d, `halo-city vs bunker-jupiter[${i}] at ${deg} deg`).toBeGreaterThan(
          jupSubR + haloR + 0.05,
        );
      }

      // Halo City stays strictly inside Jupiter's Hill/neighbor boundary (never encroaches on Saturn's moon system)
      const haloHelioDist = haloWorld.length();
      expect(haloHelioDist + haloR).toBeLessThan(satOrb - satOuterMoon);
    }

    // Bunker Era Year 35 (2368 CE): Pluto Heritage Vault active and recessed flush on Pluto's crust, Halo City already decommissioned (2344)
    eras.update(0, 0, 368.5, false, planetRoots, planetSurfaces, { ...bunkerState, solarYears: 368.5 });
    root.updateMatrixWorld(true);
    const plutoVault = targets.get("pluto-vault")!.object;
    expect(plutoVault.visible).toBe(true);
    expect(eras.haloCityRoot.visible).toBe(false);
    const plutoWorld = plutoRoot.getWorldPosition(new THREE.Vector3());
    const vaultWorld = plutoVault.getWorldPosition(new THREE.Vector3());
    const vaultDistFromPluto = vaultWorld.distanceTo(plutoWorld);
    expect(vaultDistFromPluto).toBeCloseTo(plutoPreset.visual.overviewRadius * 0.965, 4);
    const charonSpec = MAJOR_MOONS.find((m) => m.id === "charon")!;
    expect(vaultDistFromPluto + 0.012).toBeLessThan(charonSpec.orbitRadius - charonSpec.radius);

    // --- 3. Canon Lifecycle Visibility Gates ---
    // Pre-construction (2330 CE): Bunker cities and Halo City hidden
    eras.update(0, 0, 330.5, false, planetRoots, planetSurfaces, { ...bunkerState, solarYears: 330.5 });
    expect(eras.bunkerJupiterRoot.visible).toBe(false);
    expect(eras.haloCityRoot.visible).toBe(false);
    expect(plutoVault.visible).toBe(false);

    // Post-Wade decommissioning (2345 CE & 2385 CE): Halo City hidden, Jupiter Bunker still active
    eras.update(0, 0, 385.5, false, planetRoots, planetSurfaces, { ...bunkerState, solarYears: 385.5 });
    expect(eras.haloCityRoot.visible).toBe(false);
    expect(eras.bunkerJupiterRoot.visible).toBe(true);
    expect(plutoVault.visible).toBe(true);
  });
});
