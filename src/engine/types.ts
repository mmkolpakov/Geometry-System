/**
 * Shared 3D engine & scene controller contracts for Kontur Observatory.
 */

import type * as THREE from "three";
import type { ActId, ObservatoryState } from "../state/observatoryStore";

export interface ScreenLabel {
  id: string;
  text: string;
  subtext?: string;
  x: number;
  y: number;
  visible: boolean;
  accent?: boolean;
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
  showAmbientStars?: boolean;
  showMilkyWay?: boolean;
  bloomStrength?: number;
  fog?: THREE.FogExp2 | null;
}

export interface ActSceneController {
  readonly actId: ActId;
  readonly group: THREE.Group;
  getCameraPreset(): CameraPreset;
  getEnvironment?(): ActEnvironmentConfig;
  update(
    dt: number,
    elapsed: number,
    state: ObservatoryState,
    labelsOut: ScreenLabel[],
  ): void;
  getRaycastTargets?(): THREE.Object3D[];
  dispose(): void;
}
