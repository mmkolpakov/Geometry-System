import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { getActCameraPreset } from "../data/sceneProfiles";
import { ACT_ORDER, useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import type { EngineAssetRegistry } from "./assetRegistry";
import { ObservatoryCameraRig } from "./cameraRig";
import { DarkForestScene } from "./scenes/DarkForestScene";
import { DimensionsScene } from "./scenes/DimensionsScene";
import { DropletQCDScene } from "./scenes/DropletQCDScene";
import { GeometryCosmosScene } from "./scenes/GeometryCosmosScene";
import { PhotoidTimeScene } from "./scenes/PhotoidTimeScene";
import { PocketUniverseScene } from "./scenes/PocketUniverseScene";
import { RedemptionCCCScene } from "./scenes/RedemptionCCCScene";
import { SolarSystemScene } from "./scenes/SolarSystemScene";
import { SurfaceSkyScene } from "./scenes/SurfaceSkyScene";
import { TripleSunsScene } from "./scenes/TripleSunsScene";
import type { EngineContext } from "./types";

function makeStubDomElement(): HTMLElement {
  const el = {
    clientWidth: 1280,
    clientHeight: 720,
    style: {},
    ownerDocument: {
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      pointerLockElement: null,
    },
    getRootNode: () => ({
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
    setPointerCapture: () => undefined,
    releasePointerCapture: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: 1280,
      height: 720,
      right: 1280,
      bottom: 720,
    }),
  };
  return el as unknown as HTMLElement;
}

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
    uranusTex: texture,
    mercuryTex: texture,
    earthCloudsTex: texture,
    saturnRingTex: texture,
    terrainPBR: { map: texture, normalMap: texture, roughnessMap: texture },
    atmoLuts: { transmittanceTex: texture, multiScatterTex: texture },
    loadImageTexture: () => texture,
    loadNormalizedGLB: async () => new THREE.Group(),
    getPastoralEnvMap: () => null,
  } as unknown as EngineAssetRegistry;
  return {
    renderer: {
      domElement: { clientWidth: 1280, clientHeight: 720 },
      shadowMap: { needsUpdate: false, autoUpdate: true },
    },
    scene: new THREE.Scene(),
    assets,
    isSoftwareRenderer: true,
    uGlobalTime: { value: 0 },
    viewportW: 1280,
    viewportH: 720,
    projectToScreen: () => ({ x: 640, y: 360, visible: true }),
    flyToPoint: () => undefined,
    flyToSolarTarget: () => undefined,
    reframeTrackedDistance: () => undefined,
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
    createCoronaShell: (_k: number, r: number) =>
      new THREE.Mesh(
        new THREE.SphereGeometry(r, 8, 6),
        new THREE.ShaderMaterial({
          uniforms: {
            uOpacity: { value: 0.5 },
            uColor: { value: new THREE.Color(1, 1, 1) },
          },
        }),
      ),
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

describe("v36.34 Cinema Cross-Act Cuts & 10-Act Deterministic onEnter Resets (Gates P4, P5)", () => {
  it("P4: all 10 scene controllers define their own onEnter() lifecycle hook", () => {
    expect(ACT_ORDER).toHaveLength(10);
    const prototypes = [
      SolarSystemScene.prototype,
      TripleSunsScene.prototype,
      SurfaceSkyScene.prototype,
      DropletQCDScene.prototype,
      DarkForestScene.prototype,
      PhotoidTimeScene.prototype,
      GeometryCosmosScene.prototype,
      DimensionsScene.prototype,
      PocketUniverseScene.prototype,
      RedemptionCCCScene.prototype,
    ];
    expect(prototypes).toHaveLength(ACT_ORDER.length);
    for (const proto of prototypes) {
      expect(Object.prototype.hasOwnProperty.call(proto, "onEnter")).toBe(true);
      expect(typeof proto.onEnter).toBe("function");
    }
  });

  it("P4: TripleSuns, DarkForest, Dimensions & RedemptionCCC deterministically reset observable scene state on re-entry", () => {
    const ctx = makeStubContext();
    const baseState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      testMode: false,
    };

    // TripleSunsScene: trails accumulate as sim.time advances (> 0), then clear back to drawRange=0 on re-entry
    const triple = new TripleSunsScene(ctx);
    const tripleState: ObservatoryState = { ...baseState, act: "three-suns" };
    triple.onEnter(ctx, tripleState);
    const tripleAdvanced: ObservatoryState = {
      ...tripleState,
      sim: { ...tripleState.sim, time: tripleState.sim.time + 0.12 },
    };
    triple.update(0.05, 1.0, tripleAdvanced, ctx, []);
    const populatedLines = triple.group.children.filter(
      (c): c is THREE.Line =>
        (c as THREE.Line).isLine === true && (c as THREE.Line).geometry.drawRange.count > 0,
    );
    expect(populatedLines.length).toBeGreaterThanOrEqual(4);
    triple.onEnter(ctx, tripleState);
    const clearedLines = triple.group.children.filter(
      (c): c is THREE.Line =>
        (c as THREE.Line).isLine === true && (c as THREE.Line).geometry.drawRange.count === 0,
    );
    expect(clearedLines.length).toBeGreaterThanOrEqual(4);
    expect(triple.getDiagnostics(tripleState).ready).toBe(true);
    triple.dispose(ctx);

    // DarkForestScene: at radioYear=2150 with 187j3x1-ref landmark, spell remnant becomes visible & rotates;
    // re-entry at 2026 hides & resets rotation back to 0.
    const df = new DarkForestScene(ctx);
    const spellLandmark = {
      id: "187j3x1-ref",
      name: { ru: "187J3X1", en: "187J3X1", "zh-CN": "187J3X1" },
      position: [12, 2, -8] as [number, number, number],
      ra: 0,
      dec: 0,
      distLy: 49.5,
      absMag: 4.8,
      spectral: "G2V",
      tempK: 5778,
      highlight: true,
      fictionalMarker: true,
      note: { ru: "", en: "", "zh-CN": "" },
    };
    const dfState: ObservatoryState = {
      ...baseState,
      act: "dark-forest",
      radioYear: 2026,
      landmarks: [spellLandmark],
    };
    df.onEnter(ctx, dfState);
    df.update(0.5, 12.0, { ...dfState, radioYear: 2150 }, ctx, []);
    const activeSpellBefore = df.group.children.filter(
      (c) => c instanceof THREE.Group && c.visible && Math.abs(c.rotation.z) > 1e-4,
    );
    expect(activeSpellBefore).toHaveLength(1);
    df.onEnter(ctx, dfState);
    const activeSpellAfter = df.group.children.filter(
      (c) => c instanceof THREE.Group && c.visible && Math.abs(c.rotation.z) > 1e-4,
    );
    expect(activeSpellAfter).toHaveLength(0);
    expect(df.getDiagnostics(dfState).ready).toBe(true);
    df.dispose(ctx);

    // DimensionsScene: switching flatten2d -> slice4d on re-entry restores slice4DGroup visible & flatten2DGroup hidden
    const dim = new DimensionsScene(ctx);
    const dim4d: ObservatoryState = { ...baseState, act: "dimensions", dimMode: "slice4d", flattenProgress: 0 };
    const dim2d: ObservatoryState = { ...baseState, act: "dimensions", dimMode: "flatten2d", flattenProgress: 0.65 };
    dim.onEnter(ctx, dim2d);
    dim.update(0.2, 5.0, dim2d, ctx, []);
    const [sliceGroup, flattenGroup] = dim.group.children;
    expect(sliceGroup.visible).toBe(false);
    expect(flattenGroup.visible).toBe(true);
    dim.onEnter(ctx, dim4d);
    expect(sliceGroup.visible).toBe(true);
    expect(flattenGroup.visible).toBe(false);
    expect(dim.getDiagnostics(dim4d).ready).toBe(true);
    dim.dispose(ctx);

    // RedemptionCCCScene: spinning cosmicWebPoints for 15s then re-entering resets rotation.y to 0 and view visibility
    const ccc = new RedemptionCCCScene(ctx);
    const cccState: ObservatoryState = { ...baseState, act: "redemption-time", act10View: "ccc-aeons" };
    ccc.onEnter(ctx, cccState);
    ccc.update(1.0, 15.0, cccState, ctx, []);
    const webPoints = ccc.group.children.find((c): c is THREE.Points => (c as THREE.Points).isPoints === true);
    expect(webPoints).toBeDefined();
    expect(Math.abs(webPoints!.rotation.y)).toBeGreaterThan(0.01);
    const cyState: ObservatoryState = { ...baseState, act: "redemption-time", act10View: "calabi-yau" };
    ccc.onEnter(ctx, cyState);
    expect(webPoints!.rotation.y).toBe(0);
    expect(ccc.getDiagnostics(cyState).ready).toBe(true);
    ccc.dispose(ctx);
  });

  it("P5: instant cross-act camera cuts snap directly to every incoming act preset in forward & reverse order", () => {
    const camera = new THREE.PerspectiveCamera(46, 1280 / 720, 0.1, 1400);
    const rig = new ObservatoryCameraRig(camera, makeStubDomElement());

    // Sweep 01 -> 10 -> 01 verifying zero stale intermediate coordinates after instant cut
    const sequence = [...ACT_ORDER, ...[...ACT_ORDER].reverse()];
    for (const act of sequence) {
      const preset = getActCameraPreset(act);
      rig.applyPreset(preset, true);
      expect(camera.position.x).toBeCloseTo(preset.pos[0], 2);
      expect(camera.position.y).toBeCloseTo(preset.pos[1], 2);
      expect(camera.position.z).toBeCloseTo(preset.pos[2], 2);
      expect(rig.controls.target.x).toBeCloseTo(preset.target[0], 2);
      expect(rig.controls.target.y).toBeCloseTo(preset.target[1], 2);
      expect(rig.controls.target.z).toBeCloseTo(preset.target[2], 2);
      expect(rig.getTrackedSubjectId()).toBeNull();
    }

    rig.dispose();
  });

  it("P5: onEnter flyToPoint overrides (e.g. Droplet pasta/inspect) snap immediately via snapPendingTransition", () => {
    const camera = new THREE.PerspectiveCamera(46, 1280 / 720, 0.1, 1400);
    const rig = new ObservatoryCameraRig(camera, makeStubDomElement());
    const baseCtx = makeStubContext();
    const wiredCtx: EngineContext = {
      ...baseCtx,
      flyToPoint: (worldPos, dist, dir) => rig.flyToPoint(worldPos, dist, dir),
    };

    const droplet = new DropletQCDScene(wiredCtx);
    const pastaState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      act: "droplet-qcd",
      dropletView: "pasta",
      testMode: true,
    };
    rig.applyPreset(droplet.camera, true);
    droplet.onEnter(wiredCtx, pastaState);
    rig.snapPendingTransition(droplet, pastaState);

    // Distance from origin must already be snapped to pasta framing (~4.2), with 0 post-snap drift
    const posAfterSnap = camera.position.clone();
    expect(posAfterSnap.distanceTo(rig.controls.target)).toBeCloseTo(4.2, 2);
    rig.update(0.05, droplet, pastaState);
    expect(camera.position.distanceTo(posAfterSnap)).toBeLessThan(1e-3);

    droplet.dispose(wiredCtx);
    rig.dispose();
  });
});
