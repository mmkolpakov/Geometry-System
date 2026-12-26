import * as THREE from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CANON_MANIFEST } from "./canonManifest";
import { BUILTIN_CLASSROOM_MISSIONS, evaluateMissionStep } from "./classroomMissions";
import { UI_STRINGS } from "./uiStrings";
import { parseObservatoryQuery } from "../state/observatoryStore";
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

describe("exoplanet framing contracts", () => {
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

});

describe("hero copy contracts", () => {
  it("contains zero double-comparatives or duplicate prepositions across all 30 hero headlines", () => {
    const locales = ["ru", "en", "zh-CN"] as const;
    for (const [actId, entry] of Object.entries(CANON_MANIFEST)) {
      for (const locale of locales) {
        const full = `${entry.heroPrefix[locale]}${entry.heroHighlight[locale]}${entry.heroSuffix[locale]}`;
        expect(full, `${actId}/${locale}`).not.toMatch(/exceed\s*>/i);
        expect(full, `${actId}/${locale}`).not.toMatch(/超过\s*>/);
        expect(full, `${actId}/${locale}`).not.toMatch(/\bcrossed\b.+\bacross\b/i);
      }
    }
    expect(
      `${CANON_MANIFEST["geometry-cosmos"].heroPrefix.en}${CANON_MANIFEST["geometry-cosmos"].heroHighlight.en}${CANON_MANIFEST["geometry-cosmos"].heroSuffix.en}`,
    ).toBe(
      "On positively curved space (K > 0), triangle angles exceed 180° (and fall below 180° for K < 0).",
    );
    expect(
      `${CANON_MANIFEST["geometry-cosmos"].heroPrefix["zh-CN"]}${CANON_MANIFEST["geometry-cosmos"].heroHighlight["zh-CN"]}${CANON_MANIFEST["geometry-cosmos"].heroSuffix["zh-CN"]}`,
    ).toBe("在正曲率空间（K > 0）中，三角形内角和超过 180°（负曲率 K < 0 时小于 180°）。");
    expect(CANON_MANIFEST["redemption-time"].book).toBe(4);
    expect(UI_STRINGS.ru.epistemic["book4-bridge"]).not.toMatch(/канон/i);
    expect(UI_STRINGS.en.pastaDensityL1Label.toLowerCase()).toContain("density");
    expect(UI_STRINGS["zh-CN"].pastaDensityL1Label).toContain("密度");
  });

  it("ensures zero classroom mission steps are auto-satisfied by default state or launch query", () => {
    const defaultState = useObservatoryStore.getState();
    for (const mission of BUILTIN_CLASSROOM_MISSIONS) {
      for (const step of mission.steps) {
        expect(
          evaluateMissionStep(step, defaultState),
          `${mission.id}/${step.id} must not be pre-satisfied by default store state`,
        ).toBe(false);

        const launchedState = {
          ...defaultState,
          ...parseObservatoryQuery(`?${step.query}`),
        };
        expect(
          evaluateMissionStep(step, launchedState),
          `${mission.id}/${step.id} must not be auto-satisfied by its launch query "${step.query}"`,
        ).toBe(false);

        // Verify the step predicate is genuinely satisfiable with a valid target value.
        const key = step.checkKey!;
        const solvedValue =
          step.checkEquals !== undefined
            ? step.checkEquals
            : step.checkMin !== undefined
              ? step.checkMin
              : step.checkMax!;
        const solvedState = {
          ...launchedState,
          [key]: solvedValue,
        };
        expect(
          evaluateMissionStep(step, solvedState),
          `${mission.id}/${step.id} must become satisfied when ${key} reaches ${String(solvedValue)}`,
        ).toBe(true);
      }
    }
  });
});
