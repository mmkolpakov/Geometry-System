import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import type { EngineAssetRegistry } from "./assetRegistry";
import { SolarSystemScene } from "./scenes/SolarSystemScene";
import { EARTH_SURFACE_FRAGMENT } from "./shaders/planet";
import { MILKY_WAY_FRAGMENT } from "./shaders/sky";
import type { EngineContext } from "./types";

function makeStubContext(width: number, height: number): EngineContext {
  const texture = new THREE.Texture();
  const assets = {
    coronaTex: texture,
    milkyWayTex: texture,
    envMap: null,
    sphereHigh: new THREE.SphereGeometry(1, 8, 6),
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
  return {
    renderer: {
      domElement: { clientWidth: width, clientHeight: height },
      shadowMap: { needsUpdate: false, autoUpdate: true },
    },
    scene: new THREE.Scene(),
    assets,
    isSoftwareRenderer: true,
    uGlobalTime: { value: 0 },
    viewportW: width,
    viewportH: height,
    projectToScreen: () => ({ x: 0, y: 0, visible: true }),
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

describe("v36.28 Mobile Dual-Body Earth-Moon Framing & Deep-Space Gaia Cinema Sky", () => {
  it("pulls back 360x780 close-orbital mobile framing so the full Earth disc fits without horizontal edge cropping", () => {
    const ctx = makeStubContext(360, 780);
    const scene = new SolarSystemScene(ctx);
    let captured: {
      target: THREE.Vector3;
      distance: number;
      earthPos: THREE.Vector3;
      offset: THREE.Vector3;
    } | null = null;
    ctx.trackSubject = (_id, worldPos, offset, _fov, _instant, lookOffset) => {
      const safeLookOffset = lookOffset?.clone() ?? new THREE.Vector3();
      captured = {
        target: worldPos.clone().add(safeLookOffset),
        distance: offset.length(),
        earthPos: worldPos.clone(),
        offset: offset.clone(),
      };
    };
    const state = {
      ...useObservatoryStore.getState(),
      act: "red-coast",
      selectedSolarBody: "earth",
      solarFramePreset: null,
      testMode: true,
    } as ObservatoryState;
    scene.onEnter?.(ctx, state);

    expect(captured).not.toBeNull();
    const baseDist = Math.hypot(
      scene.camera.pos[0] - scene.camera.target[0],
      scene.camera.pos[1] - scene.camera.target[1],
      scene.camera.pos[2] - scene.camera.target[2],
    );
    const dist = captured!.distance;
    expect(dist).toBeGreaterThanOrEqual(baseDist * 1.45);
    expect(dist).toBeLessThan(baseDist * 2.0);

    // Verify pinhole horizontal projection of Earth (visual radius ~0.145) at 360x780 fits with margin (< 155px half-width)
    const halfFovRad = ((scene.camera.fov ?? 38) * 0.5 * Math.PI) / 180;
    const halfWorldWidth = dist * Math.tan(halfFovRad) * (360 / 780);
    const earthHalfWidthPx = (0.145 / halfWorldWidth) * 180;
    expect(earthHalfWidthPx).toBeLessThan(155);
    expect(captured!.target.y).toBeLessThan(scene.camera.target[1]);

    // Verify camera-right dual-body lateral shift (+0.085 along forward x up) so Moon also stays inside 360px
    const earthPos = captured!.earthPos;
    const viewFwdX = -captured!.offset.x / captured!.distance;
    const viewFwdZ = -captured!.offset.z / captured!.distance;
    const horizLen = Math.hypot(viewFwdX, viewFwdZ);
    const rightX = horizLen > 1e-4 ? -viewFwdZ / horizLen : 1;
    const rightZ = horizLen > 1e-4 ? viewFwdX / horizLen : 0;
    const dx = captured!.target.x - earthPos.x;
    const dz = captured!.target.z - earthPos.z;
    expect(dx * rightX + dz * rightZ).toBeCloseTo(0.085, 4);
    expect(captured!.target.y).toBeLessThan(-0.05);
    expect(earthHalfWidthPx).toBeLessThan(155);
  });

  it("reveals photographic Gaia DR2 galactic dust and sculpted continental contrast cleanly", () => {
    const gainMatch = MILKY_WAY_FRAGMENT.match(/skyClean \* ([0-9.]+) \*/);
    expect(gainMatch).not.toBeNull();
    expect(Number(gainMatch![1])).toBeGreaterThanOrEqual(1.3);
    expect(Number(gainMatch![1])).toBeLessThanOrEqual(2.2);
    expect(EARTH_SURFACE_FRAGMENT).toContain("vec3 landGraded = pow(max(dayAlbedo, vec3(1e-4)), vec3(1.10))");
    expect(EARTH_SURFACE_FRAGMENT).not.toContain("dFdx(landLuma)");
  });
});
