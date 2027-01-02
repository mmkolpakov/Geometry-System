import rawGlossary from "./glossary.v1.json" with { type: "json" };
import type { ActId, Locale } from "../state/observatoryStore";
export interface GlossaryTerm {
  id: string;
  acts: readonly ActId[];
  term: Record<Locale, string>;
  definition: Record<Locale, string>;
  symbolOrUnit: string;
}
export interface LocalizedGlossaryTerm extends Omit<GlossaryTerm, "term" | "definition"> {
  term: string;
  definition: string;
}
export const GLOSSARY_V1 = (rawGlossary.terms as unknown as GlossaryTerm[]);
export function getGlossaryForAct(actId: ActId, locale: Locale = "en"): LocalizedGlossaryTerm[] {
  return GLOSSARY_V1.filter((entry) => entry.acts.includes(actId)).map((entry) => ({
    ...entry, term: entry.term[locale], definition: entry.definition[locale],
  }));
}
