import {
  computePhotoidImpactFromExponent,
  computeTimeDilation,
} from "../domain/sagaPhysics";
import {
  getLiveConsequence,
  subscribeLiveConsequence,
  type LiveConsequenceSnapshot,
} from "../state/liveConsequence";
import { useObservatoryStore, type ActId, type ObservatoryState } from "../state/observatoryStore";
import { cosmicAudio, type AudioNarrativeContext } from "./cosmicAudio";
import { CUE_SHEET_V1 } from "./audio/motifs";

const clamp = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, v));

interface PhysicsCurve {
  input: [number, number];
  cutoffHz: [number, number];
  layerGain: [number, number];
}

function curveValue(
  curve: PhysicsCurve,
  value: number,
): { cutoffHz: number; layerGain: number } {
  const [inputMin, inputMax] = curve.input;
  const span = Math.max(Number.EPSILON, inputMax - inputMin);
  const ratio = clamp((Number.isFinite(value) ? value : inputMin) - inputMin, 0, span) / span;
  return {
    cutoffHz: curve.cutoffHz[0] + (curve.cutoffHz[1] - curve.cutoffHz[0]) * ratio,
    layerGain: curve.layerGain[0] + (curve.layerGain[1] - curve.layerGain[0]) * ratio,
  };
}

export function computePhysicsAudioModulation(
  state: ObservatoryState,
  tension = 0.35,
): {
  cutoffHz: number;
  tensionLayerGain: number;
  headroomGain: number;
} {
  const curves = CUE_SHEET_V1.physics as Record<string, PhysicsCurve>;
  let curve = curves.tension;
  let input = clamp(tension, 0, 1);
  if (state.act === "photoid-time") {
    if (state.photoidMode === "dilation") {
      curve = curves.dilationSpeedNines;
      input = state.dilationSpeedNines;
    } else {
      curve = curves.photoidSpeedNines;
      input = state.photoidSpeedNines;
    }
    const rs = curveValue(curves.dilationRsRatio, state.dilationRsRatio);
    const speed = curveValue(curve, input);
    speed.cutoffHz = speed.cutoffHz * 0.7 + rs.cutoffHz * 0.3;
    speed.layerGain = speed.layerGain * 0.7 + rs.layerGain * 0.3;
    return modulationResult(speed.cutoffHz, speed.layerGain, tension);
  }
  if (state.act === "dimensions") {
    const result = curveValue(curves.flattenProgress, state.flattenProgress);
    return modulationResult(result.cutoffHz, result.layerGain, tension);
  }
  if (state.act === "pocket-universe") {
    const result = curveValue(curves.pocketMassWithdrawnPct, state.pocketMassWithdrawnPct);
    return modulationResult(result.cutoffHz, result.layerGain, tension);
  }
  if (state.act === "geometry-cosmos") {
    const result = curveValue(curves.curvatureK, state.curvatureK);
    return modulationResult(result.cutoffHz, result.layerGain, tension);
  }
  const result = curveValue(curve, input);
  return modulationResult(result.cutoffHz, result.layerGain, tension);
}

function modulationResult(
  cutoffHz: number,
  tensionLayerGain: number,
  tension: number,
): {
  cutoffHz: number;
  tensionLayerGain: number;
  headroomGain: number;
} {
  const safeCutoff = clamp(Number.isFinite(cutoffHz) ? cutoffHz : 320, 320, 6400);
  const safeLayer = clamp(Number.isFinite(tensionLayerGain) ? tensionLayerGain : 0, 0, 1);
  const headroomGain = clamp(1 - safeLayer * 0.3 - clamp(tension, 0, 1) * 0.15, 0, 1);
  return { cutoffHz: safeCutoff, tensionLayerGain: safeLayer, headroomGain };
}

let prevTension = 0.25;
let lastClimaxMs = -Infinity;
let prevAct: ActId | null = null;
let lastConsequenceEventId = 0;

export function resetAudioSyncCache(): void {
  prevTension = 0.25;
  lastClimaxMs = -Infinity;
  prevAct = null;
  lastConsequenceEventId = 0;
}

export function handleLiveConsequenceAudio(
  snapshot: LiveConsequenceSnapshot | null,
  state: Pick<ObservatoryState, "act" | "testMode">,
): boolean {
  if (!snapshot) {
    lastConsequenceEventId = 0;
    return false;
  }
  if (state.testMode || snapshot.act !== state.act || !snapshot.audioCue) {
    return false;
  }
  if (snapshot.eventId <= lastConsequenceEventId) {
    return false;
  }
  lastConsequenceEventId = snapshot.eventId;
  if (!cosmicAudio.isEnabled()) {
    return false;
  }
  cosmicAudio.triggerPulse(snapshot.audioCue);
  return true;
}

// Subscribe once to discrete phase transitions (<= 0.5 Hz) so climax audio fires at exact physics impact.
subscribeLiveConsequence(() => {
  handleLiveConsequenceAudio(getLiveConsequence(), useObservatoryStore.getState());
});

