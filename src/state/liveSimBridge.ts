/**
 * Non-reactive live bridge between the 41.7 Hz N-body physics Web Worker and
 * 60 FPS Three.js scenes (Acts 02 & 03). Decouples WebGL kinematics from
 * React/Zustand telemetry reconciliation (~10 Hz).
 */
import type { ObservatoryState } from "./observatoryStore";

export type LiveSimFrame = Pick<
  ObservatoryState["sim"],
  | "time"
  | "bodies"
  | "ghostBodies"
  | "diagnostics"
  | "initialEnergy"
  | "energyDrift"
  | "angularDrift"
  | "twinRms"
  | "lyapunovEst"
  | "sky"
>;

let latestFrame: LiveSimFrame | null = null;

export function setLiveSimFrame(frame: LiveSimFrame | null): void {
  latestFrame = frame;
}

export function getLiveSimFrame(fallback: ObservatoryState["sim"]): LiveSimFrame {
  return latestFrame ?? fallback;
}
