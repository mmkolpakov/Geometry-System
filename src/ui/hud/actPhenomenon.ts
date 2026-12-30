import {
  computePhotoidImpactFromExponent,
  PHOTOID_CANONICAL_STRIKE,
} from "../../domain/sagaPhysics";
import type { PulseSoundKind } from "../../engine/cosmicAudio";
import type { PhysicsController } from "../../hooks/usePhysicsWorker";
import { clearLiveConsequence } from "../../state/liveConsequence";
import {
  parseObservatoryQuery,
  useObservatoryStore,
  type ActId,
  type ObservatoryState,
} from "../../state/observatoryStore";

export const ACT_AUTO_LIVE_MODE: Record<ActId, "interactive-trigger" | "auto-live"> = {
  "red-coast": "interactive-trigger",
  "three-suns": "auto-live",
  "surface-sky": "auto-live",
  "droplet-qcd": "auto-live",
  "dark-forest": "interactive-trigger",
  "photoid-time": "auto-live",
  "geometry-cosmos": "auto-live",
  dimensions: "auto-live",
  "pocket-universe": "interactive-trigger",
  "redemption-time": "auto-live",
};

const AUTO_LIVE_CONFLICT_PARAMS: Partial<Record<ActId, readonly string[]>> = {
  "three-suns": ["dv"],
  "surface-sky": ["dv"],
  "droplet-qcd": ["scenario", "pasta", "droplet"],
  "photoid-time": ["photoid", "mode"],
  "geometry-cosmos": ["warp", "gw", "k", "probe"],
  dimensions: ["dim", "dimObj", "flatten"],
  "pocket-universe": ["wd"],
  "redemption-time": ["act10", "redemption", "ccc"],
};

export function getActControlSignature(
  actId: ActId,
  state: ObservatoryState,
): string {
  switch (actId) {
    case "three-suns":
      return `${state.triplePlaying}:${state.tripleSpeed}:${state.perturbationVx}:${state.triplePreset}`;
    case "surface-sky":
      return `${state.triplePlaying}:${state.tripleSpeed}:${state.perturbationVx}:${state.triplePreset}:${state.surfaceAimTarget ?? ""}:${state.surfaceAimCounter}`;
    case "droplet-qcd":
      return `${state.dropletScenario}:${state.dropletView}`;
    case "photoid-time":
      return `${state.photoidMode}:${state.photoidFocus}:${state.photoidMassExp}:${state.photoidSpeedNines}:${state.photoidReplayCounter}`;
    case "geometry-cosmos":
      return `${state.warpMode}:${state.gwRipples}:${state.curvatureK.toFixed(2)}`;
    case "dimensions":
      return `${state.dimMode}:${state.dimObject}:${state.flattenAnimating}`;
    case "redemption-time":
      return `${state.act10View}:${state.cccProgress.toFixed(2)}`;
    case "red-coast":
    case "dark-forest":
    case "pocket-universe":
      return "";
    default: {
      const exhaustiveAct: never = actId;
      return exhaustiveAct;
    }
  }
}

export function shouldRunAutoLive(
  act: ActId,
  initialSig: string,
  state: ObservatoryState,
): boolean {
  return (
    state.act === act &&
    !isAutoLiveBlocked(state) &&
    !state.actActionDone[act] &&
    getActControlSignature(act, state) === initialSig
  );
}

export function hasAutoLiveDeepLinkConflict(actId: ActId, search: string): boolean {
  const params = new URLSearchParams(search);
  return (AUTO_LIVE_CONFLICT_PARAMS[actId] ?? []).some((key) => params.has(key));
}

function hasExplicitDeepLinkOverride(actId: ActId): boolean {
  if (typeof window === "undefined") return false;
  return hasAutoLiveDeepLinkConflict(actId, window.location.search);
}

function isAutoLiveBlocked(state: ObservatoryState): boolean {
  if (state.testMode) return true;
  if (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    return true;
  }
  return hasExplicitDeepLinkOverride(state.act);
}

export type ActPhenomenonOptions = {
  physics: PhysicsController;
  onPulseSound?: (kind?: PulseSoundKind) => void;
  allowCameraMove: boolean;
  replay?: boolean;
};

