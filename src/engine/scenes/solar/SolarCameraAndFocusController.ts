/**
 * Camera framing, portrait FOV compensation, target tracking, collision floor clamping,
 * fly-to resolution, and pointer raycast focus controller for Act 01 (`SolarSystemScene`).
 */

import * as THREE from "three";
import {
  SOLAR_SYSTEM_PRESET,
  type StarSystemPresetV1,
} from "../../../data/starSystems";
import type {
  ObservatoryState,
  SolarFramePreset,
} from "../../../state/observatoryStore";
import { computeSolarFlyDirection } from "../../cameraRig";
import type { CameraPreset, EngineContext } from "../../types";
import type { PresetStarSystemRenderer } from "./PresetStarSystemRenderer";
import type { SolarEraStructures } from "./SolarEraStructures";
import type { SolarPlanetBuilder } from "./SolarPlanetBuilder";
import type { SolarSatellitesController } from "./SolarSatellitesController";
import {
  isObjectTreeVisible,
  PLANET_VISUALS,
  SOLAR_FRAME_CONFIG,
  type TargetEntry,
} from "./solarConfig";
import {
  computeEarthHeroPortraitDistance,
  computePortraitCompensatedDistance,
  computeTrackedTerminatorOffset,
  getSolarPortraitFraming,
  getSolarTargetHalfSpan,
} from "./solarPortraitFraming";

const EARTH_LOCAL_FLY_TARGETS = new Set(["iss", "tiangong", "arktika-m1", "glonass", "starlink"]);

export function planetCollisionFloorMultiplier(
  physical: boolean,
  selectedBodyId: string,
  planetId: string,
): number {
  return physical && planetId === "earth" && EARTH_LOCAL_FLY_TARGETS.has(selectedBodyId) ? 1.04 : 1.24;
}

export function clampPlanetCollisionDistance(distance: number, surfaceRadius: number, multiplier: number): number {
  return Math.max(distance, surfaceRadius * multiplier);
}

export interface SolarCameraHost {
  readonly camera: CameraPreset;
  readonly targets: Map<string, TargetEntry>;
  readonly planets: SolarPlanetBuilder;
  readonly satellites: SolarSatellitesController;
  readonly getEras: () => SolarEraStructures | null;
  readonly getExoRenderer: () => PresetStarSystemRenderer | null;
  readonly isCanonicalSolar: () => boolean;
  readonly getRenderedPreset: () => StarSystemPresetV1;
  readonly getActiveFrameConfig: () => typeof SOLAR_FRAME_CONFIG;
  readonly syncActiveStarSystem: (state: ObservatoryState) => boolean;
  readonly ensureErasLoaded: () => void;
  readonly getLastSolarYearsRev: () => number;
  readonly setFlyAfterScrub: (value: boolean) => void;
  readonly setPendingFlyToBody: (bodyId: string | null) => void;
}

export class SolarCameraAndFocusController {
  private readonly host: SolarCameraHost;

  private lastCameraLimitBody = "";
  private lastCameraLimitCanonical = true;
  private lastFrameCounter = 0;

  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpCam = new THREE.Vector3();
  private readonly tmpOrigin = new THREE.Vector3(0, 0, 0);
  private readonly tmpCollision = new THREE.Vector3();
  private readonly tmpCollisionScale = new THREE.Vector3();
  private readonly tmpTrackStar = new THREE.Vector3();
  private readonly tmpTrackPlanet = new THREE.Vector3();
  private readonly tmpHeroCamOffset = new THREE.Vector3();
  private readonly tmpHeroLookOffset = new THREE.Vector3();
  private readonly tmpHeroSunDir = new THREE.Vector3();
  private readonly tmpHeroOrbitalRight = new THREE.Vector3();
  private readonly tmpHeroUp = new THREE.Vector3(0, 1, 0);

  constructor(host: SolarCameraHost) {
    this.host = host;
  }

