import * as THREE from "three";
import { collectDomClarityMetrics, type EphemerisObsSnapshot } from "../observability";
import { buildHeroAnchorTelemetry } from "../observatoryHeroAnchor";
import {
  evaluateTemporalFrameStability,
  getLookProfile,
  type LookProfile,
} from "../../data/lookProfiles";
import type { EngineAssetRegistry } from "../assetRegistry";
import type { ObservatoryCameraRig } from "../cameraRig";
import type { EnginePost } from "../enginePost";
import type { EngineSceneLoader } from "../engineSceneLoader";
import type { EngineContext, ScreenLabel, SceneDiagnostics } from "../types";
import type { ObservatoryState } from "../../state/observatoryStore";
import { runtimeTrace } from "../tracing/traceRing";
export interface ObservatoryAuditSnapshot {
  version: string;
  act: string;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  visibleLabelCount: number;
  ready: boolean;
  diagnostics: SceneDiagnostics | null;
  invariantsFailed: number;
  traceCounters: ReturnType<typeof runtimeTrace.getCounters>;
  profileSource: "bundled" | "imported";
  clarityBeat: unknown;
  lookProfile: LookProfile;
  temporalStability: ReturnType<typeof evaluateTemporalFrameStability>;
}
export interface ObservatoryTelemetryDeps {
  version: string;
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  cameraRig: ObservatoryCameraRig;
  ctx: EngineContext;
  post: EnginePost;
  assets: EngineAssetRegistry;
  sceneLoader: EngineSceneLoader;
  labels: readonly ScreenLabel[];
  getRenderedState: () => ObservatoryState;
  getRenderFrame: () => number;
  getProfileSource: () => "bundled" | "imported";
  getClarityBeat: () => unknown;
  glRendererName: string;
}

const TEMPORAL_WINDOW_SIZE = 24;

class TemporalFrameWindow {
  private readonly timeSec = new Float64Array(TEMPORAL_WINDOW_SIZE);
  private readonly meanLuma = new Float64Array(TEMPORAL_WINDOW_SIZE);
  private readonly exposure = new Float64Array(TEMPORAL_WINDOW_SIZE);
  private readonly clearColor = new THREE.Color();
  private count = 0;
  private cursor = 0;
  private lastFrame = -1;
  private lastAct: string | null = null;
  private result: ReturnType<typeof evaluateTemporalFrameStability> = {
    stable: true,
    flickerSpikes: 0,
    maxLumaStep: 0,
    maxExposureStep: 0,
  };

  read(
    renderer: THREE.WebGLRenderer,
    frame: number,
    act: string,
  ): ReturnType<typeof evaluateTemporalFrameStability> {
    if (act !== this.lastAct) {
      this.lastAct = act;
      this.count = 0;
      this.cursor = 0;
      this.lastFrame = -1;
    }
    if (frame !== this.lastFrame) {
      this.lastFrame = frame;
      renderer.getClearColor(this.clearColor);
      this.timeSec[this.cursor] = frame / 60;
      this.meanLuma[this.cursor] =
        this.clearColor.r * 0.2126 + this.clearColor.g * 0.7152 + this.clearColor.b * 0.0722;
      this.exposure[this.cursor] = Number.isFinite(renderer.toneMappingExposure)
        ? renderer.toneMappingExposure
        : 1;
      this.cursor = (this.cursor + 1) % TEMPORAL_WINDOW_SIZE;
      this.count = Math.min(this.count + 1, TEMPORAL_WINDOW_SIZE);
      const samples = new Array<{
        timeSec: number;
        meanLuma: number;
        exposure: number;
      }>(this.count);
      const start = this.count === TEMPORAL_WINDOW_SIZE ? this.cursor : 0;
      for (let index = 0; index < this.count; index++) {
        const slot = (start + index) % TEMPORAL_WINDOW_SIZE;
        samples[index] = {
          timeSec: this.timeSec[slot],
          meanLuma: this.meanLuma[slot],
          exposure: this.exposure[slot],
        };
      }
      this.result = evaluateTemporalFrameStability(samples);
    }
    return this.result;
  }
}

const temporalWindows = new WeakMap<ObservatoryTelemetryDeps, TemporalFrameWindow>();