function playPulse(
  options: ActPhenomenonOptions,
  kind: PulseSoundKind,
): void {
  // Automatic starts have no user gesture. Replay buttons are explicit gestures even
  // though they intentionally keep the camera where the visitor left it.
  if (options.onPulseSound && (options.allowCameraMove || options.replay)) {
    options.onPulseSound(kind);
  }
}

export function applyStoryBeatQuery(query: string, actId?: ActId): void {
  const parsed = parseObservatoryQuery(query);
  delete parsed.locale;
  const aimTarget = parsed.surfaceAimTarget;
  const targetEra = parsed.solarEra;
  delete parsed.surfaceAimTarget;
  if (actId) {
    useObservatoryStore.getState().setAct(actId);
  }
  useObservatoryStore.getState().patch(parsed);
  if (targetEra) {
    const st = useObservatoryStore.getState();
    st.patch({ solarYearsRev: st.solarYearsRev + 1 });
    st.requestFlyToSelected();
  }
  if (aimTarget) {
    useObservatoryStore.getState().requestSurfaceAim(aimTarget);
  }
}

export function triggerActPhenomenon(
  actId: ActId,
  options: ActPhenomenonOptions,
): void {
  const { patch, requestDirectorPreset, requestPhotoidReplay, requestSolarFrame } =
    useObservatoryStore.getState();
  if (options.replay) {
    clearLiveConsequence(actId);
  }

  switch (actId) {
    case "red-coast":
      patch({
        lightPulseActive: true,
        lightPulseHours: 0,
        showSolarOrbits: true,
      });
      if (options.allowCameraMove) requestSolarFrame("outer");
      playPulse(options, "radio");
      break;
    case "three-suns":
      patch({ perturbationVx: 0.001, triplePlaying: true });
      options.physics.reset();
      playPulse(options, "chime");
      break;
    case "surface-sky":
      patch({ tripleSpeed: 2.2, triplePlaying: true });
      playPulse(options, "chime");
      break;
    case "droplet-qcd":
      patch({ dropletScenario: "battle", dropletView: "exterior" });
      if (options.allowCameraMove) requestDirectorPreset("waterdrop-mirror");
      playPulse(options, "vacuum-silence");
      break;
    case "dark-forest":
      patch({ radioYear: 2026 });
      playPulse(options, "radio");
      break;
    case "photoid-time": {
      // A passive timer must neither clobber a deep link nor rewind a running strike.
      const passive = !options.allowCameraMove && !options.replay;
      if (passive && hasExplicitDeepLinkOverride(actId)) return;
      const st = useObservatoryStore.getState();
      const impact = computePhotoidImpactFromExponent(
        st.photoidMassExp,
        st.photoidSpeedNines,
      );
      if (!options.replay) {
        patch({
          photoidMode: "strike",
          photoidFocus: "system",
          ...(impact.energyExceedsBindingLowerBound
            ? {}
            : {
                photoidMassExp: PHOTOID_CANONICAL_STRIKE.massExp,
                photoidSpeedNines: PHOTOID_CANONICAL_STRIKE.speedNines,
              }),
        });
      }
      if (!passive) requestPhotoidReplay();
      playPulse(options, "chirp");
      break;
    }
    case "geometry-cosmos":
      // Passive entry keeps the positively curved triangle as the hero. Warp is
      // an explicit user action or an explicit ?warp=1 deep link.
      if (options.allowCameraMove || options.replay) patch({ warpMode: true });
      playPulse(options, "chime");
      break;
    case "dimensions": {
      patch({
        dimMode: "flatten2d",
        flattenAnimating: true,
        flattenProgress: 0,
      });
      if (options.allowCameraMove) requestDirectorPreset("foil-scroll");
      playPulse(options, "glass-crunch");
      break;
    }
    case "pocket-universe":
      patch({ pocketMassWithdrawnPct: 24 });
      if (options.allowCameraMove) requestDirectorPreset("doorway");
      playPulse(options, "chime");
      break;
    case "redemption-time": {
      const passive = !options.allowCameraMove && !options.replay;
      if (passive && hasExplicitDeepLinkOverride(actId)) return;
      patch({ act10View: "ccc-aeons", cccProgress: 0.68 });
      if (options.allowCameraMove) requestDirectorPreset("aeon-horizon");
      playPulse(options, "chime");
      break;
    }
    default: {
      const exhaustiveAct: never = actId;
      return exhaustiveAct;
    }
  }
}

