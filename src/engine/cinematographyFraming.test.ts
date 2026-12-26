import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { getActCameraPreset, SCENE_PROFILES_V1 } from "../data/sceneProfiles";
import { SOLAR_SYSTEM_PRESET } from "../data/starSystems";
import { systemSnapshot } from "../domain/systems";
import { solarScalePoint } from "./scenes/solar/solarConfig";
import { getSolarPortraitFraming } from "./scenes/SolarSystemScene";
import { applyDrawerViewOffset, computeDrawerViewOffsetX } from "./ObservatoryEngine";
import { computeDrawerLabelExclusion } from "../ui/labelOverlay";
import { formatSolarEraHeader } from "../ui/acts/RedCoastControls";
import { SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import { SAGA_ATLAS_STARS, SAGA_SCALE_RINGS } from "../ui/SagaMapOverlay";
import { configurePocket647SunShadow, POCKET647_MINI_SUN_CAST_SHADOW, POCKET647_SHADOW_FRUSTUM, POCKET647_SUN_DIRECTION, shouldRefreshPocketShadowMap } from "./scenes/PocketUniverseScene";
import { SOLAR_REFERENCE_ANCHOR } from "../ui/acts/RedCoastControls";
import { focusInspectorIfExpanded } from "../ui/hud/HudInspector";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import type { EngineAssetRegistry } from "./assetRegistry";
import { SolarSystemScene } from "./scenes/SolarSystemScene";
import type { EngineContext } from "./types";

describe("cinematography and framing", () => {
  it("keeps the Act 01 camera in the low-oblique orbital hero range", () => {
    const cam = getActCameraPreset("red-coast"); const env = SCENE_PROFILES_V1.acts["red-coast"].environment;
    const earthR = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")!.visual.overviewRadius;
    const dx = cam.pos[0] - cam.target[0], dy = cam.pos[1] - cam.target[1], dz = cam.pos[2] - cam.target[2];
    const elev = Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI;
    expect(elev).toBeGreaterThanOrEqual(6); expect(elev).toBeLessThanOrEqual(24); expect(Math.abs(cam.pos[0])).toBeGreaterThanOrEqual(1.2); expect(cam.target[1]).toBeLessThan(0); expect(env.bloomStrength ?? 0).toBeGreaterThanOrEqual(0.2); expect(env.showMilkyWay).toBe(true);
    expect(cam.pos[1]).toBeGreaterThanOrEqual(earthR * 2.0); expect(cam.fov).toBeLessThanOrEqual(40); expect(elev).toBeGreaterThanOrEqual(16); expect(elev).toBeLessThanOrEqual(24);
  });
  it("keeps Earth at the intended close quarter-phase hero distance", () => {
    const cam = getActCameraPreset("red-coast");
    const earthR = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")!.visual.overviewRadius;
    const snap = systemSnapshot("solar", SOLAR_ERA_DEFAULT_YEARS["real-2026"]);
    const earthBody = snap.bodies.find((b) => b.id === "earth")!;
    const earthPos = solarScalePoint(earthBody.position.x, earthBody.position.y, earthBody.position.z, false, new THREE.Vector3());
    const ex = earthPos.x, ey = earthPos.y, ez = earthPos.z;
    const sunLen = Math.hypot(ex, ey, ez); const sx = -ex / sunLen, sy = -ey / sunLen, sz = -ez / sunLen;
    const cx = cam.pos[0] - ex, cy = cam.pos[1] - ey, cz = cam.pos[2] - ez; const camLen = Math.hypot(cx, cy, cz);
    const dot = (sx * cx + sy * cy + sz * cz) / camLen; const sunlit = (1 + dot) * 50;
    expect(sunlit).toBeGreaterThanOrEqual(55); expect(sunlit).toBeLessThanOrEqual(75);
    expect(camLen).toBeGreaterThan(earthR * 5.2); expect(camLen).toBeLessThan(earthR * 10.0);
    const dEarth = Math.hypot(cam.pos[0] - ex, cam.pos[1] - ey, cam.pos[2] - ez);
    expect(dEarth).toBeGreaterThan(earthR * 4.5); expect(dEarth).toBeLessThan(earthR * 11.0);
  });
  it("keeps atlas stars and scale rings bounded and ordered", () => { expect(SAGA_ATLAS_STARS.length).toBeGreaterThanOrEqual(20); for (const s of SAGA_ATLAS_STARS) { expect(s.x).toBeGreaterThan(0); expect(s.x).toBeLessThan(560); expect(s.y).toBeGreaterThan(0); expect(s.y).toBeLessThan(340); expect(s.o).toBeGreaterThan(0); expect(s.o).toBeLessThanOrEqual(1); } for (let i = 1; i < SAGA_SCALE_RINGS.length; i++) { expect(SAGA_SCALE_RINGS[i].r).toBeGreaterThan(SAGA_SCALE_RINGS[i - 1].r); expect(SAGA_SCALE_RINGS[i].label.trim().length).toBeGreaterThan(1); } });
  it("re-centers the optical origin for open drawers and preserves portrait bounds", () => {
    const project = (offset: number) => { const camera = new THREE.PerspectiveCamera(50, 1280 / 800, 0.1, 100); camera.position.set(0, 0, 10); camera.lookAt(0, 0, 0); applyDrawerViewOffset(camera, 1280, 800, offset, 0); camera.updateProjectionMatrix(); return { x: new THREE.Vector3(0, 0, 0).project(camera).x * 640 + 640, enabled: Boolean(camera.view?.enabled) }; };
    const consoleView = project(computeDrawerViewOffsetX(1280, { presentationMode: false, hudCollapsed: false, tomokoOpen: false, stereoMode: "off" })); const closed = project(computeDrawerViewOffsetX(1280, { presentationMode: false, hudCollapsed: true, tomokoOpen: false, stereoMode: "off" })); expect(consoleView.enabled).toBe(true); expect(consoleView.x).toBeLessThan(580); expect(closed.enabled).toBe(false); expect(Math.abs(closed.x - 640)).toBeLessThan(1); const tomoko = project(computeDrawerViewOffsetX(1280, { presentationMode: false, hudCollapsed: true, tomokoOpen: true, stereoMode: "off" })); expect(tomoko.enabled).toBe(true); expect(tomoko.x).toBeLessThan(580);
    const framing = getSolarPortraitFraming(360, 780); expect(framing).not.toBeNull(); expect(framing?.targetOffsetY).toBeLessThanOrEqual(-0.5); expect(framing?.distanceScale).toBeGreaterThanOrEqual(1.25); expect(getSolarPortraitFraming(1280, 800)).toBeNull();
  });
  it("keeps drawer label exclusion and reference epoch labels precise", () => { expect(computeDrawerLabelExclusion(1280, { left: 912, right: 1268 }, null)).toEqual({ inspectorRight: 0, tomokoLeft: 884 }); expect(computeDrawerLabelExclusion(1280, null, null)).toEqual({ inspectorRight: 0, tomokoLeft: 1280 }); expect(computeDrawerLabelExclusion(1280, { left: 12, right: 368 }, null)).toEqual({ inspectorRight: 396, tomokoLeft: 1280 }); const base = SOLAR_ERA_DEFAULT_YEARS["real-2026"]; expect(formatSolarEraHeader(base, "real-2026", "en").eraBadge).toBe("Ref · JPL / NORAD · 2026-12-14"); expect(formatSolarEraHeader(base, "real-2026", "ru").eraBadge).toBe("Опорная · JPL / NORAD · 2026-12-14"); });
});
describe("v36.12 pocket chiaroscuro and console UX", () => {
  it("uses a low raking sun and updates the real orthographic shadow projection matrix", () => {
    expect(POCKET647_MINI_SUN_CAST_SHADOW).toBe(true);
    expect(POCKET647_SUN_DIRECTION.y).toBeGreaterThanOrEqual(0.25);
    expect(POCKET647_SUN_DIRECTION.y).toBeLessThanOrEqual(0.45);
    expect(POCKET647_SHADOW_FRUSTUM).toBeLessThanOrEqual(1.5);
    const light = new THREE.DirectionalLight("#ffba6b", 4.35);
    configurePocket647SunShadow(light, 1024);
    expect(light.castShadow).toBe(true);
    expect(light.shadow.mapSize.x).toBe(1024);
    expect(light.shadow.mapSize.y).toBe(1024);
    expect(light.shadow.camera.left).toBe(-POCKET647_SHADOW_FRUSTUM);
    expect(light.shadow.camera.right).toBe(POCKET647_SHADOW_FRUSTUM);
    expect(light.shadow.camera.top).toBe(POCKET647_SHADOW_FRUSTUM);
    expect(light.shadow.camera.bottom).toBe(-POCKET647_SHADOW_FRUSTUM);
    // Orthographic projection matrix element [0] = 2 / (right - left) = 1 / frustum.
    // Fails if updateProjectionMatrix() was forgotten (Three.js default left=-5..5 gives 0.2).
    expect(light.shadow.camera.projectionMatrix.elements[0]).toBeCloseTo(
      1 / POCKET647_SHADOW_FRUSTUM,
      5,
    );
    // Shadow refresh state machine: refreshes on initial portal frame & after embedding->portal toggle
    const p = POCKET647_SUN_DIRECTION.clone().multiplyScalar(3.6);
    expect(
      shouldRefreshPocketShadowMap(true, p.x, p.y, p.z, Number.NaN, Number.NaN, Number.NaN),
    ).toBe(true);
    expect(shouldRefreshPocketShadowMap(true, p.x, p.y, p.z, p.x, p.y, p.z)).toBe(false);
    expect(shouldRefreshPocketShadowMap(false, p.x, p.y, p.z, Number.NaN, 0, 0)).toBe(false);
  });
  it("keeps the fixed JPL reference anchor invariant while live simulation dates advance", () => {
    expect(SOLAR_REFERENCE_ANCHOR).toBe("2026-12-14");
    const baseYears = SOLAR_ERA_DEFAULT_YEARS["real-2026"];
    const epoch0 = formatSolarEraHeader(baseYears, "real-2026", "ru");
    const epochLater = formatSolarEraHeader(
      baseYears + 7 / 365.256,
      "real-2026",
      "ru",
    );
    const crisis = formatSolarEraHeader(
      SOLAR_ERA_DEFAULT_YEARS["crisis-deterrence"],
      "crisis-deterrence",
      "en",
    );
    expect(epoch0.liveDateIso).toBe("2026-12-14");
    expect(epochLater.liveDateIso).not.toBe(epoch0.liveDateIso);
    expect(epoch0.eraBadge).toBe("Опорная · JPL / NORAD · 2026-12-14");
    expect(epochLater.eraBadge).toBe("Опорная · JPL / NORAD · 2026-12-14");
    expect(crisis.eraBadge).not.toContain("JPL / NORAD");
  });
  it("transfers focus to the inspector container only when expanded", () => {
    const focus = vi.fn();
    expect(focusInspectorIfExpanded(true, { focus })).toBe(false);
    expect(focus).not.toHaveBeenCalled();
    expect(focusInspectorIfExpanded(false, null)).toBe(false);
    expect(focusInspectorIfExpanded(false, { focus })).toBe(true);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});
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
    // Verify pinhole horizontal projection of Earth (derived from SOLAR_SYSTEM_PRESET) at 360x780 fits with margin (< 155px half-width)
    const earthR = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")!.visual.overviewRadius;
    const halfFovRad = ((scene.camera.fov ?? 38) * 0.5 * Math.PI) / 180;
    const halfWorldWidth = dist * Math.tan(halfFovRad) * (360 / 780);
    const earthHalfWidthPx = (earthR / halfWorldWidth) * 180;
    expect(earthHalfWidthPx).toBeLessThan(155);
    expect(earthHalfWidthPx).toBeGreaterThan(45);
    expect(captured!.target.y).toBeLessThan(scene.camera.target[1]);
    // Verify camera-right dual-body lateral shift (scaled with Earth radius) so Moon also stays inside 360px
    const earthPos = captured!.earthPos;
    const viewFwdX = -captured!.offset.x / captured!.distance;
    const viewFwdZ = -captured!.offset.z / captured!.distance;
    const horizLen = Math.hypot(viewFwdX, viewFwdZ);
    const rightX = horizLen > 1e-4 ? -viewFwdZ / horizLen : 1;
    const rightZ = horizLen > 1e-4 ? viewFwdX / horizLen : 0;
    const dx = captured!.target.x - earthPos.x;
    const dz = captured!.target.z - earthPos.z;
    expect(dx * rightX + dz * rightZ).toBeCloseTo(0.085 * (earthR / 0.125), 4);
    expect(captured!.target.y).toBeLessThan(-0.05);
    expect(earthHalfWidthPx).toBeLessThan(155);
  });
});
