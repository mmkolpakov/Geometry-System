import * as THREE from "three";
import { activateSolarLabel, resolvePickedLabelId } from "./cameraRig";
import type { ObservatoryState } from "../state/observatoryStore";
import type { EngineContext, ISceneController, ScreenLabel } from "./types";

export function activateObservatoryLabel(
  id: string,
  labels: readonly ScreenLabel[],
  state: ObservatoryState,
  active: ISceneController | undefined,
  ctx: EngineContext,
  raycaster: THREE.Raycaster,
  viewportW: number,
  viewportH: number,
  tryScreenPick: (x: number, y: number, width: number, height: number, raycaster: THREE.Raycaster, pick: () => boolean) => boolean,
  getState: () => ObservatoryState,
): string | null {
  const label = labels.find((item) => item.id === id);
  if (!label?.visible || !active) return null;
  const semanticId = activateSolarLabel(id, state, (freshState) => active.onFlyToSelected?.(freshState, ctx));
  if (semanticId) return semanticId;
  let pickedId: string | null = null;
  const picked = tryScreenPick(label.x, label.y, viewportW, viewportH, raycaster, () => {
    const ok = active.onPick?.(raycaster, state, ctx) ?? false;
    if (ok) {
      const freshState = getState();
      pickedId = resolvePickedLabelId(freshState.act, label.id, freshState);
    }
    return ok;
  });
  return picked ? pickedId : null;
}
