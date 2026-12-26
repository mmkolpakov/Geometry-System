/**
 * Non-heuristic multi-act physics & 3D geometry oracle covering:
 *  - Act 01: Alpha Centauri A+B+C1 3D & 2D pinhole screen separation (zero visual merging)
 *  - Act 02: Blue Roche potential grid default visibility + exact 4-body Newtonian planet acceleration
 *  - Act 03: Canonical 10 Foucault Pendulum Gates (5 left + 5 right), flush terrain grounding, zero Box3 overlaps & swing animation
 *  - Act 06: Real Blaauw (1961) slingshot planet escape vs sub-critical orbit + persistent luminous disruption remnant
 */

import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { getActCameraPreset } from "../data/sceneProfiles";
import { ALPHA_CEN_AB_PRESET } from "../data/starSystems";
import {
  cloneBodies,
  createTriplePreset,
  diagnostics3D,
  presetSofteningSq,
  stepBodies3D,
  type TriplePresetId,
} from "../domain/nbody3d";
import {
  PHOTOID_CANONICAL_STRIKE,
  PHOTOID_SUBCRITICAL_PRESET,
} from "../domain/sagaPhysics";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import type { EngineAssetRegistry } from "./assetRegistry";
import { PhotoidTimeScene } from "./scenes/PhotoidTimeScene";
import { PresetStarSystemRenderer } from "./scenes/solar/PresetStarSystemRenderer";
import { SurfaceSkyScene } from "./scenes/SurfaceSkyScene";
import { TripleSunsScene } from "./scenes/TripleSunsScene";
import type { EngineContext } from "./types";

function makeOracleContext(): EngineContext {
  const texture = new THREE.Texture();
  const sphereHigh = new THREE.SphereGeometry(1, 12, 8);
  const sphereMed = new THREE.SphereGeometry(1, 8, 6);
  const sphereLow = new THREE.SphereGeometry(1, 8, 6);
  const assets = {
    coronaTex: texture,
    milkyWayTex: texture,
    envMap: null,
    sphereHigh,
    sphereMed,
    sphereLow,
    rockyBumpTex: texture,
    gasBandBumpTex: texture,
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
        uniforms: {
          uColor: { value: new THREE.Color(1, 1, 1) },
          uTime: { value: 0 },
          uRupture: { value: 0 },
          uCoreHeat: { value: 0 },
        },
      }),
    createCoronaShell: (_k: number, r: number) => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(1, 8, 6),
        new THREE.ShaderMaterial({
          uniforms: {
            uColor: { value: new THREE.Color(1, 1, 1) },
            uOpacity: { value: 0.55 },
          },
        }),
      );
      mesh.scale.setScalar(r);
      return mesh;
    },
    createCoronaSprite: (_k: number, size: number, opacity = 1) => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ opacity }));
      sprite.scale.set(size, size, 1);
      return sprite;
    },
    setCameraLimits: () => undefined,
    getCameraPosition: (out: THREE.Vector3) => out.set(0, 0, 5),
    disposeTree: () => undefined,
  } as unknown as EngineContext;
}

function projectToPixels(
  worldPos: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
): { x: number; y: number; ndcX: number; ndcY: number; ndcZ: number } {
  const ndc = worldPos.clone().project(camera);
  return {
    x: (ndc.x * 0.5 + 0.5) * width,
    y: (1 - (ndc.y * 0.5 + 0.5)) * height,
    ndcX: ndc.x,
    ndcY: ndc.y,
    ndcZ: ndc.z,
  };
}

