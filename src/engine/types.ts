/**
 * Authoritative 3D engine & scene controller contracts for Ephemeris Observatory (v6.0).
 */

import type * as THREE from "three";
import type { ActId, ObservatoryState } from "../state/observatoryStore";
import type { EngineAssetRegistry } from "./assetRegistry";

export interface ScreenLabel {
  id: string;
  text: string;
  subtext?: string;
  x: number;
  y: number;
  visible: boolean;
  accent?: boolean;
  priority?: number;
  /** Screen-space activation point used by the accessible scene tree. */
  activateX?: number;
  activateY?: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
}

export interface CameraPreset {
  pos: [number, number, number];
  target: [number, number, number];
  fov?: number;
  near?: number;
  far?: number;
  minDistance?: number;
  maxDistance?: number;
  minPolarAngle?: number;
  maxPolarAngle?: number;
  enablePan?: boolean;
  zoomMode?: "distance" | "fov";
  minFov?: number;
  maxFov?: number;
  rotateSpeed?: number;
}

export interface ActEnvironmentConfig {
  selfLit?: boolean;
  ambientIntensity?: number;
  keyIntensity?: number;
  environmentIntensity?: number;
  environmentPreset?: "cosmic" | "pastoral";
  showAmbientStars?: boolean;
  showMilkyWay?: boolean;
  bloomStrength?: number;
  bloomThreshold?: number;
  toneMappingExposure?: number;
  shadowMapEnabled?: boolean;
  fog?: THREE.FogExp2 | null;
}

export interface EngineContext {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly assets: EngineAssetRegistry;
  readonly isSoftwareRenderer: boolean;
  readonly uGlobalTime: { value: number };
  readonly viewportW: number;
  readonly viewportH: number;
  projectToScreen(pos: THREE.Vector3): ProjectedPoint;
  flyToPoint(
    worldPos: THREE.Vector3,
    offsetDist: number,
    preferredDir?: THREE.Vector3,
  ): void;
  trackSubject?(
    targetId: string,
    worldPos: THREE.Vector3,
    offset: THREE.Vector3,
    fov?: number,
    instant?: boolean,
    lookOffset?: THREE.Vector3,
  ): void;
  flyToSolarTarget?(
    worldPos: THREE.Vector3,
    bodyId: string,
    offsetDist: number,
    bias?: "bunker" | "pluto" | "default",
  ): void;
  createStarMaterial(tempK: number): THREE.ShaderMaterial;
  createCoronaShell(tempK: number, scale?: number): THREE.Mesh;
  createCoronaSprite(
    tempK: number,
    scale: number,
    opacity?: number,
  ): THREE.Sprite;
  setCameraLimits(minDistance: number, maxDistance: number, near?: number): void;
  getCameraPosition(out: THREE.Vector3): THREE.Vector3;
  getCameraDirection?(out: THREE.Vector3): THREE.Vector3;
  getCameraFov?(): number;
  isCameraTransitioning?(): boolean;
  getCameraTransitionTargetId?(): string | null;
  aimCameraAtDirection(dir: THREE.Vector3, fov?: number, observerPos?: THREE.Vector3): void;
  refreshEnvironment?(): void;
  disposeTree(root: THREE.Group): void;
}

interface SceneInvariant {
  id: string;
  ok: boolean;
  actual: number | string | boolean;
  expected: string;
  severity: "error" | "warn";
}

export interface SceneDiagnostics {
  actId: ActId;
  ready: boolean;
  metrics: Record<string, number | string | boolean>;
  invariants: SceneInvariant[];
  assets?: {
    required: string[];
    loaded: string[];
    fallbackActive: boolean;
  } | undefined;
  layoutHash?: string | undefined;
}

export interface ISceneController {
  readonly actId: ActId;
  readonly group: THREE.Group;
  readonly camera: CameraPreset;
  getEnvironment?(state: ObservatoryState): ActEnvironmentConfig;
  getDiagnostics?(state: ObservatoryState): SceneDiagnostics;
  getClarityObservable?(): number;
  onEnter?(ctx: EngineContext, state: ObservatoryState): void;
  onCameraReset?(ctx: EngineContext, state: ObservatoryState): boolean;
  onExit?(ctx: EngineContext): void;
  onResize?(dpr: number): void;
  onGaiaLoaded?(points: THREE.Points): void;
  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    ctx: EngineContext,
    labelsOut: ScreenLabel[],
  ): void;
  onPick?(
    raycaster: THREE.Raycaster,
    state: ObservatoryState,
    ctx: EngineContext,
  ): boolean;
  onFlyToSelected?(state: ObservatoryState, ctx: EngineContext): void;
  getTrackedTargetPosition?(
    targetId: string,
    state: ObservatoryState,
    out: THREE.Vector3,
  ): boolean;
  getTrackedTargetOffset?(
    targetId: string,
    state: ObservatoryState,
    fallbackOffset: THREE.Vector3,
    out: THREE.Vector3,
  ): boolean;
  dispose(ctx: EngineContext): void;
}
