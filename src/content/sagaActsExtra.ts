import rawSagaActs from "../data/saga-acts-extra.v1.json" with { type: "json" };
import type { ObservatoryActSpec } from "./types";

interface SagaActsDocument {
  DROPLET_QCD_ACT: ObservatoryActSpec;
  PHOTOID_TIME_ACT: ObservatoryActSpec;
  POCKET_UNIVERSE_ACT: ObservatoryActSpec;
  REDEMPTION_TIME_ACT: ObservatoryActSpec;
}

const sagaActs = rawSagaActs as SagaActsDocument;

export const DROPLET_QCD_ACT = sagaActs.DROPLET_QCD_ACT;
export const PHOTOID_TIME_ACT = sagaActs.PHOTOID_TIME_ACT;
export const POCKET_UNIVERSE_ACT = sagaActs.POCKET_UNIVERSE_ACT;
export const REDEMPTION_TIME_ACT = sagaActs.REDEMPTION_TIME_ACT;
