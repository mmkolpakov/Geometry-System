import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import orbitalCatalogRaw from "../../public/data/orbitals.json?raw";
import { getActCameraPreset, SCENE_PROFILES_V1 } from "../data/sceneProfiles";
import { SOLAR_SYSTEM_PRESET } from "../data/starSystems";
import { systemSnapshot } from "../domain/systems";
import { solarScalePoint } from "./scenes/solar/solarConfig";
import {
  computePortraitCompensatedDistance,
  getSolarPortraitFraming,
  getSolarTargetHalfSpan,
  SolarSystemScene,
} from "./scenes/SolarSystemScene";
import { computeCloseupBlend } from "../domain/opticalScale";
import {
  applyDrawerViewOffset,
  computeDrawerViewOffsetX,
  shouldPauseWebglForModal,
} from "./ObservatoryEngine";
import { computeDrawerLabelExclusion, shouldHideScreenLabels } from "../ui/labelOverlay";
import { formatSolarEraHeader } from "../ui/acts/RedCoastControls";
import { SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import { SAGA_ATLAS_STARS, SAGA_SCALE_RINGS } from "../ui/SagaMapOverlay";
import { configurePocket647SunShadow, POCKET647_MINI_SUN_CAST_SHADOW, POCKET647_SHADOW_FRUSTUM, POCKET647_SUN_DIRECTION, shouldRefreshPocketShadowMap } from "./scenes/PocketUniverseScene";
import { SOLAR_REFERENCE_ANCHOR } from "../ui/acts/RedCoastControls";
import {
  clampPlanetCollisionDistance,
  planetCollisionFloorMultiplier,
} from "./scenes/solar/SolarCameraAndFocusController";
import { focusInspectorIfExpanded } from "../ui/hud/HudInspector";
import { useObservatoryStore, type ObservatoryState, type OrbitalCatalog } from "../state/observatoryStore";
import type { EngineAssetRegistry } from "./assetRegistry";
import { ObservatoryCameraRig } from "./cameraRig";
import { SolarSatellitesController } from "./scenes/solar/SolarSatellitesController";
import type { TargetEntry } from "./scenes/solar/solarConfig";
import type { EngineContext, ISceneController } from "./types";

describe("cinematography and framing", () => {
  it("keeps physical ISS fly-to outside the Earth surface collision floor", () => {
    const earthPhysicalRadius = 0.0085;
    const floor = earthPhysicalRadius * planetCollisionFloorMultiplier(true, "iss", "earth");
    expect(floor).toBeCloseTo(0.00884, 5);
    expect(clampPlanetCollisionDistance(0.004, earthPhysicalRadius, 1.04)).toBeGreaterThanOrEqual(floor);
    expect(planetCollisionFloorMultiplier(false, "iss", "earth")).toBe(1.24);
    expect(planetCollisionFloorMultiplier(true, "tiangong", "earth")).toBe(1.04);
    expect(planetCollisionFloorMultiplier(true, "iss", "jupiter")).toBe(1.24);
  });
  it("pauses WebGL only for modal overlays that cover the scene", () => {
    expect(shouldPauseWebglForModal("none")).toBe(false);
    expect(shouldPauseWebglForModal("lab")).toBe(false);
    expect(shouldPauseWebglForModal("saga-map")).toBe(true);
    expect(shouldPauseWebglForModal("help")).toBe(true);
  });

  it("hides projected labels for scene-covering modal overlays", () => {
    expect(shouldHideScreenLabels("none")).toBe(false);
    expect(shouldHideScreenLabels("lab")).toBe(false);
    expect(shouldHideScreenLabels("saga-map")).toBe(true);
    expect(shouldHideScreenLabels("help")).toBe(true);
  });

  it("keeps the Act 01 camera in the low-oblique orbital hero range", () => {
    const cam = getActCameraPreset("red-coast");
    const env = SCENE_PROFILES_V1.acts["red-coast"].environment;
    const earthR = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")!.visual.overviewRadius;
    const dx = cam.pos[0] - cam.target[0];
    const dy = cam.pos[1] - cam.target[1];
    const dz = cam.pos[2] - cam.target[2];
    const elev = (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;
    expect(elev).toBeGreaterThanOrEqual(6);
    expect(elev).toBeLessThanOrEqual(24);
    expect(Math.abs(cam.pos[0])).toBeGreaterThanOrEqual(1.2);
    expect(cam.target[1]).toBeLessThan(0);
    expect(env.bloomStrength ?? 0).toBeGreaterThanOrEqual(0.2);
    expect(env.showMilkyWay).toBe(true);
    expect(cam.pos[1]).toBeGreaterThanOrEqual(earthR * 2.0);
    expect(cam.fov).toBeLessThanOrEqual(40);
    expect(elev).toBeGreaterThanOrEqual(16);
    expect(elev).toBeLessThanOrEqual(24);
  });

  it("keeps Earth at the intended close quarter-phase hero distance", () => {
    const cam = getActCameraPreset("red-coast");
    const earthR = SOLAR_SYSTEM_PRESET.planets.find((p) => p.id === "earth")!.visual.overviewRadius;
    const snap = systemSnapshot("solar", SOLAR_ERA_DEFAULT_YEARS["real-2026"]);
    const earthBody = snap.bodies.find((b) => b.id === "earth")!;
    const earthPos = solarScalePoint(
      earthBody.position.x,
      earthBody.position.y,
      earthBody.position.z,
      false,
      new THREE.Vector3(),
    );
    const ex = earthPos.x;
    const ey = earthPos.y;
    const ez = earthPos.z;
    const sunLen = Math.hypot(ex, ey, ez);
    const sx = -ex / sunLen;
    const sy = -ey / sunLen;
    const sz = -ez / sunLen;
    const cx = cam.pos[0] - ex;
    const cy = cam.pos[1] - ey;
    const cz = cam.pos[2] - ez;
    const camLen = Math.hypot(cx, cy, cz);
    const dot = (sx * cx + sy * cy + sz * cz) / camLen;
    const sunlit = (1 + dot) * 50;
    expect(sunlit).toBeGreaterThanOrEqual(55);
    expect(sunlit).toBeLessThanOrEqual(75);
    expect(camLen).toBeGreaterThan(earthR * 5.2);
    expect(camLen).toBeLessThan(earthR * 10.0);
    const dEarth = Math.hypot(cam.pos[0] - ex, cam.pos[1] - ey, cam.pos[2] - ez);
    expect(dEarth).toBeGreaterThan(earthR * 4.5);
    expect(dEarth).toBeLessThan(earthR * 11.0);
  });

  it("keeps atlas stars and scale rings bounded and ordered", () => {
    expect(SAGA_ATLAS_STARS.length).toBeGreaterThanOrEqual(20);
    for (const s of SAGA_ATLAS_STARS) {
      expect(s.x).toBeGreaterThan(0);
      expect(s.x).toBeLessThan(560);
      expect(s.y).toBeGreaterThan(0);
      expect(s.y).toBeLessThan(340);
      expect(s.o).toBeGreaterThan(0);
      expect(s.o).toBeLessThanOrEqual(1);
    }
    for (let i = 1; i < SAGA_SCALE_RINGS.length; i++) {
      expect(SAGA_SCALE_RINGS[i].r).toBeGreaterThan(SAGA_SCALE_RINGS[i - 1].r);
      expect(SAGA_SCALE_RINGS[i].label.trim().length).toBeGreaterThan(1);
    }
  });

  it("re-centers the optical origin for open drawers and preserves portrait bounds", () => {
    const project = (offset: number) => {
      const camera = new THREE.PerspectiveCamera(50, 1280 / 800, 0.1, 100);
      camera.position.set(0, 0, 10);
      camera.lookAt(0, 0, 0);
      applyDrawerViewOffset(camera, 1280, 800, offset, 0);
      camera.updateProjectionMatrix();
      return {
        x: new THREE.Vector3(0, 0, 0).project(camera).x * 640 + 640,
        enabled: Boolean(camera.view?.enabled),
      };
    };
    const consoleView = project(
      computeDrawerViewOffsetX(1280, {
        presentationMode: false,
        hudCollapsed: false,
        tomokoOpen: false,
        stereoMode: "off",
      }),
    );
    const closed = project(
      computeDrawerViewOffsetX(1280, {
        presentationMode: false,
        hudCollapsed: true,
        tomokoOpen: false,
        stereoMode: "off",
      }),
    );
    expect(consoleView.enabled).toBe(true);
    expect(consoleView.x).toBeLessThan(580);
    expect(closed.enabled).toBe(false);
    expect(Math.abs(closed.x - 640)).toBeLessThan(1);
    const tomoko = project(
      computeDrawerViewOffsetX(1280, {
        presentationMode: false,
        hudCollapsed: true,
        tomokoOpen: true,
        stereoMode: "off",
      }),
    );
    expect(tomoko.enabled).toBe(true);
    expect(tomoko.x).toBeLessThan(580);

    const framing = getSolarPortraitFraming(360, 780);
    expect(framing).not.toBeNull();
    expect(framing?.targetOffsetY).toBeLessThanOrEqual(-0.5);
    expect(framing?.distanceScale).toBeGreaterThanOrEqual(1.25);
    expect(getSolarPortraitFraming(1280, 800)).toBeNull();
  });

  it("keeps drawer label exclusion and reference epoch labels precise", () => {
    expect(computeDrawerLabelExclusion(1280, { left: 912, right: 1268 }, null)).toEqual({
      inspectorRight: 0,
      tomokoLeft: 884,
    });
    expect(computeDrawerLabelExclusion(1280, null, null)).toEqual({
      inspectorRight: 0,
      tomokoLeft: 1280,
    });
    expect(computeDrawerLabelExclusion(1280, { left: 12, right: 368 }, null)).toEqual({
      inspectorRight: 396,
      tomokoLeft: 1280,
    });
    const base = SOLAR_ERA_DEFAULT_YEARS["real-2026"];
    expect(formatSolarEraHeader(base, "real-2026", "en").eraBadge).toBe(
      "Ref · JPL / NORAD · 2026-12-14",
    );
    expect(formatSolarEraHeader(base, "real-2026", "ru").eraBadge).toBe(
      "Опорная · JPL / NORAD · 2026-12-14",
    );
  });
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
    rockyBumpTex: texture,
    metalNormalTex: texture,
    saturnRingTex: texture,
    earthCloudsTex: texture,
    hullPBR: { map: texture, normalMap: texture, roughnessMap: texture },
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
    expect(dx * rightX + dz * rightZ).toBeCloseTo(0.015 * (earthR / 0.125), 4);
    expect(captured!.target.y).toBeLessThan(-0.02);
    expect(earthHalfWidthPx).toBeLessThan(155);
    // P2 #13: keep mobile hero pullback comfortably inside computeCloseupBlend's 14R edge
    const camWorld = captured!.target.clone().add(captured!.offset);
    const camToEarth = camWorld.distanceTo(earthPos);
    expect(camToEarth / earthR).toBeLessThan(13.5);
    expect(computeCloseupBlend(camToEarth, earthR, false, false)).toBeGreaterThan(0);
  });

  it("compensates horizontal FOV across all Act 01 fly-tos & presets at 390x844 while keeping 1440x900 unchanged", () => {
    const fovDeg = 38;
    const tanHalfVFov = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
    const portraitTanHalfHFov = tanHalfVFov * (390 / 844);
    const cases = [
      { id: "earth", baseDist: 0.2856, minHalfSpan: 0.068 },
      { id: "jupiter", baseDist: 0.77175, minHalfSpan: 0.245 },
      { id: "saturn", baseDist: 0.9225, minHalfSpan: 0.205 * 2.55 },
      { id: "space-elevator", baseDist: 0.34 * 1.2, minHalfSpan: 0.145 },
      { id: "bunker-jupiter", baseDist: 0.44, minHalfSpan: 0.134 },
      { id: "earth", baseDist: 0.42, minHalfSpan: 0.068 }, // earth frame preset
    ];

    for (const c of cases) {
      const span = getSolarTargetHalfSpan(c.id, false);
      expect(span, `${c.id} half-span`).toBeGreaterThanOrEqual(c.minHalfSpan);

      const desktopDist = computePortraitCompensatedDistance(c.baseDist, span, 1440, 900, fovDeg);
      expect(desktopDist, `${c.id} desktop unchanged`).toBeCloseTo(c.baseDist, 6);

      const portraitDist = computePortraitCompensatedDistance(c.baseDist, span, 390, 844, fovDeg);
      const visibleHalfWidth = portraitDist * portraitTanHalfHFov;
      // Target fits strictly inside 80% of horizontal viewport width (zero clipping on either side)
      expect(visibleHalfWidth, `${c.id} portrait visible half-width`).toBeGreaterThan(span * 1.25);
    }
  });
});

