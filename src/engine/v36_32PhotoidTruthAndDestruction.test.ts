import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CANON_MANIFEST } from "../content/canonManifest";
import {
  computePhotoidImpact,
  computePhotoidImpactFromExponent,
  PHOTOID_CANONICAL_STRIKE,
  PHOTOID_SUBCRITICAL_PRESET,
} from "../domain/sagaPhysics";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import { triggerActPhenomenon } from "../ui/hud/actPhenomenon";
import type { EngineAssetRegistry } from "./assetRegistry";
import { PhotoidTimeScene } from "./scenes/PhotoidTimeScene";
import type { EngineContext } from "./types";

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
    expect(canonical.canUnbindSun).toBe(true);
    expect(canonical.ratioToSunBinding).toBeGreaterThan(2.5);

    const subcritical = computePhotoidImpactFromExponent(
      PHOTOID_SUBCRITICAL_PRESET.massExp,
      PHOTOID_SUBCRITICAL_PRESET.speedNines,
    );
    expect(subcritical.canUnbindSun).toBe(false);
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
    expect(diagApproach.metrics.canUnbindSun).toBe(true);
    expect(Number(diagApproach.metrics.kineticRatio)).toBeGreaterThan(2.0);
    expect(diagApproach.metrics.starDestroyedVisible).toBe(false);

    // Post-impact breakout (t = 6.2s => simElapsed = 5.2s, cycle ~= 0.495)
    scene.update(0.016, 6.2, strikeState, ctx, []);
    const diagBreakout = scene.getDiagnostics(strikeState);
    expect(diagBreakout.metrics.canUnbindSun).toBe(true);
    expect(diagBreakout.metrics.starDestroyedVisible).toBe(true);

    // Sub-critical preset: star MUST NOT be destroyed visually
    const safeState: ObservatoryState = {
      ...strikeState,
      photoidMassExp: PHOTOID_SUBCRITICAL_PRESET.massExp,
      photoidSpeedNines: PHOTOID_SUBCRITICAL_PRESET.speedNines,
    };
    scene.update(0.016, 6.2, safeState, ctx, []);
    const diagSafe = scene.getDiagnostics(safeState);
    expect(diagSafe.metrics.canUnbindSun).toBe(false);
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
          .canUnbindSun,
      ).toBe(true);
    } finally {
      useObservatoryStore.getState().patch(prev);
    }
  });
});
