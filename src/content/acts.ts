import rawActs from "../data/acts.v1.json" with { type: "json" };
import type { ObservatoryActSpec } from "./types";

export const OBSERVATORY_ACTS: readonly ObservatoryActSpec[] =
  rawActs as readonly ObservatoryActSpec[];
