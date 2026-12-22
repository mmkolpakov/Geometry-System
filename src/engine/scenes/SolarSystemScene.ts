/**
 * Act 01 — Solar System, Real 2026 Spacecraft GLBs, Major Moons, Ephemerides & Book Epochs.
 * Clean facade orchestrating SolarPlanetBuilder, SolarSatellitesController, SolarEraStructures,
 * and SolarLabels, with dynamic physical/overview camera limits & seamless scale transitions.
 */

import * as THREE from "three";
import { ASTRO, solarEraForYears } from "../../domain/constants";
import { kelvinToLinearRgb } from "../../domain/blackbody";
import { SYSTEM_DURATION, systemSnapshot } from "../../domain/systems";
import { useObservatoryStore, type ObservatoryState } from "../../state/observatoryStore";
import { createWaveShellMaterial } from "../shaders/factories";
import {
  getActCameraPreset,
  getActEnvironmentBase,
} from "../../data/sceneProfiles";
import {
  computeStarSystemHash,
  getStarSystemPreset,
  listStarSystemPresets,
  SOLAR_SYSTEM_PRESET,
  SOLAR_SYSTEM_PRESET_HASH,
} from "../../data/starSystems";
import type {
  ActEnvironmentConfig,
  CameraPreset,
  EngineContext,
  ISceneController,
  SceneDiagnostics,
  ScreenLabel,
} from "../types";
import type { SolarEraStructures } from "./solar/SolarEraStructures";
import { emitSolarLabels } from "./solar/SolarLabels";
import { SolarPlanetBuilder } from "./solar/SolarPlanetBuilder";
import { SolarSatellitesController } from "./solar/SolarSatellitesController";
import {
  isObjectTreeVisible,
  SOLAR_FRAME_CONFIG,
  solarScaleRadius,
  type TargetEntry,
} from "./solar/solarConfig";

export class SolarSystemScene implements ISceneController {
  readonly actId = "red-coast" as const;
  readonly group = new THREE.Group();
  readonly camera: CameraPreset = getActCameraPreset("red-coast");

  private readonly targets = new Map<string, TargetEntry>();
  private readonly planets: SolarPlanetBuilder;
  private readonly satellites: SolarSatellitesController;
  private readonly ctx: EngineContext;
  private eras: SolarEraStructures | null = null;
  private erasLoading: Promise<void> | null = null;
  private pendingFlyToBody: string | null = null;
  private disposed = false;
  private readonly earthInertialGroup = new THREE.Group();
  private readonly lightPulseShell: THREE.Mesh;
  private readonly zodiacalRing: THREE.Mesh;

  private lastPhysical = false;
  private lastSolarYears = Number.NaN;
  private lastFrameCounter = 0;

  private localSolarYears = useObservatoryStore.getState().solarYears;
  private localLightPulseHours = useObservatoryStore.getState().lightPulseHours;
  private lastSolarYearsRev = useObservatoryStore.getState().solarYearsRev;
  private lastSolarStorePulse = this.localLightPulseHours;
  private lastSolarStoreSyncMs = 0;
  private lastShowOrbits = true;

  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpCam = new THREE.Vector3();
  private readonly tmpOrigin = new THREE.Vector3(0, 0, 0);

