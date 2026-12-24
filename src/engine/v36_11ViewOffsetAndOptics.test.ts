import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { applyDrawerViewOffset, computeDrawerViewOffsetX } from "./ObservatoryEngine";
import { getSolarPortraitFraming } from "./scenes/SolarSystemScene";
import stereoSource from "../ui/components/StereoXRPopover.tsx?raw";

function projectOrigin(offsetX: number): { x: number; hasViewOffset: boolean } {
  const camera = new THREE.PerspectiveCamera(50, 1280 / 800, 0.1, 100);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  applyDrawerViewOffset(camera, 1280, 800, offsetX, 0);
  camera.updateProjectionMatrix();
  return {
    x: new THREE.Vector3(0, 0, 0).project(camera).x * 640 + 640,
    hasViewOffset: Boolean(camera.view?.enabled),
  };
}

describe("v36.11 optical recentering and solar optics", () => {
  it("moves the origin left for either right-hand drawer and clears offset with both closed", () => {
    const consoleOffset = computeDrawerViewOffsetX(1280, {
      presentationMode: false,
      hudCollapsed: false,
      tomokoOpen: false,
      stereoMode: "off",
    });
    const tomokoOffset = computeDrawerViewOffsetX(1280, {
      presentationMode: false,
      hudCollapsed: true,
      tomokoOpen: true,
      stereoMode: "off",
    });
    const closedOffset = computeDrawerViewOffsetX(1280, {
      presentationMode: false,
      hudCollapsed: true,
      tomokoOpen: false,
      stereoMode: "off",
    });

    const consoleProj = projectOrigin(consoleOffset);
    const tomokoProj = projectOrigin(tomokoOffset);
    const closedProj = projectOrigin(closedOffset);

    expect(consoleProj.hasViewOffset).toBe(true);
    expect(consoleProj.x).toBeLessThan(640 - 60);
    expect(tomokoProj.hasViewOffset).toBe(true);
    expect(tomokoProj.x).toBeLessThan(640 - 60);
    expect(closedProj.hasViewOffset).toBe(false);
    expect(Math.abs(closedProj.x - 640)).toBeLessThan(1);
  });

  it("uses the unambiguous Box stereo control and keeps the mobile portrait finite", () => {
    expect(stereoSource).toMatch(/import\s*\{\s*Box,\s*Compass\s*\}/);
    expect(stereoSource).not.toMatch(/\bGlasses\b/);

    const framing = getSolarPortraitFraming(360, 780);
    expect(framing).not.toBeNull();
    expect(framing?.distanceScale).toBeGreaterThanOrEqual(1.14);
    expect(Number.isFinite(framing?.targetOffsetY)).toBe(true);

    const camera = new THREE.PerspectiveCamera(50, 360 / 780, 0.1, 100);
    camera.position.set(0, 0, 10 * (framing?.distanceScale ?? 1));
    camera.lookAt(0, framing?.targetOffsetY ?? 0, 0);
    camera.updateProjectionMatrix();
    const uranus = new THREE.Vector3(1.55, 0, 0).project(camera);
    const x = uranus.x * 180 + 180;
    expect(Number.isFinite(x)).toBe(true);
    expect(x).toBeGreaterThan(24);
    expect(x).toBeLessThan(336);
  });
});
