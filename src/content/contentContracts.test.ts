import * as THREE from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OBSERVATORY_ACTS } from "./acts";
import { ACT_MANIFEST } from "./acts.manifest";
import { CANON_MANIFEST } from "./canonManifest";
import { CANON_VS_REALITY } from "./canonVsReality";
import { BUILTIN_CLASSROOM_MISSIONS, evaluateMissionStep } from "./classroomMissions";
import { runTomokoHintAction, TOMOKO_ACT_GUIDES } from "./tomokoGuide";
import { UI_STRINGS } from "./uiStrings";
import { calendarYearToSliderPos, sliderPosToCalendarYear } from "../ui/acts/SolarTimelinePanel";
import { parseObservatoryQuery, type ActId } from "../state/observatoryStore";
import redCoastControlsSource from "../ui/acts/RedCoastControls.tsx?raw";
import solarTimelinePanelSource from "../ui/acts/SolarTimelinePanel.tsx?raw";
import threeSunsControlsSource from "../ui/acts/ThreeSunsControls.tsx?raw";
import surfaceSkyControlsSource from "../ui/acts/SurfaceSkyControls.tsx?raw";
import dropletControlsSource from "../ui/acts/DropletControls.tsx?raw";
import darkForestControlsSource from "../ui/acts/DarkForestControls.tsx?raw";
import photoidControlsSource from "../ui/acts/PhotoidControls.tsx?raw";
import geometryControlsSource from "../ui/acts/GeometryControls.tsx?raw";
import dimensionsControlsSource from "../ui/acts/DimensionsControls.tsx?raw";
import pocketControlsSource from "../ui/acts/PocketControls.tsx?raw";
import redemptionControlsSource from "../ui/acts/RedemptionControls.tsx?raw";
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

  it("wires every classroom mission checkKey and Tomoko hint patch to live reachable Console controls", () => {
    const liveControlSources: Record<ActId, string> = {
      "red-coast": `${redCoastControlsSource}\n${solarTimelinePanelSource}`,
      "three-suns": threeSunsControlsSource,
      "surface-sky": surfaceSkyControlsSource,
      "droplet-qcd": dropletControlsSource,
      "dark-forest": darkForestControlsSource,
      "photoid-time": photoidControlsSource,
      "geometry-cosmos": geometryControlsSource,
      dimensions: dimensionsControlsSource,
      "pocket-universe": pocketControlsSource,
      "redemption-time": redemptionControlsSource,
    };
    const removedControlRe = /Масштаб 1:1|Физический 1:1|Scale 1:1|1:1 scale|1:1 真实|1:1 比例/i;

    for (const mission of BUILTIN_CLASSROOM_MISSIONS) {
      expect(JSON.stringify(mission), mission.id).not.toMatch(removedControlRe);
      for (const step of mission.steps) {
        const targetAct = (parseObservatoryQuery(`?${step.query}`).act ?? mission.act) as ActId;
        const key = step.checkKey!;
        expect(key, `${mission.id}/${step.id} must not require removed solarPhysicalScale`).not.toBe(
          "solarPhysicalScale",
        );
        expect(
          liveControlSources[targetAct],
          `${mission.id}/${step.id} checkKey "${key}" must be wired in ${targetAct} Console UI`,
        ).toContain(key);
      }
    }

    for (const [actId, guide] of Object.entries(TOMOKO_ACT_GUIDES) as [ActId, (typeof TOMOKO_ACT_GUIDES)[ActId]][]) {
      expect(JSON.stringify(guide), actId).not.toMatch(removedControlRe);
      for (const hint of guide.hints) {
        if (!hint.action) continue;
        if (hint.action.kind === "patch") {
          for (const patchedKey of Object.keys(hint.action.values)) {
            expect(patchedKey, `${actId}/${hint.id} must not patch removed solarPhysicalScale`).not.toBe(
              "solarPhysicalScale",
            );
            expect(
              liveControlSources[actId],
              `${actId}/${hint.id} patch key "${patchedKey}" must be wired in ${actId} Console UI`,
            ).toContain(patchedKey);
          }
        }
        useObservatoryStore.getState().resetCanonicalConfig();
        runTomokoHintAction(hint.action);
        expect(useObservatoryStore.getState().solarPhysicalScale, `${actId}/${hint.id}`).toBe(false);
      }
    }

    useObservatoryStore.getState().resetCanonicalConfig();
    const beforeCounter = useObservatoryStore.getState().solarFrameCounter;
    runTomokoHintAction(TOMOKO_ACT_GUIDES["red-coast"].hints[1].action!);
    expect(useObservatoryStore.getState().solarFramePreset).toBe("full");
    expect(useObservatoryStore.getState().solarFrameCounter).toBe(beforeCounter + 1);
  });

  it("keeps Act 01 captions, Act 06 photoid physics, Help Guide audio stack, and trilingual corpus consistent", () => {
    const locales = ["ru", "en", "zh-CN"] as const;

    // Act 01 Tomoko greeting matches bundled spoken audio without parenthetical α Centauri drift
    expect(TOMOKO_ACT_GUIDES["red-coast"].greeting.ru).not.toContain("(α Центавра)");
    expect(TOMOKO_ACT_GUIDES["red-coast"].greeting.ru).toContain("Проксимы Центавра, ближайшей звезды");
    expect(TOMOKO_ACT_GUIDES["red-coast"].greeting.en).not.toContain("(α Centauri)");
    expect(TOMOKO_ACT_GUIDES["red-coast"].greeting["zh-CN"]).not.toContain("（半人马座α）");

    // Act 06 photoid hero & Tomoko greeting align with asteroid-mass (10¹⁸ kg) L2 physics
    for (const locale of locales) {
      const hero = `${CANON_MANIFEST["photoid-time"].heroPrefix[locale]}${CANON_MANIFEST["photoid-time"].heroHighlight[locale]}${CANON_MANIFEST["photoid-time"].heroSuffix[locale]}`;
      const greeting = TOMOKO_ACT_GUIDES["photoid-time"].greeting[locale];
      expect(hero, `photoid hero/${locale}`).toContain("10¹⁸");
      expect(greeting, `photoid greeting/${locale}`).toMatch(/астероид|asteroid|小行星/i);
      expect(hero, `photoid hero/${locale}`).not.toMatch(/крупиц|sliver|tiny mass|一粒质量|微小质量/i);
      expect(greeting, `photoid greeting/${locale}`).not.toMatch(/крупиц|sliver|tiny mass|一粒质量|微小质量/i);
    }

    // Help Guide describes 9 Ogg Opus tracks mastered to EBU R128 (~-14.6 LUFS), not stale MP3/-17 LUFS
    for (const locale of locales) {
      const audioLine = UI_STRINGS[locale].helpGuide.techItems[3];
      expect(audioLine, `helpGuide/${locale}`).toContain("Ogg Opus");
      expect(audioLine, `helpGuide/${locale}`).toMatch(/14[.,]6\s*LUFS/);
      expect(audioLine, `helpGuide/${locale}`).not.toMatch(/MP3|17\s*LUFS|Salamander|VSCO|Sonatina/i);
    }

    // No stale left-panel wording or removed 1:1 scale instructions in OBSERVATORY_ACTS
    const actsSerialized = JSON.stringify(OBSERVATORY_ACTS);
    expect(actsSerialized).not.toMatch(/左侧预设|左侧栏|левом пульте|left panel/i);
    expect(actsSerialized).not.toMatch(/Масштаб 1:1|1:1 scale|1:1 真实尺度/i);
    const act01 = OBSERVATORY_ACTS[0];
    expect(act01.l2.copy.ru).toContain("172,64");
    expect(act01.l2.copy.en).toContain("172.64");
    expect(act01.l2.copy["zh-CN"]).toContain("172.64");

    // Russian era capitalization consistency (Эра кризиса / Эра сдерживания / Эра бункеров)
    expect(UI_STRINGS.ru.solarEras["crisis-deterrence"].short).toBe("Эра кризиса");
    expect(UI_STRINGS.ru.solarEras["bunker-era"].short).toBe("Эра бункеров");
    expect(JSON.stringify(CANON_MANIFEST)).not.toMatch(/Эра (Кризиса|Сдерживания|Бункеров|Трансляции|Галактики)/);

    // Wave 1 epistemic provenance & canon truth contract
    for (const locale of locales) {
      expect(CANON_MANIFEST["red-coast"].entryMetaTop[locale]).toContain("VSOP87");
      expect(CANON_MANIFEST["red-coast"].entryMetaTop[locale]).not.toBe("JPL DE440");
      expect(UI_STRINGS[locale].audioThemes["bunker-requiem"]).not.toContain("7/8");
      expect(UI_STRINGS[locale].audioThemes["droplet-menace"]).not.toMatch(/Морзе|Morse|莫尔斯/i);
    }
    expect(ACT_MANIFEST.find((a) => a.id === "droplet-qcd")?.book).toBe(2);
    expect(ACT_MANIFEST.find((a) => a.id === "red-coast")?.defaultTrack).toBe("red-coast-elegy");
    const photoidCard = CANON_VS_REALITY.find((c) => c.act === "photoid-time")!;
    for (const locale of locales) {
      expect(photoidCard.canon[locale]).toContain("10¹⁸");
      expect(photoidCard.canon[locale]).not.toMatch(/Малое тело|tiny projectile|微小质量/i);
    }

    // Piecewise Year slider keeps 5 milestone ticks at exact 0/250/500/750/1000 positions
    expect(calendarYearToSliderPos(1957)).toBe(0);
    expect(calendarYearToSliderPos(1988)).toBe(250);
    expect(calendarYearToSliderPos(2026)).toBe(500);
    expect(calendarYearToSliderPos(2208)).toBe(750);
    expect(calendarYearToSliderPos(2420)).toBe(1000);
    for (const yr of [1957, 1971, 1988, 2000, 2026, 2100, 2208, 2333, 2400, 2420]) {
      expect(sliderPosToCalendarYear(calendarYearToSliderPos(yr))).toBe(yr);
    }
  });
});
