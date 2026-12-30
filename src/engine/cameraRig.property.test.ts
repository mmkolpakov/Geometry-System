import * as THREE from "three";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { computeSafeNearFar, shiftToCameraOrigin } from "../domain/floatingOrigin";
import { computeCloseupBlend } from "../domain/opticalScale";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import { computeSolarFlyDirection, ObservatoryCameraRig } from "./cameraRig";
import { applyDrawerViewOffset, computeDrawerViewOffsetX } from "./enginePost";
import {
  computeEarthHeroPortraitDistance,
  computePortraitCompensatedDistance,
  computeTrackedTerminatorOffset,
  getSolarPortraitFraming,
} from "./scenes/solar/solarPortraitFraming";
import type { CameraPreset, ISceneController } from "./types";

const PBT_RUNS = 250;
const PBT_SEED = 20261230;

const finiteCoord = (min = -1e4, max = 1e4) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const positiveDouble = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

function makeStubDomElement(width = 1280, height = 720): HTMLElement {
  return {
    clientWidth: width,
    clientHeight: height,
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
      width,
      height,
      right: width,
      bottom: height,
    }),
  } as unknown as HTMLElement;
}

function makeStubScene(trackedPos?: () => THREE.Vector3): ISceneController {
  return {
    actId: "red-coast",
    group: new THREE.Group(),
    camera: {
      pos: [0, 8, 16],
      target: [0, 0, 0],
      fov: 44,
      near: 0.05,
      far: 1400,
    },
    update: () => undefined,
    dispose: () => undefined,
    ...(trackedPos
      ? {
          getTrackedTargetPosition: (_id: string, _state: ObservatoryState, out: THREE.Vector3) => {
            out.copy(trackedPos());
            return true;
          },
        }
      : {}),
  };
}

