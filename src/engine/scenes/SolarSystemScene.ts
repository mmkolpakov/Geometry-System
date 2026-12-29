/**
 * Act 01 — Solar System, Real 2026 Spacecraft GLBs, Major Moons, Ephemerides & Book Epochs.
 * Clean facade orchestrating SolarPlanetBuilder, SolarSatellitesController, SolarEraStructures,
 * and SolarLabels, with dynamic physical/overview camera limits & seamless scale transitions.
 */

import * as THREE from "three";
import { ASTRO, SOLAR_ERA_RANGES, solarEraForYears } from "../../domain/constants";
import { kelvinToLinearRgb } from "../../domain/blackbody";
import { SYSTEM_DURATION, systemSnapshot } from "../../domain/systems";
import {
  advanceRedCoastLightPulseHours,
  syncRedCoastConsequence,
} from "../../state/consequences/redCoast";
import {
  useObservatoryStore,
  type ObservatoryState,
  type SolarFramePreset,
} from "../../state/observatoryStore";
import { createWaveShellMaterial } from "../shaders/factories";
import { computeSolarFlyDirection } from "../cameraRig";
import {
  getActCameraPreset,
  getActEnvironmentBase,
} from "../../data/sceneProfiles";
import {
  computeStarSystemHash,
  computePresetOrbitalSpeedScale,
  getStarSystemPreset,
  listStarSystemPresets,
  SOLAR_SYSTEM_PRESET,
  SOLAR_SYSTEM_PRESET_HASH,
  type StarSystemPresetV1,
} from "../../data/starSystems";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  SceneDiagnostics,
  ScreenLabel,
} from "../types";
import { PresetStarSystemRenderer } from "./solar/PresetStarSystemRenderer";
import type { SolarEraStructures } from "./solar/SolarEraStructures";
import { emitSolarLabels } from "./solar/SolarLabels";
import { SolarPlanetBuilder } from "./solar/SolarPlanetBuilder";
import { SolarSatellitesController } from "./solar/SolarSatellitesController";
import {
  buildPresetFrameConfig,
  isObjectTreeVisible,
  PLANET_VISUALS,
  SOLAR_FRAME_CONFIG,
  solarScaleRadius,
  type TargetEntry,
} from "./solar/solarConfig";
import {
  computeEarthHeroPortraitDistance,
  computePortraitCompensatedDistance,
  computeTrackedTerminatorOffset,
  getSolarPortraitFraming,
  getSolarTargetHalfSpan,
  SECONDARY_ORBIT_TARGET_IDS,
} from "./solar/solarPortraitFraming";

export {
  computePortraitCompensatedDistance,
  getSolarPortraitFraming,
  getSolarTargetHalfSpan,
};

export class SolarSystemScene implements ISceneController {
  readonly actId = "red-coast" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("red-coast");

  private readonly targets = new Map<string, TargetEntry>();
  private readonly solarRoot = new THREE.Group();
  private readonly exoRoot = new THREE.Group();
  private readonly primaryLight: THREE.PointLight;
  private readonly planets: SolarPlanetBuilder;
  private readonly satellites: SolarSatellitesController;
  private readonly ctx: EngineContext;
  private eras: SolarEraStructures | null = null;
  private erasLoading: Promise<void> | null = null;
  private pendingFlyToBody: string | null = null;
  private disposed = false;
  private exoRenderer: PresetStarSystemRenderer | null = null;
  private renderedPreset: StarSystemPresetV1 = SOLAR_SYSTEM_PRESET;
  private renderedPresetHash: string = SOLAR_SYSTEM_PRESET_HASH;
  private isCanonicalSolar = true;
  private lastActiveStarSystemId: string = SOLAR_SYSTEM_PRESET.id;
  private lastCustomStarSystemRef: StarSystemPresetV1 | null = null;
  private lastConfigRevision: number = useObservatoryStore.getState().configRevision;
  private activeFrameConfig = SOLAR_FRAME_CONFIG;
  private readonly earthInertialGroup = new THREE.Group();
  private readonly lightPulseShell: THREE.Mesh;
  private readonly zodiacalRing: THREE.Mesh;

  private lastPhysical = false;
  private lastCameraLimitBody = "";
  private lastCameraLimitCanonical = true;
  private lastSolarYears = Number.NaN;
  private lastFrameCounter = 0;

  private localSolarYears = useObservatoryStore.getState().solarYears;
  private localExoYears = 0;
  private exoSpeedScale = 1;
  private localLightPulseHours = useObservatoryStore.getState().lightPulseHours;
  private lastSolarYearsRev = useObservatoryStore.getState().solarYearsRev;
  private flyAfterScrub = false;
  private lastSolarStorePulse = this.localLightPulseHours;
  private lastSolarStoreSyncMs = 0;
  private lastShowOrbits = true;
  private lastShowSecondaryOrbits = true;
  private lastShowCometOrbits = true;
  private lastShowConstellations = false;
  private lastShowDeepSpace = false;
  private zoomedOutFromHero = false;

  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpCam = new THREE.Vector3();
  private readonly tmpOrigin = new THREE.Vector3(0, 0, 0);
  private readonly tmpCollision = new THREE.Vector3();
  private readonly tmpTrackStar = new THREE.Vector3();
  private readonly tmpTrackPlanet = new THREE.Vector3();
  private readonly tmpHeroCamOffset = new THREE.Vector3();
  private readonly tmpHeroLookOffset = new THREE.Vector3();
  private readonly tmpHeroSunDir = new THREE.Vector3();
  private readonly tmpHeroOrbitalRight = new THREE.Vector3();
  private readonly tmpHeroUp = new THREE.Vector3(0, 1, 0);