  getActiveTargets(): Map<string, TargetEntry> {
    const exo = this.host.getExoRenderer();
    return this.host.isCanonicalSolar() || !exo ? this.host.targets : exo.targets;
  }
  getTrackObject(entry: TargetEntry): THREE.Object3D {
    return entry.trackAnchor ?? entry.object;
  }
  setLastFrameCounter(counter: number): void {
    this.lastFrameCounter = counter;
  }
  private getViewportSize(ctx: EngineContext): { width: number; height: number } {
    const width = ctx.renderer.domElement.clientWidth || ctx.viewportW;
    const height = ctx.renderer.domElement.clientHeight || ctx.viewportH;
    return { width, height };
  }
  frameExoplanetPreset(
    presetKey: SolarFramePreset,
    physical: boolean,
    ctx: EngineContext,
  ): void {
    const activeFrameConfig = this.host.getActiveFrameConfig();
    const cfg = activeFrameConfig[presetKey] ?? activeFrameConfig.full;
    this.tmpPos.set(cfg.target[0], cfg.target[1], cfg.target[2]);
    this.tmpCam.set(
      cfg.pos[0] - cfg.target[0],
      cfg.pos[1] - cfg.target[1],
      cfg.pos[2] - cfg.target[2],
    );
    const len = this.tmpCam.length();
    if (len > 1e-4) {
      this.tmpCam.divideScalar(len);
    } else {
      this.tmpCam.set(0, 0.45, 0.89).normalize();
    }
    const { width, height } = this.getViewportSize(ctx);
    const dist = computePortraitCompensatedDistance(
      cfg.offset(physical),
      0,
      width,
      height,
      this.host.camera.fov ?? 38,
    );
    ctx.flyToPoint(this.tmpPos, dist, this.tmpCam);
  }
  isDefaultEarthHero(state: ObservatoryState): boolean {
    return (
      this.host.isCanonicalSolar() &&
      state.solarEra === "real-2026" &&
      !state.solarPhysicalScale &&
      state.selectedSolarBody === "earth" &&
      !state.solarFramePreset
    );
  }
  frameDefaultEarthHero(
    ctx: EngineContext,
    state: ObservatoryState,
    instant: boolean,
  ): boolean {
    if (
      !this.host.isCanonicalSolar() ||
      state.solarPhysicalScale ||
      state.solarEra !== "real-2026"
    ) {
      return false;
    }
    const earthRoot = this.host.planets.planetRoots.get("earth");
    if (!earthRoot) return false;

    earthRoot.updateWorldMatrix(true, false);
    earthRoot.getWorldPosition(this.tmpPos);
    const sunDist = this.tmpPos.length();
    if (!Number.isFinite(sunDist) || sunDist <= 1e-4) return false;
    const earthR = PLANET_VISUALS.earth.radius;
    const earthScale = earthR / 0.125;
    this.tmpHeroSunDir.copy(this.tmpPos).negate().normalize();
    this.tmpHeroOrbitalRight
      .set(-this.tmpHeroSunDir.z, 0, this.tmpHeroSunDir.x)
      .normalize();
    this.tmpHeroCamOffset
      .copy(this.tmpHeroSunDir)
      .multiplyScalar(0.38 * earthScale)
      .addScaledVector(this.tmpHeroOrbitalRight, -0.82 * earthScale)
      .addScaledVector(this.tmpHeroUp, 0.30 * earthScale);
    const baseCamDist = this.tmpHeroCamOffset.length();
    const viewFwdX = -this.tmpHeroCamOffset.x / baseCamDist;
    const viewFwdZ = -this.tmpHeroCamOffset.z / baseCamDist;
    const horizLen = Math.hypot(viewFwdX, viewFwdZ);
    const camRightX = horizLen > 1e-4 ? -viewFwdZ / horizLen : 1;
    const camRightZ = horizLen > 1e-4 ? viewFwdX / horizLen : 0;

    const { width, height } = this.getViewportSize(ctx);
    const portrait = getSolarPortraitFraming(width, height);
    if (portrait) {
      const offsetFactor = Math.min(1, baseCamDist / 8.0) * 1.15;
      const portraitShift = 0.015 * earthScale;
      this.tmpHeroLookOffset.set(
        camRightX * portraitShift,
        -0.02 * earthScale + portrait.targetOffsetY * offsetFactor,
        camRightZ * portraitShift,
      );
      const heroDist = computeEarthHeroPortraitDistance(
        baseCamDist,
        portrait.distanceScale,
        portraitShift,
        earthR,
        width,
        height,
        this.host.camera.fov ?? 38,
      );
      this.tmpHeroCamOffset.multiplyScalar(heroDist / baseCamDist);
    } else {
      const desktopShift = 0.08 * earthScale;
      this.tmpHeroLookOffset.set(
        -camRightX * desktopShift,
        -0.05 * earthScale,
        -camRightZ * desktopShift,
      );
    }

    if (ctx.trackSubject) {
      ctx.trackSubject(
        "earth",
        this.tmpPos,
        this.tmpHeroCamOffset,
        this.host.camera.fov,
        instant,
        this.tmpHeroLookOffset,
      );
    } else {
      ctx.flyToPoint(
        this.tmpPos.clone().add(this.tmpHeroLookOffset),
        this.tmpHeroCamOffset.length(),
        this.tmpHeroCamOffset.clone().normalize(),
      );
    }
    return true;
  }
  onCameraReset(ctx: EngineContext, state: ObservatoryState): boolean {
    if (!this.isDefaultEarthHero(state)) return false;
    this.frameDefaultEarthHero(ctx, state, false);
    return true;
  }
  applyCameraScaleLimits(
    ctx: EngineContext,
    physical: boolean,
    selectedSolarBody: string,
  ): void {
    const isCanonical = this.host.isCanonicalSolar();
    this.lastCameraLimitBody = selectedSolarBody;
    this.lastCameraLimitCanonical = isCanonical;
    // Keep overview minDistance=0.035 for LEO craft (flyDist 0.058–0.062), while raising it above the selected planet's crust.
    const planetRadius = isCanonical ? PLANET_VISUALS[selectedSolarBody]?.radius : undefined;
    const physicalSurfaceRadius = isCanonical
      ? this.host.planets.planetSurfaces.get(selectedSolarBody)?.scale.x ??
        this.host.planets.moonMeshes.get(selectedSolarBody)?.mesh.scale.x
      : undefined;
    const overviewMinDist = planetRadius ? Math.max(0.035, planetRadius * 1.25) : 0.035;
    ctx.setCameraLimits(
      physical ? Math.max(1e-8, (physicalSurfaceRadius ?? 1e-5) * 1.04) : overviewMinDist,
      physical ? 750 : 95,
      physical ? Math.max(1e-8, (physicalSurfaceRadius ?? 1e-5) * 0.12) : 0.003,
    );
  }
  syncCameraScaleLimitsIfNeeded(
    ctx: EngineContext,
    physical: boolean,
    selectedSolarBody: string,
  ): void {
    if (
      selectedSolarBody !== this.lastCameraLimitBody ||
      this.host.isCanonicalSolar() !== this.lastCameraLimitCanonical
    ) {
      this.applyCameraScaleLimits(ctx, physical, selectedSolarBody);
    }
  }
  /** Universal multi-body collision floor + smooth zoom-out barycenter handoff (zero empty void). */
  clampCameraPose(
    camera: THREE.PerspectiveCamera,
    target: THREE.Vector3,
    state: ObservatoryState,
  ): void {
    if (!this.host.isCanonicalSolar()) return;
    let nearestSurfaceClearance = Number.POSITIVE_INFINITY;
    const clampObject = (object: THREE.Object3D, radius: number, id: string): void => {
      if (!object.visible || !Number.isFinite(radius) || radius <= 0) return;
      object.getWorldPosition(this.tmpCollision);
      const multiplier = planetCollisionFloorMultiplier(
        state.solarPhysicalScale,
        state.selectedSolarBody,
        id,
      );
      const distSq = camera.position.distanceToSquared(this.tmpCollision);
      if (distSq > 1e-10 && distSq < (radius * multiplier) ** 2) {
        camera.position
          .sub(this.tmpCollision)
          .multiplyScalar(clampPlanetCollisionDistance(Math.sqrt(distSq), radius, multiplier) / Math.sqrt(distSq))
          .add(this.tmpCollision);
      }
      nearestSurfaceClearance = Math.min(nearestSurfaceClearance, Math.max(0, camera.position.distanceTo(this.tmpCollision) - radius));
    };
    for (const [id, root] of this.host.planets.planetRoots.entries()) {
      const surf = this.host.planets.planetSurfaces.get(id);
      if (!surf || !root.visible) continue;
      clampObject(root, surf.scale.x * root.scale.x, id);
    }
    for (const [id, entry] of this.host.planets.moonMeshes) {
      entry.mesh.getWorldScale(this.tmpCollisionScale);
      clampObject(entry.mesh, Math.abs(this.tmpCollisionScale.x), id);
    }
    if (state.solarPhysicalScale && Number.isFinite(nearestSurfaceClearance)) {
      const safeNear = Math.max(1e-8, nearestSurfaceClearance * 0.5);
      if (camera.near > safeNear) {
        camera.near = safeNear;
        camera.updateProjectionMatrix();
      }
    }
    if (!state.solarPhysicalScale) {
      const camToTarget = camera.position.distanceTo(target);
      if (camToTarget > 2.8 && target.lengthSq() > 0.04) {
        const pull = THREE.MathUtils.smoothstep(camToTarget, 2.8, 9.5) * 0.14;
        target.lerp(this.tmpOrigin, pull);
        if (camToTarget > 4.2 && camera.position.y < camToTarget * 0.28) {
          camera.position.y = THREE.MathUtils.lerp(
            camera.position.y,
            camToTarget * 0.34,
            pull,
          );
        }
        camera.lookAt(target);
      }
    }
  }

