import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BUILTIN_CLASSROOM_MISSIONS } from "../content/classroomMissions";
import { UI_STRINGS } from "../content/uiStrings";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import { QUIET_STORY_SCRIM_STYLE } from "../ui/hud/QuietStoryOverlay";
import type { EngineAssetRegistry } from "./assetRegistry";
import { DimensionsScene } from "./scenes/DimensionsScene";
import { PocketUniverseScene } from "./scenes/PocketUniverseScene";
import { buildDoomsdayFleet, computeFleetStaggerOffset } from "./spacecraftModels";
import type { EngineContext } from "./types";

function makeTestAssets(): EngineAssetRegistry {
  const texture = new THREE.Texture();
  const sphereMed = new THREE.SphereGeometry(1, 8, 6);
  const sphereLow = new THREE.SphereGeometry(1, 8, 6);
  return {
    coronaTex: texture,
    milkyWayTex: texture,
    envMap: null,
    sphereMed,
    sphereLow,
    mercuryTex: texture,
    uranusTex: texture,
    metalNormalTex: texture,
    saturnRingTex: texture,
    earthCloudsTex: texture,
    atmoLuts: { transmittanceTex: texture, multiScatterTex: texture },
    loadImageTexture: () => texture,
    loadNormalizedGLB: async () => new THREE.Group(),
  } as unknown as EngineAssetRegistry;
}

function makeTestContext(): EngineContext {
  const renderer = {
    domElement: { clientWidth: 1280, clientHeight: 720 },
    shadowMap: { needsUpdate: false, autoUpdate: true },
  };
  return {
    renderer,
    scene: new THREE.Scene(),
    assets: makeTestAssets(),
    isSoftwareRenderer: true,
    uGlobalTime: { value: 0 },
    viewportW: 1280,
    viewportH: 720,
    projectToScreen: () => ({ x: 0, y: 0, visible: true }),
    flyToPoint: () => undefined,
    createStarMaterial: () => new THREE.ShaderMaterial(),
    createCoronaShell: () => new THREE.Mesh(),
    createCoronaSprite: () => new THREE.Sprite(),
    setCameraLimits: () => undefined,
    getCameraPosition: (out: THREE.Vector3) => out.set(0, 0, 5),
    disposeTree: () => undefined,
  } as unknown as EngineContext;
}

function expectFiniteInstanceMatrices(meshes: readonly THREE.InstancedMesh[]): void {
  const matrix = new THREE.Matrix4();
  for (const mesh of meshes) {
    for (let index = 0; index < mesh.count; index++) {
      mesh.getMatrixAt(index, matrix);
      expect(matrix.elements.every(Number.isFinite)).toBe(true);
    }
  }
}

