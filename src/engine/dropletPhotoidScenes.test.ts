import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CANON_MANIFEST } from "../content/canonManifest";
import { computePhotoidImpact, computePhotoidImpactFromExponent, PHOTOID_CANONICAL_STRIKE, PHOTOID_SUBCRITICAL_PRESET } from "../domain/sagaPhysics";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import { triggerActPhenomenon } from "../ui/hud/actPhenomenon";
import type { EngineAssetRegistry } from "./assetRegistry";
import { PhotoidTimeScene } from "./scenes/PhotoidTimeScene";
import type { EngineContext } from "./types";
import { ObservatoryCameraRig } from "./cameraRig";
import { DropletQCDScene } from "./scenes/DropletQCDScene";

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
        new THREE.ShaderMaterial({ uniforms: { uOpacity: { value: 0.55 } } }),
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
describe("v36.32 Photoid Scientific Truth & Default Stellar Destruction (Gates P1, P2, P4)", () => {
  it("P1: computePhotoidImpactFromExponent matches kg units and default store unbinds the Sun", () => {
    const canonical = computePhotoidImpactFromExponent(
      PHOTOID_CANONICAL_STRIKE.massExp,
      PHOTOID_CANONICAL_STRIKE.speedNines,
    );
    const directKg = computePhotoidImpact(
      Math.pow(10, PHOTOID_CANONICAL_STRIKE.massExp),
      PHOTOID_CANONICAL_STRIKE.speedNines,
    );
    expect(canonical.kineticEnergyJ).toBeCloseTo(directKg.kineticEnergyJ, 5);
    expect(canonical.energyExceedsBindingLowerBound).toBe(true);
    expect(canonical.ratioToSunBinding).toBeGreaterThan(2.5);
    const subcritical = computePhotoidImpactFromExponent(
      PHOTOID_SUBCRITICAL_PRESET.massExp,
      PHOTOID_SUBCRITICAL_PRESET.speedNines,
    );
    expect(subcritical.energyExceedsBindingLowerBound).toBe(false);
    expect(subcritical.ratioToSunBinding).toBeLessThan(0.1);
    const initial = useObservatoryStore.getState();
    expect(initial.photoidMassExp).toBe(PHOTOID_CANONICAL_STRIKE.massExp);
    expect(initial.photoidSpeedNines).toBe(PHOTOID_CANONICAL_STRIKE.speedNines);
    expect(CANON_MANIFEST["photoid-time"].heroHighlight.en).toContain("10⁻¹⁴");
  });
  it("P1 + P2: PhotoidTimeScene diagnostics match exponent physics and default strike destroys the star", () => {
    const ctx = makeStubContext();
    const scene = new PhotoidTimeScene(ctx);
    const baseState = useObservatoryStore.getState();
    const strikeState: ObservatoryState = {
      ...baseState,
      act: "photoid-time",
      photoidMode: "strike",
      photoidMassExp: PHOTOID_CANONICAL_STRIKE.massExp,
      photoidSpeedNines: PHOTOID_CANONICAL_STRIKE.speedNines,
    };
    scene.onEnter(ctx, strikeState);
    // Mid-approach (t = 1.0s => cycle ~= 0.095)
    scene.update(0.016, 1.0, strikeState, ctx, []);
    const diagApproach = scene.getDiagnostics(strikeState);
    expect(diagApproach.metrics.energyExceedsBindingLowerBound).toBe(true);
    expect(Number(diagApproach.metrics.kineticRatio)).toBeGreaterThan(2.0);
    expect(diagApproach.metrics.starDestroyedVisible).toBe(false);
    // Post-impact breakout (t = 6.2s => simElapsed = 5.2s, cycle ~= 0.495)
    scene.update(0.016, 6.2, strikeState, ctx, []);
    const diagBreakout = scene.getDiagnostics(strikeState);
    expect(diagBreakout.metrics.energyExceedsBindingLowerBound).toBe(true);
    expect(diagBreakout.metrics.starDestroyedVisible).toBe(true);
    // Sub-critical preset: star MUST NOT be destroyed visually
    const safeState: ObservatoryState = {
      ...strikeState,
      photoidMassExp: PHOTOID_SUBCRITICAL_PRESET.massExp,
      photoidSpeedNines: PHOTOID_SUBCRITICAL_PRESET.speedNines,
    };
    scene.update(0.016, 6.2, safeState, ctx, []);
    const diagSafe = scene.getDiagnostics(safeState);
    expect(diagSafe.metrics.energyExceedsBindingLowerBound).toBe(false);
    expect(Number(diagSafe.metrics.kineticRatio)).toBeLessThan(0.1);
    expect(diagSafe.metrics.starDestroyedVisible).toBe(false);
    scene.dispose(ctx);
  });
  it("P4: onEnter resets mid-explosion state back to clean pre-impact approach", () => {
    const ctx = makeStubContext();
    const scene = new PhotoidTimeScene(ctx);
    const strikeState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      act: "photoid-time",
      photoidMode: "strike",
      photoidMassExp: PHOTOID_CANONICAL_STRIKE.massExp,
      photoidSpeedNines: PHOTOID_CANONICAL_STRIKE.speedNines,
    };
    // Simulate entering late in a long session (elapsed = 47.0s)
    scene.onEnter(ctx, strikeState);
    scene.update(0.016, 47.0, strikeState, ctx, []);
    expect(scene.getDiagnostics(strikeState).metrics.strikeCycle).toBe(0);
    expect(scene.getDiagnostics(strikeState).metrics.starDestroyedVisible).toBe(false);
    // Advance into explosion (52.5s => simElapsed = 5.5s, cycle ~= 0.524)
    scene.update(0.016, 52.5, strikeState, ctx, []);
    expect(scene.getDiagnostics(strikeState).metrics.starDestroyedVisible).toBe(true);
    // Leave and re-enter at elapsed = 88.0s: MUST cleanly reset to cycle 0
    scene.onEnter(ctx, strikeState);
    scene.update(0.016, 88.0, strikeState, ctx, []);
    expect(scene.getDiagnostics(strikeState).metrics.strikeCycle).toBe(0);
    expect(scene.getDiagnostics(strikeState).metrics.starDestroyedVisible).toBe(false);
    scene.dispose(ctx);
  });
  it("P2: primary Quiet CTA restores unbinding strike if visitor was in dilation or sub-critical mode", () => {
    const store = useObservatoryStore.getState();
    const prev = {
      photoidMode: store.photoidMode,
      photoidMassExp: store.photoidMassExp,
      photoidSpeedNines: store.photoidSpeedNines,
    };
    try {
      store.patch({
        photoidMode: "dilation",
        photoidMassExp: PHOTOID_SUBCRITICAL_PRESET.massExp,
        photoidSpeedNines: PHOTOID_SUBCRITICAL_PRESET.speedNines,
      });
      triggerActPhenomenon("photoid-time", {
        allowCameraMove: true,
        physics: {
          reset: () => undefined,
          kickStar: () => undefined,
          runEnsemble: () => undefined,
        },
      });
      const after = useObservatoryStore.getState();
      expect(after.photoidMode).toBe("strike");
      expect(
        computePhotoidImpactFromExponent(after.photoidMassExp, after.photoidSpeedNines)
          .energyExceedsBindingLowerBound,
      ).toBe(true);
    } finally {
      useObservatoryStore.getState().patch(prev);
    }
  });
  it("hides shockShell (visible=false, scale=0, uOpacity=0) before photoid impact (strikeCycle < 0.19) and activates it post-impact", () => {
    const ctx = makeStubContext();
    const scene = new PhotoidTimeScene(ctx);
    const shockShell = scene.group.getObjectByName("photoid-shock-shell") as THREE.Mesh | undefined;
    expect(shockShell).toBeInstanceOf(THREE.Mesh);
    const shockMat = shockShell!.material as THREE.ShaderMaterial;

    const strikeState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      act: "photoid-time",
      photoidMode: "strike",
      photoidMassExp: PHOTOID_CANONICAL_STRIKE.massExp,
      photoidSpeedNines: PHOTOID_CANONICAL_STRIKE.speedNines,
      testMode: true,
    };

    // Anchor replayOffset = 0 via onEnter + elapsed = 0
    scene.onEnter(ctx, strikeState);
    expect(shockShell!.visible).toBe(false);
    expect(shockShell!.scale.length()).toBe(0);
    expect(shockMat.uniforms.uOpacity.value).toBe(0);

    // Pre-impact approach phase (cycle = 0, ~0.011 default audit frame, 0.08, 0.185)
    for (const cycle of [0, 0.011, 0.08, 0.185]) {
      scene.update(0.016, cycle * 10.5, strikeState, ctx, []);
      expect(shockShell!.visible, `pre-impact visible at cycle=${cycle}`).toBe(false);
      expect(shockShell!.scale.length(), `pre-impact scale at cycle=${cycle}`).toBe(0);
      expect(shockMat.uniforms.uOpacity.value, `pre-impact uOpacity at cycle=${cycle}`).toBe(0);
    }

    // Exact lower boundary (cycle === 0.19) enters shock phase smoothly without pop
    scene.update(0.016, 0.19 * 10.5, strikeState, ctx, []);
    expect(shockShell!.visible).toBe(true);
    expect(shockShell!.scale.length()).toBeGreaterThan(0);
    expect(shockMat.uniforms.uOpacity.value).toBeCloseTo(0, 6);

    // Impact & breakout phases (cycle > 0.19 && cycle < 0.98)
    for (const cycle of [0.24, 0.55, 0.72]) {
      scene.update(0.016, cycle * 10.5, strikeState, ctx, []);
      expect(shockShell!.visible, `post-impact visible at cycle=${cycle}`).toBe(true);
      expect(shockShell!.scale.length(), `post-impact scale at cycle=${cycle}`).toBeGreaterThan(0);
      expect(shockMat.uniforms.uOpacity.value, `post-impact uOpacity at cycle=${cycle}`).toBeGreaterThan(0);
    }

    // Reverse scrub / rewind from active shock (>= 0.19) back to pre-impact (< 0.19) hides cleanly
    scene.update(0.016, 0.10 * 10.5, strikeState, ctx, []);
    expect(shockShell!.visible).toBe(false);
    expect(shockShell!.scale.length()).toBe(0);
    expect(shockMat.uniforms.uOpacity.value).toBe(0);

    // Exact upper boundary (cycle === 0.98, avoiding 1-ULP 10.29/10.5 underflow) and tail (0.99) hide shockShell cleanly
    scene.update(0.016, 0.979 * 10.5, strikeState, ctx, []);
    expect(shockShell!.visible, "just below upper boundary cycle=0.979").toBe(true);
    for (const elapsed of [10.290000000000001, 0.99 * 10.5]) {
      const cycle = (elapsed / 10.5) % 1;
      expect(cycle).toBeGreaterThanOrEqual(0.98);
      scene.update(0.016, elapsed, strikeState, ctx, []);
      expect(shockShell!.visible, `tail visible at cycle=${cycle}`).toBe(false);
      expect(shockShell!.scale.length(), `tail scale at cycle=${cycle}`).toBe(0);
      expect(shockMat.uniforms.uOpacity.value, `tail uOpacity at cycle=${cycle}`).toBe(0);
    }

    // Sub-critical strike never activates shockShell even during breakout window
    const subState: ObservatoryState = {
      ...strikeState,
      photoidMassExp: PHOTOID_SUBCRITICAL_PRESET.massExp,
      photoidSpeedNines: PHOTOID_SUBCRITICAL_PRESET.speedNines,
    };
    scene.update(0.016, 0.65 * 10.5, subState, ctx, []);
    expect(shockShell!.visible).toBe(false);
    expect(shockShell!.scale.length()).toBe(0);
    expect(shockMat.uniforms.uOpacity.value).toBe(0);

    scene.dispose(ctx);
  });
});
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
