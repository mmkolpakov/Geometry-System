import type { ActId } from "./actTypes";
import type { Locale } from "../state/observatoryStore";

type LText = Record<Locale, string>;

interface CitationRef {
  label: string;
  url: string;
  year: string;
}

export interface ObservatoryActMeta {
  id: ActId;
  index: string;
  book: 1 | 2 | 3 | 4;
  epistemic: "verified" | "frontier-2026" | "fiction-bridge" | "book4-bridge";
  shortNav: LText;
  title: LText;
  cosmosMotif: LText;
}

export interface ObservatoryActSpec {
  id: ActId;
  index: string;
  book: 1 | 2 | 3 | 4;
  epistemic: "verified" | "frontier-2026" | "fiction-bridge" | "book4-bridge";
  shortNav: LText;
  title: LText;
  storyMotif: {
    cosmos: LText;
    book1: LText;
    trilogy: LText;
    redemption: LText;
  };
  l1: {
    hook: LText;
    copy: LText;
    tryAction: LText;
  };
  l2: {
    copy: LText;
    equations: readonly string[];
  };
  l3: {
    copy: LText;
    equations: readonly string[];
    citations: readonly CitationRef[];
  };
}
