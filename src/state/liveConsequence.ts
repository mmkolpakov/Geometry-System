import type { PulseSoundKind } from "../engine/cosmicAudio";
import type { ActId, Locale } from "./observatoryStore";

type ConsequenceSeverity = "calm" | "escalating" | "critical" | "memorial";

export const DEFAULT_CONSEQUENCE_MIN_DWELL_MS = 3600;

export interface LiveConsequenceSnapshot {
  act: ActId;
  phaseKey: string;
  eventId: number;
  severity: ConsequenceSeverity;
  audioCue?: PulseSoundKind;
  headline: Record<Locale, string>;
  subline: Record<Locale, string>;
}

type SnapshotPayload = Omit<LiveConsequenceSnapshot, "eventId">;

export type PublishLiveConsequenceInput = SnapshotPayload & {
  minDwellMs?: number;
  immediate?: boolean;
};

type Listener = () => void;

let currentSnapshot: LiveConsequenceSnapshot | null = null;
let shownAtMs = 0;
let pendingInput: SnapshotPayload | null = null;
let pendingTimer: ReturnType<typeof setTimeout> | null = null;
let nextEventId = 1;
const actScratch = new Map<ActId, Map<string, string>>();
const listeners = new Set<Listener>();

function emit(): void {
  for (const fn of listeners) {
    fn();
  }
}

function matchesPhase(
  target: Pick<LiveConsequenceSnapshot, "act" | "phaseKey"> | null,
  act: ActId,
  phaseKey: string,
): boolean {
  return target !== null && target.act === act && target.phaseKey === phaseKey;
}

function cancelPending(): void {
  if (pendingTimer !== null) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  pendingInput = null;
}

function commitSnapshot(payload: SnapshotPayload): LiveConsequenceSnapshot {
  cancelPending();
  const next: LiveConsequenceSnapshot = { ...payload, eventId: nextEventId++ };
  currentSnapshot = next;
  shownAtMs = Date.now();
  emit();
  return next;
}

export function getLiveConsequence(): LiveConsequenceSnapshot | null {
  return currentSnapshot;
}

export function subscribeLiveConsequence(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isCurrentConsequencePhase(act: ActId, phaseKey: string): boolean {
  return matchesPhase(pendingInput ?? currentSnapshot, act, phaseKey);
}

export function publishLiveConsequence(
  input: PublishLiveConsequenceInput,
): LiveConsequenceSnapshot | null {
  const { minDwellMs, immediate, ...payload } = input;
  const dwellMs = Math.max(0, minDwellMs ?? DEFAULT_CONSEQUENCE_MIN_DWELL_MS);

  // Returning to the currently visible phase cancels any pending transition (chatter suppression).
  if (matchesPhase(currentSnapshot, payload.act, payload.phaseKey)) {
    cancelPending();
    return null;
  }

  const elapsedMs = Date.now() - shownAtMs;
  if (
    currentSnapshot === null ||
    currentSnapshot.act !== payload.act ||
    immediate === true ||
    dwellMs === 0 ||
    elapsedMs >= dwellMs
  ) {
    return commitSnapshot(payload);
  }

  if (matchesPhase(pendingInput, payload.act, payload.phaseKey)) {
    return null;
  }

  cancelPending();
  pendingInput = payload;
  pendingTimer = setTimeout(() => {
    pendingTimer = null;
    const queued = pendingInput;
    pendingInput = null;
    if (!queued) return;
    if (currentSnapshot !== null && currentSnapshot.act !== queued.act) return;
    if (matchesPhase(currentSnapshot, queued.act, queued.phaseKey)) return;
    commitSnapshot(queued);
  }, Math.max(1, dwellMs - elapsedMs));
  return null;
}

export function getConsequenceState(act: ActId, key: string): string {
  return actScratch.get(act)?.get(key) ?? "";
}

export function setConsequenceState(act: ActId, key: string, value: string): void {
  let bucket = actScratch.get(act);
  if (!bucket) {
    bucket = new Map<string, string>();
    actScratch.set(act, bucket);
  }
  bucket.set(key, value);
}

export function clearLiveConsequence(onlyAct?: ActId): void {
  if (onlyAct) actScratch.delete(onlyAct);
  else actScratch.clear();
  if (pendingInput && (!onlyAct || pendingInput.act === onlyAct)) {
    cancelPending();
  }
  if (currentSnapshot === null) return;
  if (onlyAct && currentSnapshot.act !== onlyAct) return;
  currentSnapshot = null;
  shownAtMs = 0;
  emit();
}

export function resetLiveConsequenceForTests(): void {
  cancelPending();
  currentSnapshot = null;
  shownAtMs = 0;
  nextEventId = 1;
  actScratch.clear();
  emit();
}