function makeStubDomElement(): HTMLElement {
  return {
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
  } as unknown as HTMLElement;
}

describe("rock-steady adaptive camera tracking (zero centrifuge spin)", () => {
  it("anchors space-elevator tracking to Earth's inertial center while the elevator mesh visibly rotates", async () => {
    const prevStore = useObservatoryStore.getState();
    const ctx = makeStubContext(1280, 720);
    const flyCalls: { pos: THREE.Vector3; id: string; dist: number }[] = [];
    ctx.flyToSolarTarget = (worldPos, bodyId, offsetDist) => {
      flyCalls.push({ pos: worldPos.clone(), id: bodyId, dist: offsetDist });
    };
    const scene = new SolarSystemScene(ctx);
    const crisisYear = SOLAR_ERA_DEFAULT_YEARS["crisis-deterrence"];
    try {
      useObservatoryStore.setState({
        act: "red-coast",
        solarEra: "crisis-deterrence",
        solarYears: crisisYear,
        solarYearsRev: prevStore.solarYearsRev + 1,
        solarPlaying: true,
        solarSpeed: 12,
        selectedSolarBody: "space-elevator",
        solarPhysicalScale: false,
        solarFramePreset: null,
        testMode: true,
      });
      const state = useObservatoryStore.getState();
      scene.onEnter(ctx, state);
      const loading = (scene as unknown as { erasLoading: Promise<void> | null }).erasLoading;
      if (loading) await loading;

      const targets = (scene as unknown as { targets: Map<string, TargetEntry> }).targets;
      const elevatorEntry = targets.get("space-elevator");
      expect(elevatorEntry).toBeDefined();
      expect(elevatorEntry!.trackAnchor).toBeDefined();
      expect(elevatorEntry!.trackAnchor).not.toBe(elevatorEntry!.object);
      expect(elevatorEntry!.flyDist(false)).toBeCloseTo(0.34, 4);
      expect(elevatorEntry!.flyDist(true)).toBeCloseTo(0.022, 4);

      const trackedPos = new THREE.Vector3();
      const earthPos = new THREE.Vector3();
      const armWorld = new THREE.Vector3();
      const prevRel = new THREE.Vector3();
      const curRel = new THREE.Vector3();
      let maxTrackErr = 0;
      let totalArmSweepRad = 0;

      for (let f = 0; f < 60; f++) {
        scene.update(1 / 60, f / 60, state, ctx, []);
        expect(scene.getTrackedTargetPosition("space-elevator", state, trackedPos)).toBe(true);
        expect(scene.getTrackedTargetPosition("earth", state, earthPos)).toBe(true);
        maxTrackErr = Math.max(maxTrackErr, trackedPos.distanceTo(earthPos));

        elevatorEntry!.object.updateWorldMatrix(true, false);
        elevatorEntry!.object.getWorldPosition(armWorld);
        curRel.subVectors(armWorld, earthPos).normalize();
        if (f > 0) {
          totalArmSweepRad += Math.acos(THREE.MathUtils.clamp(prevRel.dot(curRel), -1, 1));
        }
        prevRel.copy(curRel);
      }

      // Camera target stays rock-steady on Earth's inertial center (< 1e-4) with zero spin oscillation
      expect(maxTrackErr).toBeLessThan(1e-4);
      // Meanwhile the elevator arm itself rotates vigorously around Earth
      expect(totalArmSweepRad).toBeGreaterThan(1.5);
      // Fly-to resolved to inertial center with clean overview framing
      const lastFly = flyCalls[flyCalls.length - 1];
      expect(lastFly?.id).toBe("space-elevator");
      expect(lastFly?.dist).toBeCloseTo(0.34, 4);
    } finally {
      scene.dispose(ctx);
      useObservatoryStore.setState({
        act: prevStore.act,
        solarEra: prevStore.solarEra,
        solarYears: prevStore.solarYears,
        solarYearsRev: prevStore.solarYearsRev,
        solarPlaying: prevStore.solarPlaying,
        solarSpeed: prevStore.solarSpeed,
        selectedSolarBody: prevStore.selectedSolarBody,
        solarPhysicalScale: prevStore.solarPhysicalScale,
        solarFramePreset: prevStore.solarFramePreset,
        testMode: prevStore.testMode,
      });
    }
  });

  it("anchors pluto-vault tracking to Pluto's inertial root with zero spin whip", async () => {
    const prevStore = useObservatoryStore.getState();
    const ctx = makeStubContext(1280, 720);
    const scene = new SolarSystemScene(ctx);
    const bunkerYear = SOLAR_ERA_DEFAULT_YEARS["bunker-era"];
    try {
      useObservatoryStore.setState({
        act: "red-coast",
        solarEra: "bunker-era",
        solarYears: bunkerYear,
        solarYearsRev: prevStore.solarYearsRev + 1,
        solarPlaying: true,
        solarSpeed: 12,
        selectedSolarBody: "pluto-vault",
        solarPhysicalScale: false,
        solarFramePreset: null,
        testMode: true,
      });
      const state = useObservatoryStore.getState();
      scene.onEnter(ctx, state);
      const loading = (scene as unknown as { erasLoading: Promise<void> | null }).erasLoading;
      if (loading) await loading;

      const targets = (scene as unknown as { targets: Map<string, TargetEntry> }).targets;
      const vaultEntry = targets.get("pluto-vault");
      expect(vaultEntry).toBeDefined();
      expect(vaultEntry!.trackAnchor).toBeDefined();
      expect(vaultEntry!.trackAnchor).not.toBe(vaultEntry!.object);
      expect(vaultEntry!.flyDist(false)).toBeCloseTo(0.18, 4);
      expect(vaultEntry!.flyDist(true)).toBeCloseTo(0.024, 4);

      const trackedPos = new THREE.Vector3();
      const plutoPos = new THREE.Vector3();
      const vaultWorld = new THREE.Vector3();
      const prevRel = new THREE.Vector3();
      const curRel = new THREE.Vector3();
      let maxTrackErr = 0;
      let totalVaultSweepRad = 0;

      for (let f = 0; f < 60; f++) {
        scene.update(1 / 60, f / 60, state, ctx, []);
        expect(scene.getTrackedTargetPosition("pluto-vault", state, trackedPos)).toBe(true);
        expect(scene.getTrackedTargetPosition("pluto", state, plutoPos)).toBe(true);
        maxTrackErr = Math.max(maxTrackErr, trackedPos.distanceTo(plutoPos));

        vaultEntry!.object.updateWorldMatrix(true, false);
        vaultEntry!.object.getWorldPosition(vaultWorld);
        curRel.subVectors(vaultWorld, plutoPos).normalize();
        if (f > 0) {
          totalVaultSweepRad += Math.acos(THREE.MathUtils.clamp(prevRel.dot(curRel), -1, 1));
        }
        prevRel.copy(curRel);
      }

      expect(maxTrackErr).toBeLessThan(1e-4);
      expect(totalVaultSweepRad).toBeGreaterThan(0.15);
    } finally {
      scene.dispose(ctx);
      useObservatoryStore.setState({
        act: prevStore.act,
        solarEra: prevStore.solarEra,
        solarYears: prevStore.solarYears,
        solarYearsRev: prevStore.solarYearsRev,
        solarPlaying: prevStore.solarPlaying,
        solarSpeed: prevStore.solarSpeed,
        selectedSolarBody: prevStore.selectedSolarBody,
        solarPhysicalScale: prevStore.solarPhysicalScale,
        solarFramePreset: prevStore.solarFramePreset,
        testMode: prevStore.testMode,
      });
    }
  });

  it("adaptively moderates ISS angular rate when inspected while preserving full orbital speed otherwise", () => {
    const realOrbitals = JSON.parse(orbitalCatalogRaw) as OrbitalCatalog;
    const issOnlyOrbitals: OrbitalCatalog = {
      ...realOrbitals,
      stations: realOrbitals.stations.filter((st) => st.id === "iss"),
      glonass: [],
      starlinkSample: [],
      deepSpace: [],
    };
    expect(issOnlyOrbitals.stations).toHaveLength(1);

    const measureIssSweep = (selectedSolarBody: string): number => {
      const ctx = makeStubContext(1280, 720);
      const root = new THREE.Group();
      const earthInertial = new THREE.Group();
      const earthRoot = new THREE.Group();
      earthRoot.position.set(1.5, 0, 0);
      earthInertial.position.copy(earthRoot.position);
      root.add(earthInertial, earthRoot);
      const targets = new Map<string, TargetEntry>();
      const ctrl = new SolarSatellitesController(root, earthInertial, ctx, targets);
      const baseYears = SOLAR_ERA_DEFAULT_YEARS["real-2026"];
      const state = {
        ...useObservatoryStore.getState(),
        solarEra: "real-2026" as const,
        solarYears: baseYears,
        solarPlaying: true,
        solarSpeed: 30,
        solarPhysicalScale: false,
        selectedSolarBody,
        orbitals: issOnlyOrbitals,
        customOrbitals: [],
        spacecraft: [],
      } as ObservatoryState;

      // Initial placement frame (dt = 0)
      ctrl.update(0, baseYears, false, false, true, earthRoot, 0.068, state);
      const issMesh = ctrl.stationMeshes.get("iss")!;
      expect(issMesh).toBeDefined();

      const prevDir = issMesh.position.clone().normalize();
      const curDir = new THREE.Vector3();
      let totalRad = 0;
      for (let f = 0; f < 60; f++) {
        ctrl.update(1 / 60, baseYears, false, false, false, earthRoot, 0.068, state);
        curDir.copy(issMesh.position).normalize();
        totalRad += Math.acos(THREE.MathUtils.clamp(prevDir.dot(curDir), -1, 1));
        prevDir.copy(curDir);
      }
      return totalRad;
    };

    const inspectedSweepRadPerSec = measureIssSweep("iss");
    const uninspectedSweepRadPerSec = measureIssSweep("earth");

    // Serene inspection glide (<= 0.12 rad/s theoretical, bounded strictly < 0.18 rad/s)
    expect(inspectedSweepRadPerSec).toBeGreaterThan(0.05);
    expect(inspectedSweepRadPerSec).toBeLessThan(0.18);
    // Uninspected Earth overview keeps normal fast orbital flow (~5.95 rad/s at solarSpeed=30)
    expect(uninspectedSweepRadPerSec).toBeGreaterThan(2.5);
  });

  it("keeps ObservatoryCameraRig finite and rock-steady across continuous follow and discontinuous jumps", () => {
    const camera = new THREE.PerspectiveCamera(44, 1280 / 720, 0.01, 1400);
    const rig = new ObservatoryCameraRig(camera, makeStubDomElement());
    const state = { ...useObservatoryStore.getState(), testMode: true } as ObservatoryState;
    const trackedPos = new THREE.Vector3(2.0, 0, 0);
    const mockScene = {
      actId: "red-coast",
      group: new THREE.Group(),
      camera: getActCameraPreset("red-coast"),
      getEnvironment: () => SCENE_PROFILES_V1.acts["red-coast"].environment,
      update: () => undefined,
      dispose: () => undefined,
      getTrackedTargetPosition: (_id: string, _st: ObservatoryState, out: THREE.Vector3) => {
        out.copy(trackedPos);
        return true;
      },
    } as unknown as ISceneController;

    try {
      rig.setLimits(0.035, 260, 0.015);
      rig.flyToSolarTarget(trackedPos, "earth", 0.5, "default");
      rig.snapPendingTransition(mockScene, state);

      const initialOffset = camera.position.clone().sub(rig.controls.target);
      expect(initialOffset.length()).toBeCloseTo(0.5, 4);

      // 1. Normal continuous orbital follow (0.05 units/frame for 12 frames)
      for (let i = 0; i < 12; i++) {
        trackedPos.x += 0.05;
        trackedPos.z += 0.02;
        rig.update(1 / 60, mockScene, state);
      }
      expect(rig.controls.target.distanceTo(trackedPos)).toBeLessThan(1e-3);
      expect(camera.position.clone().sub(rig.controls.target).distanceTo(initialOffset)).toBeLessThan(1e-3);

      // 2. Discontinuous multi-AU teleport jump (+50 units in a single frame) in steady follow:
      // cleanly re-anchors with exact viewing offset preserved (zero empty-void & zero damping fling)
      trackedPos.x += 50;
      rig.update(1 / 60, mockScene, state);
      expect(Number.isFinite(camera.position.x)).toBe(true);
      expect(Number.isFinite(camera.position.y)).toBe(true);
      expect(Number.isFinite(camera.position.z)).toBe(true);
      expect(rig.controls.target.distanceTo(trackedPos)).toBeLessThan(1e-3);
      expect(camera.position.clone().sub(rig.controls.target).distanceTo(initialOffset)).toBeLessThan(1e-3);

      // Subsequent normal continuous motion resumes smoothly after resyncing lastTrackedPos
      const postResyncCam = camera.position.clone();
      trackedPos.x += 0.04;
      rig.update(1 / 60, mockScene, state);
      expect(camera.position.x - postResyncCam.x).toBeCloseTo(0.04, 3);

      // 3. Discontinuous jump during an active fly-to transition does NOT apply raw teleport delta
      // to camera.position — it resyncs lastTrackedPos and converges smoothly toward the new target
      rig.flyToSolarTarget(trackedPos, "earth", 0.5, "default");
      const preTransitionJumpCam = camera.position.clone();
      trackedPos.set(-40, 0, 25);
      rig.update(1 / 60, mockScene, state);
      expect(Number.isFinite(camera.position.x)).toBe(true);
      expect(Number.isFinite(camera.position.y)).toBe(true);
      expect(Number.isFinite(camera.position.z)).toBe(true);
      // Must NOT have been teleport-flung by the raw ~90-unit delta in 1 frame
      expect(camera.position.distanceTo(preTransitionJumpCam)).toBeLessThan(20);
      // Converges cleanly to new trackedPos over transition frames
      for (let i = 0; i < 90; i++) {
        rig.update(1 / 30, mockScene, state);
      }
      expect(rig.controls.target.distanceTo(trackedPos)).toBeLessThan(0.05);
      expect(camera.position.distanceTo(rig.controls.target)).toBeCloseTo(0.5, 2);

      // 4. Non-finite tracked coordinates are safely ignored without corrupting camera state
      const lastFiniteCam = camera.position.clone();
      trackedPos.set(Number.NaN, Number.POSITIVE_INFINITY, 0);
      rig.update(1 / 60, mockScene, state);
      expect(Number.isFinite(camera.position.x)).toBe(true);
      expect(camera.position.distanceTo(lastFiniteCam)).toBeLessThan(1e-3);
    } finally {
      rig.dispose();
    }
  });
});
