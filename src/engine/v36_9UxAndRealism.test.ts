import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { UI_STRINGS } from "../content/uiStrings";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import { emitSolarLabels } from "./scenes/solar/SolarLabels";
import { DropletQCDScene } from "./scenes/DropletQCDScene";
import { PASTORAL_SKY_FRAGMENT } from "./scenes/PocketUniverseScene";
import { createWaveShellMaterial } from "./shaders/factories";
import { WAVE_SHELL_FRAGMENT } from "./shaders/star";
import type { EngineAssetRegistry } from "./assetRegistry";
import type { EngineContext, ScreenLabel } from "./types";

function makeAssets(): EngineAssetRegistry {
  const texture = new THREE.Texture();
  return {
    coronaTex: texture,
    milkyWayTex: texture,
    envMap: null,
    sphereMed: new THREE.SphereGeometry(1, 8, 6),
    sphereLow: new THREE.SphereGeometry(1, 8, 6),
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

function makeContext(
  camera: THREE.PerspectiveCamera,
  width = 1280,
  height = 800,
): EngineContext {
  return {
    renderer: {
      domElement: { clientWidth: width, clientHeight: height },
      shadowMap: { needsUpdate: false, autoUpdate: true },
    },
    scene: new THREE.Scene(),
    assets: makeAssets(),
    isSoftwareRenderer: true,
    uGlobalTime: { value: 0 },
    viewportW: width,
    viewportH: height,
    projectToScreen: (position: THREE.Vector3) => {
      const projected = position.clone().project(camera);
      return {
        x: width * (projected.x + 1) * 0.5,
        y: height * (1 - projected.y) * 0.5,
        visible:
          projected.z >= -1 &&
          projected.z <= 1 &&
          Math.abs(projected.x) <= 1 &&
          Math.abs(projected.y) <= 1,
      };
    },
    flyToPoint: () => undefined,
    aimCameraAtDirection: () => undefined,
    createStarMaterial: () => new THREE.MeshBasicMaterial(),
    createCoronaShell: () => new THREE.Mesh(),
    createCoronaSprite: () => new THREE.Sprite(),
    setCameraLimits: () => undefined,
    getCameraPosition: (out: THREE.Vector3) => out.copy(camera.position),
    disposeTree: () => undefined,
  } as unknown as EngineContext;
}

describe("Ephemeris v36.9.0 UX and realism contracts", () => {
  it("keeps battle probe and fleet labels visible and more than 160px apart", () => {
    const camera = new THREE.PerspectiveCamera(45, 1280 / 800, 0.01, 2000);
    camera.position.set(0, 0, 12);
    camera.lookAt(0, 0, -10);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const ctx = makeContext(camera);
    const scene = new DropletQCDScene(ctx);
    const state = {
      ...useObservatoryStore.getState(),
      act: "droplet-qcd",
      dropletView: "exterior",
      dropletScenario: "battle",
      testMode: true,
    } as ObservatoryState;
    const labels: ScreenLabel[] = [];

    scene.onEnter?.(ctx, state);
    scene.update(0, 1, state, ctx, labels);

    const probe = labels.find((label) => label.id === "droplet-probe");
    const fleet = labels.find((label) => label.id === "droplet-fleet");
    expect(probe?.visible).toBe(true);
    expect(fleet?.visible).toBe(true);
    expect(Math.hypot((probe?.x ?? 0) - (fleet?.x ?? 0), (probe?.y ?? 0) - (fleet?.y ?? 0))).toBeGreaterThan(160);
    scene.dispose(ctx);
  });

  it("emits Uranus with the other real-era major planet labels at finite screen coordinates", () => {
    const camera = new THREE.PerspectiveCamera(45, 1280 / 800, 0.01, 2000);
    camera.position.set(0, 0, 5);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const ctx = makeContext(camera);
    const ids = ["earth", "mars", "jupiter", "saturn", "uranus", "neptune"] as const;
    const planetRoots = new Map<string, THREE.Group>();
    const planetSurfaces = new Map<string, THREE.Mesh>();
    ids.forEach((id, index) => {
      const root = new THREE.Group();
      root.position.set((index - 2.5) * 0.9, 0, -8 - index);
      const surface = new THREE.Mesh(new THREE.SphereGeometry(0.1), new THREE.MeshBasicMaterial());
      root.add(surface);
      planetRoots.set(id, root);
      planetSurfaces.set(id, surface);
    });
    const labels: ScreenLabel[] = [];
    const state = {
      ...useObservatoryStore.getState(),
      solarEra: "real-2026",
      hudCollapsed: true,
      testMode: true,
    } as ObservatoryState;
    emitSolarLabels(
      state,
      ctx,
      0,
      0,
      false,
      0,
      {
        planetRoots,
        planetSurfaces,
        plutoSurface: null,
        plutoRoot: new THREE.Group(),
        minorBodyMeshes: new Map(),
        cometGroups: new Map(),
      } as never,
      { deepSpaceMarkers: new Map(), stationMeshes: new Map() } as never,
      null,
      labels,
    );
    const major = ids.map((id) => labels.find((label) => label.id === `solar-${id}`));
    expect(major.every((label) => label?.visible && Number.isFinite(label.x) && Number.isFinite(label.y))).toBe(true);
  });

  it("keeps sky dithering and the additive, depth-write-free wavefront contract", () => {
    expect(PASTORAL_SKY_FRAGMENT).toContain("gl_FragCoord.xy");
    expect(PASTORAL_SKY_FRAGMENT).toContain("0.6 / 255.0");
    expect(WAVE_SHELL_FRAGMENT).toContain("safePow(1.0 - ndv, 4.6) * 1.45");
    const material = createWaveShellMaterial("#7de7ff", 1);
    expect(material.blending).toBe(THREE.AdditiveBlending);
    expect(material.depthWrite).toBe(false);
    material.dispose();
  });

  it("uses the ISO reference epoch in all three locale badges", () => {
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      const strings = UI_STRINGS[locale];
      expect(strings.solarEras["real-2026"].badge).toContain("2026-12-14");
      expect(strings.probeEpochBadge).toContain("2026-12-14");
    }
  });
});
