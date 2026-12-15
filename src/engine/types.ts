/**
 * Authoritative 3D engine & scene controller contracts for Kontur Observatory (v4.0).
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
}

export interface ActEnvironmentConfig {
  selfLit?: boolean;
  ambientIntensity?: number;
  keyIntensity?: number;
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
  projectToScreen(pos: THREE.Vector3): ProjectedPoint;
  flyToPoint(worldPos: THREE.Vector3, offsetDist: number): void;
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
  registerStarShader(mat: THREE.ShaderMaterial): void;
}

export interface ISceneController {
  readonly actId: ActId;
  readonly group: THREE.Group;
  readonly camera: CameraPreset;
  getEnvironment?(state: ObservatoryState): ActEnvironmentConfig;
  onEnter?(ctx: EngineContext, state: ObservatoryState): void;
  onExit?(ctx: EngineContext): void;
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
  dispose(ctx: EngineContext): void;
}
