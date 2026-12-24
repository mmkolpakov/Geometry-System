import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CANON_MANIFEST } from "../content/canonManifest";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import type { EngineAssetRegistry } from "./assetRegistry";
import { ObservatoryCameraRig } from "./cameraRig";
import { DropletQCDScene } from "./scenes/DropletQCDScene";
import type { EngineContext } from "./types";

function makeStubDomElement(): HTMLElement {
  const listeners = new Map<string, Set<EventListener>>();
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
    addEventListener: (type: string, fn: EventListener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: EventListener) => {
      listeners.get(type)?.delete(fn);
    },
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
    terrainPBR: { map: texture, normalMap: texture, roughnessMap: texture },
    atmoLuts: { transmittanceTex: texture, multiScatterTex: texture },
    loadImageTexture: () => texture,
    loadNormalizedGLB: async () => new THREE.Group(),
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

describe("v36.33 Subject-Locked Droplet Mirror Camera (Gates P3, P4, P6)", () => {
  it("P3: canonManifest waterdrop-mirror preset declares live droplet subject tracking", () => {
    const preset = CANON_MANIFEST["droplet-qcd"].cameraPresets.find(
      (p) => p.id === "waterdrop-mirror",
    );
    expect(preset).toBeDefined();
    expect(preset?.trackSubject).toBe("droplet");
    expect(preset?.trackOffset).toHaveLength(3);
  });

  it("P3: Waterdrop stays centered inside NDC safe-rect across 20 battle timestamps including loop wraparound (0 empty-void frames)", () => {
    const ctx = makeStubContext();
    const scene = new DropletQCDScene(ctx);
    const camera = new THREE.PerspectiveCamera(46, 1280 / 720, 0.05, 1000);
    const rig = new ObservatoryCameraRig(camera, makeStubDomElement());

    const battleState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      act: "droplet-qcd",
      dropletView: "exterior",
      dropletScenario: "battle",
      testMode: true,
    };

    scene.onEnter(ctx, battleState);
    rig.applyPreset(scene.camera, true);

    // Advance 6 seconds into battle so Droplet has already flown far from origin
    const dt = 0.05;
    let elapsed = 0;
    for (let i = 0; i < 120; i++) {
      elapsed += dt;
      scene.update(dt, elapsed, battleState, ctx, []);
      rig.update(dt, scene, battleState);
    }

    const startTarget = new THREE.Vector3();
    expect(scene.getTrackedTargetPosition("droplet", battleState, startTarget)).toBe(true);
    // Confirm the Droplet actually departed from origin (this is where static [0,0,0] failed!)
    expect(startTarget.length()).toBeGreaterThan(2.0);

    const offset = new THREE.Vector3();
    expect(
      scene.getTrackedTargetOffset("droplet", battleState, new THREE.Vector3(-1, 0.4, 2), offset),
    ).toBe(true);
    rig.trackSubject("droplet", startTarget, offset, 36, false);
    expect(rig.getTrackedSubjectId()).toBe("droplet");

    // Step 1.5s to allow smooth co-moving fly-in lock-on
    for (let i = 0; i < 30; i++) {
      elapsed += dt;
      scene.update(dt, elapsed, battleState, ctx, []);
      rig.update(dt, scene, battleState);
    }

    // Now sample 20 timestamps spanning the full battle period (~44s) including loop wraparound
    const worldPos = new THREE.Vector3();
    const ndc = new THREE.Vector3();
    let maxAbsNdcX = 0;
    let maxAbsNdcY = 0;
    let movedDistance = 0;
    const prevPos = new THREE.Vector3();
    let hasPrev = false;

    for (let sample = 0; sample < 20; sample++) {
      for (let sub = 0; sub < 46; sub++) {
        elapsed += dt;
        scene.update(dt, elapsed, battleState, ctx, []);
        rig.update(dt, scene, battleState);
      }
      expect(scene.getTrackedTargetPosition("droplet", battleState, worldPos)).toBe(true);
      if (hasPrev) movedDistance += worldPos.distanceTo(prevPos);
      prevPos.copy(worldPos);
      hasPrev = true;

      camera.updateMatrixWorld();
      ndc.copy(worldPos).project(camera);
      maxAbsNdcX = Math.max(maxAbsNdcX, Math.abs(ndc.x));
      maxAbsNdcY = Math.max(maxAbsNdcY, Math.abs(ndc.y));

      // Strict Gate P3: Waterdrop strictly inside center safe-rect and in front of camera
      expect(Math.abs(ndc.x)).toBeLessThan(0.25);
      expect(Math.abs(ndc.y)).toBeLessThan(0.25);
      expect(ndc.z).toBeGreaterThan(-1);
      expect(ndc.z).toBeLessThan(1);
    }

    // Confirm the Droplet traversed significant 3D distance across the fleet while staying locked
    expect(movedDistance).toBeGreaterThan(20);
    expect(maxAbsNdcX).toBeLessThan(0.25);
    expect(maxAbsNdcY).toBeLessThan(0.25);

    // Confirm pasta view disables exterior droplet tracking cleanly
    const pastaState: ObservatoryState = { ...battleState, dropletView: "pasta" };
    expect(scene.getTrackedTargetPosition("droplet", pastaState, worldPos)).toBe(false);

    // Confirm inspect mode uses wider non-clipping offset than combat battle scale
    const inspectState: ObservatoryState = { ...battleState, dropletScenario: "inspect" };
    const inspectOff = new THREE.Vector3();
    const battleOff = new THREE.Vector3();
    expect(scene.getTrackedTargetOffset("droplet", inspectState, offset, inspectOff)).toBe(true);
    expect(scene.getTrackedTargetOffset("droplet", battleState, offset, battleOff)).toBe(true);
    expect(inspectOff.length()).toBeGreaterThan(battleOff.length());

    rig.dispose();
    scene.dispose(ctx);
  });
});
