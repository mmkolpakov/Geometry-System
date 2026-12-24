import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { UI_STRINGS } from "../content/uiStrings";
import { SCENE_CONTRACTS } from "../content/sceneContracts";
import { useObservatoryStore } from "../state/observatoryStore";
import type { EngineAssetRegistry } from "./assetRegistry";
import { DropletQCDScene } from "./scenes/DropletQCDScene";
import { SolarSystemScene } from "./scenes/SolarSystemScene";
import type { EngineContext } from "./types";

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

function makeContext(camera?: THREE.PerspectiveCamera): EngineContext {
  const viewportW = 1280;
  const viewportH = 720;
  const projVec = new THREE.Vector3();
  return {
    renderer: {
      domElement: { clientWidth: viewportW, clientHeight: viewportH },
      shadowMap: { needsUpdate: false, autoUpdate: true },
    },
    scene: new THREE.Scene(),
    assets: makeAssets(),
    isSoftwareRenderer: true,
    uGlobalTime: { value: 0 },
    viewportW,
    viewportH,
    projectToScreen: (position: THREE.Vector3) => {
      if (!camera) {
        return {
          x: position.x * 10 + viewportW * 0.5,
          y: -position.y * 10 + viewportH * 0.5,
          visible: Number.isFinite(position.x) && Number.isFinite(position.y),
        };
      }
      projVec.copy(position).project(camera);
      const visible =
        Number.isFinite(projVec.x) &&
        Number.isFinite(projVec.y) &&
        projVec.z >= -1 &&
        projVec.z <= 1;
      return {
        x: (projVec.x * 0.5 + 0.5) * viewportW,
        y: (-projVec.y * 0.5 + 0.5) * viewportH,
        visible,
      };
    },
    flyToPoint: () => undefined,
    aimCameraAtDirection: () => undefined,
    createStarMaterial: () => new THREE.MeshBasicMaterial(),
    createCoronaShell: () => new THREE.Mesh(),
    createCoronaSprite: () => new THREE.Sprite(),
    setCameraLimits: () => undefined,
    getCameraPosition: (out: THREE.Vector3) =>
      camera ? out.copy(camera.position) : out.set(0, 0, 5),
    disposeTree: () => undefined,
  } as unknown as EngineContext;
}

describe("v36.7.0 cinema realism", () => {
  it("creates the light pulse as additive transparent material without depth writes", () => {
    const scene = new SolarSystemScene(makeContext());
    const shell = (scene as unknown as { lightPulseShell: THREE.Mesh }).lightPulseShell;
    const material = shell.material as THREE.ShaderMaterial;

    expect(material.blending).toBe(THREE.AdditiveBlending);
    expect(material.depthWrite).toBe(false);
    expect(material.transparent).toBe(true);
  });

  it("keeps the opening Waterdrop visible in deep space above Jupiter's projected disc", () => {
    const camera = new THREE.PerspectiveCamera(45, 1280 / 720, 0.05, 5000);
    const ctx = makeContext(camera);
    const scene = new DropletQCDScene(ctx);
    camera.fov = scene.camera.fov ?? 45;
    camera.position.set(...scene.camera.pos);
    camera.lookAt(...scene.camera.target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    const state = {
      ...useObservatoryStore.getState(),
      testMode: true,
      dropletView: "exterior",
      dropletScenario: "battle",
    } as const;
    scene.onEnter?.(ctx, state);
    scene.update(0, 1, state, ctx, []);
    scene.group.updateMatrixWorld(true);

    const droplet = (scene as unknown as { dropletGroup: THREE.Group }).dropletGroup;
    const jupiter = (scene as unknown as { jupiterLimb: THREE.Mesh }).jupiterLimb;
    const dropletPos = droplet.getWorldPosition(new THREE.Vector3());
    const jupiterPos = jupiter.getWorldPosition(new THREE.Vector3());
    const dropletScreen = ctx.projectToScreen(dropletPos);
    const jupiterScreen = ctx.projectToScreen(jupiterPos);

    jupiter.geometry.computeBoundingSphere();
    const baseRadius = jupiter.geometry.boundingSphere?.radius ?? 0;
    const worldScale = jupiter.getWorldScale(new THREE.Vector3());
    const jupiterWorldRadius = baseRadius * Math.max(worldScale.x, worldScale.y, worldScale.z);
    const camToJupiter = jupiterPos.distanceTo(camera.position);
    const camToDroplet = dropletPos.distanceTo(camera.position);
    const focalPx = ctx.viewportH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
    const projectedRadius = (jupiterWorldRadius / camToJupiter) * focalPx;

    expect(jupiterWorldRadius).toBeGreaterThan(5);
    expect(dropletScreen.visible).toBe(true);
    expect(jupiterScreen.visible).toBe(true);
    expect(camToDroplet).toBeLessThan(camToJupiter);
    expect(dropletScreen.y).toBeLessThan(jupiterScreen.y - projectedRadius * 0.5);
    expect(Math.hypot(dropletScreen.x - jupiterScreen.x, dropletScreen.y - jupiterScreen.y))
      .toBeGreaterThan(projectedRadius * 1.0);
  });

  it("keeps every Act 01 story-beat label distinct from the bunker-era toggle", () => {
    const beats = SCENE_CONTRACTS["red-coast"].storyBeats;
    for (const locale of ["ru", "en", "zh-CN"] as const) {
      const bunkerToggle = UI_STRINGS[locale].solarEras["bunker-era"].short;
      expect(beats.map((beat) => beat.label[locale])).not.toContain(bunkerToggle);
    }
  });
});
