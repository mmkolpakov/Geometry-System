/**
 * Unified OrbitControls camera rig with transition-safe clamping bypass, tracked target follow,
 * distance fly-to framing, micro-dock zoom, and true optical telephoto FOV zoom for surface scenes.
 */

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { computeSafeNearFar } from "../domain/floatingOrigin";
import { useObservatoryStore, type ObservatoryState } from "../state/observatoryStore";
import type { CameraPreset, ISceneController } from "./types";

const SOLAR_LABEL_TARGETS = new Set(["earth", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"]);

export function resolvePickedLabelId(act: ObservatoryState["act"], labelId: string, state: ObservatoryState): string {
  return act === "red-coast" ? `solar-${state.selectedSolarBody}` : labelId;
}

export function activateSolarLabel(labelId: string, state: ObservatoryState, flyTo: (state: ObservatoryState) => void): string | null {
  if (state.act !== "red-coast" || !labelId.startsWith("solar-")) return null;
  const targetId = labelId.slice(6);
  if (!SOLAR_LABEL_TARGETS.has(targetId)) return null;
  state.patch({ selectedSolarBody: targetId, solarFramePreset: null });
  flyTo(useObservatoryStore.getState());
  return labelId;
}

export function keyboardCameraDelta(code: string): { theta: number; phi: number; zoom: number } | null {
  switch (code) {
    case "ArrowLeft": return { theta: -0.12, phi: 0, zoom: 0 };
    case "ArrowRight": return { theta: 0.12, phi: 0, zoom: 0 };
    case "ArrowUp": return { theta: 0, phi: -0.09, zoom: 0 };
    case "ArrowDown": return { theta: 0, phi: 0.09, zoom: 0 };
    case "Equal":
    case "NumpadAdd": return { theta: 0, phi: 0, zoom: 1 };
    case "Minus":
    case "NumpadSubtract": return { theta: 0, phi: 0, zoom: -1 };
    default: return null;
  }
}

/**
 * Computes the normalized camera offset direction for a Solar System target.
 * - `"bunker"`: positions the camera outward & to the side of anti-solar shadow cities looking
 *   inward across the O'Neill cylinders toward the host gas giant's sunlit crescent.
 * - `"pluto"` / `"default"`: 3/4 sunlit terminator angle relative to the Sun at the origin.
 */
export function computeSolarFlyDirection(
  worldPos: THREE.Vector3,
  bias: "bunker" | "pluto" | "default",
  out: THREE.Vector3,
  tmpSunDir = new THREE.Vector3(),
  tmpSide = new THREE.Vector3(),
  tmpUp = new THREE.Vector3(0, 1, 0),
): THREE.Vector3 {
  tmpSunDir.copy(worldPos).negate();
  if (tmpSunDir.lengthSq() < 0.01) tmpSunDir.set(0.4, 0.35, 0.85);
  tmpSunDir.normalize();

  tmpSide.set(-tmpSunDir.z, 0, tmpSunDir.x);
  if (tmpSide.lengthSq() < 1e-4) tmpSide.set(1, 0, 0);
  else tmpSide.normalize();

  if (bias === "bunker") {
    // Place camera outward and to screen-right of the sun-planet axis so the host gas giant
    // looms on the open left/center canvas (clear of the right-hand Inspector panel).
    out.copy(tmpSide).multiplyScalar(-0.74).addScaledVector(tmpUp, 0.28).addScaledVector(tmpSunDir, -0.60);
  } else if (bias === "pluto") {
    out.copy(tmpSunDir).multiplyScalar(0.65).addScaledVector(tmpSide, 0.55).addScaledVector(tmpUp, 0.45);
  } else {
    out.copy(tmpSunDir).multiplyScalar(0.55).addScaledVector(tmpSide, 0.58).addScaledVector(tmpUp, 0.45);
  }
  return out.normalize();
}

export class ObservatoryCameraRig {
  readonly controls: OrbitControls;

  private readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;

  private transitioningCamera = false;
  private flyToTrackedId: string | null = null;
  private readonly flyToOffsetDir = new THREE.Vector3(0.45, 0.35, 0.82).normalize();
  private flyToOffsetDist = 1.0;
  private readonly targetCamPos = new THREE.Vector3(0, 8.6, 15.8);
  private readonly targetCamLook = new THREE.Vector3(0, 0, 0);
  private readonly lastTrackedPos = new THREE.Vector3();
  private readonly trackedLookOffset = new THREE.Vector3();
  private hasLastTrackedPos = false;
  private readonly tmpDelta = new THREE.Vector3();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpVec2 = new THREE.Vector3();
  private readonly tmpNdc = new THREE.Vector2();
  private readonly tmpSide = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpFlyDir = new THREE.Vector3();
  private readonly tmpAxis = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpSpherical = new THREE.Spherical();

  private zoomMode: "distance" | "fov" = "distance";
  private baseFov = 44;
  private minFov = 14;
  private maxFov = 80;
  private targetFov = 44;
  private presetBaseNear = 0.1;
  private baseRotateSpeed = 0.85;
  private lastSyncedStoreFov = 58;

  private activeMinDist = 0.6;
  private activeMaxDist = 85;
  private activeMinPolar = 0.05;
  private activeMaxPolar = Math.PI * 0.96;
  private activeEnablePan = true;

  private pinchStartDist = 0;

  isTransitioning(): boolean {
    return this.transitioningCamera;
  }

  getTransitionTargetId(): string | null {
    return this.flyToTrackedId;
  }

  // Reversible cinema micro-parallax & breathing (zero OrbitControls drift)
  private userInteracting = false;
  private microPoseActive = false;
  private reducedMotionMql: MediaQueryList | null = null;
  private reducedMotion = false;
  private breathTime = 0;
  private microBlend = 0;
  private pointerTargetX = 0;
  private pointerTargetY = 0;
  private pointerSmoothX = 0;
  private pointerSmoothY = 0;
  private readonly savedBasePos = new THREE.Vector3();
  private readonly savedBaseQuat = new THREE.Quaternion();
  private readonly microForward = new THREE.Vector3();
  private readonly microRight = new THREE.Vector3();
  private readonly microUp = new THREE.Vector3();
  private readonly microOffset = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
    this.camera = camera;
    this.domElement = domElement;
    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.addEventListener("start", () => {
      this.userInteracting = true;
      this.transitioningCamera = false;
      this.applyActiveConstraints();
      const st = useObservatoryStore.getState();
      if (st.act === "red-coast" && st.solarFramePreset !== null) {
        st.patch({ solarFramePreset: null });
      }
    });
    this.controls.addEventListener("end", () => {
      this.userInteracting = false;
    });

    this.domElement.addEventListener("wheel", this.onWheel, { passive: false, capture: true });
    this.domElement.addEventListener("touchstart", this.onTouchStart, { passive: false, capture: true });
    this.domElement.addEventListener("touchmove", this.onTouchMove, { passive: false, capture: true });
    this.domElement.addEventListener("touchend", this.onTouchEnd, { passive: true });
    this.domElement.addEventListener("touchcancel", this.onTouchEnd, { passive: true });
    this.domElement.addEventListener("pointermove", this.onPointerMove, { passive: true });
    this.domElement.addEventListener("pointerleave", this.onPointerLeave, { passive: true });
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      this.reducedMotionMql = window.matchMedia("(prefers-reduced-motion: reduce)");
      this.reducedMotion = this.reducedMotionMql.matches;
      this.reducedMotionMql.addEventListener?.("change", this.onReducedMotionChange);
    }
  }

  private clearDampingInertia(): void {
    const prevDamp = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = prevDamp;
  }

  private beginTransition(): void {
    if (!this.transitioningCamera) {
      this.clearDampingInertia();
    }
    this.transitioningCamera = true;
    this.relaxConstraintsDuringTransition();
  }

  private applyActiveConstraints(): void {
    this.controls.enablePan = this.activeEnablePan;
    this.controls.enableZoom = this.zoomMode !== "fov";
    this.controls.minPolarAngle = this.activeMinPolar;
    this.controls.maxPolarAngle = this.activeMaxPolar;
    this.controls.minDistance = this.activeMinDist;
    this.controls.maxDistance = this.activeMaxDist;
  }

  private relaxConstraintsDuringTransition(): void {
    this.controls.enablePan = false;
    this.controls.enableZoom = false;
    this.controls.minPolarAngle = 0;
    this.controls.maxPolarAngle = Math.PI;
    this.controls.minDistance = 0.001;
    this.controls.maxDistance = 1200;
  }

  applyPreset(cam: CameraPreset, instant: boolean): void {
    if (this.fovSyncTimer !== null) {
      window.clearTimeout(this.fovSyncTimer);
      this.fovSyncTimer = null;
    }
    this.pinchStartDist = 0;
    this.controls.enableRotate = true;
    this.zoomMode = cam.zoomMode ?? "distance";
    this.baseFov = cam.fov ?? 44;
    this.minFov = cam.minFov ?? 14;
    this.maxFov = cam.maxFov ?? 80;
    this.baseRotateSpeed = cam.rotateSpeed ?? 0.9;
    this.targetFov = this.baseFov;
    this.presetBaseNear = cam.near ?? 0.1;

    if (this.zoomMode === "fov") {
      this.lastSyncedStoreFov = this.baseFov;
      useObservatoryStore.getState().patch({ surfaceFov: this.baseFov });
    }

    this.camera.near = this.presetBaseNear;
    this.camera.far = cam.far ?? 1400;
    if (instant) {
      this.camera.fov = this.baseFov;
    }
    this.camera.updateProjectionMatrix();

    this.activeEnablePan = cam.enablePan ?? true;
    this.activeMinPolar = cam.minPolarAngle ?? 0.05;
    this.activeMaxPolar = cam.maxPolarAngle ?? Math.PI * 0.96;
    this.activeMinDist = cam.minDistance ?? 0.6;
    this.activeMaxDist = cam.maxDistance ?? 85;
    this.controls.rotateSpeed = this.baseRotateSpeed;

    this.flyToTrackedId = null;
    this.hasLastTrackedPos = false;
    this.trackedLookOffset.set(0, 0, 0);
    this.targetCamPos.set(...cam.pos);
    this.targetCamLook.set(...cam.target);

    if (instant) {
      this.camera.position.copy(this.targetCamPos);
      this.controls.target.copy(this.targetCamLook);
      this.applyActiveConstraints();
      this.clearDampingInertia();
      this.transitioningCamera = false;
    } else {
      this.beginTransition();
    }
  }

  setLimits(minDistance: number, maxDistance: number, near?: number): void {
    this.activeMinDist = minDistance;
    this.activeMaxDist = maxDistance;
    if (!this.transitioningCamera) {
      this.controls.minDistance = minDistance;
      this.controls.maxDistance = maxDistance;
    }
    if (near !== undefined) {
      this.presetBaseNear = near;
      if (Math.abs(this.camera.near - near) > 1e-4) {
        this.camera.near = near;
        this.camera.updateProjectionMatrix();
      }
    }
  }

  flyToPoint(
    worldPos: THREE.Vector3,
    offsetDist: number,
    preferredDir?: THREE.Vector3,
  ): void {
    this.flyToTrackedId = null;
    this.hasLastTrackedPos = false;
    this.trackedLookOffset.set(0, 0, 0);
    this.targetCamLook.copy(worldPos);
    const dir = preferredDir
      ? this.tmpVec.copy(preferredDir)
      : this.tmpVec.copy(this.camera.position).sub(worldPos);
    if (dir.lengthSq() < 0.01) dir.set(0.4, 0.35, 0.85);
    dir.normalize().multiplyScalar(offsetDist);
    this.targetCamPos.copy(worldPos).add(dir);
    this.beginTransition();
  }

  flyToSolarTarget(
    worldPos: THREE.Vector3,
    bodyId: string,
    offsetDist: number,
    bias: "bunker" | "pluto" | "default" = "default",
  ): void {
    const dir = computeSolarFlyDirection(
      worldPos,
      bias,
      this.tmpFlyDir,
      this.tmpVec2,
      this.tmpSide,
      this.tmpUp,
    );

    this.flyToTrackedId = bodyId;
    this.flyToOffsetDir.copy(dir);
    this.flyToOffsetDist = offsetDist;
    this.lastTrackedPos.copy(worldPos);
    this.hasLastTrackedPos = true;
    this.trackedLookOffset.set(0, 0, 0);
    this.targetCamLook.copy(worldPos);
    this.targetCamPos.copy(worldPos).addScaledVector(dir, offsetDist);
    this.beginTransition();
  }

  getTrackedSubjectId(): string | null {
    return this.flyToTrackedId;
  }

  trackSubject(
    targetId: string,
    worldPos: THREE.Vector3,
    offset: THREE.Vector3,
    fov?: number,
    instant = false,
    lookOffset?: THREE.Vector3,
  ): void {
    const rawDist = offset.length();
    const safeDist = THREE.MathUtils.clamp(
      Number.isFinite(rawDist) && rawDist > 1e-4 ? rawDist : 2.2,
      this.activeMinDist,
      this.activeMaxDist,
    );
    if (Number.isFinite(rawDist) && rawDist > 1e-4) {
      this.flyToOffsetDir.copy(offset).divideScalar(rawDist);
    } else {
      this.flyToOffsetDir.set(-0.4, 0.16, 0.9).normalize();
    }
    this.flyToOffsetDist = safeDist;
    this.flyToTrackedId = targetId;
    this.lastTrackedPos.copy(worldPos);
    this.hasLastTrackedPos = true;
    if (lookOffset) this.trackedLookOffset.copy(lookOffset);
    else this.trackedLookOffset.set(0, 0, 0);
    this.targetCamLook.copy(worldPos).add(this.trackedLookOffset);
    this.targetCamPos
      .copy(this.targetCamLook)
      .addScaledVector(this.flyToOffsetDir, this.flyToOffsetDist);
    if (fov !== undefined && Number.isFinite(fov)) {
      this.baseFov = THREE.MathUtils.clamp(fov, this.minFov, this.maxFov);
      this.targetFov = this.baseFov;
      if (instant) {
        this.camera.fov = this.baseFov;
        this.camera.updateProjectionMatrix();
      }
    }
    if (instant) {
      this.camera.position.copy(this.targetCamPos);
      this.controls.target.copy(this.targetCamLook);
      this.camera.lookAt(this.controls.target);
      this.applyActiveConstraints();
      this.clearDampingInertia();
      this.transitioningCamera = false;
    } else {
      this.beginTransition();
    }
  }

  reframeTrackedDistance(offsetDist: number): void {
    this.flyToOffsetDist = THREE.MathUtils.clamp(
      offsetDist,
      this.activeMinDist,
      this.activeMaxDist,
    );
    if (this.hasLastTrackedPos) {
      this.targetCamLook.copy(this.lastTrackedPos).add(this.trackedLookOffset);
      this.targetCamPos
        .copy(this.targetCamLook)
        .addScaledVector(this.flyToOffsetDir, this.flyToOffsetDist);
      this.beginTransition();
    }
  }

  aimAtDirection(dir: THREE.Vector3, fov?: number, observerPos?: THREE.Vector3): void {
    const lookDir = this.tmpVec.copy(dir);
    if (lookDir.lengthSq() < 1e-6) lookDir.set(0, 0.25, -1);
    lookDir.normalize();
    const orbitRadius = Math.max(0.08, this.activeMinDist);
    if (observerPos) {
      this.targetCamPos.copy(observerPos);
      this.targetCamLook.copy(observerPos).addScaledVector(lookDir, orbitRadius);
    } else {
      this.targetCamLook.copy(this.controls.target);
      this.targetCamPos.copy(this.targetCamLook).addScaledVector(lookDir, -orbitRadius);
    }
    this.beginTransition();

    if (fov !== undefined && this.zoomMode === "fov") {
      this.setOpticalFov(fov, true);
    }
  }

  /** Zooms in (delta > 0) or out (delta < 0) via optical FOV or camera distance. */
  zoomBy(delta: number): void {
    const st = useObservatoryStore.getState();
    if (st.act === "red-coast" && st.solarFramePreset !== null) {
      st.patch({ solarFramePreset: null });
    }
    if (this.zoomMode === "fov") {
      const step = delta > 0 ? -9 : 9;
      this.setOpticalFov(this.targetFov + step, true);
      return;
    }
    const baseLook = this.transitioningCamera ? this.targetCamLook : this.controls.target;
    const basePos = this.transitioningCamera ? this.targetCamPos : this.camera.position;
    const offset = this.tmpVec.copy(basePos).sub(baseLook);
    let dist = offset.length();
    if (dist < 1e-4) {
      offset.set(0, 0, 1);
      dist = 1;
    }
    const factor = delta > 0 ? 0.72 : 1.38;
    const nextDist = THREE.MathUtils.clamp(
      dist * factor,
      this.activeMinDist,
      this.activeMaxDist,
    );
    offset.normalize().multiplyScalar(nextDist);
    this.targetCamLook.copy(baseLook);
    this.targetCamPos.copy(baseLook).add(offset);
    if (this.flyToTrackedId) {
      this.flyToOffsetDir.copy(offset).normalize();
      this.flyToOffsetDist = nextDist;
    }
    this.beginTransition();
  }

  private fovSyncTimer: number | null = null;
  private lastFovSyncMs = 0;

  private setOpticalFov(nextFov: number, syncStore: boolean): void {
    const clamped = Math.round(
      THREE.MathUtils.clamp(nextFov, this.minFov, this.maxFov) * 10,
    ) / 10;
    this.targetFov = clamped;
    if (syncStore && Math.abs(clamped - this.lastSyncedStoreFov) > 0.1) {
      const now = performance.now();
      if (now - this.lastFovSyncMs >= 60) {
        this.lastFovSyncMs = now;
        this.lastSyncedStoreFov = clamped;
        if (this.fovSyncTimer !== null) {
          window.clearTimeout(this.fovSyncTimer);
          this.fovSyncTimer = null;
        }
        useObservatoryStore.getState().patch({ surfaceFov: clamped });
      } else if (this.fovSyncTimer === null) {
        this.fovSyncTimer = window.setTimeout(() => {
          this.fovSyncTimer = null;
          this.lastFovSyncMs = performance.now();
          this.lastSyncedStoreFov = this.targetFov;
          useObservatoryStore.getState().patch({ surfaceFov: this.targetFov });
        }, 65);
      }
    }
  }

  private onWheel = (e: WheelEvent): void => {
    if (this.zoomMode !== "fov") return;
    e.preventDefault();
    e.stopPropagation();
    const dir = Math.sign(e.deltaY);
    if (dir === 0) return;
    const step = dir * Math.min(8, Math.max(2.2, Math.abs(e.deltaY) * 0.04));
    this.setOpticalFov(this.targetFov + step, true);
  };

  private onTouchStart = (e: TouchEvent): void => {
    if (this.zoomMode !== "fov") return;
    if (e.touches.length >= 2) {
      e.preventDefault();
      e.stopPropagation();
      this.controls.enableRotate = false;
      this.controls.enablePan = false;
      const a = e.touches[0];
      const b = e.touches[1];
      this.pinchStartDist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    }
  };

  private onTouchMove = (e: TouchEvent): void => {
    if (this.zoomMode !== "fov" || e.touches.length < 2 || this.pinchStartDist <= 1) return;
    e.preventDefault();
    e.stopPropagation();
    const a = e.touches[0];
    const b = e.touches[1];
    const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const ratio = this.pinchStartDist / Math.max(8, dist);
    this.pinchStartDist = dist;
    this.setOpticalFov(this.targetFov * Math.pow(ratio, 0.9), true);
  };

  private onTouchEnd = (e: TouchEvent): void => {
    if (e.touches.length < 2 && this.pinchStartDist > 0) {
      this.pinchStartDist = 0;
      this.controls.enableRotate = true;
      if (!this.transitioningCamera) {
        this.controls.enablePan = this.activeEnablePan;
      }
    }
  };

  update(
    camDt: number,
    active: ISceneController,
    state: ObservatoryState,
  ): void {
    let projDirty = false;
    if (this.zoomMode === "fov") {
      if (Math.abs(state.surfaceFov - this.lastSyncedStoreFov) > 0.15) {
        this.lastSyncedStoreFov = state.surfaceFov;
        this.targetFov = THREE.MathUtils.clamp(
          state.surfaceFov,
          this.minFov,
          this.maxFov,
        );
      }
      if (Math.abs(this.camera.fov - this.targetFov) > 0.04) {
        const fovAlpha = 1 - Math.exp(-camDt * 12);
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.targetFov, fovAlpha);
        projDirty = true;
      }
      this.controls.rotateSpeed =
        this.baseRotateSpeed * (this.camera.fov / Math.max(10, this.baseFov));
    } else if (Math.abs(this.camera.fov - this.baseFov) > 0.04) {
      const fovAlpha = 1 - Math.exp(-camDt * 8);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.baseFov, fovAlpha);
      projDirty = true;
    }

    if (this.transitioningCamera) {
      if (
        this.flyToTrackedId &&
        active.getTrackedTargetPosition?.(this.flyToTrackedId, state, this.tmpVec2) &&
        Number.isFinite(this.tmpVec2.x) &&
        Number.isFinite(this.tmpVec2.y) &&
        Number.isFinite(this.tmpVec2.z)
      ) {
        // Co-moving feed-forward: shift current camera & target by subject displacement
        // so exponential convergence reaches zero steady-state lag even on fast targets.
        // Guard against discontinuous teleport jumps (e.g. multi-AU epoch scrubs) so the
        // in-flight camera is never flung off-course; resync lastTrackedPos and converge cleanly.
        if (this.hasLastTrackedPos) {
          this.tmpDelta.copy(this.tmpVec2).sub(this.lastTrackedPos);
          const camDist = this.camera.position.distanceTo(this.controls.target);
          const deltaLen = this.tmpDelta.length();
          if (Number.isFinite(deltaLen) && deltaLen <= Math.max(8, camDist * 6)) {
            this.camera.position.add(this.tmpDelta);
            this.controls.target.add(this.tmpDelta);
          }
        }
        this.lastTrackedPos.copy(this.tmpVec2);
        this.hasLastTrackedPos = true;
        this.targetCamLook.copy(this.tmpVec2).add(this.trackedLookOffset);
        this.targetCamPos
          .copy(this.targetCamLook)
          .addScaledVector(this.flyToOffsetDir, this.flyToOffsetDist);
      }

      const alpha = 1 - Math.exp(-camDt * 6.5);
      // Interpolate target + spherical offset direction/radius to avoid chord gimbal collapse
      const curOff = this.tmpVec.copy(this.camera.position).sub(this.controls.target);
      const tgtOff = this.tmpVec2.copy(this.targetCamPos).sub(this.targetCamLook);
      const curDist = Math.max(1e-4, curOff.length());
      const tgtDist = Math.max(1e-4, tgtOff.length());
      const curDir = curOff.divideScalar(curDist);
      const tgtDir = tgtOff.divideScalar(tgtDist);

      // Smooth normalized slerp-like spherical interpolation on unit sphere
      const dotD = curDir.dot(tgtDir);
      let nextDir: THREE.Vector3;
      if (dotD > 0.9999) {
        nextDir = tgtDir;
      } else if (dotD < -0.9995) {
        if (Math.abs(curDir.y) > 0.9) this.tmpAxis.set(1, 0, 0);
        else this.tmpAxis.set(0, 1, 0);
        this.tmpQuat.setFromAxisAngle(this.tmpAxis, Math.PI * alpha);
        nextDir = curDir.applyQuaternion(this.tmpQuat).normalize();
      } else {
        const omega = Math.acos(THREE.MathUtils.clamp(dotD, -1, 1));
        const sinO = Math.sin(omega);
        const s0 = Math.sin((1 - alpha) * omega) / sinO;
        const s1 = Math.sin(alpha * omega) / sinO;
        nextDir = curDir.multiplyScalar(s0).addScaledVector(tgtDir, s1).normalize();
      }
      const nextDist = THREE.MathUtils.lerp(curDist, tgtDist, alpha);

      this.controls.target.lerp(this.targetCamLook, alpha);
      this.camera.position.copy(this.controls.target).addScaledVector(nextDir, nextDist);
      this.camera.lookAt(this.controls.target);

      const eps = Math.max(1e-4, tgtDist * 0.005);
      if (
        this.camera.position.distanceTo(this.targetCamPos) < eps &&
        this.controls.target.distanceTo(this.targetCamLook) < eps
      ) {
        this.camera.position.copy(this.targetCamPos);
        this.controls.target.copy(this.targetCamLook);
        this.transitioningCamera = false;
        this.applyActiveConstraints();
        this.clearDampingInertia();
      }
    } else {
      if (
        this.flyToTrackedId &&
        active.getTrackedTargetPosition?.(this.flyToTrackedId, state, this.tmpVec2) &&
        Number.isFinite(this.tmpVec2.x) &&
        Number.isFinite(this.tmpVec2.y) &&
        Number.isFinite(this.tmpVec2.z)
      ) {
        const currentCamDist = this.camera.position.distanceTo(this.controls.target);
        // Release planet co-moving orbit tracking once the user zooms out into system overview
        if (state.act === "red-coast" && !state.solarPhysicalScale && currentCamDist > 7.5) {
          this.flyToTrackedId = null;
          this.hasLastTrackedPos = false;
        } else if (this.hasLastTrackedPos) {
          this.tmpDelta.copy(this.tmpVec2).sub(this.lastTrackedPos);
          const camDist = currentCamDist;
          const deltaLen = this.tmpDelta.length();
          if (Number.isFinite(deltaLen) && deltaLen <= Math.max(8, camDist * 6)) {
            this.camera.position.add(this.tmpDelta);
            this.controls.target.add(this.tmpDelta);
          } else {
            // Discontinuous teleport (e.g. battle loop wraparound or multi-AU epoch wrap):
            // cleanly re-anchor target + camera preserving exact viewing offset and zeroing
            // OrbitControls damping inertia so the subject stays framed with zero fling/void.
            this.tmpVec.copy(this.camera.position).sub(this.controls.target);
            this.controls.target.copy(this.tmpVec2).add(this.trackedLookOffset);
            this.camera.position.copy(this.controls.target).add(this.tmpVec);
            this.camera.lookAt(this.controls.target);
            this.clearDampingInertia();
          }
        }
        if (this.flyToTrackedId) {
          this.lastTrackedPos.copy(this.tmpVec2);
          this.hasLastTrackedPos = true;
        }
      }
      this.controls.update();
    }

    // Dynamic near plane preserves crisp z-buffer depth at both micro zoom and solar overview
    const camDist = this.camera.position.distanceTo(this.controls.target);
    const { near: dynNear } = computeSafeNearFar(
      camDist,
      this.presetBaseNear,
      this.camera.far,
    );
    if (Math.abs(this.camera.near - dynNear) > Math.max(1e-4, this.camera.near * 0.15)) {
      this.camera.near = dynNear;
      projDirty = true;
    }
    if (projDirty) {
      this.camera.updateProjectionMatrix();
    }
  }

  nudgeOrbit(dThetaRad: number, dPhiRad = 0): void {
    this.transitioningCamera = false;
    this.flyToTrackedId = null;
    this.hasLastTrackedPos = false;
    this.trackedLookOffset.set(0, 0, 0);
    this.applyActiveConstraints();
    this.tmpVec.copy(this.camera.position).sub(this.controls.target);
    this.tmpSpherical.setFromVector3(this.tmpVec);
    this.tmpSpherical.theta += dThetaRad;
    this.tmpSpherical.phi = THREE.MathUtils.clamp(
      this.tmpSpherical.phi + dPhiRad,
      this.activeMinPolar,
      this.activeMaxPolar,
    );
    this.tmpSpherical.radius = THREE.MathUtils.clamp(
      this.tmpSpherical.radius,
      this.activeMinDist,
      this.activeMaxDist,
    );
    this.tmpVec.setFromSpherical(this.tmpSpherical);
    this.camera.position.copy(this.controls.target).add(this.tmpVec);
    this.camera.lookAt(this.controls.target);
    this.clearDampingInertia();
  }

  handleKeyboardKey(code: string): boolean {
    const delta = keyboardCameraDelta(code);
    if (!delta) return false;
    delta.zoom ? this.zoomBy(delta.zoom) : this.nudgeOrbit(delta.theta, delta.phi);
    return true;
  }

  setRayFromScreenPoint(x: number, y: number, width: number, height: number, raycaster: THREE.Raycaster): void {
    this.tmpNdc.set((x / width) * 2 - 1, -(y / height) * 2 + 1);
    raycaster.setFromCamera(this.tmpNdc, this.camera);
  }

  tryScreenPick(x: number, y: number, width: number, height: number, raycaster: THREE.Raycaster, pick: () => boolean): boolean {
    for (const [dx, dy] of [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12]] as const) {
      this.setRayFromScreenPoint(x + dx, y + dy, width, height, raycaster);
      if (pick()) return true;
    }
    return false;
  }

  /** Immediately completes any pending camera fly-to / FOV transition (used by deterministic QA). */
  snapPendingTransition(active?: ISceneController, state?: ObservatoryState): void {
    if (
      active &&
      state &&
      this.flyToTrackedId &&
      active.getTrackedTargetPosition?.(this.flyToTrackedId, state, this.tmpVec2)
    ) {
      this.lastTrackedPos.copy(this.tmpVec2);
      this.hasLastTrackedPos = true;
      this.targetCamLook.copy(this.tmpVec2).add(this.trackedLookOffset);
      this.targetCamPos
        .copy(this.targetCamLook)
        .addScaledVector(this.flyToOffsetDir, this.flyToOffsetDist);
    }
    if (this.transitioningCamera) {
      this.camera.position.copy(this.targetCamPos);
      this.controls.target.copy(this.targetCamLook);
      this.camera.lookAt(this.controls.target);
      this.transitioningCamera = false;
      this.applyActiveConstraints();
      this.clearDampingInertia();
    }
    if (Math.abs(this.camera.fov - this.targetFov) > 0.01) {
      this.camera.fov = this.targetFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType !== "mouse") return;
    const rect = this.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerTargetX = THREE.MathUtils.clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
    this.pointerTargetY = THREE.MathUtils.clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
  };

  private onPointerLeave = (): void => {
    this.pointerTargetX = 0;
    this.pointerTargetY = 0;
  };

  private onReducedMotionChange = (e: MediaQueryListEvent): void => {
    this.reducedMotion = e.matches;
  };

  /**
   * Applies a restrained, reversible cinema breathing & pointer micro-parallax offset
   * right before label projection and rendering. Must be paired with popCinemaMicroPose()
   * in a finally block so OrbitControls never accumulates drift.
   */
  pushCinemaMicroPose(camDt: number, state: ObservatoryState): boolean {
    if (this.microPoseActive) return false;
    // Hard-suppress immediately (0-frame latency) for deterministic testMode, reduced-motion, or surface FOV mode.
    if (state.testMode || this.reducedMotion || this.zoomMode === "fov") {
      this.microBlend = 0;
      return false;
    }
    const safeDt = THREE.MathUtils.clamp(Number.isFinite(camDt) ? camDt : 0, 0, 0.1);
    const allow = !this.userInteracting && !this.transitioningCamera;

    const blendAlpha = 1 - Math.exp(-safeDt * 3.2);
    this.microBlend = THREE.MathUtils.lerp(this.microBlend, allow ? 1 : 0, blendAlpha);
    if (!allow && this.microBlend < 1e-4) {
      this.microBlend = 0;
      return false;
    }

    if (allow) {
      this.breathTime += safeDt;
    }
    const ptrAlpha = 1 - Math.exp(-safeDt * 3.5);
    this.pointerSmoothX = THREE.MathUtils.lerp(
      this.pointerSmoothX,
      allow ? this.pointerTargetX : 0,
      ptrAlpha,
    );
    this.pointerSmoothY = THREE.MathUtils.lerp(
      this.pointerSmoothY,
      allow ? this.pointerTargetY : 0,
      ptrAlpha,
    );

    const camDist = this.camera.position.distanceTo(this.controls.target);
    if (!Number.isFinite(camDist) || camDist < 1e-3) return false;

    this.microForward.copy(this.controls.target).sub(this.camera.position).divideScalar(camDist);
    const upRef = Math.abs(this.microForward.y) > 0.94 ? this.tmpAxis.set(0, 0, 1) : this.tmpUp;
    this.microRight.crossVectors(this.microForward, upRef);
    if (this.microRight.lengthSq() < 1e-6) return false;
    this.microRight.normalize();
    this.microUp.crossVectors(this.microRight, this.microForward).normalize();

    const bx = Math.sin(this.breathTime * 0.27) * 0.0052 + this.pointerSmoothX * 0.011;
    const by = Math.cos(this.breathTime * 0.19) * 0.0038 - this.pointerSmoothY * 0.008;
    const maxMag = camDist * 0.018;
    this.microOffset
      .copy(this.microRight)
      .multiplyScalar(bx * camDist * this.microBlend)
      .addScaledVector(this.microUp, by * camDist * this.microBlend);
    const mag = this.microOffset.length();
    if (mag < 1e-7) return false;
    if (mag > maxMag) {
      this.microOffset.multiplyScalar(maxMag / mag);
    }

    this.savedBasePos.copy(this.camera.position);
    this.savedBaseQuat.copy(this.camera.quaternion);
    this.microPoseActive = true;

    this.camera.position.add(this.microOffset);
    this.camera.lookAt(this.controls.target);
    this.camera.updateMatrixWorld();
    return true;
  }

  /** Restores the exact base OrbitControls camera pose after rendering. */
  popCinemaMicroPose(): void {
    if (!this.microPoseActive) return;
    this.camera.position.copy(this.savedBasePos);
    this.camera.quaternion.copy(this.savedBaseQuat);
    this.camera.updateMatrixWorld();
    this.microPoseActive = false;
  }

  dispose(): void {
    this.popCinemaMicroPose();
    if (this.fovSyncTimer !== null) {
      window.clearTimeout(this.fovSyncTimer);
      this.fovSyncTimer = null;
    }
    this.domElement.removeEventListener("wheel", this.onWheel, { capture: true });
    this.domElement.removeEventListener("touchstart", this.onTouchStart, { capture: true });
    this.domElement.removeEventListener("touchmove", this.onTouchMove, { capture: true });
    this.domElement.removeEventListener("touchend", this.onTouchEnd);
    this.domElement.removeEventListener("touchcancel", this.onTouchEnd);
    this.domElement.removeEventListener("pointermove", this.onPointerMove);
    this.domElement.removeEventListener("pointerleave", this.onPointerLeave);
    this.reducedMotionMql?.removeEventListener?.("change", this.onReducedMotionChange);
    this.reducedMotionMql = null;
    this.controls.dispose();
  }
}
