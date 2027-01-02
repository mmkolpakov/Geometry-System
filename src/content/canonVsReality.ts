import rawCanonReality from "../data/canon-vs-reality.v1.json" with { type: "json" };
import type { ActId, Locale } from "../state/observatoryStore";

export type CanonVerdict = "real" | "extrapolated" | "speculative";

export interface CanonRealityEntry {
  act: ActId;
  verdict: CanonVerdict;
  title: Record<Locale, string>;
  canon: Record<Locale, string>;
  reality2026: Record<Locale, string>;
  demoQuery: string;
}

interface CanonRealityDocument {
  verdictLabels: Record<Locale, Record<CanonVerdict, string>>;
  entries: readonly CanonRealityEntry[];
}

const canonReality = rawCanonReality as CanonRealityDocument;

export const CANON_VERDICT_LABELS = canonReality.verdictLabels;
export const CANON_VS_REALITY = canonReality.entries;