  getTrackedTargetPosition(
    targetId: string,
    _state: ObservatoryState,
    out: THREE.Vector3,
  ): boolean {
    const entry = this.getActiveTargets().get(targetId);
    if (!entry) return false;
    const trackObj = this.getTrackObject(entry);
    trackObj.updateWorldMatrix(true, false);
    trackObj.getWorldPosition(out);
    return true;
  }

  /**
   * Orients tracked planetary close-ups (e.g. exoplanet habitable-zone presets) onto the
   * sunlit 3/4 terminator side relative to the host star so tracked worlds never present
   * as pitch-black silhouettes. Zero per-frame heap allocations.
   */
  getTrackedTargetOffset(
    targetId: string,
    _state: ObservatoryState,
    fallbackOffset: THREE.Vector3,
    out: THREE.Vector3,
  ): boolean {
    const entry = this.getActiveTargets().get(targetId);
    if (!entry || entry.bias === "bunker") return false;
    const dist = fallbackOffset.length();
    if (!Number.isFinite(dist) || dist <= 1e-4) return false;

    const trackObj = this.getTrackObject(entry);
    trackObj.updateWorldMatrix(true, false);
    trackObj.getWorldPosition(this.tmpTrackPlanet);
    const exo = this.host.getExoRenderer();
    if (this.host.isCanonicalSolar() || !exo) {
      this.tmpTrackStar.set(0, 0, 0);
    } else if (!exo.getPrimaryStarPosition(this.tmpTrackStar)) {
      this.tmpTrackStar.set(0, 0, 0);
    }
    return computeTrackedTerminatorOffset(
      this.tmpTrackStar,
      this.tmpTrackPlanet,
      dist,
      out,
    );
  }