  constructor(ctx: EngineContext) {
    const { assets } = ctx;

    this.primaryLight = new THREE.PointLight("#ffeed4", 3.0, 0, 0.34);
    this.group.add(this.primaryLight);
    this.group.add(this.solarRoot);
    this.group.add(this.exoRoot);
    this.exoRoot.visible = false;

    this.planets = new SolarPlanetBuilder(this.solarRoot, ctx, this.targets);
    // Start Jupiter with the GRS-facing longitude visible. The source map places the oval at u~0.53.
    const jupiterSurface = this.planets.planetSurfaces.get("jupiter");
    if (jupiterSurface) {
      jupiterSurface.rotation.y = -0.53 * Math.PI * 2;
      if (jupiterSurface.material instanceof THREE.ShaderMaterial) {
        jupiterSurface.material.uniforms.uPlanetKind.value = 2;
      }
    }
    this.solarRoot.add(this.earthInertialGroup);
    // Physically motivated cool blue Earthshine bounce fill for LEO/MEO stations & space elevators
    const earthshineFill = new THREE.PointLight("#7eb6ff", 0.42, 1.35, 1.4);
    earthshineFill.position.set(0.08, -0.05, 0.08);
    this.earthInertialGroup.add(earthshineFill);
    this.ctx = ctx;
    this.satellites = new SolarSatellitesController(
      this.solarRoot,
      this.earthInertialGroup,
      ctx,
      this.targets,
    );

    this.lightPulseShell = new THREE.Mesh(
      assets.sphereMed,
      createWaveShellMaterial(
        new THREE.Color(...kelvinToLinearRgb(9000)),
        0.17,
      ),
    );
    this.solarRoot.add(this.lightPulseShell);

    this.zodiacalRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 19.5, 96, 1),
      new THREE.ShaderMaterial({
        uniforms: {
          uFade: { value: 0.0 },
        },
        vertexShader: `
          varying vec2 vPosXZ;
          varying vec3 vWorldPos;
          void main() {
            vPosXZ = position.xy;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform float uFade;
          varying vec2 vPosXZ;
          varying vec3 vWorldPos;
          void main() {
            float r = length(vPosXZ);
            float t = clamp((r - 0.95) / (19.5 - 0.95), 0.0, 1.0);
            float radialFade = smoothstep(0.0, 0.36, t) * pow(max(0.0, 1.0 - t), 3.0);
            vec3 viewDir = normalize(cameraPosition - vWorldPos);
            float elevFade = pow(smoothstep(0.08, 0.52, abs(viewDir.y)), 1.8);
            vec3 col = mix(vec3(0.92, 0.74, 0.48), vec3(0.28, 0.46, 0.78), t);
            gl_FragColor = vec4(col, radialFade * 0.032 * elevFade * uFade);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.zodiacalRing.rotation.x = -Math.PI / 2;
    this.zodiacalRing.position.y = -0.025;
    this.zodiacalRing.renderOrder = -1;
    this.solarRoot.add(this.zodiacalRing);
  }

  private getActiveTargets(): Map<string, TargetEntry> {
    return this.isCanonicalSolar || !this.exoRenderer
      ? this.targets
      : this.exoRenderer.targets;
  }

  private getTrackObject(entry: TargetEntry): THREE.Object3D {
    return entry.trackAnchor ?? entry.object;
  }

  private isPureCinemaEntry(state: ObservatoryState): boolean {
    return (
      state.hudCollapsed &&
      !state.tomokoOpen &&
      !state.actActionDone?.[state.act]
    );
  }

  private shouldShowSecondaryOrbits(state: ObservatoryState): boolean {
    return (
      state.solarFramePreset === "earth" ||
      SECONDARY_ORBIT_TARGET_IDS.has(state.selectedSolarBody) ||
      this.satellites.historicalMeshes.has(state.selectedSolarBody)
    );
  }

  private syncLayerVisibility(state: ObservatoryState, force = false): void {
    const effectiveOrbits =
      state.showSolarOrbits && !state.presentationMode &&
      (!this.isPureCinemaEntry(state) || this.zoomedOutFromHero || !this.isCanonicalSolar);
    const showSecondary =
      effectiveOrbits &&
      !state.hudCollapsed &&
      this.shouldShowSecondaryOrbits(state);
    const showComets = effectiveOrbits && state.selectedSolarBody.startsWith("comet-");
    const showConstellations = !state.hudCollapsed && !state.presentationMode;
    const showDeepSpace = !this.isPureCinemaEntry(state) || this.zoomedOutFromHero;
    if (
      !force &&
      effectiveOrbits === this.lastShowOrbits &&
      showSecondary === this.lastShowSecondaryOrbits &&
      showComets === this.lastShowCometOrbits &&
      showConstellations === this.lastShowConstellations &&
      showDeepSpace === this.lastShowDeepSpace
    ) {
      return;
    }
    this.lastShowOrbits = effectiveOrbits;
    this.lastShowSecondaryOrbits = showSecondary;
    this.lastShowCometOrbits = showComets;
    this.lastShowConstellations = showConstellations;
    this.lastShowDeepSpace = showDeepSpace;
    this.planets.setOrbitsVisible(effectiveOrbits, showSecondary, showComets);
    this.satellites.setOrbitsVisible(showSecondary);
    this.satellites.setConstellationsVisible(showConstellations);
    this.satellites.setDeepSpaceVisible(showDeepSpace);
    this.exoRenderer?.setOrbitsVisible(effectiveOrbits);
  }

  /** O(1) per-frame hot-swap check: rebuilds exoplanet renderer only when active preset, custom bundle, or configRevision changes. */
  private syncActiveStarSystem(state: ObservatoryState): boolean {
    if (
      state.activeStarSystemId === this.lastActiveStarSystemId &&
      state.customStarSystem === this.lastCustomStarSystemRef &&
      state.configRevision === this.lastConfigRevision
    ) {
      return false;
    }
    this.lastActiveStarSystemId = state.activeStarSystemId;
    this.lastCustomStarSystemRef = state.customStarSystem;
    this.lastConfigRevision = state.configRevision;

    const nextPreset = getStarSystemPreset(
      state.activeStarSystemId,
      state.customStarSystem,
    );
    const nextHash = computeStarSystemHash(nextPreset);
    if (nextHash === this.renderedPresetHash) {
      return false;
    }

    this.renderedPreset = nextPreset;
    this.renderedPresetHash = nextHash;
    this.exoSpeedScale = computePresetOrbitalSpeedScale(nextPreset);
    this.isCanonicalSolar =
      nextPreset.id === SOLAR_SYSTEM_PRESET.id &&
      nextHash === SOLAR_SYSTEM_PRESET_HASH;
    this.activeFrameConfig = this.isCanonicalSolar
      ? SOLAR_FRAME_CONFIG
      : buildPresetFrameConfig(nextPreset);

    if (this.exoRenderer) {
      this.exoRenderer.dispose(this.ctx);
      this.exoRenderer = null;
    }

    if (this.isCanonicalSolar) {
      this.solarRoot.visible = true;
      this.exoRoot.visible = false;
      this.primaryLight.position.set(0, 0, 0);
      this.primaryLight.color.set("#ffeed4");
      this.primaryLight.intensity = 3.0;
      this.lastSolarYears = Number.NaN;
    } else {
      this.solarRoot.visible = false;
      this.exoRoot.visible = true;
      const renderer = new PresetStarSystemRenderer(this.exoRoot, this.ctx, nextPreset);
      const [lr, lg, lb] = renderer.primaryStarLinearRgb;
      this.primaryLight.color.setRGB(lr, lg, lb);
      this.primaryLight.intensity = 3.0;
      renderer.applyScale(state.solarPhysicalScale);
      this.localExoYears = 0;
      renderer.updatePositions(this.localExoYears, state.solarPhysicalScale);
      if (!renderer.getPrimaryStarPosition(this.primaryLight.position)) {
        this.primaryLight.position.set(0, 0, 0);
      }
      this.exoRenderer = renderer;
      this.lastSolarYears = Number.NaN;
    }
    this.syncLayerVisibility(state, true);
    this.group.updateMatrixWorld(true);
    return true;
  }

  getEnvironment(): ActEnvironmentConfig {
    return getActEnvironmentBase("red-coast");
  }

  private ensureErasLoaded(): void {
    if (this.eras || this.erasLoading || this.disposed) return;
    this.erasLoading = import("./solar/SolarEraStructures")
      .then(({ SolarEraStructures }) => {
        if (this.disposed || this.eras) return;
        this.eras = new SolarEraStructures(
          this.solarRoot,
          this.earthInertialGroup,
          this.planets.plutoRoot,
          this.ctx,
          this.targets,
        );
        const st = useObservatoryStore.getState();
        this.eras.update(
          0,
          0,
          st.solarYears,
          st.solarPhysicalScale,
          this.planets.planetRoots,
          this.planets.planetSurfaces,
          st,
        );
        this.group.updateMatrixWorld(true);
        if (this.pendingFlyToBody === st.selectedSolarBody) {
          this.pendingFlyToBody = null;
          this.onFlyToSelected(st, this.ctx);
        }
      })
      .catch((err) => {
        console.warn("[Ephemeris] Failed to load SolarEraStructures chunk:", err);
      })
      .finally(() => {
        this.erasLoading = null;
      });
  }

  private getViewportSize(ctx: EngineContext): { width: number; height: number } {
    const width = ctx.renderer.domElement.clientWidth || ctx.viewportW;
    const height = ctx.renderer.domElement.clientHeight || ctx.viewportH;
    return { width, height };
  }

  private frameExoplanetPreset(
    presetKey: SolarFramePreset,
    physical: boolean,
    ctx: EngineContext,
  ): void {
    const cfg = this.activeFrameConfig[presetKey] ?? this.activeFrameConfig.full;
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
      this.camera.fov ?? 38,
    );
    ctx.flyToPoint(this.tmpPos, dist, this.tmpCam);
  }

  private isDefaultEarthHero(state: ObservatoryState): boolean {
    return (
      this.isCanonicalSolar &&
      state.solarEra === "real-2026" &&
      !state.solarPhysicalScale &&
      state.selectedSolarBody === "earth" &&
      !state.solarFramePreset
    );
  }

  private frameDefaultEarthHero(
    ctx: EngineContext,
    state: ObservatoryState,
    instant: boolean,
  ): boolean {
    if (!this.isCanonicalSolar || state.solarPhysicalScale || state.solarEra !== "real-2026") return false;
    const earthRoot = this.planets.planetRoots.get("earth");
    if (!earthRoot) return false;

    earthRoot.updateWorldMatrix(true, false);
    earthRoot.getWorldPosition(this.tmpPos);
    const sunDist = this.tmpPos.length();
    if (!Number.isFinite(sunDist) || sunDist <= 1e-4) return false;
    const earthR = PLANET_VISUALS.earth.radius;
    const earthScale = earthR / 0.125;
    this.tmpHeroSunDir.copy(this.tmpPos).negate().normalize();
    this.tmpHeroOrbitalRight.set(
      -this.tmpHeroSunDir.z,
      0,
      this.tmpHeroSunDir.x,
    ).normalize();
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
        this.camera.fov ?? 38,
      );
      this.tmpHeroCamOffset.multiplyScalar(heroDist / baseCamDist);
    } else {
      const desktopShift = 0.08 * earthScale;
      this.tmpHeroLookOffset.set(-camRightX * desktopShift, -0.05 * earthScale, -camRightZ * desktopShift);
    }

    if (ctx.trackSubject) {
      ctx.trackSubject("earth", this.tmpPos, this.tmpHeroCamOffset, this.camera.fov, instant, this.tmpHeroLookOffset);
    } else {
      ctx.flyToPoint(this.tmpPos.clone().add(this.tmpHeroLookOffset), this.tmpHeroCamOffset.length(), this.tmpHeroCamOffset.clone().normalize());
    }
    return true;
  }

  onCameraReset(ctx: EngineContext, state: ObservatoryState): boolean {
    if (!this.isDefaultEarthHero(state)) return false;
    this.frameDefaultEarthHero(ctx, state, false);
    return true;
  }

  onEnter(ctx: EngineContext, state: ObservatoryState): void {
    this.zoomedOutFromHero = false;
    this.syncActiveStarSystem(state);
    this.applyCameraScaleLimits(ctx, state.solarPhysicalScale, state.selectedSolarBody);
    if (!this.isCanonicalSolar) {
      this.frameExoplanetPreset(
        state.solarFramePreset ?? "full",
        state.solarPhysicalScale,
        ctx,
      );
      this.lastFrameCounter = state.solarFrameCounter;
    } else {
      const isDefaultOverview = this.isDefaultEarthHero(state);
      if (isDefaultOverview) {
        this.localSolarYears = state.solarYears;
        this.lastSolarYears = state.solarYears;
      }
    }
    this.syncLayerVisibility(state, true);
    if (this.isCanonicalSolar) {
      if (state.solarPhysicalScale !== this.lastPhysical) {
        this.lastPhysical = state.solarPhysicalScale;
        this.planets.applyScaleAndRebuildOrbits(state.solarPhysicalScale);
        this.zodiacalRing.scale.setScalar(
          state.solarPhysicalScale ? solarScaleRadius(4.2, true) / 19.5 : 1.0,
        );
      }
      const snap = systemSnapshot("solar", state.solarYears);
      this.planets.updatePositions(
        snap.bodies,
        state.solarYears,
        state.solarPhysicalScale,
        state.solarSpeed,
      );
      if (state.solarEra !== "real-2026") {
        this.ensureErasLoaded();
      }
      this.eras?.update(
        0,
        0,
        state.solarYears,
        state.solarPhysicalScale,
        this.planets.planetRoots,
        this.planets.planetSurfaces,
        state,
      );
      if (state.selectedSolarBody === "earth" && !state.solarFramePreset) {
        this.frameDefaultEarthHero(ctx, state, true);
      }
      if (state.solarEra !== "real-2026" || state.solarPhysicalScale) {
        this.onFlyToSelected(state, ctx);
      }
    } else {
      this.lastPhysical = state.solarPhysicalScale;
      this.exoRenderer?.applyScale(state.solarPhysicalScale);
      this.exoRenderer?.updatePositions(this.localExoYears, state.solarPhysicalScale);
    }
  }

  private applyCameraScaleLimits(ctx: EngineContext, physical: boolean, selectedSolarBody: string): void {
    this.lastCameraLimitBody = selectedSolarBody;
    this.lastCameraLimitCanonical = this.isCanonicalSolar;
    // Keep overview minDistance=0.035 for LEO craft (flyDist 0.058–0.062), while raising it above the selected planet's crust.
    const planetRadius = this.isCanonicalSolar ? PLANET_VISUALS[selectedSolarBody]?.radius : undefined;
    const overviewMinDist = planetRadius ? Math.max(0.035, planetRadius * 1.25) : 0.035;
    ctx.setCameraLimits(physical ? 0.004 : overviewMinDist, physical ? 750 : 95, physical ? 0.0025 : 0.015);
  }

  /** Universal multi-body collision floor + smooth zoom-out barycenter handoff (zero empty void). */
  clampCameraPose(camera: THREE.PerspectiveCamera, target: THREE.Vector3, state: ObservatoryState): void {
    if (!this.isCanonicalSolar) return;
    for (const [id, root] of this.planets.planetRoots.entries()) {
      const surf = this.planets.planetSurfaces.get(id);
      if (!surf || !root.visible) continue;
      root.getWorldPosition(this.tmpCollision);
      const minR = surf.scale.x * root.scale.x * 1.24;
      const distSq = camera.position.distanceToSquared(this.tmpCollision);
      if (distSq > 1e-10 && distSq < minR * minR) {
        camera.position.sub(this.tmpCollision).multiplyScalar(minR / Math.sqrt(distSq)).add(this.tmpCollision);
      }
    }
    if (!state.solarPhysicalScale) {
      const earthRoot = this.planets.planetRoots.get("earth");
      if (!earthRoot) return;
      earthRoot.getWorldPosition(this.tmpCollision);
      this.zoomedOutFromHero = camera.position.distanceTo(this.tmpCollision) > 1.35;
      const camToTarget = camera.position.distanceTo(target);
      if (camToTarget > 2.8 && target.lengthSq() > 0.04) {
        const pull = THREE.MathUtils.smoothstep(camToTarget, 2.8, 9.5) * 0.14;
        target.lerp(this.tmpOrigin, pull);
        if (camToTarget > 4.2 && camera.position.y < camToTarget * 0.28) {
          camera.position.y = THREE.MathUtils.lerp(camera.position.y, camToTarget * 0.34, pull);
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
    if (this.isCanonicalSolar || !this.exoRenderer) {
      this.tmpTrackStar.set(0, 0, 0);
    } else if (!this.exoRenderer.getPrimaryStarPosition(this.tmpTrackStar)) {
      this.tmpTrackStar.set(0, 0, 0);
    }
    return computeTrackedTerminatorOffset(
      this.tmpTrackStar,
      this.tmpTrackPlanet,
      dist,
      out,
    );
  }

  private flyToSolarEntry(bodyId: string, entry: TargetEntry, physical: boolean, ctx: EngineContext): void {
    const baseDist = entry.flyDist(physical);
    const { width, height } = this.getViewportSize(ctx);
    const halfSpan = this.isCanonicalSolar ? getSolarTargetHalfSpan(bodyId, physical) : 0;
    const fov = this.camera.fov ?? 38;
    if (bodyId === "space-elevator" && ctx.trackSubject) {
      // Pull back ~20% on desktop (and compensate horizontal FOV on portrait) so all 3 equatorial counterweights fit cleanly
      const dist = computePortraitCompensatedDistance(baseDist * 1.2, halfSpan, width, height, fov);
      computeSolarFlyDirection(this.tmpPos, entry.bias, this.tmpHeroCamOffset, this.tmpHeroSunDir, this.tmpHeroOrbitalRight, this.tmpHeroUp).multiplyScalar(dist);
      this.tmpHeroLookOffset.set(0, physical ? -0.0008 : -0.012, 0);
      ctx.trackSubject(bodyId, this.tmpPos, this.tmpHeroCamOffset, this.camera.fov, false, this.tmpHeroLookOffset);
      return;
    }
    const dist = computePortraitCompensatedDistance(baseDist, halfSpan, width, height, fov);
    ctx.flyToSolarTarget?.(this.tmpPos, bodyId, dist, entry.bias);
  }

  onFlyToSelected(state: ObservatoryState, ctx: EngineContext): void {
    this.syncActiveStarSystem(state);
    // Fly requests arrive before update. A milestone also moves Earth and all its orbitals.
    if (this.isCanonicalSolar && state.solarYearsRev !== this.lastSolarYearsRev) {
      this.flyAfterScrub = true;
      return;
    }
    if (!this.isCanonicalSolar && this.exoRenderer) {
      const activeTargets = this.getActiveTargets();
      const primaryStarId = this.renderedPreset.stars[0]?.id ?? "";
      const fallbackId = this.renderedPreset.framePresets.earth.bodyId ?? this.renderedPreset.planets[0]?.id ?? primaryStarId;
      const targetId = activeTargets.has(state.selectedSolarBody) ? state.selectedSolarBody : fallbackId;
      const entry = activeTargets.get(targetId);
      if (!entry) return;
      const trackObj = this.getTrackObject(entry);
      trackObj.updateWorldMatrix(true, false);
      trackObj.getWorldPosition(this.tmpPos);
      this.flyToSolarEntry(targetId, entry, state.solarPhysicalScale, ctx);
      return;
    }

    if (state.solarEra !== "real-2026") this.ensureErasLoaded();
    if (!this.eras && state.solarEra !== "real-2026" && !this.targets.has(state.selectedSolarBody)) {
      this.pendingFlyToBody = state.selectedSolarBody;
      return;
    }
    this.eras?.update(0, 0, state.solarYears, state.solarPhysicalScale, this.planets.planetRoots, this.planets.planetSurfaces, state);
    const entry = this.targets.get(state.selectedSolarBody);
    if (!entry) return;
    const trackObj = this.getTrackObject(entry);
    trackObj.updateWorldMatrix(true, false);
    trackObj.getWorldPosition(this.tmpPos);
    const sunR = state.solarPhysicalScale ? SOLAR_SYSTEM_PRESET.scaleLaw.starPhysicalRadius : PLANET_VISUALS.sun.radius;
    // Guard: never fly camera inside the opaque Sun sphere if an async era target hasn't hydrated yet
    if (state.selectedSolarBody !== "sun" && this.tmpPos.length() < sunR * 1.15) {
      const fallbackId = state.solarEra === "bunker-era" ? "jupiter" : "earth";
      const fallback = this.targets.get(fallbackId);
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
    this.syncActiveStarSystem(state);
    const rawCandidates = this.isCanonicalSolar
      ? [
          ...this.planets.getPickCandidates(),
          ...this.satellites.getPickCandidates(),
          ...(this.eras ? this.eras.getPickCandidates() : []),
        ]
      : (this.exoRenderer?.getPickCandidates() ?? []);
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

  private handleSolarFramePreset(state: ObservatoryState, ctx: EngineContext): void {
    if (!state.solarFramePreset) return;
    const cfg = this.activeFrameConfig[state.solarFramePreset];
    if (!cfg) return;
    const physical = state.solarPhysicalScale;
    const activeTargets = this.getActiveTargets();
    const { width, height } = this.getViewportSize(ctx);
    const fov = this.camera.fov ?? 38;
    if (cfg.bodyId) {
      const targetEntry = activeTargets.get(cfg.bodyId);
      if (targetEntry) {
        const trackObj = this.getTrackObject(targetEntry);
        trackObj.updateWorldMatrix(true, false);
        trackObj.getWorldPosition(this.tmpPos);
        state.patch({ selectedSolarBody: cfg.bodyId });
        const halfSpan = this.isCanonicalSolar ? getSolarTargetHalfSpan(cfg.bodyId, physical) : 0;
        const dist = computePortraitCompensatedDistance(cfg.offset(physical), halfSpan, width, height, fov);
        ctx.flyToSolarTarget?.(
          this.tmpPos,
          cfg.bodyId,
          dist,
          targetEntry.bias,
        );
        return;
      }
    }
    if (!this.isCanonicalSolar) {
      this.frameExoplanetPreset(state.solarFramePreset, physical, ctx);
      return;
    }
    const overviewDist = computePortraitCompensatedDistance(cfg.offset(physical), 0, width, height, fov);
    ctx.flyToPoint(this.tmpOrigin.set(0, 0, 0), overviewDist);
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    const presetSwapped = this.syncActiveStarSystem(state);

    if (state.solarYearsRev !== this.lastSolarYearsRev) {
      this.localSolarYears = state.solarYears;
      this.lastSolarYearsRev = state.solarYearsRev;
    }
    if (Math.abs(state.lightPulseHours - this.lastSolarStorePulse) > 1e-4) {
      this.localLightPulseHours = state.lightPulseHours;
      this.lastSolarStorePulse = state.lightPulseHours;
    }

    const activeDuration = this.isCanonicalSolar
      ? SYSTEM_DURATION.solar
      : Math.max(0.01, this.renderedPreset.durationYears);
    if (state.solarPlaying) {
      const stepDt = Math.min(Math.max(dt, 0), 0.05);
      // solarSpeed is expressed directly in Earth days per second (1.0 = 1 Earth day / s)
      if (this.isCanonicalSolar) {
        const minSolarYears = SOLAR_ERA_RANGES["real-2026"][0];
        const solarSpan = activeDuration - minSolarYears;
        this.localSolarYears =
          minSolarYears +
          THREE.MathUtils.euclideanModulo(
            this.localSolarYears + (stepDt * state.solarSpeed) / 365.256 - minSolarYears,
            solarSpan,
          );
      } else {
        const effectiveSolarDaysPerSecond = state.solarSpeed * this.exoSpeedScale;
        this.localExoYears =
          (this.localExoYears + (stepDt * effectiveSolarDaysPerSecond) / 365.256) % activeDuration;
      }
    }
    if (this.isCanonicalSolar && state.lightPulseActive) {
      this.localLightPulseHours = advanceRedCoastLightPulseHours(
        this.localLightPulseHours,
        dt,
      );
    }
    syncRedCoastConsequence(
      this.localLightPulseHours,
      state.lightPulseActive,
      this.isCanonicalSolar,
      state.testMode,
    );
    const pulseChanged =
      Math.abs(this.localLightPulseHours - this.lastSolarStorePulse) > 1e-6;
    if (
      this.isCanonicalSolar &&
      (state.solarPlaying || (state.lightPulseActive && pulseChanged))
    ) {
      const nowMs = performance.now();
      if (nowMs - this.lastSolarStoreSyncMs > 90) {
        this.lastSolarStoreSyncMs = nowMs;
        this.lastSolarStorePulse = this.localLightPulseHours;
        const derivedEra = solarEraForYears(this.localSolarYears);
        if (derivedEra !== state.solarEra) {
          useObservatoryStore.setState({
            solarYears: this.localSolarYears,
            solarEra: derivedEra,
            lightPulseHours: this.localLightPulseHours,
          });
        } else {
          useObservatoryStore.setState({
            solarYears: this.localSolarYears,
            lightPulseHours: this.localLightPulseHours,
          });
        }
      }
    }

    const solarYears = this.isCanonicalSolar ? this.localSolarYears : this.localExoYears;
    const physical = state.solarPhysicalScale;
    const activeTargets = this.getActiveTargets();
    const selectedEntry = activeTargets.get(state.selectedSolarBody);
    this.syncLayerVisibility(state);
    const scaleChanged = physical !== this.lastPhysical;
    if (scaleChanged && selectedEntry) {
      this.getTrackObject(selectedEntry).updateWorldMatrix(true, false);
    }
    if (scaleChanged) {
      this.lastPhysical = physical;
      this.planets.applyScaleAndRebuildOrbits(physical);
      this.exoRenderer?.applyScale(physical);
      this.zodiacalRing.scale.setScalar(physical ? solarScaleRadius(4.2, true) / 19.5 : 1.0);
      this.applyCameraScaleLimits(ctx, physical, state.selectedSolarBody);
    } else if (state.selectedSolarBody !== this.lastCameraLimitBody || this.isCanonicalSolar !== this.lastCameraLimitCanonical) {
      this.applyCameraScaleLimits(ctx, physical, state.selectedSolarBody);
    }

    const needSolarPosUpdate =
      presetSwapped ||
      !Number.isFinite(this.lastSolarYears) ||
      Math.abs(solarYears - this.lastSolarYears) > 1e-9 ||
      scaleChanged;

    if (!this.isCanonicalSolar && this.exoRenderer) {
      if (needSolarPosUpdate) {
        this.lastSolarYears = solarYears;
        this.exoRenderer.updatePositions(solarYears, physical);
        this.exoRenderer.getPrimaryStarPosition(this.primaryLight.position);
      }
      this.exoRenderer.updateSpin(dt, solarYears, state.solarPlaying, state.solarSpeed);

      if (scaleChanged) {
        if (state.solarFramePreset) {
          this.handleSolarFramePreset(state, ctx);
        } else {
          const entry = activeTargets.get(state.selectedSolarBody);
          if (entry) {
            const trackObj = this.getTrackObject(entry);
            trackObj.updateWorldMatrix(true, false);
            trackObj.getWorldPosition(this.tmpPos);
            this.flyToSolarEntry(state.selectedSolarBody, entry, physical, ctx);
          }
        }
      }

      if (state.solarFrameCounter !== this.lastFrameCounter) {
        this.lastFrameCounter = state.solarFrameCounter;
        this.handleSolarFramePreset(state, ctx);
      } else if (presetSwapped) {
        this.frameExoplanetPreset(state.solarFramePreset ?? "full", physical, ctx);
      }

      this.exoRenderer.updateOpticalScaling(
        ctx.getCameraPosition(this.tmpCam),
        state.selectedSolarBody,
        state.solarFramePreset,
        physical,
        this.camera.fov,
        ctx.viewportH,
      );
      this.exoRenderer.emitLabels(state, ctx, labelsOut);
      return;
    }

    if (needSolarPosUpdate) {
      this.lastSolarYears = solarYears;
      const snap = systemSnapshot("solar", solarYears);
      this.planets.updatePositions(snap.bodies, solarYears, physical, state.solarSpeed);
      this.solarRoot.updateMatrixWorld(true);
    }

    // Apply optical scaling BEFORE eclipse uniforms & era megastructures so shadow shaders,
    // bunker clusters, umbra cones, and Doomsday Fleet use this frame's live optical scale factors.
    this.planets.updateOpticalScaling(
      ctx.getCameraPosition(this.tmpCam),
      state.selectedSolarBody,
      state.solarFramePreset,
      physical,
      this.camera.fov,
      ctx.viewportH,
    );

    this.planets.updateSpinAndUniforms(
      dt,
      solarYears,
      state.solarPlaying,
      state.solarSpeed,
    );

    const earthRoot = this.planets.planetRoots.get("earth");
    const earthOptScale = earthRoot ? earthRoot.scale.x : 1;
    const earthRelScale = this.planets.getPlanetPhysicalScale("earth", physical) * earthOptScale;
    const earthPhysRadius = this.planets.planetSurfaces.get("earth")!.scale.x * earthOptScale;
    if (earthRoot) {
      this.earthInertialGroup.position.copy(earthRoot.position);
      this.earthInertialGroup.scale.setScalar(earthRelScale);
    }

    this.satellites.update(
      dt,
      solarYears,
      physical,
      scaleChanged,
      needSolarPosUpdate,
      earthRoot,
      earthPhysRadius,
      state,
    );
    if (state.solarEra !== "real-2026") {
      this.ensureErasLoaded();
    }
    this.eras?.update(
      dt,
      elapsed,
      solarYears,
      physical,
      this.planets.planetRoots,
      this.planets.planetSurfaces,
      state,
    );

    if (this.flyAfterScrub) {
      this.flyAfterScrub = false;
      this.onFlyToSelected(state, ctx);
    }
    // Always reframe active target or preset when toggling 1:1 physical vs logarithmic scale so camera never drops into empty space
    if (scaleChanged) {
      if (state.solarFramePreset) {
        this.handleSolarFramePreset(state, ctx);
      } else {
        const entry = this.targets.get(state.selectedSolarBody);
        if (entry) {
          const trackObj = this.getTrackObject(entry);
          trackObj.updateWorldMatrix(true, false);
          trackObj.getWorldPosition(this.tmpPos);
          this.flyToSolarEntry(state.selectedSolarBody, entry, physical, ctx);
        }
      }
    }

    if (state.solarFrameCounter !== this.lastFrameCounter) {
      this.lastFrameCounter = state.solarFrameCounter;
      this.handleSolarFramePreset(state, ctx);
    }

    // Hide zodiacal dust plane during presentationMode or close satellite/planet fly-tos
    const selEntry = this.targets.get(state.selectedSolarBody);
    let camDistToSel = 99;
    if (selEntry) {
      const trackObj = this.getTrackObject(selEntry);
      trackObj.updateWorldMatrix(true, false);
      trackObj.getWorldPosition(this.tmpPos);
      camDistToSel = ctx.getCameraPosition(this.tmpCam).distanceTo(this.tmpPos);
    }
    const zFade = state.presentationMode
      ? 0
      : THREE.MathUtils.smoothstep(camDistToSel, 2.2, 6.5);
    const zMat = this.zodiacalRing.material as THREE.ShaderMaterial;
    if (zMat.uniforms?.uFade) {
      zMat.uniforms.uFade.value = zFade;
    }
    this.zodiacalRing.visible = zFade > 0.002;

    let rVis = 0.85;
    if (state.lightPulseActive) {
      const cAu = this.localLightPulseHours * ASTRO.AU_PER_LIGHT_HOUR;
      rVis = Math.max(physical ? 0.05 : 0.85, solarScaleRadius(cAu, physical));
      const fadeIn = THREE.MathUtils.smoothstep(this.localLightPulseHours, 0, 0.06);
      const fadeOut = 1 - THREE.MathUtils.smoothstep(this.localLightPulseHours, 22.5, 26.0);
      this.lightPulseShell.visible = fadeOut > 0.01;
      this.lightPulseShell.scale.setScalar(rVis);
      const mat = this.lightPulseShell.material as THREE.ShaderMaterial;
      mat.uniforms.uOpacity.value = 0.24 * fadeIn * fadeOut;
    } else {
      this.lightPulseShell.visible = false;
    }

    emitSolarLabels(
      state,
      ctx,
      solarYears,
      rVis,
      this.lightPulseShell.visible,
      this.localLightPulseHours,
      this.planets,
      this.satellites,
      this.eras,
      labelsOut,
    );
  }

  getDiagnostics(state: ObservatoryState): SceneDiagnostics {
    const selectedPreset = getStarSystemPreset(
      state.activeStarSystemId,
      state.customStarSystem,
    );
    const selectedPresetHash = computeStarSystemHash(selectedPreset);
    const planetCount = this.isCanonicalSolar
      ? this.planets.planetRoots.size
      : (this.exoRenderer?.majorPlanetCount ?? 0);
    const expectedMinPlanets = this.isCanonicalSolar
      ? 8
      : Math.max(1, this.renderedPreset.planets.filter((p) => p.category === "major").length);
    const targetCount = this.getActiveTargets().size;
    const expectedMinTargets = this.isCanonicalSolar
      ? 10
      : this.renderedPreset.stars.length + expectedMinPlanets;
    const activeYears = this.isCanonicalSolar ? this.localSolarYears : this.localExoYears;
    const finiteYear = Number.isFinite(activeYears);
    const validEra =
      state.solarEra === "real-2026" ||
      state.solarEra === "crisis-deterrence" ||
      state.solarEra === "bunker-era";
    const presetSynced = this.renderedPresetHash === selectedPresetHash;
    const invariants: SceneDiagnostics["invariants"] = [
      {
        id: "solar.planets_loaded",
        ok: planetCount >= expectedMinPlanets,
        actual: planetCount,
        expected: `>= ${expectedMinPlanets} planets`,
        severity: "error",
      },
      {
        id: "solar.targets_registered",
        ok: targetCount >= expectedMinTargets,
        actual: targetCount,
        expected: `>= ${expectedMinTargets} selectable targets`,
        severity: "error",
      },
      {
        id: "solar.finite_year",
        ok: finiteYear,
        actual: Number(activeYears.toFixed(3)),
        expected: "finite simulation year",
        severity: "error",
      },
      {
        id: "solar.valid_era",
        ok: validEra,
        actual: state.solarEra,
        expected: "real-2026 | crisis-deterrence | bunker-era",
        severity: "error",
      },
      {
        id: "solar.star_system_synced",
        ok: presetSynced,
        actual: this.renderedPreset.id,
        expected: selectedPreset.id,
        severity: "error",
      },
    ];
    return {
      actId: this.actId,
      ready: !this.disposed && planetCount >= expectedMinPlanets && presetSynced,
      metrics: {
        renderedStarSystemId: this.renderedPreset.id,
        renderedStarSystemHash: this.renderedPresetHash,
        selectedStarSystemId: selectedPreset.id,
        selectedStarSystemHash: selectedPresetHash,
        starSystemPresetCount: listStarSystemPresets().length,
        planetCount,
        targetCount,
        solarEra: state.solarEra,
        solarYears: Number(activeYears.toFixed(3)),
        physicalScale: state.solarPhysicalScale,
        erasLoaded: Boolean(this.eras),
      },
      invariants,
    };
  }

  dispose(ctx: EngineContext): void {
    this.disposed = true;
    if (this.exoRenderer) {
      this.exoRenderer.dispose(ctx);
      this.exoRenderer = null;
    }
    ctx.disposeTree(this.group);
  }
}
