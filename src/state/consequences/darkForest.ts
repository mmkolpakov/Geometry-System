import {
  clearLiveConsequence,
  getConsequenceState,
  isCurrentConsequencePhase,
  publishLiveConsequence,
  setConsequenceState,
} from "../liveConsequence";

/** Act 05 (Dark Forest): light-travel distance since 1936 across the loaded Gaia DR3 catalog. */
export function syncDarkForestConsequence(
  radioYear: number,
  starCount: number,
  exoplanetCount: number,
  testMode: boolean,
): void {
  if (testMode || !Number.isFinite(radioYear) || radioYear <= 1936) {
    clearLiveConsequence("dark-forest");
    return;
  }
  const rLy = Math.max(0, radioYear - 1936);
  let stage: "near-sol" | "proxima" | "spell-50ly" | "radiosphere-90ly" | "spell-return";
  if (rLy < 4.25) stage = "near-sol";
  else if (rLy < 49.5) stage = "proxima";
  else if (rLy < 89.5) stage = "spell-50ly";
  else if (radioYear < 2114) stage = "radiosphere-90ly";
  else stage = "spell-return";

  const phaseKey = `dark-forest:${stage}`;
  if (isCurrentConsequencePhase("dark-forest", phaseKey)) return;

  const starsTxt = starCount > 0 ? starCount.toLocaleString("en-US") : "Gaia DR3";
  const exoTxt = exoplanetCount > 0 ? String(exoplanetCount) : "200+";

  if (stage === "near-sol") {
    publishLiveConsequence({
      act: "dark-forest",
      phaseKey,
      severity: "calm",
      immediate: true,
      headline: {
        ru: `Дистанция света с 1936 г. · ${rLy.toFixed(1)} св. лет`,
        en: `Light-travel distance since 1936 · ${rLy.toFixed(1)} ly`,
        "zh-CN": `1936 年起光行距离 · ${rLy.toFixed(1)} 光年`,
      },
      subline: {
        ru: "Фронт ещё внутри ближайших 4,2465 св. лет до Проксимы Центавра",
        en: "Wavefront has not yet reached Proxima Centauri (4.2465 ly)",
        "zh-CN": "波前尚未抵达 4.2465 光年外的比邻星",
      },
    });
  } else if (stage === "proxima") {
    publishLiveConsequence({
      act: "dark-forest",
      phaseKey,
      severity: "calm",
      immediate: true,
      headline: {
        ru: `Пройден рубеж Проксимы · ${Math.round(rLy)} св. лет`,
        en: `Past Proxima light-travel shell · ${Math.round(rLy)} ly`,
        "zh-CN": `越过比邻星光行球 · ${Math.round(rLy)} 光年`,
      },
      subline: {
        ru: "Геометрическая дистанция света c·Δt (реальная заметность слабее)",
        en: "Geometric light-travel distance c·Δt (real detectability is far smaller)",
        "zh-CN": "几何光行距离 c·Δt（实际可探测半径远小于此）",
      },
    });
  } else if (stage === "spell-50ly") {
    publishLiveConsequence({
      act: "dark-forest",
      phaseKey,
      severity: "escalating",
      immediate: true,
      headline: {
        ru: `Рубеж 50 св. лет · ${exoTxt} экзопланет в каталоге`,
        en: `50 ly benchmark · ${exoTxt} cataloged exoplanets`,
        "zh-CN": `50 光年基准 · 星表收录 ${exoTxt} 颗系外行星`,
      },
      subline: {
        ru: "Координата «заклятия» 187J3X1 (~50 св. лет) — вымысел романа",
        en: "187J3X1 broadcast target (~50 ly) — Liu Cixin novel premise",
        "zh-CN": "187J3X1 咒语目标（约 50 光年）— 刘慈欣小说设定",
      },
    });
  } else if (stage === "radiosphere-90ly") {
    publishLiveConsequence({
      act: "dark-forest",
      phaseKey,
      severity: "escalating",
      immediate: true,
      headline: {
        ru: `Радиосфера ~${Math.round(rLy)} св. лет · ${starsTxt} звёзд`,
        en: `Light-travel shell ~${Math.round(rLy)} ly · ${starsTxt} stars`,
        "zh-CN": `光行球约 ${Math.round(rLy)} 光年 · ${starsTxt} 颗恒星`,
      },
      subline: {
        ru: "Реальные параллаксы Gaia DR3 ≤ 130 св. лет; дистанция света с 1936 г.",
        en: "Real Gaia DR3 parallaxes ≤ 130 ly; geometric light-travel radius since 1936",
        "zh-CN": "Gaia DR3 真实视差星表 ≤ 130 光年；1936 年以来光行半径",
      },
    });
  } else {
    const shouldFireCue = getConsequenceState("dark-forest", "cueStage") !== "spell-return";
    setConsequenceState("dark-forest", "cueStage", "spell-return");
    publishLiveConsequence({
      act: "dark-forest",
      phaseKey,
      severity: "memorial",
      immediate: true,
      ...(shouldFireCue ? { audioCue: "radio" as const } : {}),
      headline: {
        ru: "Окно обратного света 187J3X1 · год ≥ 2114",
        en: "187J3X1 causal return window · year ≥ 2114",
        "zh-CN": "187J3X1 因果回传窗口 · 公元 ≥ 2114 年",
      },
      subline: {
        ru: "Сюжетная проверка «Тёмного леса»: вспышка видна на Земле (вымысел)",
        en: "Dark Forest deterrence check: remnant light reaches Earth (novel premise)",
        "zh-CN": "黑暗森林威慑验证：毁灭闪光传回地球（小说设定）",
      },
    });
  }
}
