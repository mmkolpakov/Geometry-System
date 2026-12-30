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

/**
 * Non-crossing outward clockwise logarithmic spiral coordinates (viewBox 0 0 560 340)
 * tracing the Three-Body trilogy + Redemption of Time from 1 AU Solar System out to 10D CCC aeons.
 * Verified: 0 segment crossings, >= 61px pairwise separation, 0 pill/node collisions.
 */
export const SAGA_SPATIAL_NODES: readonly SagaSpatialNode[] = [
  { actId: "red-coast", code: "S01", x: 280, y: 176, ring: 1, labelAlign: "start", scaleTag: { ru: "0,4–170 а.е.", en: "0.4–170 AU", "zh-CN": "0.4–170 AU" } },
  { actId: "three-suns", code: "T02", x: 326, y: 136, ring: 1, labelAlign: "start", scaleTag: { ru: "α Cen · 4,37 св. года", en: "α Cen · 4.37 ly", "zh-CN": "半人马α · 4.37 光年" } },
  { actId: "surface-sky", code: "T03", x: 374, y: 204, ring: 2, labelAlign: "start", scaleTag: { ru: "Горизонт", en: "Horizon", "zh-CN": "行星地表" } },
  { actId: "droplet-qcd", code: "J04", x: 298, y: 256, ring: 2, labelAlign: "start", scaleTag: { ru: "Юпитер · 3,5 м", en: "Jupiter · 3.5 m", "zh-CN": "木星 · 3.5 米" } },
  { actId: "dark-forest", code: "G05", x: 196, y: 252, ring: 3, labelAlign: "end", scaleTag: { ru: "130 св. лет", en: "130 ly (Gaia)", "zh-CN": "130 光年" } },
  { actId: "photoid-time", code: "R06", x: 162, y: 184, ring: 3, labelAlign: "end", scaleTag: { ru: "≈ c · ОТО", en: "≈ c · GR", "zh-CN": "≈ c · 相对论" } },
  { actId: "geometry-cosmos", code: "W07", x: 182, y: 102, ring: 3, labelAlign: "end", scaleTag: { ru: "Метрика · ГВ", en: "Curvature · GW", "zh-CN": "曲率与引力波" } },
  { actId: "dimensions", code: "D08", x: 274, y: 46, ring: 4, labelAlign: "start", scaleTag: { ru: "4D → 2D", en: "4D → 2D", "zh-CN": "四维与二向箔" } },
  { actId: "pocket-universe", code: "P09", x: 378, y: 84, ring: 4, labelAlign: "start", scaleTag: { ru: "1 км³ · Ωc", en: "1 km³ · Ωc", "zh-CN": "647 号小宇宙" } },
  { actId: "redemption-time", code: "C10", x: 478, y: 296, ring: 5, labelAlign: "end", scaleTag: { ru: "10D · Эоны", en: "10D · CCC", "zh-CN": "十维与共形循环" } },
];

/**
 * Builds a G1-continuous midpoint quadratic spline: each interior node is a Bézier
 * control point and the curve joins at segment midpoints with matching tangents.
 * The path passes exactly through the first and last nodes only — it does NOT
 * interpolate the interior nodes (not a C1 interpolating spline).
 */
export function buildSmoothSpiralPath(nodes: readonly { x: number; y: number }[]): string {
  if (nodes.length === 0) return "";
  if (nodes.length === 1) return `M ${nodes[0].x} ${nodes[0].y}`;
  if (nodes.length === 2) return `M ${nodes[0].x} ${nodes[0].y} L ${nodes[1].x} ${nodes[1].y}`;
  let d = `M ${nodes[0].x} ${nodes[0].y}`;
  for (let i = 1; i < nodes.length - 1; i++) {
    const mx = ((nodes[i].x + nodes[i + 1].x) * 0.5).toFixed(1);
    const my = ((nodes[i].y + nodes[i + 1].y) * 0.5).toFixed(1);
    d += ` Q ${nodes[i].x} ${nodes[i].y}, ${mx} ${my}`;
  }
  const last = nodes[nodes.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

export const SAGA_SCALE_RINGS: readonly { r: number; label: string }[] = [
  { r: 54, label: "1 AU" },
  { r: 108, label: "4.34 ly" },
  { r: 162, label: "130 ly" },
  { r: 222, label: "10D · CCC" },
];

export const SAGA_ATLAS_STARS: readonly { x: number; y: number; r: number; o: number }[] = [
  { x: 36, y: 28, r: 0.9, o: 0.45 }, { x: 84, y: 52, r: 1.1, o: 0.55 }, { x: 142, y: 34, r: 0.8, o: 0.4 },
  { x: 204, y: 42, r: 1.0, o: 0.5 }, { x: 262, y: 24, r: 0.8, o: 0.35 }, { x: 344, y: 36, r: 1.2, o: 0.6 },
  { x: 418, y: 28, r: 0.9, o: 0.45 }, { x: 496, y: 46, r: 1.1, o: 0.55 }, { x: 528, y: 92, r: 0.9, o: 0.42 },
  { x: 46, y: 128, r: 1.0, o: 0.48 }, { x: 76, y: 196, r: 0.8, o: 0.38 }, { x: 34, y: 274, r: 1.1, o: 0.52 },
  { x: 96, y: 312, r: 0.9, o: 0.42 }, { x: 186, y: 306, r: 1.0, o: 0.46 }, { x: 244, y: 318, r: 0.8, o: 0.36 },
  { x: 332, y: 312, r: 1.1, o: 0.52 }, { x: 412, y: 294, r: 0.9, o: 0.45 }, { x: 478, y: 256, r: 1.2, o: 0.58 },
  { x: 518, y: 194, r: 0.9, o: 0.44 }, { x: 486, y: 156, r: 0.8, o: 0.38 }, { x: 426, y: 186, r: 1.0, o: 0.42 },
  { x: 148, y: 162, r: 0.8, o: 0.35 }, { x: 356, y: 84, r: 0.9, o: 0.45 }, { x: 226, y: 238, r: 0.8, o: 0.38 },
];
