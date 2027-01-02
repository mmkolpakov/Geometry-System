import atlas from "../data/saga-atlas.v1.json" with { type: "json" };
import type { ActId, Locale } from "../state/observatoryStore";

export interface SagaSpatialNode {
  actId: ActId;
  code: string;
  x: number;
  y: number;
  ring: number;
  labelAlign: "start" | "end";
  scaleTag: Record<Locale, string>;
}
export const SAGA_SPATIAL_NODES = atlas.spatialNodes as unknown as readonly SagaSpatialNode[];
export const SAGA_SCALE_RINGS = atlas.scaleRings as unknown as readonly {
  r: number;
  label: string;
}[];
export const SAGA_ATLAS_STARS = atlas.stars as unknown as readonly {
  x: number;
  y: number;
  r: number;
  o: number;
}[];
export const SOLAR_KICKERS = atlas.solarKickers as unknown as readonly {
  minYear?: number;
  maxYear?: number;
  labels: Record<Locale, string>;
}[];
export const MOBILE_TABS = atlas.mobileTabs as unknown as Record<Locale, { list: string; map: string }>;
export const DIRECTOR_FRAME_LABELS = atlas.directorFrameLabels as unknown as Record<
  string,
  Record<Locale, string>
>;
export function buildSmoothSpiralPath(nodes: readonly { x: number; y: number }[]): string {
  if (!nodes.length) return "";
  if (nodes.length === 1) return `M ${nodes[0].x} ${nodes[0].y}`;
  if (nodes.length === 2) return `M ${nodes[0].x} ${nodes[0].y} L ${nodes[1].x} ${nodes[1].y}`;
  let path = `M ${nodes[0].x} ${nodes[0].y}`;
  for (let i = 1; i < nodes.length - 1; i++) {
    const x = ((nodes[i].x + nodes[i + 1].x) * 0.5).toFixed(1);
    const y = ((nodes[i].y + nodes[i + 1].y) * 0.5).toFixed(1);
    path += ` Q ${nodes[i].x} ${nodes[i].y}, ${x} ${y}`;
  }
  const last = nodes[nodes.length - 1];
  return `${path} L ${last.x} ${last.y}`;
}
export { TOMOKO_UI } from "./tomokoUiStrings";
export { ABSTRACT_CLARITY_ACTS, ABSTRACT_CLARITY_SPECS, resolveClarityPhase } from "./abstractClarity";
