import atlas from "../data/saga-atlas.v1.json" with { type: "json" };
import type { ActId } from "./actTypes";
import type { Locale } from "../state/observatoryTypes";
type Phase = "object" | "process" | "scale";
type Labels = Record<Locale, string>;
type ClaritySpec = {
  scaleKind: "physical" | "topological";
  phases: Record<Phase, Labels>;
};
export const ABSTRACT_CLARITY_ACTS = atlas.abstractClarityActs as unknown as readonly ActId[];
export const ABSTRACT_CLARITY_SPECS = atlas.abstractClaritySpecs as unknown as Record<ActId, ClaritySpec>;
export function resolveClarityPhase(elapsedSec: number): Phase {
  return elapsedSec < 1.5 ? "object" : elapsedSec < 3.5 ? "process" : "scale";
}