  private flyToSolarEntry(
    bodyId: string,
    entry: TargetEntry,
    physical: boolean,
    ctx: EngineContext,
  ): void {
    let baseDist = entry.flyDist(physical);
    if (physical && EARTH_LOCAL_FLY_TARGETS.has(bodyId)) {
      const earthSurface = this.host.planets.planetSurfaces.get("earth");
      const earthRoot = this.host.planets.planetRoots.get("earth");
      if (earthSurface && earthRoot) baseDist = Math.max(baseDist, earthSurface.scale.x * earthRoot.scale.x * 1.04);
    }
    const { width, height } = this.getViewportSize(ctx);
    const halfSpan = this.host.isCanonicalSolar()
      ? getSolarTargetHalfSpan(bodyId, physical)
      : 0;
    const fov = this.host.camera.fov ?? 38;
    if (bodyId === "space-elevator" && ctx.trackSubject) {
      // Pull back ~20% on desktop (and compensate horizontal FOV on portrait) so all 3 equatorial counterweights fit cleanly
      const dist = computePortraitCompensatedDistance(
        baseDist * 1.2,
        halfSpan,
        width,
        height,
        fov,
      );
      computeSolarFlyDirection(
        this.tmpPos,
        entry.bias,
        this.tmpHeroCamOffset,
        this.tmpHeroSunDir,
        this.tmpHeroOrbitalRight,
        this.tmpHeroUp,
      ).multiplyScalar(dist);
      this.tmpHeroLookOffset.set(0, physical ? -0.0008 : -0.012, 0);
      ctx.trackSubject(
        bodyId,
        this.tmpPos,
        this.tmpHeroCamOffset,
        this.host.camera.fov,
        false,
        this.tmpHeroLookOffset,
      );
      return;
    }
    const dist = computePortraitCompensatedDistance(baseDist, halfSpan, width, height, fov);
    ctx.flyToSolarTarget?.(this.tmpPos, bodyId, dist, entry.bias);
  }

