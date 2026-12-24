import * as THREE from "three";
import { describe, expect, it } from "vitest";
import helpPopoverSrc from "../ui/HelpPopover.tsx?raw";
import cinemaRecSrc from "../ui/lab/CinemaRecorderTab.tsx?raw";
import labModalSrc from "../ui/lab/ObservatoryLabModal.tsx?raw";
import starShareSrc from "../ui/lab/StarShareTab.tsx?raw";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import { ObservatoryCameraRig } from "./cameraRig";

function makeStubDomElement(): {
  el: HTMLElement;
  dispatch: (type: string, event: unknown) => void;
} {
  const listeners = new Map<string, Set<(e: unknown) => void>>();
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
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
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
  return {
    el: el as unknown as HTMLElement,
    dispatch: (type: string, event: unknown) => {
      for (const fn of listeners.get(type) ?? []) fn(event);
    },
  };
}

describe("v36.35 Living Cinema Camera Breathing, Pointer Parallax & Warm Gold Modals (Gates P6–P8)", () => {
  it("P6: pushCinemaMicroPose applies bounded living breathing/parallax and popCinemaMicroPose restores base pose with zero drift", () => {
    const { el, dispatch } = makeStubDomElement();
    const camera = new THREE.PerspectiveCamera(44, 1280 / 720, 0.1, 1400);
    const rig = new ObservatoryCameraRig(camera, el);

    rig.applyPreset({ pos: [0, 3, 10], target: [0, 0, 0], fov: 44 }, true);
    const basePos = camera.position.clone();
    const baseQuat = camera.quaternion.clone();
    const baseDist = basePos.distanceTo(rig.controls.target);

    const liveState: ObservatoryState = {
      ...useObservatoryStore.getState(),
      testMode: false,
    };

    // Simulate mouse pointer move toward upper-right quadrant
    dispatch("pointermove", { pointerType: "mouse", clientX: 1120, clientY: 140 });

    let maxDisp = 0;
    for (let i = 0; i < 60; i++) {
      const pushed = rig.pushCinemaMicroPose(0.05, liveState);
      expect(pushed).toBe(true);
      const disp = camera.position.distanceTo(basePos);
      maxDisp = Math.max(maxDisp, disp);
      // Bounded subtly to <= 1.8% of camera distance (never clips or induces motion sickness)
      expect(disp).toBeLessThanOrEqual(baseDist * 0.0181);
      rig.popCinemaMicroPose();
      // Bit-exact base pose restoration: zero cumulative drift across 60 frames
      expect(camera.position.equals(basePos)).toBe(true);
      expect(camera.quaternion.equals(baseQuat)).toBe(true);
    }
    expect(maxDisp).toBeGreaterThan(baseDist * 0.002);

    // Strictly & immediately suppressed (0-frame latency) in testMode and fov surface zoom mode
    const testState: ObservatoryState = { ...liveState, testMode: true };
    expect(rig.pushCinemaMicroPose(0.05, testState)).toBe(false);

    rig.applyPreset({ pos: [0, 1.5, 4], target: [0, 1.5, 0], fov: 56, zoomMode: "fov" }, true);
    expect(rig.pushCinemaMicroPose(0.05, liveState)).toBe(false);

    rig.dispose();
  });

  it("P7: HelpPopover and ObservatoryLabModal suite maintain Warm Obsidian & Champagne-Gold palette parity (0 legacy cyan accents)", () => {
    for (const src of [helpPopoverSrc, labModalSrc, cinemaRecSrc, starShareSrc]) {
      expect(src).not.toMatch(/\b(?:text|border|bg|ring)-cyan(?:-[a-z]+)?\b/);
    }
  });
});
