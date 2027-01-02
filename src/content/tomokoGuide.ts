import rawGuides from "../data/tomoko-guide.v1.json" with { type: "json" };
import {
  useObservatoryStore,
  type ActId,
  type Locale,
  type ObservatoryState,
  type SolarEra,
  type SolarFramePreset,
  type SurfaceAimTarget,
} from "../state/observatoryStore";

export type TomokoMood = "tea-ceremony" | "warning" | "elegy" | "cosmos";

export type TomokoHintAction =
  | {
      kind: "solarTimeline";
      years: number;
      era: SolarEra;
      body: string;
    }
  | { kind: "solarFrame"; preset: SolarFramePreset }
  | { kind: "lightPulse" }
  | { kind: "patch"; values: Partial<ObservatoryState> }
  | { kind: "aimSurface"; target: SurfaceAimTarget }
  | { kind: "cycleDropletScenario" }
  | { kind: "togglePhotoidMode" };

interface TomokoHint {
  id: string;
  label: Record<Locale, string>;
  tip: Record<Locale, string>;
  action?: TomokoHintAction;
}

export interface TomokoActGuide {
  mood: TomokoMood;
  greeting: Record<Locale, string>;
  hints: [TomokoHint, TomokoHint];
}

export function runTomokoHintAction(action: TomokoHintAction): void {
  const store = useObservatoryStore.getState();
  switch (action.kind) {
    case "solarTimeline":
      store.setSolarTimeline(action.years, action.era, action.body);
      store.requestFlyToSelected();
      break;
    case "solarFrame":
      store.requestSolarFrame(action.preset);
      break;
    case "lightPulse":
      store.patch({ lightPulseActive: true, lightPulseHours: 0.05 });
      break;
    case "patch":
      store.patch(action.values);
      break;
    case "aimSurface":
      store.requestSurfaceAim(action.target);
      break;
    case "cycleDropletScenario": {
      const next =
        store.dropletScenario === "battle"
          ? "swordholder"
          : store.dropletScenario === "swordholder"
            ? "inspect"
            : "battle";
      store.patch({ dropletView: "exterior", dropletScenario: next });
      break;
    }
    case "togglePhotoidMode":
      store.patch({
        photoidMode: store.photoidMode === "strike" ? "dilation" : "strike",
      });
      break;
  }
}

export { TOMOKO_UI } from "./tomokoUiStrings";

export const TOMOKO_ACT_GUIDES = rawGuides as unknown as Record<ActId, TomokoActGuide>;
export const TOMOKO_GUIDE = TOMOKO_ACT_GUIDES;
