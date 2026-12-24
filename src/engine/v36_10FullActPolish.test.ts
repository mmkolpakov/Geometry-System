import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CANON_MANIFEST } from "../content/canonManifest";
import { SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import { solarDate } from "../domain/systems";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import {
  createPhotoidAtmosphereMaterial,
  PHOTOID_ATMOSPHERE_FRAGMENT,
  PHOTOID_RESTING_EMISSIVE_INTENSITY,
} from "./scenes/PhotoidTimeScene";
import { DropletQCDScene } from "./scenes/DropletQCDScene";
import type { EngineContext, ScreenLabel } from "./types";
import type { EngineAssetRegistry } from "./assetRegistry";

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

function makeContext(camera: THREE.PerspectiveCamera): EngineContext {
  return {
    renderer: {
      domElement: { clientWidth: 1280, clientHeight: 800 },
      shadowMap: { needsUpdate: false, autoUpdate: true },
    },
    scene: new THREE.Scene(),
    assets: makeAssets(),
    isSoftwareRenderer: true,
    uGlobalTime: { value: 0 },
    viewportW: 1280,
    viewportH: 800,
    projectToScreen: (position: THREE.Vector3) => {
      const projected = position.clone().project(camera);
      return {
        x: 1280 * (projected.x + 1) * 0.5,
        y: 800 * (1 - projected.y) * 0.5,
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

describe("Ephemeris v36.10.0 full-act visual and editorial polish", () => {
  it("keeps the default Act 01 clock inside December 2026 at museum pace", () => {
    expect(useObservatoryStore.getState().solarSpeed).toBe(2);
    const nextYears =
      SOLAR_ERA_DEFAULT_YEARS["real-2026"] +
      (3.5 * useObservatoryStore.getState().solarSpeed) / 365.256;
    expect(solarDate(nextYears).getUTCFullYear()).toBe(2026);
  });

  it("defines a dark pre-strike planet and additive depth-write-free Fresnel atmosphere", () => {
    expect(PHOTOID_RESTING_EMISSIVE_INTENSITY).toBeLessThanOrEqual(0.05);
    const atmosphere = createPhotoidAtmosphereMaterial();
    expect(atmosphere).toBeInstanceOf(THREE.ShaderMaterial);
    expect(atmosphere.blending).toBe(THREE.AdditiveBlending);
    expect(atmosphere.depthWrite).toBe(false);
    expect(PHOTOID_ATMOSPHERE_FRAGMENT).toContain("safePow");
    expect(PHOTOID_ATMOSPHERE_FRAGMENT).toContain("3.4");
    atmosphere.dispose();
  });

  it("projects the battle fleet label below the top scrim and away from the probe", () => {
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
    expect(fleet?.visible).toBe(true);
    expect(fleet?.y ?? 0).toBeGreaterThan(130);
    expect(probe?.visible).toBe(true);
    expect(Math.hypot((probe?.x ?? 0) - (fleet?.x ?? 0), (probe?.y ?? 0) - (fleet?.y ?? 0))).toBeGreaterThan(160);
    scene.dispose(ctx);
  });

  it("uses clean Unicode U☉ in all Act 06 locale metadata", () => {
    const meta = CANON_MANIFEST["photoid-time"].entryMetaBottom;
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      expect(meta[locale]).toContain("U☉");
      expect(meta[locale]).not.toContain("U_☉");
    }
  });
});
