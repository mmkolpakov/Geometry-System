import * as THREE from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import settingsPopoverSrc from "../ui/components/SettingsPopover.tsx?raw";
import {
  ALPHA_CEN_AB_PRESET,
  SOLAR_SYSTEM_PRESET,
  TRAPPIST_1_PRESET,
} from "../data/starSystems";
import { SolarSystemScene } from "../engine/scenes/SolarSystemScene";
import type { EngineContext } from "../engine/types";
import { useObservatoryStore } from "../state/observatoryStore";
import {
  getEffectiveDirectorCameraPresets,
  isCanonicalSolarSystem,
} from "./directorPresets";

function makeSolarMockContext(): {
  ctx: EngineContext;
  flyToPoint: ReturnType<typeof vi.fn>;
} {
  const flyToPoint = vi.fn();
  const sphere = new THREE.SphereGeometry(1, 8, 6);
  const dummyTex = new THREE.Texture();
  const ctx = {
    renderer: {
      domElement: { clientWidth: 1280, clientHeight: 800 },
    } as unknown as THREE.WebGLRenderer,
    scene: new THREE.Scene(),
    assets: new Proxy(
      {
        sphereHigh: sphere,
        sphereMed: sphere,
        sphereLow: sphere,
        rockyBumpTex: dummyTex,
        terrainPBR: { map: dummyTex },
        loadSpacecraftModel: () => Promise.resolve(null),
        releaseSpacecraftModel: () => {},
      } as Record<string, unknown>,
      {
        get(target, prop: string) {
          if (prop in target) return target[prop];
          if (/sphere|geo/i.test(prop)) return sphere;
          if (/^(load|get|ensure|create)/.test(prop)) return () => dummyTex;
          return dummyTex;
        },
      },
    ),
    isSoftwareRenderer: true,
    uGlobalTime: { value: 0 },
    viewportW: 1280,
    viewportH: 800,
    projectToScreen: () => ({ x: 640, y: 400, visible: true }),
    flyToPoint,
    flyToSolarTarget: vi.fn(),
    createStarMaterial: () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(1, 0.8, 0.5) },
          uTime: { value: 0 },
        },
      }),
    createCoronaShell: () => new THREE.Mesh(sphere, new THREE.MeshBasicMaterial()),
    createCoronaSprite: () => new THREE.Sprite(new THREE.SpriteMaterial()),
    setCameraLimits: vi.fn(),
    getCameraPosition: (out: THREE.Vector3) => out.set(0, 10, 20),
    aimCameraAtDirection: vi.fn(),
    disposeTree: vi.fn(),
  } as unknown as EngineContext;
  return { ctx, flyToPoint };
}

describe("v36.45.0 Exoplanet Director Presets, Initial Framing & Mobile Reachability", () => {
  beforeEach(() => {
    useObservatoryStore.getState().resetCanonicalConfig();
  });

  it("derives non-Solar Act 01 director camera presets from active star-system framePresets without Earth/Voyager leakage", () => {
    expect(isCanonicalSolarSystem(SOLAR_SYSTEM_PRESET)).toBe(true);
    expect(isCanonicalSolarSystem(TRAPPIST_1_PRESET)).toBe(false);

    const solarPresets = getEffectiveDirectorCameraPresets("red-coast", SOLAR_SYSTEM_PRESET.id);
    expect(solarPresets.map((p) => p.id)).toEqual(["overview", "earth-sun", "voyager"]);

    const trappistPresets = getEffectiveDirectorCameraPresets("red-coast", TRAPPIST_1_PRESET.id);
    expect(trappistPresets.map((p) => p.id)).toEqual(["full", "inner", "habitable", "outer"]);
    for (const p of trappistPresets) {
      expect(p.label.ru).not.toMatch(/Земл|Вояджер/i);
      expect(p.label.en).not.toMatch(/Earth|Voyager/i);
    }
    const habitable = trappistPresets.find((p) => p.id === "habitable");
    expect(habitable?.trackSubject).toBe("trappist-1e");
    expect(trappistPresets[0].position).toEqual(TRAPPIST_1_PRESET.framePresets.full.pos);

    const alphaPresets = getEffectiveDirectorCameraPresets("red-coast", ALPHA_CEN_AB_PRESET.id);
    expect(alphaPresets.find((p) => p.id === "habitable")?.trackSubject).toBe("alpha-cen-a-c1");
    expect(alphaPresets[0].position).toEqual(ALPHA_CEN_AB_PRESET.framePresets.full.pos);
  });

  it("clears stale directorPresetId when switching star systems", () => {
    const store = useObservatoryStore.getState();
    store.requestDirectorPreset("voyager");
    expect(useObservatoryStore.getState().directorPresetId).toBe("voyager");

    store.setActiveStarSystem(TRAPPIST_1_PRESET.id);
    expect(useObservatoryStore.getState().activeStarSystemId).toBe(TRAPPIST_1_PRESET.id);
    expect(useObservatoryStore.getState().directorPresetId).toBeNull();
  });

  it("frames exoplanet systems immediately in SolarSystemScene.onEnter instead of staring at Solar Earth coordinates", () => {
    useObservatoryStore.setState({
      act: "red-coast",
      activeStarSystemId: TRAPPIST_1_PRESET.id,
      solarFramePreset: null,
      solarPhysicalScale: false,
    });
    const { ctx, flyToPoint } = makeSolarMockContext();
    const scene = new SolarSystemScene(ctx);

    scene.onEnter(ctx, useObservatoryStore.getState());

    expect(flyToPoint).toHaveBeenCalledTimes(1);
    const [targetVec, offsetDist, dirVec] = flyToPoint.mock.calls[0] as [
      THREE.Vector3,
      number,
      THREE.Vector3,
    ];
    expect(targetVec.x).toBe(0);
    expect(targetVec.y).toBe(0);
    expect(targetVec.z).toBe(0);
    expect(offsetDist).toBe(TRAPPIST_1_PRESET.framePresets.full.overviewOffset);
    expect(dirVec.length()).toBeCloseTo(1, 4);
    expect(dirVec.y).toBeGreaterThan(0.3);
  });

  it("exposes mobile/tablet Lab (sm:hidden) and Help (lg:hidden) entrypoints in SettingsPopover matching HudTopBar breakpoints", () => {
    expect(settingsPopoverSrc).toContain('data-testid="settings-lab-button"');
    expect(settingsPopoverSrc).toContain("sm:hidden");
    expect(settingsPopoverSrc).toContain('data-testid="settings-help-button"');
    expect(settingsPopoverSrc).toContain("lg:hidden");
  });
});
