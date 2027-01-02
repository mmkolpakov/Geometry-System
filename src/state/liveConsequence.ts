import type { PulseSoundKind } from "../engine/cosmicAudio";
import type { ActId } from "../content/actTypes";
import type { Locale } from "./observatoryTypes";

type ConsequenceSeverity = "calm" | "escalating" | "critical" | "memorial";
export const DEFAULT_CONSEQUENCE_MIN_DWELL_MS = 3600;
export interface LiveConsequenceSnapshot { act: ActId;
phaseKey: string;
eventId: number;
severity: ConsequenceSeverity;
audioCue?: PulseSoundKind;
headline: Record<Locale, string>;
subline: Record<Locale, string>;
}
type SnapshotPayload = Omit<LiveConsequenceSnapshot, "eventId">;
export type PublishLiveConsequenceInput = SnapshotPayload & { minDwellMs?: number; immediate?: boolean };
type Listener = () => void;
let currentSnapshot: LiveConsequenceSnapshot | null = null;
let shownAtMs = 0;
let pendingInput: SnapshotPayload | null = null;
let pendingTimer: ReturnType<typeof setTimeout> | null = null;
let nextEventId = 1;
const actScratch = new Map<ActId, Map<string, string>>();
const listeners = new Set<Listener>();
function emit(): void { for (const listener of listeners) listener(); }
function matches(target: Pick<LiveConsequenceSnapshot, "act" | "phaseKey"> | null, act: ActId, phaseKey: string): boolean { return target?.act === act && target.phaseKey === phaseKey;
}
function cancelPending(): void { if (pendingTimer !== null) clearTimeout(pendingTimer); pendingTimer = null; pendingInput = null; }
function commit(payload: SnapshotPayload): LiveConsequenceSnapshot { cancelPending();
const next = { ...payload, eventId: nextEventId++ };
currentSnapshot = next;
shownAtMs = Date.now();
emit();
return next;
}
export function getLiveConsequence(): LiveConsequenceSnapshot | null { return currentSnapshot; }
export function subscribeLiveConsequence(listener: Listener): () => void { listeners.add(listener); return () => listeners.delete(listener); }
export function isCurrentConsequencePhase(act: ActId, phaseKey: string): boolean { return matches(pendingInput ?? currentSnapshot, act, phaseKey); }
export function publishLiveConsequence(input: PublishLiveConsequenceInput): LiveConsequenceSnapshot | null {
  const { minDwellMs, immediate, ...payload } = input;
  const dwell = Math.max(0, minDwellMs ?? DEFAULT_CONSEQUENCE_MIN_DWELL_MS);
  if (matches(currentSnapshot, payload.act, payload.phaseKey)) { cancelPending(); return null; }
  const elapsed = Date.now() - shownAtMs;
  if (!currentSnapshot || currentSnapshot.act !== payload.act || immediate || dwell === 0 || elapsed >= dwell) return commit(payload);
  if (matches(pendingInput, payload.act, payload.phaseKey)) return null;
  cancelPending(); pendingInput = payload;
  pendingTimer = setTimeout(() => { pendingTimer = null;
const queued = pendingInput;
pendingInput = null;
if (!queued || currentSnapshot?.act !== queued.act || matches(currentSnapshot, queued.act, queued.phaseKey)) return;
commit(queued);
}, Math.max(1, dwell - elapsed));
  return null;
}
export function getConsequenceState(act: ActId, key: string): string { return actScratch.get(act)?.get(key) ?? ""; }
export function setConsequenceState(act: ActId, key: string, value: string): void { let bucket = actScratch.get(act);
if (!bucket) { bucket = new Map();
actScratch.set(act, bucket);
} bucket.set(key, value);
}
export function clearLiveConsequence(onlyAct?: ActId): void { if (onlyAct) actScratch.delete(onlyAct);
else actScratch.clear();
if (pendingInput && (!onlyAct || pendingInput.act === onlyAct)) cancelPending();
if (!currentSnapshot || (onlyAct && currentSnapshot.act !== onlyAct)) return;
currentSnapshot = null;
shownAtMs = 0;
emit();
}
export function resetLiveConsequenceForTests(): void { cancelPending();
currentSnapshot = null;
shownAtMs = 0;
nextEventId = 1;
actScratch.clear();
emit();
}

