import { computeTimeDilation } from "../domain/sagaPhysics";
import type { ActId, ObservatoryState } from "../state/observatoryStore";
import { cosmicAudio, type AudioNarrativeContext } from "./cosmicAudio";

const clamp = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, v));

let prevTension = 0.25;
let lastClimaxMs = -Infinity;
let prevAct: ActId | null = null;
let prevDropletCombat = false;
let prevLightPulse = false;

export function resetAudioSyncCache(): void {
  prevTension = 0.25;
  lastClimaxMs = -Infinity;
  prevAct = null;
  prevDropletCombat = false;
  prevLightPulse = false;
}

function maybeTriggerClimax(
  act: ActId,
  tension: number,
  key: string,
  state: ObservatoryState,
): void {
  const now = performance.now();
  const actSwitched = prevAct !== null && prevAct !== act;
  prevAct = act;

  const isCombat =
    state.dropletScenario === "battle" || state.dropletScenario === "swordholder";

  if (!cosmicAudio.isEnabled()) {
    prevDropletCombat = isCombat;
    prevLightPulse = state.lightPulseActive;
    return;
  }

  // Trigger Red Coast Radio Beacon chime on fresh light-pulse activation
  if (state.lightPulseActive && !prevLightPulse && now - lastClimaxMs > 1800) {
    lastClimaxMs = now;
    cosmicAudio.triggerPulse("radio");
  }
  prevLightPulse = state.lightPulseActive;

  // Trigger deep Braaam when entering Droplet attack/swordholder state
  if (
    state.act === "droplet-qcd" &&
    isCombat &&
    !prevDropletCombat &&
    now - lastClimaxMs > 2500
  ) {
    lastClimaxMs = now;
    cosmicAudio.triggerPulse("braaam");
  }
  prevDropletCombat = isCombat;

  // Trigger dramatic tension swell only on rising edge without interrupting act change
  if (tension >= 0.84 && prevTension < 0.84 && now - lastClimaxMs > 4500 && !actSwitched) {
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
      climaxKey = combat ? "droplet" : "";
      break;
    }
    case "dark-forest": {
      const expansion = clamp((state.radioYear - 1968) / 300, 0, 1);
      const speed = clamp(25 / Math.max(10, state.techDoublingYears), 0.2, 1);
      tension = clamp(0.32 + expansion * 0.34 + speed * 0.22, 0.3, 0.9);
      break;
    }
    case "photoid-time": {
      const dil = computeTimeDilation(
        state.photoidSpeedNines,
        state.dilationRsRatio,
      );
      dilationFactor = 1 / Math.max(1e-6, dil.properTimeRate);
      tension = clamp(dil.beta * 0.92, 0.22, 0.98);
      if (state.solarEra === "bunker-era" && state.dilationRsRatio >= 0.78) {
        tension = 0.42;
      }
      climaxKey = state.photoidSpeedNines > 2.5 ? "photoid" : "";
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
      tension = state.dimMode === "flatten2d" ? clamp(0.5 + state.flattenProgress * 0.42, 0.36, 0.92) : 0.36;
      climaxKey = state.dimMode === "flatten2d" && state.flattenProgress > 0.7 ? "foil" : "";
      break;
    case "pocket-universe":
      tension = state.pocketMassWithdrawnPct > 50 ? 0.62 : 0.32;
      break;
    case "redemption-time":
      tension = clamp(0.42 + state.cccProgress * 0.48, 0.32, 0.92);
      break;
  }

  const context: AudioNarrativeContext = {
    act: state.act,
    era:
      state.act === "photoid-time" && state.solarEra === "bunker-era" && state.dilationRsRatio >= 0.78
        ? "black-domain"
        : state.solarEra,
    threeBodyChaos,
    dropletAttack: state.dropletScenario !== "inspect",
    curvature: state.curvatureK,
    redCoastTransmitting: state.lightPulseActive,
  };

  maybeTriggerClimax(state.act, tension, climaxKey, state);
  prevTension = tension;

  cosmicAudio.update(state.act, tension, dilationFactor, context);
}
