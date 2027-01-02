import manifest from "../data/mission-manifest.v1.json" with { type: "json" };
import { ACT_DEFAULT_TRACK } from "./acts.manifest";
import type { ActId, Locale, ObservatoryState } from "../state/observatoryStore";
import type { ClassroomMission, ClassroomMissionStep } from "../domain/importers/types";

export interface LocalizedClassroomMission {
  id: string;
  act: string;
  durationMin: number;
  audience: Record<Locale, string>;
  title: Record<Locale, string>;
  summary: Record<Locale, string>;
  steps: Array<{
    id: string;
    prompt: Record<Locale, string>;
    hint: Record<Locale, string>;
    query: string;
    checkKey?: string;
    checkMin?: number;
    checkMax?: number;
    checkEquals?: string | number | boolean;
  }>;
}
type ExpeditionStop = {
  actId: ActId;
  defaultTrack: string;
  voices: Record<Locale, string>;
};
type Manifest = {
  missions: LocalizedClassroomMission[];
  expedition: { stops: ExpeditionStop[] };
};
const data = manifest as unknown as Manifest;

export const BUILTIN_CLASSROOM_MISSIONS: readonly LocalizedClassroomMission[] = data.missions;
export const localizeBuiltinMission = (m: LocalizedClassroomMission, locale: Locale): ClassroomMission => ({
  id: m.id, title: m.title[locale], summary: m.summary[locale], audience: m.audience[locale],
  act: m.act, durationMin: m.durationMin,
  steps: m.steps.map(({ id, prompt, hint, ...step }) => ({ id, prompt: prompt[locale], hint: hint[locale], ...step })),
});
export const localizeClassroomMissions = (locale: Locale): ClassroomMission[] =>
  BUILTIN_CLASSROOM_MISSIONS.map((mission) => localizeBuiltinMission(mission, locale));

export function evaluateMissionStep(
  step: Pick<ClassroomMissionStep, "checkKey" | "checkMin" | "checkMax" | "checkEquals">,
  state: ObservatoryState,
): boolean {
  if (!step.checkKey) return false;
  const value = (state as unknown as Record<string, unknown>)[step.checkKey];
  if (step.checkEquals !== undefined) return value === step.checkEquals;
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  if (step.checkMin !== undefined && value < step.checkMin) return false;
  if (step.checkMax !== undefined && value > step.checkMax) return false;
  return step.checkMin !== undefined || step.checkMax !== undefined;
}
export const isMissionStepComplete = evaluateMissionStep;

export function resolveExpeditionStop(actId: ActId, locale: Locale): ExpeditionStop | undefined {
  void locale;
  const stop = data.expedition.stops.find((candidate) => candidate.actId === actId);
  return stop?.defaultTrack === ACT_DEFAULT_TRACK[actId] ? stop : undefined;
}