  onFlyToSelected(state: ObservatoryState, ctx: EngineContext): void {
    this.host.syncActiveStarSystem(state);
    const isCanonical = this.host.isCanonicalSolar();
    // Fly requests arrive before update. A milestone also moves Earth and all its orbitals.
    if (isCanonical && state.solarYearsRev !== this.host.getLastSolarYearsRev()) {
      this.host.setFlyAfterScrub(true);
      return;
    }
    const exo = this.host.getExoRenderer();
    if (!isCanonical && exo) {
      const activeTargets = this.getActiveTargets();
      const preset = this.host.getRenderedPreset();
      const primaryStarId = preset.stars[0]?.id ?? "";
      const fallbackId =
        preset.framePresets.earth.bodyId ?? preset.planets[0]?.id ?? primaryStarId;
      const targetId = activeTargets.has(state.selectedSolarBody)
        ? state.selectedSolarBody
        : fallbackId;
      const entry = activeTargets.get(targetId);
      if (!entry) return;
      const trackObj = this.getTrackObject(entry);
      trackObj.updateWorldMatrix(true, false);
      trackObj.getWorldPosition(this.tmpPos);
      this.flyToSolarEntry(targetId, entry, state.solarPhysicalScale, ctx);
      return;
    }

    if (state.solarEra !== "real-2026") this.host.ensureErasLoaded();
    const eras = this.host.getEras();
    if (!eras && state.solarEra !== "real-2026" && !this.host.targets.has(state.selectedSolarBody)) {
      this.host.setPendingFlyToBody(state.selectedSolarBody);
      return;
    }
    eras?.update(
      0,
      0,
      state.solarYears,
      state.solarPhysicalScale,
      this.host.planets.planetRoots,
      this.host.planets.planetSurfaces,
      state,
    );
    const entry = this.host.targets.get(state.selectedSolarBody);
    if (!entry) return;
    const trackObj = this.getTrackObject(entry);
    trackObj.updateWorldMatrix(true, false);
    trackObj.getWorldPosition(this.tmpPos);
    const sunR = state.solarPhysicalScale
      ? SOLAR_SYSTEM_PRESET.scaleLaw.starPhysicalRadius
      : PLANET_VISUALS.sun.radius;
    // Guard: never fly camera inside the opaque Sun sphere if an async era target hasn't hydrated yet
    if (state.selectedSolarBody !== "sun" && this.tmpPos.length() < sunR * 1.15) {
      const fallbackId = state.solarEra === "bunker-era" ? "jupiter" : "earth";
      const fallback = this.host.targets.get(fallbackId);
      if (!fallback) return;
      const fallbackTrackObj = this.getTrackObject(fallback);
      fallbackTrackObj.updateWorldMatrix(true, false);
      fallbackTrackObj.getWorldPosition(this.tmpPos);
      this.flyToSolarEntry(fallbackId, fallback, state.solarPhysicalScale, ctx);
      return;
    }
    this.flyToSolarEntry(state.selectedSolarBody, entry, state.solarPhysicalScale, ctx);
  }

