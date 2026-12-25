import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { getActCameraPreset, SCENE_PROFILES_V1 } from "../data/sceneProfiles";
import { getSolarPortraitFraming } from "./scenes/SolarSystemScene";
import { applyDrawerViewOffset, computeDrawerViewOffsetX } from "./ObservatoryEngine";
import { computeDrawerLabelExclusion } from "../ui/labelOverlay";
import { formatSolarEraHeader } from "../ui/acts/RedCoastControls";
import { SOLAR_ERA_DEFAULT_YEARS } from "../domain/constants";
import { SAGA_ATLAS_STARS, SAGA_SCALE_RINGS } from "../ui/SagaMapOverlay";

describe("cinematography and framing", () => {
  it("keeps the Act 01 camera in the low-oblique orbital hero range", () => {
    const cam = getActCameraPreset("red-coast"); const env = SCENE_PROFILES_V1.acts["red-coast"].environment;
    const dx = cam.pos[0] - cam.target[0], dy = cam.pos[1] - cam.target[1], dz = cam.pos[2] - cam.target[2];
    const elev = Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI;
    expect(elev).toBeGreaterThanOrEqual(6); expect(elev).toBeLessThanOrEqual(24); expect(Math.abs(cam.pos[0])).toBeGreaterThanOrEqual(1.2); expect(cam.target[1]).toBeLessThan(0); expect(env.bloomStrength ?? 0).toBeGreaterThanOrEqual(0.2); expect(env.showMilkyWay).toBe(true);
    expect(cam.pos[1]).toBeGreaterThanOrEqual(0.30); expect(cam.fov).toBeLessThanOrEqual(40); expect(elev).toBeGreaterThanOrEqual(16); expect(elev).toBeLessThanOrEqual(24);
  });
  it("keeps Earth at the intended close quarter-phase hero distance", () => {
    const cam = getActCameraPreset("red-coast"); const ex = 0.614, ey = 0, ez = -4.168; const sunLen = Math.hypot(ex, ey, ez); const sx = -ex / sunLen, sy = -ey / sunLen, sz = -ez / sunLen; const cx = cam.pos[0] - ex, cy = cam.pos[1] - ey, cz = cam.pos[2] - ez; const camLen = Math.hypot(cx, cy, cz); const dot = (sx * cx + sy * cy + sz * cz) / camLen; const sunlit = (1 + dot) * 50;
    expect(sunlit).toBeGreaterThanOrEqual(55); expect(sunlit).toBeLessThanOrEqual(75); expect(camLen).toBeGreaterThan(0.65); expect(camLen).toBeLessThan(1.25);
    const dEarth = Math.hypot(cam.pos[0] - ex, cam.pos[1], cam.pos[2] - ez); expect(dEarth).toBeGreaterThan(0.5); expect(dEarth).toBeLessThan(1.4);
  });
  it("keeps atlas stars and scale rings bounded and ordered", () => { expect(SAGA_ATLAS_STARS.length).toBeGreaterThanOrEqual(20); for (const s of SAGA_ATLAS_STARS) { expect(s.x).toBeGreaterThan(0); expect(s.x).toBeLessThan(560); expect(s.y).toBeGreaterThan(0); expect(s.y).toBeLessThan(340); expect(s.o).toBeGreaterThan(0); expect(s.o).toBeLessThanOrEqual(1); } for (let i = 1; i < SAGA_SCALE_RINGS.length; i++) { expect(SAGA_SCALE_RINGS[i].r).toBeGreaterThan(SAGA_SCALE_RINGS[i - 1].r); expect(SAGA_SCALE_RINGS[i].label.trim().length).toBeGreaterThan(1); } });
  it("re-centers the optical origin for open drawers and preserves portrait bounds", () => {
    const project = (offset: number) => { const camera = new THREE.PerspectiveCamera(50, 1280 / 800, 0.1, 100); camera.position.set(0, 0, 10); camera.lookAt(0, 0, 0); applyDrawerViewOffset(camera, 1280, 800, offset, 0); camera.updateProjectionMatrix(); return { x: new THREE.Vector3(0, 0, 0).project(camera).x * 640 + 640, enabled: Boolean(camera.view?.enabled) }; };
    const consoleView = project(computeDrawerViewOffsetX(1280, { presentationMode: false, hudCollapsed: false, tomokoOpen: false, stereoMode: "off" })); const closed = project(computeDrawerViewOffsetX(1280, { presentationMode: false, hudCollapsed: true, tomokoOpen: false, stereoMode: "off" })); expect(consoleView.enabled).toBe(true); expect(consoleView.x).toBeLessThan(580); expect(closed.enabled).toBe(false); expect(Math.abs(closed.x - 640)).toBeLessThan(1); const tomoko = project(computeDrawerViewOffsetX(1280, { presentationMode: false, hudCollapsed: true, tomokoOpen: true, stereoMode: "off" })); expect(tomoko.enabled).toBe(true); expect(tomoko.x).toBeLessThan(580);
    const framing = getSolarPortraitFraming(360, 780); expect(framing).not.toBeNull(); expect(framing?.targetOffsetY).toBeLessThanOrEqual(-0.5); expect(framing?.distanceScale).toBeGreaterThanOrEqual(1.25); expect(getSolarPortraitFraming(1280, 800)).toBeNull();
  });
  it("keeps drawer label exclusion and reference epoch labels precise", () => { expect(computeDrawerLabelExclusion(1280, { left: 912, right: 1268 }, null)).toEqual({ inspectorRight: 0, tomokoLeft: 884 }); expect(computeDrawerLabelExclusion(1280, null, null)).toEqual({ inspectorRight: 0, tomokoLeft: 1280 }); expect(computeDrawerLabelExclusion(1280, { left: 12, right: 368 }, null)).toEqual({ inspectorRight: 396, tomokoLeft: 1280 }); const base = SOLAR_ERA_DEFAULT_YEARS["real-2026"]; expect(formatSolarEraHeader(base, "real-2026", "en").eraBadge).toBe("Ref · JPL / NORAD · 2026-12-14"); expect(formatSolarEraHeader(base, "real-2026", "ru").eraBadge).toBe("Опорная · JPL / NORAD · 2026-12-14"); });
});