describe("Act 01 Oracle: Alpha Centauri A+B+C1 3D & 2D Separation (zero visual merging)", () => {
  it("keeps Alpha Cen A, Alpha Cen B, and C1/S1 widely separated in 3D (>3x combined radii) and 2D screen (>=120 px at 1280x800)", () => {
    const ctx = makeOracleContext();
    const parent = new THREE.Group();
    const renderer = new PresetStarSystemRenderer(parent, ctx, ALPHA_CEN_AB_PRESET);
    renderer.updatePositions(0, false);
    parent.updateMatrixWorld(true);

    const targetA = renderer.targets.get("alpha-cen-a")!;
    const targetB = renderer.targets.get("alpha-cen-b-companion")!;
    const targetC = renderer.targets.get("alpha-cen-a-c1")!;
    expect(targetA).toBeDefined();
    expect(targetB).toBeDefined();
    expect(targetC).toBeDefined();

    const posA = new THREE.Vector3();
    const posB = new THREE.Vector3();
    const posC = new THREE.Vector3();
    targetA.object.getWorldPosition(posA);
    targetB.object.getWorldPosition(posB);
    targetC.object.getWorldPosition(posC);

    const rA = ALPHA_CEN_AB_PRESET.stars[0].visual.overviewRadius;
    const rC = ALPHA_CEN_AB_PRESET.planets.find((p) => p.id === "alpha-cen-a-c1")!.visual.overviewRadius;
    const rB = ALPHA_CEN_AB_PRESET.planets.find((p) => p.id === "alpha-cen-b-companion")!.visual.overviewRadius;

    // 3D separation > 3x combined radii for every pair
    const dist3DAB = posA.distanceTo(posB);
    const dist3DAC = posA.distanceTo(posC);
    const dist3DBC = posB.distanceTo(posC);
    expect(dist3DAB).toBeGreaterThan(3 * (rA + rB));
    expect(dist3DAC).toBeGreaterThan(3 * (rA + rC));
    expect(dist3DBC).toBeGreaterThan(3 * (rB + rC));

    // Real PerspectiveCamera at framePresets.full (1280x800, Act 01 FOV 38 deg)
    const fullPreset = ALPHA_CEN_AB_PRESET.framePresets.full;
    const act01Fov = getActCameraPreset("red-coast").fov ?? 38;
    const camera = new THREE.PerspectiveCamera(act01Fov, 1280 / 800, 0.02, 1800);
    camera.position.set(...fullPreset.pos);
    camera.lookAt(...fullPreset.target);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();

    const scrA = projectToPixels(posA, camera, 1280, 800);
    const scrB = projectToPixels(posB, camera, 1280, 800);
    const scrC = projectToPixels(posC, camera, 1280, 800);

    // All three bodies in front of camera and strictly inside viewport
    for (const [label, s] of [["A", scrA], ["B", scrB], ["C1", scrC]] as const) {
      expect(s.ndcZ, `${label} in front of camera`).toBeGreaterThan(-1);
      expect(s.ndcZ, `${label} within far plane`).toBeLessThan(1);
      expect(Math.abs(s.ndcX), `${label} X in frame`).toBeLessThan(0.96);
      expect(Math.abs(s.ndcY), `${label} Y in frame`).toBeLessThan(0.96);
    }

    const pxAB = Math.hypot(scrA.x - scrB.x, scrA.y - scrB.y);
    const pxAC = Math.hypot(scrA.x - scrC.x, scrA.y - scrC.y);
    const pxBC = Math.hypot(scrB.x - scrC.x, scrB.y - scrC.y);

    expect(pxAB, `Alpha Cen A-B screen sep ${pxAB.toFixed(1)}px`).toBeGreaterThanOrEqual(120);
    expect(pxAC, `Alpha Cen A-C1 screen sep ${pxAC.toFixed(1)}px`).toBeGreaterThanOrEqual(120);
    expect(pxBC, `Alpha Cen B-C1 screen sep ${pxBC.toFixed(1)}px`).toBeGreaterThanOrEqual(120);

    // Also verify A-B stays widely separated (>= 120 px) across the full 79.91-year binary orbit
    let minOrbitPxAB = Infinity;
    for (let k = 0; k < 40; k++) {
      renderer.updatePositions((k / 40) * 79.91, false);
      parent.updateMatrixWorld(true);
      targetA.object.getWorldPosition(posA);
      targetB.object.getWorldPosition(posB);
      const a2 = projectToPixels(posA, camera, 1280, 800);
      const b2 = projectToPixels(posB, camera, 1280, 800);
      minOrbitPxAB = Math.min(minOrbitPxAB, Math.hypot(a2.x - b2.x, a2.y - b2.y));
    }
    expect(minOrbitPxAB, `Full orbit min A-B screen sep ${minOrbitPxAB.toFixed(1)}px`).toBeGreaterThanOrEqual(120);

    // Verify tightened companion corona sprite scale (2.35x vs old bloated 3.6x)
    const compSprite = targetB.object.children.find((ch) => ch instanceof THREE.Sprite);
    expect(compSprite).toBeDefined();
    expect(compSprite!.scale.x).toBeCloseTo(rB * 2.35, 3);

    renderer.dispose(ctx);
  });
});

