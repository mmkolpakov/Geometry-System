import { useSyncExternalStore } from "react";
import {
  getLiveConsequence,
  subscribeLiveConsequence,
} from "../state/liveConsequence";
import {
  useObservatoryStore,
  type ActId,
  type ObservatoryState,
} from "../state/observatoryStore";

type ConsoleNudgeTrigger = "post-cta" | "idle" | "consequence";

export interface ConsoleNudgeState {
  active: boolean;
  staticHint: boolean;
  hasPip: boolean;
  triggerKey: ConsoleNudgeTrigger | null;
}

const STORAGE_KEY = "ephemeris:console:opened:v1";
const POST_CTA_DELAY_MS = 2200;
const ACT01_IDLE_DELAY_MS = 6500;
const OTHER_ACT_IDLE_DELAY_MS = 6000;
const CONSEQUENCE_DELAY_MS = 600;
const ACTIVE_DURATION_MS = 1300;
const COOLDOWN_MS = 8000;

const IDLE_STATE: ConsoleNudgeState = Object.freeze({
  active: false,
  staticHint: false,
  hasPip: false,
  triggerKey: null,
});

function readHasOpenedConsole(): boolean {
  try {
    return globalThis.sessionStorage?.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeHasOpenedConsole(): void {
  try {
    globalThis.sessionStorage?.setItem(STORAGE_KEY, "1");
  } catch {
    // Ignore storage errors in private browsing or restricted contexts.
  }
}

function prefersReducedMotion(): boolean {
  try {
    const win = globalThis.window;
    if (!win || typeof win.matchMedia !== "function") {
      return false;
    }
    return win.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function isSuppressed(state: ObservatoryState): boolean {
  return (
    state.testMode ||
    !state.hudCollapsed ||
    state.tomokoOpen ||
    state.tourOpen ||
    state.activeModal !== "none" ||
    state.presentationMode ||
    state.stereoMode !== "off"
  );
}

export function isConsequenceMilestonePhase(
  act: ActId,
  phaseKey: string,
): boolean {
  switch (act) {
    case "red-coast":
      return (
        phaseKey === "red-coast:sun-mars" ||
        phaseKey === "red-coast:proxima-reply"
      );
    case "three-suns":
      return phaseKey === "three-suns:chaotic";
    case "surface-sky":
      return phaseKey === "surface:syzygy";
    case "droplet-qcd":
      return phaseKey === "droplet:silence";
    case "dark-forest":
      return (
        phaseKey === "dark-forest:radiosphere-90ly" ||
        phaseKey === "dark-forest:spell-return"
      );
    case "photoid-time":
      return (
        phaseKey.startsWith("photoid:") && phaseKey.includes(":rupture:")
      );
    case "geometry-cosmos":
      return (
        phaseKey === "geometry:warp-deathline" ||
        phaseKey === "geometry:warp-subluminal" ||
        phaseKey === "geometry:gw" ||
        phaseKey === "geometry:hyperbolic" ||
        phaseKey === "geometry:spherical"
      );
    case "dimensions":
      return phaseKey === "dimensions:flattened";
    case "pocket-universe":
      return (
        phaseKey.startsWith("pocket:closed:") ||
        phaseKey.startsWith("pocket:open:")
      );
    case "redemption-time":
      return (
        phaseKey.startsWith("redemption:ccc-crossover:") ||
        phaseKey.startsWith("redemption:ccc-rebirth:")
      );
    default:
      return false;
  }
}

export interface ConsoleNudgeController {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ConsoleNudgeState;
}

export function createConsoleNudgeController(): ConsoleNudgeController {
  const listeners = new Set<() => void>();
  const nudgedPostCtaActs = new Set<ActId>();
  const nudgedIdleActs = new Set<ActId>();
  const nudgedConsequenceActs = new Set<ActId>();

  let snapshot: ConsoleNudgeState = IDLE_STATE;
  let hasOpenedConsole = false;
  let currentAct: ActId = useObservatoryStore.getState().act;
  let prevActDone = false;
  let lastNudgeAtMs = Number.NEGATIVE_INFINITY;

  let postCtaTimer: ReturnType<typeof setTimeout> | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  let consequenceTimer: ReturnType<typeof setTimeout> | null = null;
  let autoClearTimer: ReturnType<typeof setTimeout> | null = null;

  let unsubStore: (() => void) | null = null;
  let unsubConsequence: (() => void) | null = null;

  function emit(): void {
    for (const listener of listeners) {
      listener();
    }
  }

  function setSnapshot(next: ConsoleNudgeState): void {
    const normalized =
      !next.active && !next.staticHint && !next.hasPip && next.triggerKey === null
        ? IDLE_STATE
        : next;
    if (
      snapshot.active === normalized.active &&
      snapshot.staticHint === normalized.staticHint &&
      snapshot.hasPip === normalized.hasPip &&
      snapshot.triggerKey === normalized.triggerKey
    ) {
      return;
    }
    snapshot = normalized;
    emit();
  }

  function clearTimer(handle: ReturnType<typeof setTimeout> | null): null {
    if (handle !== null) {
      clearTimeout(handle);
    }
    return null;
  }

  function clearAllTimers(): void {
    postCtaTimer = clearTimer(postCtaTimer);
    idleTimer = clearTimer(idleTimer);
    consequenceTimer = clearTimer(consequenceTimer);
    autoClearTimer = clearTimer(autoClearTimer);
  }

  function fireNudge(trigger: ConsoleNudgeTrigger): void {
    const state = useObservatoryStore.getState();
    if (isSuppressed(state)) {
      return;
    }
    const isConsequence = trigger === "consequence";
    const nextHasPip = isConsequence ? true : snapshot.hasPip;

    if (prefersReducedMotion()) {
      autoClearTimer = clearTimer(autoClearTimer);
      setSnapshot({
        active: false,
        staticHint: true,
        hasPip: true,
        triggerKey: trigger,
      });
      return;
    }

    const now = Date.now();
    if (now - lastNudgeAtMs < COOLDOWN_MS) {
      if (isConsequence && !snapshot.hasPip) {
        setSnapshot({
          active: false,
          staticHint: false,
          hasPip: true,
          triggerKey: trigger,
        });
      }
      return;
    }

    lastNudgeAtMs = now;
    setSnapshot({
      active: true,
      staticHint: false,
      hasPip: nextHasPip,
      triggerKey: trigger,
    });

    autoClearTimer = clearTimer(autoClearTimer);
    autoClearTimer = setTimeout(() => {
      autoClearTimer = null;
      if (snapshot.hasPip) {
        setSnapshot({
          active: false,
          staticHint: false,
          hasPip: true,
          triggerKey: snapshot.triggerKey,
        });
      } else {
        setSnapshot(IDLE_STATE);
      }
    }, ACTIVE_DURATION_MS);
  }

  function scheduleIdleIfEligible(state: ObservatoryState): void {
    if (
      hasOpenedConsole ||
      Boolean(state.actActionDone[state.act]) ||
      nudgedIdleActs.has(state.act) ||
      idleTimer !== null ||
      postCtaTimer !== null
    ) {
      return;
    }
    const targetAct = state.act;
    const delayMs =
      targetAct === "red-coast" ? ACT01_IDLE_DELAY_MS : OTHER_ACT_IDLE_DELAY_MS;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      const latest = useObservatoryStore.getState();
      if (
        isSuppressed(latest) ||
        latest.act !== targetAct ||
        hasOpenedConsole ||
        Boolean(latest.actActionDone[targetAct])
      ) {
        return;
      }
      nudgedIdleActs.add(targetAct);
      fireNudge("idle");
    }, delayMs);
  }

  function syncFromStore(state: ObservatoryState): void {
    if (state.testMode) {
      clearAllTimers();
      setSnapshot(IDLE_STATE);
      return;
    }

    if (!state.hudCollapsed) {
      if (!hasOpenedConsole) {
        hasOpenedConsole = true;
        writeHasOpenedConsole();
      }
      clearAllTimers();
      setSnapshot(IDLE_STATE);
      return;
    }

    if (state.act !== currentAct) {
      currentAct = state.act;
      prevActDone = Boolean(state.actActionDone[currentAct]);
      clearAllTimers();
      setSnapshot(IDLE_STATE);
    }

    if (isSuppressed(state)) {
      clearAllTimers();
      setSnapshot(IDLE_STATE);
      return;
    }

    const isActDone = Boolean(state.actActionDone[currentAct]);
    if (isActDone && !prevActDone) {
      prevActDone = true;
      idleTimer = clearTimer(idleTimer);
      if (
        !hasOpenedConsole &&
        !nudgedPostCtaActs.has(currentAct) &&
        postCtaTimer === null
      ) {
        const targetAct = currentAct;
        postCtaTimer = setTimeout(() => {
          postCtaTimer = null;
          const latest = useObservatoryStore.getState();
          if (
            isSuppressed(latest) ||
            latest.act !== targetAct ||
            hasOpenedConsole ||
            !latest.actActionDone[targetAct]
          ) {
            return;
          }
          nudgedPostCtaActs.add(targetAct);
          fireNudge("post-cta");
        }, POST_CTA_DELAY_MS);
      }
    } else {
      prevActDone = isActDone;
    }

    scheduleIdleIfEligible(state);
  }

  function handleConsequenceChange(): void {
    const state = useObservatoryStore.getState();
    if (isSuppressed(state)) {
      return;
    }
    const live = getLiveConsequence();
    if (!live || live.act !== state.act) {
      return;
    }
    if (!isConsequenceMilestonePhase(live.act, live.phaseKey)) {
      return;
    }
    if (nudgedConsequenceActs.has(live.act) || consequenceTimer !== null) {
      return;
    }
    const targetAct = live.act;
    consequenceTimer = setTimeout(() => {
      consequenceTimer = null;
      const latest = useObservatoryStore.getState();
      if (isSuppressed(latest) || latest.act !== targetAct) {
        return;
      }
      nudgedConsequenceActs.add(targetAct);
      fireNudge("consequence");
    }, CONSEQUENCE_DELAY_MS);
  }

  function attach(): void {
    const initial = useObservatoryStore.getState();
    currentAct = initial.act;
    prevActDone = Boolean(initial.actActionDone[currentAct]);
    hasOpenedConsole = initial.testMode ? false : readHasOpenedConsole();

    unsubStore = useObservatoryStore.subscribe((state) => {
      syncFromStore(state);
    });
    unsubConsequence = subscribeLiveConsequence(() => {
      handleConsequenceChange();
    });
    syncFromStore(initial);
  }

  function detach(): void {
    clearAllTimers();
    unsubStore?.();
    unsubStore = null;
    unsubConsequence?.();
    unsubConsequence = null;
    snapshot = IDLE_STATE;
  }

  return {
    subscribe(listener: () => void): () => void {
      const wasEmpty = listeners.size === 0;
      listeners.add(listener);
      if (wasEmpty) {
        attach();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          detach();
        }
      };
    },
    getSnapshot(): ConsoleNudgeState {
      return snapshot;
    },
  };
}

const sharedController = createConsoleNudgeController();

export function useConsoleNudge(): ConsoleNudgeState {
  return useSyncExternalStore(
    sharedController.subscribe,
    sharedController.getSnapshot,
    () => IDLE_STATE,
  );
}
