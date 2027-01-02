/**
 * Live runtime & DOM clarity observability for AI visual verification and Playwright QA (`v15.5+`).
 * Exposes `window.__EPHEMERIS_OBS__()` with zero heavy frame overhead unless queried.
 */
import type { AssetTelemetrySnapshot } from "./assetRegistry";
import type { SceneDiagnostics } from "./types";
import type { TraceCounters, TraceQueryOptions, TraceSnapshot } from "./tracing/traceRing";
export interface DomClarityMetrics {
  katexCount: number;
  katexClippedCount: number;
  chartCount: number;
  chartClippedCount: number;
  labelCount: number;
  labelOverlapCount: number;
  hudViewportCoveragePct: number;
}
export interface EphemerisObsSnapshot {
  version: string;
  timestamp: string;
  renderFrame: number;
  act: string;
  depth: string;
  locale: string;
  presentationMode: boolean;
  stereoMode?: string;
  xrPresenting?: boolean;
  render: {
    backend: "webgl2";
    glRenderer: string;
    isSoftwareRenderer: boolean;
    width: number;
    height: number;
    dpr: number;
    drawCalls: number;
    triangles: number;
    geometries: number;
    textures: number;
    shadowMapEnabled: boolean;
    frameTimeMsAvg: number;
    frameTimeMsP95: number;
    /** Instantaneous smoothed frame rate derived from the frame-time ring buffer. */
    fps: number;
    /** Active render governor mode (`auto` / `quality` / `eco`). */
    performanceMode: string;
    /** Current adaptive resolution scale chosen by the DRS governor (1.0 = no downscale). */
    adaptiveDprScale: number;
  };
  camera: {
    position: [number, number, number];
    target: [number, number, number];
    fov: number;
    near: number;
    far: number;
    transitioning: boolean;
    transitionTargetId: string | null;
    viewOffsetY: number;
    viewOffsetEnabled: boolean;
  };
  heroAnchor: [number, number, number] | null;
  heroAnchorKind: string;
  heroScreen: { x: number; y: number; visible: boolean } | null;
  heroAnchorError?: string;
  assets: AssetTelemetrySnapshot;
  hud: DomClarityMetrics;
}
function rectsOverlap(a: DOMRect, b: DOMRect, pad = 1): boolean {
  return !(
    a.right <= b.left + pad ||
    b.right <= a.left + pad ||
    a.bottom <= b.top + pad ||
    b.bottom <= a.top + pad
  );
}
function isClippedByAnyAncestor(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  if (el.scrollWidth > el.clientWidth + 2) return true;
  let insideVerticalScroller = false;
  let cur: Element | null = el.parentElement;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const cs = window.getComputedStyle(cur);
    const clipsX =
      cs.overflowX === "hidden" ||
      cs.overflowX === "auto" ||
      cs.overflowX === "scroll" ||
      cs.overflowX === "clip";
    const hardClipY = cs.overflowY === "hidden" || cs.overflowY === "clip";
    const scrollY = cs.overflowY === "auto" || cs.overflowY === "scroll";
    if (clipsX || hardClipY || scrollY) {
      const ancestorRect = cur.getBoundingClientRect();
      if (scrollY) {
        if (rect.height > ancestorRect.height + 2) {
          return true;
        }
        insideVerticalScroller = true;
      } else if (hardClipY && !insideVerticalScroller) {
        if (rect.bottom > ancestorRect.bottom + 2 || rect.top < ancestorRect.top - 2) {
          return true;
        }
      }
      if (clipsX && (rect.right > ancestorRect.right + 2 || rect.left < ancestorRect.left - 2)) {
        return true;
      }
    }
    cur = cur.parentElement;
  }
  return false;
}
export function collectDomClarityMetrics(): DomClarityMetrics {
  if (typeof document === "undefined") {
    return {
      katexCount: 0,
      katexClippedCount: 0,
      chartCount: 0,
      chartClippedCount: 0,
      labelCount: 0,
      labelOverlapCount: 0,
      hudViewportCoveragePct: 0,
    };
  }
  const katexNodes = Array.from(document.querySelectorAll(".katex-display"));
  let katexClippedCount = 0;
  for (const el of katexNodes) {
    if (isClippedByAnyAncestor(el)) {
      katexClippedCount++;
    }
  }
  const chartNodes = Array.from(document.querySelectorAll(".obs-card svg"));
  let chartClippedCount = 0;
  for (const el of chartNodes) {
    if (isClippedByAnyAncestor(el)) {
      chartClippedCount++;
    }
  }
  const labelRects: DOMRect[] = [];
  for (const el of document.querySelectorAll(".obs-label")) {
    const r = el.getBoundingClientRect();
    if (r.width > 1 && r.height > 1 && window.getComputedStyle(el).display !== "none") {
      labelRects.push(r);
    }
  }
  let labelOverlapCount = 0;
  for (let i = 0; i < labelRects.length; i++) {
    for (let j = i + 1; j < labelRects.length; j++) {
      if (rectsOverlap(labelRects[i], labelRects[j], 1)) {
        labelOverlapCount++;
      }
    }
  }
  let hudViewportCoveragePct = 0;
  const inspector = document.querySelector('[data-testid="observatory-inspector"]');
  if (inspector) {
    const ir = inspector.getBoundingClientRect();
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    hudViewportCoveragePct = Number((((ir.width * ir.height) / (vw * vh)) * 100).toFixed(1));
  }
  return {
    katexCount: katexNodes.length,
    katexClippedCount,
    chartCount: chartNodes.length,
    chartClippedCount,
    labelCount: labelRects.length,
    labelOverlapCount,
    hudViewportCoveragePct,
  };
}
declare global {
  interface Window {
      __EPHEMERIS_OBS__?: () => EphemerisObsSnapshot;
    __EPHEMERIS_TRACE__?: (opts?: TraceQueryOptions) => TraceSnapshot;
    __EPHEMERIS_CAMERA_ORBIT__?: (dThetaRad: number, dPhiRad?: number) => void;
    __EPHEMERIS_SETTLE_CAMERA__?: () => void;
    readonly __EPHEMERIS_AUDIT__?: {
      version: string;
      act: string;
      drawCalls: number;
      triangles: number;
      geometries: number;
      textures: number;
      cameraPos: [number, number, number];
      cameraTarget: [number, number, number];
      visibleLabelCount: number;
      ready?: boolean;
      diagnostics?: SceneDiagnostics | null;
      invariantsFailed?: number;
      traceCounters?: TraceCounters;
      profileSource?: "bundled" | "imported";
      lookProfile?: {
        lighting: {
          exposure: number;
          bloomStrength: number;
          bloomThreshold: number;
          keyToAmbientRatio: number;
        };
        background: {
          deepSpaceLumaFloor: number;
          environmentPreset: "cosmic" | "pastoral";
        };
        shots: readonly { id: string }[];
      };
      temporalStability?: {
        stable: boolean;
        flickerSpikes: number;
        maxLumaStep: number;
        maxExposureStep: number;
      };
      clarityBeat?: {
        act: string;
        phase: "object" | "process" | "scale";
        elapsedSec: number;
        visualCueId: string;
        observable3D: number;
      } | null;
    };
    /** Lazy render telemetry getter: zero per-frame allocation, fresh on every read. */
    readonly __EPHEMERIS_PERF__?: {
      fps: number;
      frameMsAvg: number;
      frameMsP95: number;
      dpr: number;
      drawCalls: number;
      triangles: number;
      performanceMode: string;
      adaptiveDprScale: number;
    };
  }
}
export function installObservabilityHook(provider: () => EphemerisObsSnapshot): () => void {
  if (typeof window === "undefined") return () => {};
  const owner = {};
  activeObservabilityOwner = owner;
  window.__EPHEMERIS_OBS__ = provider;
  const snapshot = provider();
  const audit = {
    version: snapshot.version,
    act: snapshot.act,
    drawCalls: snapshot.render.drawCalls,
    triangles: snapshot.render.triangles,
    geometries: snapshot.render.geometries,
    textures: snapshot.render.textures,
    cameraPos: snapshot.camera.position,
    cameraTarget: snapshot.camera.target,
    visibleLabelCount: 0,
  };
  Object.defineProperty(window, "__EPHEMERIS_AUDIT__", {
    configurable: true,
    value: audit,
  });
  return () => {
    if (activeObservabilityOwner === owner && window.__EPHEMERIS_OBS__ === provider) {
      delete window.__EPHEMERIS_OBS__;
      Reflect.deleteProperty(window, "__EPHEMERIS_AUDIT__");
      activeObservabilityOwner = null;
    }
  };
}
let activeObservabilityOwner: object | null = null;
