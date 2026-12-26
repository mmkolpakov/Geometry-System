import {
  clearLiveConsequence,
  getConsequenceState,
  isCurrentConsequencePhase,
  publishLiveConsequence,
  setConsequenceState,
} from "../liveConsequence";
import { useObservatoryStore } from "../observatoryStore";

/** Act 08 (Dimensions): Dual-Vector Foil 3D -> 2D collapse milestones. */
export function syncDimensionsConsequence(
  flattenProgress: number,
  dimMode: "slice4d" | "flatten2d",
  testMode: boolean,
): void {
  if (testMode || dimMode !== "flatten2d" || !Number.isFinite(flattenProgress) || flattenProgress < 0.04) {
    clearLiveConsequence("dimensions");
    return;
  }
  const p = Math.max(0, Math.min(1, flattenProgress));
  let phaseKey: string;
  if (p < 0.45) phaseKey = "dimensions:unfolding";
  else if (p < 0.90) phaseKey = "dimensions:collapsing";
  else phaseKey = "dimensions:flattened";

  if (isCurrentConsequencePhase("dimensions", phaseKey)) return;

  if (phaseKey === "dimensions:unfolding") {
    publishLiveConsequence({
      act: "dimensions",
      phaseKey,
      severity: "escalating",
      headline: {
        ru: "Двумерная фольга раскрыта · падение оси Z",
        en: "Dual-Vector Foil unsealed · Z-axis falling",
        "zh-CN": "二向箔解封 · Z 轴维度开始跌落",
      },
      subline: {
        ru: "Пространство соскальзывает в более низкую размерность",
        en: "Three-dimensional space slips toward a flat vacuum state",
        "zh-CN": "三维空间向更低维度的真空态跌落",
      },
    });
  } else if (phaseKey === "dimensions:collapsing") {
    publishLiveConsequence({
      act: "dimensions",
      phaseKey,
      severity: "critical",
      headline: {
        ru: "Схлопывание 3D → 2D · глубина исчезает",
        en: "3D → 2D collapse · volume vanishing",
        "zh-CN": "3D → 2D 坍缩 · 空间厚度正在消失",
      },
      subline: {
        ru: "Скорость убегания от фронта равна скорости света c",
        en: "Escape velocity from the dimensional front equals c",
        "zh-CN": "逃离维度跌落前沿的速度等于光速 c",
      },
    });
  } else {
    const shouldFireCue =
      getConsequenceState("dimensions", "cueStage") !== "flattened";
    setConsequenceState("dimensions", "cueStage", "flattened");
    publishLiveConsequence({
      act: "dimensions",
      phaseKey,
      severity: "memorial",
      ...(shouldFireCue ? { audioCue: "glass-crunch" as const } : {}),
      headline: {
        ru: "Объём утрачен · Солнечная система стала картиной",
        en: "Volume lost · the Solar System is a flat canvas",
        "zh-CN": "厚度归零 · 太阳系化作一幅平面画卷",
      },
      subline: {
        ru: "Ни одна координата по оси Z больше не существует",
        en: "No third spatial coordinate remains anywhere inside the front",
        "zh-CN": "波前之内不再存在第三空间坐标",
      },
    });
    useObservatoryStore.getState().recordCosmicMemory({ foilCollapseWitnessed: true });
  }
}
