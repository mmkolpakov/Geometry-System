import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { UI_STRINGS } from "../content/uiStrings";
import { useObservatoryStore } from "../state/observatoryStore";
import type { ObservatoryState } from "../state/observatoryStore";
import type { EngineAssetRegistry } from "./assetRegistry";
import { DropletQCDScene } from "./scenes/DropletQCDScene";
import { evaluatePastoralRidgeHeights } from "./scenes/PocketUniverseScene";
import {
  SolarSystemScene,
  getSolarPortraitFraming,
} from "./scenes/SolarSystemScene";
import type { EngineContext, ScreenLabel } from "./types";

function makeTestAssets(): EngineAssetRegistry {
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
    loadNormalizedGLB: async () =>
      new THREE.Group().add(new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshBasicMaterial())),
  } as unknown as EngineAssetRegistry;
}

function makeTestContext(width = 1280, height = 720): EngineContext {
  const renderer = {
    domElement: { clientWidth: width, clientHeight: height },
    shadowMap: { needsUpdate: false, autoUpdate: true },
  };
  return {
    renderer,
    scene: new THREE.Scene(),
    assets: makeTestAssets(),
    isSoftwareRenderer: true,
    uGlobalTime: { value: 0 },
    viewportW: width,
    viewportH: height,
    projectToScreen: (position: THREE.Vector3) => ({
      x: position.x * 10 + 640,
      y: -position.y * 10 + 360,
      visible: Number.isFinite(position.x) && Number.isFinite(position.y),
    }),
    flyToPoint: () => undefined,
    aimCameraAtDirection: () => undefined,
    createStarMaterial: () => new THREE.MeshBasicMaterial(),
    createCoronaShell: () => new THREE.Mesh(),
    createCoronaSprite: () => new THREE.Sprite(),
    setCameraLimits: () => undefined,
    getCameraPosition: (out: THREE.Vector3) => out.set(0, 0, 5),
    disposeTree: () => undefined,
  } as unknown as EngineContext;
}

describe("v36.6.0 release polish", () => {
  it("defaults Act 01 to visible solar orbital paths", () => {
    expect(useObservatoryStore.getState().showSolarOrbits).toBe(true);
  });

  it("tracks the Waterdrop probe label in battle exterior and omits it in non-battle/pasta views", () => {
    const ctx = makeTestContext();
    const scene = new DropletQCDScene(ctx);
    const dropletGroup = (scene as unknown as { dropletGroup: THREE.Group }).dropletGroup;
    const baseState = {
      ...useObservatoryStore.getState(),
      testMode: true,
      dropletView: "exterior",
      dropletScenario: "battle",
    } as ObservatoryState;
    const labelsByLocale = new Map<string, ScreenLabel>();

    scene.onEnter?.(ctx, baseState);
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      const labels: ScreenLabel[] = [];
      scene.update(0, 1, { ...baseState, locale }, ctx, labels);
      const probe = labels.find((label) => label.id === "droplet-probe");
      expect(probe).toBeDefined();
      expect(probe?.text).toBe(UI_STRINGS[locale].sceneLabels.dropletProbe);
      // Verify projected screen anchor tracks the Droplet's live world position + offset
      const dropletWorld = new THREE.Vector3();
      dropletGroup.getWorldPosition(dropletWorld);
      const expected = ctx.projectToScreen(
        new THREE.Vector3(dropletWorld.x - 0.34, dropletWorld.y + 0.48, dropletWorld.z),
      );
      expect(probe?.x).toBeCloseTo(expected.x, 3);
      expect(probe?.y).toBeCloseTo(expected.y, 3);
      labelsByLocale.set(locale, probe!);
    }
    expect(new Set([...labelsByLocale.values()].map((label) => label.text)).size).toBe(3);

    // Negative cases: pasta interior & swordholder scenario must NOT emit battle droplet-probe label
    const pastaLabels: ScreenLabel[] = [];
    scene.update(0, 1, { ...baseState, dropletView: "pasta" }, ctx, pastaLabels);
    expect(pastaLabels.find((l) => l.id === "droplet-probe")).toBeUndefined();

    const swordLabels: ScreenLabel[] = [];
    scene.update(0, 1, { ...baseState, dropletScenario: "swordholder" }, ctx, swordLabels);
    expect(swordLabels.find((l) => l.id === "droplet-probe")).toBeUndefined();
  });

  it("keeps Pocket 647 distant ridge heights strictly 2pi-periodic across the +-pi azimuth seam", () => {
    const negPi = evaluatePastoralRidgeHeights(-Math.PI);
    const posPi = evaluatePastoralRidgeHeights(Math.PI);
    expect(Math.abs(negPi.farHeight - posPi.farHeight)).toBeLessThan(1e-6);
    expect(Math.abs(negPi.nearHeight - posPi.nearHeight)).toBeLessThan(1e-6);
    expect(posPi.farHeight).toBeGreaterThan(0);
    expect(posPi.nearHeight).toBeGreaterThan(0);
  });

  it("returns finite pulled-back portrait framing for 360x780 default overview without clobbering custom body selection", () => {
    const framing = getSolarPortraitFraming(360, 780);
    expect(framing).not.toBeNull();
    expect(framing?.targetOffsetY).toBeLessThan(0);
    expect(framing?.distanceScale).toBeGreaterThan(1);
    expect(Object.values(framing ?? {}).every(Number.isFinite)).toBe(true);

    const ctx = makeTestContext(360, 780);
    const scene = new SolarSystemScene(ctx);
    const cameraCalls: { target: THREE.Vector3; distance: number; direction?: THREE.Vector3 | undefined }[] = [];
    // Store references directly (no clone) to verify onEnter passes non-aliased vectors
    ctx.flyToPoint = (target, distance, direction) => {
      cameraCalls.push({ target, distance, direction });
    };

    const defaultState = {
      ...useObservatoryStore.getState(),
      act: "red-coast",
      selectedSolarBody: "earth",
      solarFramePreset: null,
      testMode: true,
    } as ObservatoryState;
    scene.onEnter?.(ctx, defaultState);
    const portraitCall = cameraCalls.at(-1);
    expect(portraitCall).toBeDefined();
    expect(portraitCall?.target.toArray().every(Number.isFinite)).toBe(true);
    const baseDist =
      scene.camera.pos
        .map((value, index) => value - scene.camera.target[index])
        .reduce((sum, value) => sum + value * value, 0) ** 0.5;
    expect(portraitCall?.target.y).toBeLessThan(scene.camera.target[1]);
    expect(portraitCall?.target.y).toBeGreaterThanOrEqual(
      scene.camera.target[1] + framing!.targetOffsetY,
    );
    expect(portraitCall?.distance).toBeGreaterThan(baseDist * 0.75);
    expect(portraitCall?.distance).toBeLessThan(baseDist * 2.0);

    // Custom body focus should not be overwritten by default portrait framing
    const beforeCount = cameraCalls.length;
    scene.onEnter?.(ctx, { ...defaultState, selectedSolarBody: "jupiter" });
    expect(cameraCalls.length).toBe(beforeCount);
  });
});
