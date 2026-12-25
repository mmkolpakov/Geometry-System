import * as THREE from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import landmarksJson from "../../public/data/landmarks.json" with { type: "json" };
import { TRAPPIST_1_PRESET } from "../data/starSystems";
import {
  clearLiveConsequence,
  getLiveConsequence,
  syncPocketConsequence,
} from "../state/liveConsequence";
import { useObservatoryStore } from "../state/observatoryStore";
import hudTopBarSrc from "../ui/hud/HudTopBar.tsx?raw";
import { SolarSystemScene } from "./scenes/SolarSystemScene";
import type { EngineContext } from "./types";

function makeSolarMockContext(): EngineContext {
  const sphere = new THREE.SphereGeometry(1, 8, 6);
  const dummyTex = new THREE.Texture();
  return {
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
    flyToPoint: vi.fn(),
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
}

describe("v36.46.0 Sunlit Exoplanet Tracking, ZH-CN Mobile Topbar & Label Purity", () => {
  beforeEach(() => {
    useObservatoryStore.getState().resetCanonicalConfig();
    clearLiveConsequence();
  });

  it("places tracked planet camera offset on the sunlit 3/4 hemisphere relative to host star", () => {
    useObservatoryStore.setState({
      act: "red-coast",
      activeStarSystemId: TRAPPIST_1_PRESET.id,
      solarPhysicalScale: false,
    });
    const ctx = makeSolarMockContext();
    const scene = new SolarSystemScene(ctx);
    const state = useObservatoryStore.getState();
    scene.onEnter(ctx, state);

    const planetPos = new THREE.Vector3();
    expect(scene.getTrackedTargetPosition("trappist-1e", state, planetPos)).toBe(true);
    expect(planetPos.length()).toBeGreaterThan(0.5);

    const fallback = new THREE.Vector3(0, 0.312, 0.598);
    const out = new THREE.Vector3();
    expect(scene.getTrackedTargetOffset("trappist-1e", state, fallback, out)).toBe(true);

    expect(out.length()).toBeCloseTo(fallback.length(), 4);
    const starDir = planetPos.clone().negate().normalize();
    const camDir = out.clone().normalize();
    // Sunlit 3/4 hemisphere guarantee (dot > 0.55 avoids night-side silhouettes)
    expect(camDir.dot(starDir)).toBeGreaterThan(0.55);

    // Tracking the primary star itself gracefully defers to fallbackOffset
    expect(scene.getTrackedTargetOffset("trappist-1a", state, fallback, out)).toBe(false);
  });

  it("uses concise ZH-CN mobile wordmark to prevent 360px topbar overlap with Tomoko", () => {
    expect(hudTopBarSrc).toContain('const mobileBrand = locale === "zh-CN" ? "星历" : ui.brand;');
    expect(hudTopBarSrc).toContain('<span className="sm:hidden">{mobileBrand}</span>');
  });

  it("removes redundant distance prefix on 187J3X1 landmark and raw underscore in Act 09 Ωeff", () => {
    const marker = landmarksJson.landmarks.find((l) => l.id === "187j3x1-ref");
    expect(marker).toBeTruthy();
    expect(marker?.name.ru).toBe("Ориентир «187J3X1»");
    expect(marker?.name.ru).not.toMatch(/50\s*св/i);
    expect(marker?.name.en).not.toMatch(/50\s*ly/i);

    syncPocketConsequence(24, 0.97, false, false);
    const live = getLiveConsequence();
    expect(live?.headline.ru).toContain("Ωeff");
    expect(live?.headline.ru).not.toContain("Ω_eff");
  });
});
