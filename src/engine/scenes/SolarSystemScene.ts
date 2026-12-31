/**
 * Act 01 — Solar System, Real 2026 Spacecraft GLBs, Major Moons, Ephemerides & Book Epochs.
 * Clean facade orchestrating SolarPlanetBuilder, SolarSatellitesController, SolarEraStructures,
 * SolarCameraAndFocusController, and SolarLabels, with dynamic physical/overview camera limits.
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
} from "../../state/observatoryStore";
import { createWaveShellMaterial } from "../shaders/factories";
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
import {
  buildAuRod,
  measureAuRodScreenBounds,
  updateAuRod,
} from "./metrology/auRod";
import { PresetStarSystemRenderer } from "./solar/PresetStarSystemRenderer";
import { SolarCameraAndFocusController } from "./solar/SolarCameraAndFocusController";
import type { SolarEraStructures } from "./solar/SolarEraStructures";
import { emitSolarLabels } from "./solar/SolarLabels";
import { SolarPlanetBuilder } from "./solar/SolarPlanetBuilder";
import { SolarSatellitesController } from "./solar/SolarSatellitesController";
import { SolarTrueScaleLayer } from "./solar/SolarTrueScaleLayer";
import {
  buildPresetFrameConfig,
  SOLAR_FRAME_CONFIG,
  solarScaleRadius,
  type TargetEntry,
} from "./solar/solarConfig";
import {
  computePortraitCompensatedDistance,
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
  private readonly trueScaleLayer = new SolarTrueScaleLayer();
  private readonly exoRoot = new THREE.Group();
  private readonly primaryLight: THREE.PointLight;
  private readonly planets: SolarPlanetBuilder;
  private readonly satellites: SolarSatellitesController;
  private readonly cameraFocus: SolarCameraAndFocusController;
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
  private readonly auRod = buildAuRod();
  private lastPhysical = false;
  private lastSolarYears = Number.NaN;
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
  private readonly tmpCam = new THREE.Vector3();
  private readonly tmpCamDir = new THREE.Vector3();
  constructor(ctx: EngineContext) {
    const { assets } = ctx;

    this.primaryLight = new THREE.PointLight("#ffeed4", 3.0, 0, 0.34);
    this.group.add(this.primaryLight);
    this.group.add(this.solarRoot);
    this.group.add(this.exoRoot);
    this.exoRoot.visible = false;

    this.planets = new SolarPlanetBuilder(this.solarRoot, ctx, this.targets);
    this.solarRoot.add(this.auRod);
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
    this.cameraFocus = new SolarCameraAndFocusController({
      camera: this.camera,
      targets: this.targets,
      planets: this.planets,
      satellites: this.satellites,
      getEras: () => this.eras,
      getExoRenderer: () => this.exoRenderer,
      isCanonicalSolar: () => this.isCanonicalSolar,
      getRenderedPreset: () => this.renderedPreset,
      getActiveFrameConfig: () => this.activeFrameConfig,
      syncActiveStarSystem: (state) => this.syncActiveStarSystem(state),
      ensureErasLoaded: () => this.ensureErasLoaded(),
      getLastSolarYearsRev: () => this.lastSolarYearsRev,
      setFlyAfterScrub: (value) => {
        this.flyAfterScrub = value;
      },
      setPendingFlyToBody: (bodyId) => {
        this.pendingFlyToBody = bodyId;
      },
    });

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
    const effectiveOrbits = state.showSolarOrbits && !state.presentationMode;
    const showSecondary =
      effectiveOrbits &&
      !state.hudCollapsed &&
      this.shouldShowSecondaryOrbits(state);
    const showComets = effectiveOrbits && state.selectedSolarBody.startsWith("comet-");
    const showConstellations = !state.hudCollapsed && !state.presentationMode;
    const showDeepSpace = !this.isPureCinemaEntry(state);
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
  prepareTrueScaleRender(camera: THREE.PerspectiveCamera, target: THREE.Vector3): number | null {
    if (!this.isCanonicalSolar || !useObservatoryStore.getState().solarPhysicalScale) return null;
    return this.trueScaleLayer.begin(this.solarRoot, camera, target);
  }

  rebaseTrueScaleLabels(projection: import("../sceneLabels").LabelProjection): void {
    projection.transformWorldAnchors((point) => this.trueScaleLayer.transformLabelPoint(point));
  }
  finishTrueScaleRender(camera: THREE.PerspectiveCamera, target: THREE.Vector3): void {
    this.trueScaleLayer.end(this.solarRoot, camera, target);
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

  onCameraReset(ctx: EngineContext, state: ObservatoryState): boolean {
    return this.cameraFocus.onCameraReset(ctx, state);
  }

  onEnter(ctx: EngineContext, state: ObservatoryState): void {
    this.syncActiveStarSystem(state);
    if (!this.isCanonicalSolar) {
      this.cameraFocus.frameExoplanetPreset(
        state.solarFramePreset ?? "full",
        state.solarPhysicalScale,
        ctx,
      );
      this.cameraFocus.setLastFrameCounter(state.solarFrameCounter);
    } else if (this.cameraFocus.isDefaultEarthHero(state)) {
      this.localSolarYears = state.solarYears;
      this.lastSolarYears = state.solarYears;
    }
    this.syncLayerVisibility(state, true);
    if (this.isCanonicalSolar) {
      if (state.solarPhysicalScale !== this.lastPhysical) {
        this.lastPhysical = state.solarPhysicalScale;
        this.planets.applyScaleAndRebuildOrbits(state.solarPhysicalScale);
        this.zodiacalRing.scale.setScalar(
          state.solarPhysicalScale ? solarScaleRadius(4.2, true) / 19.5 : 1.0,
        );
        this.cameraFocus.applyCameraScaleLimits(ctx, state.solarPhysicalScale, state.selectedSolarBody);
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
        this.cameraFocus.frameDefaultEarthHero(ctx, state, true);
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

  clampCameraPose(
    camera: THREE.PerspectiveCamera,
    target: THREE.Vector3,
    state: ObservatoryState,
  ): void {
    this.cameraFocus.clampCameraPose(camera, target, state);
  }

  getTrackedTargetPosition(
    targetId: string,
    state: ObservatoryState,
    out: THREE.Vector3,
  ): boolean {
    return this.cameraFocus.getTrackedTargetPosition(targetId, state, out);
  }

  getTrackedTargetOffset(
    targetId: string,
    state: ObservatoryState,
    fallbackOffset: THREE.Vector3,
    out: THREE.Vector3,
  ): boolean {
    return this.cameraFocus.getTrackedTargetOffset(targetId, state, fallbackOffset, out);
  }

  onFlyToSelected(state: ObservatoryState, ctx: EngineContext): void {
    this.cameraFocus.onFlyToSelected(state, ctx);
  }

  onPick(
    raycaster: THREE.Raycaster,
    state: ObservatoryState,
    ctx: EngineContext,
  ): boolean {
    return this.cameraFocus.onPick(raycaster, state, ctx);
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
    const cameraTransitioning = ctx.isCameraTransitioning?.() ?? false;
    const transitionTargetId = ctx.getCameraTransitionTargetId?.() ?? null;
    const selectedEntry = this.cameraFocus.getActiveTargets().get(state.selectedSolarBody);
    this.syncLayerVisibility(state);
    const scaleChanged = physical !== this.lastPhysical;
    if (scaleChanged && selectedEntry) {
      this.cameraFocus.getTrackObject(selectedEntry).updateWorldMatrix(true, false);
    }
    if (scaleChanged) {
      this.lastPhysical = physical;
      this.planets.applyScaleAndRebuildOrbits(physical);
      this.exoRenderer?.applyScale(physical);
      this.zodiacalRing.scale.setScalar(physical ? solarScaleRadius(4.2, true) / 19.5 : 1.0);
      this.cameraFocus.applyCameraScaleLimits(ctx, physical, state.selectedSolarBody);
    } else {
      this.cameraFocus.syncCameraScaleLimitsIfNeeded(ctx, physical, state.selectedSolarBody);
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
        this.cameraFocus.reframeOnScaleChange(state, ctx);
      }
      this.cameraFocus.syncFramePresetCounter(state, ctx, presetSwapped);
      const exoCamDir = ctx.getCameraDirection ? ctx.getCameraDirection(this.tmpCamDir) : null;
      this.exoRenderer.updateOpticalScaling(
        ctx.getCameraPosition(this.tmpCam),
        state.selectedSolarBody,
        state.solarFramePreset,
        physical,
        this.camera.fov,
        ctx.viewportH,
        exoCamDir,
        ctx.viewportW,
        cameraTransitioning,
        transitionTargetId,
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
    const solarCamDir = ctx.getCameraDirection ? ctx.getCameraDirection(this.tmpCamDir) : null;
    this.planets.updateOpticalScaling(
      ctx.getCameraPosition(this.tmpCam),
      state.selectedSolarBody,
      state.solarFramePreset,
      physical,
      this.camera.fov,
      ctx.viewportH,
      solarCamDir,
      ctx.viewportW,
      cameraTransitioning,
      transitionTargetId,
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
      const earthDist = ctx.getCameraPosition(this.tmpCam).distanceTo(earthRoot.position);
      const orbitFade = this.isPureCinemaEntry(state)
        ? THREE.MathUtils.smoothstep(earthDist, 0.85, 2.5)
        : 1.0;
      this.planets.setOrbitOpacityFactor(orbitFade);
    } else {
      this.planets.setOrbitOpacityFactor(1.0);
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
      this.cameraFocus.reframeOnScaleChange(state, ctx);
    }
    this.cameraFocus.syncFramePresetCounter(state, ctx, false);

    // Hide zodiacal dust plane during presentationMode or close satellite/planet fly-tos
    const camDistToSel = this.cameraFocus.getDistanceToSelectedCanonicalTarget(state, ctx);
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

    this.auRod.visible = this.isCanonicalSolar;
    if (this.isCanonicalSolar) {
      updateAuRod(
        this.auRod,
        physical,
        ctx.getCameraPosition(this.tmpCam),
        ctx.getCameraDirection?.(this.tmpCamDir) ?? this.tmpCamDir.set(0, 0, -1),
        ctx.viewportW,
        ctx.viewportH,
        ctx.getCameraFov?.() ?? this.camera.fov ?? 44,
      );
      if (state.testMode) {
        measureAuRodScreenBounds(this.auRod, (point) => ctx.projectToScreen(point));
      }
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
    const targetCount = this.cameraFocus.getActiveTargets().size;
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
    const auBounds = this.auRod.userData.screenBounds as
      | { minX: number; maxX: number; minY: number; maxY: number }
      | undefined;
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
        auRodMinX: Number((auBounds?.minX ?? 0).toFixed(2)),
        auRodMaxX: Number((auBounds?.maxX ?? 0).toFixed(2)),
        auRodMinY: Number((auBounds?.minY ?? 0).toFixed(2)),
        auRodMaxY: Number((auBounds?.maxY ?? 0).toFixed(2)),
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
