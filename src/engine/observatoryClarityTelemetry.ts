import { ABSTRACT_CLARITY_ACTS, resolveClarityPhase } from "../content/abstractClarity";
import type { ActId } from "../state/observatoryStore";
import type { ObservatoryState } from "../state/observatoryStore";
import type { ISceneController } from "./types";

export type ClarityBeat = {
  act: ActId;
  phase: ReturnType<typeof resolveClarityPhase>;
  elapsedSec: number;
  visualCueId: string;
  observable3D: number;
};

export class ClarityTelemetryController {
  beat: ClarityBeat | null = null;
  private replayCounter = 0;
  private cycleStartSec = 0;
  private replayJustStarted = false;

  onActSwitch(elapsedSec: number): void { this.cycleStartSec = elapsedSec; }

  syncReplay(counter: number, elapsedSec: number): void {
    if (counter !== this.replayCounter) {
      this.replayCounter = counter;
      this.cycleStartSec = elapsedSec;
      this.replayJustStarted = true;
    }
  }

  cycleElapsed(elapsedSec: number): number { return Math.max(0, elapsedSec - this.cycleStartSec); }

  update(controller: ISceneController | undefined, state: ObservatoryState, elapsedSec: number): void {
    if (this.replayJustStarted) {
      this.replayJustStarted = false;
      const observable3D = controller?.getClarityObservable?.() ?? 0;
      this.beat = {
        act: state.act,
        phase: "object",
        elapsedSec: 0,
        visualCueId: `${state.act}-object`,
        observable3D,
      };
      return;
    }
    this.beat = updateClarityTelemetry(controller, state.act, elapsedSec);
  }
}

export function updateClarityTelemetry(
  controller: ISceneController | undefined,
  act: ActId,
  elapsedSec: number,
): ClarityBeat | null {
  if (!controller || !(ABSTRACT_CLARITY_ACTS as readonly string[]).includes(act)) return null;
  const t = Math.max(0, Math.min(5, elapsedSec));
  const phase = resolveClarityPhase(t);
  const observable3D = controller.getClarityObservable?.();
  if (typeof observable3D !== "number" || !Number.isFinite(observable3D)) return null;
  return { act, phase, elapsedSec: t, visualCueId: `${act}-${phase}`, observable3D: Number(observable3D.toFixed(5)) };
}