function isFiniteVec3(v: THREE.Vector3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

describe("PBT: camera direction, terminator offset & floating origin invariants", () => {
  it("computeSolarFlyDirection always produces finite unit vectors with radial scale invariance and correct hemisphere bias", () => {
    const out = new THREE.Vector3();
    const outScaled = new THREE.Vector3();
    fc.assert(
      fc.property(
        finiteCoord(-500, 500),
        finiteCoord(-500, 500),
        finiteCoord(-500, 500),
        fc.constantFrom<"default" | "pluto" | "bunker">("default", "pluto", "bunker"),
        positiveDouble(0.2, 50),
        (x, y, z, bias, k) => {
          const pos = new THREE.Vector3(x, y, z);
          computeSolarFlyDirection(pos, bias, out);
          expect(isFiniteVec3(out)).toBe(true);
          expect(Math.abs(out.length() - 1)).toBeLessThan(1e-6);

          // Radial scale invariance away from origin singularity threshold (lengthSq >= 0.01)
          const r = pos.length();
          if (r >= 0.2 && r * k >= 0.2) {
            const scaledPos = pos.clone().multiplyScalar(k);
            computeSolarFlyDirection(scaledPos, bias, outScaled);
            expect(out.distanceTo(outScaled)).toBeLessThan(1e-6);
          }

          // Hemisphere geometry for ecliptic-like targets (|y| <= 0.25 * r)
          if (r >= 0.2 && Math.abs(y) <= 0.25 * r) {
            const sunDir = pos.clone().negate().normalize();
            const dotSun = out.dot(sunDir);
            expect(out.y).toBeGreaterThan(0);
            if (bias === "bunker") {
              expect(dotSun).toBeLessThan(0);
            } else {
              expect(dotSun).toBeGreaterThan(0);
            }
          }
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("computeTrackedTerminatorOffset preserves exact distance, translation invariance, and sunlit hemisphere", () => {
    const out1 = new THREE.Vector3();
    const out2 = new THREE.Vector3();
    fc.assert(
      fc.property(
        finiteCoord(-200, 200),
        finiteCoord(-200, 200),
        finiteCoord(-200, 200),
        finiteCoord(-200, 200),
        finiteCoord(-200, 200),
        finiteCoord(-200, 200),
        positiveDouble(0.01, 100),
        finiteCoord(-100, 100),
        finiteCoord(-100, 100),
        finiteCoord(-100, 100),
        (sx, sy, sz, px, py, pz, dist, tx, ty, tz) => {
          const star = new THREE.Vector3(sx, sy, sz);
          const planet = new THREE.Vector3(px, py, pz);
          const sep = star.distanceTo(planet);
          const ok = computeTrackedTerminatorOffset(star, planet, dist, out1);
          if (sep <= 1e-4) {
            expect(ok).toBe(false);
            return;
          }
          expect(ok).toBe(true);
          expect(isFiniteVec3(out1)).toBe(true);
          expect(Math.abs(out1.length() - dist)).toBeLessThan(Math.max(1e-6, dist * 1e-6));

          // Translation invariance
          const shift = new THREE.Vector3(tx, ty, tz);
          const ok2 = computeTrackedTerminatorOffset(
            star.clone().add(shift),
            planet.clone().add(shift),
            dist,
            out2,
          );
          expect(ok2).toBe(true);
          expect(out1.distanceTo(out2)).toBeLessThan(Math.max(1e-5, dist * 1e-5));

          // Ecliptic sunlit hemisphere: if star and planet share Y, camera sits strictly on sunward side
          if (Math.abs(sy - py) < 1e-6 && sep > 0.05) {
            const toStar = star.clone().sub(planet).normalize();
            expect(out1.dot(toStar)).toBeGreaterThan(0);
            expect(out1.y).toBeGreaterThan(0);
          }
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("shiftToCameraOrigin is translation-invariant, zero-identity, distance-preserving, and reversible at macro astronomical scale", () => {
    fc.assert(
      fc.property(
        finiteCoord(-1e13, 1e13),
        finiteCoord(-1e13, 1e13),
        finiteCoord(-1e13, 1e13),
        finiteCoord(-500, 500),
        finiteCoord(-500, 500),
        finiteCoord(-500, 500),
        finiteCoord(-1e6, 1e6),
        finiteCoord(-1e6, 1e6),
        finiteCoord(-1e6, 1e6),
        positiveDouble(1e-3, 1e3),
        (ox, oy, oz, dx, dy, dz, sx, sy, sz, scale) => {
          const origin: [number, number, number] = [ox, oy, oz];
          const world: [number, number, number] = [ox + dx, oy + dy, oz + dz];

          // Zero-origin identity
          expect(shiftToCameraOrigin(origin, origin, scale)).toEqual([0, 0, 0]);

          const shifted = shiftToCameraOrigin(world, origin, scale);
          expect(shifted.every(Number.isFinite)).toBe(true);

          // Exact distance preservation up to float64 rounding from adding dx to ox (~1e-16 * |ox|)
          const expectedDist = Math.hypot(world[0] - origin[0], world[1] - origin[1], world[2] - origin[2]) * scale;
          const actualDist = Math.hypot(shifted[0], shifted[1], shifted[2]);
          expect(Math.abs(actualDist - expectedDist)).toBeLessThanOrEqual(
            Math.max(1e-9, expectedDist * 1e-12),
          );

          // Reversibility
          const rec: [number, number, number] = [
            origin[0] + shifted[0] / scale,
            origin[1] + shifted[1] / scale,
            origin[2] + shifted[2] / scale,
          ];
          const tol = Math.max(1e-9, Math.max(Math.abs(ox), Math.abs(oy), Math.abs(oz)) * 1e-13);
          expect(Math.abs(rec[0] - world[0])).toBeLessThanOrEqual(tol);
          expect(Math.abs(rec[1] - world[1])).toBeLessThanOrEqual(tol);
          expect(Math.abs(rec[2] - world[2])).toBeLessThanOrEqual(tol);

          // Translation invariance (for moderate shifts so float64 doesn't saturate)
          const pSmall: [number, number, number] = [dx, dy, dz];
          const oSmall: [number, number, number] = [0, 0, 0];
          const t1 = shiftToCameraOrigin(pSmall, oSmall, scale);
          const t2 = shiftToCameraOrigin([dx + sx, dy + sy, dz + sz], [sx, sy, sz], scale);
          const tTol = Math.max(1e-7, (Math.abs(sx) + Math.abs(sy) + Math.abs(sz) + 1) * scale * 1e-12);
          expect(Math.abs(t1[0] - t2[0])).toBeLessThanOrEqual(tTol);
          expect(Math.abs(t1[1] - t2[1])).toBeLessThanOrEqual(tTol);
          expect(Math.abs(t1[2] - t2[2])).toBeLessThanOrEqual(tTol);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("computeSafeNearFar guarantees 0 < near < far, valid frustum bounds, monotonicity, and Lipschitz continuity", () => {
    fc.assert(
      fc.property(
        positiveDouble(1e-4, 5000),
        positiveDouble(1e-4, 5000),
        positiveDouble(1e-5, 2.0),
        positiveDouble(0.001, 50000),
        (d1, d2, baseNear, far) => {
          const lo = Math.min(d1, d2);
          const hi = Math.max(d1, d2);
          const rLo = computeSafeNearFar(lo, baseNear, far);
          const rHi = computeSafeNearFar(hi, baseNear, far);

          for (const [d, r] of [
            [lo, rLo],
            [hi, rHi],
          ] as const) {
            expect(Number.isFinite(r.near)).toBe(true);
            expect(Number.isFinite(r.far)).toBe(true);
            expect(r.near).toBeGreaterThan(0);
            expect(r.near).toBeLessThan(r.far);
            expect(r.far).toBeGreaterThanOrEqual(far);
            expect(r.far).toBeGreaterThanOrEqual(Math.max(0.001, d) * 4);
            expect(r.near).toBeLessThanOrEqual(0.8);
          }

          // Monotonicity & Lipschitz continuity in camDist (slope <= 0.006)
          expect(rHi.near).toBeGreaterThanOrEqual(rLo.near - 1e-12);
          expect(rHi.far).toBeGreaterThanOrEqual(rLo.far - 1e-12);
          expect(rHi.near - rLo.near).toBeLessThanOrEqual(0.006 * (hi - lo) + 1e-12);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("computeSafeNearFar never returns NaN/Infinity and preserves 0 < near < far even on non-finite inputs", () => {
    const maybeNonFinite = fc.oneof(
      fc.constant(Number.NaN),
      fc.constant(Number.POSITIVE_INFINITY),
      fc.constant(Number.NEGATIVE_INFINITY),
      positiveDouble(0.01, 2000),
    );
    fc.assert(
      fc.property(maybeNonFinite, maybeNonFinite, maybeNonFinite, (camDist, baseNear, far) => {
        const res = computeSafeNearFar(camDist, baseNear, far);
        expect(Number.isFinite(res.near)).toBe(true);
        expect(Number.isFinite(res.far)).toBe(true);
        expect(res.near).toBeGreaterThan(0);
        expect(res.near).toBeLessThan(res.far);
      }),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });
});

describe("PBT: ObservatoryCameraRig zoom, transitions, clamping, tracking & micro-pose reversibility", () => {
  it("distance zoomBy is strictly monotonic inside bounds, clamps to [minDistance, maxDistance], preserves ray direction, and never yields NaN", () => {
    fc.assert(
      fc.property(
        positiveDouble(0.05, 5),
        positiveDouble(10, 200),
        positiveDouble(0.1, 1.0),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.double({ min: 0.2, max: Math.PI - 0.2, noNaN: true }),
        fc.array(fc.constantFrom(-1, 1), { minLength: 1, maxLength: 24 }),
        (minDist, maxDist, startFrac, theta, phi, zoomOps) => {
          const dom = makeStubDomElement();
          const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.05, 1400);
          const rig = new ObservatoryCameraRig(camera, dom);
          const startDist = minDist + (maxDist - minDist) * startFrac;
          const startOffset = new THREE.Vector3().setFromSphericalCoords(startDist, phi, theta);
          const target = new THREE.Vector3(1.5, -0.4, 2.2);
          const preset: CameraPreset = {
            pos: [target.x + startOffset.x, target.y + startOffset.y, target.z + startOffset.z],
            target: [target.x, target.y, target.z],
            fov: 44,
            minDistance: minDist,
            maxDistance: maxDist,
            minPolarAngle: 0.05,
            maxPolarAngle: Math.PI - 0.05,
          };
          rig.applyPreset(preset, true);
          const initialDir = camera.position.clone().sub(rig.controls.target).normalize();

          let prevDist = camera.position.distanceTo(rig.controls.target);
          for (const delta of zoomOps) {
            rig.zoomBy(delta);
            rig.snapPendingTransition();
            expect(isFiniteVec3(camera.position)).toBe(true);
            expect(isFiniteVec3(rig.controls.target)).toBe(true);

            const curOffset = camera.position.clone().sub(rig.controls.target);
            const curDist = curOffset.length();
            expect(curDist).toBeGreaterThanOrEqual(minDist - 1e-5);
            expect(curDist).toBeLessThanOrEqual(maxDist + 1e-5);

            if (delta > 0) {
              expect(curDist).toBeLessThanOrEqual(prevDist + 1e-6);
              if (prevDist > minDist * 1.001) {
                expect(curDist).toBeLessThan(prevDist);
              }
            } else {
              expect(curDist).toBeGreaterThanOrEqual(prevDist - 1e-6);
              if (prevDist < maxDist * 0.999) {
                expect(curDist).toBeGreaterThan(prevDist);
              }
            }

            // Direction invariant: zoom only scales radius along viewing ray
            const curDir = curOffset.normalize();
            expect(curDir.dot(initialDir)).toBeGreaterThan(0.9999);
            prevDist = curDist;
          }

          rig.dispose();
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("FOV zoom mode enforces [minFov, maxFov] clamping, monotonicity, smooth non-overshooting convergence, and proportional rotateSpeed", () => {
    fc.assert(
      fc.property(
        positiveDouble(8, 25),
        positiveDouble(55, 100),
        fc.array(fc.constantFrom(-1, 1), { minLength: 1, maxLength: 18 }),
        positiveDouble(0.005, 0.05),
        (minFov, maxFov, ops, dt) => {
          const dom = makeStubDomElement();
          const prevWindow = (globalThis as { window?: unknown }).window;
          (globalThis as { window?: unknown }).window = {
            setTimeout: globalThis.setTimeout.bind(globalThis),
            clearTimeout: globalThis.clearTimeout.bind(globalThis),
          };
          const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.05, 1400);
          const rig = new ObservatoryCameraRig(camera, dom);
          try {
            const scene = makeStubScene();
            const baseFov = (minFov + maxFov) * 0.5;
            rig.applyPreset(
              {
                pos: [0, 1.5, 4],
                target: [0, 1.5, 0],
                fov: baseFov,
                minFov,
                maxFov,
                zoomMode: "fov",
                rotateSpeed: 0.9,
              },
              true,
            );

            const baseState = useObservatoryStore.getState();
            let prevFov = camera.fov;

            for (const op of ops) {
              rig.zoomBy(op);
              // Step multiple frames and verify smooth monotonic movement with no overshoot
              let prevStepFov = camera.fov;
              for (let k = 0; k < 6; k++) {
                const st = { ...baseState, surfaceFov: useObservatoryStore.getState().surfaceFov };
                rig.update(dt, scene, st);
                expect(Number.isFinite(camera.fov)).toBe(true);
                expect(camera.fov).toBeGreaterThanOrEqual(minFov - 0.15);
                expect(camera.fov).toBeLessThanOrEqual(maxFov + 0.15);
                if (op > 0) {
                  expect(camera.fov).toBeLessThanOrEqual(prevStepFov + 1e-6);
                } else {
                  expect(camera.fov).toBeGreaterThanOrEqual(prevStepFov - 1e-6);
                }
                // rotateSpeed scales proportionally to FOV
                const expectedRotate = 0.9 * (camera.fov / Math.max(10, baseFov));
                expect(Math.abs(rig.controls.rotateSpeed - expectedRotate)).toBeLessThan(1e-6);
                prevStepFov = camera.fov;
              }
              rig.snapPendingTransition();
              expect(camera.fov).toBeGreaterThanOrEqual(minFov - 0.15);
              expect(camera.fov).toBeLessThanOrEqual(maxFov + 0.15);
              if (op > 0) {
                expect(camera.fov).toBeLessThanOrEqual(prevFov + 1e-6);
              } else {
                expect(camera.fov).toBeGreaterThanOrEqual(prevFov - 1e-6);
              }
              prevFov = camera.fov;
            }
          } finally {
            rig.dispose();
            if (prevWindow === undefined) {
              delete (globalThis as { window?: unknown }).window;
            } else {
              (globalThis as { window?: unknown }).window = prevWindow;
            }
          }
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("spherical flyToPoint transitions converge monotonically without NaN, gimbal collapse, or center dive (including antipodal 180° flips)", () => {
    fc.assert(
      fc.property(
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.double({ min: 0.2, max: Math.PI - 0.2, noNaN: true }),
        positiveDouble(0.3, 40),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.double({ min: 0.2, max: Math.PI - 0.2, noNaN: true }),
        finiteCoord(-20, 20),
        finiteCoord(-20, 20),
        finiteCoord(-20, 20),
        positiveDouble(0.3, 40),
        fc.boolean(),
        (sTheta, sPhi, sDist, tTheta, tPhi, tx, ty, tz, tDist, forceAntipodal) => {
          const dom = makeStubDomElement();
          const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.05, 1400);
          const rig = new ObservatoryCameraRig(camera, dom);
          const scene = makeStubScene();
          const state = useObservatoryStore.getState();

          const startDir = new THREE.Vector3().setFromSphericalCoords(1, sPhi, sTheta);
          const endDir = forceAntipodal
            ? startDir.clone().negate()
            : new THREE.Vector3().setFromSphericalCoords(1, tPhi, tTheta);

          const startLook = new THREE.Vector3(0, 0, 0);
          const endLook = new THREE.Vector3(tx * 0.25, ty * 0.25, tz * 0.25);

          rig.applyPreset(
            {
              pos: [startDir.x * sDist, startDir.y * sDist, startDir.z * sDist],
              target: [startLook.x, startLook.y, startLook.z],
              minDistance: 0.2,
              maxDistance: 100,
              minPolarAngle: 0.05,
              maxPolarAngle: Math.PI - 0.05,
            },
            true,
          );

          rig.flyToPoint(endLook, tDist, endDir);
          const minR = Math.min(sDist, tDist);
          const maxR = Math.max(sDist, tDist);
          let prevLookErr = rig.controls.target.distanceTo(endLook);
          let prevDistErr = Math.abs(camera.position.distanceTo(rig.controls.target) - tDist);
          const dt = 1 / 60;
          const alpha = 1 - Math.exp(-dt * 6.5);

          for (let step = 0; step < 60; step++) {
            const beforePos = camera.position.clone();
            rig.update(dt, scene, state);
            expect(isFiniteVec3(camera.position)).toBe(true);
            expect(isFiniteVec3(rig.controls.target)).toBe(true);

            const curDist = camera.position.distanceTo(rig.controls.target);
            // Spherical radius interpolation never dives inside min(sDist, tDist) or overshoots max(sDist, tDist)
            expect(curDist).toBeGreaterThanOrEqual(minR - 1e-3);
            expect(curDist).toBeLessThanOrEqual(maxR + 1e-3);

            const lookErr = rig.controls.target.distanceTo(endLook);
            const distErr = Math.abs(curDist - tDist);
            expect(lookErr).toBeLessThanOrEqual(prevLookErr + 1e-5);
            expect(distErr).toBeLessThanOrEqual(prevDistErr + 1e-5);

            // Smoothness: per-frame displacement bounded by theoretical slerp + lerp arc bound
            const stepMove = camera.position.distanceTo(beforePos);
            const maxExpectedMove =
              (prevLookErr + maxR * Math.PI + Math.abs(sDist - tDist)) * alpha + Math.max(0.05, tDist * 0.02);
            expect(stepMove).toBeLessThanOrEqual(maxExpectedMove);

            prevLookErr = lookErr;
            prevDistErr = distErr;
          }

          // After snapping, exact arrival & constraints restored
          rig.snapPendingTransition();
          const expectedEndPos = endLook.clone().addScaledVector(endDir, tDist);
          expect(camera.position.distanceTo(expectedEndPos)).toBeLessThan(1e-4);
          expect(rig.controls.target.distanceTo(endLook)).toBeLessThan(1e-4);
          expect(rig.controls.minDistance).toBe(0.2);
          expect(rig.controls.maxDistance).toBe(100);

          rig.dispose();
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("co-moving tracked target preserves exact viewing offset under both smooth motion and discontinuous teleport jumps", () => {
    fc.assert(
      fc.property(
        finiteCoord(-20, 20),
        finiteCoord(-20, 20),
        finiteCoord(-20, 20),
        positiveDouble(0.5, 6.0),
        finiteCoord(-2, 2),
        finiteCoord(-2, 2),
        finiteCoord(-2, 2),
        finiteCoord(-100, 100),
        finiteCoord(-100, 100),
        finiteCoord(-100, 100),
        (x0, y0, z0, camDist, dx, dy, dz, jx, jy, jz) => {
          const dom = makeStubDomElement();
          const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.05, 1400);
          const rig = new ObservatoryCameraRig(camera, dom);
          const trackedPos = new THREE.Vector3(x0, y0, z0);
          const scene = makeStubScene(() => trackedPos);
          const state: ObservatoryState = {
            ...useObservatoryStore.getState(),
            act: "red-coast",
            solarPhysicalScale: true,
          };

          rig.applyPreset(
            { pos: [0, 5, 10], target: [0, 0, 0], minDistance: 0.2, maxDistance: 80 },
            true,
          );
          const initOffset = new THREE.Vector3(0.4, 0.3, 0.85).normalize().multiplyScalar(camDist);
          rig.trackSubject("earth", trackedPos, initOffset, 44, true);

          const savedOffset = camera.position.clone().sub(rig.controls.target);

          // 1. Smooth frame-to-frame target motion
          trackedPos.add(new THREE.Vector3(dx, dy, dz));
          rig.update(1 / 60, scene, state);
          expect(isFiniteVec3(camera.position)).toBe(true);
          expect(rig.controls.target.distanceTo(trackedPos)).toBeLessThan(1e-4);
          expect(camera.position.clone().sub(rig.controls.target).distanceTo(savedOffset)).toBeLessThan(1e-3);

          // 2. Large discontinuous teleport jump (e.g. epoch scrub / wraparound)
          trackedPos.add(new THREE.Vector3(jx + Math.sign(jx || 1) * 50, jy, jz));
          rig.update(1 / 60, scene, state);
          expect(isFiniteVec3(camera.position)).toBe(true);
          expect(rig.controls.target.distanceTo(trackedPos)).toBeLessThan(1e-4);
          expect(camera.position.clone().sub(rig.controls.target).distanceTo(savedOffset)).toBeLessThan(1e-3);

          rig.dispose();
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("nudgeOrbit always clamps polar angle and radius within active constraints and preserves radius on pure azimuth nudges", () => {
    fc.assert(
      fc.property(
        positiveDouble(0.2, 5),
        positiveDouble(10, 100),
        positiveDouble(0.05, 0.8),
        positiveDouble(1.8, Math.PI - 0.05),
        fc.array(
          fc.tuple(
            fc.double({ min: -20, max: 20, noNaN: true }),
            fc.double({ min: -10, max: 10, noNaN: true }),
          ),
          { minLength: 1, maxLength: 15 },
        ),
        (minDist, maxDist, minPolar, maxPolar, nudges) => {
          const dom = makeStubDomElement();
          const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.05, 1400);
          const rig = new ObservatoryCameraRig(camera, dom);
          const r0 = (minDist + maxDist) * 0.5;
          const phi0 = (minPolar + maxPolar) * 0.5;
          const initOff = new THREE.Vector3().setFromSphericalCoords(r0, phi0, 0.4);
          rig.applyPreset(
            {
              pos: [initOff.x, initOff.y, initOff.z],
              target: [0, 0, 0],
              minDistance: minDist,
              maxDistance: maxDist,
              minPolarAngle: minPolar,
              maxPolarAngle: maxPolar,
            },
            true,
          );

          const sph = new THREE.Spherical();
          for (const [dTheta, dPhi] of nudges) {
            rig.nudgeOrbit(dTheta, dPhi);
            expect(isFiniteVec3(camera.position)).toBe(true);
            sph.setFromVector3(camera.position.clone().sub(rig.controls.target));
            expect(sph.radius).toBeGreaterThanOrEqual(minDist - 1e-5);
            expect(sph.radius).toBeLessThanOrEqual(maxDist + 1e-5);
            expect(sph.phi).toBeGreaterThanOrEqual(minPolar - 1e-5);
            expect(sph.phi).toBeLessThanOrEqual(maxPolar + 1e-5);
          }

          // Pure azimuth nudge preserves both radius and phi
          const beforeSph = new THREE.Spherical().setFromVector3(
            camera.position.clone().sub(rig.controls.target),
          );
          rig.nudgeOrbit(0.37, 0);
          const afterSph = new THREE.Spherical().setFromVector3(
            camera.position.clone().sub(rig.controls.target),
          );
          expect(Math.abs(afterSph.radius - beforeSph.radius)).toBeLessThan(1e-5);
          expect(Math.abs(afterSph.phi - beforeSph.phi)).toBeLessThan(1e-5);

          rig.dispose();
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("pushCinemaMicroPose / popCinemaMicroPose is bit-for-bit reversible, amplitude-bounded, and suppressed in testMode or fov mode", () => {
    fc.assert(
      fc.property(
        finiteCoord(-50, 50),
        finiteCoord(-50, 50),
        finiteCoord(-50, 50),
        positiveDouble(0.2, 80),
        fc.array(positiveDouble(0.004, 0.08), { minLength: 3, maxLength: 20 }),
        (tx, ty, tz, dist, dts) => {
          const dom = makeStubDomElement();
          const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.05, 1400);
          const rig = new ObservatoryCameraRig(camera, dom);
          rig.applyPreset(
            {
              pos: [tx, ty + dist * 0.3, tz + dist * 0.95],
              target: [tx, ty, tz],
              zoomMode: "distance",
            },
            true,
          );

          const liveState: ObservatoryState = {
            ...useObservatoryStore.getState(),
            testMode: false,
          };
          const testModeState: ObservatoryState = {
            ...liveState,
            testMode: true,
          };

          const basePos = camera.position.clone();
          const baseQuat = camera.quaternion.clone();
          const camDist = basePos.distanceTo(rig.controls.target);

          // Suppressed under testMode
          expect(rig.pushCinemaMicroPose(0.016, testModeState)).toBe(false);
          expect(camera.position.equals(basePos)).toBe(true);

          // Multiple live push/pop frames: bounded offset while pushed, exact 0 drift after pop
          for (const dt of dts) {
            const pushed = rig.pushCinemaMicroPose(dt, liveState);
            if (pushed) {
              expect(isFiniteVec3(camera.position)).toBe(true);
              const displacement = camera.position.distanceTo(basePos);
              expect(displacement).toBeLessThanOrEqual(camDist * 0.018 + 1e-6);
              rig.popCinemaMicroPose();
            }
            expect(camera.position.x).toBe(basePos.x);
            expect(camera.position.y).toBe(basePos.y);
            expect(camera.position.z).toBe(basePos.z);
            expect(camera.quaternion.x).toBe(baseQuat.x);
            expect(camera.quaternion.y).toBe(baseQuat.y);
            expect(camera.quaternion.z).toBe(baseQuat.z);
            expect(camera.quaternion.w).toBe(baseQuat.w);
          }

          rig.dispose();
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });
});

describe("PBT: portrait framing & drawer view offset invariants", () => {
  it("computePortraitCompensatedDistance preserves landscape, never pulls closer, prevents horizontal clipping, and is monotonic", () => {
    fc.assert(
      fc.property(
        positiveDouble(0.05, 50),
        positiveDouble(0.001, 5),
        positiveDouble(240, 2560),
        positiveDouble(320, 1600),
        positiveDouble(15, 85),
        positiveDouble(0.25, 0.92),
        (baseDist, halfSpan, w, h, fovDeg, fillRatio) => {
          const dist = computePortraitCompensatedDistance(baseDist, halfSpan, w, h, fovDeg, fillRatio);
          expect(Number.isFinite(dist)).toBe(true);
          expect(dist).toBeGreaterThanOrEqual(baseDist - 1e-12);

          const aspect = w / h;
          if (aspect >= 0.95) {
            expect(dist).toBe(baseDist);
          } else {
            // Horizontal non-clipping guarantee
            const tanHalfVFov = Math.tan(THREE.MathUtils.degToRad(Math.max(10, fovDeg) * 0.5));
            const tanHalfHFov = tanHalfVFov * aspect;
            if (tanHalfHFov > 1e-5) {
              const occupiedRatio = halfSpan / (dist * tanHalfHFov);
              expect(occupiedRatio).toBeLessThanOrEqual(fillRatio + 1e-9);
            }
            // Monotonicity: larger target half-span never reduces required distance
            const distLargerSpan = computePortraitCompensatedDistance(
              baseDist,
              halfSpan * 1.5,
              w,
              h,
              fovDeg,
              fillRatio,
            );
            expect(distLargerSpan).toBeGreaterThanOrEqual(dist - 1e-12);

            // Monotonicity: narrower viewport never reduces required distance
            const distNarrower = computePortraitCompensatedDistance(
              baseDist,
              halfSpan,
              w * 0.85,
              h,
              fovDeg,
              fillRatio,
            );
            expect(distNarrower).toBeGreaterThanOrEqual(dist - 1e-12);
          }
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("getSolarPortraitFraming and computeEarthHeroPortraitDistance respect bounds and 14R closeup plateau", () => {
    fc.assert(
      fc.property(
        positiveDouble(280, 1920),
        positiveDouble(400, 1400),
        positiveDouble(0.01, 0.5),
        positiveDouble(25, 65),
        (w, h, earthR, fovDeg) => {
          const framing = getSolarPortraitFraming(w, h);
          const aspect = w / h;
          if (aspect >= 0.72) {
            expect(framing).toBeNull();
          } else {
            expect(framing).not.toBeNull();
            expect(framing!.distanceScale).toBeGreaterThanOrEqual(1.32);
            expect(framing!.distanceScale).toBeLessThanOrEqual(1.62);
            expect(framing!.targetOffsetY).toBeLessThan(0);

            const heroDist = computeEarthHeroPortraitDistance(
              earthR * 6.5,
              framing!.distanceScale,
              earthR * 0.12,
              earthR,
              w,
              h,
              fovDeg,
            );
            expect(Number.isFinite(heroDist)).toBe(true);
            expect(heroDist).toBeGreaterThan(0);
            expect(heroDist).toBeLessThanOrEqual(earthR * 13.0 + 1e-9);
            // Strictly inside close-up plateau (computeCloseupBlend === 1 within 14R)
            expect(computeCloseupBlend(heroDist, earthR, false, false)).toBe(1);
          }
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });

  it("computeDrawerViewOffsetX and applyDrawerViewOffset stay bounded, respect suppression gates, and reversibly clear view offset", () => {
    fc.assert(
      fc.property(
        positiveDouble(320, 3840),
        positiveDouble(480, 2160),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.constantFrom("off", "anaglyph", "sbs"),
        (w, h, presentationMode, hudCollapsed, tomokoOpen, stereoMode) => {
          const offsetX = computeDrawerViewOffsetX(w, {
            presentationMode,
            hudCollapsed,
            tomokoOpen,
            stereoMode,
          });
          expect(Number.isFinite(offsetX)).toBe(true);
          expect(offsetX).toBeGreaterThanOrEqual(0);
          expect(offsetX).toBeLessThanOrEqual(190);

          const drawerOpen = !hudCollapsed || tomokoOpen;
          if (presentationMode || !drawerOpen || stereoMode !== "off" || w < 768) {
            expect(offsetX).toBe(0);
          } else {
            expect(offsetX).toBeGreaterThan(0);
          }

          const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100);
          camera.position.set(0, 0, 10);
          camera.lookAt(0, 0, 0);
          camera.updateMatrixWorld();

          applyDrawerViewOffset(camera, w, h, offsetX, 0);
          camera.updateProjectionMatrix();
          const projected = new THREE.Vector3(0, 0, 0).project(camera);
          if (offsetX >= 0.4) {
            expect(camera.view?.enabled).toBe(true);
            // Positive X view-window offset shifts projected center left (NDC x < 0)
            expect(projected.x).toBeLessThan(0);
          } else {
            expect(Boolean(camera.view?.enabled)).toBe(false);
            expect(Math.abs(projected.x)).toBeLessThan(1e-6);
          }

          // Reversibility: applying 0 clears the offset cleanly
          applyDrawerViewOffset(camera, w, h, 0, 0);
          camera.updateProjectionMatrix();
          expect(Boolean(camera.view?.enabled)).toBe(false);
          expect(Math.abs(new THREE.Vector3(0, 0, 0).project(camera).x)).toBeLessThan(1e-6);
        },
      ),
      { numRuns: PBT_RUNS, seed: PBT_SEED },
    );
  });
});