  onPick(
    raycaster: THREE.Raycaster,
    state: ObservatoryState,
    ctx: EngineContext,
  ): boolean {
    this.host.syncActiveStarSystem(state);
    const eras = this.host.getEras();
    const exo = this.host.getExoRenderer();
    const rawCandidates = this.host.isCanonicalSolar()
      ? [
          ...this.host.planets.getPickCandidates(),
          ...this.host.satellites.getPickCandidates(),
          ...(eras ? eras.getPickCandidates() : []),
        ]
      : (exo?.getPickCandidates() ?? []);
    const candidates = rawCandidates.filter(
      (obj): obj is THREE.Object3D => obj != null && isObjectTreeVisible(obj),
    );

    const hits = raycaster.intersectObjects(candidates, true);
    const firstHit = hits[0];
    const instancedIds = firstHit?.object.userData?.instancedBodyIds as string[] | undefined;
    const bodyId =
      instancedIds && firstHit.instanceId !== undefined
        ? instancedIds[firstHit.instanceId]
        : (firstHit?.object.userData?.bodyId as string | undefined);
    if (!bodyId) return false;
    const entry = this.getActiveTargets().get(bodyId);
    if (!entry) return false;
    state.patch({ selectedSolarBody: bodyId, solarFramePreset: null });
    const trackObj = this.getTrackObject(entry);
    trackObj.updateWorldMatrix(true, false);
    trackObj.getWorldPosition(this.tmpPos);
    this.flyToSolarEntry(bodyId, entry, state.solarPhysicalScale, ctx);
    return true;
  }

  handleSolarFramePreset(state: ObservatoryState, ctx: EngineContext): void {
    if (!state.solarFramePreset) return;
    const cfg = this.host.getActiveFrameConfig()[state.solarFramePreset];
    if (!cfg) return;
    const physical = state.solarPhysicalScale;
    const activeTargets = this.getActiveTargets();
    const { width, height } = this.getViewportSize(ctx);
    const fov = this.host.camera.fov ?? 38;
    if (cfg.bodyId) {
      const targetEntry = activeTargets.get(cfg.bodyId);
      if (targetEntry) {
        const trackObj = this.getTrackObject(targetEntry);
        trackObj.updateWorldMatrix(true, false);
        trackObj.getWorldPosition(this.tmpPos);
        state.patch({ selectedSolarBody: cfg.bodyId });
        const halfSpan = this.host.isCanonicalSolar()
          ? getSolarTargetHalfSpan(cfg.bodyId, physical)
          : 0;
        const dist = computePortraitCompensatedDistance(
          cfg.offset(physical),
          halfSpan,
          width,
          height,
          fov,
        );
        ctx.flyToSolarTarget?.(this.tmpPos, cfg.bodyId, dist, targetEntry.bias);
        return;
      }
    }
    if (!this.host.isCanonicalSolar()) {
      this.frameExoplanetPreset(state.solarFramePreset, physical, ctx);
      return;
    }
    const overviewDist = computePortraitCompensatedDistance(
      cfg.offset(physical),
      0,
      width,
      height,
      fov,
    );
    ctx.flyToPoint(this.tmpOrigin.set(0, 0, 0), overviewDist);
  }

  reframeOnScaleChange(state: ObservatoryState, ctx: EngineContext): void {
    if (state.solarFramePreset) {
      this.handleSolarFramePreset(state, ctx);
      return;
    }
    const entry = this.getActiveTargets().get(state.selectedSolarBody);
    if (!entry) return;
    const trackObj = this.getTrackObject(entry);
    trackObj.updateWorldMatrix(true, false);
    trackObj.getWorldPosition(this.tmpPos);
    this.flyToSolarEntry(state.selectedSolarBody, entry, state.solarPhysicalScale, ctx);
  }

  syncFramePresetCounter(
    state: ObservatoryState,
    ctx: EngineContext,
    frameExoIfPresetSwapped: boolean,
  ): void {
    if (state.solarFrameCounter !== this.lastFrameCounter) {
      this.lastFrameCounter = state.solarFrameCounter;
      this.handleSolarFramePreset(state, ctx);
    } else if (frameExoIfPresetSwapped) {
      this.frameExoplanetPreset(
        state.solarFramePreset ?? "full",
        state.solarPhysicalScale,
        ctx,
      );
    }
  }

  getDistanceToSelectedCanonicalTarget(state: ObservatoryState, ctx: EngineContext): number {
    const selEntry = this.host.targets.get(state.selectedSolarBody);
    if (!selEntry) return 99;
    const trackObj = this.getTrackObject(selEntry);
    trackObj.updateWorldMatrix(true, false);
    trackObj.getWorldPosition(this.tmpPos);
    return ctx.getCameraPosition(this.tmpCam).distanceTo(this.tmpPos);
  }
}
