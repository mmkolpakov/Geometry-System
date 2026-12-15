/**
 * Change-detected synchronization between Observatory store state and Web Audio engine.
 */

import { computePhotoidImpact, computeTimeDilation } from "../domain/sagaPhysics";
import type { ActId, ObservatoryState } from "../state/observatoryStore";
import { cosmicAudio } from "./cosmicAudio";

let lastBraaamMs = 0;
let prevClimaxKey = "";
let prevAct: ActId | null = null;
let prevTension = -1;
let prevDilation = -1;

function maybeTriggerClimaxBraaam(key: string): void {
  const now = performance.now();
  if (now - lastBraaamMs < 4500) return;
  lastBraaamMs = now;
  if (key) cosmicAudio.triggerPulse("braaam");
}

function surfaceTension(state: ObservatoryState): number {
  const teq = state.sim?.sky?.equilibriumTempK ?? 285;
  return teq > 340 || teq < 210 ? 0.78 : 0.48;
}

export function syncAudioFromState(state: ObservatoryState): void {
  let dilationFactor = 1;
  let tension = 0.28;
  let climaxKey = "";

  if (state.act === "three-suns") {
    tension = state.triplePreset === "chaotic" ? 0.68 : 0.44;
  } else if (state.act === "surface-sky") {
    tension = surfaceTension(state);
  } else if (state.act === "droplet-qcd") {
    if (state.dropletView === "pasta") {
      tension = 0.65;
    } else if (state.dropletScenario === "battle" || state.dropletScenario === "swordholder") {
      tension = 0.86;
      climaxKey = `droplet-${state.dropletScenario}`;
    } else {
      tension = 0.35;
    }
  } else if (state.act === "photoid-time") {
    const massKg = Math.pow(10, state.photoidMassExp);
    const impact = computePhotoidImpact(massKg, state.photoidSpeedNines);
    const dil = computeTimeDilation(state.photoidSpeedNines, state.dilationRsRatio);
    dilationFactor = 1 / Math.max(1e-6, dil.properTimeRate);
    tension = Math.min(1, Math.log10(impact.gamma + 1) / 7 + state.dilationRsRatio * 0.45);
    if (impact.canUnbindSun) climaxKey = "photoid-unbind";
  } else if (state.act === "dimensions") {
    tension = state.dimMode === "flatten2d" ? 0.25 + state.flattenProgress * 0.72 : 0.52;
    if (state.dimMode === "flatten2d" && state.flattenProgress > 0.65) {
      climaxKey = "dim-flatten";
    }
  } else if (state.act === "pocket-universe") {
    tension = 0.2 + state.pocketMassWithdrawnPct / 50;
  }

  const actChanged = state.act !== prevAct;
  const tensionChanged = Math.abs(tension - prevTension) > 0.015;
  const dilationChanged =
    prevDilation <= 0 || Math.abs(dilationFactor - prevDilation) / prevDilation > 0.05;

  if (actChanged || tensionChanged || dilationChanged) {
    prevAct = state.act;
    prevTension = tension;
    prevDilation = dilationFactor;
    cosmicAudio.update(state.act, tension, dilationFactor);
  }

  if (climaxKey && climaxKey !== prevClimaxKey) {
    prevClimaxKey = climaxKey;
    maybeTriggerClimaxBraaam(climaxKey);
  } else if (!climaxKey) {
    prevClimaxKey = "";
  }
}

export function resetAudioSyncCache(): void {
  prevAct = null;
  prevTension = -1;
  prevDilation = -1;
  prevClimaxKey = "";
}
