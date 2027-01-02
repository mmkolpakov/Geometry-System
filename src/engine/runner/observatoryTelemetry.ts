import * as THREE from "three";
import { collectDomClarityMetrics, type EphemerisObsSnapshot } from "../observability";
import { buildHeroAnchorTelemetry } from "../observatoryHeroAnchor";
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
export function buildAuditSnapshot(
  deps: ObservatoryTelemetryDeps,
): ObservatoryAuditSnapshot {
  const info = deps.renderer.info;
  const target = deps.cameraRig.controls.target;
  const state = deps.getRenderedState();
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