describe("Act 02 Oracle: Blue Roche Potential Grid & Honest 4-Body Newtonian Planet Physics", () => {
  it("enables showPotentialGrid by default and renders a visible potentialMesh + drop stems", () => {
    const storeState = useObservatoryStore.getState();
    expect(storeState.showPotentialGrid).toBe(true);

    const ctx = makeOracleContext();
    const scene = new TripleSunsScene(ctx);
    const state: ObservatoryState = {
      ...storeState,
      act: "three-suns",
      testMode: true,
    };
    scene.onEnter(ctx, state);
    scene.update(0.016, 0.016, state, ctx, []);

    const priv = scene as unknown as {
      potentialMesh: THREE.Mesh;
      potentialDropStems: THREE.LineSegments;
    };
    expect(priv.potentialMesh.visible).toBe(true);
    expect(priv.potentialDropStems.visible).toBe(true);
    expect(priv.potentialMesh.children.length).toBeGreaterThanOrEqual(1);
    expect((priv.potentialDropStems.material as THREE.LineBasicMaterial).opacity).toBeGreaterThanOrEqual(0.4);

    scene.dispose(ctx);
  });

  it("integrates the 4th body (planet) with exact analytical 3-star Newtonian acceleration (< 1e-5)", () => {
    const presets: TriplePresetId[] = ["chaotic", "alpha-centauri", "figure-eight", "kozai-lidov"];
    const h = 1e-5;

    for (const preset of presets) {
      const bodies = createTriplePreset(preset);
      const softSq = presetSofteningSq(preset);
      expect(bodies.length).toBe(4);
      expect(bodies[3].kind).toBe("planet");
      expect(bodies[3].mass).toBe(0);

      // Analytical 3-star Newtonian gravitational acceleration on planet Trisolaris
      const p = bodies[3];
      const expectedAcc: [number, number, number] = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const s = bodies[k];
        const dx = p.pos[0] - s.pos[0];
        const dy = p.pos[1] - s.pos[1];
        const dz = p.pos[2] - s.pos[2];
        const r2 = dx * dx + dy * dy + dz * dz + softSq;
        const invR3 = 1 / (r2 * Math.sqrt(r2));
        expectedAcc[0] -= s.mass * dx * invR3;
        expectedAcc[1] -= s.mass * dy * invR3;
        expectedAcc[2] -= s.mass * dz * invR3;
      }

      // Measure actual acceleration produced by Yoshida-4 stepBodies3D via symmetric central difference
      const fwd = cloneBodies(bodies);
      const bwd = cloneBodies(bodies);
      stepBodies3D(fwd, h, "yoshida4", 4, softSq);
      stepBodies3D(bwd, -h, "yoshida4", 4, softSq);

      const measuredAcc: [number, number, number] = [
        (fwd[3].vel[0] - bwd[3].vel[0]) / (2 * h),
        (fwd[3].vel[1] - bwd[3].vel[1]) / (2 * h),
        (fwd[3].vel[2] - bwd[3].vel[2]) / (2 * h),
      ];

      const accErr = Math.hypot(
        measuredAcc[0] - expectedAcc[0],
        measuredAcc[1] - expectedAcc[1],
        measuredAcc[2] - expectedAcc[2],
      );
      expect(Number.isFinite(accErr), `${preset} finite acceleration`).toBe(true);
      expect(accErr, `${preset} planet acceleration error ${accErr}`).toBeLessThan(1e-5);

      // Verify multi-step 4-body evolution stays finite with bounded 3-star energy drift
      const evolve = cloneBodies(bodies);
      const e0 = diagnostics3D(evolve, softSq).energy;
      for (let step = 0; step < 250; step++) {
        stepBodies3D(evolve, 0.02, "yoshida4", 4, softSq);
      }
      for (const b of evolve) {
        expect(b.pos.every(Number.isFinite)).toBe(true);
        expect(b.vel.every(Number.isFinite)).toBe(true);
      }
      const relDrift = Math.abs((diagnostics3D(evolve, softSq).energy - e0) / e0);
      expect(relDrift, `${preset} energy drift ${relDrift}`).toBeLessThan(1e-5);
    }
  });
});