  constructor(ctx: EngineContext) {
    const { assets } = ctx;

    this.group.add(new THREE.PointLight("#ffeed4", 2.75, 0, 0.34));

    this.planets = new SolarPlanetBuilder(this.group, ctx, this.targets);
    // Start Jupiter with the GRS-facing longitude visible. The source map places the oval at u~0.53.
    const jupiterSurface = this.planets.planetSurfaces.get("jupiter");
    if (jupiterSurface) {
      jupiterSurface.rotation.y = -0.53 * Math.PI * 2;
      if (jupiterSurface.material instanceof THREE.ShaderMaterial) {
        jupiterSurface.material.uniforms.uPlanetKind.value = 2;
      }
    }
    this.group.add(this.earthInertialGroup);
    // Physically motivated cool blue Earthshine bounce fill for LEO/MEO stations & space elevators
    const earthshineFill = new THREE.PointLight("#7eb6ff", 0.42, 1.35, 1.4);
    earthshineFill.position.set(0.08, -0.05, 0.08);
    this.earthInertialGroup.add(earthshineFill);
    this.ctx = ctx;
    this.satellites = new SolarSatellitesController(
      this.group,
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
    this.group.add(this.lightPulseShell);

    this.zodiacalRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 19.5, 96, 1),
      new THREE.ShaderMaterial({
        vertexShader: `
          varying vec2 vPosXZ;
          void main() {
            vPosXZ = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec2 vPosXZ;
          void main() {
            float r = length(vPosXZ);
            float t = clamp((r - 0.95) / (19.5 - 0.95), 0.0, 1.0);
            float radialFade = smoothstep(0.0, 0.35, t) * pow(max(0.0, 1.0 - t), 2.8);
            vec3 col = mix(vec3(0.76, 0.66, 0.52), vec3(0.36, 0.48, 0.68), t);
            gl_FragColor = vec4(col, radialFade * 0.012);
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
    this.group.add(this.zodiacalRing);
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
          this.group,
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

  onEnter(ctx: EngineContext, state: ObservatoryState): void {
    this.applyCameraScaleLimits(ctx, state.solarPhysicalScale);
    const effectiveOrbits = state.showSolarOrbits && !state.presentationMode;
    this.lastShowOrbits = effectiveOrbits;
    this.planets.setOrbitsVisible(effectiveOrbits);
    this.satellites.setOrbitsVisible(effectiveOrbits);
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
  }

  private applyCameraScaleLimits(ctx: EngineContext, physical: boolean): void {
    ctx.setCameraLimits(
      physical ? 0.004 : 0.05,
      physical ? 750 : 260,
      physical ? 0.0025 : 0.015,
    );
  }

  getTrackedTargetPosition(
    targetId: string,
    _state: ObservatoryState,
    out: THREE.Vector3,
  ): boolean {
    const entry = this.targets.get(targetId);
    if (!entry) return false;
    entry.object.getWorldPosition(out);
    return true;
  }

  onFlyToSelected(state: ObservatoryState, ctx: EngineContext): void {
    if (state.solarEra !== "real-2026") {
      this.ensureErasLoaded();
    }
    if (
      !this.eras &&
      state.solarEra !== "real-2026" &&
      !this.targets.has(state.selectedSolarBody)
    ) {
      this.pendingFlyToBody = state.selectedSolarBody;
      return;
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
    const entry = this.targets.get(state.selectedSolarBody);
    if (!entry) return;
    entry.object.updateWorldMatrix(true, false);
    entry.object.getWorldPosition(this.tmpPos);
    const sunR = state.solarPhysicalScale ? 0.068 : 0.78;
    // Guard: never fly camera inside the opaque Sun sphere if an async era target hasn't hydrated yet
    if (state.selectedSolarBody !== "sun" && this.tmpPos.length() < sunR * 1.15) {
      const fallback = this.targets.get(state.solarEra === "bunker-era" ? "jupiter" : "earth");
      if (!fallback) return;
      fallback.object.updateWorldMatrix(true, false);
      fallback.object.getWorldPosition(this.tmpPos);
      ctx.flyToSolarTarget?.(
        this.tmpPos,
        state.solarEra === "bunker-era" ? "jupiter" : "earth",
        fallback.flyDist(state.solarPhysicalScale),
        fallback.bias,
      );
      return;
    }
    ctx.flyToSolarTarget?.(
      this.tmpPos,
      state.selectedSolarBody,
      entry.flyDist(state.solarPhysicalScale),
      entry.bias,
    );
  }

  onPick(
    raycaster: THREE.Raycaster,
    state: ObservatoryState,
    ctx: EngineContext,
  ): boolean {
    const rawCandidates = [
      ...this.planets.getPickCandidates(),
      ...this.satellites.getPickCandidates(),
      ...(this.eras ? this.eras.getPickCandidates() : []),
    ];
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
    const entry = this.targets.get(bodyId);
    if (!entry) return false;
    state.patch({ selectedSolarBody: bodyId, solarFramePreset: null });
    entry.object.getWorldPosition(this.tmpPos);
    ctx.flyToSolarTarget?.(
      this.tmpPos,
      bodyId,
      entry.flyDist(state.solarPhysicalScale),
      entry.bias,
    );
    return true;
  }

  private handleSolarFramePreset(state: ObservatoryState, ctx: EngineContext): void {
    if (!state.solarFramePreset) return;
    const cfg = SOLAR_FRAME_CONFIG[state.solarFramePreset];
    if (!cfg) return;
    const physical = state.solarPhysicalScale;
    if (cfg.bodyId) {
      const targetEntry = this.targets.get(cfg.bodyId);
      if (targetEntry) {
        targetEntry.object.getWorldPosition(this.tmpPos);
        state.patch({ selectedSolarBody: cfg.bodyId });
        ctx.flyToSolarTarget?.(
          this.tmpPos,
          cfg.bodyId,
          cfg.offset(physical),
          targetEntry.bias,
        );
        return;
      }
    }
    ctx.flyToPoint(this.tmpOrigin.set(0, 0, 0), cfg.offset(physical));
  }

  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void {
    if (state.solarYearsRev !== this.lastSolarYearsRev) {
      this.localSolarYears = state.solarYears;
      this.lastSolarYearsRev = state.solarYearsRev;
    }
    if (Math.abs(state.lightPulseHours - this.lastSolarStorePulse) > 0.05) {
      this.localLightPulseHours = state.lightPulseHours;
      this.lastSolarStorePulse = state.lightPulseHours;
    }

    if (state.solarPlaying) {
      // solarSpeed is expressed directly in Earth days per second (1.0 = 1 Earth day / s)
      this.localSolarYears =
        (this.localSolarYears + (dt * state.solarSpeed) / 365.256) % SYSTEM_DURATION.solar;
    }
    if (state.lightPulseActive) {
      this.localLightPulseHours = (this.localLightPulseHours + dt * 2.2) % 26;
    }
    if (state.solarPlaying || state.lightPulseActive) {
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

    const solarYears = this.localSolarYears;
    const physical = state.solarPhysicalScale;
    const effectiveOrbits = state.showSolarOrbits && !state.presentationMode;
    if (effectiveOrbits !== this.lastShowOrbits) {
      this.lastShowOrbits = effectiveOrbits;
      this.planets.setOrbitsVisible(effectiveOrbits);
      this.satellites.setOrbitsVisible(effectiveOrbits);
    }
    const scaleChanged = physical !== this.lastPhysical;
    let prevCamDist = Number.POSITIVE_INFINITY;
    if (scaleChanged) {
      const entry = this.targets.get(state.selectedSolarBody);
      if (entry) {
        entry.object.updateWorldMatrix(true, false);
        entry.object.getWorldPosition(this.tmpPos);
        prevCamDist = ctx.getCameraPosition(this.tmpCam).distanceTo(this.tmpPos);
      }
    }
    if (scaleChanged) {
      this.lastPhysical = physical;
      this.planets.applyScaleAndRebuildOrbits(physical);
      this.zodiacalRing.scale.setScalar(
        physical ? solarScaleRadius(4.2, true) / 19.5 : 1.0,
      );
      this.applyCameraScaleLimits(ctx, physical);
    }

    const needSolarPosUpdate =
      !Number.isFinite(this.lastSolarYears) ||
      Math.abs(solarYears - this.lastSolarYears) > 1e-6 ||
      scaleChanged;

    if (needSolarPosUpdate) {
      this.lastSolarYears = solarYears;
      const snap = systemSnapshot("solar", solarYears);
      this.planets.updatePositions(snap.bodies, solarYears, physical, state.solarSpeed);
    }

    this.planets.updateSpinAndUniforms(
      dt,
      solarYears,
      state.solarPlaying,
      state.solarSpeed,
    );

    const earthRoot = this.planets.planetRoots.get("earth");
    const earthRelScale = this.planets.getPlanetPhysicalScale("earth", physical);
    const earthPhysRadius = earthRelScale * 0.145;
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

    // If scale toggled while inspecting a target up close, proportionally reframe so it doesn't vanish
    if (scaleChanged && prevCamDist < 2.5) {
      const entry = this.targets.get(state.selectedSolarBody);
      if (entry) {
        entry.object.getWorldPosition(this.tmpPos);
        ctx.flyToSolarTarget?.(
          this.tmpPos,
          state.selectedSolarBody,
          entry.flyDist(physical),
          entry.bias,
        );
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
      selEntry.object.getWorldPosition(this.tmpPos);
      camDistToSel = ctx.getCameraPosition(this.tmpCam).distanceTo(this.tmpPos);
    }
    this.zodiacalRing.visible = !state.presentationMode && camDistToSel > 1.8;

    let rVis = 0.85;
    if (state.lightPulseActive) {
      const cAu = this.localLightPulseHours * ASTRO.AU_PER_LIGHT_HOUR;
      rVis = Math.max(physical ? 0.05 : 0.85, solarScaleRadius(cAu, physical));
      const fadeIn = THREE.MathUtils.smoothstep(this.localLightPulseHours, 0, 1.4);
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
    const planetCount = this.planets.planetRoots.size;
    const targetCount = this.targets.size;
    const finiteYear = Number.isFinite(this.localSolarYears);
    const validEra =
      state.solarEra === "real-2026" ||
      state.solarEra === "crisis-deterrence" ||
      state.solarEra === "bunker-era";
    const invariants: SceneDiagnostics["invariants"] = [
      {
        id: "solar.planets_loaded",
        ok: planetCount >= 8,
        actual: planetCount,
        expected: ">= 8 planets",
        severity: "error",
      },
      {
        id: "solar.targets_registered",
        ok: targetCount >= 10,
        actual: targetCount,
        expected: ">= 10 selectable targets",
        severity: "error",
      },
      {
        id: "solar.finite_year",
        ok: finiteYear,
        actual: Number(this.localSolarYears.toFixed(3)),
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
    ];
    const selectedPreset = getStarSystemPreset(
      state.activeStarSystemId,
      state.customStarSystem,
    );
    return {
      actId: this.actId,
      ready: !this.disposed && planetCount >= 8,
      metrics: {
        renderedStarSystemId: SOLAR_SYSTEM_PRESET.id,
        renderedStarSystemHash: SOLAR_SYSTEM_PRESET_HASH,
        selectedStarSystemId: selectedPreset.id,
        selectedStarSystemHash: computeStarSystemHash(selectedPreset),
        starSystemPresetCount: listStarSystemPresets().length,
        planetCount,
        targetCount,
        solarEra: state.solarEra,
        solarYears: Number(this.localSolarYears.toFixed(3)),
        physicalScale: state.solarPhysicalScale,
        erasLoaded: Boolean(this.eras),
      },
      invariants,
    };
  }

  dispose(ctx: EngineContext): void {
    this.disposed = true;
    ctx.disposeTree(this.group);
  }
}
