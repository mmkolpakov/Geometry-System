import rawActMeta from "../data/act-meta.v1.json" with { type: "json" };
import type { Locale } from "../state/observatoryStore";
import type { ActId } from "./actTypes";
import { ACT_MANIFEST } from "./acts.manifest";
import type { ObservatoryActMeta } from "./types";

interface ActMetaDocument {
  compactEpistemicLabels: Readonly<
    Record<ObservatoryActMeta["epistemic"], Record<Locale, string>>
  >;
  byId: Readonly<Record<ActId, ObservatoryActMeta>>;
  list: readonly ObservatoryActMeta[];
}

const actMeta = rawActMeta as ActMetaDocument;

export const COMPACT_EPISTEMIC_LABELS = actMeta.compactEpistemicLabels;
export const ACT_META_BY_ID = actMeta.byId;
export const OBSERVATORY_ACT_META: readonly ObservatoryActMeta[] = ACT_MANIFEST.map(
  ({ id }) => ACT_META_BY_ID[id],
);
