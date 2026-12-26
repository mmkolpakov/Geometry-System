import {
  clearLiveConsequence,
  getConsequenceState,
  isCurrentConsequencePhase,
  publishLiveConsequence,
  setConsequenceState,
} from "../liveConsequence";

/** Act 02 (Three Suns): Yoshida-4 shadow-orbit Lyapunov divergence with Schmitt hysteresis. */
export function syncThreeSunsConsequence(
  twinRms: number,
  perturbationVx: number,
  triplePlaying: boolean,
  testMode: boolean,
): void {
  if (testMode || !triplePlaying || !Number.isFinite(perturbationVx) || perturbationVx <= 0 || !Number.isFinite(twinRms)) {
    clearLiveConsequence("three-suns");
    return;
  }
  const rms = Math.max(0, twinRms);
  const lastStage = getConsequenceState("three-suns", "stage");
  let stage: "coherent" | "diverging" | "chaotic";
  if (lastStage === "chaotic") {
    stage = rms < 0.30 ? (rms < 0.04 ? "coherent" : "diverging") : "chaotic";
  } else if (lastStage === "diverging") {
    stage = rms >= 0.45 ? "chaotic" : rms < 0.04 ? "coherent" : "diverging";
  } else {
    stage = rms >= 0.45 ? "chaotic" : rms >= 0.08 ? "diverging" : "coherent";
  }
  setConsequenceState("three-suns", "stage", stage);

  const phaseKey = `three-suns:${stage}`;
  if (isCurrentConsequencePhase("three-suns", phaseKey)) return;

  if (stage === "coherent") {
    publishLiveConsequence({
      act: "three-suns",
      phaseKey,
      severity: "calm",
      headline: {
        ru: "Возмущение δv = 0,1% · тени орбит пока совпадают",
        en: "Perturbation δv = 0.1% · twin orbits still coherent",
        "zh-CN": "微扰 δv = 0.1% · 双生轨道暂且重合",
      },
      subline: {
        ru: "Симплектический интегратор Yoshida-4 отслеживает разбегание траекторий",
        en: "Yoshida-4 symplectic integration tracks shadow-orbit separation |Δr|",
        "zh-CN": "Yoshida-4 辛积分器正在追踪影轨间距 |Δr|",
      },
    });
  } else if (stage === "diverging") {
    publishLiveConsequence({
      act: "three-suns",
      phaseKey,
      severity: "escalating",
      headline: {
        ru: "Экспоненциальное расхождение · |Δr| растёт",
        en: "Exponential divergence · |Δr| separating rapidly",
        "zh-CN": "指数发散 · 影轨间距 |Δr| 迅速拉大",
      },
      subline: {
        ru: "Положительный показатель Ляпунова усиливает крошечный сдвиг",
        en: "Positive Lyapunov sensitivity amplifies the initial 0.1% shift",
        "zh-CN": "正李雅普诺夫指数正在放大最初 0.1% 的微扰",
      },
    });
  } else {
    const shouldFireCue = getConsequenceState("three-suns", "cueStage") !== "chaotic";
    setConsequenceState("three-suns", "cueStage", "chaotic");
    publishLiveConsequence({
      act: "three-suns",
      phaseKey,
      severity: "critical",
      ...(shouldFireCue ? { audioCue: "chirp" as const } : {}),
      headline: {
        ru: "Горизонт предсказуемости пройден · орбитальный хаос",
        en: "Predictability horizon crossed · orbital divergence",
        "zh-CN": "越过可预测视界 · 轨道进入混沌发散",
      },
      subline: {
        ru: "Две почти тождественные системы разошлись к разным судьбам",
        en: "Two nearly identical initial states now trace completely distinct fates",
        "zh-CN": "两个近乎相同的初态已演化出截然不同的命运",
      },
    });
  }
}