describe("v36.5.0 production hardening matrix", () => {
  it("builds finite fleet matrices, handles ranks=1 safely, and produces non-uniform stagger offsets", () => {
    const singleRank = computeFleetStaggerOffset(0, 1, 7);
    expect(Number.isFinite(singleRank.dx)).toBe(true);
    expect(Number.isFinite(singleRank.dy)).toBe(true);
    expect(Number.isFinite(singleRank.dz)).toBe(true);

    const offsets = Array.from({ length: 12 }, (_, idx) =>
      computeFleetStaggerOffset(idx, 26, idx + 1),
    );
    const uniqueDx = new Set(offsets.map((o) => o.dx.toFixed(5)));
    expect(uniqueDx.size).toBeGreaterThan(8);

    const fleet = buildDoomsdayFleet(null, null);
    const hulls = [
      fleet.fleetHulls,
      fleet.farHulls,
      fleet.carrierHulls,
      fleet.frigateHulls,
    ];
    expect(hulls.map((mesh) => mesh.count)).toEqual([140, 180, 90, 110]);
    expectFiniteInstanceMatrices(hulls);
  });

  it("rotates the mounted Pluto memorial while dimPlaying=true (3D and flattened) and pauses cleanly", async () => {
    const ctx = makeTestContext();
    const scene = new DimensionsScene(ctx);
    await Promise.resolve();

    const privateScene = scene as unknown as {
      flattenPlanets: Array<{
        museumHalo: THREE.Mesh | null;
        vault: THREE.Group | null;
      }>;
    };
    const pluto = privateScene.flattenPlanets.at(-1);
    expect(pluto?.museumHalo).toBeInstanceOf(THREE.Mesh);
    expect(pluto?.vault).toBeInstanceOf(THREE.Group);

    const vault = pluto!.vault!;
    const halo = pluto!.museumHalo!;
    const beforeVault = 2 * Math.PI - 0.01;
    const beforeHalo = 2 * Math.PI - 0.02;
    vault.rotation.y = beforeVault;
    halo.rotation.y = beforeHalo;

    // 1) Uncollapsed 3D (flattenProgress = 0): full rate 0.45 rad/s, wrapped in [0, 2pi)
    const state3d: ObservatoryState = {
      ...useObservatoryStore.getState(),
      act: "dimensions",
      dimMode: "flatten2d",
      dimPlaying: true,
      testMode: true,
      flattenAnimating: false,
      flattenProgress: 0,
    };
    scene.update(0.5, 1, state3d, ctx, []);
    expect(vault.rotation.y).toBeCloseTo(
      THREE.MathUtils.euclideanModulo(beforeVault + 0.5 * 0.45, Math.PI * 2),
    );
    expect(halo.rotation.y).toBeCloseTo(
      THREE.MathUtils.euclideanModulo(beforeHalo + 0.5 * 0.45, Math.PI * 2),
    );
    expect(vault.rotation.y).toBeGreaterThanOrEqual(0);
    expect(vault.rotation.y).toBeLessThan(2 * Math.PI);

    // 2) Settled flattened 2D (flattenProgress = 1): damped rate 0.45 * (1 - 0.55) = 0.2025 rad/s
    const midVault = vault.rotation.y;
    const midHalo = halo.rotation.y;
    scene.update(0.5, 2, { ...state3d, flattenProgress: 1 }, ctx, []);
    expect(vault.rotation.y).toBeCloseTo(
      THREE.MathUtils.euclideanModulo(midVault + 0.5 * 0.45 * 0.45, Math.PI * 2),
    );
    expect(halo.rotation.y).toBeCloseTo(
      THREE.MathUtils.euclideanModulo(midHalo + 0.5 * 0.45 * 0.45, Math.PI * 2),
    );

    // 3) Global Pause (dimPlaying = false): memorial rotation freezes cleanly
    const pausedVault = vault.rotation.y;
    const pausedHalo = halo.rotation.y;
    scene.update(0.5, 3, { ...state3d, dimPlaying: false, flattenProgress: 1 }, ctx, []);
    expect(vault.rotation.y).toBe(pausedVault);
    expect(halo.rotation.y).toBe(pausedHalo);
  });

  it("keeps Act 09 grass inside the sanctuary and cools ecosphere emissive glow on heat death", () => {
    const ctx = makeTestContext();
    const scene = new PocketUniverseScene(ctx);
    const priv = scene as unknown as {
      grassInstanced: THREE.InstancedMesh;
      ecoWaterMat: THREE.MeshPhysicalMaterial;
      ecoMeniscusMat: THREE.MeshPhysicalMaterial;
    };
    const matrix = new THREE.Matrix4();
    for (let index = 0; index < priv.grassInstanced.count; index++) {
      priv.grassInstanced.getMatrixAt(index, matrix);
      const position = new THREE.Vector3().setFromMatrixPosition(matrix);
      expect(Math.hypot(position.x, position.z)).toBeLessThanOrEqual(1.24);
    }

    const baseState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      act: "pocket-universe",
      wormholeView: "portal3d",
      testMode: true,
    };
    scene.update(0.016, 1, { ...baseState, pocketMassWithdrawnPct: 0 }, ctx, []);
    const warmWater = priv.ecoWaterMat.emissiveIntensity;
    const warmMeniscus = priv.ecoMeniscusMat.emissiveIntensity;
    scene.update(0.016, 2, { ...baseState, pocketMassWithdrawnPct: 100 }, ctx, []);
    expect(priv.ecoWaterMat.emissiveIntensity).toBeLessThan(warmWater);
    expect(priv.ecoMeniscusMat.emissiveIntensity).toBeLessThan(warmMeniscus);
  });

  it("ships consistent trilingual light-pulse, present-era, reference-epoch, and mission copy", () => {
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      const strings = UI_STRINGS[locale];
      expect(strings.lightPulse).toContain("(v = c)");
      expect(strings.sceneLabels.lightWaveFront).toContain("(v = c)");
      expect(strings.solarEras["real-2026"].short).not.toMatch(/2026/);
      expect(strings.solarEras["real-2026"].badge).toMatch(/JPL.*NORAD|NORAD.*JPL/);
      expect(strings.solarEras["real-2026"].badge).toMatch(/2026/);
    }
    expect(UI_STRINGS.en.solarEras["crisis-deterrence"].badge).toContain("Books I–II");
    expect(BUILTIN_CLASSROOM_MISSIONS[0].steps[0].hint["zh-CN"]).toContain(
      UI_STRINGS["zh-CN"].lightPulse,
    );
  });

  it("feathers the quiet story scrim radially to full transparency inside its frame", () => {
    expect(QUIET_STORY_SCRIM_STYLE.background).toMatch(/^radial-gradient\(/);
    expect(QUIET_STORY_SCRIM_STYLE.background).toContain("rgba(4,6,10,0) 92%");
  });
});