function maybeTriggerClimax(
  act: ActId,
  tension: number,
  key: string,
): void {
  const now = performance.now();
  const actSwitched = prevAct !== null && prevAct !== act;
  prevAct = act;

  if (!cosmicAudio.isEnabled()) {
    return;
  }

  // Trigger dramatic tension swell only on rising edge without duplicating explicit UI triggers
  if (tension >= 0.86 && prevTension < 0.86 && now - lastClimaxMs > 5000 && !actSwitched) {
    lastClimaxMs = now;
    if (key) cosmicAudio.triggerPulse("braaam");
  }
}

export function syncAudioFromState(state: ObservatoryState): void {
  let tension = 0.25;
  let dilationFactor = 1;
  let climaxKey = "";
  let threeBodyChaos = 0;

  switch (state.act) {
    case "red-coast":
      tension = state.lightPulseActive ? 0.82 : 0.28;
      break;
    case "three-suns":
      threeBodyChaos = clamp(state.sim.lyapunovEst * 0.45, 0.1, 1);
      tension = clamp(
        state.triplePreset === "chaotic" ? Math.max(0.62, threeBodyChaos) : threeBodyChaos * 0.75,
        0.2,
        0.96,
      );
      break;
    case "surface-sky":
      threeBodyChaos =
        state.sim.sky.era === "scorching"
          ? 0.74
          : state.sim.sky.era === "frozen"
            ? 0.45
            : 0.24;
      tension = clamp(
        threeBodyChaos * 0.65 + (state.triplePlaying ? 0.18 : 0.06),
        0.14,
        0.85,
      );
      break;
    case "droplet-qcd": {
      const combat =
        state.dropletScenario === "battle" || state.dropletScenario === "swordholder";
      tension = combat ? 0.92 : 0.34;
      climaxKey = "";
      break;
    }
    case "dark-forest": {
      const expansion = clamp((state.radioYear - 1968) / 300, 0, 1);
      const speed = clamp(25 / Math.max(10, state.techDoublingYears), 0.2, 1);
      tension = clamp(0.32 + expansion * 0.34 + speed * 0.22, 0.3, 0.9);
      break;
    }
    case "photoid-time": {
      const impact = computePhotoidImpactFromExponent(
        state.photoidMassExp,
        state.photoidSpeedNines,
      );
      const isDilation = state.photoidMode === "dilation";
      const activeNines = isDilation
        ? state.dilationSpeedNines
        : state.photoidSpeedNines;
      const activeRs = isDilation ? state.dilationRsRatio : 0;
      const dil = computeTimeDilation(activeNines, activeRs);
      dilationFactor = 1 / Math.max(1e-6, dil.properTimeRate);
      tension = isDilation
        ? clamp(dil.beta * 0.85, 0.22, 0.92)
        : impact.energyExceedsBindingLowerBound
          ? 0.94
          : 0.42;
      if (isDilation && state.solarEra === "bunker-era" && state.dilationRsRatio >= 0.78) {
        tension = 0.42;
      }
      climaxKey = "";
      break;
    }
    case "geometry-cosmos":
      tension = clamp(
        Math.abs(state.curvatureK) * 0.42 + (state.warpMode ? state.warpBeta * 0.35 : 0),
        0.18,
        0.88,
      );
      break;
    case "dimensions":
      tension =
        state.dimMode === "flatten2d"
          ? clamp(0.5 + state.flattenProgress * 0.42, 0.36, 0.92)
          : 0.36;
      climaxKey = "";
      break;
    case "pocket-universe":
      tension = state.pocketMassWithdrawnPct > 21 ? 0.62 : 0.32;
      break;
    case "redemption-time":
      tension = clamp(0.42 + state.cccProgress * 0.48, 0.32, 0.92);
      break;
  }

  const beta =
    state.act === "geometry-cosmos" && state.warpMode
      ? Math.min(1.5, Math.abs(state.warpBeta))
      : state.act === "photoid-time"
        ? state.photoidMode === "strike"
          ? 1 - Math.pow(10, -state.photoidSpeedNines)
          : 1 - Math.pow(10, -state.dilationSpeedNines)
        : 0;
  const entropy =
    state.act === "redemption-time"
      ? Math.sin(state.cccProgress * Math.PI) * 0.65
      : state.act === "dimensions" && state.dimMode === "flatten2d"
        ? state.flattenProgress
        : 0;

  const context: AudioNarrativeContext = {
    act: state.act,
    era:
      state.act === "photoid-time" && state.solarEra === "bunker-era" && state.dilationRsRatio >= 0.78
        ? "black-domain"
        : state.solarEra,
    threeBodyChaos,
    dropletAttack: state.dropletScenario !== "inspect",
    beta,
    entropy,
    curvature: state.curvatureK,
    redCoastTransmitting: state.lightPulseActive,
    physicsModulation: computePhysicsAudioModulation(state, tension),
  };

  maybeTriggerClimax(state.act, tension, climaxKey);
  prevTension = tension;

  cosmicAudio.update(state.act, tension, dilationFactor, context);
}
