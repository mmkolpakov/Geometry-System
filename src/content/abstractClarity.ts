import type { ActId } from "./actTypes";
import type { Locale } from "../state/observatoryTypes";

export const ABSTRACT_CLARITY_ACTS = [
  "three-suns",
  "geometry-cosmos",
  "dimensions",
  "pocket-universe",
  "redemption-time",
] as const satisfies readonly ActId[];

type Phase = "object" | "process" | "scale";
type Labels = Record<Locale, string>;
type ClaritySpec = { scaleKind: "physical" | "topological"; phases: Record<Phase, Labels> };

export const ABSTRACT_CLARITY_SPECS: Record<(typeof ABSTRACT_CLARITY_ACTS)[number], ClaritySpec> = {
  "three-suns": { scaleKind: "physical", phases: {
    object: { ru: "Три солнца", en: "Three suns", "zh-CN": "三颗太阳" },
    process: { ru: "Орбиты меняются", en: "Orbits change", "zh-CN": "轨道变化" },
    scale: { ru: "~1–5 а.е. орбит", en: "~1–5 AU orbits", "zh-CN": "约1–5天文单位轨道" },
  } },
  "geometry-cosmos": { scaleKind: "physical", phases: {
    object: { ru: "Кривизна пространства", en: "Curved space", "zh-CN": "弯曲空间" },
    process: { ru: "Геодезики сходятся", en: "Geodesics converge", "zh-CN": "测地线汇聚" },
    scale: { ru: "Масштаб ~100 Мпк", en: "~100 Mpc scale", "zh-CN": "约100百万秒差距" },
  } },
  dimensions: { scaleKind: "topological", phases: {
    object: { ru: "Мерный срез сцены", en: "Dimensional space slice", "zh-CN": "高维与二维空间切片" },
    process: { ru: "Схлопывание измерений", en: "Dimensions collapse", "zh-CN": "空间维度折叠坍缩" },
    scale: { ru: "Проекция 4D → 3D", en: "4D → 3D topology", "zh-CN": "4D→3D拓扑投影" },
  } },
  "pocket-universe": { scaleKind: "physical", phases: {
    object: { ru: "Карманная вселенная", en: "Pocket universe", "zh-CN": "口袋宇宙" },
    process: { ru: "Горло расширяется", en: "Throat expands", "zh-CN": "喉部膨胀" },
    scale: { ru: "Купол ~10 метров", en: "~10 m sanctuary", "zh-CN": "约10米庇护空间" },
  } },
  "redemption-time": { scaleKind: "topological", phases: {
    object: { ru: "Конформный цикл", en: "Conformal cycle", "zh-CN": "共形循环" },
    process: { ru: "Время замыкается", en: "Time closes", "zh-CN": "时间闭合" },
    scale: { ru: "Конформная топология", en: "Conformal topology", "zh-CN": "共形拓扑" },
  } },
};

export function resolveClarityPhase(elapsedSec: number): Phase {
  if (elapsedSec < 1.5) return "object";
  if (elapsedSec < 3.5) return "process";
  return "scale";
}