describe("Act 03 Oracle: Canonical 10 Foucault Pendulum Gates (Colonnade Grounding, Separation & Swing)", () => {
  it("builds 10 symmetric pendulum gates (5 left, 5 right) flush on terrain with zero Box3 overlap and animated bob swing", () => {
    const ctx = makeOracleContext();
    const scene = new SurfaceSkyScene(ctx);
    scene.group.updateMatrixWorld(true);

    // 1. Exact count: 5 left (x < 0) + 5 right (x > 0) = 10 gates
    expect(scene.pendulumGates).toHaveLength(10);
    const leftGates = scene.pendulumGates.filter((g) => g.x < 0);
    const rightGates = scene.pendulumGates.filter((g) => g.x > 0);
    expect(leftGates).toHaveLength(5);
    expect(rightGates).toHaveLength(5);
    expect(scene.pendulumBobsInstanced.count).toBe(10);
    expect(scene.pendulumWiresInstanced.count).toBe(20);

    // Find monumentGroup (parent of pendulumBobsInstanced) and terrain mesh
    const monumentGroup = scene.pendulumBobsInstanced.parent!;
    expect(monumentGroup).toBeDefined();
    monumentGroup.updateMatrixWorld(true);
    const terrainMesh = scene.group.children.find(
      (ch): ch is THREE.Mesh =>
        ch instanceof THREE.Mesh && ch.material === scene.surfaceTerrainMat,
    );
    expect(terrainMesh).toBeDefined();

    // 2. Raycast terrain surface under every gate to verify flush grounding + construct per-gate Box3
    const raycaster = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const gateBoxes: THREE.Box3[] = [];
    const pyramidPlinthBox = new THREE.Box3(
      new THREE.Vector3(-9.8, -5, monumentGroup.position.z - 9.8),
      new THREE.Vector3(9.8, 15, monumentGroup.position.z + 9.8),
    );

    const entryCam = new THREE.PerspectiveCamera(scene.camera.fov ?? 54, 1280 / 800, 0.1, 420);
    entryCam.position.set(...scene.camera.pos);
    entryCam.lookAt(...scene.camera.target);
    entryCam.updateMatrixWorld();
    entryCam.updateProjectionMatrix();

    for (let i = 0; i < scene.pendulumGates.length; i++) {
      const g = scene.pendulumGates[i];
      const worldX = monumentGroup.position.x + g.x;
      const worldZ = monumentGroup.position.z + g.z;
      const gateBaseWorldY = monumentGroup.position.y + (g.y - 4.15 * g.scale);

      raycaster.set(new THREE.Vector3(worldX, 25, worldZ), down);
      const hits = raycaster.intersectObject(terrainMesh!, false);
      expect(hits.length, `terrain raycast hit under gate ${i}`).toBeGreaterThan(0);
      const groundY = hits[0].point.y;
      expect(
        Math.abs(gateBaseWorldY - groundY),
        `gate ${i} flush terrain delta ${(gateBaseWorldY - groundY).toFixed(4)}`,
      ).toBeLessThan(0.05);

      const hw = 1.34 * g.scale;
      const hd = 0.46 * g.scale;
      const box = new THREE.Box3(
        new THREE.Vector3(worldX - hw, gateBaseWorldY - 0.1, worldZ - hd),
        new THREE.Vector3(worldX + hw, gateBaseWorldY + 4.7 * g.scale, worldZ + hd),
      );
      expect(box.intersectsBox(pyramidPlinthBox), `gate ${i} clears Pyramid`).toBe(false);
      gateBoxes.push(box);

      // Framed cleanly inside default entry camera
      const scr = projectToPixels(
        new THREE.Vector3(worldX, gateBaseWorldY + 2.1 * g.scale, worldZ),
        entryCam,
        1280,
        800,
      );
      expect(Math.abs(scr.ndcX), `gate ${i} inside entry horizontal FOV`).toBeLessThan(0.95);
      expect(scr.ndcZ, `gate ${i} in front of entry camera`).toBeLessThan(1);
    }

    // 3. Zero pairwise gate Box3 intersections
    for (let i = 0; i < gateBoxes.length; i++) {
      for (let j = i + 1; j < gateBoxes.length; j++) {
        expect(gateBoxes[i].intersectsBox(gateBoxes[j]), `gate ${i} vs ${j} overlap`).toBe(false);
      }
    }

    // 4. Verify animated bob displacement across 30 frames
    const state: ObservatoryState = {
      ...useObservatoryStore.getState(),
      act: "surface-sky",
      triplePlaying: true,
      tripleSpeed: 1.0,
      testMode: true,
    };
    scene.onEnter(ctx, state);
    scene.update(1 / 30, 1 / 30, state, ctx, []);

    const mat = new THREE.Matrix4();
    const initialBobPos = scene.pendulumGates.map((_, i) => {
      scene.pendulumBobsInstanced.getMatrixAt(i, mat);
      return new THREE.Vector3().setFromMatrixPosition(mat);
    });

    for (let f = 1; f <= 30; f++) {
      scene.update(1 / 30, (f + 1) / 30, state, ctx, []);
    }

    let minBobDisp = Infinity;
    for (let i = 0; i < scene.pendulumGates.length; i++) {
      scene.pendulumBobsInstanced.getMatrixAt(i, mat);
      const afterPos = new THREE.Vector3().setFromMatrixPosition(mat);
      const disp = afterPos.distanceTo(initialBobPos[i]);
      minBobDisp = Math.min(minBobDisp, disp);
      expect(disp, `bob ${i} animated displacement`).toBeGreaterThan(0.05);
    }
    expect(minBobDisp).toBeGreaterThan(0.05);

    scene.dispose(ctx);
  });
});

