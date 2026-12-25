import type { ProjectedPoint, ScreenLabel } from "./types";

/** The engine consumes labels synchronously and reuses its projection scratch point. */
export class SceneLabels {
  private readonly slots = new Map<string, ScreenLabel>();

  project(
    id: string,
    text: string,
    point: ProjectedPoint,
    accent = false,
    subtext?: string,
    priority?: number,
  ): ScreenLabel {
    let label = this.slots.get(id);
    if (!label || label.text !== text) {
      label = { id, text, x: 0, y: 0, visible: false };
      this.slots.set(id, label);
    }
    label.x = point.x;
    label.y = point.y;
    label.visible = point.visible;
    label.accent = accent;
    if (priority !== undefined) label.priority = priority;
    else if (label.priority !== undefined) delete label.priority;
    if (subtext !== undefined) label.subtext = subtext;
    else if (label.subtext !== undefined) delete label.subtext;
    return label;
  }
}
