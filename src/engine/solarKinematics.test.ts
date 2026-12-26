import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildHopfFibrationFibers, writeHopfFibrationSegments } from "../domain/geometry4d";
import { getLiveSimFrame, setLiveSimFrame } from "../state/liveSimBridge";
import { useObservatoryStore } from "../state/observatoryStore";
import { ACT_MOTIFS } from "./audio/motifs";
import { SOLAR_SYSTEM_PRESET } from "../data/starSystems";
import { computeHistoricalOrbitVisRadius, getHistoricalOrbitalEntries } from "../domain/epochLifecycle";
import { createBatchedProminenceLoops } from "./prominenceBatch";
import { getPlanetPoleDirectionScene, MAJOR_MOONS, solarScaleRadius } from "./scenes/solar/solarConfig";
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
    const obj = createBatchedProminenceLoops(5778, { value: 0 }, 6);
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
  it("maps bundled red-coast-elegy and bunker-requiem concert tracks into Acts 03 & 05", () => {
    expect(ACT_MOTIFS["surface-sky"].flavor).toBe("red-coast-elegy");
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
    terrainPBR: { map: texture, normalMap: texture, roughnessMap: texture },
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
