import type { PulseSoundKind } from "../engine/cosmicAudio";
import type { ActId, Locale } from "./observatoryStore";

type ConsequenceSeverity = "calm" | "escalating" | "critical" | "memorial";

export interface LiveConsequenceSnapshot {
  act: ActId;
  phaseKey: string;
  eventId: number;
  severity: ConsequenceSeverity;
  audioCue?: PulseSoundKind;
  headline: Record<Locale, string>;
  subline: Record<Locale, string>;
}

type Listener = () => void;

let currentSnapshot: LiveConsequenceSnapshot | null = null;
let nextEventId = 1;
const actScratch = new Map<ActId, Map<string, string>>();
const listeners = new Set<Listener>();

function emit(): void {
  for (const fn of listeners) {
    fn();
  }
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
  return (
    currentSnapshot !== null &&
    currentSnapshot.act === act &&
    currentSnapshot.phaseKey === phaseKey
  );
}

export function publishLiveConsequence(
  input: Omit<LiveConsequenceSnapshot, "eventId">,
): LiveConsequenceSnapshot | null {
  if (
    currentSnapshot !== null &&
    currentSnapshot.act === input.act &&
    currentSnapshot.phaseKey === input.phaseKey
  ) {
    return null;
  }
  const next: LiveConsequenceSnapshot = {
    ...input,
    eventId: nextEventId++,
  };
  currentSnapshot = next;
  emit();
  return next;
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
  if (currentSnapshot === null) return;
  if (onlyAct && currentSnapshot.act !== onlyAct) return;
  currentSnapshot = null;
  emit();
}

export function resetLiveConsequenceForTests(): void {
  currentSnapshot = null;
  nextEventId = 1;
  actScratch.clear();
  emit();
}