function getTemporalWindow(deps: ObservatoryTelemetryDeps): TemporalFrameWindow {
  const existing = temporalWindows.get(deps);
  if (existing) return existing;
  const created = new TemporalFrameWindow();
  temporalWindows.set(deps, created);
  return created;
}
export function buildAuditSnapshot(
  deps: ObservatoryTelemetryDeps,
): ObservatoryAuditSnapshot {
  const info = deps.renderer.info;
  const target = deps.cameraRig.controls.target;
  const state = deps.getRenderedState();
  const lookProfile = getLookProfile(state.act);
  const temporalStability = getTemporalWindow(deps).read(
    deps.renderer,
    deps.getRenderFrame(),
    state.act,
  );
  const ctrl = deps.sceneLoader.controllers.get(state.act);
  let diagnostics: ObservatoryAuditSnapshot["diagnostics"] = null;
  let invariantsFailed = 0;
  let ready = Boolean(ctrl);
  if (ctrl?.getDiagnostics) {
    try {
      diagnostics = ctrl.getDiagnostics(state);
      ready = diagnostics.ready;
      invariantsFailed = diagnostics.invariants.filter(
        (invariant) => !invariant.ok && invariant.severity === "error",
      ).length;
    } catch (error) {
      runtimeTrace.emit({
        kind: "error",
        act: state.act,
        label: "scene:getDiagnostics",
        ok: false,
        detail: error instanceof Error ? error.message : String(error),
      });
      ready = false;
      invariantsFailed = 1;
    }
  }
  return {
    version: deps.version,
    act: state.act,
    drawCalls: deps.post.lastSceneDrawCalls || info.render.calls,
    triangles: deps.post.lastSceneTriangles || info.render.triangles,
    geometries: info.memory.geometries,
    textures: info.memory.textures,
    cameraPos: [
      Number(deps.camera.position.x.toFixed(3)),
      Number(deps.camera.position.y.toFixed(3)),
      Number(deps.camera.position.z.toFixed(3)),
    ],
    cameraTarget: [
      Number(target.x.toFixed(3)),
      Number(target.y.toFixed(3)),
      Number(target.z.toFixed(3)),
    ],
    visibleLabelCount: deps.labels.filter((label) => label.visible !== false).length,
    ready,
    diagnostics,
    invariantsFailed,
    traceCounters: runtimeTrace.getCounters(),
    profileSource: deps.getProfileSource(),
    clarityBeat: deps.getClarityBeat(),
    lookProfile,
    temporalStability,
  };
}
export function buildObsSnapshot(
  deps: ObservatoryTelemetryDeps,
): EphemerisObsSnapshot {
  const state = deps.getRenderedState();
  const info = deps.renderer.info;
  const perf = deps.post.buildPerfSnapshot();
  const average = perf.frameMsAvg;
  const heroTelemetry = buildHeroAnchorTelemetry(
    deps.sceneLoader.controllers.get(state.act),
    state,
    deps.camera,
    deps.post.viewportW,
    deps.post.viewportH,
  );
  return {
    version: deps.version,
    timestamp: new Date().toISOString(),
    renderFrame: deps.getRenderFrame(),
    act: state.act,
    depth: state.depth,
    locale: state.locale,
    presentationMode: state.presentationMode,
    stereoMode: state.stereoMode,
    xrPresenting: deps.renderer.xr.isPresenting,
    render: {
      backend: "webgl2",
      glRenderer: deps.glRendererName,
      isSoftwareRenderer: deps.ctx.isSoftwareRenderer,
      width: deps.post.viewportW,
      height: deps.post.viewportH,
      dpr: perf.dpr,
      drawCalls: deps.post.lastSceneDrawCalls || info.render.calls,
      triangles: deps.post.lastSceneTriangles || info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      shadowMapEnabled: deps.renderer.shadowMap.enabled,
      frameTimeMsAvg: average,
      frameTimeMsP95: perf.frameMsP95,
      fps: average > 0 ? Math.round(1000 / average) : 0,
      performanceMode: state.performanceMode,
      adaptiveDprScale: perf.adaptiveDprScale,
    },
    camera: {
      position: [
        Number(deps.camera.position.x.toFixed(3)),
        Number(deps.camera.position.y.toFixed(3)),
        Number(deps.camera.position.z.toFixed(3)),
      ],
      target: [
        Number(targetValue(deps.cameraRig.controls.target.x)),
        Number(targetValue(deps.cameraRig.controls.target.y)),
        Number(targetValue(deps.cameraRig.controls.target.z)),
      ],
      fov: Number(deps.camera.fov.toFixed(2)),
      near: Number(deps.camera.near.toFixed(4)),
      far: Number(deps.camera.far.toFixed(1)),
      transitioning: deps.cameraRig.isTransitioning(),
      transitionTargetId: deps.cameraRig.getTransitionTargetId(),
      viewOffsetY: deps.camera.view?.enabled ? deps.camera.view.offsetY : 0,
      viewOffsetEnabled: deps.camera.view?.enabled ?? false,
    },
    ...heroTelemetry,
    assets: deps.assets.getAssetTelemetry(),
    hud: collectDomClarityMetrics(),
  };
}
function targetValue(value: number): number {
  return Number(value.toFixed(3));
}