describe("Act 06 Oracle: Real Blaauw Slingshot Planet Escape & Persistent Luminous Remnant", () => {
  it("unbinds and flings planet outward on canonical strike, keeps circular orbit on sub-critical strike, and preserves glowing remnant at cycle=0.92", () => {
    const ctx = makeOracleContext();
    const scene = new PhotoidTimeScene(ctx);
    const baseState = useObservatoryStore.getState();

    const priv = scene as unknown as {
      doomedPlanetMesh: THREE.Mesh;
      doomedOrbitRing: THREE.Line;
      remnantCore: THREE.Mesh;
      remnantNebula: THREE.Mesh;
      debrisStream: THREE.Points;
    };

    const canonicalState: ObservatoryState = {
      ...baseState,
      act: "photoid-time",
      photoidMode: "strike",
      photoidMassExp: PHOTOID_CANONICAL_STRIKE.massExp,
      photoidSpeedNines: PHOTOID_CANONICAL_STRIKE.speedNines,
      testMode: true,
    };

    // Anchor replayOffset = 0.0 via onEnter + t = 0
    scene.onEnter(ctx, canonicalState);
    scene.update(0.016, 0, canonicalState, ctx, []);

    // Pre-rupture (cycle = 0.10..0.48 -> t = 1.05..5.04s): planet stays on r ~ 1.72 circular orbit
    for (const t of [1.05, 3.0, 5.0]) {
      scene.update(0.016, t, canonicalState, ctx, []);
      const r = priv.doomedPlanetMesh.position.length();
      expect(r, `pre-rupture radius at t=${t}`).toBeGreaterThan(1.71);
      expect(r, `pre-rupture radius at t=${t}`).toBeLessThan(1.74);
    }

    // Post-unbinding (cycle > 0.52 -> t > 5.46s): planet strictly escapes outward along Blaauw slingshot
    const postTimes = [5.8, 6.8, 7.8, 8.8, 9.66, 10.35];
    let prevR = 1.73;
    let rAt092 = 0;
    let remOpacityAt092 = 0;
    for (const t of postTimes) {
      scene.update(0.016, t, canonicalState, ctx, []);
      const r = priv.doomedPlanetMesh.position.length();
      expect(r, `strict monotonic escape at t=${t} (r=${r.toFixed(3)} > ${prevR.toFixed(3)})`).toBeGreaterThan(prevR);
      prevR = r;

      if (Math.abs(t - 9.66) < 0.01) {
        // cycle = 9.66 / 10.5 = 0.92
        rAt092 = r;
        expect(priv.remnantCore.visible).toBe(true);
        expect(priv.remnantNebula.visible).toBe(true);
        expect(priv.debrisStream.visible).toBe(true);
        remOpacityAt092 = (priv.remnantCore.material as THREE.ShaderMaterial).uniforms.uOpacity.value as number;
        expect(remOpacityAt092, `remnantCore uOpacity at cycle=0.92`).toBeGreaterThanOrEqual(0.35);
        // Circular orbit line dissolved once star is unbound
        expect((priv.doomedOrbitRing.material as THREE.LineBasicMaterial).opacity).toBeLessThan(0.01);
        expect(priv.doomedOrbitRing.visible).toBe(false);
      }
    }
    expect(rAt092, `planet escape radius at cycle=0.92`).toBeGreaterThan(3.5);
    expect(prevR, `planet escape radius at t=10.35s`).toBeGreaterThan(4.0);

    // Sub-critical strike: star survives, planet remains on intact circular orbit r ~ 1.72
    const subState: ObservatoryState = {
      ...canonicalState,
      photoidMassExp: PHOTOID_SUBCRITICAL_PRESET.massExp,
      photoidSpeedNines: PHOTOID_SUBCRITICAL_PRESET.speedNines,
    };
    scene.onEnter(ctx, subState);
    scene.update(0.016, 0, subState, ctx, []);
    for (const t of [2.0, 5.8, 7.8, 9.66, 10.35]) {
      scene.update(0.016, t, subState, ctx, []);
      const r = priv.doomedPlanetMesh.position.length();
      expect(r, `sub-critical intact orbit radius at t=${t}`).toBeGreaterThan(1.71);
      expect(r, `sub-critical intact orbit radius at t=${t}`).toBeLessThan(1.74);
      expect(priv.doomedOrbitRing.visible).toBe(true);
      expect((priv.doomedOrbitRing.material as THREE.LineBasicMaterial).opacity).toBeCloseTo(0.22, 3);
      expect(priv.remnantCore.visible).toBe(false);
    }

    scene.dispose(ctx);
  });
});
